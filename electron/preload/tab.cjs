// Per-tab preload — injected into every web <WebContentsView>.
//
// Its only job is to give web pages the browser-level conveniences Chromium
// normally handles in its own chrome but Electron leaves to the embedder:
//   • Ctrl/Cmd + mouse-wheel  → page zoom (in/out)
//   • Ctrl/Cmd + "+" / "-" / "0" is already forwarded from the main process
//     via before-input-event, so we don't duplicate it here.
//
// We run in an isolated world with a sandboxed `require('electron')`, which
// still exposes `ipcRenderer`. We never touch page globals beyond listeners.
const { ipcRenderer, contextBridge, webFrame } = require('electron');

// Google's sign-in pages read `window.chrome` to tell a real browser from an
// app embedding a webview. Electron leaves it as an empty object, so Google
// refuses sign-in ("This browser or app may not be secure") even though Vastra
// is a full Chromium browser. Fill in the standard surface on Google's own
// sign-in hosts only. The main process decides (it has a remote off switch),
// and this must run before the page's scripts, hence the synchronous IPC.
function installChromeSurface() {
  const w = window;
  const chrome = w.chrome && typeof w.chrome === 'object' ? w.chrome : {};
  const define = (obj, key, value) => {
    if (!(key in obj)) Object.defineProperty(obj, key, { value, writable: true, configurable: true, enumerable: true });
  };
  const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
  const origin = performance.timeOrigin || Date.now();
  define(chrome, 'app', {
    isInstalled: false,
    InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
    RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
    getDetails() { return null; },
    getIsInstalled() { return false; },
    installState(cb) { if (typeof cb === 'function') setTimeout(() => cb('not_installed'), 0); },
    runningState() { return 'cannot_run'; },
  });
  define(chrome, 'runtime', {
    OnInstalledReason: { CHROME_UPDATE: 'chrome_update', INSTALL: 'install', SHARED_MODULE_UPDATE: 'shared_module_update', UPDATE: 'update' },
    OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' },
    PlatformArch: { ARM: 'arm', ARM64: 'arm64', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' },
    PlatformNaclArch: { ARM: 'arm', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' },
    PlatformOs: { ANDROID: 'android', CROS: 'cros', LINUX: 'linux', MAC: 'mac', OPENBSD: 'openbsd', WIN: 'win' },
    RequestUpdateCheckStatus: { NO_UPDATE: 'no_update', THROTTLED: 'throttled', UPDATE_AVAILABLE: 'update_available' },
  });
  define(chrome, 'csi', function csi() {
    return { startE: Math.round(origin), onloadT: Math.round(origin + (nav.loadEventEnd || nav.domContentLoadedEventEnd || 0)), pageT: performance.now(), tran: 15 };
  });
  define(chrome, 'loadTimes', function loadTimes() {
    const s = (ms) => (origin + (ms || 0)) / 1000;
    return {
      requestTime: s(nav.requestStart), startLoadTime: s(nav.startTime), commitLoadTime: s(nav.responseStart),
      finishDocumentLoadTime: s(nav.domContentLoadedEventEnd), finishLoadTime: s(nav.loadEventEnd),
      firstPaintTime: s(nav.responseEnd), firstPaintAfterLoadTime: 0, navigationType: 'Other',
      wasFetchedViaSpdy: nav.nextHopProtocol === 'h2' || nav.nextHopProtocol === 'h3',
      wasNpnNegotiated: true, npnNegotiatedProtocol: nav.nextHopProtocol || 'h2',
      wasAlternateProtocolAvailable: false, connectionInfo: nav.nextHopProtocol || 'h2',
    };
  });
  if (w.chrome !== chrome) Object.defineProperty(w, 'chrome', { value: chrome, writable: true, configurable: true, enumerable: true });
}
try {
  if (location.protocol === 'https:' && /^accounts\.(?:google|youtube)\.com$/.test(location.hostname)
      && ipcRenderer.sendSync('identity:chrome-surface', location.href) === true) {
    if (typeof contextBridge.executeInMainWorld === 'function') contextBridge.executeInMainWorld({ func: installChromeSurface });
    else webFrame.executeJavaScript(`(${installChromeSurface.toString()})()`);
  }
} catch { /* never break the page over this */ }

// Ctrl/Cmd + wheel → zoom. preventDefault stops the page from also scrolling
// or doing its own pinch handling. One IPC notch per wheel tick.
window.addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    ipcRenderer.send('zoom:wheel', { dir: e.deltaY < 0 ? 1 : -1 });
  },
  { passive: false, capture: true }
);

