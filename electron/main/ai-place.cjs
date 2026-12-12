'use strict';

// AI Place: drive the AI websites the user is already signed in to (ChatGPT,
// Gemini, Claude, Perplexity, Copilot). No API keys: we put the prompt into
// the site's own chat box and press Enter, exactly like the user would.
//
// Sites change their markup, so every step degrades gracefully: known
// selectors first, then "the biggest visible text box", and if nothing works
// the caller gets { ok: false, reason } and can fall back to the clipboard.

const INPUT_SELECTORS = {
  chatgpt: ['#prompt-textarea', 'div[contenteditable="true"][data-virtualkeyboard="true"]', 'form textarea'],
  claude: ['div[contenteditable="true"].ProseMirror', 'fieldset div[contenteditable="true"]'],
  gemini: ['rich-textarea div[contenteditable="true"]', 'div.ql-editor[contenteditable="true"]'],
  perplexity: ['#ask-input', 'textarea[placeholder]', 'div[contenteditable="true"][role="textbox"]'],
  copilot: ['textarea#userInput', 'textarea[placeholder]'],
};

const SEND_SELECTORS = [
  'button[data-testid="send-button"]',
  'button[aria-label="Send message"]',
  'button[aria-label*="Send" i]',
  'button[aria-label*="Submit" i]',
  'button[type="submit"]',
];

// Runs in the AI page. Finds and focuses the chat box, selecting any old
// text so the insert replaces it. Returns 'textarea' | 'editable' | 'none'.
function focusInputScript(provider) {
  const selectors = JSON.stringify(INPUT_SELECTORS[provider] || []);
  return `(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 40 && r.height > 12 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    let el = null;
    for (const sel of ${selectors}) {
      const found = Array.from(document.querySelectorAll(sel)).find(visible);
      if (found) { el = found; break; }
    }
    if (!el) {
      const all = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"], [role="textbox"]')).filter(visible);
      all.sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
      el = all[0] || null;
    }
    if (!el) return 'none';
    el.scrollIntoView({ block: 'center' });
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') { el.select(); return 'textarea'; }
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {}
    return 'editable';
  })()`;
}

// Runs in the AI page: how much text is left in the focused chat box.
const INPUT_LENGTH_SCRIPT = `(() => {
  const el = document.activeElement;
  if (!el) return -1;
  const v = (el.value !== undefined ? el.value : el.innerText) || '';
  return v.trim().length;
})()`;

const CLICK_SEND_SCRIPT = `(() => {
  for (const sel of ${JSON.stringify(SEND_SELECTORS)}) {
    const btn = Array.from(document.querySelectorAll(sel)).find((b) => !b.disabled && b.offsetParent !== null);
    if (btn) { btn.click(); return true; }
  }
  return false;
})()`;

