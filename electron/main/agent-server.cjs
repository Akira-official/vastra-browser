'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { clipboard } = require('electron');
const { getActionPolicy, getCapabilityCatalog } = require('./agent-policy.cjs');
const {
  CONTRACT_NAME,
  CONTRACT_VERSION,
  MIN_COMPATIBLE_VERSION,
  EFFECT,
  actionSignature,
  classifyCommand,
  failureEnvelope,
  successEnvelope,
} = require('./agent-contract.cjs');
const { createAdvancedAgentApi, NOT_HANDLED } = require('./agent-advanced.cjs');
const { fillPasswordInWebContents } = require('./credential-vault.cjs');
const { isGoogleAuthRejectedUrl, isIdentityUrl } = require('./google-auth.cjs');

let server = null;
let serverPort = 9090;
let serverToken = '';
let serverEnabled = false;
let serverStartedAt = 0;

// Session-level preference storage for agent mode toggle
let agentModeEnabled = false;
const requestTraceLog = [];

function createAgentServer({
  log,
  allManagers,
  viewForId,
  BrowserWindow,
  app,
  createWindow,
  emit,
  shell,
  dialog,
  session,
  activeDownloads,
  credentialVault,
  agentControls,
  getPairingInfo,
  onPairingDisconnect,
  onPageActivity,
}) {
  const emitEvent = emit || (() => {});
  const elementMemory = new Map();
  const activeSockets = new Set();
  const approvals = new Map();
  const consoleByTab = new Map();
  const latestSnapshotByTab = new Map();
  // A bounded per-launch ledger prevents a lost acknowledgement from turning
  // one browser side effect into two.  Durable run recovery in Helix persists
  // the key; Vastra only needs the completed response for the current process.
  const idempotencyLedger = new Map();
  const monitorTimers = new Map();
  const monitorFile = path.join(typeof app.getPath === 'function' ? app.getPath('userData') : os.tmpdir(), `helix-monitors-${process.pid}.json`);
  const advanced = createAdvancedAgentApi({
    viewForId, BrowserWindow, app, shell, dialog, session, activeDownloads,
    credentialVault, elementMemory, consoleByTab, log,
  });

  function readMonitors() {
    try {
      const parsed = JSON.parse(fs.readFileSync(monitorFile, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  function writeMonitors(items) {
    fs.mkdirSync(path.dirname(monitorFile), { recursive: true });
    fs.writeFileSync(monitorFile, JSON.stringify(items, null, 2));
  }
  function publicMonitor(item) {
    if (!item) return null;
    const { baselineText, ...safe } = item;
    return safe;
  }
  function normalizedMonitor(input = {}) {
    const url = String(input.url || '').trim();
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('Monitor URL must be a valid HTTP(S) address.'); }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Monitor URL must use HTTP or HTTPS.');
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const privateHost = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
      || /^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)
      || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) || host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd');
    if (privateHost || parsed.username || parsed.password) throw new Error('Monitors may only fetch public web pages without credentials in the URL.');
    parsed.hash = '';
    const condition = ['change', 'contains', 'price_below', 'availability'].includes(input.condition) ? input.condition : 'change';
    const target = String(input.target ?? input.text ?? input.price ?? '').trim().slice(0, 500);
    if (['contains', 'price_below'].includes(condition) && !target) throw new Error(`The ${condition} monitor needs a target value.`);
    return {
      id: crypto.randomUUID(), title: String(input.title || parsed.hostname).slice(0, 160), url: parsed.href,
      condition, target, intervalMinutes: Math.min(10080, Math.max(1, Number(input.intervalMinutes || 60))),
      active: true, createdAt: Date.now(), lastCheckedAt: null, lastTriggeredAt: null,
      lastStatus: 'pending', baselineHash: '', baselineText: '', lastValue: null,
    };
  }
  function textFromHtml(html) {
    return String(html || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
  }
  function firstPrice(text) {
    const match = String(text).match(/(?:₹|Rs\.?|INR|\$|USD|€|EUR|£|GBP)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:₹|INR|USD|EUR|GBP)/i);
    return match ? Number(String(match[1] || match[2]).replace(/,/g, '')) : null;
  }
  async function runMonitor(id, initialize = false) {
    const monitors = readMonitors();
    const index = monitors.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Monitor not found.');
    const item = monitors[index];
    const fetcher = session?.defaultSession?.fetch?.bind(session.defaultSession) || fetch;
    const response = await fetcher(item.url, { redirect: 'follow', headers: { 'Cache-Control': 'no-cache' } });
    if (!response.ok) throw new Error(`Monitor request failed with ${response.status}.`);
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > 5 * 1024 * 1024) throw new Error('Monitored page exceeds the 5 MB analysis limit.');
    const raw = await response.text();
    if (raw.length > 5 * 1024 * 1024) throw new Error('Monitored page exceeds the 5 MB analysis limit.');
    const text = textFromHtml(raw).slice(0, 500000);
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    let triggered = false;
    let detail = '';
    if (item.condition === 'change') {
      triggered = !!item.baselineHash && item.baselineHash !== hash;
      detail = triggered ? 'The page content changed.' : (item.baselineHash ? 'No page change detected.' : 'Baseline saved.');
    } else if (item.condition === 'contains') {
      triggered = text.toLowerCase().includes(item.target.toLowerCase());
      detail = triggered ? `Found “${item.target}”.` : `“${item.target}” was not found.`;
    } else if (item.condition === 'price_below') {
      const price = firstPrice(text);
      item.lastValue = price;
      triggered = Number.isFinite(price) && price < Number(String(item.target).replace(/[^\d.]/g, ''));
      detail = Number.isFinite(price) ? `Observed price ${price}.` : 'No recognizable price was found.';
    } else {
      const unavailable = /out of stock|currently unavailable|sold out/i.test(text);
      const available = /in stock|add to (?:cart|basket)|buy now/i.test(text);
      triggered = available && !unavailable;
      detail = triggered ? 'The item appears available.' : 'The item does not appear available yet.';
    }
    item.baselineHash = hash;
    item.baselineText = text.slice(0, 2000);
    item.lastCheckedAt = Date.now();
    item.lastStatus = triggered && !initialize ? 'triggered' : 'ok';
    if (triggered && !initialize) item.lastTriggeredAt = Date.now();
    monitors[index] = item;
    writeMonitors(monitors);
    if (triggered && !initialize) emitEvent('agent:monitor-triggered', { monitor: publicMonitor(item), detail });
    return { ...publicMonitor(item), triggered: triggered && !initialize, detail };
  }
  function scheduleMonitor(item) {
    clearTimeout(monitorTimers.get(item.id));
    monitorTimers.delete(item.id);
    if (!item.active) return;
    const timer = setTimeout(async function tick() {
      try { await runMonitor(item.id); } catch (error) { log('Helix monitor failed', item.url, error); }
      const current = readMonitors().find((entry) => entry.id === item.id);
      if (current?.active) scheduleMonitor(current);
    }, Math.max(60_000, item.intervalMinutes * 60_000));
    timer.unref?.();
    monitorTimers.set(item.id, timer);
  }
  async function handleMonitor(method, args = {}) {
    const monitors = readMonitors();
    if (method === 'list') return monitors.map(publicMonitor);
    if (method === 'get') return publicMonitor(monitors.find((item) => item.id === String(args.id || args.monitorId || '')) || null);
    if (method === 'create') {
      const item = normalizedMonitor(args);
      monitors.push(item); writeMonitors(monitors); scheduleMonitor(item);
      return runMonitor(item.id, true).catch((error) => ({ ...publicMonitor(item), warning: error.message }));
    }
    const id = String(args.id || args.monitorId || '');
    const index = monitors.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Monitor not found.');
    if (method === 'delete') {
      clearTimeout(monitorTimers.get(id)); monitorTimers.delete(id); monitors.splice(index, 1); writeMonitors(monitors); return true;
    }
    if (method === 'pause' || method === 'resume') {
      monitors[index].active = method === 'resume'; writeMonitors(monitors); scheduleMonitor(monitors[index]); return publicMonitor(monitors[index]);
    }
    if (method === 'run') return runMonitor(id);
    throw new Error(`Unsupported monitor operation: ${method}`);
  }
  for (const monitor of readMonitors()) scheduleMonitor(monitor);

  function discoveryConfig() {
    return {
      schemaVersion: CONTRACT_VERSION,
      minimumCompatibleSchemaVersion: MIN_COMPATIBLE_VERSION,
      transport: 'vastra-agent-rest',
      host: '127.0.0.1',
      port: serverPort,
      token: serverToken,
      baseUrl: `http://127.0.0.1:${serverPort}/api/v1`,
      sessionPath: '/session',
      capabilitiesPath: '/capabilities',
      observePath: '/observe',
      actionPath: '/action',
      pid: process.pid,
      app: app.getName(),
      version: app.getVersion(),
      startedAt: serverStartedAt,
    };
  }

  function writeDiscoveryConfig() {
    try {
      const configPath = path.join(os.homedir(), '.vastra-agent.json');
      fs.writeFileSync(configPath, JSON.stringify(discoveryConfig(), null, 2));
    } catch (error) {
      log('Failed to write ~/.vastra-agent.json:', error.message);
    }
  }

  async function getSessionDescriptor() {
    const mainWin = getMainWindow();
    let tabs = [];
    try { if (mainWin) tabs = await handleTab('list', {}, mainWin); } catch {}
    const capabilities = getCapabilityCatalog();
    return {
      contract: {
        name: CONTRACT_NAME,
        version: CONTRACT_VERSION,
        minimumCompatibleVersion: MIN_COMPATIBLE_VERSION,
        compatibleVersions: [MIN_COMPATIBLE_VERSION, CONTRACT_VERSION],
        transport: 'rest-json',
      },
      app: { name: app.getName(), version: app.getVersion(), pid: process.pid },
      ready: !!mainWin && tabs.length > 0,
      browser: { windows: BrowserWindow.getAllWindows().length, tabs: tabs.length, agentMode: agentModeEnabled },
      capabilities: capabilities.totals,
      pairing: typeof getPairingInfo === 'function' ? getPairingInfo() : null,
      features: {
        backgroundTabs: true,
        stableTabIds: true,
        snapshotIds: true,
        semanticLocators: true,
        accessibility: true,
        screenshots: true,
        approvalGates: true,
        groupedActions: true,
        untrustedPageData: true,
        pauseAndTakeover: true,
        sitePermissions: true,
        taskCheckpoints: true,
        webMcp: true,
        typedResults: true,
        smartRetryGuidance: true,
        idempotencyKeys: true,
        effectLedger: true,
      },
      endpoints: {
        capabilities: '/capabilities', observe: '/observe', action: '/action',
        batch: '/batch', approvals: '/approvals', approval: '/approvals/{id}', session: '/session',
      },
      startedAt: serverStartedAt,
    };
  }

  class ApprovalRequiredError extends Error {
    constructor(approval) {
      super(`Approval required: ${approval.summary}`);
      this.code = 'APPROVAL_REQUIRED';
      this.approval = approval;
    }
  }

  class AgentActionError extends Error {
    constructor(code, message, retryable = false, suggestions = []) {
      super(message);
      this.code = code;
      this.retryable = retryable;
      this.suggestions = suggestions;
    }
  }

  const READ_ONLY_COMMAND = /^(?:browser\.get_|window\.(?:list|get_|capture)|tab\.(?:list|get_)|navigation\.(?:get_|wait_)|history\.(?:list|get|search)|bookmarks\.(?:list|get|search)|page\.get_|accessibility\.(?:get_|find)|locator\.(?:find|find_all|by_|first|last|nth|filter|exists|wait)|element\.(?:get|exists|is_|fingerprint|compare)|forms\.(?:list|get|find|validate)|downloads\.(?:list|get|wait|get_)|console\.get_|performance\.get_|media\.(?:list|get|get_)|security\.(?:get_|is_)|wait\.|assert\.|task\.(?:find|wait|verify|extract)|extract\.|search\.(?:find|get_|extract_)|webapi\.get_|diagnostics\.|context\.get|snapshot\.|screenshot\.|semantic\.find_|monitor\.(?:list|get|run)|webmcp\.list_tools)/;

  function actionFailure(error, command = '', options = {}) {
    if (error instanceof AgentActionError) return failureEnvelope({
      command, error, code: error.code, message: error.message,
      retryable: error.retryable, suggestions: error.suggestions,
      backend: 'vastra', ...options,
    });
    const message = error?.message || String(error);
    if (/unsupported namespace|unsupported .*operation/i.test(message)) return failureEnvelope({ command, error, code: 'UNSUPPORTED_COMMAND', message, retryable: false, suggestions: ['Refresh /api/v1/capabilities and choose an implemented command.'], backend: 'vastra', ...options });
    if (/detached|reacquire|element not found/i.test(message)) return failureEnvelope({ command, error, code: 'STALE_ELEMENT', message, retryable: true, suggestions: ['Observe again.', 'Use recovery.reacquire_element or a semantic locator.'], backend: 'vastra', ...options });
    if (/tab view not found|tab not found|missing tab/i.test(message)) return failureEnvelope({ command, error, code: 'TAB_NOT_FOUND', message, retryable: true, suggestions: ['Call tab.list and use a current stable tab ID.'], backend: 'vastra', ...options });
    if (/timeout|timed out/i.test(message)) return failureEnvelope({ command, error, code: 'TIMEOUT', message, retryable: true, suggestions: ['Observe page load state.', 'Wait for the specific URL, text, or element before retrying.'], backend: 'vastra', ...options });
    if (/main .*unavailable|browser window is not available/i.test(message)) return failureEnvelope({ command, error, code: 'NOT_READY', message, retryable: true, suggestions: ['Poll /api/v1/session until ready is true.'], backend: 'vastra', ...options });
    return failureEnvelope({ command, error, code: error?.code || 'ACTION_FAILED', message, retryable: false, backend: 'vastra', ...options });
  }

  function approvalSignature(command, args) {
    const safeArgs = { ...(args || {}) };
    delete safeArgs.approvalId;
    return crypto.createHash('sha256').update(JSON.stringify({ command, args: safeArgs })).digest('hex');
  }

  function publicApproval(item) {
    if (!item) return null;
    return {
      id: item.id,
      command: item.command,
      summary: item.summary,
      reason: item.reason,
      status: item.status,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      args: item.previewArgs,
    };
  }

  function createApproval(command, args, policy) {
    const signature = approvalSignature(command, args);
    const existing = [...approvals.values()].find((item) => item.signature === signature && item.status === 'pending' && item.expiresAt > Date.now());
    if (existing) return publicApproval(existing);
    const item = {
      id: `apr_${crypto.randomUUID()}`,
      command,
      signature,
      summary: `Allow Vastra Agent to run ${command}?`,
      reason: policy.reason,
      status: 'pending',
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000,
      previewArgs: Object.fromEntries(Object.entries(args || {}).filter(([key]) => key !== 'approvalId').map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 500) : value])),
    };
    approvals.set(item.id, item);
    const approval = publicApproval(item);
    emitEvent('agent:approval-requested', approval);
    return approval;
  }

  function resolveApproval(id, decision) {
    const item = approvals.get(String(id || ''));
    if (!item) throw new Error('Approval request not found.');
    if (item.expiresAt <= Date.now()) {
      item.status = 'expired';
      throw new Error('Approval request expired.');
    }
    if (item.status !== 'pending') return publicApproval(item);
    if (!['approve', 'deny'].includes(decision)) throw new Error('Approval decision must be approve or deny.');
    item.status = decision === 'approve' ? 'approved' : 'denied';
    item.resolvedAt = Date.now();
    const approval = publicApproval(item);
    emitEvent('agent:approval-resolved', approval);
    return approval;
  }

  function getPendingApprovals() {
    const now = Date.now();
    for (const item of approvals.values()) {
      if (item.status === 'pending' && item.expiresAt <= now) item.status = 'expired';
    }
    return [...approvals.values()].filter((item) => item.status === 'pending').map(publicApproval);
  }

  const SITE_READ_COMMAND = /^(?:page\.get_|accessibility\.|locator\.|element\.(?:get|exists|is_|fingerprint|compare)|forms\.(?:list|get|find|validate)|extract\.|search\.(?:find|get_|extract_)|console\.get_|performance\.get_|security\.(?:get_|is_)|context\.get|semantic\.find_|webmcp\.list_tools)/;
  const SITE_SENSITIVE_COMMAND = /^(?:forms\.submit|interaction\.(?:submit|upload)|uploads\.|downloads\.(?:start|open|delete)|credentials\.|cookies\.|storage\.(?:set|remove|clear)|javascript\.|whatsapp\.(?:read_chat|send_message)|task\.(?:submit_form|download|upload)|webmcp\.call_tool)/;

  function targetOrigin(args = {}) {
    const id = String(args.id || args.tabId || '');
    const view = id ? viewForId(id) : null;
    // For navigation/open commands, enforce the destination site's policy,
    // not merely the currently loaded site's policy.
    const value = args.url || view?.webContents?.getURL?.() || '';
    return agentControls?.normalizeOrigin?.(value) || '';
  }

  // Account sign-in pages belong to the user alone. Helix may open them, but
  // never read, type into, click on or capture them, whoever is asking.
  const IDENTITY_SAFE_PREFIX = /^(?:browser|window|tab|navigation|history|bookmarks|control|monitor|downloads|notifications)\./;
  function enforceIdentityBoundary(command, args, mainWin) {
    if (IDENTITY_SAFE_PREFIX.test(command)) return;
    const id = String(args.id || args.tabId || '');
    const manager = mainWin?.__tabManager;
    const view = id ? viewForId(id) : (manager?.activeId ? manager.tabs.get(manager.activeId) : null);
    let url = '';
    try { url = view?.webContents?.getURL?.() || ''; } catch { /* destroyed */ }
    if (url && isIdentityUrl(url)) {
      throw new AgentActionError('IDENTITY_PAGE_PROTECTED',
        'This is an account sign-in page. Helix never reads or acts on sign-in pages; the user signs in themselves.',
        false, ['Ask the user to finish signing in, then continue once the page has moved on.']);
    }
  }

  function enforceAgentControl(command, args, options) {
    if (!agentControls || options?.internal === true || command.startsWith('control.')) return;
    const state = agentControls.publicState();
    if (state.paused && !READ_ONLY_COMMAND.test(command)) {
      throw new AgentActionError('AGENT_PAUSED', state.pauseReason || 'Helix is paused for user takeover.', true, ['Resume agent control after the user finishes.']);
    }
    const origin = targetOrigin(args);
    if (!origin) return;
    const scope = SITE_SENSITIVE_COMMAND.test(command) ? 'sensitive' : (SITE_READ_COMMAND.test(command) ? 'read' : 'interact');
    const rule = agentControls.decision(origin, scope);
    if (rule.decision === 'deny') {
      throw new AgentActionError('SITE_PERMISSION_DENIED', `Helix ${scope} access is denied for ${origin}.`, false, ['Change this site permission in Helix controls.']);
    }
    if (rule.decision === 'ask' && !(options?.source === 'renderer' && options?.approved === true)) {
      const approvalId = String(options?.approvalId || args?.approvalId || '');
      if (approvalId) {
        const item = approvals.get(approvalId);
        if (!item || item.signature !== approvalSignature(command, args)) throw new Error('Approval does not match this site action.');
        if (item.expiresAt <= Date.now()) throw new Error('Approval request expired.');
        if (item.status === 'denied') throw new Error('User denied this site action.');
        if (item.status !== 'approved') throw new ApprovalRequiredError(publicApproval(item));
        // A command that is already intrinsically sensitive is consumed by
        // enforceApproval below. Auto-risk commands are consumed here.
        if (getActionPolicy(command, args).risk !== 'confirm') {
          item.status = 'used';
          item.usedAt = Date.now();
        }
        return;
      }
      const policy = { risk: 'confirm', reason: `This site is configured to ask before Helix uses ${scope} access on ${origin}.` };
      throw new ApprovalRequiredError(createApproval(command, args, policy));
    }
  }

  function enforceApproval(command, args, options) {
    const policy = getActionPolicy(command, args);
    if (!policy.supported) throw new Error(`Unsupported namespace API: ${command}`);
    if (policy.risk !== 'confirm' || options?.internal === true) return policy;
    if (options?.source === 'renderer' && options?.approved === true) return policy;
    const approvalId = String(options?.approvalId || args?.approvalId || '');
    if (approvalId) {
      const item = approvals.get(approvalId);
      if (!item || item.signature !== approvalSignature(command, args)) throw new Error('Approval does not match this action.');
      if (item.expiresAt <= Date.now()) throw new Error('Approval request expired.');
      if (item.status === 'denied') throw new Error('User denied this action.');
      if (item.status !== 'approved') throw new ApprovalRequiredError(publicApproval(item));
      item.status = 'used';
      item.usedAt = Date.now();
      return policy;
    }
    throw new ApprovalRequiredError(createApproval(command, args, policy));
  }

  function getMainWindow() {
    const windows = BrowserWindow.getAllWindows();
    return windows.find(w => !w.isDestroyed() && !w.__incognitoOnly) || windows[0];
  }

  function emitToRenderer(channel, payload) {
    try {
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send(channel, payload);
      }
    } catch (e) { log('emitToRenderer', channel, e); }
  }

  function poll(fn, timeout = 5000, interval = 200) {
    const endTime = Date.now() + timeout;
    return new Promise((resolve, reject) => {
      const check = async () => {
        try {
          const result = await fn();
          if (result) {
            resolve(result);
          } else if (Date.now() > endTime) {
            reject(new Error('Timeout waiting for condition'));
          } else {
            setTimeout(check, interval);
          }
        } catch (err) {
          if (Date.now() > endTime) {
            reject(err);
          } else {
            setTimeout(check, interval);
          }
        }
      };
      check();
    });
  }

  function normalizeUrl(input) {
    const val = (input || '').trim();
    if (!val) return '';
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(val)) return val;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(val)) {
      return `https://${val}`;
    }
    return val;
  }

  // --- Sub-Namespace Action Handlers ---

  async function handleBrowser(method, args, mainWin) {
    switch (method) {
      case 'open':
        return true;
      case 'close':
      case 'shutdown':
        setTimeout(() => app.quit(), 200);
        return true;
      case 'restart':
        setTimeout(() => {
          app.relaunch();
          app.exit(0);
        }, 200);
        return true;
      case 'get_state': {
        const metrics = app.getAppMetrics?.() || [];
        return {
          name: app.getName(),
          version: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          pid: process.pid,
          metrics: metrics.slice(0, 5)
        };
      }
      case 'get_version':
        return app.getVersion();
      case 'get_engine_version':
        return process.versions.chrome;
      case 'get_capabilities':
      case 'get_features':
        return {
          ...getCapabilityCatalog(),
          features: { sandboxed: true, adBlocker: true, pdfSupport: true, incognitoMode: true, extensionsSupport: true },
        };
      case 'clear_cache':
      case 'clear_cookies':
      case 'clear_storage':
      case 'clear_browsing_data': {
        const sessions = [mainWin.webContents.session];
        for (const s of sessions) {
          await s.clearCache();
          await s.clearStorageData();
        }
        return true;
      }
      case 'get_processes':
      case 'get_memory_usage':
      case 'get_cpu_usage':
        return app.getAppMetrics?.() || [];
      case 'enable_agent_mode':
        agentModeEnabled = true;
        return true;
      case 'disable_agent_mode':
        agentModeEnabled = false;
        return true;
      case 'get_agent_mode':
        return agentModeEnabled;
      default:
        throw new Error(`Unsupported browser operation: ${method}`);
    }
  }

  async function handleWindow(method, args, mainWin) {
    const { id } = args;
    const targetWin = id ? BrowserWindow.fromId(Number(id)) : mainWin;
    if (!targetWin || targetWin.isDestroyed()) throw new Error('Target window not found or destroyed');

    switch (method) {
      case 'list':
        return BrowserWindow.getAllWindows().map(w => ({
          id: w.id,
          title: w.getTitle(),
          bounds: w.getBounds(),
          isFocused: w.isFocused(),
          isMinimized: w.isMinimized(),
          isMaximized: w.isMaximized()
        }));
      case 'create':
        if (typeof createWindow === 'function') {
          createWindow();
          return true;
        }
        throw new Error('createWindow callback not registered');
      case 'close':
        targetWin.close();
        return true;
      case 'focus':
        targetWin.focus();
        return true;
      case 'minimize':
        targetWin.minimize();
        return true;
      case 'maximize':
        targetWin.maximize();
        return true;
      case 'restore':
        targetWin.restore();
        return true;
      case 'fullscreen':
        targetWin.setFullScreen(true);
        return true;
      case 'exit_fullscreen':
        targetWin.setFullScreen(false);
        return true;
      case 'resize':
        targetWin.setSize(Number(args.width || 1200), Number(args.height || 800));
        return true;
      case 'move':
        targetWin.setPosition(Number(args.x || 0), Number(args.y || 0));
        return true;
      case 'get_bounds':
        return targetWin.getBounds();
      case 'set_bounds':
        targetWin.setBounds(args.bounds);
        return true;
      case 'get_state':
        return {
          id: targetWin.id,
          focused: targetWin.isFocused(),
          minimized: targetWin.isMinimized(),
          maximized: targetWin.isMaximized(),
          fullscreen: targetWin.isFullScreen()
        };
      case 'set_always_on_top':
        targetWin.setAlwaysOnTop(true);
        return true;
      case 'remove_always_on_top':
        targetWin.setAlwaysOnTop(false);
        return true;
      case 'set_title':
        targetWin.setTitle(String(args.title || 'Vastra'));
        return true;
      case 'capture': {
        const img = await targetWin.webContents.capturePage();
        return img.toDataURL();
      }
      default:
        throw new Error(`Unsupported window operation: ${method}`);
    }
  }

  async function handleTab(method, args, mainWin) {
    const { id } = args;

    switch (method) {
      case 'list': {
        const tabs = await mainWin.webContents.executeJavaScript(`(() => {
          try {
            const state = window.useTabStore?.getState();
            if (state) {
              return state.tabs.map(t => ({
                id: t.id,
                kind: t.kind,
                page: t.page || null,
                url: t.url || '',
                title: t.title || '',
                favicon: t.favicon || null,
                loading: t.loading || false,
                incognito: !!t.incognito,
                pinned: !!t.pinned,
                muted: !!t.muted,
                workspaceId: t.workspaceId || 'personal'
              }));
            }
          } catch (e) {}
          return [];
        })()`);
        return tabs || [];
      }
      case 'create': {
        const tabId = crypto.randomUUID();
        const requestedUrl = args.url || 'vastra://newtab';
        const googleAuthRejected = isGoogleAuthRejectedUrl(requestedUrl);
        const activate = args.activate !== false && args.background !== true;
        if (googleAuthRejected) {
          const existingTabs = await handleTab('list', {}, mainWin);
          const existingRecovery = existingTabs.find((tab) => tab.kind === 'page' && tab.page === 'google-auth');
          if (existingRecovery) {
            if (activate) await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().setActive(${JSON.stringify(existingRecovery.id)});`);
            return { id: existingRecovery.id, ready: true, url: 'vastra://google-auth', active: activate, recovered: true, reused: true };
          }
        }
        emitToRenderer('tab:open-request', {
          id: tabId,
          url: googleAuthRejected ? 'vastra://google-auth' : requestedUrl,
          workspaceId: args.workspaceId || null,
          incognito: !!args.incognito,
          activate,
        });
        // The renderer owns tab state and creates the WebContentsView in a
        // follow-up effect. Do not tell an agent the tab is ready before that
        // hand-off has actually completed.
        if (/^https?:/i.test(requestedUrl) && !googleAuthRejected) {
          await poll(() => !!viewForId(tabId), 5000, 50);
        } else {
          await poll(async () => mainWin.webContents.executeJavaScript(`!!window.useTabStore?.getState().tabs.find(t => t.id === ${JSON.stringify(tabId)})`), 5000, 50);
        }
        return { id: tabId, ready: true, url: googleAuthRejected ? 'vastra://google-auth' : requestedUrl, active: activate, ...(googleAuthRejected ? { recovered: true } : {}) };
      }
      case 'close':
        if (!id) throw new Error('Missing tab id');
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().close(${JSON.stringify(id)});`);
        return true;
      case 'close_others':
        if (!id) throw new Error('Missing tab id');
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().closeOthers?.(${JSON.stringify(id)});`);
        return true;
      case 'close_all':
        return mainWin.webContents.executeJavaScript(`(() => { const s=window.useTabStore?.getState(); if(!s)return false; for(const t of [...s.tabs]) s.close(t.id); return true; })()`);
      case 'activate':
      case 'switch':
        if (!id) throw new Error('Missing tab id');
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().setActive(${JSON.stringify(id)});`);
        return true;
      case 'duplicate':
        if (!id) throw new Error('Missing tab id');
        {
          const tabs = await handleTab('list', {}, mainWin);
          const source = tabs.find((tab) => tab.id === id);
          if (!source) throw new Error('Tab not found');
          return handleTab('create', { url: source.url || 'vastra://newtab', workspaceId: source.workspaceId, incognito: source.incognito }, mainWin);
        }
      case 'reload': {
        const view = viewForId(id);
        if (!view) throw new Error('Tab view not found');
        view.webContents.reload();
        return true;
      }
      case 'stop_loading': {
        const view = viewForId(id);
        if (!view) throw new Error('Tab view not found');
        view.webContents.stop();
        return true;
      }
      case 'pin':
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().update?.(${JSON.stringify(id)}, { pinned: true });`);
        return true;
      case 'unpin':
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().update?.(${JSON.stringify(id)}, { pinned: false });`);
        return true;
      case 'mute': {
        const view = viewForId(id);
        if (view) view.webContents.setAudioMuted(true);
        return true;
      }
      case 'unmute': {
        const view = viewForId(id);
        if (view) view.webContents.setAudioMuted(false);
        return true;
      }
      case 'move':
      case 'reorder': {
        const order = Array.isArray(args.ids) ? args.ids : null;
        if (order) return mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().reorder?.(${JSON.stringify(order)}); true`);
        const tabs = await handleTab('list', {}, mainWin);
        const from = tabs.findIndex((tab) => tab.id === id);
        if (from < 0) throw new Error('Tab not found');
        const to = Math.max(0, Math.min(tabs.length - 1, Number(args.index || 0)));
        const ids = tabs.map((tab) => tab.id);
        ids.splice(to, 0, ids.splice(from, 1)[0]);
        return mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().reorder?.(${JSON.stringify(ids)}); true`);
      }
      case 'get_state':
      case 'get_url':
      case 'get_title':
      case 'get_favicon':
      case 'get_index': {
        const view = viewForId(id);
        const tabs = await handleTab('list', {}, mainWin);
        const stateTab = tabs.find((tab) => tab.id === id) || {};
        const state = {
          id,
          url: view ? view.webContents.getURL() : stateTab.url || '',
          title: view ? view.webContents.getTitle() : stateTab.title || '',
          favicon: stateTab.favicon || null,
          index: tabs.findIndex((tab) => tab.id === id),
          loading: view ? view.webContents.isLoading() : !!stateTab.loading,
          pinned: !!stateTab.pinned,
          muted: view ? view.webContents.isAudioMuted?.() || false : !!stateTab.muted,
        };
        if (method === 'get_url') return state.url;
        if (method === 'get_title') return state.title;
        if (method === 'get_favicon') return state.favicon;
        if (method === 'get_index') return state.index;
        return state;
      }
      default:
        throw new Error(`Unsupported tab operation: ${method}`);
    }
  }

  async function handleNavigation(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);

    switch (method) {
      case 'go': {
        const url = normalizeUrl(args.url);
        const googleAuthRejected = isGoogleAuthRejectedUrl(url);
        if (!view) throw new Error('Tab view not found');
        if (googleAuthRejected) {
          await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().replaceWithPage(${JSON.stringify(id)}, 'google-auth', 'Google sign-in');`);
          return { url: 'vastra://google-auth', recovered: true };
        }
        try {
          await view.webContents.loadURL(url);
        } catch (error) {
          // Electron rejects the load promise for Google's intentional
          // embedded-user-agent 400 page. The tab manager still emits the
          // recovery signal, so report a successful supported handoff instead
          // of turning that expected provider response into an agent failure.
          if (!isGoogleAuthRejectedUrl(view.webContents.getURL())) throw error;
        }
        await mainWin.webContents.executeJavaScript(`window.useTabStore?.getState().update(${JSON.stringify(id)}, { url: ${JSON.stringify(url)} });`);
        return { url };
      }
      case 'back':
        if (!view) throw new Error('Tab view not found');
        view.webContents.goBack();
        return true;
      case 'forward':
        if (!view) throw new Error('Tab view not found');
        view.webContents.goForward();
        return true;
      case 'reload':
        if (!view) throw new Error('Tab view not found');
        view.webContents.reload();
        return true;
      case 'hard_reload':
        if (!view) throw new Error('Tab view not found');
        view.webContents.reloadIgnoringCache();
        return true;
      case 'stop':
        if (!view) throw new Error('Tab view not found');
        view.webContents.stop();
        return true;
      case 'wait_for_navigation':
        if (!view) throw new Error('Tab view not found');
        await poll(async () => !view.webContents.isLoading(), args.timeout || 8000);
        return { url: view.webContents.getURL(), title: view.webContents.getTitle() };
      case 'wait_for_url':
        if (!view) throw new Error('Tab view not found');
        return poll(() => {
          const current = view.webContents.getURL();
          return current.includes(String(args.url || args.pattern || '')) ? current : null;
        }, args.timeout || 8000);
      case 'wait_for_domain':
        if (!view) throw new Error('Tab view not found');
        return poll(() => {
          try {
            const current = new URL(view.webContents.getURL());
            return current.hostname === String(args.domain || '').replace(/^www\./, '') || current.hostname.endsWith(`.${String(args.domain || '').replace(/^www\./, '')}`) ? current.href : null;
          } catch { return null; }
        }, args.timeout || 8000);
      case 'get_current_url':
        return view ? view.webContents.getURL() : '';
      case 'get_navigation_state':
        if (!view) throw new Error('Tab view not found');
        return { url: view.webContents.getURL(), title: view.webContents.getTitle(), loading: view.webContents.isLoading(), canGoBack: view.webContents.canGoBack(), canGoForward: view.webContents.canGoForward() };
      case 'open_in_new_tab':
        return handleTab('create', args, mainWin);
      case 'open_external': {
        if (!shell) throw new Error('External navigation is unavailable');
        const url = normalizeUrl(args.url);
        if (!/^https?:/i.test(url)) throw new Error('Only HTTP(S) URLs can be opened externally');
        await shell.openExternal(url);
        return { opened: true, url };
      }
      case 'replace_url':
        return handleNavigation('go', args, mainWin);
      default:
        throw new Error(`Unsupported navigation operation: ${method}`);
    }
  }

  async function handleHistory(method, args, mainWin) {
    switch (method) {
      case 'list': {
        const list = await mainWin.webContents.executeJavaScript(`window.useHistoryStore?.getState()?.entries || [];`);
        return list || [];
      }
      case 'get': {
        const list = await handleHistory('list', {}, mainWin);
        return list.find((item) => item.id === args.id || item.url === args.url) || null;
      }
      case 'back': {
        const tabs = await handleTab('list', {}, mainWin);
        const tab = tabs.find((item) => item.id === args.id);
        if (!tab) throw new Error('Tab not found');
        return handleNavigation('back', args, mainWin);
      }
      case 'forward':
        return handleNavigation('forward', args, mainWin);
      case 'go': {
        const view = viewForId(args.id);
        if (!view) throw new Error('Tab view not found');
        const offset = Number(args.offset || 0);
        if (offset < 0) for (let i = 0; i < Math.abs(offset); i += 1) view.webContents.goBack();
        else for (let i = 0; i < offset; i += 1) view.webContents.goForward();
        return true;
      }
      case 'clear':
        await mainWin.webContents.executeJavaScript(`window.useHistoryStore?.getState()?.clear?.();`);
        return true;
      case 'add':
        await mainWin.webContents.executeJavaScript(`window.useHistoryStore?.getState()?.add?.({ url: ${JSON.stringify(args.url)}, title: ${JSON.stringify(args.title || args.url)}, ts: Date.now() });`);
        return true;
      case 'delete_item':
      case 'delete':
        await mainWin.webContents.executeJavaScript(`(() => { const store=window.useHistoryStore; const s=store?.getState(); if(!s)return false; store.setState({entries:s.entries.filter(item => item.id !== ${JSON.stringify(args.id || '')} && item.url !== ${JSON.stringify(args.url || '')})}); return true; })()`);
        return true;
      case 'search': {
        const list = await handleHistory('list', {}, mainWin);
        const query = String(args.query || '').toLowerCase();
        return (list || []).filter(i => (i.url || '').toLowerCase().includes(query) || (i.title || '').toLowerCase().includes(query));
      }
      case 'get_current_position': {
        const view = viewForId(args.id);
        if (!view) throw new Error('Tab view not found');
        return { canGoBack: view.webContents.canGoBack(), canGoForward: view.webContents.canGoForward(), url: view.webContents.getURL() };
      }
      default:
        throw new Error(`Unsupported history operation: ${method}`);
    }
  }

  async function handleBookmarks(method, args, mainWin) {
    switch (method) {
      case 'list': {
        const list = await mainWin.webContents.executeJavaScript(`window.useBookmarksStore?.getState()?.bookmarks || [];`);
        return list || [];
      }
      case 'get': {
        const list = await handleBookmarks('list', {}, mainWin);
        return list.find((item) => item.id === args.id || item.url === args.url) || null;
      }
      case 'create':
      case 'add':
        await mainWin.webContents.executeJavaScript(`window.useBookmarksStore?.getState()?.add?.({ url: ${JSON.stringify(args.url)}, title: ${JSON.stringify(args.title || args.url)} });`);
        return true;
      case 'delete':
      case 'remove':
        await mainWin.webContents.executeJavaScript(`window.useBookmarksStore?.getState()?.remove?.(${JSON.stringify(args.id)});`);
        return true;
      case 'update':
        await mainWin.webContents.executeJavaScript(`window.useBookmarksStore?.getState()?.edit?.(${JSON.stringify(args.id)}, ${JSON.stringify(args.patch || { title: args.title, url: args.url, folder: args.folder })});`);
        return true;
      case 'open': {
        const bookmark = await handleBookmarks('get', args, mainWin);
        if (!bookmark) throw new Error('Bookmark not found');
        return args.newTab === false ? handleNavigation('go', { id: args.tabId || args.id, url: bookmark.url }, mainWin) : handleTab('create', { url: bookmark.url }, mainWin);
      }
      case 'search': {
        const list = await mainWin.webContents.executeJavaScript(`window.useBookmarksStore?.getState()?.bookmarks || [];`);
        const query = String(args.query || '').toLowerCase();
        return (list || []).filter(i => (i.url || '').toLowerCase().includes(query) || (i.title || '').toLowerCase().includes(query));
      }
      default:
        throw new Error(`Unsupported bookmarks operation: ${method}`);
    }
  }

  async function handlePage(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'get_snapshot': {
        const img = await view.webContents.capturePage();
        return img.toDataURL();
      }
      case 'get_html':
        return view.webContents.executeJavaScript('document.documentElement.outerHTML');
      case 'get_text':
      case 'get_visible_text':
        return view.webContents.executeJavaScript('document.body.innerText');
      case 'get_title':
        return view.webContents.getTitle();
      case 'get_url':
        return view.webContents.getURL();
      case 'get_metadata':
        return view.webContents.executeJavaScript(`(() => {
          const desc = document.querySelector('meta[name="description"]')?.content || '';
          const lang = document.documentElement.lang || '';
          return { title: document.title, url: location.href, description: desc, language: lang };
        })()`);
      case 'get_dimensions':
      case 'get_viewport':
        return view.webContents.executeJavaScript('({ width: window.innerWidth, height: window.innerHeight })');
      case 'get_interactive_elements':
        return handleLocator('find_all', { id, selector: 'button, a[href], input, select, textarea, [role], [contenteditable="true"], [tabindex]' }, mainWin);
      default:
        throw new Error(`Unsupported page operation: ${method}`);
    }
  }

  async function handleAccessibility(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'get_tree':
      case 'get_snapshot':
      case 'get_interactive_nodes': {
        const script = `(() => {
          const isAccessible = (el) => {
            if (['button', 'input', 'select', 'textarea', 'a'].includes(el.tagName.toLowerCase())) return true;
            if (el.hasAttribute('role')) return true;
            if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return true;
            return false;
          };
          const nodes = [];
          document.querySelectorAll('*').forEach(el => {
            if (isAccessible(el)) {
              nodes.push({
                tagName: el.tagName.toLowerCase(),
                role: el.getAttribute('role') || el.tagName.toLowerCase(),
                label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 50)
              });
            }
          });
          return { role: 'document', label: document.title, children: nodes };
        })()`;
        return view.webContents.executeJavaScript(script);
      }
      default:
        return { role: 'document', label: 'Stubbed Accessibility Node', children: [] };
    }
  }

  async function handleLocator(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    let selector = args.selector;
    switch (method) {
      case 'find':
      case 'find_all':
        selector = args.selector;
        break;
      case 'by_id':
        selector = `#${args.selector}`;
        break;
      case 'by_text':
        selector = `text=${args.selector}`;
        break;
      case 'by_role':
        selector = `role=${args.selector}`;
        break;
      case 'by_label':
        selector = `label=${args.selector}`;
        break;
      case 'by_placeholder':
        selector = `placeholder=${args.selector}`;
        break;
      case 'by_css':
        selector = args.selector;
        break;
      case 'by_xpath':
        selector = `xpath=${args.selector}`;
        break;
      case 'exists': {
        const list = await handleLocator('find', args, mainWin);
        return list.length > 0;
      }
      default:
        throw new Error(`Unsupported locator operation: ${method}`);
    }

    const script = `(() => {
      window.__vastraElements = window.__vastraElements || {
        map: new Map(),
        counter: 0,
        get(id) { return this.map.get(id); },
        add(el) {
          for (const [id, value] of this.map.entries()) {
            if (value === el) return id;
          }
          const id = "vstr-el-" + (this.counter++);
          this.map.set(id, el);
          return id;
        }
      };

      const getXPath = (el) => {
        if (!el || el.nodeType !== 1) return '';
        if (el === document.body) return '/html/body';
        let ix = 0;
        const siblings = el.parentNode ? el.parentNode.childNodes : [];
        for (let i = 0; i < siblings.length; i++) {
          const sibling = siblings[i];
          if (sibling === el) {
            const parentPath = el.parentNode ? getXPath(el.parentNode) : '';
            return parentPath + '/' + el.tagName.toLowerCase() + '[' + (ix + 1) + ']';
          }
          if (sibling.nodeType === 1 && sibling.tagName === el.tagName) {
            ix++;
          }
        }
        return '';
      };

      const query = (selector) => {
        let elements = [];
        const traverseShadow = (root, checkFn) => {
          const traverse = (node) => {
            if (!node) return;
            if (node.nodeType === 1) {
              if (checkFn(node)) elements.push(node);
              if (node.shadowRoot) traverse(node.shadowRoot);
            }
            let child = node.firstChild;
            while (child) {
              traverse(child);
              child = child.nextSibling;
            }
          };
          traverse(root);
        };

        try {
          if (selector.startsWith('xpath=')) {
            const xpath = selector.slice(6);
            const result = document.evaluate(xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
            for (let i = 0; i < result.snapshotLength; i++) {
              elements.push(result.snapshotItem(i));
            }
          } else if (selector.startsWith('text=')) {
            const searchText = selector.slice(5).toLowerCase();
            traverseShadow(document, (node) => {
              const tags = ['button', 'a', 'input', 'label', 'select', 'textarea', 'summary'];
              const role = node.getAttribute('role');
              const hasInteractiveRole = ['button', 'link', 'menuitem', 'option', 'tab', 'checkbox', 'radio'].includes(role);
              const isClickable = node.hasAttribute('onclick') || node.hasAttribute('tabindex');
              if (tags.includes(node.tagName.toLowerCase()) || hasInteractiveRole || isClickable) {
                return (node.textContent || '').toLowerCase().includes(searchText);
              }
              return false;
            });
          } else if (selector.startsWith('role=')) {
            const role = selector.slice(5).toLowerCase();
            traverseShadow(document, (node) => {
              const implicitRole = ({A:'link',BUTTON:'button',INPUT:node.type==='checkbox'?'checkbox':node.type==='radio'?'radio':'textbox',SELECT:'combobox',TEXTAREA:'textbox',H1:'heading',H2:'heading',H3:'heading',H4:'heading',H5:'heading',H6:'heading',NAV:'navigation',MAIN:'main',FORM:'form'}[node.tagName]||'');
              const r = node.getAttribute('role') || implicitRole || node.tagName.toLowerCase();
              return r === role;
            });
          } else if (selector.startsWith('label=')) {
            let label = selector.slice(6).toLowerCase();
            if ((label.startsWith('"') && label.endsWith('"')) || (label.startsWith("'") && label.endsWith("'"))) {
              label = label.slice(1, -1);
            }
            traverseShadow(document, (node) => {
              const tags = ['button', 'a', 'input', 'textarea', 'select'];
              const accessibleRole = node.getAttribute('role');
              const hasInteractiveRole = ['button', 'textbox', 'combobox', 'checkbox', 'radio', 'searchbox', 'spinbutton', 'slider'].includes(accessibleRole);
              if (tags.includes(node.tagName.toLowerCase()) || hasInteractiveRole || node.isContentEditable) {
                const getLabel = (item) => {
                  if (item.getAttribute('aria-label')) return item.getAttribute('aria-label');
                  if (item.getAttribute('aria-labelledby')) {
                    const ref = document.getElementById(item.getAttribute('aria-labelledby'));
                    if (ref) return ref.textContent;
                  }
                  if (item.getAttribute('placeholder')) return item.getAttribute('placeholder');
                  if (item.getAttribute('title')) return item.getAttribute('title');
                  return item.textContent || item.value || '';
                };
                return getLabel(node).toLowerCase().includes(label);
              }
              return false;
            });
          } else if (selector.startsWith('placeholder=')) {
            let ph = selector.slice(12).toLowerCase();
            if ((ph.startsWith('"') && ph.endsWith('"')) || (ph.startsWith("'") && ph.endsWith("'"))) {
              ph = ph.slice(1, -1);
            }
            traverseShadow(document, (node) => {
              const p = node.getAttribute('placeholder');
              return p && p.toLowerCase().includes(ph);
            });
          } else {
            traverseShadow(document, (node) => {
              try {
                return node.matches(selector);
              } catch (e) {
                return false;
              }
            });
          }
        } catch (e) {
          console.error(e);
        }

        return elements.map(el => {
          const id = window.__vastraElements.add(el);
          const rect = el.getBoundingClientRect();
          const attribs = {};
          for (const attr of el.attributes) {
            attribs[attr.name] = attr.value;
          }
          let options = undefined;
          if (el.tagName.toLowerCase() === 'select') {
            options = Array.from(el.options).map(o => ({ value: o.value, text: o.text }));
          }
          let obstructed = false;
          try {
            const w = rect.width;
            const h = rect.height;
            const points = [
              { x: rect.left + w / 2, y: rect.top + h / 2 },
              { x: rect.left + w * 0.1, y: rect.top + h * 0.1 },
              { x: rect.left + w * 0.9, y: rect.top + h * 0.1 },
              { x: rect.left + w * 0.1, y: rect.top + h * 0.9 },
              { x: rect.left + w * 0.9, y: rect.top + h * 0.9 }
            ];
            let clearPointFound = false;
            for (const p of points) {
              const cx = Math.round(p.x);
              const cy = Math.round(p.y);
              if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) continue;
              const elAtPoint = document.elementFromPoint(cx, cy);
              if (elAtPoint && (elAtPoint === el || el.contains(elAtPoint) || elAtPoint.contains(el))) {
                clearPointFound = true;
                break;
              }
            }
            obstructed = !clearPointFound;
          } catch (e) {}
          return {
            id,
            tagName: el.tagName.toLowerCase(),
            text: (el.textContent || '').trim().slice(0, 100),
            role: el.getAttribute('role') || el.tagName.toLowerCase(),
            placeholder: el.getAttribute('placeholder') || '',
            value: el.value || '',
            checked: el.checked || false,
            disabled: el.disabled || false,
            options,
            obstructed,
            bounds: {
              x: Math.round(rect.left),
              y: Math.round(rect.top),
              width: Math.round(rect.width),
              height: Math.round(rect.height)
            },
            fingerprint: {
              tagName: el.tagName.toLowerCase(),
              id: el.id || '',
              className: el.className || '',
              xpath: getXPath(el),
              text: (el.textContent || '').trim().slice(0, 30),
              role: el.getAttribute('role') || el.tagName.toLowerCase(),
              placeholder: el.getAttribute('placeholder') || '',
              parentTagName: el.parentNode ? el.parentNode.tagName.toLowerCase() : '',
              attributes: attribs
            }
          };
        });
      };

      return query(${JSON.stringify(selector)});
    })()`;

    const result = await view.webContents.executeJavaScript(script);
    if (Array.isArray(result)) {
      for (const el of result) {
        if (el && el.id && el.fingerprint) {
          elementMemory.set(el.id, el.fingerprint);
        }
      }
    }
    return result;
  }

  async function resolveElement(id, elementId, view) {
    const exists = await view.webContents.executeJavaScript(`!!window.__vastraElements?.get(${JSON.stringify(elementId)})`);
    if (exists) return elementId;

    const fp = elementMemory.get(elementId);
    if (!fp) throw new Error(`Element ${elementId} not found`);

    log(`[SELF-HEALING]: Element ${elementId} went missing. Attempting fuzzy reacquisition...`);
    const reacquired = await handleElement('reacquire', { id, fingerprint: fp }, null);
    if (reacquired && reacquired.id) {
      log(`[SELF-HEALING]: Successfully reacquired element. New ID: ${reacquired.id}`);
      elementMemory.set(elementId, fp);
      return reacquired.id;
    }
    throw new Error(`Element ${elementId} not found and self-healing reacquisition failed`);
  }

  async function handleElement(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    let elementId = args.elementId;
    if (method !== 'reacquire' && method !== 'reidentify' && method !== 'exists' && method !== 'get') {
      elementId = await resolveElement(id, elementId, view);
    }

    switch (method) {
      case 'click': {
        const rect = await view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (!el) return null;
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          try { el.focus({ preventScroll: true }); } catch (e) {}
          const r = el.getBoundingClientRect();
          const w = r.width;
          const h = r.height;
          const points = [
            { x: r.left + w / 2, y: r.top + h / 2 },
            { x: r.left + w * 0.1, y: r.top + h * 0.1 },
            { x: r.left + w * 0.9, y: r.top + h * 0.1 },
            { x: r.left + w * 0.1, y: r.top + h * 0.9 },
            { x: r.left + w * 0.9, y: r.top + h * 0.9 }
          ];
          let clearPoint = null;
          for (const p of points) {
            const cx = Math.round(p.x);
            const cy = Math.round(p.y);
            if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) continue;
            const elAtPoint = document.elementFromPoint(cx, cy);
            if (elAtPoint && (elAtPoint === el || el.contains(elAtPoint) || elAtPoint.contains(el))) {
              clearPoint = { x: cx, y: cy };
              break;
            }
          }
          return {
            x: Math.round(r.left + r.width/2),
            y: Math.round(r.top + r.height/2),
            clearPoint,
            fallbackClicked: clearPoint ? false : (() => { try { el.click(); return true; } catch(e) { return false; } })()
          };
        })()`);
        if (!rect) throw new Error('Element not found or not visible');
        if (rect.clearPoint) {
          let clickedWithCdp = false;
          const dbg = view.webContents.debugger;
          const wasAttached = dbg?.isAttached?.() || false;
          try {
            try { view.webContents.focus(); } catch (e) {}
            if (!wasAttached) dbg.attach();
            await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.clearPoint.x, y: rect.clearPoint.y });
            await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.clearPoint.x, y: rect.clearPoint.y, button: 'left', clickCount: 1 });
            await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.clearPoint.x, y: rect.clearPoint.y, button: 'left', clickCount: 1 });
            clickedWithCdp = true;
          } catch (e) {
            log('CDP element click failed, using DOM fallback', e.message);
          } finally {
            if (!wasAttached) try { dbg.detach(); } catch (e) {}
          }
          if (clickedWithCdp) return { clicked: true, method: 'cdp' };
          const fallback = await view.webContents.executeJavaScript(`(() => { const el=window.__vastraElements?.get(${JSON.stringify(elementId)}); if(!el)return false; el.click(); return true; })()`);
          if (!fallback) throw new Error('Element could not be clicked');
          return { clicked: true, method: 'dom-fallback' };
        }
        if (!rect.clearPoint && !rect.fallbackClicked) throw new Error('Element is obstructed and could not be clicked');
        return { clicked: true, method: 'dom-fallback' };
      }
      case 'type': {
        await view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (el) {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            el.focus();
          }
        })()`);
        const text = String(args.text || '');
        if (!text) throw new Error('Missing text');
        if (typeof view.webContents.insertText === 'function') {
          await view.webContents.insertText(text);
        } else {
          for (const char of text) view.webContents.sendInputEvent({ type: 'char', keyCode: char });
        }
        return { typed: text.length };
      }
      case 'clear': {
        await view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (el) {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            el.focus();
            if (el.isContentEditable) {
              el.innerHTML = '';
            } else {
              el.value = '';
            }
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
        })()`);
        return true;
      }
      case 'get':
      case 'exists':
        return view.webContents.executeJavaScript(`!!window.__vastraElements?.get(${JSON.stringify(elementId)})`);
      case 'is_visible':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })()`);
      case 'is_enabled':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          return el ? !el.disabled : false;
        })()`);
      case 'is_checked':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          return el ? !!el.checked : false;
        })()`);
      case 'get_role':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          return el ? el.getAttribute('role') || el.tagName.toLowerCase() : '';
        })()`);
      case 'get_text':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          return el ? el.textContent : '';
        })()`);
      case 'get_bounds':
        return view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
        })()`);
      case 'scroll_into_view':
        await view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
          if (el) el.scrollIntoView({ block: 'center', inline: 'center' });
        })()`);
        return true;
      case 'reidentify':
      case 'reacquire': {
        const fingerprint = args.fingerprint || elementMemory.get(String(args.elementId || ''));
        if (!fingerprint) throw new Error(`No saved fingerprint for ${args.elementId || 'the requested element'}`);
        const script = `(() => {
          window.__vastraElements = window.__vastraElements || {
            map: new Map(),
            counter: 0,
            get(id) { return this.map.get(id); },
            add(el) {
              for (const [id, value] of this.map.entries()) {
                if (value === el) return id;
              }
              const id = "vstr-el-" + (this.counter++);
              this.map.set(id, el);
              return id;
            }
          };

          const reacquire = (fp) => {
            let candidate = null;
            try {
              const res = document.evaluate(fp.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
              candidate = res.singleNodeValue;
            } catch(e) {}

            if (candidate && candidate.tagName.toLowerCase() === fp.tagName) {
              return candidate;
            }

            if (fp.id) {
              const el = document.getElementById(fp.id);
              if (el && el.tagName.toLowerCase() === fp.tagName) {
                return el;
              }
            }

            const all = document.getElementsByTagName(fp.tagName);
            let bestScore = -1;
            let bestMatch = null;
            for (const el of all) {
              let score = 0;
              if ((el.textContent || '').trim().slice(0, 30) === fp.text.slice(0, 30)) score += 10;
              if (fp.id && el.id === fp.id) score += 15;
              if (fp.className && el.className === fp.className) score += 5;
              if (fp.role && el.getAttribute('role') === fp.role) score += 5;
              if (fp.placeholder && el.getAttribute('placeholder') === fp.placeholder) score += 5;
              if (el.parentNode && el.parentNode.tagName.toLowerCase() === fp.parentTagName) score += 3;

              if (score > bestScore && score >= 5) {
                bestScore = score;
                bestMatch = el;
              }
            }
            return bestMatch;
          };

          const matched = reacquire(${JSON.stringify(fingerprint)});
          if (!matched) return null;

          const elId = window.__vastraElements.add(matched);
          const rect = matched.getBoundingClientRect();
          return {
            id: elId,
            tagName: matched.tagName.toLowerCase(),
            text: (matched.textContent || '').trim().slice(0, 100),
            bounds: {
              x: Math.round(rect.left),
              y: Math.round(rect.top),
              width: Math.round(rect.width),
              height: Math.round(rect.height)
            }
          };
        })()`;
        const result = await view.webContents.executeJavaScript(script);
        if (result?.id) elementMemory.set(result.id, fingerprint);
        return result;
      }
      default:
        throw new Error(`Unsupported element operation: ${method}`);
    }
  }

  async function handleMouse(method, args, mainWin) {
    const { id, x, y } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'move':
        view.webContents.sendInputEvent({ type: 'mouseMove', x: Number(x), y: Number(y) });
        return true;
      case 'click':
        view.webContents.sendInputEvent({ type: 'mouseDown', x: Number(x), y: Number(y), button: 'left', clickCount: 1 });
        view.webContents.sendInputEvent({ type: 'mouseUp', x: Number(x), y: Number(y), button: 'left', clickCount: 1 });
        return true;
      case 'double_click':
        view.webContents.sendInputEvent({ type: 'mouseDown', x: Number(x), y: Number(y), button: 'left', clickCount: 2 });
        view.webContents.sendInputEvent({ type: 'mouseUp', x: Number(x), y: Number(y), button: 'left', clickCount: 2 });
        return true;
      case 'right_click':
        view.webContents.sendInputEvent({ type: 'mouseDown', x: Number(x), y: Number(y), button: 'right', clickCount: 1 });
        view.webContents.sendInputEvent({ type: 'mouseUp', x: Number(x), y: Number(y), button: 'right', clickCount: 1 });
        return true;
      case 'middle_click':
        view.webContents.sendInputEvent({ type: 'mouseDown', x: Number(x), y: Number(y), button: 'middle', clickCount: 1 });
        view.webContents.sendInputEvent({ type: 'mouseUp', x: Number(x), y: Number(y), button: 'middle', clickCount: 1 });
        return true;
      case 'down':
        view.webContents.sendInputEvent({ type: 'mouseDown', x: Number(x), y: Number(y), button: 'left', clickCount: 1 });
        return true;
      case 'up':
        view.webContents.sendInputEvent({ type: 'mouseUp', x: Number(x), y: Number(y), button: 'left', clickCount: 1 });
        return true;
      case 'hover':
        view.webContents.sendInputEvent({ type: 'mouseMove', x: Number(x), y: Number(y) });
        return true;
      case 'scroll':
      case 'wheel':
        view.webContents.sendInputEvent({ type: 'mouseWheel', x: Number(x || 0), y: Number(y || 0), deltaX: Number(args.deltaX || 0), deltaY: Number(args.deltaY || args.amount || 0), canScroll: true });
        return true;
      case 'drag':
      case 'drag_to': {
        const startX = Number(args.startX ?? x ?? 0);
        const startY = Number(args.startY ?? y ?? 0);
        const endX = Number(args.endX ?? args.toX ?? 0);
        const endY = Number(args.endY ?? args.toY ?? 0);
        view.webContents.sendInputEvent({ type: 'mouseMove', x: startX, y: startY });
        view.webContents.sendInputEvent({ type: 'mouseDown', x: startX, y: startY, button: 'left', clickCount: 1 });
        view.webContents.sendInputEvent({ type: 'mouseMove', x: endX, y: endY, button: 'left' });
        view.webContents.sendInputEvent({ type: 'mouseUp', x: endX, y: endY, button: 'left', clickCount: 1 });
        return true;
      }
      case 'move_to_element':
      case 'click_element': {
        const bounds = await handleElement('get_bounds', args, mainWin);
        if (!bounds) throw new Error('Element not found');
        const point = { id, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
        return method === 'click_element' ? handleMouse('click', point, mainWin) : handleMouse('move', point, mainWin);
      }
      default:
        throw new Error(`Unsupported mouse operation: ${method}`);
    }
  }

  async function handleKeyboard(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'press':
      case 'hotkey':
      case 'shortcut':
        view.webContents.sendInputEvent({ type: 'keyDown', keyCode: args.key });
        view.webContents.sendInputEvent({ type: 'keyUp', keyCode: args.key });
        return true;
      case 'down':
        view.webContents.sendInputEvent({ type: 'keyDown', keyCode: args.key });
        return true;
      case 'up':
        view.webContents.sendInputEvent({ type: 'keyUp', keyCode: args.key });
        return true;
      case 'type':
      case 'insert_text':
      case 'write':
        if (typeof view.webContents.insertText === 'function') await view.webContents.insertText(String(args.text || ''));
        else for (const char of String(args.text || '')) view.webContents.sendInputEvent({ type: 'char', keyCode: char });
        return true;
      case 'copy':
      case 'cut':
      case 'select_all':
      case 'undo':
      case 'redo': {
        const key = { copy: 'C', cut: 'X', select_all: 'A', undo: 'Z', redo: 'Y' }[method];
        view.webContents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: ['control'] });
        view.webContents.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: ['control'] });
        return true;
      }
      case 'paste':
        if (typeof view.webContents.insertText === 'function') await view.webContents.insertText(clipboard.readText());
        return true;
      case 'escape':
      case 'enter':
      case 'tab':
      case 'shift_tab': {
        const key = method === 'escape' ? 'Escape' : method === 'enter' ? 'Enter' : 'Tab';
        const modifiers = method === 'shift_tab' ? ['shift'] : [];
        view.webContents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
        view.webContents.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
        return true;
      }
      default:
        throw new Error(`Unsupported keyboard operation: ${method}`);
    }
  }

  async function handleTouch(method, args, mainWin) {
    const { id, x, y } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    const debuggerApi = view.webContents.debugger;
    const wasAttached = debuggerApi.isAttached?.() || false;
    const dispatch = (type, touchPoints) => debuggerApi.sendCommand('Input.dispatchTouchEvent', { type, touchPoints });
    try {
      if (!wasAttached) debuggerApi.attach();
      const start = { x: Number(args.startX ?? x ?? 0), y: Number(args.startY ?? y ?? 0) };
      if (['tap', 'double_tap', 'long_press'].includes(method)) {
        const taps = method === 'double_tap' ? 2 : 1;
        for (let index = 0; index < taps; index += 1) {
          await dispatch('touchStart', [start]);
          if (method === 'long_press') await new Promise((resolve) => setTimeout(resolve, Math.min(1500, Number(args.duration || 600))));
          await dispatch('touchEnd', []);
        }
        return true;
      }
      if (method === 'swipe' || method === 'drag') {
        const end = { x: Number(args.endX ?? args.toX ?? start.x), y: Number(args.endY ?? args.toY ?? start.y) };
        await dispatch('touchStart', [start]);
        for (let step = 1; step <= 6; step += 1) {
          await dispatch('touchMove', [{ x: start.x + ((end.x - start.x) * step / 6), y: start.y + ((end.y - start.y) * step / 6) }]);
        }
        await dispatch('touchEnd', []);
        return true;
      }
      throw new Error(`Unsupported touch operation: ${method}`);
    } finally {
      if (!wasAttached) try { debuggerApi.detach(); } catch {}
    }
  }

  async function handleScroll(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'up':
        await view.webContents.executeJavaScript('window.scrollBy(0, -200)');
        return true;
      case 'down':
        await view.webContents.executeJavaScript('window.scrollBy(0, 200)');
        return true;
      case 'left':
        await view.webContents.executeJavaScript('window.scrollBy(-200, 0)');
        return true;
      case 'right':
        await view.webContents.executeJavaScript('window.scrollBy(200, 0)');
        return true;
      case 'to_top':
      case 'to':
        await view.webContents.executeJavaScript('window.scrollTo(0, 0)');
        return true;
      case 'to_bottom':
        await view.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight)');
        return true;
      case 'by':
        await view.webContents.executeJavaScript(`window.scrollBy(${Number(args.x || 0)}, ${Number(args.y || 0)})`);
        return true;
      case 'to_element':
        await view.webContents.executeJavaScript(`(() => {
          const el = window.__vastraElements?.get(${JSON.stringify(args.elementId)});
          if (el) el.scrollIntoView({ block: 'center', inline: 'center' });
        })()`);
        return true;
      default:
        throw new Error(`Unsupported scroll operation: ${method}`);
    }
  }

  async function handleInteraction(method, args, mainWin) {
    const { id, elementId, selector, text } = args;
    switch (method) {
      case 'click':
        if (elementId) return handleAction('element.click', { id, elementId });
        const list = await handleAction('locator.find', { id, selector });
        if (list.length > 0) return handleAction('element.click', { id, elementId: list[0].id });
        throw new Error('Element not found for click');
      case 'type':
      case 'fill':
        if (elementId) return handleAction('element.type', { id, elementId, text });
        const listT = await handleAction('locator.find', { id, selector });
        if (listT.length > 0) return handleAction('element.type', { id, elementId: listT[0].id, text });
        throw new Error('Element not found for type');
      case 'clear':
        if (elementId) return handleAction('element.clear', { id, elementId });
        const listC = await handleAction('locator.find', { id, selector });
        if (listC.length > 0) return handleAction('element.clear', { id, elementId: listC[0].id });
        throw new Error('Element not found for clear');
      default:
        throw new Error(`Unsupported interaction operation: ${method}`);
    }
  }

  async function handleForms(method, args, mainWin) {
    const { id } = args;
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');

    switch (method) {
      case 'list':
        return view.webContents.executeJavaScript(`(() => {
          return Array.from(document.querySelectorAll('form')).map((f, i) => ({
            id: 'form-' + i,
            action: f.action,
            fieldsCount: f.querySelectorAll('input, select, textarea').length
          }));
        })()`);
      case 'autofill':
      case 'fill':
      case 'set_values': {
        const { values } = args;
        const script = `(() => {
          const values = ${JSON.stringify(values || {})};
          const traverseShadow = (root, checkFn, collect) => {
            const traverse = (node) => {
              if (!node) return;
              if (node.nodeType === 1) {
                if (checkFn(node)) collect.push(node);
                if (node.shadowRoot) traverse(node.shadowRoot);
              }
              let child = node.firstChild;
              while (child) {
                traverse(child);
                child = child.nextSibling;
              }
            };
            traverse(root);
          };

          const inputs = [];
          traverseShadow(document, (node) => {
            const tag = node.tagName.toLowerCase();
            return ['input', 'select', 'textarea'].includes(tag) && !['submit', 'button', 'image', 'hidden'].includes(node.type);
          }, inputs);

          const getLabels = (el) => {
            const list = [];
            if (el.id) {
              const label = document.querySelector('label[for="' + el.id + '"]');
              if (label) list.push(label.textContent);
            }
            let parent = el.parentNode;
            while (parent) {
              if (parent.tagName && parent.tagName.toLowerCase() === 'label') {
                list.push(parent.textContent);
              }
              parent = parent.parentNode;
            }
            if (el.getAttribute('aria-label')) list.push(el.getAttribute('aria-label'));
            if (el.getAttribute('placeholder')) list.push(el.getAttribute('placeholder'));
            if (el.name) list.push(el.name);
            if (el.id) list.push(el.id);
            return list.map(s => s.trim().toLowerCase()).filter(Boolean);
          };

          let filledCount = 0;
          for (const [key, val] of Object.entries(values)) {
            const searchKey = key.toLowerCase().trim();
            let bestMatch = null;
            let bestScore = -1;

            for (const el of inputs) {
              const labels = getLabels(el);
              for (const lbl of labels) {
                let score = 0;
                if (lbl === searchKey) score = 100;
                else if (lbl.includes(searchKey)) score = 50;
                
                if (score > bestScore) {
                  bestScore = score;
                  bestMatch = el;
                }
              }
            }

            if (bestMatch && bestScore >= 50) {
              bestMatch.focus();
              if (bestMatch.tagName.toLowerCase() === 'select') {
                const opt = Array.from(bestMatch.options).find(o => 
                  o.value.toLowerCase() === String(val).toLowerCase() || 
                  o.text.toLowerCase().includes(String(val).toLowerCase())
                );
                if (opt) {
                  bestMatch.value = opt.value;
                }
              } else {
                bestMatch.value = String(val);
              }
              bestMatch.dispatchEvent(new Event('input', { bubbles: true }));
              bestMatch.dispatchEvent(new Event('change', { bubbles: true }));
              bestMatch.blur();
              filledCount++;
            }
          }
          return { filledCount };
        })()`;
        return view.webContents.executeJavaScript(script);
      }
      default:
        return [];
    }
  }

  async function handleDownloads(method, args, mainWin) {
    switch (method) {
      case 'list': {
        const list = await mainWin.webContents.executeJavaScript(`window.useDownloadsStore?.getState()?.items || [];`);
        return list || [];
      }
      case 'clear':
        await mainWin.webContents.executeJavaScript(`window.useDownloadsStore?.getState()?.clearCompleted?.();`);
        return true;
      default:
        return [];
    }
  }

  async function handleClipboard(method, args, mainWin) {
    switch (method) {
      case 'read':
      case 'get_text':
        return { text: clipboard.readText() };
      case 'write':
      case 'set_text':
        clipboard.writeText(String(args.text || ''));
        return true;
      case 'clear':
        clipboard.clear();
        return true;
      case 'copy':
      case 'cut':
      case 'paste':
        if (!args.id) throw new Error(`${method} requires a tab id`);
        return handleKeyboard(method, args, mainWin);
      default:
        throw new Error(`Unsupported clipboard operation: ${method}`);
    }
  }

  async function handleCredentials(method, args) {
    if (!credentialVault) throw new Error('Credential vault unavailable');
    const type = args.type || 'passwords';
    switch (method) {
      case 'list':
        return credentialVault.list(type);
      case 'get': {
        const record = credentialVault.reveal(type, String(args.credentialId || args.idValue || ''));
        if (!record) return null;
        if (type === 'passwords' && args.includeSecret !== true) return { ...record, password: undefined, hasPassword: !!record.password };
        return record;
      }
      case 'save':
      case 'update':
        return credentialVault.upsert(type, args.value || args.credential || args);
      case 'delete':
        return credentialVault.remove(type, String(args.credentialId || args.idValue || ''));
      case 'clear': {
        const records = credentialVault.list(type);
        let removed = 0;
        for (const record of records) if (credentialVault.remove(type, record.id)) removed += 1;
        return { removed };
      }
      case 'fill': {
        const view = viewForId(args.id);
        if (!view) throw new Error('Tab view not found');
        const record = credentialVault.reveal('passwords', String(args.credentialId || args.idValue || ''));
        if (!record) throw new Error('Saved login not found');
        return fillPasswordInWebContents(view.webContents, record);
      }
      case 'get_autofill_state':
        return { savedLogins: credentialVault.list('passwords').length, enabled: true };
      default:
        throw new Error(`Unsupported credentials operation: ${method}`);
    }
  }

  async function handleWhatsApp(method, args, mainWin) {
    const { id, text } = args;
    const query = String(args.query || args.phone || args.name || '').trim();
    const view = viewForId(id);
    if (!view) throw new Error('Tab view not found');
    const currentUrl = view.webContents.getURL();
    if (!currentUrl.includes('web.whatsapp.com')) {
      throw new Error('Tab is not loaded on WhatsApp Web. Navigate to https://web.whatsapp.com first.');
    }

    const run = (body) => view.webContents.executeJavaScript(`(async () => {
      const waitFor = async (find, timeout = 15000) => {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
          const value = find();
          if (value) return value;
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        throw new Error('WhatsApp Web did not expose the expected control in time.');
      };
      const setEditable = (element, value) => {
        element.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, value);
        element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      };
      const pressEnter = (element) => element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));
      const searchSelectors = [
        '[data-testid="chat-list-search"] [contenteditable="true"]',
        'div[contenteditable="true"][data-tab="3"]',
        '[role="textbox"][aria-label*="Search" i]',
        '[role="textbox"][title*="Search" i]'
      ];
      const composerSelectors = [
        'footer div[contenteditable="true"][role="textbox"]',
        'footer div[contenteditable="true"][data-tab]',
        '[data-testid="conversation-compose-box-input"] [contenteditable="true"]'
      ];
      const first = (selectors) => selectors.map((selector) => document.querySelector(selector)).find(Boolean);
      const openChat = async (needle) => {
        if (!needle) throw new Error('A WhatsApp contact name or phone number is required.');
        const search = await waitFor(() => first(searchSelectors));
        setEditable(search, needle);
        const exact = () => [...document.querySelectorAll('[role="listitem"], [data-testid="cell-frame-container"], #pane-side [role="row"]')]
          .find((item) => String(item.innerText || '').trim().toLowerCase().includes(needle.toLowerCase()));
        const item = await waitFor(exact, 12000);
        item.click();
        const composer = await waitFor(() => first(composerSelectors));
        const header = document.querySelector('header [title], header [dir="auto"]');
        return { composer, chatTitle: String(header?.getAttribute('title') || header?.textContent || needle).trim().slice(0, 200) };
      };
      ${body}
    })()`);

    switch (method) {
      case 'get_status':
        return run(`
          const signedIn = !!first(searchSelectors) && !!document.querySelector('#pane-side, [aria-label*="Chat list" i], [data-testid="chat-list"]');
          const qrVisible = !!document.querySelector('canvas[aria-label*="Scan" i], [data-testid="qrcode"], div[data-ref] canvas');
          return { signedIn, qrVisible, url: location.href };
        `);
      case 'open_chat':
        return run(`
          const opened = await openChat(${JSON.stringify(query)});
          return { opened: true, chatTitle: opened.chatTitle };
        `);
      case 'read_chat':
        return run(`
          const limit = Math.max(1, Math.min(100, ${Number(args.limit || 20)}));
          const rows = [...document.querySelectorAll('[data-testid="msg-container"], div.message-in, div.message-out, [role="row"] [data-pre-plain-text]')].slice(-limit);
          return rows.map((row) => ({
            direction: row.classList.contains('message-out') || !!row.querySelector('[data-icon="msg-check"], [data-icon="msg-dblcheck"]') ? 'outgoing' : 'incoming',
            metadata: String(row.querySelector('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text') || '').slice(0, 300),
            text: String(row.innerText || '').trim().slice(0, 4000),
          })).filter((item) => item.text);
        `);
      case 'draft_message':
        return run(`
          const opened = ${query ? `await openChat(${JSON.stringify(query)})` : `{ composer: await waitFor(() => first(composerSelectors)), chatTitle: String(document.querySelector('header [title], header [dir="auto"]')?.textContent || 'Current chat').trim() }`};
          setEditable(opened.composer, ${JSON.stringify(String(text || ''))});
          return { drafted: opened.composer.textContent.includes(${JSON.stringify(String(text || ''))}), chatTitle: opened.chatTitle, textLength: ${JSON.stringify(String(text || ''))}.length };
        `);
      case 'send_message': {
        return run(`
          const opened = ${query ? `await openChat(${JSON.stringify(query)})` : `{ composer: await waitFor(() => first(composerSelectors)), chatTitle: String(document.querySelector('header [title], header [dir="auto"]')?.textContent || 'Current chat').trim() }`};
          setEditable(opened.composer, ${JSON.stringify(String(text || ''))});
          const send = await waitFor(() => document.querySelector('button[aria-label="Send"], [data-testid="compose-btn-send"], span[data-icon="send"]')?.closest('button,[role="button"]') || document.querySelector('span[data-icon="send"]'));
          send.click();
          await new Promise((resolve) => setTimeout(resolve, 500));
          return { sent: !opened.composer.textContent.trim(), chatTitle: opened.chatTitle, textLength: ${JSON.stringify(String(text || ''))}.length };
        `);
      }
      default:
        throw new Error(`Unsupported WhatsApp operation: ${method}`);
    }
  }

  async function handleWait(method, args, mainWin) {
    const { id, timeout } = args;

    switch (method) {
      case 'for_element':
        return poll(async () => {
          const list = await handleAction('locator.find', { id, selector: args.selector });
          return list.length > 0 ? list[0] : null;
        }, timeout || 5000);
      case 'for_element_visible':
        return poll(async () => {
          const visible = await handleAction('element.is_visible', { id, elementId: args.elementId });
          return visible ? true : null;
        }, timeout || 5000);
      case 'for_element_hidden':
        return poll(async () => {
          const visible = await handleAction('element.is_visible', { id, elementId: args.elementId });
          return visible === false ? true : null;
        }, timeout || 5000);
      case 'for_text':
        return poll(async () => {
          const text = await handleAction('page.get_text', { id });
          return text.toLowerCase().includes(args.text.toLowerCase()) ? true : null;
        }, timeout || 5000);
      case 'for_navigation':
      case 'for_load': {
        const view = viewForId(id);
        return poll(async () => (view ? !view.webContents.isLoading() : true), timeout || 8000);
      }
      case 'for_url':
        return poll(async () => {
          const url = await handleAction('page.get_url', { id });
          return String(url).includes(String(args.url || args.pattern || '')) ? url : null;
        }, timeout || 8000);
      case 'for_network_idle': {
        const view = viewForId(id);
        if (!view) throw new Error('Tab view not found');
        let stableSince = 0;
        return poll(async () => {
          if (view.webContents.isLoading()) { stableSince = 0; return null; }
          if (!stableSince) stableSince = Date.now();
          return Date.now() - stableSince >= Number(args.idleMs || 500) ? true : null;
        }, timeout || 10000, 100);
      }
      case 'for_download': {
        const started = Date.now();
        return poll(async () => {
          const list = await handleDownloads('list', {}, mainWin);
          return list.find((item) => (!args.downloadId || item.id === args.downloadId) && item.startTs >= Number(args.since || started)) || null;
        }, timeout || 30000);
      }
      case 'for_function':
      case 'for_condition': {
        const view = viewForId(id);
        if (!view) throw new Error('Tab view not found');
        const expression = String(args.expression || args.condition || '');
        if (!expression) throw new Error('Missing wait expression');
        return poll(async () => (await view.webContents.executeJavaScript(`!!(${expression})`, true)) || null, timeout || 5000);
      }
      case 'for_timeout':
        await new Promise(r => setTimeout(r, args.delay || 1000));
        return true;
      default:
        throw new Error(`Unsupported wait operation: ${method}`);
    }
  }

  async function handleAssert(method, args, mainWin) {
    const { id } = args;

    switch (method) {
      case 'element_exists': {
        const list = await handleAction('locator.find', { id, selector: args.selector });
        if (list.length === 0) throw new Error(`Element ${args.selector} does not exist`);
        return true;
      }
      case 'element_visible': {
        const visible = await handleAction('element.is_visible', { id, elementId: args.elementId });
        if (!visible) throw new Error(`Element ${args.elementId} is not visible`);
        return true;
      }
      case 'element_hidden': {
        const visible = await handleAction('element.is_visible', { id, elementId: args.elementId });
        if (visible) throw new Error(`Element ${args.elementId} is visible`);
        return true;
      }
      case 'element_enabled':
      case 'element_disabled': {
        const enabled = await handleAction('element.is_enabled', { id, elementId: args.elementId });
        const expected = method === 'element_enabled';
        if (!!enabled !== expected) throw new Error(`Element ${args.elementId} is ${expected ? 'disabled' : 'enabled'}`);
        return true;
      }
      case 'text_equals': {
        const text = await handleAction('page.get_text', { id });
        if (String(text).trim() !== String(args.text).trim()) throw new Error('Page text does not equal the expected text');
        return true;
      }
      case 'text_contains': {
        const text = await handleAction('page.get_text', { id });
        if (!text.toLowerCase().includes(args.text.toLowerCase())) throw new Error(`Page does not contain text: ${args.text}`);
        return true;
      }
      case 'url_contains': {
        const url = await handleAction('page.get_url', { id });
        if (!url.toLowerCase().includes(args.url.toLowerCase())) throw new Error(`URL ${url} does not contain: ${args.url}`);
        return true;
      }
      case 'url_equals': {
        const url = await handleAction('page.get_url', { id });
        if (String(url) !== String(args.url)) throw new Error(`URL ${url} does not equal: ${args.url}`);
        return true;
      }
      case 'title_equals': {
        const title = await handleAction('page.get_title', { id });
        if (String(title) !== String(args.title)) throw new Error(`Title does not equal: ${args.title}`);
        return true;
      }
      case 'value_equals': {
        const value = await handleAction('element.get_value', { id, elementId: args.elementId });
        if (String(value) !== String(args.value)) throw new Error('Element value does not match');
        return true;
      }
      case 'attribute_equals': {
        const value = await handleAction('element.get_attribute', { id, elementId: args.elementId, name: args.name });
        if (String(value) !== String(args.value)) throw new Error(`Attribute ${args.name} does not match`);
        return true;
      }
      case 'download_exists': {
        const list = await handleDownloads('list', {}, mainWin);
        if (!list.some((item) => (!args.filename || item.name === args.filename) && (!args.state || item.state === args.state))) throw new Error('Expected download was not found');
        return true;
      }
      case 'page_loaded': {
        const view = viewForId(id);
        if (!view || view.webContents.isLoading()) throw new Error('Page is still loading');
        return true;
      }
      case 'no_console_errors': {
        const errors = consoleByTab.get(String(id)) || [];
        if (errors.some((item) => Number(item.level) === 3)) throw new Error('Page has console errors');
        return true;
      }
      default:
        throw new Error(`Unsupported assert operation: ${method}`);
    }
  }

  // Never fabricate success for an unimplemented capability. False-positive
  // tool results make an autonomous agent less reliable than an explicit
  // unsupported error because the next planning turn is built on a lie.
  function compactTraceResult(value, limit = 5000) {
    if (typeof value === 'string') return value.length > limit ? { truncated: true, length: value.length, preview: value.slice(0, 1000) } : value;
    if (value == null || typeof value !== 'object') return value;
    let serialized = '';
    try { serialized = JSON.stringify(value); } catch { return { truncated: true, preview: String(value).slice(0, 1000) }; }
    if (serialized.length <= limit) return value;
    if (Array.isArray(value)) return { truncated: true, totalItems: value.length, items: value.slice(0, 10).map((item) => compactTraceResult(item, 1000)) };
    return { truncated: true, length: serialized.length, preview: serialized.slice(0, 1000) };
  }

  function publicTrace(trace) {
    return {
      action_id: trace.action_id,
      operation: trace.operation,
      status: trace.status,
      timestamp: trace.timestamp,
      startedAt: trace.startedAt,
      finishedAt: trace.finishedAt,
      duration: trace.duration,
      ...(trace.error ? { error: trace.error } : {}),
      ...(trace.result !== undefined ? { result: compactTraceResult(trace.result) } : {}),
    };
  }

  async function handleMockState(prefix, method, args) {
    if (prefix === 'action' && ['trace', 'recent', 'list'].includes(method)) {
      return requestTraceLog.slice(-50).map(publicTrace);
    }
    if (prefix === 'action' && ['get', 'get_result', 'get_error', 'get_timing'].includes(method)) {
      const item = requestTraceLog.find((trace) => trace.action_id === String(args.actionId || args.id || '')) || null;
      if (!item) return null;
      if (method === 'get_result') return compactTraceResult(item.result);
      if (method === 'get_error') return item.error || null;
      if (method === 'get_timing') return { startedAt: item.startedAt, finishedAt: item.finishedAt, duration: item.duration };
      return publicTrace(item);
    }
    throw new Error(`Unsupported namespace API: ${prefix}.${method}`);
  }

  // --- End Sub-Namespace Action Handlers ---

  function handleAction(command, args, options = {}) {
    return new Promise(async (resolve, reject) => {
      let actionId = '';
      try {
        const mainWin = getMainWindow();
        if (!mainWin) throw new Error('Main browser window is not available');

        const normalizedCommand = String(command || '').trim();
        if (!normalizedCommand) throw new Error('Missing command');
        enforceIdentityBoundary(normalizedCommand, args || {}, mainWin);
        enforceAgentControl(normalizedCommand, args || {}, options);
        enforceApproval(normalizedCommand, args || {}, options);
        const expectedSnapshotId = String(args?.expectedSnapshotId || args?.snapshotId || '');
        const targetTabId = String(args?.id || args?.tabId || '');
        const latestSnapshotId = targetTabId ? latestSnapshotByTab.get(targetTabId) : '';
        if (expectedSnapshotId && latestSnapshotId && expectedSnapshotId !== latestSnapshotId && !READ_ONLY_COMMAND.test(normalizedCommand)) {
          throw new AgentActionError('STALE_SNAPSHOT', `The page changed after ${expectedSnapshotId}; the latest observation is ${latestSnapshotId}.`, true, ['Observe the target tab again.', 'Reacquire the element from the latest snapshot before acting.']);
        }

        // Log request action trace
        actionId = 'act_' + crypto.randomUUID().slice(0, 8);
        requestTraceLog.push({ action_id: actionId, operation: normalizedCommand, status: 'started', timestamp: Date.now(), startedAt: Date.now() });
        // Let the page show what the AI is doing. Purely cosmetic: it never
        // delays or fails the action itself.
        if (targetTabId && !options.internal && onPageActivity) {
          try { onPageActivity({ tabId: targetTabId, command: normalizedCommand, args: args || {}, source: options.source || 'api' }); } catch {}
        }

        const dotIndex = normalizedCommand.indexOf('.');
        const prefix = dotIndex !== -1 ? normalizedCommand.substring(0, dotIndex) : '';
        const method = dotIndex !== -1 ? normalizedCommand.substring(dotIndex + 1) : normalizedCommand;

        let result = null;

        switch (prefix) {
          case 'browser':
            result = await handleBrowser(method, args, mainWin);
            break;
          case 'window':
            result = await handleWindow(method, args, mainWin);
            break;
          case 'tab':
            result = await handleTab(method, args, mainWin);
            break;
          case 'navigation':
            result = await handleNavigation(method, args, mainWin);
            break;
          case 'history':
            result = await handleHistory(method, args, mainWin);
            break;
          case 'bookmarks':
            result = await handleBookmarks(method, args, mainWin);
            break;
          case 'page':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handlePage(method, args, mainWin);
            break;
          case 'accessibility':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleAccessibility(method, args, mainWin);
            break;
          case 'locator':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleLocator(method, args, mainWin);
            break;
          case 'element':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleElement(method, args, mainWin);
            break;
          case 'mouse':
            result = await handleMouse(method, args, mainWin);
            break;
          case 'keyboard':
            result = await handleKeyboard(method, args, mainWin);
            break;
          case 'touch':
            result = await handleTouch(method, args, mainWin);
            break;
          case 'scroll':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleScroll(method, args, mainWin);
            break;
          case 'interaction':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleInteraction(method, args, mainWin);
            break;
          case 'forms':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleForms(method, args, mainWin);
            break;
          case 'downloads':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleDownloads(method, args, mainWin);
            break;
          case 'clipboard':
            result = await handleClipboard(method, args, mainWin);
            break;
          case 'credentials':
            result = await handleCredentials(method, args, mainWin);
            break;
          case 'whatsapp':
            result = await handleWhatsApp(method, args, mainWin);
            break;
          case 'wait':
            result = await handleWait(method, args, mainWin);
            break;
          case 'assert':
            result = await handleAssert(method, args, mainWin);
            break;
          case 'screenshot':
          case 'storage':
          case 'cookies':
          case 'javascript':
          case 'console':
          case 'performance':
          case 'devtools':
          case 'media':
          case 'security':
          case 'diagnostics':
          case 'recovery':
          case 'context':
          case 'extract':
          case 'search':
          case 'webapi':
          case 'snapshot':
          case 'element_memory':
          case 'semantic':
          case 'webmcp':
          case 'task':
            result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            if (result === NOT_HANDLED) result = await handleMockState(prefix, method, args);
            break;
          case 'monitor':
            result = await handleMonitor(method, args);
            break;
          case 'control':
            if (!agentControls) throw new Error('Agent controls are unavailable.');
            if (method === 'get_state') result = agentControls.publicState();
            else if (method === 'pause') result = agentControls.setPaused(true, args.reason);
            else if (method === 'resume') result = agentControls.setPaused(false);
            else if (method === 'set_site_permission') result = agentControls.setPermission(args.origin, args.scope, args.decision);
            else if (method === 'reset_site_permission') result = agentControls.resetSite(args.origin);
            else throw new Error(`Unsupported control operation: ${method}`);
            break;
          case 'parallel':
            if (method === 'execute') {
              const actions = Array.isArray(args.actions) ? args.actions.slice(0, 20) : null;
              if (!actions?.length) throw new Error('parallel.execute requires 1-20 actions.');
              if (actions.some((action) => !action?.command || ['parallel.execute', 'batch.execute'].includes(action.command))) {
                throw new Error('Grouped actions must be concrete non-group commands.');
              }
              const nestedOptions = { ...options, approved: false, approvalId: undefined };
              const values = await Promise.all(actions.map((action) => handleAction(action.command, action.args || {}, nestedOptions)));
              const results = actions.map((action, index) => ({ command: action.command, result: values[index] }));
              const failed = values.find((value) => value?.ok === false);
              result = failed
                ? { ok: false, error: failed.error || 'A grouped action failed', ...(failed.code ? { code: failed.code } : {}), ...(failed.approval ? { approval: failed.approval } : {}), results }
                : { results };
            } else {
              result = await handleMockState(prefix, method, args);
            }
            break;
          case 'agent':
            if (method === 'get_capabilities') result = getCapabilityCatalog();
            else if (method === 'has_capability') result = getActionPolicy(String(args.command || ''), args.args || {}).supported;
            else if (method === 'observe' || method === 'get_context' || method === 'get_snapshot') result = await handleObserve(args.screenshot !== false, args);
            else if (method === 'get_browser_state') result = await handleBrowser('get_state', args, mainWin);
            else if (method === 'get_page_state') result = await advanced.handle('page', 'get_state', args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
            else result = await handleMockState(prefix, method, args);
            break;
          case 'approval':
            if (method === 'get_pending') result = getPendingApprovals();
            else if (method === 'get') result = publicApproval(approvals.get(String(args.id || '')));
            else result = await handleMockState(prefix, method, args);
            break;
          case 'batch':
            if (method === 'execute') {
              const { actions } = args;
              if (!Array.isArray(actions)) throw new Error('actions must be an array');
              const results = [];
              for (const act of actions) {
                const res = await handleAction(act.command, act.args || {}, options);
                results.push(res);
              }
              const failed = results.find((item) => item && item.ok === false);
              if (failed) {
                result = { ok: false, error: failed.error || 'A batch action failed', ...(failed.code ? { code: failed.code } : {}), ...(failed.approval ? { approval: failed.approval } : {}), results };
                break;
              }
              result = { results };
            } else {
              result = await handleMockState(prefix, method, args);
            }
            break;

          // Native CDP uploads file mapping
          case 'uploads':
            if (method === 'set_files') {
              const { id, elementId, filePaths } = args;
              const view = viewForId(id);
              if (!view) throw new Error('Tab not found');
              await view.webContents.executeJavaScript(`(() => {
                const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
                if (el) el.focus();
              })()`);
              const dbg = view.webContents.debugger;
              if (!dbg.isAttached()) dbg.attach();
              try {
                const { root } = await dbg.sendCommand('DOM.getDocument');
                const { nodeId } = await dbg.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: ':focus' });
                if (!nodeId) throw new Error('Focused input not found');
                await dbg.sendCommand('DOM.setFileInputFiles', { nodeId, files: Array.isArray(filePaths) ? filePaths : [filePaths] });
              } finally {
                try { dbg.detach(); } catch (e) {}
              }
              result = true;
            } else {
              result = await advanced.handle(prefix, method, args, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { ...options, internal: true }) });
              if (result === NOT_HANDLED) result = await handleMockState(prefix, method, args);
            }
            break;

          default:
            result = await handleMockState(prefix, method, args);
            break;
        }

        // Trace updates
        const trace = requestTraceLog.find(t => t.action_id === actionId);
        if (trace) {
          trace.status = 'success';
          trace.finishedAt = Date.now();
          trace.duration = trace.finishedAt - trace.startedAt;
          trace.result = compactTraceResult(result);
        }

        resolve(result);
      } catch (err) {
        const trace = actionId ? requestTraceLog.find(t => t.action_id === actionId) : null;
        if (trace) {
          trace.status = 'failed';
          trace.finishedAt = Date.now();
          trace.duration = trace.finishedAt - trace.startedAt;
          trace.error = err.message;
        }
        resolve({ ...actionFailure(err, command, {
          tabId: String(args?.id || args?.tabId || ''),
          snapshotId: String(args?.expectedSnapshotId || args?.snapshotId || ''),
          idempotencyKey: String(options?.idempotencyKey || ''),
          attempt: Number(options?.attempt || 1),
        }), ...(err.approval ? { approval: err.approval } : {}) });
      }
    });
  }

  function handleObserve(includeScreenshot = true, observeOptions = {}) {
    return new Promise(async (resolve, reject) => {
      try {
        const startedAt = Date.now();
        const withTimeout = (promise, timeoutMs, label) => new Promise((resolveBounded, rejectBounded) => {
          const timer = setTimeout(() => rejectBounded(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
          Promise.resolve(promise).then(
            (value) => { clearTimeout(timer); resolveBounded(value); },
            (error) => { clearTimeout(timer); rejectBounded(error); },
          );
        });
        if (includeScreenshot && typeof includeScreenshot === 'object') {
          observeOptions = includeScreenshot;
          includeScreenshot = observeOptions.screenshot !== false;
        }
        const detail = ['fast', 'standard', 'full'].includes(observeOptions?.detail) ? observeOptions.detail : 'standard';
        const mainWin = getMainWindow();
        if (!mainWin) throw new Error('Main window unavailable');

        const rendererState = await withTimeout(mainWin.webContents.executeJavaScript(`(() => {
          try {
            const state = window.useTabStore?.getState();
            const active = state?.tabs.find(t => t.id === state.activeId);
            const serialize = (tab) => tab ? ({
                id: tab.id,
                kind: tab.kind,
                page: tab.page || null,
                url: tab.url || '',
                title: tab.title || '',
                favicon: ${detail === 'fast' ? 'null' : 'tab.favicon || null'},
                loading: tab.loading || false,
                incognito: !!tab.incognito,
                pinned: !!tab.pinned,
                muted: !!tab.muted,
                workspaceId: tab.workspaceId || 'personal'
              }) : null;
            return { activeTab: serialize(active), tabs: (state?.tabs || []).map(serialize) };
          } catch (e) {}
          return { activeTab: null, tabs: [] };
        })()`), 5000, 'Browser tab-state observation');
        const uiActiveTab = rendererState?.activeTab || null;
        const tabs = Array.isArray(rendererState?.tabs) ? rendererState.tabs : [];
        const requestedTabId = String(observeOptions?.id || observeOptions?.tabId || '');
        const activeTab = requestedTabId ? (tabs.find((tab) => tab?.id === requestedTabId) || null) : uiActiveTab;
        if (requestedTabId && !activeTab) throw new Error('Requested observation tab was not found');
        const knownPageObstacle = /google\.[^/]+\/sorry\//i.test(String(activeTab?.url || ''))
          ? { kind: 'captcha', severity: 'handoff', advice: 'Google blocked automated traffic. Ask the user to solve the captcha or use another legitimate search source.' }
          : null;

        let snapshot = null;
        let interactiveElements = [];

        if (activeTab && activeTab.kind === 'web') {
          const view = viewForId(activeTab.id);
          if (view) {
            if (includeScreenshot) {
              try {
                const img = await withTimeout(view.webContents.capturePage(), 8000, 'Observation screenshot');
                const png = img.toPNG?.();
                if (png?.length) snapshot = `data:image/png;base64,${png.toString('base64')}`;
                if (!snapshot || snapshot === 'data:image/png;base64,') throw new Error('Electron returned an empty observation frame');
              } catch (e) {
                try {
                  snapshot = await withTimeout(advanced.handle('screenshot', 'capture', { id: activeTab.id }, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { internal: true }) }), 12000, 'Background screenshot fallback');
                } catch (fallbackError) { log('observe snapshot failed', e, fallbackError); }
              }
            }

            if (!knownPageObstacle) try {
              const queryScript = `(() => {
                window.__vastraElements = window.__vastraElements || {
                  map: new Map(),
                  counter: 0,
                  get(id) { return this.map.get(id); },
                  add(el) {
                    for (const [id, value] of this.map.entries()) {
                      if (value === el) return id;
                    }
                    const id = "vstr-el-" + (this.counter++);
                    this.map.set(id, el);
                    return id;
                  }
                };

                const getXPath = (el) => {
                  if (!el || el.nodeType !== 1) return '';
                  if (el === document.body) return '/html/body';
                  let ix = 0;
                  const siblings = el.parentNode ? el.parentNode.childNodes : [];
                  for (let i = 0; i < siblings.length; i++) {
                    const sibling = siblings[i];
                    if (sibling === el) {
                      const parentPath = el.parentNode ? getXPath(el.parentNode) : '';
                      return parentPath + '/' + el.tagName.toLowerCase() + '[' + (ix + 1) + ']';
                    }
                    if (sibling.nodeType === 1 && sibling.tagName === el.tagName) {
                      ix++;
                    }
                  }
                  return '';
                };

                const fastMode = ${detail === 'fast' ? 'true' : 'false'};
                const all = [];
                const seen = new Set();
                const collect = (root) => {
                  if (!root?.querySelectorAll) return;
                  for (const el of root.querySelectorAll('button, a[href], input, textarea, select, [role], [contenteditable="true"], [tabindex]')) {
                    if (!seen.has(el)) { seen.add(el); all.push(el); }
                  }
                  for (const el of root.querySelectorAll('*')) {
                    if (el.shadowRoot) collect(el.shadowRoot);
                  }
                };
                collect(document);
                const candidates = fastMode
                  ? all.map((el, index) => ({ el, index, rect: el.getBoundingClientRect() }))
                    .sort((a, b) => {
                      const aVisible = a.rect.width > 0 && a.rect.height > 0 && a.rect.bottom >= -200 && a.rect.top <= innerHeight + 800;
                      const bVisible = b.rect.width > 0 && b.rect.height > 0 && b.rect.bottom >= -200 && b.rect.top <= innerHeight + 800;
                      return Number(bVisible) - Number(aVisible) || a.index - b.index;
                    }).slice(0, 140).map(item => item.el)
                  : all.slice(0, 1200);
                return candidates.map(el => {
                  const id = window.__vastraElements.add(el);
                  const rect = el.getBoundingClientRect();
                  const attribs = {};
                  for (const attr of el.attributes) {
                    if (!fastMode || ['id', 'name', 'type', 'role', 'aria-label', 'placeholder', 'href', 'title', 'data-testid'].includes(attr.name)) attribs[attr.name] = attr.value;
                  }
                  let options = undefined;
                  if (el.tagName.toLowerCase() === 'select') {
                    options = Array.from(el.options).map(o => ({ value: o.value, text: o.text }));
                  }
                  let obstructed = false;
                  try {
                    const w = rect.width;
                    const h = rect.height;
                    const points = fastMode ? [
                      { x: rect.left + w / 2, y: rect.top + h / 2 }
                    ] : [
                      { x: rect.left + w / 2, y: rect.top + h / 2 },
                      { x: rect.left + w * 0.1, y: rect.top + h * 0.1 },
                      { x: rect.left + w * 0.9, y: rect.top + h * 0.1 },
                      { x: rect.left + w * 0.1, y: rect.top + h * 0.9 },
                      { x: rect.left + w * 0.9, y: rect.top + h * 0.9 }
                    ];
                    let clearPointFound = false;
                    for (const p of points) {
                      const cx = Math.round(p.x);
                      const cy = Math.round(p.y);
                      if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) continue;
                      const elAtPoint = document.elementFromPoint(cx, cy);
                      if (elAtPoint && (elAtPoint === el || el.contains(elAtPoint) || elAtPoint.contains(el))) {
                        clearPointFound = true;
                        break;
                      }
                    }
                    obstructed = !clearPointFound;
                  } catch (e) {}
                  return {
                    id,
                    tagName: el.tagName.toLowerCase(),
                    text: (el.getAttribute('aria-label') || el.innerText || el.textContent || el.value || el.title || '').trim().slice(0, 120),
                    role: el.getAttribute('role') || el.tagName.toLowerCase(),
                    placeholder: el.getAttribute('placeholder') || '',
                    href: el.href || '',
                    name: el.getAttribute('name') || '',
                    type: el.getAttribute('type') || '',
                    value: 'value' in el ? String(el.value ?? '').slice(0, 500) : (el.isContentEditable ? String(el.innerText || '').slice(0, 500) : undefined),
                    checked: 'checked' in el ? !!el.checked : undefined,
                    selected: 'selected' in el ? !!el.selected : undefined,
                    disabled: 'disabled' in el ? !!el.disabled : el.getAttribute('aria-disabled') === 'true',
                    required: 'required' in el ? !!el.required : el.getAttribute('aria-required') === 'true',
                    options,
                    obstructed,
                    bounds: {
                      x: Math.round(rect.left),
                      y: Math.round(rect.top),
                      width: Math.round(rect.width),
                      height: Math.round(rect.height)
                    },
                    fingerprint: {
                      tagName: el.tagName.toLowerCase(),
                      id: el.id || '',
                      className: el.className || '',
                      xpath: fastMode ? '' : getXPath(el),
                      text: (el.textContent || '').trim().slice(0, 30),
                      role: el.getAttribute('role') || el.tagName.toLowerCase(),
                      placeholder: el.getAttribute('placeholder') || '',
                      parentTagName: el.parentElement?.tagName?.toLowerCase() || el.getRootNode()?.host?.tagName?.toLowerCase() || '',
                      attributes: attribs
                    }
                  };
                });
              })()`;
              interactiveElements = await withTimeout(view.webContents.executeJavaScript(queryScript), 7000, 'Interactive-element observation');
            } catch (e) { log('observe query elements failed', e); }
          }
        }

        if (Array.isArray(interactiveElements)) {
          for (const el of interactiveElements) {
            if (el && el.id && el.fingerprint) {
              elementMemory.set(el.id, el.fingerprint);
            }
          }
        }

        let page = activeTab ? {
          url: activeTab.url || '', title: activeTab.title || '', loading: !!activeTab.loading,
          kind: activeTab.kind, readyState: activeTab.kind === 'web' ? 'unknown' : 'complete',
        } : null;
        let accessibilityTree = null;
        let webMcpTools = null;
        let focusedElement = null;
        let network = { resources: 0, recent: [] };
        let consoleState = { errors: [], warnings: [], recent: [] };
        let obstacles = knownPageObstacle ? [knownPageObstacle] : [];
        if (activeTab?.kind === 'web' && viewForId(activeTab.id) && !knownPageObstacle) {
          const callAdvanced = (namespace, method, extra = {}) => advanced.handle(namespace, method, { id: activeTab.id, ...extra }, { mainWin, call: (nextCommand, nextArgs) => handleAction(nextCommand, nextArgs, { internal: true }) });
          const probes = detail !== 'fast' ? [
            callAdvanced('page', 'get_state'),
            callAdvanced('accessibility', 'get_snapshot'),
            callAdvanced('page', 'get_focus'),
            callAdvanced('page', 'get_resources'),
            callAdvanced('console', 'get_logs', { limit: 30 }),
            callAdvanced('webmcp', 'list_tools'),
          ] : [
            callAdvanced('page', 'get_state'),
            Promise.resolve(NOT_HANDLED),
            callAdvanced('page', 'get_focus'),
          ];
          const values = await Promise.allSettled(probes.map((probe, index) => withTimeout(probe, 6000, `Observation probe ${index + 1}`)));
          if (values[0]?.status === 'fulfilled' && values[0].value !== NOT_HANDLED) page = values[0].value;
          if (values[1]?.status === 'fulfilled' && values[1].value !== NOT_HANDLED) accessibilityTree = values[1].value;
          if (values[2]?.status === 'fulfilled' && values[2].value !== NOT_HANDLED) focusedElement = values[2].value;
          if (values[3]?.status === 'fulfilled' && Array.isArray(values[3].value)) {
            network = { resources: values[3].value.length, recent: values[3].value.slice(-30) };
          }
          if (values[5]?.status === 'fulfilled' && values[5].value !== NOT_HANDLED) webMcpTools = values[5].value;
          const logs = consoleByTab.get(String(activeTab.id)) || [];
          consoleState = {
            errors: logs.filter((item) => Number(item.level) === 3).slice(-20),
            warnings: logs.filter((item) => Number(item.level) === 2).slice(-20),
            recent: logs.slice(-30),
          };
          try {
            const detectedObstacles = await withTimeout(viewForId(activeTab.id).webContents.executeJavaScript(`(() => {
              const found = [];
              const add = (kind, severity, advice) => { if (!found.some(item => item.kind === kind)) found.push({ kind, severity, advice }); };
              const text = String(document.body?.innerText || '').toLowerCase().slice(0, 120000);
              const hasVisible = (selector) => Array.from(document.querySelectorAll(selector)).some(el => {
                const r = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
              });
              if (hasVisible('iframe[src*="recaptcha"], iframe[title*="captcha" i], [class*="captcha" i], [id*="captcha" i]') || /unusual traffic|automated requests|not a robot/.test(text)) add('captcha', 'handoff', 'Ask the user to solve the captcha or use another legitimate source, then continue.');
              if (hasVisible('input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i]')) add('mfa', 'handoff', 'Ask the user for the one-time authentication step.');
              if (hasVisible('input[type="password"]') || /accounts\.google\.com|login\.microsoftonline\.com/.test(location.hostname + location.pathname)) add('login', 'handoff', 'The user must complete authentication; never request or expose their password.');
              if (/too many requests|rate limit(?:ed)?|try again later/.test(text)) add('rate_limited', 'retry', 'Wait before retrying or use another source.');
              if (/access denied|request blocked|forbidden|error\s*403/.test(text.slice(0, 8000))) add('blocked', 'recover', 'Use diagnostics or another legitimate source instead of repeating the same request.');
              if (/subscribe to continue|subscription required|you have reached your article limit/.test(text)) add('paywall', 'handoff', 'Tell the user the content requires authorized subscription access.');
              const cookieDialog = Array.from(document.querySelectorAll('[role="dialog"],dialog,[class*="cookie" i],[id*="cookie" i]')).some(el => {
                const r = el.getBoundingClientRect();
                const label = String(el.innerText || el.getAttribute('aria-label') || '').toLowerCase();
                return r.width > 0 && r.height > 0 && /cookie|consent/.test(label) && /accept|reject|manage/.test(label);
              });
              if (cookieDialog) add('cookies', 'recover', 'Dismiss or configure the visible cookie consent dialog first.');
              return found;
            })()`), 5000, 'Obstacle observation');
            for (const obstacle of detectedObstacles || []) {
              if (!obstacles.some((item) => item.kind === obstacle.kind)) obstacles.push(obstacle);
            }
          } catch (e) { log('observe obstacle detection failed', e); }
        }

        let downloads = [];
        try { downloads = await handleDownloads('list', {}, mainWin); } catch {}
        const observation = {
          browser: { name: app.getName(), version: app.getVersion(), agentMode: agentModeEnabled },
          window: { id: mainWin.id, title: mainWin.getTitle(), bounds: mainWin.getBounds(), focused: mainWin.isFocused() },
          activeTab,
          uiActiveTab,
          tabs,
          page,
          snapshot,
          interactiveElements,
          accessibilityTree,
          focusedElement,
          webMcp: webMcpTools,
          obstacles,
          injectionSignals: page?.injectionSignals || [],
          dialogs: [],
          approvals: getPendingApprovals(),
          downloads,
          network,
          console: consoleState,
          detail,
          timing: { durationMs: Date.now() - startedAt },
        };
        const versioned = advanced.rememberSnapshot(observation);
        if (activeTab?.id) latestSnapshotByTab.set(String(activeTab.id), versioned.snapshotId);
        resolve({ ...observation, snapshotId: versioned.snapshotId });
      } catch (err) {
        reject(err);
      }
    });
  }

  function pruneIdempotencyLedger() {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [key, item] of idempotencyLedger) {
      if (Number(item?.updatedAt || 0) < cutoff) idempotencyLedger.delete(key);
    }
    while (idempotencyLedger.size > 1000) {
      idempotencyLedger.delete(idempotencyLedger.keys().next().value);
    }
  }

  async function executeContractAction(command, args = {}, options = {}) {
    const startedAt = Date.now();
    const idempotencyKey = String(options.idempotencyKey || '').trim().slice(0, 256);
    const attempt = Math.max(1, Math.min(20, Number(options.attempt || 1) || 1));
    const signature = actionSignature(command, args);
    const tabId = String(args?.id || args?.tabId || '');
    const snapshotId = String(args?.expectedSnapshotId || args?.snapshotId || '');

    if (idempotencyKey) {
      pruneIdempotencyLedger();
      const prior = idempotencyLedger.get(idempotencyKey);
      if (prior && prior.signature !== signature) {
        return failureEnvelope({
          command, code: 'IDEMPOTENCY_CONFLICT',
          message: 'This idempotency key was already used for a different browser action.',
          backend: 'vastra', tabId, snapshotId, idempotencyKey, attempt,
          startedAt, finishedAt: Date.now(),
        });
      }
      if (prior?.state === 'running') {
        return failureEnvelope({
          command, code: 'ACTION_IN_PROGRESS',
          message: 'The same browser action is already in progress.',
          backend: 'vastra', tabId, snapshotId, idempotencyKey, attempt,
          startedAt, finishedAt: Date.now(), retryable: true,
        });
      }
      if (prior?.envelope && ['succeeded', 'unknown_effect', 'partial'].includes(prior.envelope.status)) {
        return { ...prior.envelope, replayed: true, attempt };
      }
      idempotencyLedger.set(idempotencyKey, {
        state: 'running', signature, attempt, startedAt, updatedAt: startedAt,
      });
    }

    const result = await handleAction(command, args, {
      ...options, idempotencyKey, attempt,
    });
    const finishedAt = Date.now();
    let envelope;
    if (result && result.ok === false) {
      envelope = result.contract?.version === CONTRACT_VERSION ? {
        ...result, startedAt, finishedAt, durationMs: finishedAt - startedAt,
        idempotencyKey, attempt,
      } : failureEnvelope({
        command, code: result.code || result.errorCode || result.error,
        message: result.message || result.error || 'Browser action failed.',
        retryable: result.retryable, suggestions: result.suggestions,
        evidence: result.evidence, effect: result.effect,
        backend: 'vastra', tabId, snapshotId, idempotencyKey, attempt,
        startedAt, finishedAt,
      });
      if (result.approval) envelope.approval = result.approval;
    } else {
      const classification = classifyCommand(command);
      const evidence = result?.evidence || [];
      const effect = classification.kind === 'read'
        ? EFFECT.OBSERVED
        : (Array.isArray(evidence) && evidence.length ? EFFECT.CONFIRMED : EFFECT.UNKNOWN);
      envelope = successEnvelope({
        command, args, result, evidence, effect, backend: 'vastra', tabId,
        snapshotId: String(result?.snapshotId || snapshotId), idempotencyKey,
        attempt, startedAt, finishedAt,
      });
    }

    if (idempotencyKey) {
      const approvalPending = envelope.errorCode === 'approval_required' && envelope.approval?.status === 'pending';
      if (approvalPending) {
        idempotencyLedger.set(idempotencyKey, {
          state: 'pending_approval', signature, attempt, envelope,
          startedAt, updatedAt: finishedAt,
        });
      } else {
        idempotencyLedger.set(idempotencyKey, {
          state: 'completed', signature, attempt, envelope,
          startedAt, updatedAt: finishedAt,
        });
      }
    }
    return envelope;
  }

  function start(port, token) {
    if (server) {
      if (serverPort === port) {
        // Authentication can rotate without tearing down active MCP clients or
        // racing a second listener onto the same port.
        serverToken = token;
        emitEvent('agent:status', { enabled: true, port, token });
        writeDiscoveryConfig();
        return;
      }
      stop();
    }

    serverPort = port;
    serverToken = token;
    serverStartedAt = Date.now();

    const allowedAgentOrigin = (value) => {
      if (!value) return true; // Native Helix and command-line clients send no Origin.
      try {
        const parsed = new URL(String(value));
        return ['http:', 'https:'].includes(parsed.protocol)
          && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname.toLowerCase());
      } catch {
        return false;
      }
    };

    server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Vastra-Token');

      const requestOrigin = String(req.headers.origin || '');
      if (!allowedAgentOrigin(requestOrigin)) {
        res.writeHead(403);
        res.end(JSON.stringify({
          ok: false,
          error: 'Forbidden origin. The Vastra Agent API only accepts native clients or loopback web tools.',
          code: 'ORIGIN_NOT_ALLOWED',
        }));
        return;
      }
      if (requestOrigin) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Vary', 'Origin');
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const authHeader = req.headers['authorization'] || '';
      const customHeader = req.headers['x-vastra-token'] || '';
      let providedToken = '';

      if (authHeader.startsWith('Bearer ')) {
        providedToken = authHeader.substring(7).trim();
      } else {
        providedToken = customHeader.trim();
      }

      if (!serverToken || providedToken !== serverToken) {
        res.writeHead(401);
        res.end(JSON.stringify({ ok: false, error: 'Unauthorized. Invalid or missing API token.' }));
        return;
      }

      const urlObj = new URL(req.url, `http://localhost:${port}`);

      if (req.method === 'POST' && urlObj.pathname === '/api/v1/pairing/disconnect') {
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, result: { disconnected: true } }));
        setTimeout(() => {
          if (typeof onPairingDisconnect === 'function') onPairingDisconnect();
          else stop();
        }, 25);
      } else if (req.method === 'POST' && urlObj.pathname === '/api/v1/action') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
          try {
            const parsed = JSON.parse(body || '{}');
            const { command, args, approvalId, idempotencyKey, attempt } = parsed;
            if (!command) {
              res.writeHead(400);
              res.end(JSON.stringify({ ok: false, error: 'Missing command' }));
              return;
            }

            const result = await executeContractAction(command, args || {}, {
              source: 'rest', approvalId, idempotencyKey, attempt,
            });
            const wasSuccess = result.ok === true;
            emitEvent('agent:command', { command, timestamp: Date.now(), status: wasSuccess ? 'success' : 'failed' });

            if (!result.ok) {
              const conflict = ['idempotency_conflict', 'action_in_progress'].includes(result.errorCode);
              res.writeHead(conflict ? 409 : 400);
              res.end(JSON.stringify(result));
            } else {
              res.writeHead(200);
              res.end(JSON.stringify(result));
            }
          } catch (err) {
            emitEvent('agent:command', { command: 'unknown', timestamp: Date.now(), status: 'failed' });
            res.writeHead(500);
            res.end(JSON.stringify({ ok: false, error: err.message }));
          }
        });
      } else if (req.method === 'POST' && urlObj.pathname === '/api/v1/batch') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
          try {
            const parsed = JSON.parse(body || '{}');
            const { actions } = parsed;
            if (!Array.isArray(actions)) {
              res.writeHead(400);
              res.end(JSON.stringify({ ok: false, error: 'actions parameter must be an array' }));
              return;
            }
            const results = [];
            for (const act of actions) {
              const { command, args } = act;
              if (!command) continue;
              const resObj = await executeContractAction(command, args || {}, {
                source: 'rest', approvalId: act.approvalId,
                idempotencyKey: act.idempotencyKey, attempt: act.attempt,
              });
              results.push({ command, result: resObj });
            }
            const failed = results.find((item) => item.result && item.result.ok === false);
            res.writeHead(failed ? 400 : 200);
            res.end(JSON.stringify({ ok: !failed, results, ...(failed ? { error: failed.result.error || `${failed.command} failed`, ...(failed.result.code ? { code: failed.result.code } : {}), ...(failed.result.approval ? { approval: failed.result.approval } : {}) } : {}) }));
          } catch (err) {
            res.writeHead(500);
            res.end(JSON.stringify({ ok: false, error: err.message }));
          }
        });
      } else if (req.method === 'GET' && urlObj.pathname === '/api/v1/approvals') {
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, result: getPendingApprovals() }));
      } else if (urlObj.pathname.startsWith('/api/v1/approvals/')) {
        const approvalId = decodeURIComponent(urlObj.pathname.slice('/api/v1/approvals/'.length));
        if (req.method === 'GET') {
          const approval = publicApproval(approvals.get(approvalId));
          res.writeHead(approval ? 200 : 404);
          res.end(JSON.stringify(approval ? { ok: true, result: approval } : { ok: false, error: 'Approval request not found.' }));
        } else {
          // A token-bearing automation client may poll approval state, but it
          // must never be able to approve its own action. Only the trusted
          // renderer IPC can resolve an approval after a human click.
          res.writeHead(405);
          res.end(JSON.stringify({ ok: false, error: 'Approvals can only be resolved in the Vastra interface.' }));
        }
      } else if (req.method === 'GET' && urlObj.pathname === '/api/v1/capabilities') {
        res.writeHead(200);
        res.end(JSON.stringify({
          ok: true,
          contract: { name: CONTRACT_NAME, version: CONTRACT_VERSION },
          result: getCapabilityCatalog(),
        }));
      } else if (req.method === 'GET' && urlObj.pathname === '/api/v1/session') {
        getSessionDescriptor()
          .then(result => {
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              contract: { name: CONTRACT_NAME, version: CONTRACT_VERSION },
              result,
            }));
          })
          .catch(err => {
            res.writeHead(500);
            res.end(JSON.stringify({ ok: false, error: err.message }));
          });
      } else if (req.method === 'GET' && urlObj.pathname === '/api/v1/observe') {
        const includeScreenshot = urlObj.searchParams.get('screenshot') !== 'false';
        const detail = urlObj.searchParams.get('detail') || 'standard';
        const id = urlObj.searchParams.get('id') || '';
        handleObserve(includeScreenshot, { detail, id })
          .then(result => {
            emitEvent('agent:command', { command: 'observe', timestamp: Date.now(), status: 'success' });
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              contract: { name: CONTRACT_NAME, version: CONTRACT_VERSION },
              status: 'succeeded', effect: EFFECT.OBSERVED,
              result,
            }));
          })
          .catch(err => {
            emitEvent('agent:command', { command: 'observe', timestamp: Date.now(), status: 'failed' });
            res.writeHead(500);
            res.end(JSON.stringify({ ok: false, error: err.message }));
          });
      } else {
        res.writeHead(404);
        res.end(JSON.stringify({ ok: false, error: 'Endpoint not found' }));
      }
    });

    server.on('connection', socket => {
      activeSockets.add(socket);
      socket.on('close', () => activeSockets.delete(socket));
    });

    server.on('error', (err) => {
      log('!! Agent API server error:', err);
      server = null;
      emitEvent('agent:status', { enabled: false, port: 0, token: '' });
    });

    server.listen(port, '127.0.0.1', () => {
      log(`=== Vastra Agent API server started on http://127.0.0.1:${port} ===`);
      emitEvent('agent:status', { enabled: true, port, token });
      writeDiscoveryConfig();
    });
  }

  function stop() {
    if (server) {
      try {
        for (const socket of activeSockets) {
          try { socket.destroy(); } catch (err) {}
        }
        activeSockets.clear();
        server.close();
        log('=== Vastra Agent API server stopped ===');
        emitEvent('agent:status', { enabled: false, port: 0, token: '' });
        try {
          const os = require('os');
          const configPath = path.join(os.homedir(), '.vastra-agent.json');
          if (fs.existsSync(configPath)) {
            fs.unlinkSync(configPath);
          }
        } catch (e) {}
      } catch (e) {
        log('Agent API server close failed', e);
      }
      server = null;
    }
    for (const timer of monitorTimers.values()) clearTimeout(timer);
    monitorTimers.clear();
  }

  function configure(cfg) {
    const next = cfg && typeof cfg === 'object' ? cfg : {};
    serverEnabled = !!next.enabled;
    if (serverEnabled) {
      start(next.port || 9090, next.token || '');
    } else {
      stop();
    }
  }

  return {
    configure,
    stop,
    handleAction,
    handleObserve,
    resolveApproval,
    getPendingApprovals
  };
}

module.exports = { createAgentServer };