// Browser-style save-password detection. The isolated preload sends a real,
// user-initiated form candidate only to Vastra's main process. Web pages never
// receive the vault API, and the app UI receives metadata—not the password.
window.addEventListener('submit', (event) => {
  if (!event.isTrusted) return;
  try {
    if (!['http:', 'https:'].includes(location.protocol) || location.hostname === 'accounts.google.com') return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const passwordInput = form.querySelector('input[type="password"]');
    const password = String(passwordInput?.value || '');
    if (!password || password.length > 4096) return;
    const usernameInput = form.querySelector('input[autocomplete="username"], input[type="email"], input[name*="user" i], input[name*="email" i], input[type="text"]');
    ipcRenderer.send('vault:login-candidate', {
      origin: location.origin,
      title: document.title,
      username: String(usernameInput?.value || '').slice(0, 320),
      password,
    });
  } catch {}
}, { capture: true });

// Some trackpads/mice deliver pinch as a 'gesturechange' — map it too so
// pinch-to-zoom feels native on laptops.
let lastScale = 1;
window.addEventListener('gesturestart', (e) => { e.preventDefault(); lastScale = 1; }, { passive: false });
window.addEventListener(
  'gesturechange',
  (e) => {
    e.preventDefault();
    if (e.scale > lastScale * 1.08) { ipcRenderer.send('zoom:wheel', { dir: 1 });  lastScale = e.scale; }
    else if (e.scale < lastScale * 0.92) { ipcRenderer.send('zoom:wheel', { dir: -1 }); lastScale = e.scale; }
  },
  { passive: false }
);

// ---- Helix on the page ---------------------------------------------------------
// Two small surfaces live in a closed shadow root so page CSS can't reach them
// and page scripts can't read them:
//   • a selection toolbar (Explain / Summarise / Reply / Translate) that hands
//     the selected text to Helix in the side panel;
//   • a live overlay that shows what an AI agent is doing on this page, with a
//     Stop button so the user can always take back control.
// Styles go through a constructed stylesheet, which page CSP does not block.
const HELIX_CSS = `
  :host { all: initial; }
  .bar { position: fixed; z-index: 2147483647; display: flex; gap: 2px; padding: 4px; border-radius: 12px;
    background: rgba(24, 22, 28, 0.94); border: 1px solid rgba(255,255,255,0.10);
    box-shadow: 0 10px 30px rgba(0,0,0,0.28), 0 2px 6px rgba(0,0,0,0.18);
    font: 500 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; color: #f4f1ee;
    opacity: 0; transform: translateY(4px) scale(0.98); transition: opacity .14s ease, transform .14s ease; pointer-events: auto; }
  .bar.show { opacity: 1; transform: none; }
  .bar button { all: unset; cursor: pointer; display: flex; align-items: center; gap: 5px; padding: 7px 9px; border-radius: 8px; color: #f4f1ee; white-space: nowrap; }
  .bar button:hover { background: rgba(255,255,255,0.10); }
  .bar .spark { color: #f59e0b; font-size: 13px; }
  .bar .sep { width: 1px; margin: 5px 2px; background: rgba(255,255,255,0.12); }
  .frame { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; opacity: 0; transition: opacity .25s ease;
    box-shadow: inset 0 0 0 2px rgba(245,158,11,0.85), inset 0 0 28px rgba(245,158,11,0.30); animation: helixPulse 1.6s ease-in-out infinite; }
  .frame.show { opacity: 1; }
  @keyframes helixPulse { 0%,100% { box-shadow: inset 0 0 0 2px rgba(245,158,11,0.85), inset 0 0 22px rgba(245,158,11,0.22); }
    50% { box-shadow: inset 0 0 0 2px rgba(249,115,22,0.95), inset 0 0 40px rgba(249,115,22,0.36); } }
  .target { position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 8px; opacity: 0;
    border: 2px solid #f59e0b; background: rgba(245,158,11,0.12); box-shadow: 0 0 0 4px rgba(245,158,11,0.18);
    transition: left .28s cubic-bezier(.2,.8,.2,1), top .28s cubic-bezier(.2,.8,.2,1), width .28s, height .28s, opacity .2s; }
  .target.show { opacity: 1; }
  .cursor { position: fixed; z-index: 2147483647; pointer-events: none; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
    background: radial-gradient(circle, #fff 0 3px, #f59e0b 4px 100%); box-shadow: 0 0 0 6px rgba(245,158,11,0.25), 0 4px 12px rgba(0,0,0,0.3);
    opacity: 0; transition: left .45s cubic-bezier(.2,.8,.2,1), top .45s cubic-bezier(.2,.8,.2,1), opacity .2s; }
  .cursor.show { opacity: 1; }
  .pill { position: fixed; left: 50%; bottom: 18px; z-index: 2147483647; transform: translate(-50%, 8px); opacity: 0;
    display: flex; align-items: center; gap: 10px; padding: 7px 7px 7px 14px; border-radius: 999px; pointer-events: none;
    background: rgba(24,22,28,0.95); border: 1px solid rgba(245,158,11,0.40); color: #f4f1ee;
    box-shadow: 0 12px 30px rgba(0,0,0,0.30); font: 500 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
    transition: opacity .2s ease, transform .2s ease; }
  .pill.show { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
  .pill .dot { width: 7px; height: 7px; border-radius: 50%; background: #f59e0b; animation: helixDot 1s ease-in-out infinite; }
  @keyframes helixDot { 50% { opacity: .35; } }
  .pill b { font-weight: 650; }
  .pill button { all: unset; cursor: pointer; padding: 6px 11px; border-radius: 999px; background: rgba(255,255,255,0.10); font-weight: 600; }
  .pill button:hover { background: #dc2626; }
`;