// Runs in a normal web tab: the readable content of the page.
const PAGE_CONTENT_SCRIPT = `(() => {
  const url = location.href;
  const title = document.title || '';
  const isPdf = document.contentType === 'application/pdf' || /\\.pdf($|[?#])/i.test(location.pathname);
  const isYouTube = /(^|\\.)youtube\\.com$/.test(location.hostname) && location.pathname === '/watch' || location.hostname === 'youtu.be';
  const selection = String(window.getSelection ? window.getSelection().toString() : '').trim().slice(0, 12000);
  let text = '';
  let description = '';
  if (!isPdf) {
    // Readability-lite: take the real content blocks (headings, paragraphs,
    // list items, quotes) from the best content root, skipping menus, nav,
    // sidebars, buttons and footnote clutter.
    const root = document.querySelector('#mw-content-text, [itemprop="articleBody"], .post-content, .entry-content, .article-body')
      || document.querySelector('article') || document.querySelector('main, [role="main"]') || document.body;
    const SKIP = 'nav, aside, header, footer, form, button, menu, [role="navigation"], [role="menu"], [role="menubar"], [role="toolbar"], [role="banner"], [role="contentinfo"], [aria-hidden="true"], .navbox, .reflist, .references, .mw-editsection, .infobox, .sidebar, .toc, script, style, noscript';
    const blocks = [];
    const seen = new Set();
    root.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, pre, figcaption').forEach((el) => {
      if (el.closest(SKIP)) return;
      if (el.tagName === 'LI' && el.querySelector('p')) return;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      let t = String(el.innerText || '').replace(/\\[\\d+\\]/g, '').replace(/\\s+/g, ' ').trim();
      if (!t || t.length < 2 || seen.has(t)) return;
      seen.add(t);
      if (/^H[1-4]$/.test(el.tagName)) t = '## ' + t;
      else if (el.tagName === 'LI') t = '- ' + t;
      blocks.push(t);
    });
    text = blocks.join('\\n');
    // Pages without semantic blocks: fall back to the visible text.
    if (text.length < 200) text = String((root && root.innerText) || '').replace(/\\n{3,}/g, '\\n\\n').replace(/[ \\t]{2,}/g, ' ').trim();
  }
  if (isYouTube) {
    const d = document.querySelector('#description-inline-expander, #description, ytd-text-inline-expander');
    description = String((d && d.innerText) || '').trim().slice(0, 3000);
  }
  return { url, title, kind: isPdf ? 'pdf' : isYouTube ? 'youtube' : 'page', text: text.slice(0, 14000), truncated: text.length > 14000, description, selection };
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitForLoad(wc, timeoutMs = 20000) {
  if (!wc.isLoading()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok) => { clearTimeout(timer); wc.removeListener('did-stop-loading', onStop); resolve(ok); };
    const onStop = () => done(true);
    const timer = setTimeout(() => done(false), timeoutMs);
    wc.once('did-stop-loading', onStop);
  });
}

async function pressEnter(wc) {
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
  wc.sendInputEvent({ type: 'char', keyCode: '\r' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
}

// Put `prompt` into the AI site's chat box and send it.
// Returns { ok, sent, reason }.
async function sendPrompt(wc, { provider, prompt, submit = true } = {}) {
  const text = String(prompt || '').trim();
  if (!wc || wc.isDestroyed()) return { ok: false, reason: 'no-tab' };
  if (!text) return { ok: false, reason: 'empty' };
  await waitForLoad(wc);
  // Single-page apps render the chat box a moment after load.
  let kind = 'none';
  for (let i = 0; i < 30 && kind === 'none'; i += 1) {
    try { kind = await wc.executeJavaScript(focusInputScript(provider), true); } catch { kind = 'none'; }
    if (kind === 'none') await sleep(500);
  }
  if (kind === 'none') return { ok: false, reason: 'no-input' };
  try { wc.focus(); } catch {}
  await sleep(80);
  try { wc.insertText(text); } catch { return { ok: false, reason: 'insert-failed' }; }
  await sleep(300);
  let left = -1;
  try { left = await wc.executeJavaScript(INPUT_LENGTH_SCRIPT, true); } catch {}
  if (left === 0) return { ok: false, reason: 'insert-failed' };
  if (!submit) return { ok: true, sent: false };
  await pressEnter(wc);
  await sleep(1200);
  try { left = await wc.executeJavaScript(INPUT_LENGTH_SCRIPT, true); } catch { left = -1; }
  if (left > 3) {
    // Enter didn't send (some sites use Enter for a new line): try the button.
    try { await wc.executeJavaScript(CLICK_SEND_SCRIPT, true); } catch {}
    await sleep(900);
    try { left = await wc.executeJavaScript(INPUT_LENGTH_SCRIPT, true); } catch { left = -1; }
  }
  return { ok: true, sent: left <= 3 };
}

async function readPageContent(wc) {
  if (!wc || wc.isDestroyed()) return { ok: false, reason: 'no-tab' };
  try {
    const data = await wc.executeJavaScript(PAGE_CONTENT_SCRIPT, true);
    return { ok: true, ...data };
  } catch (error) {
    // Some pages (PDF viewer, chrome-error) can't run scripts: URL only.
    try { return { ok: true, url: wc.getURL(), title: wc.getTitle(), kind: /\.pdf($|[?#])/i.test(wc.getURL()) ? 'pdf' : 'page', text: '', description: '', selection: '' }; }
    catch { return { ok: false, reason: String(error?.message || error) }; }
  }
}

module.exports = { sendPrompt, readPageContent, INPUT_SELECTORS, focusInputScript, PAGE_CONTENT_SCRIPT };
