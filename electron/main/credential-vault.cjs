const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EMPTY_VAULT = Object.freeze({
  version: 1,
  passwords: [],
  payments: [],
  addresses: [],
});

const TYPE_KEYS = new Set(['passwords', 'payments', 'addresses']);

function cleanText(value, max = 512) {
  return String(value == null ? '' : value).replace(/\0/g, '').trim().slice(0, max);
}

function safeUrl(value) {
  const raw = cleanText(value, 2048);
  if (!raw) return '';
  try {
    const parsed = new URL(raw.includes('://') ? raw : `https://${raw}`);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

function defaultVault() {
  return JSON.parse(JSON.stringify(EMPTY_VAULT));
}

function normalizeVault(candidate) {
  const next = defaultVault();
  if (!candidate || typeof candidate !== 'object') return next;
  for (const key of TYPE_KEYS) {
    next[key] = Array.isArray(candidate[key]) ? candidate[key].filter(Boolean).slice(0, 5000) : [];
  }
  return next;
}

function publicRecord(type, record) {
  if (type === 'passwords') {
    return {
      id: record.id,
      name: record.name,
      url: record.url,
      username: record.username,
      hasPassword: !!record.password,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
  if (type === 'payments') {
    return {
      id: record.id,
      nickname: record.nickname,
      cardholder: record.cardholder,
      last4: String(record.number || '').replace(/\D/g, '').slice(-4),
      expiry: record.expiry,
      network: record.network || '',
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
  return { ...record };
}

function normalizeRecord(type, input = {}, existing = null) {
  const now = Date.now();
  const base = {
    id: existing?.id || crypto.randomUUID(),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  if (type === 'passwords') {
    return {
      ...base,
      name: cleanText(input.name || existing?.name || '', 120),
      url: safeUrl(input.url != null ? input.url : existing?.url),
      username: cleanText(input.username != null ? input.username : existing?.username, 320),
      password: String(input.password != null ? input.password : existing?.password || '').slice(0, 4096),
    };
  }
  if (type === 'payments') {
    return {
      ...base,
      nickname: cleanText(input.nickname || existing?.nickname || '', 120),
      cardholder: cleanText(input.cardholder != null ? input.cardholder : existing?.cardholder, 160),
      number: String(input.number != null ? input.number : existing?.number || '').replace(/[^0-9]/g, '').slice(0, 19),
      expiry: cleanText(input.expiry != null ? input.expiry : existing?.expiry, 12),
      network: cleanText(input.network != null ? input.network : existing?.network, 32),
    };
  }
  return {
    ...base,
    label: cleanText(input.label || existing?.label || '', 120),
    name: cleanText(input.name != null ? input.name : existing?.name, 160),
    organization: cleanText(input.organization != null ? input.organization : existing?.organization, 160),
    line1: cleanText(input.line1 != null ? input.line1 : existing?.line1, 240),
    line2: cleanText(input.line2 != null ? input.line2 : existing?.line2, 240),
    city: cleanText(input.city != null ? input.city : existing?.city, 120),
    region: cleanText(input.region != null ? input.region : existing?.region, 120),
    postalCode: cleanText(input.postalCode != null ? input.postalCode : existing?.postalCode, 40),
    country: cleanText(input.country != null ? input.country : existing?.country, 120),
    phone: cleanText(input.phone != null ? input.phone : existing?.phone, 80),
    email: cleanText(input.email != null ? input.email : existing?.email, 320),
  };
}

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

function createCredentialVault({ app, safeStorage, dialog, log = () => {} }) {
  let cache = null;

  const filePath = () => path.join(app.getPath('userData'), 'vastra-credential-vault.json');

  function read() {
    if (cache) return cache;
    try {
      const envelope = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
      if (!envelope?.encrypted || !safeStorage.isEncryptionAvailable()) return (cache = defaultVault());
      const decrypted = safeStorage.decryptString(Buffer.from(envelope.encrypted, 'base64'));
      cache = normalizeVault(JSON.parse(decrypted));
    } catch (error) {
      if (error?.code !== 'ENOENT') log('credential vault read', error);
      cache = defaultVault();
    }
    return cache;
  }

  function write(next) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Secure OS credential encryption is unavailable on this device.');
    }
    const normalized = normalizeVault(next);
    const encrypted = safeStorage.encryptString(JSON.stringify(normalized)).toString('base64');
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify({ version: 1, encrypted }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temporary, target);
    cache = normalized;
    return normalized;
  }

  function assertType(type) {
    if (!TYPE_KEYS.has(type)) throw new Error('Unsupported credential type.');
  }

  function list(type) {
    assertType(type);
    return read()[type].map((record) => publicRecord(type, record));
  }

  function upsert(type, input = {}) {
    assertType(type);
    const vault = read();
    const id = cleanText(input.id, 80);
    const existing = id ? vault[type].find((item) => item.id === id) : null;
    const record = normalizeRecord(type, input, existing);
    const items = existing
      ? vault[type].map((item) => (item.id === existing.id ? record : item))
      : [record, ...vault[type]];
    write({ ...vault, [type]: items });
    return publicRecord(type, record);
  }

  function remove(type, id) {
    assertType(type);
    const vault = read();
    const next = vault[type].filter((item) => item.id !== id);
    if (next.length === vault[type].length) return false;
    write({ ...vault, [type]: next });
    return true;
  }

  function reveal(type, id) {
    assertType(type);
    const record = read()[type].find((item) => item.id === id);
    return record ? { ...record } : null;
  }

  function audit() {
    const items = read().passwords;
    const reused = new Map();
    for (const item of items) {
      if (!item.password) continue;
      const digest = crypto.createHash('sha256').update(item.password).digest('hex');
      reused.set(digest, [...(reused.get(digest) || []), item.id]);
    }
    const findings = [];
    for (const item of items) {
      const reasons = [];
      const password = item.password || '';
      if (password.length < 12) reasons.push('Shorter than 12 characters');
      if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        reasons.push('Missing a mix of uppercase, lowercase, numbers, and symbols');
      }
      if (password) {
        const digest = crypto.createHash('sha256').update(password).digest('hex');
        if ((reused.get(digest) || []).length > 1) reasons.push('Reused in another saved login');
      }
      if (reasons.length) findings.push({ id: item.id, reasons });
    }
    return { checked: items.length, findings };
  }

  async function exportPasswords(win) {
    const result = await dialog.showSaveDialog(win, {
      title: 'Export Vastra passwords',
      defaultPath: 'vastra-passwords.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const lines = ['name,url,username,password'];
    for (const item of read().passwords) {
      lines.push([item.name, item.url, item.username, item.password].map(csvCell).join(','));
    }
    fs.writeFileSync(result.filePath, `\ufeff${lines.join('\r\n')}`, { encoding: 'utf8', mode: 0o600 });
    return { ok: true, count: Math.max(0, lines.length - 1) };
  }

  async function importPasswords(win) {
    const result = await dialog.showOpenDialog(win, {
      title: 'Import passwords',
      properties: ['openFile'],
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    const rows = parseCsv(fs.readFileSync(result.filePaths[0], 'utf8').replace(/^\ufeff/, ''));
    if (!rows.length) return { ok: true, count: 0 };
    const header = rows[0].map((cell) => cell.trim().toLowerCase());
    const index = (name) => header.indexOf(name);
    const vault = read();
    const imported = [];
    for (const row of rows.slice(1)) {
      const password = row[index('password')] || '';
      const username = row[index('username')] || '';
      const url = row[index('url')] || '';
      if (!password && !username && !url) continue;
      imported.push(normalizeRecord('passwords', {
        name: row[index('name')] || '',
        url,
        username,
        password,
      }));
    }
    write({ ...vault, passwords: [...imported, ...vault.passwords].slice(0, 5000) });
    return { ok: true, count: imported.length };
  }

  return { list, upsert, remove, reveal, audit, exportPasswords, importPasswords };
}

async function fillPasswordInWebContents(webContents, record) {
  if (!webContents || webContents.isDestroyed?.() || !record) return { ok: false, error: 'Tab unavailable.' };
  if (webContents.isLoadingMainFrame?.()) {
    // Autofill is always user-triggered, but PasswordsPage can open the saved
    // site and request a fill immediately. Wait for that main-frame load so we
    // fill the real login form rather than an about:blank/loading document.
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        webContents.removeListener?.('did-finish-load', finish);
        webContents.removeListener?.('did-fail-load', finish);
        resolve();
      };
      const timer = setTimeout(finish, 12000);
      webContents.once('did-finish-load', finish);
      webContents.once('did-fail-load', finish);
    });
  }
  if (webContents.isDestroyed?.()) return { ok: false, error: 'Tab unavailable.' };
  let current;
  let saved;
  try {
    current = new URL(webContents.getURL());
    saved = new URL(record.url);
  } catch {
    return { ok: false, error: 'This login needs a valid website address.' };
  }
  if (!['http:', 'https:'].includes(current.protocol) || current.origin !== saved.origin) {
    return { ok: false, error: `Open ${saved.hostname} before filling this login.` };
  }
  const payload = JSON.stringify({ username: record.username || '', password: record.password || '' })
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const result = await webContents.executeJavaScript(`(() => {
    const credential = ${payload};
    const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
    const setValue = (el, value) => {
      if (!el || !visible(el)) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(el, value); else el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    };
    const passwords = [...document.querySelectorAll('input[type="password"]')].filter(visible);
    const password = passwords[0];
    const form = password?.form || password?.closest('form') || document;
    const candidates = [...form.querySelectorAll('input:not([type]), input[type="email"], input[type="text"], input[type="tel"]')].filter(visible);
    const username = candidates.find((el) => /user|email|login/i.test([el.autocomplete, el.name, el.id, el.placeholder].join(' '))) || candidates[0];
    const filledUser = setValue(username, credential.username);
    const filledPassword = setValue(password, credential.password);
    if (password) password.focus();
    return { filledUser, filledPassword };
  })()`, true);
  return { ok: !!(result?.filledUser || result?.filledPassword), ...result };
}

module.exports = {
  createCredentialVault,
  fillPasswordInWebContents,
  parseCsv,
  normalizeRecord,
};