let helixRoot = null;
function helixShadow() {
  if (helixRoot?.host.isConnected) return helixRoot;
  const host = document.createElement('vastra-helix');
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(HELIX_CSS);
  shadow.adoptedStyleSheets = [sheet];
  (document.body || document.documentElement).appendChild(host);
  helixRoot = { host, shadow };
  // A fresh host means the old surfaces are gone with the old one.
  selectionBar = null;
  overlay = null;
  return helixRoot;
}
function helixEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
const isIdentityPage = () => /^accounts\.(?:google|youtube)\.com$/.test(location.hostname);
const fromHelix = (event) => !!helixRoot && event.composedPath().includes(helixRoot.host);

// Selection toolbar ---------------------------------------------------------------
let selectionBar = null;
let selectionText = '';
let selectionEnabledAt = 0;
let selectionEnabled = true;
function selectionToolbarEnabled() {
  if (Date.now() - selectionEnabledAt > 5000) {
    try { selectionEnabled = ipcRenderer.sendSync('helix:selection-enabled') === true; } catch { selectionEnabled = false; }
    selectionEnabledAt = Date.now();
  }
  return selectionEnabled;
}
function hideSelectionBar() {
  if (!selectionBar) return;
  const bar = selectionBar;
  bar.classList.remove('show');
  setTimeout(() => { if (!bar.classList.contains('show')) bar.style.display = 'none'; }, 160);
}
function showSelectionBar(rect) {
  const { shadow } = helixShadow();
  if (!selectionBar) {
    selectionBar = helixEl('div', 'bar');
    selectionBar.setAttribute('role', 'toolbar');
    // Keep the page selection alive while the toolbar is clicked.
    selectionBar.addEventListener('mousedown', (event) => event.preventDefault());
    const add = (action, label, spark) => {
      const button = helixEl('button');
      if (spark) button.appendChild(helixEl('span', 'spark', '✦'));
      button.appendChild(document.createTextNode(label));
      button.addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        ipcRenderer.send('helix:selection-action', { action, text: selectionText });
        hideSelectionBar();
      });
      selectionBar.appendChild(button);
    };
    add('explain', 'Explain', true);
    add('summarize', 'Summarise');
    add('reply', 'Reply');
    selectionBar.appendChild(helixEl('span', 'sep'));
    add('translate', 'Translate');
    add('ask', 'Ask AI');
    add('compare', 'Compare');
    add('note', 'Note');
    shadow.appendChild(selectionBar);
  }
  const bar = selectionBar;
  bar.style.display = 'flex';
  const width = bar.offsetWidth || 340;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
  const top = rect.top > 56 ? rect.top - 46 : Math.min(window.innerHeight - 46, rect.bottom + 10);
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
  requestAnimationFrame(() => bar.classList.add('show'));
}
window.addEventListener('mouseup', (event) => {
  if (!event.isTrusted || event.button !== 0 || fromHelix(event)) return;
  setTimeout(() => {
    try {
      if (!['http:', 'https:', 'file:'].includes(location.protocol) || isIdentityPage()) return;
      const selection = window.getSelection();
      const text = String(selection?.toString() || '').trim();
      if (text.length < 3 || text.length > 12000 || !selection.rangeCount) { hideSelectionBar(); return; }
      if (!selectionToolbarEnabled()) return;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;
      selectionText = text;
      showSelectionBar(rect);
    } catch {}
  }, 10);
}, true);
window.addEventListener('mousedown', (event) => { if (!fromHelix(event)) hideSelectionBar(); }, true);
window.addEventListener('scroll', hideSelectionBar, { capture: true, passive: true });
window.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideSelectionBar(); }, true);

// Live agent overlay --------------------------------------------------------------
let overlay = null;
function ensureOverlay() {
  const { shadow } = helixShadow();
  if (overlay) return overlay;
  const frame = helixEl('div', 'frame');
  const target = helixEl('div', 'target');
  const cursor = helixEl('div', 'cursor');
  const pill = helixEl('div', 'pill');
  const text = helixEl('span');
  const actor = helixEl('b');
  const label = helixEl('span');
  text.append(actor, document.createTextNode(' · '), label);
  const stop = helixEl('button', '', 'Stop');
  stop.addEventListener('click', (event) => { if (event.isTrusted) ipcRenderer.send('helix:overlay-stop'); });
  pill.append(helixEl('span', 'dot'), text, stop);
  shadow.append(frame, target, cursor, pill);
  overlay = { frame, target, cursor, pill, actor, label };
  return overlay;
}
ipcRenderer.on('helix:overlay', (_event, payload = {}) => {
  try {
    if (payload.state !== 'active') {
      if (!overlay) return;
      for (const el of [overlay.frame, overlay.target, overlay.cursor, overlay.pill]) el.classList.remove('show');
      return;
    }
    const o = ensureOverlay();
    o.actor.textContent = String(payload.actor || 'Helix').slice(0, 40);
    o.label.textContent = `${String(payload.label || 'Working').slice(0, 60)}…`;
    o.frame.classList.add('show');
    o.pill.classList.add('show');
    const r = payload.rect;
    if (r && Number.isFinite(r.x) && Number.isFinite(r.y) && r.w > 0 && r.h > 0) {
      Object.assign(o.target.style, { left: `${r.x - 4}px`, top: `${r.y - 4}px`, width: `${r.w + 8}px`, height: `${r.h + 8}px` });
      Object.assign(o.cursor.style, { left: `${r.x + r.w / 2}px`, top: `${r.y + r.h / 2}px` });
      o.target.classList.add('show');
      o.cursor.classList.add('show');
    } else {
      o.target.classList.remove('show');
      o.cursor.classList.remove('show');
    }
  } catch {}
});

// Glance (Zen-style): Alt+click a link to preview it in a floating panel
// instead of navigating. Captured before the page's own handlers.
window.addEventListener('click', (e) => {
  if (!e.altKey || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const link = e.target && typeof e.target.closest === 'function' ? e.target.closest('a[href]') : null;
  if (!link) return;
  const href = link.href;
  if (!/^https?:\/\//i.test(href || '')) return;
  e.preventDefault();
  e.stopPropagation();
  try { ipcRenderer.send('glance:request', { url: href }); } catch { /* ignore */ }
}, true);
