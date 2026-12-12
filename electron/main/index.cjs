// =============================================================================
// Vastra — Electron main process (production-safe).
//
// Hardened for packaged builds:
//   - File-based logging (visible after packaging; you can't see stdout from
//     a windowed exe on Windows otherwise).
//   - Robust path resolution that works in dev, packaged ASAR, and packaged
//     non-ASAR.
//   - Hard timer that force-shows the window even if `ready-to-show` never
//     fires (so a renderer crash is never silent).
//   - DevTools auto-open on `did-fail-load` / renderer crash with the error
//     bubbled to the user.
//   - Top-level try/catch + global handlers around app boot.
// =============================================================================

const { app, BrowserWindow, WebContentsView, ipcMain, shell, nativeTheme, dialog, protocol, net, session, Menu, clipboard, safeStorage, crashReporter, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFile, spawn } = require('node:child_process');
const { googleExternalUrl, isGoogleAuthRejectedUrl, isIdentityUrl, isGoogleIdentityUrl } = require('./google-auth.cjs');
const { createGoogleOAuth } = require('./google-oauth.cjs');
const extractZip = require('./safe-extract-zip.cjs');
const { createUpdater } = require('./updater.cjs');
const { createCrashGuard } = require('./crash-guard.cjs');
const browserImport = require('./browser-import.cjs');
const { createGoogleWebAccount } = require('./google-web-account.cjs');
const googleHome = require('./google-home.cjs');
const aiPlace = require('./ai-place.cjs');
const pageTools = require('./page-tools.cjs');
const speech = require('./speech.cjs');
const { createExtensionsManager } = require('./extensions-manager.cjs');
const { createCredentialVault, fillPasswordInWebContents } = require('./credential-vault.cjs');
const { createAgentServer } = require('./agent-server.cjs');
const { createAgentControls } = require('./agent-controls.cjs');
const { createAgentAi } = require('./agent-ai.cjs');
const { createGeminiLive } = require('./gemini-live.cjs');
const { createHelixPairing } = require('./helix-pairing.cjs');

let agentApiEnabled = false;
let forcedAgentConfig = null;
let helixPairing = null;

// Isolated automation/QA runs can opt into a separate profile and instance.
// Normal user launches keep the single-instance, shared-profile behavior.
const testProfileArg = process.argv.find((value) => value.startsWith('--vastra-user-data-dir='));
if (testProfileArg) {
  const requestedProfile = path.resolve(testProfileArg.slice('--vastra-user-data-dir='.length));
  if (requestedProfile) app.setPath('userData', requestedProfile);
}
const allowMultipleInstances = process.argv.includes('--allow-multiple-instances');

// ---------- logging --------------------------------------------------------
// Write to a file inside userData so we have something to inspect on Windows
// where a packaged GUI exe has no attached console.
let LOG_FILE = null;
function getLogFile() {
  if (LOG_FILE) return LOG_FILE;
  try {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    LOG_FILE = path.join(dir, 'vastra-main.log');
  } catch (e) {
    LOG_FILE = path.join(process.cwd(), 'vastra-main.log');
  }
  return LOG_FILE;
}

function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.map((a) => {
    if (a instanceof Error) return `${a.message}\n${a.stack || ''}`;
    if (typeof a === 'object') { try { return JSON.stringify(a); } catch { return String(a); } }
    return String(a);
  }).join(' ')}\n`;
  queueLogLine(line);
  try { console.log(line.trimEnd()); } catch { /* console may be unavailable */ }
}

// Log lines are batched and written off the main thread's critical path; the
// file rotates at LOG_MAX_BYTES keeping LOG_KEEP old copies (.1 … .3).
// Anything still queued is written synchronously on exit so a crash right
// after a log call still leaves the line on disk.
const LOG_MAX_BYTES = 5 * 1024 * 1024;
const LOG_KEEP = 3;
let logQueue = [];
let logBytes = -1;
let logFlushScheduled = false;
let logWriting = false;
function rotateLogIfNeeded(file, incoming) {
  if (logBytes < 0) { try { logBytes = fs.statSync(file).size; } catch { logBytes = 0; } }
  if (logBytes + incoming <= LOG_MAX_BYTES) return;
  try {
    for (let i = LOG_KEEP - 1; i >= 1; i--) {
      try { fs.renameSync(`${file}.${i}`, `${file}.${i + 1}`); } catch { /* gap */ }
    }
    fs.renameSync(file, `${file}.1`);
  } catch { /* first rotation, or file locked */ }
  logBytes = 0;
}
function flushLogQueue(sync = false) {
  logFlushScheduled = false;
  if (!logQueue.length || (logWriting && !sync)) return;
  const chunk = logQueue.join('');
  logQueue = [];
  const file = getLogFile();
  try { rotateLogIfNeeded(file, Buffer.byteLength(chunk)); } catch {}
  logBytes += Buffer.byteLength(chunk);
  if (sync) { try { fs.appendFileSync(file, chunk); } catch {} return; }
  logWriting = true;
  fs.appendFile(file, chunk, () => {
    logWriting = false;
    if (logQueue.length) scheduleLogFlush();
  });
}
function scheduleLogFlush() {
  if (logFlushScheduled) return;
  logFlushScheduled = true;
  setTimeout(flushLogQueue, 50).unref?.();
}
function queueLogLine(line) {
  logQueue.push(line);
  scheduleLogFlush();
}
process.on('exit', () => flushLogQueue(true));

process.on('uncaughtException', (err) => log('uncaughtException', err));
process.on('unhandledRejection', (err) => log('unhandledRejection', err));

// Native crash dumps stay on this machine (userData/Crashpad). Nothing is
// uploaded; "Save diagnostics" can include them when the user chooses to.
try { crashReporter.start({ uploadToServer: false, compress: true }); } catch (e) { log('crashReporter', e); }

const crashGuard = createCrashGuard({
  userData: app.getPath('userData'),
  log: (...a) => log(...a),
  forceSafeMode: process.argv.includes('--safe-mode'),
});
const SAFE_MODE = crashGuard.safeMode;

// ---------- privileged scheme registration --------------------------------
// MUST run before `app.whenReady()`. Lets us load our renderer over a
// proper https-like origin (`app://`) so ES modules + crossorigin work
// in packaged builds — `file://` blocks both.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// ---------- performance / connectivity tuning ------------------------------
// These switches must be set BEFORE app `ready`. They make pages load and
// download noticeably faster on most connections:
//   • ParallelDownloading    — split downloads into parallel chunks
//   • smooth-scrolling        — native-feeling inertia
//   • bigger code/disk caches — fewer re-fetches on revisits
// Boot flags persisted by the renderer (Settings → Performance). Read here —
// BEFORE app `ready` — because hardware acceleration / smooth scrolling can
// only be changed pre-launch. That's why those toggles say "restart to apply".
function flagsFilePath() {
  try { return path.join(app.getPath('userData'), 'vastra-flags.json'); } catch { return null; }
}
function readBootFlags() {
  try {
    const p = flagsFilePath();
    if (p && fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8')) || {};
  } catch { /* ignore */ }
  return {};
}
const bootFlags = readBootFlags();

try {
  app.commandLine.appendSwitch('enable-features', 'ParallelDownloading,NetworkServiceInProcess');
  app.commandLine.appendSwitch('disk-cache-size', String(256 * 1024 * 1024)); // 256 MB
  app.commandLine.appendSwitch('enable-widevine-cdm');
  // Keep web storage durable: don't let Chromium evict/discard localStorage or
  // IndexedDB under memory pressure, and don't throttle the storage flush
  // timer when tabs are backgrounded — both can drop a site's saved login.
  app.commandLine.appendSwitch('disable-features', 'DiskAllocatorPressure,IntensiveWakeUpThrottling');
  if (bootFlags.smoothScroll === false) app.commandLine.appendSwitch('disable-smooth-scrolling');
  else app.commandLine.appendSwitch('enable-smooth-scrolling');
  if (bootFlags.hardwareAccel === false) { try { app.disableHardwareAcceleration(); } catch {} }
} catch (e) { /* ignore — non-fatal */ }

// A clean, current Chrome user-agent. The default Electron UA contains
// "Electron/x" + the app name, which some CDNs and sites treat as a bot or
// serve a heavy legacy fallback to — slowing everything down. We mirror the
// embedded Chromium version so feature detection stays honest.
function chromeUserAgent() {
  const chrome = (process.versions.chrome || '120.0.0.0');
  const plat = process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : process.platform === 'linux'
      ? 'X11; Linux x86_64'
      : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`;
}
const VASTRA_UA = chromeUserAgent();
// v1.5 stored the default Personal workspace here. Reuse it as the universal
// normal-browser profile so upgrades retain existing logins while every
// normal workspace now sees the same session.
const NORMAL_PARTITION = 'persist:vastra-personal';

log('=== boot ===',
    'platform=' + process.platform,
    'electron=' + process.versions.electron,
    'node=' + process.versions.node,
    'isPackaged=' + app.isPackaged,
    'execPath=' + process.execPath,
    '__dirname=' + __dirname,
    'cwd=' + process.cwd(),
    'resourcesPath=' + (process.resourcesPath || '(n/a)'));

const IS_DEV = !app.isPackaged && process.env.NODE_ENV !== 'production' && !process.argv.includes('--production-assets');
const DEV_URL = 'http://localhost:5173';

// ---------- path resolution -----------------------------------------------
// In dev:       project-root/electron/main/index.cjs        (__dirname there)
// In ASAR:      resources/app.asar/electron/main/index.cjs
// Unpacked:     resources/app/electron/main/index.cjs
// In every case, `dist/index.html` is two levels up from __dirname.

function existsSafe(p) {
  try { return p && fs.existsSync(p); } catch { return false; }
}

function resolveDistRoot() {
  const candidates = [
    path.join(__dirname, '..', '..', 'dist'),
    path.join(app.getAppPath(), 'dist'),
    path.join(process.resourcesPath || '', 'app.asar', 'dist'),
    path.join(process.resourcesPath || '', 'app', 'dist'),
  ];
  for (const p of candidates) if (existsSafe(path.join(p, 'index.html'))) return p;
  log('!! could not find dist/. Tried:', candidates);
  return null;
}

function resolveIndexHtml() {
  const root = resolveDistRoot();
  return root ? path.join(root, 'index.html') : null;
}

function resolvePreload() {
  const candidates = [
    path.join(__dirname, '..', 'preload', 'index.cjs'),
    path.join(app.getAppPath(), 'electron', 'preload', 'index.cjs'),
    path.join(process.resourcesPath || '', 'app.asar', 'electron', 'preload', 'index.cjs'),
    path.join(process.resourcesPath || '', 'app', 'electron', 'preload', 'index.cjs'),
  ];
  for (const p of candidates) if (existsSafe(p)) return p;
  log('!! could not find preload. Tried:', candidates);
  return null;
}

// Per-tab preload (Ctrl+wheel zoom etc.) injected into every web view.
function resolveTabPreload() {
  const candidates = [
    path.join(__dirname, '..', 'preload', 'tab.cjs'),
    path.join(app.getAppPath(), 'electron', 'preload', 'tab.cjs'),
    path.join(process.resourcesPath || '', 'app.asar', 'electron', 'preload', 'tab.cjs'),
    path.join(process.resourcesPath || '', 'app', 'electron', 'preload', 'tab.cjs'),
  ];
  for (const p of candidates) if (existsSafe(p)) return p;
  log('!! could not find tab preload. Tried:', candidates);
  return null;
}

function resolveIcon() {
  const isWin = process.platform === 'win32';
  const fname = isWin ? 'icon.ico' : 'icon.png';
  const candidates = [
    path.join(__dirname, '..', fname),                                           // shipped next to main
    path.join(__dirname, '..', '..', 'build', fname),                            // dev
    path.join(app.getAppPath(), 'electron', fname),
    path.join(app.getAppPath(), 'build', fname),
    path.join(process.resourcesPath || '', 'app.asar', 'electron', fname),
    path.join(process.resourcesPath || '', 'electron', fname),
  ];
  for (const p of candidates) if (existsSafe(p)) return p;
  return undefined;
}

// ---------- tab manager ----------------------------------------------------
// ---- sign-in popups ---------------------------------------------------------
function popupWindowOptions(parent, openerWc, features = '') {
  const num = (key, fallback) => {
    const m = new RegExp(`(?:^|,)\\s*${key}\\s*=\\s*(\\d+)`, 'i').exec(features || '');
    return m ? Math.max(320, Math.min(1600, Number(m[1]))) : fallback;
  };
  return {
    width: num('width', 520),
    height: num('height', 680),
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#FFFFFF',
    icon: path.join(__dirname, '..', 'icon.png'),
    webPreferences: {
      session: openerWc.session,
      preload: resolveTabPreload() || undefined,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  };
}
function configurePopupWindow(child) {
  try {
    child.setMenuBarVisibility(false);
    const cwc = child.webContents;
    // A popup that opens yet another window gets a normal tab instead.
    cwc.setWindowOpenHandler(({ url }) => {
      emitToRenderer('tab:open-request', { url });
      return { action: 'deny' };
    });
    cwc.on('page-title-updated', (_e, title) => { try { child.setTitle(title || 'Sign in'); } catch {} });
  } catch (e) { log('configurePopupWindow', e); }
}

// Rough "same site" key: hostname without www. and, for 3+ labels, just the
// last two (mail.google.com ~ google.com). Good enough for Glance decisions.
function siteKey(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.');
    return parts.length > 2 ? parts.slice(-2).join('.') : host;
  } catch { return ''; }
}

// Small sign-in dialog for HTTP authentication (Basic/Digest), like Chrome's.
// The values go straight back to Chromium's auth callback; nothing is stored.
function askHttpCredentials(parent, authInfo = {}) {
  return new Promise((resolve) => {
    const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const host = esc(`${authInfo.host || ''}${authInfo.port && ![80, 443].includes(authInfo.port) ? `:${authInfo.port}` : ''}`);
    const realm = esc(authInfo.realm);
    const dark = nativeTheme.shouldUseDarkColors;
    const c = dark ? { bg: '#1E1A15', ink: '#F0ECE6', soft: '#B5AEA6', line: '#3A332A', field: '#14110D' } : { bg: '#FFFFFF', ink: '#1A1714', soft: '#6B6560', line: '#E4DED6', field: '#FAF8F5' };
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>Sign in</title>
<style>*{box-sizing:border-box}body{margin:0;padding:22px;font:13px/1.45 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;background:${c.bg};color:${c.ink}}
h1{font-size:16px;margin:0 0 4px}p{margin:0 0 14px;color:${c.soft};word-break:break-all}label{display:block;font-size:11.5px;color:${c.soft};margin:10px 0 4px}
input{width:100%;height:34px;border:1px solid ${c.line};border-radius:8px;background:${c.field};color:${c.ink};padding:0 10px;font:inherit;outline:none}input:focus{border-color:#E8622A}
.row{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}button{height:32px;padding:0 16px;border-radius:8px;border:1px solid ${c.line};background:transparent;color:${c.ink};font:inherit;cursor:pointer}
button.p{background:#E8622A;border-color:#E8622A;color:#fff;font-weight:600}</style></head><body>
<h1>Sign in</h1><p>${host} asks you to sign in${realm ? ` to “${realm}”` : ''}.</p>
<form id="f"><label for="u">Username</label><input id="u" autocomplete="username" autofocus><label for="p">Password</label><input id="p" type="password" autocomplete="current-password">
<div class="row"><button type="button" id="c">Cancel</button><button class="p" type="submit">Sign in</button></div></form>
<script>const go=(v)=>{location.href='vastra-auth://'+v};document.getElementById('c').onclick=()=>go('cancel');
document.getElementById('f').onsubmit=(e)=>{e.preventDefault();go('ok?u='+encodeURIComponent(u.value)+'&p='+encodeURIComponent(p.value))};
addEventListener('keydown',(e)=>{if(e.key==='Escape')go('cancel')});</script></body></html>`;
    let done = false;
    const dlg = new BrowserWindow({
      parent: parent && !parent.isDestroyed() ? parent : undefined, modal: !!parent,
      width: 400, height: 340, resizable: false, minimizable: false, maximizable: false,
      show: false, title: 'Sign in', backgroundColor: c.bg, autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true },
    });
    const finish = (value) => { if (done) return; done = true; resolve(value); try { if (!dlg.isDestroyed()) dlg.close(); } catch {} };
    dlg.webContents.on('will-navigate', (event, target) => {
      event.preventDefault();
      if (!String(target).startsWith('vastra-auth://ok')) { finish(null); return; }
      try {
        const q = new URL(String(target).replace('vastra-auth://', 'http://x/')).searchParams;
        finish({ username: q.get('u') || '', password: q.get('p') || '' });
      } catch { finish(null); }
    });
    dlg.on('closed', () => finish(null));
    dlg.once('ready-to-show', () => dlg.show());
    dlg.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => finish(null));
  });
}

class TabManager {
  constructor(win) {
    this.win = win;
    this.tabs = new Map();
    this.activeId = null;
    this.bounds = { x: 0, y: 0, width: 0, height: 0 };
    this.hidden = true;
    this.keepAlive = new Map();   // tabId -> setTimeout handle (app keep-alive)
    // Docked DevTools, Chrome-style: one WebContentsView per inspected tab,
    // laid out beside the page. WebContentsView pages cannot use Electron's
    // own right/bottom docking, so Vastra hosts the DevTools frontend itself.
    this.devtools = new Map();    // tabId -> WebContentsView
    this.devtoolsRatio = 0.4;
    // Split view / Glance: when non-empty, these views are shown together at
    // renderer-measured rects instead of the single active view. Each entry
    // is { id, x, y, width, height, radius }.
    this.panes = [];
    // Page fullscreen (a video's ⛶ button, element.requestFullscreen()):
    // the tab's view covers the whole screen, Chrome-style, until the page
    // exits fullscreen or the user presses Esc.
    this.htmlFullscreenId = null;
    this.windowWasFullscreen = false;
    win.on('resize', () => { if (this.htmlFullscreenId) this.applyBounds(); });
    // Mouse side buttons (and keyboard Back/Forward keys) go back and forward.
    win.on('app-command', (_e, cmd) => {
      if (!this.activeId) return;
      if (cmd === 'browser-backward') this.goBack(this.activeId);
      else if (cmd === 'browser-forward') this.goForward(this.activeId);
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (this.htmlFullscreenId && input.type === 'keyDown' && (input.key === 'Escape' || input.key === 'F11')) { event.preventDefault(); this.exitPageFullscreen(); }
    });
    win.on('leave-full-screen', () => {
      // Esc / F11 left window fullscreen while a page was fullscreen.
      const id = this.htmlFullscreenId;
      if (!id) return;
      const v = this.tabs.get(id);
      try { v?.webContents?.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {}); } catch {}
      this.leaveHtmlFullscreen(id, { fromWindow: true });
    });
    // AI Place: one extra view docked beside the page ({ id, x, y, width,
    // height, radius }). Independent of the active tab, split view and
    // hide()/show(); the renderer removes it itself while menus are open.
    this.side = null;
  }
  setSideView(spec) {
    const prevId = this.side?.id;
    const next = spec && typeof spec.id === 'string' ? {
      id: spec.id,
      x: Number(spec.x) || 0, y: Number(spec.y) || 0,
      width: Math.max(0, Number(spec.width) || 0), height: Math.max(0, Number(spec.height) || 0),
      radius: Number(spec.radius) || 0,
    } : null;
    if (prevId && prevId !== next?.id && this.tabs.has(prevId)) {
      const visibleElsewhere = prevId === this.activeId && !this.hidden && !this.panes.length;
      if (!visibleElsewhere && !this.panes.some((p) => p.id === prevId)) {
        try { this.win.contentView.removeChildView(this.tabs.get(prevId)); } catch {}
      }
    }
    // Remembered even if the view doesn't exist yet: createTab attaches it.
    this.side = next;
    this.applySide();
  }
  applySide() {
    const sp = this.side;
    if (!sp || !this.tabs.has(sp.id)) return;
    const v = this.tabs.get(sp.id);
    if (v.__crashed) return;
    try { this.win.contentView.addChildView(v); } catch {}
    v.setBounds({ x: Math.round(sp.x), y: Math.round(sp.y), width: Math.round(sp.width), height: Math.round(sp.height) });
    if (typeof v.setBorderRadius === 'function') {
      try { v.setBorderRadius(Math.max(0, Math.min(24, Math.round(sp.radius || 0)))); } catch {}
    }
  }
  paneIds() { return new Set(this.panes.map((p) => p.id)); }
  setPanes(panes) {
    const next = (Array.isArray(panes) ? panes : [])
      .filter((p) => p && typeof p.id === 'string' && this.tabs.has(p.id))
      .slice(0, 4)
      .map((p) => ({
        id: p.id,
        x: Number(p.x) || 0, y: Number(p.y) || 0,
        width: Math.max(0, Number(p.width) || 0), height: Math.max(0, Number(p.height) || 0),
        radius: Number(p.radius) || 0,
      }));
    const keep = new Set(next.map((p) => p.id));
    // Leaving split/glance: the active view goes back to the normal layout.
    if (!next.length && this.activeId) keep.add(this.activeId);
    for (const p of this.panes) {
      if (!keep.has(p.id)) { try { this.win.contentView.removeChildView(this.tabs.get(p.id)); } catch {} }
    }
    // While panes are shown, the active view is only visible if it is a pane.
    if (next.length && this.activeId && !keep.has(this.activeId) && this.tabs.has(this.activeId)) {
      try { this.win.contentView.removeChildView(this.tabs.get(this.activeId)); } catch {}
      this.detachDevtools(this.activeId);
    }
    this.panes = next;
    if (this.hidden) return;
    if (next.length) {
      for (const p of next) {
        const v = this.tabs.get(p.id);
        if (!v || v.__crashed) continue;
        try { this.win.contentView.addChildView(v); } catch {}
      }
    } else if (this.activeId && this.tabs.has(this.activeId) && !this.tabs.get(this.activeId).__crashed) {
      try { this.win.contentView.addChildView(this.tabs.get(this.activeId)); } catch {}
      this.attachDevtools(this.activeId);
    }
    this.applyBounds();
  }
  setPinned(id, pinned) {
    const v = this.tabs.get(id);
    if (v) v.__pinned = !!pinned;
  }
  async thumbnail(id) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed() || v.__crashed) return null;
    try {
      const image = await v.webContents.capturePage();
      if (image.isEmpty()) return null;
      const small = image.resize({ width: 320, quality: 'good' });
      return `data:image/jpeg;base64,${small.toJPEG(72).toString('base64')}`;
    } catch { return null; }
  }
  // Picture-in-picture for the playing (or largest) video on the page.
  async pictureInPicture(id) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return { ok: false, reason: 'no-tab' };
    const script = `(async () => {
      try {
        if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return { ok: true, state: 'closed' }; }
        const vids = Array.from(document.querySelectorAll('video')).filter((el) => el.readyState > 0 && !el.disablePictureInPicture);
        if (!vids.length) return { ok: false, reason: 'no-video' };
        const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
        vids.sort((a, b) => (Number(!b.paused) - Number(!a.paused)) || (area(b) - area(a)));
        await vids[0].requestPictureInPicture();
        return { ok: true, state: 'open' };
      } catch (e) { return { ok: false, reason: String((e && e.message) || e) }; }
    })()`;
    try {
      // userGesture=true: requestPictureInPicture needs a user activation.
      return await v.webContents.executeJavaScript(script, true);
    } catch (e) { return { ok: false, reason: String(e?.message || e) }; }
  }
  attachDevtools(id) {
    const dv = this.devtools.get(id);
    if (dv && !this.hidden) { try { this.win.contentView.addChildView(dv); } catch {} }
  }
  detachDevtools(id) {
    const dv = this.devtools.get(id);
    if (dv) { try { this.win.contentView.removeChildView(dv); } catch {} }
  }
  destroyDevtools(id) {
    const dv = this.devtools.get(id);
    if (!dv) return;
    this.detachDevtools(id);
    this.devtools.delete(id);
    try { dv.webContents.close(); } catch {}
  }
  openDockedDevtools(id) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return false;
    if (this.devtools.has(id)) return true;
    const wc = v.webContents;
    // Auto-dark holds a debugger session; DevTools needs its own.
    try { if (wc.debugger.isAttached()) wc.debugger.detach(); } catch {}
    const dv = new WebContentsView();
    try { dv.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#242424' : '#FFFFFF'); } catch {}
    this.devtools.set(id, dv);
    wc.setDevToolsWebContents(dv.webContents);
    wc.openDevTools({ mode: 'detach', activate: false });
    wc.once('devtools-closed', () => { this.destroyDevtools(id); this.applyBounds(); });
    if (this.activeId === id) { this.attachDevtools(id); this.applyBounds(); }
    return true;
  }
  emit(channel, payload) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload);
  }
  createTab(id, url, incognito = false, muted = false, workspaceId = 'personal') {
    if (this.tabs.has(id)) return this.tabs.get(id);
    // Incognito windows enforce a private session for every web tab they own,
    // even if renderer state accidentally omits the per-tab flag. This keeps
    // private-window isolation a main-process security guarantee rather than
    // a UI convention.
    const useIncognito = !!(incognito || this.win?.__incognitoOnly);
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        // Per-tab preload: Ctrl+wheel / pinch zoom for web pages.
        preload: resolveTabPreload() || undefined,
        // Throttle INACTIVE tabs (pause their timers/animations/rendering when
        // backgrounded) so idle tabs stop burning CPU — the Zen-style "light
        // on resources" behavior. The active/foreground tab is never throttled.
        backgroundThrottling: !agentApiEnabled,
        // Sessions:
        //  • normal tabs → one NAMED PERSISTENT partition shared by every
        //    workspace. The `persist:` prefix writes cookies/local storage to
        //    disk, and the shared profile makes a website login available
        //    everywhere in Vastra, like one normal Chrome profile.
        //    (Relying on the default session left some auth cookies as
        //    session-only, causing the "logged out on restart" bug.)
        //  • incognito tabs → an in-memory partition (no `persist:`) so nothing
        //    is ever written to disk and it's wiped when released.
        partition: useIncognito ? `vastra-incognito-${workspaceId}` : NORMAL_PARTITION,
      },
    });
    view.__incognito = useIncognito;
    // Tune whichever session this tab uses: clean UA, faster fetches, and —
    // crucially — wire the download manager so files from THIS tab actually
    // save to disk (previously only the default session was hooked, so
    // incognito downloads silently no-op'd).
    try { tuneSession(view.webContents.session); } catch (e) { log('tuneSession', e); }
    if (useIncognito) {
      try { configurePermissions(session.fromPartition(`vastra-incognito-${workspaceId}`)); } catch (e) { log('incognito perms', e); }
    }
    const wc = view.webContents;
    if (muted) { try { wc.setAudioMuted(true); } catch (e) { log('setAudioMuted', e); } }
    attachFindEventsTo(view);
    // Forward browser-level shortcuts the page would otherwise swallow.
    forwardShortcutsFrom(wc);
    // Real right-click context menu (Back / Forward / Reload / Save / Print
    // / Search / Inspect / View source) — matches Chrome's behavior.
    attachContextMenuTo(wc);
    // Follow Vastra's dark/light theme. Re-apply after each navigation (a
    // cross-origin load spins up a new renderer that loses the override) and
    // after DevTools closes (we drop the debugger while it's open).
    applyWebThemeToTab(view);
    wc.on('dom-ready',       () => applyAutoDark(wc, nativeTheme.shouldUseDarkColors));
    // Release the debugger before the request for a sign-in page goes out.
    wc.on('did-start-navigation', (details) => {
      if (details?.isMainFrame && isIdentityUrl(details.url)) applyAutoDark(wc, false);
    });
    wc.on('devtools-closed', () => applyAutoDark(wc, nativeTheme.shouldUseDarkColors));
    wc.on('page-title-updated',   (_e, title)  => this.emit('tab:meta', { id, patch: { title } }));
    wc.on('page-favicon-updated', (_e, icons)  => this.emit('tab:meta', { id, patch: { favicon: icons?.[0] || null } }));
    wc.on('did-start-loading',  () => this.emit('tab:meta', { id, patch: { loading: true } }));
    wc.on('did-stop-loading',   () => this.emit('tab:meta', {
      id,
      patch: {
        loading: false, url: wc.getURL(),
        googleAuthBlocked: isGoogleAuthRejectedUrl(wc.getURL()),
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
      },
    }));
    wc.on('did-navigate', (_e, navUrl) => {
      const googleAuthRejected = isGoogleAuthRejectedUrl(navUrl);
      this.emit('tab:meta', { id, patch: { url: navUrl, googleAuthBlocked: googleAuthRejected } });
      if (googleAuthRejected && !view.__googleAuthBlocked) {
        view.__googleAuthBlocked = true;
        // Google deliberately rejects account authentication inside embedded
        // Chromium surfaces. Replace the dead-end page in the renderer with a
        // safe recovery screen; no URL, cookie, or account data crosses IPC.
        this.emit('account:google-auth-blocked', { id, reason: 'embedded-user-agent' });
      } else if (!googleAuthRejected) {
        view.__googleAuthBlocked = false;
      }
    });
    wc.on('did-navigate-in-page', (_e, navUrl)=> this.emit('tab:meta', { id, patch: { url: navUrl } }));
    wc.on('did-start-navigation', (_e, _url, _inPlace, isMainFrame) => {
      if (isMainFrame) resetReaderMode(view);
    });
    // A crashed page renders nothing. Detach the dead view so the renderer's
    // "page crashed" surface shows instead, and wait for an explicit reload.
    wc.on('render-process-gone', (_e, details) => {
      if (details?.reason === 'clean-exit') return;
      log('tab render-process-gone', { id, reason: details?.reason });
      view.__crashed = details?.reason || 'crashed';
      if (this.activeId === id) { try { this.win.contentView.removeChildView(view); } catch {} }
      this.emit('tab:meta', { id, patch: { crashed: view.__crashed, loading: false, audible: false } });
    });
    // Split view: clicking into a pane makes it the active tab.
    wc.on('focus', () => this.emit('tab:focused', { id }));
    // "Leave site? Changes you made may not be saved." Without this, Electron
    // silently keeps the page, so tabs with unsaved forms could not close.
    wc.on('will-prevent-unload', (event) => {
      if (this.win.isDestroyed()) { event.preventDefault(); return; }
      const choice = dialog.showMessageBoxSync(this.win, {
        type: 'question', title: 'Leave site?', message: 'Leave site?',
        detail: 'Changes you made may not be saved.',
        buttons: ['Leave', 'Stay'], defaultId: 0, cancelId: 1, noLink: true,
      });
      if (choice === 0) event.preventDefault();
    });
    // Sites behind a username/password box (routers, intranets): ask, like Chrome.
    wc.on('login', (event, details, authInfo, callback) => {
      event.preventDefault();
      askHttpCredentials(this.win, authInfo).then((cred) => {
        if (cred) callback(cred.username, cred.password); else callback();
      }).catch(() => callback());
    });
    wc.on('enter-html-full-screen', () => this.enterHtmlFullscreen(id));
    wc.on('leave-html-full-screen', () => this.leaveHtmlFullscreen(id));
    // Esc (and F11) leave page fullscreen, as in Chrome. Electron only does
    // this for a window's own page, not for tab views.
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || this.htmlFullscreenId !== id) return;
      if (input.key === 'Escape' || input.key === 'F11') { event.preventDefault(); this.exitPageFullscreen(); }
    });
    // Zen-style: links to another site from a pinned tab open in Glance
    // instead of navigating the pinned tab away.
    wc.on('will-navigate', (event) => {
      if (!view.__pinned || event?.isMainFrame === false) return;
      const target = event?.url || '';
      if (!/^https?:/i.test(target)) return;
      if (siteKey(target) && siteKey(target) !== siteKey(wc.getURL())) {
        event.preventDefault();
        this.emit('tab:glance-request', { id, url: target });
      }
    });
    wc.on('unresponsive', () => this.promptUnresponsive(id, view));
    wc.on('responsive', () => { view.__hangPrompted = false; });
    wc.on('media-started-playing', () => { view.__mediaSeen = Date.now(); this.emit('tab:meta', { id, patch: { audible: true } }); });
    wc.on('media-paused',          () => this.emit('tab:meta', { id, patch: { audible: false } }));
    wc.setWindowOpenHandler(({ url: openUrl, disposition, features }) => {
      // A `target="_blank"` (or window.open) link that points straight at a
      // file should DOWNLOAD — not open a blank dead tab. This is the #1
      // reason "download didn't start, just opened a page" happens.
      if (looksLikeDownload(openUrl)) {
        try { wc.downloadURL(openUrl); } catch (e) { log('downloadURL (popup)', e); }
        return { action: 'deny' };
      }
      // `window.open(url, name, features)` is a popup, exactly as in Chrome.
      // "Sign in with Google/Apple/Microsoft" depends on it: the provider
      // reports back through `window.opener`, which a new tab would sever.
      if (disposition === 'new-window' || (isIdentityUrl(openUrl) && disposition !== 'foreground-tab' && disposition !== 'background-tab')) {
        return { action: 'allow', overrideBrowserWindowOptions: popupWindowOptions(this.win, wc, features) };
      }
      this.emit('tab:open-request', { url: openUrl });
      return { action: 'deny' };
    });
    wc.on('did-create-window', (child) => configurePopupWindow(child));
    this.tabs.set(id, view);
    if (url) wc.loadURL(url).catch((err) => log('tab loadURL failed', url, err));
    if (this.side?.id === id) this.applySide();
    return view;
  }
  exitPageFullscreen() {
    const id = this.htmlFullscreenId;
    if (!id) return;
    const v = this.tabs.get(id);
    try { v?.webContents?.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {}); } catch {}
    this.leaveHtmlFullscreen(id);
  }
  setActive(id) {
    if (this.htmlFullscreenId && this.htmlFullscreenId !== id) this.exitPageFullscreen();
    if (this.activeId === id) { this.applyBounds(); return; }
    const panes = this.paneIds();
    if (this.activeId && this.tabs.has(this.activeId) && !panes.has(this.activeId)) {
      try { this.win.contentView.removeChildView(this.tabs.get(this.activeId)); } catch {}
      this.detachDevtools(this.activeId);
    }
    this.activeId = id;
    // In split view every pane stays on screen; focusing one changes nothing visually.
    if (panes.size) { this.applyBounds(); return; }
    if (id && this.tabs.has(id) && !this.tabs.get(id).__crashed) {
      this.win.contentView.addChildView(this.tabs.get(id));
      this.attachDevtools(id);
      this.applyBounds();
    }
  }
  async promptUnresponsive(id, view) {
    if (view.__hangPrompted || this.activeId !== id || this.win.isDestroyed()) return;
    view.__hangPrompted = true;
    const title = (() => { try { return view.webContents.getTitle(); } catch { return ''; } })();
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'warning',
      title: 'Page unresponsive',
      message: `${title || 'This page'} isn’t responding`,
      detail: 'You can wait for it to respond, or reload the page.',
      buttons: ['Wait', 'Reload page'],
      defaultId: 0, cancelId: 0, noLink: true,
    }).catch(() => ({ response: 0 }));
    if (response === 1) this.reload(id, { force: true });
    else setTimeout(() => { view.__hangPrompted = false; }, 15000);
  }
  hide() {
    this.hidden = true;
    // A fullscreen video stays on screen; Vastra's menus can't show over it anyway.
    if (this.htmlFullscreenId) return;
    for (const p of this.panes) { try { this.win.contentView.removeChildView(this.tabs.get(p.id)); } catch {} }
    if (this.activeId && this.tabs.has(this.activeId)) {
      try { this.win.contentView.removeChildView(this.tabs.get(this.activeId)); } catch {}
      this.detachDevtools(this.activeId);
    }
  }
  show() {
    this.hidden = false;
    if (this.panes.length) {
      for (const p of this.panes) {
        const v = this.tabs.get(p.id);
        if (v && !v.__crashed) { try { this.win.contentView.addChildView(v); } catch {} }
      }
      this.applyBounds();
      return;
    }
    if (this.activeId && this.tabs.has(this.activeId) && !this.tabs.get(this.activeId).__crashed) {
      try { this.win.contentView.addChildView(this.tabs.get(this.activeId)); } catch {}
      this.attachDevtools(this.activeId);
      this.applyBounds();
    }
  }
  closeTab(id, opts = {}) {
    if (!this.tabs.has(id)) return;
    if (this.htmlFullscreenId === id) this.leaveHtmlFullscreen(id);
    const view = this.tabs.get(id);
    this.destroyDevtools(id);
    if (this.panes.some((p) => p.id === id)) {
      this.panes = this.panes.filter((p) => p.id !== id);
      try { this.win.contentView.removeChildView(view); } catch {}
    }
    if (this.side?.id === id) {
      try { this.win.contentView.removeChildView(view); } catch {}
      this.side = null;
    }
    if (this.activeId === id) {
      try { this.win.contentView.removeChildView(view); } catch {}
      this.activeId = null;
    }
    // Opera-GX-style app keep-alive: when an APP tab's view is closed, detach
    // it from the window but keep the WebContents running for `keepAliveMs` so
    // re-opening is instant (session stays signed in, music keeps playing,
    // etc.). After the grace period it's fully destroyed like any tab.
    if (opts.keepAliveMs && view.webContents && !view.webContents.isDestroyed()) {
      try {
        if (this.keepAlive.has(id)) clearTimeout(this.keepAlive.get(id));
        const timer = setTimeout(() => {
          this.keepAlive.delete(id);
          try { view.webContents.close(); } catch {}
          this.tabs.delete(id);
          emitToRenderer('tab:keepalive-expired', { id });
        }, opts.keepAliveMs);
        this.keepAlive.set(id, timer);
      } catch (e) { log('keepAlive', e); }
      return; // leave it in this.tabs (detached) until the timer fires
    }
    try { view.webContents.close(); } catch {}
    this.tabs.delete(id);
  }
  // Cancel a pending keep-alive (the app was re-opened before it expired).
  cancelKeepAlive(id) {
    if (this.keepAlive.has(id)) { clearTimeout(this.keepAlive.get(id)); this.keepAlive.delete(id); }
  }
  enterHtmlFullscreen(id) {
    const v = this.tabs.get(id);
    if (!v || this.win.isDestroyed()) return;
    // Electron may already have made the window fullscreen for the page, so
    // only F11 (tracked in window:toggleFullscreen) counts as "was fullscreen".
    if (!this.htmlFullscreenId) this.windowWasFullscreen = !!this.win.__userFullscreen;
    this.htmlFullscreenId = id;
    this.win.__htmlFullscreen = true;
    if (!this.win.isFullScreen()) this.win.setFullScreen(true);
    // On top of every other view (split panes, AI panel, DevTools).
    try { this.win.contentView.removeChildView(v); } catch {}
    try { this.win.contentView.addChildView(v); } catch {}
    // Re-adding the view drops keyboard focus; give it back so Esc reaches it.
    try { v.webContents.focus(); } catch {}
    this.emit('tab:html-fullscreen', { id, on: true });
    this.applyBounds();
  }
  leaveHtmlFullscreen(id, { fromWindow = false } = {}) {
    if (!this.htmlFullscreenId || (id && id !== this.htmlFullscreenId)) return;
    this.htmlFullscreenId = null;
    this.win.__htmlFullscreen = false;
    if (!fromWindow && !this.windowWasFullscreen && !this.win.isDestroyed() && this.win.isFullScreen()) this.win.setFullScreen(false);
    this.windowWasFullscreen = false;
    // A view that is no longer the shown tab goes back off screen.
    const v = this.tabs.get(id);
    const shown = id === this.activeId || this.panes.some((p) => p.id === id) || this.side?.id === id;
    if (v && (!shown || this.hidden)) { try { this.win.contentView.removeChildView(v); } catch {} }
    this.emit('tab:html-fullscreen', { id, on: false });
    this.applyBounds();
    if (this.side) this.applySide?.();
  }
  setBounds(b) { this.bounds = b; this.applyBounds(); }
  applyBounds() {
    const fsView = this.htmlFullscreenId && this.tabs.get(this.htmlFullscreenId);
    if (fsView && !this.win.isDestroyed()) {
      const [cw, ch] = this.win.getContentSize();
      fsView.setBounds({ x: 0, y: 0, width: cw, height: ch });
      if (typeof fsView.setBorderRadius === 'function') { try { fsView.setBorderRadius(0); } catch {} }
      return;
    }
    if (this.hidden) return;
    if (this.panes.length) {
      for (const p of this.panes) {
        const v = this.tabs.get(p.id);
        if (!v) continue;
        v.setBounds({ x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height) });
        if (typeof v.setBorderRadius === 'function') {
          try { v.setBorderRadius(Math.max(0, Math.min(24, Math.round(p.radius || 0)))); } catch {}
        }
      }
      return;
    }
    if (this.activeId && this.tabs.has(this.activeId)) {
      const v = this.tabs.get(this.activeId);
      const { x, y, width, height } = this.bounds;
      const dv = this.devtools.get(this.activeId);
      // With DevTools docked, the page keeps the left part and DevTools the
      // right, never narrower than 340px, and the page never below 320px.
      const toolsW = dv ? Math.max(0, Math.min(Math.round(width) - 320, Math.max(340, Math.round(width * this.devtoolsRatio)))) : 0;
      v.setBounds({
        x: Math.round(x), y: Math.round(y),
        width: Math.max(0, Math.round(width) - toolsW),
        height: Math.max(0, Math.round(height)),
      });
      // Side-tabs mode frames the page as a rounded card (Zen-style); the
      // renderer sends the card's corner radius with the bounds.
      if (typeof v.setBorderRadius === 'function') {
        const r = Number(this.bounds.radius);
        try { v.setBorderRadius(Number.isFinite(r) ? Math.max(0, Math.min(24, Math.round(r))) : 0); } catch {}
      }
      if (dv) {
        dv.setBounds({ x: Math.round(x + width) - toolsW, y: Math.round(y), width: toolsW, height: Math.max(0, Math.round(height)) });
      }
    }
  }
  loadUrl(id, url)   { const v = this.tabs.get(id); if (v) v.webContents.loadURL(url).catch((e) => log('loadUrl', url, e)); }
  goBack(id)         { const v = this.tabs.get(id); if (v && v.webContents.navigationHistory.canGoBack())    v.webContents.navigationHistory.goBack(); }
  goForward(id)      { const v = this.tabs.get(id); if (v && v.webContents.navigationHistory.canGoForward()) v.webContents.navigationHistory.goForward(); }
  reload(id, { force = false } = {}) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return;
    if (force && !v.__crashed) {
      try { v.webContents.forcefullyCrashRenderer(); } catch {}
    }
    v.webContents.reload();
    if (v.__crashed || force) {
      v.__crashed = null;
      v.__hangPrompted = false;
      this.emit('tab:meta', { id, patch: { crashed: null } });
      if (this.activeId === id && !this.hidden) {
        try { this.win.contentView.addChildView(v); } catch {}
        this.applyBounds();
      }
    }
  }
  setMuted(id, muted) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return false;
    v.webContents.setAudioMuted(!!muted);
    this.emit('tab:meta', { id, patch: { muted: !!muted } });
    return true;
  }
  toggleDevTools(id) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return false;
    if (this.devtools.has(id) || v.webContents.isDevToolsOpened()) {
      v.webContents.closeDevTools();
      this.destroyDevtools(id);
      this.applyBounds();
      return true;
    }
    return this.openDockedDevtools(id);
  }
  inspectAt(id, x, y) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return;
    this.openDockedDevtools(id);
    try { v.webContents.inspectElement(x, y); } catch {}
  }
  async capture(id) {
    const v = this.tabs.get(id);
    if (!v || v.webContents.isDestroyed()) return null;
    const image = await v.webContents.capturePage();
    return image.isEmpty() ? null : image.toDataURL();
  }
}

// ---------- permissions ----------------------------------------------------
// Grant mic/cam/etc. to our own UI (for in-app voice dictation) without a
// prompt; web tabs get the standard browser permission set so sites behave.
const ALLOWED_WEB_PERMS = new Set([
  'media', 'audioCapture', 'videoCapture', 'geolocation', 'notifications',
  'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock',
]);
function configurePermissions(ses) {
  ses.setPermissionRequestHandler((wc, permission, cb) => {
    if (isAppUiContents(wc)) return cb(true);
    return cb(isWebPermAllowed(permission));
  });
  ses.setPermissionCheckHandler((wc, permission) => {
    if (isAppUiContents(wc)) return true;
    return isWebPermAllowed(permission);
  });
}

// ---------- privacy / security ---------------------------------------------
// Renderer-driven privacy state, pushed over IPC from Settings → Privacy.
// `perms` mirrors the site-permission defaults (allow | ask | block).
const privacyPrefs = {
  doNotTrack: true,
  httpsOnly: true,
  blockAds: true,
  blockTrackers: true,
  perms: { camera: 'ask', mic: 'ask', location: 'ask', notifications: 'ask' },
};

let customUserAgents = {};

// Compact, curated hostname blocklists. Substring match against the request
// host — enough to genuinely block the common offenders (and tick the real
// counters) without shipping a megabyte filter list.
const TRACKER_HOSTS = [
  'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
  'connect.facebook.net', 'facebook.com/tr', 'analytics.', 'mixpanel.com',
  'segment.io', 'segment.com', 'amplitude.com', 'hotjar.com', 'fullstory.com',
  'mouseflow.com', 'clarity.ms', 'bat.bing.com', 'branch.io', 'nr-data.net',
  'newrelic.com', 'quantserve.com', 'scorecardresearch.com', 'chartbeat.com',
  'crazyegg.com', 'optimizely.com', 'heap.io', 'matomo.', 'piwik.',
  'mc.yandex.ru', 'yandex.metrika', 'snowplow', 'kissmetrics',
];
const AD_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
  'adservice.google', 'adnxs.com', 'amazon-adsystem.com', 'pubmatic.com',
  'rubiconproject.com', 'criteo.', 'taboola.com', 'outbrain.com',
  'moatads.com', 'adsafeprotected.com', '2mdn.net', 'casalemedia.com',
  'openx.net', 'smartadserver.com', 'teads.tv', 'adform.net', 'adcolony.com',
  'applovin.com', 'unityads', 'adroll.com', 'media.net', 'zedo.com',
  'bidswitch.net', 'sharethrough.com', 'spotxchange.com', 'doubleverify.com',
];
function hostMatches(host, list) {
  for (let i = 0; i < list.length; i++) if (host.indexOf(list[i]) !== -1) return true;
  return false;
}

// Real running counters, throttle-pushed to the renderer's privacy store.
const blockCounts = { trackersBlocked: 0, adsBlocked: 0, httpsUpgrades: 0 };
let countsDirty = false;
let countsTimer = null;
function bumpBlockCount(key) { blockCounts[key] = (blockCounts[key] || 0) + 1; countsDirty = true; }
function startCountersEmitter() {
  if (countsTimer) return;
  countsTimer = setInterval(() => {
    if (!countsDirty) return;
    countsDirty = false;
    emitToRenderer('privacy:counters', { ...blockCounts });
  }, 800);
}

function permDefaultFor(permission) {
  const p = privacyPrefs.perms || {};
  switch (permission) {
    case 'videoCapture': return p.camera;
    case 'audioCapture': return p.mic;
    case 'geolocation':  return p.location;
    case 'notifications':return p.notifications;
    default:             return undefined;
  }
}

// A web tab gets a permission only if it's in the common browser set AND the
// user hasn't explicitly set its default to "block". (We have no inline
// prompt UI yet, so "ask" behaves like "allow" for now.)
function isWebPermAllowed(permission) {
  if (!ALLOWED_WEB_PERMS.has(permission)) return false;
  return permDefaultFor(permission) !== 'block';
}

// Attach the DNT / GPC header rewriter once per session. The closure reads
// `privacyPrefs` live, so toggling the setting takes effect immediately.
const privacyHookedSessions = new WeakSet();
function applyPrivacyToSession(ses) {
  if (!ses || privacyHookedSessions.has(ses)) return;
  privacyHookedSessions.add(ses);

  // DNT / GPC request headers (live toggle).
  try {
    ses.webRequest.onBeforeSendHeaders((details, cb) => {
      const headers = details.requestHeaders;
      // Identity providers validate the request fingerprint; rewriting any
      // header (even adding DNT) can turn a sign-in into a 401 "malformed".
      if (isIdentityUrl(details.url)) { cb({ requestHeaders: headers }); return; }
      if (privacyPrefs.doNotTrack) { headers['DNT'] = '1'; headers['Sec-GPC'] = '1'; }
      else { delete headers['DNT']; delete headers['Sec-GPC']; }
      try {
        const u = new URL(details.url);
        const host = u.hostname.toLowerCase();
        const uaMatch = Object.keys(customUserAgents).find(key => host === key || host.endsWith('.' + key));
        if (uaMatch && customUserAgents[uaMatch]) {
          headers['User-Agent'] = customUserAgents[uaMatch];
        }
      } catch {}
      cb({ requestHeaders: headers });
    });
  } catch (e) { log('privacy headers', e); }

  // HTTPS-only upgrade + ad/tracker blocking. Bulletproof: any error falls
  // through to allowing the request.
  try {
    ses.webRequest.onBeforeRequest((details, cb) => {
      try {
        const url = details.url || '';
        if (privacyPrefs.httpsOnly && /^http:\/\//i.test(url)) {
          const u = new URL(url);
          const localish = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?)/i.test(u.hostname) || /\.local$/i.test(u.hostname);
          if (!localish && (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame')) {
            bumpBlockCount('httpsUpgrades');
            return cb({ redirectURL: url.replace(/^http:/i, 'https:') });
          }
        }
        let host = '';
        try { host = new URL(url).hostname.toLowerCase(); } catch {}
        // Never filter anything an account sign-in page loads: a blocked
        // request there can silently stall sign-in or 2-Step Verification.
        let fromIdentity = isIdentityUrl(url) || isIdentityUrl(details.referrer || '');
        if (!fromIdentity) { try { fromIdentity = isIdentityUrl(details.webContents?.getURL?.() || ''); } catch {} }
        if (host && !fromIdentity) {
          if (privacyPrefs.blockTrackers && hostMatches(host, TRACKER_HOSTS)) { bumpBlockCount('trackersBlocked'); return cb({ cancel: true }); }
          if (privacyPrefs.blockAds && hostMatches(host, AD_HOSTS)) { bumpBlockCount('adsBlocked'); return cb({ cancel: true }); }
        }
      } catch { /* allow on any error */ }
      cb({});
    });
  } catch (e) { log('privacy blocker', e); }
}

// ---------- download manager ----------------------------------------------
// We attach a `will-download` listener to every session a tab can use (the
// default session AND the incognito partition). Every DownloadItem is
// captured, given a real save path (no per-file prompt), throttle-updated,
// and exposed to the renderer over IPC for real progress + pause/resume/
// cancel/open. This is what makes downloads actually hit the disk like Chrome
// instead of dead-ending on a page.
const activeDownloads = new Map(); // id -> DownloadItem

// Renderer-driven download preferences (folder + auto-open). Pushed over IPC
// from the Settings → Downloads pane on boot and whenever it changes.
const downloadPrefs = { downloadPath: null, askBeforeSave: false, autoOpen: { pdf: false, image: false, archive: false } };

function fmtBytes(n) { return Number(n) || 0; }

// File extensions that should be treated as a download when a link/popup
// points straight at them (used by the window-open handler).
const DOWNLOAD_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|exe|msi|msix|appx|dmg|pkg|deb|rpm|appimage|apk|jar|iso|img|bin|cab|crx|xpi|mp3|wav|flac|aac|ogg|m4a|mp4|mkv|mov|avi|webm|wmv|flv|csv|xls|xlsx|ppt|pptx|doc|docx|odt|ods|odp|epub|mobi|psd|ai|sketch|fig|woff2?|ttf|otf|torrent)(\?|#|$)/i;

function looksLikeDownload(url) {
  if (!url || typeof url !== 'string') return false;
  if (/^(blob:|data:)/i.test(url)) return false;       // handled inline by Chromium
  try {
    const u = new URL(url);
    if (!/^https?:$/i.test(u.protocol)) return false;
    return DOWNLOAD_EXT.test(u.pathname) || /[?&](download|dl|attachment)=/i.test(u.search);
  } catch { return DOWNLOAD_EXT.test(url); }
}

// Avoid silently overwriting an existing file — append " (1)", " (2)", …,
// exactly like Chrome.
function uniquePath(p) {
  try {
    if (!fs.existsSync(p)) return p;
    const dir  = path.dirname(p);
    const ext  = path.extname(p);
    const base = path.basename(p, ext);
    for (let i = 1; i < 1000; i++) {
      const cand = path.join(dir, `${base} (${i})${ext}`);
      if (!fs.existsSync(cand)) return cand;
    }
  } catch { /* fall through */ }
  return p;
}

function resolveDownloadDir() {
  const custom = downloadPrefs.downloadPath;
  if (custom) {
    try { fs.mkdirSync(custom, { recursive: true }); return custom; } catch (e) { log('download dir mkdir failed', e); }
  }
  return app.getPath('downloads');
}

function maybeAutoOpen(item, finalPath) {
  try {
    const ext  = path.extname(finalPath).toLowerCase();
    const mime = (item.getMimeType() || '').toLowerCase();
    const ao   = downloadPrefs.autoOpen || {};
    const isPdf     = ext === '.pdf' || mime === 'application/pdf';
    const isImage   = /^image\//.test(mime) || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(ext);
    const isArchive = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i.test(ext);
    if ((isPdf && ao.pdf) || (isImage && ao.image) || (isArchive && ao.archive)) {
      shell.openPath(finalPath).catch(() => {});
    }
  } catch (e) { log('maybeAutoOpen', e); }
}

// Track which sessions already have the listener so re-tuning is a no-op.
const downloadHookedSessions = new WeakSet();

function attachDownloadManager(ses = session.defaultSession) {
  if (!ses || downloadHookedSessions.has(ses)) return;
  downloadHookedSessions.add(ses);
  ses.on('will-download', (event, item) => {
    let targetPath = path.join(resolveDownloadDir(), item.getFilename());

    if (downloadPrefs.askBeforeSave && mainWindow && !mainWindow.isDestroyed()) {
      // Honor "Ask where to save each file" — native Save dialog (it handles
      // overwrite confirmation itself, so no auto-numbering here).
      const chosen = dialog.showSaveDialogSync(mainWindow, { title: 'Save file', defaultPath: targetPath });
      if (!chosen) { try { item.cancel(); } catch {} return; }   // cancelled → no download
      targetPath = chosen;
    } else {
      targetPath = uniquePath(targetPath);
    }

    const id = require('node:crypto').randomUUID();
    activeDownloads.set(id, item);
    // Force the save location so the user isn't prompted again by Chromium.
    try { item.setSavePath(targetPath); } catch (e) { log('setSavePath failed', e); }

    const meta = {
      id,
      name: item.getFilename(),
      url: item.getURL(),
      mime: item.getMimeType() || '',
      savePath: targetPath,
      totalBytes: fmtBytes(item.getTotalBytes()),
      receivedBytes: 0,
      bytesPerSec: 0,
      startTs: Date.now(),
      state: 'progressing',
    };
    log('download started', meta.url, '→', meta.savePath);
    emitToRenderer('downloads:added', meta);

    let lastReceived = 0;
    let lastTs = Date.now();
    let lastEmit = 0;

    item.on('updated', (_e, state) => {
      const now = Date.now();
      // Throttle to ~5fps so we don't flood IPC during fast downloads.
      if (state === 'progressing' && now - lastEmit < 200) return;
      lastEmit = now;
      const received = fmtBytes(item.getReceivedBytes());
      const elapsed  = Math.max(1, now - lastTs);
      const delta    = Math.max(0, received - lastReceived);
      const bps      = (delta / elapsed) * 1000;
      lastReceived = received;
      lastTs       = now;
      emitToRenderer('downloads:updated', {
        id,
        state: item.isPaused() ? 'paused' : state,
        receivedBytes: received,
        totalBytes: fmtBytes(item.getTotalBytes()) || meta.totalBytes,
        bytesPerSec: bps,
        paused: item.isPaused(),
      });
    });

    item.once('done', (_e, state) => {
      const finalPath = item.getSavePath();
      log('download done', id, state, finalPath);
      emitToRenderer('downloads:done', {
        id,
        state,                                 // 'completed' | 'cancelled' | 'interrupted'
        finalPath,
        receivedBytes: fmtBytes(item.getReceivedBytes()),
      });
      if (state === 'completed') maybeAutoOpen(item, finalPath);
      activeDownloads.delete(id);
    });
  });
  log('download manager attached to a session');
}

// Per-session tuning: clean UA + faster fetches + download capture. Safe to
// call repeatedly; each piece guards against re-applying.
const tunedSessions = new WeakSet();
function tuneSession(ses) {
  if (!ses) return;
  // Set the UA *with* a matching Accept-Language. A Chrome UA that sends no
  // Accept-Language header is a classic bot tell that gets challenged more
  // often — real browsers always send one. Mirror the OS locale.
  try {
    const langs = (app.getPreferredSystemLanguages && app.getPreferredSystemLanguages()[0]) || 'en-US';
    const acceptLang = `${langs},en;q=0.9`;
    ses.setUserAgent(VASTRA_UA, acceptLang);
  } catch (e) {
    try { ses.setUserAgent(VASTRA_UA, 'en-US,en;q=0.9'); } catch (e2) { log('setUserAgent', e2); }
  }
  attachDownloadManager(ses);
  applyPrivacyToSession(ses);
  tunedSessions.add(ses);
}

// Broadcast to every open Vastra window. For 1 window this is identical to the
// old single-window behavior; extra windows simply ignore events for tabs they
// don't own (renderers key everything by tab id).
function emitToRenderer(channel, payload) {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(channel, payload);
    }
  } catch (e) { log('emitToRenderer', channel, e); }
}

// ---- updates ----------------------------------------------------------------
// electron-updater only works from an installed build; in dev the updater
// reports `unsupported` and the UI explains why.
function loadAutoUpdater() {
  if (!app.isPackaged) return null;
  try { return require('electron-updater').autoUpdater; }
  catch (e) { log('[Updater] electron-updater unavailable', e); return null; }
}
const updater = createUpdater({
  app,
  autoUpdater: loadAutoUpdater(),
  fetchJson: async (url) => {
    const res = await net.fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  emit: emitToRenderer,
  log,
});

// ---- multi-window helpers -------------------------------------------------
// Every window stores its TabManager on `win.__tabManager`. These resolve the
// right manager for an IPC call, always falling back to the primary so the
// single-window path behaves exactly as before.
function allManagers() {
  return BrowserWindow.getAllWindows().map((w) => w.__tabManager).filter(Boolean);
}
// The incognito partition's session, if it exists yet (used so VPN/proxy
// settings apply to private tabs too). Never throws.
function safeIncognitoSession() {
  try { return session.fromPartition('vastra-incognito'); } catch { return null; }
}
// The PERSISTENT partition all normal web tabs use. This is where logins live,
// so config (UA, downloads, privacy, proxy) must target THIS, not just the
// default session. Never throws.
function persistSession() {
  try { return session.fromPartition(NORMAL_PARTITION); } catch { return null; }
}

// Google website sign-in remains Google's own web flow. This check only
// answers whether Chromium's
// shared persistent profile currently contains a well-known Google auth
// marker. The renderer receives a boolean and timestamp—nothing identifying.
const GOOGLE_AUTH_COOKIE = /^(?:SID|LSID|HSID|SSID|APISID|SAPISID)$|^__Secure-(?:1P|3P)?(?:SID|APISID)/;
async function googleSessionStatus() {
  const ses = persistSession();
  const checkedAt = Date.now();
  if (!ses?.cookies) return { available: false, connected: false, checkedAt };
  try {
    const cookieSets = await Promise.all([
      ses.cookies.get({ url: 'https://accounts.google.com/' }),
      ses.cookies.get({ url: 'https://www.google.com/' }),
    ]);
    const connected = cookieSets.some((cookies) => cookies.some((cookie) => GOOGLE_AUTH_COOKIE.test(cookie.name || '')));
    return { available: true, connected, checkedAt };
  } catch (error) {
    log('google session status failed', error);
    return { available: false, connected: false, checkedAt };
  }
}

// The Google account the browser is signed in to (shared by every tab).
const googleWeb = createGoogleWebAccount({
  getSession: () => persistSession(),
  BrowserWindow,
  WebContentsView,
  nativeTheme,
  log,
  iconPath: resolveIcon(),
  // A small copy of the app icon for the sign-in window's header.
  brandIcon: () => {
    try {
      const img = nativeImage.createFromPath(path.join(__dirname, '..', 'icon.png'));
      return img.isEmpty() ? '' : img.resize({ width: 72, height: 72, quality: 'best' }).toDataURL();
    } catch { return ''; }
  },
  preloadPath: resolveTabPreload(),
  isRejectedUrl: isGoogleAuthRejectedUrl,
});

function webContentsOSPid(webContents) {
  try {
    if (typeof webContents?.getOSProcessId === 'function') return webContents.getOSProcessId();
    if (typeof webContents?.getProcessId === 'function') return webContents.getProcessId();
  } catch { /* renderer may be exiting */ }
  return 0;
}

function taskManagerSnapshot(event) {
  const owner = winFromEvent(event);
  const manager = owner?.__tabManager;
  const tabsByPid = new Map();
  if (manager) {
    for (const [tabId, view] of manager.tabs.entries()) {
      const wc = view?.webContents;
      if (!wc || wc.isDestroyed()) continue;
      const pid = webContentsOSPid(wc);
      if (pid > 0 && !tabsByPid.has(pid)) {
        tabsByPid.set(pid, {
          tabId,
          title: safeWindowTitle(wc.getTitle?.(), 'Web tab'),
          url: safeDetachedUrl(wc.getURL?.()),
        });
      }
    }
  }

  const metrics = app.getAppMetrics?.() || [];
  const seen = new Set();
  const processes = metrics.map((metric) => {
    const pid = Number(metric?.pid) || 0;
    const tab = tabsByPid.get(pid) || null;
    seen.add(pid);
    return {
      pid,
      type: tab ? 'Tab' : safeWindowTitle(metric?.type, 'Browser'),
      name: safeWindowTitle(metric?.name || metric?.serviceName, tab ? 'Web tab' : 'Vastra'),
      title: tab?.title || safeWindowTitle(metric?.name || metric?.serviceName || metric?.type, 'Vastra process'),
      url: tab?.url || '',
      tabId: tab?.tabId || null,
      cpu: Number(metric?.cpu?.percentCPUUsage) || 0,
      // Electron reports workingSetSize in KiB; the renderer labels it as such.
      memory: Number(metric?.memory?.workingSetSize) || 0,
      network: null,
    };
  });

  // A newly-created renderer can briefly precede its app metric. Keep it in
  // the task list with zeroed counters until the next two-second sample.
  for (const [pid, tab] of tabsByPid.entries()) {
    if (seen.has(pid)) continue;
    processes.push({
      pid, type: 'Tab', name: 'Web tab', title: tab.title, url: tab.url,
      tabId: tab.tabId, cpu: 0, memory: 0, network: null,
    });
  }

  return { processes, gpu: app.getGPUFeatureStatus?.() || {}, sampledAt: Date.now() };
}

const extensionManager = createExtensionsManager({
  app, dialog, extractZip, fs, log, net, path,
  getSession: persistSession,
  emit: emitToRenderer,
});
const credentialVault = createCredentialVault({ app, safeStorage, dialog, log });
async function openTrustedAuthBrowser(url) {
  if (process.platform === 'win32') await refreshUserChoice();
  const vastraIsDefault = process.platform === 'win32'
    ? (isVastraProgId(userChoiceCache.https) || isVastraProgId(userChoiceCache.http))
    : (app.isDefaultProtocolClient('https') || app.isDefaultProtocolClient('http'));
  if (!vastraIsDefault) {
    return shell.openExternal(url, { activate: true });
  }
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const relativeCandidates = [
    ['Google', 'Chrome', 'Application', 'chrome.exe'],
    ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
    ['Mozilla Firefox', 'firefox.exe'],
    ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'],
  ];
  for (const root of roots) {
    for (const parts of relativeCandidates) {
      const executable = path.join(root, ...parts);
      if (!fs.existsSync(executable)) continue;
      await new Promise((resolve, reject) => {
        const child = spawn(executable, [url], { detached: true, stdio: 'ignore', windowsHide: false });
        child.once('spawn', () => { child.unref(); resolve(); });
        child.once('error', reject);
      });
      return;
    }
  }
  throw new Error('Install Chrome, Edge, Firefox, or Brave to complete Google authentication outside Vastra.');
}
const googleOAuth = createGoogleOAuth({ app, safeStorage, dialog, shell, openTrustedExternal: openTrustedAuthBrowser, fetchImpl: (...args) => net.fetch(...args), log });
const agentControls = createAgentControls({ app, log });
const pendingCredentialSaves = new Map();
const recentCredentialCandidates = new Map();
const agentAi = createAgentAi({ app, safeStorage, net, log });
const geminiLive = createGeminiLive({ getCredentials: () => agentAi.getLiveCredentials(), log });
const agentServer = createAgentServer({
  log,
  allManagers,
  viewForId,
  BrowserWindow,
  app,
  createWindow,
  emit: emitToRenderer,
  shell,
  dialog,
  session,
  activeDownloads,
  credentialVault,
  agentControls,
  getPairingInfo: () => helixPairing?.publicState?.() || null,
  onPairingDisconnect: () => helixPairing?.disconnect?.('helix'),
  onPageActivity: (activity) => { showAgentActivityOnPage(activity); },
});
helixPairing = createHelixPairing({
  app, safeStorage, log, emit: emitToRenderer,
  allowedRequestRoot: path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Helix'),
  configureAgent: (cfg) => {
    agentApiEnabled = !!cfg.enabled;
    agentServer.configure(cfg);
  },
});
function tmFromEvent(e) {
  const w = e?.sender ? BrowserWindow.fromWebContents(e.sender) : null;
  return (w && w.__tabManager) || tabManager;
}
function winFromEvent(e) {
  const w = e?.sender ? BrowserWindow.fromWebContents(e.sender) : null;
  return w || mainWindow;
}
// Find a tab view by id across ALL windows (zoom/find operate by id).
// ---- Helix on the page --------------------------------------------------------
// Page-facing Helix features the user can switch off in Settings → Helix & AI.
// Tab preloads read `selectionToolbar` synchronously; overlays check `liveOverlay`.
const helixPagePrefs = { selectionToolbar: true, liveOverlay: true };
const HELIX_SELECTION_ACTIONS = new Set(['explain', 'summarize', 'reply', 'translate', 'ask', 'compare', 'note']);

function describeAgentCommand(command) {
  if (/^(?:element\.click|interaction\.click|mouse\.click|task\.find_and_click|locator\.click)/.test(command)) return 'Clicking';
  if (/^(?:element\.type|interaction\.type|keyboard\.|forms\.fill|forms\.)/.test(command)) return 'Typing';
  if (/^(?:scroll\.|element\.scroll)/.test(command)) return 'Scrolling';
  if (/^(?:navigation\.|tab\.create|task\.open)/.test(command)) return 'Opening a page';
  if (/^(?:screenshot\.|vision\.)/.test(command)) return 'Looking at the page';
  if (/^(?:page\.|extract\.|content\.|element\.get|accessibility\.|semantic\.|locator\.|search\.)/.test(command)) return 'Reading the page';
  if (/^media\./.test(command)) return 'Controlling media';
  return 'Working';
}

const overlayHideTimers = new Map();
async function showAgentActivityOnPage({ tabId, command, args, source }) {
  if (!helixPagePrefs.liveOverlay) return;
  if (/^(?:agent|control|approval|parallel|batch|monitor|element\.highlight)/.test(command)) return;
  const view = viewForId(tabId);
  const wc = view?.webContents;
  if (!wc || wc.isDestroyed()) return;
  let rect = null;
  if (args?.elementId && /^(?:element|interaction|forms|locator)\./.test(command)) {
    try {
      // Element ids live in the page's main world, where observe registered them.
      rect = await wc.executeJavaScript(`(() => { const el = window.__vastraElements?.get(${JSON.stringify(String(args.elementId))}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`, true);
    } catch { rect = null; }
  }
  const actor = source === 'renderer' ? 'Helix' : 'AI agent';
  try { wc.send('helix:overlay', { state: 'active', actor, label: describeAgentCommand(command), rect }); } catch {}
  clearTimeout(overlayHideTimers.get(tabId));
  overlayHideTimers.set(tabId, setTimeout(() => {
    overlayHideTimers.delete(tabId);
    try { if (!wc.isDestroyed()) wc.send('helix:overlay', { state: 'idle' }); } catch {}
  }, 3500));
}

// The MCP bridge ships inside app.asar, which outside tools cannot execute.
// Copy it to userData so Claude, Cursor or any MCP client can run it with Node.
function installMcpBridge() {
  const source = path.join(app.getAppPath(), 'mcp-server.cjs');
  const targetDir = path.join(app.getPath('userData'), 'mcp');
  const target = path.join(targetDir, 'vastra-mcp.cjs');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(target, fs.readFileSync(source));
  return target;
}

function viewForId(id) {
  for (const m of allManagers()) { const v = m.tabs.get(id); if (v) return v; }
  return null;
}
// Resolve a tab from a WebContentsView's webContents (used by wheel-zoom).
function tabRefForWebContents(wc) {
  for (const m of allManagers()) {
    for (const [id, v] of m.tabs.entries()) if (v.webContents === wc) return { id, view: v, manager: m };
  }
  return null;
}
// The window that hosts a given tab's webContents (for targeted events).
function windowForWebContents(wc) {
  for (const w of BrowserWindow.getAllWindows()) {
    const m = w.__tabManager;
    if (m) for (const v of m.tabs.values()) if (v.webContents === wc) return w;
  }
  return null;
}
// Is this webContents one of our app-shell renderers (not a web tab)? Used to
// grant the in-app UI full permissions in every window, primary or detached.
function isAppUiContents(wc) {
  if (!wc || wc.isDestroyed?.()) return false;
  const w = BrowserWindow.fromWebContents(wc);
  return !!w && w.webContents === wc;
}

function assertAppUiSender(event) {
  if (!isAppUiContents(event?.sender)) throw new Error('Untrusted IPC sender');
}

// ---- web-content dark / light theming -------------------------------------
// Vastra's dark mode should darken the *web pages* too — instantly. Two
// layers, both driven by `nativeTheme.shouldUseDarkColors`:
//   1. nativeTheme.themeSource → `prefers-color-scheme` (sites with a dark
//      theme, like Google/YouTube, follow it).
//   2. Chromium auto-dark (CDP `Emulation.setAutoDarkModeOverride`) → forces a
//      dark rendering even on sites that don't ship a dark theme.
// We also paint the view background so there's no white flash on load.
function applyAutoDark(wc, dark) {
  if (!wc || wc.isDestroyed()) return;
  // If DevTools is open it owns the debugger — don't fight it.
  try { if (wc.isDevToolsOpened && wc.isDevToolsOpened()) return; } catch {}
  // Never hold a DevTools-protocol session on an identity provider's page:
  // providers treat an attached debugger as automation and refuse sign-in.
  let onIdentityPage = false;
  try { onIdentityPage = isIdentityUrl(wc.getURL()); } catch {}
  if (dark && !onIdentityPage) {
    // Hold the debugger only while dark, and force Chromium auto-dark on.
    try { if (!wc.debugger.isAttached()) wc.debugger.attach('1.3'); }
    catch { return; }   // another client attached — leave it alone
    try { wc.debugger.sendCommand('Emulation.setAutoDarkModeOverride', { enabled: true }).catch(() => {}); }
    catch { /* ignore */ }
  } else {
    // Light mode: clear the override and release the debugger so the common
    // (default) case never conflicts with DevTools.
    try {
      if (wc.debugger.isAttached()) {
        wc.debugger.sendCommand('Emulation.setAutoDarkModeOverride', { enabled: false }).catch(() => {});
        wc.debugger.detach();
      }
    } catch { /* ignore */ }
  }
}
function applyWebThemeToTab(view) {
  if (!view) return;
  const dark = nativeTheme.shouldUseDarkColors;
  try { view.setBackgroundColor(dark ? '#0B1020' : '#FFFFFF'); } catch {}
  applyAutoDark(view.webContents, dark);
}
function applyWebThemeAll() {
  for (const m of allManagers()) for (const v of m.tabs.values()) applyWebThemeToTab(v);
}

// ---------- window ---------------------------------------------------------
let mainWindow = null;
let tabManager = null;
let forceShowTimer = null;
let helixBridge = null;

function createWindow() {
  const iconPath    = resolveIcon();
  const preloadPath = resolvePreload();
  const indexHtml   = resolveIndexHtml();
  log('createWindow paths:', { iconPath, preloadPath, indexHtml });

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#F8F4EF',
    icon: iconPath,
    title: 'Vastra',
    // Windows: fully frameless, no titleBarOverlay. We draw our own
    // themed min/max/close in <WindowControls/> — having titleBarOverlay
    // AND the React controls means the user sees two sets of buttons.
    // macOS: hiddenInset shows the inset traffic lights drawn by the OS;
    // <WindowControls/> renders an empty spacer in that case.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    frame: process.platform !== 'win32',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath || undefined,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      // Pin the UI chrome to 1.0 zoom and forbid implicit pinch zoom so the
      // interface always renders crisp (no blurry upscaling) regardless of the
      // display's scale factor.
      zoomFactor: 1.0,
    },
  });
  mainWindow.webContents.on('page-title-updated', (event) => {
    if (!mainWindow?.__customTitle) return;
    event.preventDefault();
    mainWindow.setTitle(`${mainWindow.__customTitle} — Vastra`);
  });

  if (process.platform !== 'darwin') {
    try { mainWindow.setMenuBarVisibility(false); } catch {}
  }
  // Lock the app-shell zoom so the chrome never renders fractionally scaled
  // (a common cause of "everything looks slightly pixelated").
  try {
    mainWindow.webContents.setVisualZoomLevelLimits(1, 1);
    mainWindow.webContents.on('did-finish-load', () => {
      try { mainWindow.webContents.setZoomFactor(1.0); } catch {}
    });
  } catch (e) { log('lock UI zoom', e); }

  tabManager = new TabManager(mainWindow);
  mainWindow.__tabManager = tabManager;   // each window owns its tab manager

  // -------- show / failure handlers --------
  // Show the window as soon as the DOM is ready — don't wait for every
  // image/font to load (which is what `ready-to-show` actually waits for).
  // Belt-and-braces: also listen for `ready-to-show` and use a 1.2s
  // timer so even if something stalls the renderer the window appears
  // (the user sees the cream background; React then mounts on top).
  let shown = false;
  const showNow = (why) => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    clearTimeout(forceShowTimer);
    log('show window:', why);
    try { mainWindow.show(); } catch (e) { log(e); }
  };
  mainWindow.webContents.on('dom-ready',          () => showNow('dom-ready'));
  mainWindow.once('ready-to-show',                 () => showNow('ready-to-show'));
  mainWindow.webContents.on('did-finish-load',    () => log('did-finish-load'));
  mainWindow.webContents.on('did-frame-finish-load', () => log('did-frame-finish-load'));
  forceShowTimer = setTimeout(() => showNow('force-timer'), 1200);

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    log('!! did-fail-load', { code, desc, url, isMainFrame });
    // -3 is "ERR_ABORTED" which Chromium fires on any in-flight nav cancel —
    // harmless. Only treat real failures as fatal.
    if (code === -3) return;
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.webContents.openDevTools({ mode: 'detach' });
        dialog.showErrorBox('Vastra failed to load', `${desc} (${code})\nURL: ${url}\n\nLog: ${getLogFile()}`);
      }
    } catch (e) { log(e); }
  });

  let lastUiCrash = 0;
  mainWindow.webContents.on('render-process-gone', async (_e, details) => {
    log('!! render-process-gone', details);
    if (details?.reason === 'clean-exit' || !mainWindow || mainWindow.isDestroyed()) return;
    // Tabs live in their own processes and the tab list is persisted, so a
    // reload brings the UI back exactly where it was. Only a second crash in
    // quick succession is worth interrupting the user for.
    const repeated = Date.now() - lastUiCrash < 30000;
    lastUiCrash = Date.now();
    if (!repeated) { try { mainWindow.webContents.reload(); } catch (e) { log(e); } return; }
    try {
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'error',
        title: 'Vastra',
        message: 'Vastra’s window stopped working',
        detail: `Reason: ${details.reason}. Your tabs are saved.\n\nLog: ${getLogFile()}`,
        buttons: ['Reload', 'Restart in safe mode', 'Quit'],
        defaultId: 0, cancelId: 2, noLink: true,
      });
      if (response === 0) mainWindow.webContents.reload();
      else if (response === 1) { app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== '--safe-mode'), '--safe-mode'] }); app.quit(); }
      else app.quit();
    } catch (e) { log(e); }
  });

  mainWindow.webContents.on('preload-error', (_e, p, err) => log('!! preload-error', p, err));

  // Capture renderer console errors so we can see them in the log file too.
  mainWindow.webContents.on('console-message', (_e, level, msg, line, sourceId) => {
    if (level >= 2) log(`[renderer ${level === 2 ? 'WARN' : 'ERR'}]`, msg, '@', sourceId + ':' + line);
  });

  mainWindow.on('unresponsive', () => log('!! window unresponsive'));
  mainWindow.on('closed', () => { mainWindow = null; tabManager = null; });

  // -------- load renderer --------
  if (IS_DEV) {
    log('loading DEV url', DEV_URL);
    mainWindow.loadURL(DEV_URL).catch((e) => log('loadURL failed', e));
  } else if (indexHtml) {
    // Use the app:// protocol we registered in whenReady so the production
    // bundle's ES modules and `crossorigin` script attribute work.
    const url = 'app://./index.html';
    log('loading', url, '(disk-backed:', indexHtml, ')');
    mainWindow.loadURL(url).catch((e) => log('loadURL app:// failed', e));
  } else {
    log('!! no indexHtml resolved — showing fatal dialog');
    try {
      dialog.showErrorBox('Vastra setup error', `Could not find dist/index.html.\n\nLog: ${getLogFile()}`);
    } catch {}
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
}

const DETACHABLE_PAGES = new Set([
  'newtab', 'home', 'bookmarks', 'downloads', 'history', 'extensions',
  'settings', 'workspaces', 'tabs', 'notes', 'incognito', 'passwords',
  'task-manager', 'help',
]);

function safeDetachedUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch { return ''; }
}

function safeWindowTitle(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || fallback;
}

function safeHtmlFileName(value) {
  let base = safeWindowTitle(value, 'Saved page')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/[. ]+$/g, '')
    .slice(0, 120) || 'Saved page';
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = `_${base}`;
  return `${base}.html`;
}

const READER_CSS = `
  html { color-scheme: light dark !important; background: #f5f2ec !important; }
  body { margin: 0 !important; background: #f5f2ec !important; color: #1f252d !important; font-family: Georgia, 'Times New Roman', serif !important; }
  #vastra-reader-shell { box-sizing: border-box !important; width: min(100% - 40px, 820px) !important; margin: 0 auto !important; padding: 56px 0 96px !important; }
  #vastra-reader-shell * { box-sizing: border-box !important; max-width: 100% !important; }
  #vastra-reader-shell header { margin-bottom: 32px !important; padding-bottom: 22px !important; border-bottom: 1px solid rgba(70,62,52,.18) !important; }
  #vastra-reader-shell .vastra-reader-site { margin-bottom: 12px !important; color: #a14f14 !important; font: 600 12px/1.4 system-ui, sans-serif !important; letter-spacing: .1em !important; text-transform: uppercase !important; }
  #vastra-reader-shell h1 { margin: 0 !important; color: inherit !important; font: 700 clamp(32px, 5vw, 50px)/1.08 Georgia, serif !important; letter-spacing: -.025em !important; }
  #vastra-reader-content { color: inherit !important; font-size: 19px !important; line-height: 1.78 !important; }
  #vastra-reader-content p, #vastra-reader-content li { color: inherit !important; font: inherit !important; }
  #vastra-reader-content h2, #vastra-reader-content h3, #vastra-reader-content h4 { margin: 1.7em 0 .55em !important; color: inherit !important; font-family: system-ui, sans-serif !important; line-height: 1.2 !important; }
  #vastra-reader-content img, #vastra-reader-content picture { height: auto !important; margin: 24px auto !important; border-radius: 14px !important; }
  #vastra-reader-content a { color: #a14f14 !important; text-decoration-thickness: .08em !important; text-underline-offset: .15em !important; }
  #vastra-reader-content pre { overflow: auto !important; padding: 16px !important; border-radius: 12px !important; background: rgba(30,35,42,.08) !important; font: 14px/1.55 ui-monospace, monospace !important; }
  @media (prefers-color-scheme: dark) {
    html, body { background: #11151c !important; color: #e4e9f1 !important; }
    #vastra-reader-shell header { border-bottom-color: rgba(255,255,255,.12) !important; }
    #vastra-reader-shell .vastra-reader-site, #vastra-reader-content a { color: #f59e0b !important; }
    #vastra-reader-content pre { background: rgba(255,255,255,.07) !important; }
  }
`;

function resetReaderMode(view) {
  if (!view?.__readerMode) return;
  const key = view.__readerCssKey;
  view.__readerMode = false;
  view.__readerCssKey = null;
  if (key) view.webContents?.removeInsertedCSS?.(key).catch?.(() => {});
}

async function toggleReaderMode(view) {
  const wc = view?.webContents;
  if (!wc || wc.isDestroyed()) return { ok: false, error: 'No web page is selected.' };
  if (view.__readerMode) {
    resetReaderMode(view);
    wc.reload();
    return { ok: true, active: false };
  }
  let protocolName = '';
  try { protocolName = new URL(wc.getURL()).protocol; } catch {}
  if (!['http:', 'https:'].includes(protocolName)) return { ok: false, error: 'Reader mode works on web articles.' };
  const extracted = await wc.executeJavaScript(`(() => {
    const score = (node) => {
      if (!node) return 0;
      const text = (node.innerText || '').trim();
      const paragraphs = node.querySelectorAll?.('p')?.length || 0;
      return text.length + paragraphs * 180;
    };
    const candidates = [...document.querySelectorAll('article, main, [role="main"], .article, .post, .entry-content')];
    let source = candidates.sort((a, b) => score(b) - score(a))[0];
    if (!source || score(source) < 900) source = document.body;
    if (!source || score(source) < 700) return { ok: false, error: 'No readable article was found on this page.' };
    const clone = source.cloneNode(true);
    clone.querySelectorAll('script, style, noscript, iframe, canvas, form, button, input, select, textarea, nav, aside, footer, [aria-hidden="true"], .advertisement, .ads, .social-share').forEach((node) => node.remove());
    clone.querySelectorAll('*').forEach((node) => {
      [...node.attributes].forEach((attribute) => {
        if (/^on/i.test(attribute.name) || ['style', 'id', 'class', 'srcset'].includes(attribute.name)) node.removeAttribute(attribute.name);
      });
      if (node.tagName === 'A') {
        node.setAttribute('target', '_self');
        node.setAttribute('rel', 'noreferrer');
      }
    });
    const shell = document.createElement('main');
    shell.id = 'vastra-reader-shell';
    const header = document.createElement('header');
    const site = document.createElement('div');
    site.className = 'vastra-reader-site';
    site.textContent = location.hostname.replace(/^www\\./, '');
    const title = document.createElement('h1');
    title.textContent = document.querySelector('h1')?.innerText?.trim() || document.title || 'Reader view';
    const content = document.createElement('article');
    content.id = 'vastra-reader-content';
    while (clone.firstChild) content.appendChild(clone.firstChild);
    header.append(site, title);
    shell.append(header, content);
    document.body.replaceChildren(shell);
    document.documentElement.dataset.vastraReader = '1';
    document.title = title.textContent + ' — Reader mode';
    scrollTo(0, 0);
    return { ok: true };
  })()`, true);
  if (!extracted?.ok) return extracted || { ok: false, error: 'Reader mode could not open this page.' };
  try { view.__readerCssKey = await wc.insertCSS(READER_CSS, { cssOrigin: 'user' }); } catch {}
  view.__readerMode = true;
  return { ok: true, active: true };
}

const VAULT_TYPES = new Set(['passwords', 'payments', 'addresses']);
function checkedVaultType(value) {
  if (typeof value !== 'string' || !VAULT_TYPES.has(value)) throw new Error('Unsupported credential type.');
  return value;
}
function checkedOpaqueId(value, label = 'identifier') {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) throw new Error(`Invalid ${label}.`);
  return value;
}
function checkedVaultInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid credential data.');
  let serialized = '';
  try { serialized = JSON.stringify(value); } catch { throw new Error('Invalid credential data.'); }
  if (serialized.length > 32768) throw new Error('Credential data is too large.');
  return value;
}

function normalizeWindowSeed(payload = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const requestedPage = typeof source.page === 'string' ? source.page.toLowerCase() : '';
  const page = source.kind === 'page' && DETACHABLE_PAGES.has(requestedPage) ? requestedPage : null;
  const url = page ? '' : safeDetachedUrl(source.url);
  const workspaceId = typeof source.workspaceId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(source.workspaceId)
    ? source.workspaceId
    : 'personal';
  return {
    kind: page ? 'page' : (url ? 'web' : 'page'),
    page: page || (!url ? 'newtab' : null),
    url,
    title: safeWindowTitle(source.title),
    workspaceId,
    incognitoOnly: source.incognitoOnly === true || source.incognito === true,
  };
}

// Build the renderer URL for a detached window. The renderer reads these query
// params (see tabStore.readDetachParams) to open exactly the dragged-out tab
// and to skip restoring/persisting the shared tab list.
function buildDetachURL(payload = {}) {
  const seed = normalizeWindowSeed(payload);
  const base = IS_DEV ? `${DEV_URL}/` : 'app://./index.html';
  const q = new URLSearchParams();
  q.set('detached', '1');
  if (seed.kind === 'page' && seed.page && seed.page !== 'newtab') q.set('page', seed.page);
  else q.set('u', seed.url || '');
  if (seed.title) q.set('t', seed.title);
  q.set('ws', seed.workspaceId);
  if (seed.incognitoOnly) q.set('incognito', '1');
  return `${base}?${q.toString()}`;
}

// Create an additional Vastra window seeded with one dragged-out tab. This is
// fully additive — the primary window/boot path is untouched.
function createDetachedWindow(payload = {}) {
  const seed = normalizeWindowSeed(payload);
  const iconPath    = resolveIcon();
  const preloadPath = resolvePreload();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#F8F4EF',
    icon: iconPath,
    title: seed.incognitoOnly ? 'Vastra — Incognito' : 'Vastra',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    frame: process.platform !== 'win32',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath || undefined,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  win.webContents.on('page-title-updated', (event) => {
    if (!win.__customTitle) return;
    event.preventDefault();
    win.setTitle(`${win.__customTitle} — Vastra`);
  });
  if (process.platform !== 'darwin') { try { win.setMenuBarVisibility(false); } catch {} }

  // The main process—not renderer tab state—owns the privacy boundary.
  // Any WebContentsView created in this window is forced onto the in-memory
  // `vastra-incognito` partition by TabManager.createTab.
  win.__incognitoOnly = seed.incognitoOnly;
  win.__customTitle = seed.incognitoOnly ? 'Incognito' : null;
  win.__tabManager = new TabManager(win);

  let shown = false;
  const showNow = () => { if (!shown && !win.isDestroyed()) { shown = true; try { win.show(); } catch {} } };
  win.webContents.on('dom-ready', showNow);
  win.once('ready-to-show', showNow);
  setTimeout(showNow, 1500);

  win.webContents.on('did-fail-load', (_e, code) => { if (code !== -3) showNow(); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url).catch(() => {}); return { action: 'deny' }; });
  win.on('closed', () => { win.__tabManager = null; });

  const url = buildDetachURL(seed);
  log('opening detached window', url);
  win.loadURL(url).catch((e) => log('detached loadURL failed', e));
  return win;
}

function safeShortcutName(value) {
  const name = safeWindowTitle(value, 'Website')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/[. ]+$/g, '')
    .slice(0, 70);
  return name || 'Website';
}

function siteAppArgs(url, title) {
  return `--vastra-app-url=${encodeURIComponent(url)} --vastra-app-title=${encodeURIComponent(title || '')}`;
}

function parseSiteAppArgs(argv = []) {
  const urlArg = argv.find((arg) => typeof arg === 'string' && arg.startsWith('--vastra-app-url='));
  if (!urlArg) return null;
  const titleArg = argv.find((arg) => typeof arg === 'string' && arg.startsWith('--vastra-app-title='));
  let rawUrl = '';
  let rawTitle = '';
  try { rawUrl = decodeURIComponent(urlArg.slice('--vastra-app-url='.length)); } catch {}
  try { rawTitle = titleArg ? decodeURIComponent(titleArg.slice('--vastra-app-title='.length)) : ''; } catch {}
  const url = safeDetachedUrl(rawUrl);
  return url ? { url, title: safeWindowTitle(rawTitle, new URL(url).hostname) } : null;
}

function createSiteAppWindow(url, title) {
  const safeUrl = safeDetachedUrl(url);
  if (!safeUrl) throw new Error('Invalid site-app URL.');
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    title: safeWindowTitle(title, new URL(safeUrl).hostname),
    icon: resolveIcon(),
    autoHideMenuBar: true,
    backgroundColor: '#11151c',
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      partition: NORMAL_PARTITION,
    },
  });
  try { tuneSession(win.webContents.session); } catch (error) { log('site app tune session', error); }
  try { configurePermissions(win.webContents.session); } catch (error) { log('site app permissions', error); }
  win.webContents.setWindowOpenHandler(({ url: openUrl }) => {
    const target = safeDetachedUrl(openUrl);
    if (target) createSiteAppWindow(target, safeWindowTitle(title));
    return { action: 'deny' };
  });
  win.webContents.on('page-title-updated', (_event, pageTitle) => {
    if (pageTitle) win.setTitle(safeWindowTitle(pageTitle, title));
  });
  const show = () => { if (!win.isDestroyed()) win.show(); };
  win.once('ready-to-show', show);
  setTimeout(show, 1400);
  win.loadURL(safeUrl).catch((error) => log('site app load failed', error));
  return win;
}

async function createSiteShortcut(event, tabId, install = false) {
  if (process.platform !== 'win32') return { ok: false, error: 'Website shortcuts are currently available on Windows.' };
  const view = tmFromEvent(event)?.tabs.get(tabId);
  const wc = view?.webContents;
  if (!wc || wc.isDestroyed()) return { ok: false, error: 'No web page is selected.' };
  const url = safeDetachedUrl(wc.getURL());
  if (!url) return { ok: false, error: 'Only web pages can be installed.' };
  const title = safeShortcutName(wc.getTitle() || new URL(url).hostname);
  const options = {
    target: process.execPath,
    args: siteAppArgs(url, title),
    cwd: path.dirname(process.execPath),
    description: `Open ${title} as a Vastra app`,
    icon: process.execPath,
    iconIndex: 0,
    appUserModelId: 'com.vastra.browser',
  };
  const destinations = [path.join(app.getPath('desktop'), `${title} — Vastra.lnk`)];
  if (install) {
    destinations.push(path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${title} — Vastra.lnk`));
  }
  try {
    for (const destination of destinations) {
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      const created = shell.writeShortcutLink(destination, 'create', options);
      if (!created) throw new Error(`Could not create ${destination}`);
    }
    if (install) createSiteAppWindow(url, title);
    return { ok: true, title, count: destinations.length, opened: install };
  } catch (error) {
    log('create site shortcut failed', error);
    return { ok: false, error: 'Vastra could not create the Windows shortcut.' };
  }
}

// ---------- ipc ------------------------------------------------------------
function registerIpc() {
  ipcMain.handle('app:get-platform',     () => process.platform);
  ipcMain.handle('app:get-color-scheme', () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'));
  ipcMain.handle('app:get-info', (e) => {
    assertAppUiSender(e);
    return {
      safeMode: SAFE_MODE,
      recoveredFromCrash: crashGuard.previousCrashed,
      name: app.getName(),
      version: app.getVersion(),
      build: `${app.getVersion()}-${process.platform}-${process.arch}`,
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      packaged: app.isPackaged,
    };
  });
  // Synchronous: the tab preload must decide before the page's own scripts
  // run. Only answers for Google's sign-in hosts.
  ipcMain.on('identity:chrome-surface', (e, url) => {
    e.returnValue = isGoogleIdentityUrl(String(url || '')) && updater.getState().flags.googleChromeSurface !== false;
  });
  // Live data for new-tab widgets. Only these public, key-free APIs are
  // reachable, responses are size-capped, and nothing identifying is sent.
  const WIDGET_HOSTS = new Set([
    'api.open-meteo.com', 'air-quality-api.open-meteo.com', 'geocoding-api.open-meteo.com',
    'get.geojs.io', 'api.coingecko.com', 'open.er-api.com', 'query1.finance.yahoo.com',
    'feeds.bbci.co.uk', 'www.theverge.com', 'hnrss.org', 'feeds.arstechnica.com',
    'site.api.espn.com',
  ]);
  ipcMain.handle('widgets:fetch', async (e, payload = {}) => {
    assertAppUiSender(e);
    let url;
    try { url = new URL(String(payload.url || '')); } catch { return { ok: false, error: 'Bad URL' }; }
    if (url.protocol !== 'https:' || !WIDGET_HOSTS.has(url.hostname)) return { ok: false, error: 'Host not allowed' };
    try {
      const res = await net.fetch(url.href, { headers: { 'User-Agent': VASTRA_UA, Accept: 'application/json, application/rss+xml, text/xml;q=0.9, */*;q=0.5' } });
      const text = await res.text();
      if (!res.ok) return { ok: false, status: res.status, error: 'HTTP ' + res.status };
      return { ok: true, text: text.slice(0, 512 * 1024) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  // Discover feed: any HTTPS RSS/Atom feed the user chose. Fetched from a
  // separate, empty session (no cookies, no logins, nothing identifying),
  // size-capped, and only returned if it really is a feed.
  ipcMain.handle('feeds:fetch', async (e, payload = {}) => {
    assertAppUiSender(e);
    let url;
    try { url = new URL(String(payload.url || '')); } catch { return { ok: false, error: 'Bad URL' }; }
    if (url.protocol !== 'https:') return { ok: false, error: 'Feeds must use https' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await session.fromPartition('vastra-feeds').fetch(url.href, {
        signal: ctrl.signal, credentials: 'omit',
        headers: { 'User-Agent': VASTRA_UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.3' },
      });
      if (!res.ok) return { ok: false, status: res.status, error: 'HTTP ' + res.status };
      const text = (await res.text()).slice(0, 1536 * 1024);
      if (!pageTools.looksLikeFeed(text)) return { ok: false, error: 'Not an RSS or Atom feed' };
      return { ok: true, text, finalUrl: res.url || url.href };
    } catch (err) {
      return { ok: false, error: err.name === 'AbortError' ? 'Timed out' : err.message };
    } finally { clearTimeout(timer); }
  });

  // "Playing now": media in this window's tabs, and play/pause/next/prev.
  ipcMain.handle('media:sessions', async (e) => {
    assertAppUiSender(e);
    const tm = tmFromEvent(e);
    if (!tm) return [];
    const out = [];
    for (const [id, view] of tm.tabs) {
      const wc = view.webContents;
      if (!wc || wc.isDestroyed()) continue;
      const audible = (() => { try { return wc.isCurrentlyAudible(); } catch { return false; } })();
      if (!audible && !(view.__mediaSeen && Date.now() - view.__mediaSeen < 2 * 60 * 60 * 1000)) continue;
      const info = await pageTools.mediaInfo(wc);
      if (info?.hasMedia) out.push({ id, ...info, playing: info.playing || audible, url: wc.getURL() });
    }
    return out.sort((a, b) => Number(b.playing) - Number(a.playing));
  });
  // Search by image: upload the picture to Google Lens from the same session
  // the tabs use, and hand back the results URL (Lens answers the upload with
  // a redirect to them). Text typed next to the image narrows the search.
  ipcMain.handle('lens:search', async (_e, { dataUrl, query } = {}) => {
    try {
      const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(dataUrl || ''));
      if (!m) return { ok: false, error: 'Not an image' };
      const bytes = Buffer.from(m[2], 'base64');
      if (bytes.length > 12 * 1024 * 1024) return { ok: false, error: 'Image too large' };
      const ext = (m[1].split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
      // Multipart body by hand; net.request lets us read the redirect target
      // (fetch with redirect:'manual' throws in Electron).
      const boundary = '----vastra' + Date.now().toString(16);
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="encoded_image"; filename="image.${ext}"\r\nContent-Type: ${m[1]}\r\n\r\n`),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const loc = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const req = net.request({
          method: 'POST',
          url: 'https://lens.google.com/v3/upload?hl=en&re=df&ep=gsbubb&st=' + Date.now(),
          session: session.fromPartition(NORMAL_PARTITION),
          // Lens ties the results page to the uploader's Google cookies, so
          // upload exactly as the tab will browse: same cookies, same UA.
          useSessionCookies: true,
          redirect: 'manual',
        });
        req.setHeader('Content-Type', 'multipart/form-data; boundary=' + boundary);
        try { const ua = session.fromPartition(NORMAL_PARTITION).getUserAgent(); if (ua) req.setHeader('User-Agent', ua); } catch { /* default UA */ }
        req.setHeader('Origin', 'https://www.google.com');
        req.setHeader('Referer', 'https://www.google.com/');
        req.on('redirect', (_status, _method, redirectUrl) => { finish(redirectUrl); try { req.abort(); } catch { /* ignore */ } });
        req.on('response', (res) => { finish(res.headers.location ? [].concat(res.headers.location)[0] : null); res.on('data', () => {}); });
        req.on('error', () => finish(null));
        setTimeout(() => { finish(null); try { req.abort(); } catch { /* ignore */ } }, 20000);
        req.end(body);
      });
      if (!loc) return { ok: false, error: 'Lens did not answer' };
      const url = new URL(loc, 'https://lens.google.com/');
      const q = String(query || '').trim().slice(0, 300);
      if (q) url.searchParams.set('q', q);
      return { ok: true, url: url.toString() };
    } catch (err) {
      return { ok: false, error: err?.message || 'Upload failed' };
    }
  });
  // Voice typing (Windows speech recognizer; see speech.cjs).
  ipcMain.handle('speech:dictate', async (e, { lang } = {}) => {
    const sender = e.sender;
    return speech.dictate({ lang, onReady: () => { if (!sender.isDestroyed()) sender.send('speech:ready'); } });
  });
  ipcMain.handle('speech:stop', () => speech.stop());
  ipcMain.handle('media:control', async (e, { id, action } = {}) => {
    assertAppUiSender(e);
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view) return false;
    return pageTools.mediaControl(view.webContents, String(action || ''));
  });

  // Developer tools for the current page.
  ipcMain.handle('tab:full-screenshot', async (e, { id } = {}) => {
    assertAppUiSender(e);
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view) return { ok: false, error: 'Open a web page first' };
    const shot = await pageTools.fullPageScreenshot(view.webContents);
    if (!shot.ok) return shot;
    let host = 'page';
    try { host = new URL(view.webContents.getURL()).hostname.replace(/^www\./, ''); } catch {}
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
    const file = path.join(app.getPath('downloads'), `Vastra screenshot ${host} ${stamp}.png`);
    try { fs.writeFileSync(file, shot.data); } catch (error) { return { ok: false, error: error.message }; }
    return { ok: true, path: file, width: shot.width, height: shot.height };
  });
  ipcMain.handle('files:show', (e, { path: file } = {}) => {
    assertAppUiSender(e);
    const target = String(file || '');
    if (!target || !path.isAbsolute(target) || !target.startsWith(app.getPath('downloads'))) return false;
    try { shell.showItemInFolder(target); return true; } catch { return false; }
  });
  ipcMain.handle('tab:device', (e, { id, device } = {}) => {
    assertAppUiSender(e);
    const tm = tmFromEvent(e);
    const view = tm?.tabs.get(id);
    if (!view) return { ok: false, error: 'Open a web page first' };
    const result = pageTools.setDevice(view.webContents, device ? String(device) : null, tm.bounds);
    // Device emulation resets the page's emulated colour scheme: put Vastra's
    // dark/light page theme back.
    try { applyAutoDark(view.webContents, nativeTheme.shouldUseDarkColors); } catch {}
    return result;
  });
  ipcMain.handle('tab:ruler', async (e, { id } = {}) => {
    assertAppUiSender(e);
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view) return { ok: false, error: 'Open a web page first' };
    try { view.webContents.focus(); } catch {}
    return pageTools.toggleRuler(view.webContents);
  });

  ipcMain.handle('import:detect', (e) => { assertAppUiSender(e); return browserImport.detect(); });
  ipcMain.handle('import:run', (e, payload = {}) => {
    assertAppUiSender(e);
    try {
      return { ok: true, ...browserImport.importProfile(String(payload.source || ''), String(payload.profile || ''), {
        bookmarks: payload.bookmarks !== false, history: payload.history !== false,
      }) };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('updates:get-state', (e) => { assertAppUiSender(e); return updater.getState(); });
  ipcMain.handle('updates:check', (e) => { assertAppUiSender(e); return updater.check({ manual: true }); });
  ipcMain.handle('updates:download', (e) => { assertAppUiSender(e); return updater.download(); });
  ipcMain.handle('updates:install', (e) => { assertAppUiSender(e); return updater.install(); });
  ipcMain.handle('updates:set-prefs', (e, prefs) => { assertAppUiSender(e); return updater.setPrefs(prefs || {}); });
  ipcMain.handle('updates:ack-updated', (e) => { assertAppUiSender(e); updater.acknowledgeJustUpdated(); return true; });

  ipcMain.handle('app:relaunch', (e) => {
    assertAppUiSender(e);
    // A user-requested restart is a clean exit, and always leaves safe mode.
    try { crashGuard.markCleanExit(); } catch {}
    try { flushAll(); } catch {}
    app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--safe-mode') });
    app.exit(0);
  });
  ipcMain.handle('app:open-logs', (e) => {
    assertAppUiSender(e);
    const file = getLogFile();
    try { shell.showItemInFolder(file); return true; }
    catch (error) { log('open logs failed', error); return false; }
  });
  ipcMain.handle('app:save-screenshot', async (e) => {
    assertAppUiSender(e);
    const win = winFromEvent(e);
    if (!win || win.isDestroyed()) return { ok: false, error: 'Window unavailable.' };
    const result = await dialog.showSaveDialog(win, {
      title: 'Save Vastra screenshot',
      defaultPath: path.join(app.getPath('pictures'), `Vastra-${new Date().toISOString().slice(0, 10)}.png`),
      filters: [{ name: 'PNG image', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      const image = await win.capturePage();
      fs.writeFileSync(result.filePath, image.toPNG());
      return { ok: true, path: result.filePath };
    } catch (error) {
      log('save screenshot failed', error);
      return { ok: false, error: 'Screenshot could not be saved.' };
    }
  });
  ipcMain.handle('app:save-diagnostics', async (e, payload = {}) => {
    assertAppUiSender(e);
    const note = typeof payload?.note === 'string'
      ? payload.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 5000)
      : '';
    const win = winFromEvent(e);
    const result = await dialog.showSaveDialog(win, {
      title: 'Save Vastra diagnostics',
      defaultPath: path.join(app.getPath('documents'), `vastra-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`),
      filters: [{ name: 'Text document', extensions: ['txt'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const report = [
      'Vastra diagnostics',
      `Generated: ${new Date().toISOString()}`,
      `Version: ${app.getVersion()}`,
      `Build: ${app.getVersion()}-${process.platform}-${process.arch}`,
      `Electron: ${process.versions.electron}`,
      `Chromium: ${process.versions.chrome}`,
      `OS: ${process.platform} ${process.arch}`,
      `Packaged: ${app.isPackaged}`,
      '',
      'User description:',
      note || '(none supplied)',
      '',
      `Application log: ${getLogFile()}`,
      'The log file is not embedded automatically because it can contain visited URLs. Attach it only after reviewing it.',
    ].join('\r\n');
    try {
      fs.writeFileSync(result.filePath, report, 'utf8');
      return { ok: true, path: result.filePath };
    } catch (error) {
      log('save diagnostics failed', error);
      return { ok: false, error: 'Diagnostics could not be saved.' };
    }
  });
  ipcMain.handle('app:report-renderer-error', (e, payload = {}) => {
    assertAppUiSender(e);
    const clean = (value, max) => String(value || '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .slice(0, max);
    log('renderer error', JSON.stringify({
      source: clean(payload?.source, 80),
      message: clean(payload?.message, 1000),
      stack: clean(payload?.stack, 8000),
      componentStack: clean(payload?.componentStack, 8000),
    }));
    return true;
  });
  ipcMain.handle('account:google-status', async (e, payload = {}) => {
    assertAppUiSender(e);
    // `verify` asks Google whether the stored grant is still live (throttled
    // in the OAuth module). The renderer passes it on boot and on an explicit
    // refresh; routine menu opens use the cached status.
    const wantsVerify = payload?.verify === true;
    const [webSession, oauth] = await Promise.all([
      googleSessionStatus(),
      wantsVerify ? googleOAuth.verify({ force: payload?.force === true }) : Promise.resolve(googleOAuth.status()),
    ]);
    // Only ask Google who is signed in when its session cookies are present.
    const webAccount = webSession.connected ? await googleWeb.account({ force: payload?.force === true }) : null;
    return {
      ...webSession,
      webSessionConnected: webSession.connected,
      webAccount,
      oauth,
      connected: webSession.connected || oauth.connected,
    };
  });
  ipcMain.handle('account:google-signin', async (e) => {
    assertAppUiSender(e);
    try { return await googleWeb.signIn({ parent: winFromEvent(e) }); }
    catch (error) {
      log('Google sign-in window failed', error);
      return { ok: false, error: 'Google sign-in could not be opened.' };
    }
  });
  ipcMain.handle('account:google-signout', async (e) => {
    assertAppUiSender(e);
    const web = await googleWeb.signOut();
    // A connected desktop OAuth grant goes too, so nothing Google lingers.
    let oauth = null;
    try { if (googleOAuth.status().connected) oauth = await googleOAuth.disconnect(); } catch { /* local copy cleared anyway */ }
    return { ok: web.ok !== false, warning: oauth?.warning || '' };
  });
  ipcMain.handle('account:google-oauth-import', async (e) => {
    assertAppUiSender(e);
    try { return await googleOAuth.importClientJson(winFromEvent(e)); }
    catch (error) {
      log('Google OAuth client import failed', error);
      return { ok: false, error: String(error?.message || 'The OAuth client could not be imported.').slice(0, 500) };
    }
  });
  ipcMain.handle('account:google-oauth-connect', async (e) => {
    assertAppUiSender(e);
    try { return await googleOAuth.connect(); }
    catch (error) {
      log('Google OAuth connection failed', error);
      return { ok: false, error: String(error?.message || 'Google could not be connected.').slice(0, 500) };
    }
  });
  ipcMain.handle('account:google-oauth-disconnect', async (e) => {
    assertAppUiSender(e);
    try {
      const result = await googleOAuth.disconnect();
      // The local credentials are always cleared; `warning` says so when
      // Google's own copy of the grant could not be revoked.
      return { ok: true, status: result, revoked: result.revoked !== false, warning: result.warning || '' };
    } catch (error) { return { ok: false, error: String(error?.message || 'Google could not be disconnected.').slice(0, 500) }; }
  });
  ipcMain.handle('account:open-google-external', async (e, payload = {}) => {
    assertAppUiSender(e);
    const action = typeof payload?.action === 'string' ? payload.action : '';
    const url = googleExternalUrl(action);
    if (!url) return { ok: false, error: 'Unsupported Google account action.' };
    try {
      await openTrustedAuthBrowser(url);
      return { ok: true, action };
    } catch (error) {
      log('open Google externally failed', action, error);
      return { ok: false, error: 'The default browser could not be opened.' };
    }
  });
  ipcMain.handle('system:task-manager', (e) => {
    assertAppUiSender(e);
    return taskManagerSnapshot(e);
  });
  ipcMain.handle('system:end-tab-process', (e, payload = {}) => {
    assertAppUiSender(e);
    const tabId = checkedOpaqueId(payload?.tabId, 'tab identifier');
    const manager = winFromEvent(e)?.__tabManager;
    const view = manager?.tabs.get(tabId);
    if (!view?.webContents || view.webContents.isDestroyed()) return false;
    // Deliberately resolve only inside the sender window's TabManager. No PID
    // is accepted, so this cannot target browser/GPU/utility processes or a
    // tab belonging to another Vastra window.
    manager.closeTab(tabId);
    return true;
  });

  ipcMain.handle('window:minimize', (e) => winFromEvent(e)?.minimize());
  ipcMain.handle('window:maximize', (e) => {
    const w = winFromEvent(e);
    if (!w) return;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  ipcMain.handle('window:close', (e) => winFromEvent(e)?.close());
  ipcMain.handle('window:new', (e, payload = {}) => {
    assertAppUiSender(e);
    try {
      createDetachedWindow({ kind: 'page', page: 'newtab', workspaceId: payload?.workspaceId });
      return { ok: true };
    } catch (error) {
      log('new window failed', error);
      return { ok: false, error: 'Could not open a new window.' };
    }
  });
  ipcMain.handle('window:new-incognito', (e, payload = {}) => {
    assertAppUiSender(e);
    try {
      createDetachedWindow({ kind: 'page', page: 'incognito', incognitoOnly: true, title: 'Incognito', workspaceId: payload?.workspaceId });
      return { ok: true };
    } catch (error) {
      log('new incognito window failed', error);
      return { ok: false, error: 'Could not open a private window.' };
    }
  });
  ipcMain.handle('window:set-title', (e, payload = {}) => {
    assertAppUiSender(e);
    const win = winFromEvent(e);
    if (!win || win.isDestroyed()) return { ok: false };
    const title = safeWindowTitle(payload?.name, 'Vastra');
    win.__customTitle = title === 'Vastra' ? null : title;
    win.setTitle(win.__customTitle ? `${title} — Vastra` : 'Vastra');
    return { ok: true, title };
  });
  ipcMain.handle('window:exit', (e) => {
    assertAppUiSender(e);
    app.quit();
    return true;
  });

  ipcMain.handle('tab:create',     (e, { id, url, incognito, muted, workspaceId }) => { tmFromEvent(e)?.createTab(id, url, incognito, muted, workspaceId); return true; });
  ipcMain.handle('tab:activate',   (e, { id })       => tmFromEvent(e)?.setActive(id));
  ipcMain.handle('tab:close',      (e, { id, keepAliveMs }) => tmFromEvent(e)?.closeTab(id, { keepAliveMs }));
  ipcMain.handle('tab:cancel-keepalive', (e, { id }) => tmFromEvent(e)?.cancelKeepAlive(id));
  ipcMain.handle('tab:load-url',   (e, { id, url })  => tmFromEvent(e)?.loadUrl(id, url));
  ipcMain.handle('tab:back',       (e, { id })       => tmFromEvent(e)?.goBack(id));
  ipcMain.handle('tab:forward',    (e, { id })       => tmFromEvent(e)?.goForward(id));
  ipcMain.handle('tab:reload',     (e, { id })       => tmFromEvent(e)?.reload(id));
  ipcMain.handle('tab:set-muted',  (e, { id, muted })=> tmFromEvent(e)?.setMuted(id, muted));
  ipcMain.handle('tab:toggle-devtools', (e, { id })  => tmFromEvent(e)?.toggleDevTools(id));
  ipcMain.handle('tab:capture',    (e, { id })       => tmFromEvent(e)?.capture(id));
  ipcMain.handle('tab:copy-visual', async (e, payload = {}) => {
    assertAppUiSender(e);
    const id = checkedOpaqueId(payload?.id, 'tab identifier');
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view?.webContents || view.webContents.isDestroyed()) return false;
    try {
      const image = await view.webContents.capturePage();
      if (image.isEmpty()) return false;
      clipboard.writeImage(image);
      return true;
    } catch (error) {
      log('copy tab visual failed', error);
      return false;
    }
  });
  ipcMain.handle('tab:set-bounds', (e, bounds)       => tmFromEvent(e)?.setBounds(bounds));
  // Home "Google" card: Gmail unread through the signed-in web session, and
  // today's events from the user's private iCal address.
  ipcMain.handle('home:gmail-unread', async () => {
    try { return await googleHome.fetchGmailUnread(session.fromPartition(NORMAL_PARTITION)); }
    catch (error) { return { ok: false, reason: 'error', detail: String(error?.message || error) }; }
  });
  ipcMain.handle('home:calendar-today', async (_e, { url } = {}) => {
    try { return await googleHome.fetchCalendarToday(session.fromPartition(NORMAL_PARTITION), url); }
    catch (error) { return { ok: false, reason: 'error', detail: String(error?.message || error) }; }
  });
  ipcMain.handle('tab:set-panes',  (e, { panes } = {}) => tmFromEvent(e)?.setPanes(panes));
  ipcMain.handle('tab:set-side',   (e, { side } = {}) => tmFromEvent(e)?.setSideView(side || null));
  // AI Place: send a prompt into an AI site's chat box (tab id), and read the
  // readable content of a page for "ask about this page".
  ipcMain.handle('ai:send', async (e, { id, provider, prompt, submit } = {}) => {
    assertAppUiSender(e);
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view) return { ok: false, reason: 'no-tab' };
    try { return await aiPlace.sendPrompt(view.webContents, { provider: String(provider || ''), prompt: String(prompt || '').slice(0, 30000), submit: submit !== false }); }
    catch (error) { log('ai:send', error); return { ok: false, reason: 'error' }; }
  });
  ipcMain.handle('ai:page-content', async (e, { id } = {}) => {
    assertAppUiSender(e);
    const view = tmFromEvent(e)?.tabs.get(id);
    if (!view) return { ok: false, reason: 'no-tab' };
    return aiPlace.readPageContent(view.webContents);
  });
  ipcMain.handle('tab:set-pinned', (e, { id, pinned } = {}) => tmFromEvent(e)?.setPinned(id, pinned));
  ipcMain.handle('tab:thumbnail',  (e, { id } = {})  => tmFromEvent(e)?.thumbnail(id) ?? null);
  ipcMain.handle('tab:pip',        (e, { id } = {})  => tmFromEvent(e)?.pictureInPicture(id) ?? { ok: false });
  // Alt+click from a page (tab preload) -> Glance in the window owning it.
  ipcMain.on('glance:request', (e, payload = {}) => {
    const url = String(payload.url || '');
    if (!/^https?:\/\//i.test(url)) return;
    const owner = BrowserWindow.getAllWindows().find((w) => w.__tabManager && [...w.__tabManager.tabs.values()].some((v) => v.webContents === e.sender));
    const tm = owner?.__tabManager;
    if (!tm) return;
    for (const [id, view] of tm.tabs) {
      if (view.webContents === e.sender) { tm.emit('tab:glance-request', { id, url }); return; }
    }
  });
  ipcMain.handle('tab:hide',       (e)                => tmFromEvent(e)?.hide());
  ipcMain.handle('tab:show',       (e)                => tmFromEvent(e)?.show());
  ipcMain.handle('tab:edit', (e, payload = {}) => {
    assertAppUiSender(e);
    const id = typeof payload?.id === 'string' ? payload.id : '';
    const action = typeof payload?.action === 'string' ? payload.action : '';
    if (!new Set(['cut', 'copy', 'paste', 'selectAll']).has(action)) return false;
    const view = id ? tmFromEvent(e)?.tabs.get(id) : null;
    const target = view?.webContents || e.sender;
    if (!target || target.isDestroyed?.() || typeof target[action] !== 'function') return false;
    try { target[action](); return true; }
    catch (error) { log('tab edit command failed', action, error); return false; }
  });
  ipcMain.handle('tab:save-page', async (e, payload = {}) => {
    assertAppUiSender(e);
    const id = typeof payload?.id === 'string' ? payload.id : '';
    const view = id ? tmFromEvent(e)?.tabs.get(id) : null;
    const wc = view?.webContents;
    if (!wc || wc.isDestroyed()) return { ok: false, error: 'No web page is selected.' };
    let protocolName = '';
    try { protocolName = new URL(wc.getURL()).protocol; } catch {}
    if (protocolName !== 'http:' && protocolName !== 'https:') {
      return { ok: false, error: 'Only web pages can be saved.' };
    }
    const result = await dialog.showSaveDialog(winFromEvent(e), {
      title: 'Save page as',
      defaultPath: path.join(app.getPath('downloads'), safeHtmlFileName(wc.getTitle())),
      filters: [{ name: 'Web page, complete', extensions: ['html', 'htm'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      await wc.savePage(result.filePath, 'HTMLComplete');
      return { ok: true, path: result.filePath };
    } catch (error) {
      log('save page failed', error);
      return { ok: false, error: 'Vastra could not save this page.' };
    }
  });
  ipcMain.handle('tab:reader-mode', async (e, payload = {}) => {
    assertAppUiSender(e);
    const id = typeof payload?.id === 'string' ? payload.id : '';
    const view = id ? tmFromEvent(e)?.tabs.get(id) : null;
    try { return await toggleReaderMode(view); }
    catch (error) {
      log('reader mode failed', error);
      return { ok: false, error: 'Reader mode could not open this page.' };
    }
  });
  ipcMain.handle('tab:create-shortcut', (e, payload = {}) => {
    assertAppUiSender(e);
    const id = checkedOpaqueId(payload?.id, 'tab identifier');
    return createSiteShortcut(e, id, false);
  });
  ipcMain.handle('tab:install-app', (e, payload = {}) => {
    assertAppUiSender(e);
    const id = checkedOpaqueId(payload?.id, 'tab identifier');
    return createSiteShortcut(e, id, true);
  });

  ipcMain.handle('vault:list', (e, payload = {}) => {
    assertAppUiSender(e);
    return credentialVault.list(checkedVaultType(payload?.type));
  });
  ipcMain.handle('vault:upsert', (e, payload = {}) => {
    assertAppUiSender(e);
    return credentialVault.upsert(checkedVaultType(payload?.type), checkedVaultInput(payload?.value));
  });
  ipcMain.handle('vault:remove', (e, payload = {}) => {
    assertAppUiSender(e);
    return credentialVault.remove(checkedVaultType(payload?.type), checkedOpaqueId(payload?.id, 'credential identifier'));
  });
  ipcMain.handle('vault:reveal', (e, payload = {}) => {
    assertAppUiSender(e);
    return credentialVault.reveal(checkedVaultType(payload?.type), checkedOpaqueId(payload?.id, 'credential identifier'));
  });
  ipcMain.handle('vault:audit', (e) => {
    assertAppUiSender(e);
    return credentialVault.audit();
  });
  ipcMain.handle('vault:export-passwords', (e) => {
    assertAppUiSender(e);
    return credentialVault.exportPasswords(winFromEvent(e));
  });
  ipcMain.handle('vault:import-passwords', (e) => {
    assertAppUiSender(e);
    return credentialVault.importPasswords(winFromEvent(e));
  });
  ipcMain.handle('vault:fill', async (e, payload = {}) => {
    assertAppUiSender(e);
    const tabId = checkedOpaqueId(payload?.tabId, 'tab identifier');
    const credentialId = checkedOpaqueId(payload?.credentialId, 'credential identifier');
    const view = tmFromEvent(e)?.tabs.get(tabId);
    if (!view?.webContents || view.webContents.isDestroyed()) return { ok: false, error: 'Tab unavailable.' };
    const credential = credentialVault.reveal('passwords', credentialId);
    if (!credential) return { ok: false, error: 'Saved login not found.' };
    return fillPasswordInWebContents(view.webContents, credential);
  });
  ipcMain.on('vault:login-candidate', (e, payload = {}) => {
    const ref = tabRefForWebContents(e.sender);
    if (!ref?.view || ref.view.__incognito) return;
    const origin = safeDetachedUrl(payload?.origin);
    const password = typeof payload?.password === 'string' ? payload.password.slice(0, 4096) : '';
    const username = String(payload?.username || '').replace(/\0/g, '').trim().slice(0, 320);
    if (!origin || !password) return;
    let parsed;
    try { parsed = new URL(origin); } catch { return; }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.hostname === 'accounts.google.com') return;
    try {
      if (new URL(e.sender.getURL()).origin !== parsed.origin) return;
    } catch { return; }
    const fingerprint = `${parsed.origin}\n${username}`;
    const now = Date.now();
    if (now - (recentCredentialCandidates.get(fingerprint) || 0) < 30000) return;
    recentCredentialCandidates.set(fingerprint, now);
    const id = require('node:crypto').randomUUID();
    pendingCredentialSaves.set(id, {
      id, createdAt: now, origin: parsed.origin, title: String(payload?.title || parsed.hostname).slice(0, 120),
      username, password, owner: ref.manager?.win?.webContents?.id,
    });
    setTimeout(() => pendingCredentialSaves.delete(id), 120000);
    if (ref.manager?.win && !ref.manager.win.isDestroyed()) {
      ref.manager.win.webContents.send('vault:save-prompt', { id, origin: parsed.origin, title: String(payload?.title || parsed.hostname).slice(0, 120), username });
    }
  });
  ipcMain.handle('vault:resolve-save-prompt', (e, payload = {}) => {
    assertAppUiSender(e);
    const id = checkedOpaqueId(payload?.id, 'save prompt');
    const candidate = pendingCredentialSaves.get(id);
    pendingCredentialSaves.delete(id);
    if (!candidate || Date.now() - candidate.createdAt > 120000 || candidate.owner !== e.sender.id) return { ok: false, error: 'This save request expired.' };
    if (payload?.decision !== 'save') return { ok: true, saved: false };
    const existing = credentialVault.list('passwords').find((item) => {
      try { return new URL(item.url).origin === candidate.origin && item.username === candidate.username; } catch { return false; }
    });
    const saved = credentialVault.upsert('passwords', {
      ...(existing ? { id: existing.id } : {}), name: candidate.title, url: candidate.origin,
      username: candidate.username, password: candidate.password,
    });
    return { ok: true, saved: true, credential: saved };
  });

  ipcMain.handle('extensions:list', () => extensionManager.list());
  ipcMain.handle('extensions:load-unpacked', async (e) => {
    const result = await dialog.showOpenDialog(winFromEvent(e), {
      title: 'Load unpacked extension',
      buttonLabel: 'Load extension',
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths?.[0]) return { ok: false, canceled: true };
    try { return { ok: true, extension: await extensionManager.loadUnpacked(result.filePaths[0], true) }; }
    catch (error) { log('load unpacked extension', error); return { ok: false, error: error.message }; }
  });
  ipcMain.handle('extensions:install-store', (e, { input }) => extensionManager.installFromStore(input, winFromEvent(e)));
  ipcMain.handle('extensions:update-all', () => extensionManager.updateAll({ force: true }));
  ipcMain.handle('extensions:remove', async (_e, { id }) => {
    try { return await extensionManager.remove(id); }
    catch (error) { log('remove extension', id, error); return false; }
  });
  ipcMain.handle('extensions:reload', async (_e, { id }) => {
    try { return await extensionManager.reload(id); }
    catch (error) { log('reload extension', id, error); return { ok: false, error: error.message }; }
  });
  ipcMain.handle('extensions:show-folder', (_e, { extensionPath }) => {
    const manifestPath = extensionManager.showFolder(extensionPath);
    if (!manifestPath) return false;
    shell.showItemInFolder(manifestPath);
    return true;
  });

  // Detach a tab into its own new Vastra window (Chrome-style drag-out).
  ipcMain.handle('window:detach-tab', (e, payload = {}) => {
    try { createDetachedWindow(payload); return true; }
    catch (err) { log('detach-tab failed', err); return false; }
  });

  // ----- default browser --------------------------------------------------
  // On Windows 11 the OS will not let an app silently take over http/https
  // — `setAsDefaultProtocolClient` returns true but Windows still routes to
  // the user-confirmed default. The standard pattern is:
  //   1. register Vastra as a candidate for every protocol we want
  //   2. open `ms-settings:defaultapps` so the user can pick Vastra
  //   3. re-poll on window focus and celebrate when the state flips
  // ----- downloads --------------------------------------------------------
  ipcMain.handle('downloads:pause', (_e, { id }) => {
    const item = activeDownloads.get(id);
    if (item) { try { item.pause(); return true; } catch (e) { log('pause', e); } }
    return false;
  });
  ipcMain.handle('downloads:resume', (_e, { id }) => {
    const item = activeDownloads.get(id);
    if (item) { try { item.resume(); return true; } catch (e) { log('resume', e); } }
    return false;
  });
  ipcMain.handle('downloads:cancel', (_e, { id }) => {
    const item = activeDownloads.get(id);
    if (item) { try { item.cancel(); return true; } catch (e) { log('cancel', e); } }
    return false;
  });
  ipcMain.handle('downloads:openFile', async (_e, { path: p }) => {
    if (!p) return false;
    try { const err = await shell.openPath(p); return !err; } catch (e) { log('openFile', e); return false; }
  });
  ipcMain.handle('downloads:openFolder', (_e, { path: p }) => {
    if (!p) return false;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
        shell.openPath(p).catch((error) => { if (error) log('open directory', error); });
      } else {
        shell.showItemInFolder(p);
      }
      return true;
    } catch (e) { log('openFolder', e); return false; }
  });

  // ----- find in page -----------------------------------------------------
  ipcMain.handle('find:start', (_e, { id, text }) => {
    const v = viewForId(id);
    if (v && text) v.webContents.findInPage(text, { findNext: false, forward: true });
  });
  ipcMain.handle('find:next', (_e, { id, text, forward = true }) => {
    const v = viewForId(id);
    if (v && text) v.webContents.findInPage(text, { findNext: true, forward });
  });
  ipcMain.handle('find:stop', (_e, { id }) => {
    const v = viewForId(id);
    if (v) v.webContents.stopFindInPage('clearSelection');
  });

  // ----- zoom -------------------------------------------------------------
  ipcMain.handle('zoom:in',    (_e, { id }) => stepZoom(id, +1));
  ipcMain.handle('zoom:out',   (_e, { id }) => stepZoom(id, -1));
  ipcMain.handle('zoom:reset', (_e, { id }) => setZoomFactor(id, 1));
  ipcMain.handle('zoom:get',   (_e, { id }) => zoomPercent(id));
  // Ctrl/Cmd + wheel comes from the per-tab preload as a fire-and-forget
  // message; resolve the sending webContents back to its tab id and step.
  ipcMain.on('zoom:wheel', (e, { dir }) => {
    const ref = tabRefForWebContents(e.sender);
    if (ref) stepZoom(ref.id, dir > 0 ? +1 : -1);
  });

  // ----- print ------------------------------------------------------------
  ipcMain.handle('tab:print', (_e, { id }) => {
    const v = viewForId(id);
    if (v) { try { v.webContents.print(); return true; } catch (e) { log('print', e); } }
    return false;
  });
  ipcMain.handle('net:fetch', async (e, { url, options = {} }) => {
    assertAppUiSender(e);
    try {
      const fetchOpts = {
        method: options.method || 'GET',
        headers: options.headers || {},
      };
      if (options.body) fetchOpts.body = options.body;
      const response = await net.fetch(url, fetchOpts);
      const text = await response.text();
      return { ok: response.ok, status: response.status, text };
    } catch (e) {
      log('net:fetch failed', e);
      return { ok: false, error: e.message };
    }
  });

  // ----- downloads config (folder + auto-open, from Settings) -------------
  ipcMain.handle('downloads:configure', (_e, cfg = {}) => {
    if ('downloadPath' in cfg) downloadPrefs.downloadPath = cfg.downloadPath || null;
    if ('askBeforeSave' in cfg) downloadPrefs.askBeforeSave = !!cfg.askBeforeSave;
    if (cfg.autoOpen && typeof cfg.autoOpen === 'object') {
      downloadPrefs.autoOpen = { ...downloadPrefs.autoOpen, ...cfg.autoOpen };
    }
    return true;
  });

  // ----- privacy (DNT + site-permission defaults, from Settings) ----------
  ipcMain.handle('privacy:apply', (_e, cfg = {}) => {
    if ('doNotTrack' in cfg)    privacyPrefs.doNotTrack    = !!cfg.doNotTrack;
    if ('httpsOnly' in cfg)     privacyPrefs.httpsOnly     = !!cfg.httpsOnly;
    if ('blockAds' in cfg)      privacyPrefs.blockAds      = !!cfg.blockAds;
    if ('blockTrackers' in cfg) privacyPrefs.blockTrackers = !!cfg.blockTrackers;
    if (cfg.perms && typeof cfg.perms === 'object') {
      privacyPrefs.perms = { ...privacyPrefs.perms, ...cfg.perms };
    }
    if (cfg.customUserAgents && typeof cfg.customUserAgents === 'object') {
      customUserAgents = cfg.customUserAgents;
    }
    return true;
  });
  ipcMain.handle('privacy:getCounters', () => ({ ...blockCounts }));

  // ----- VPN / proxy ------------------------------------------------------
  // REAL proxy wiring. The renderer pushes the VPN config; we translate it to
  // a Chromium proxy on every session. Until a server endpoint is configured
  // (VASTRA_VPN_ENDPOINT env or a future paid-tier handshake), `endpoint` is
  // empty → we use a DIRECT connection and report connected:false. We never
  // fake a protected state.
  ipcMain.handle('vpn:apply', async (_e, cfg = {}) => {
    try {
      const endpoint = (process.env.VASTRA_VPN_ENDPOINT || cfg.endpoint || '').trim();
      const active = !!cfg.enabled && !!endpoint;
      const bypass = ['<local>'];
      if (cfg.bypassIntranet) bypass.push('localhost', '127.0.0.1', '*.local', '10.*', '192.168.*');
      (cfg.bypassRules || []).forEach((h) => h && bypass.push(h));

      const rules = active
        ? { proxyRules: endpoint, proxyBypassRules: bypass.join(',') }
        : { mode: 'direct' };

      for (const ses of [session.defaultSession, persistSession(), safeIncognitoSession()].filter(Boolean)) {
        try { await ses.setProxy(rules); } catch (e) { log('vpn setProxy', e); }
      }
      log('vpn:apply', { enabled: !!cfg.enabled, active, hasEndpoint: !!endpoint });
      return { ok: true, connected: active, serverConfigured: !!endpoint };
    } catch (e) {
      log('vpn:apply failed', e);
      return { ok: false, connected: false, serverConfigured: false };
    }
  });
  ipcMain.handle('vpn:status', () => ({
    serverConfigured: !!(process.env.VASTRA_VPN_ENDPOINT || '').trim(),
  }));
  ipcMain.handle('workspaces:configure-proxies', async (_e, { configs = [] }) => {
    try {
      // Normal workspaces intentionally share one website identity. Apply the
      // first enabled workspace rule to that shared profile instead of
      // silently splitting cookies into per-workspace profiles again.
      const selected = configs.find((cfg) => cfg?.proxyEnabled && cfg?.proxyRules) || null;
      const bypass = ['<local>'];
      if (selected?.proxyBypassRules) selected.proxyBypassRules.split(',').forEach((host) => host.trim() && bypass.push(host.trim()));
      const ses = persistSession();
      if (ses) await ses.setProxy(selected
        ? { proxyRules: selected.proxyRules, proxyBypassRules: bypass.join(',') }
        : { mode: 'direct' });
      return { ok: true };
    } catch (e) {
      log('workspaces:configure-proxies failed', e);
      return { ok: false, error: e.message };
    }
  });

  // ----- launch flags (hardware accel / smooth scroll — apply next launch) -
  ipcMain.handle('flags:set', (_e, flags = {}) => {
    try {
      const p = flagsFilePath();
      if (!p) return false;
      const next = { ...readBootFlags(), ...flags };
      fs.writeFileSync(p, JSON.stringify(next));
      return true;
    } catch (e) { log('flags:set', e); return false; }
  });
  ipcMain.handle('privacy:clearData', async (_e, scope = {}) => {
    try {
      // Clear BOTH the default and the persistent session (the latter is where
      // logins/cookies actually live), so "Clear browsing data → Cookies"
      // genuinely signs you out when the user asks for it.
      const sessions = [session.defaultSession, persistSession()].filter(Boolean);
      const storages = [];
      if (scope.cookies) storages.push('cookies');
      if (scope.storage) storages.push('localstorage', 'indexdb', 'serviceworkers', 'cachestorage', 'websql', 'shadercache');
      for (const ses of sessions) {
        if (scope.cache) await ses.clearCache();
        if (storages.length) await ses.clearStorageData({ storages });
      }
      return true;
    } catch (e) { log('privacy:clearData', e); return false; }
  });

  // ----- theme (color scheme passthrough) ---------------------------------
  // Pushing this to nativeTheme.themeSource makes Chromium report the
  // requested scheme to every web page via the `prefers-color-scheme` media
  // query — Google, GitHub, X, etc. all follow it instantly.
  ipcMain.handle('theme:setSource', (_e, { source }) => {
    try {
      nativeTheme.themeSource = source === 'dark' || source === 'light' || source === 'system'
        ? source : 'system';
      applyWebThemeAll();         // push dark/light to every open web page now
      return nativeTheme.themeSource;
    } catch (e) { log('theme:setSource', e); return 'system'; }
  });

  ipcMain.handle('agent:configure', (e, cfg) => {
    assertAppUiSender(e);
    const next = helixPairing.enforceConfig(cfg || {});
    if (forcedAgentConfig) Object.assign(next, forcedAgentConfig, { enabled: true });
    agentApiEnabled = !!next.enabled;
    if (agentServer) {
      agentServer.configure(next);
    }
    return true;
  });
  ipcMain.handle('helix:pairing-get', (e) => {
    assertAppUiSender(e);
    return helixPairing.publicState();
  });
  ipcMain.handle('helix:pairing-respond', (e, payload = {}) => {
    assertAppUiSender(e);
    return helixPairing.respond(String(payload.requestId || ''), payload.approved === true);
  });
  ipcMain.handle('helix:pairing-disconnect', (e) => {
    assertAppUiSender(e);
    return helixPairing.disconnect('vastra');
  });
  ipcMain.handle('helix:page-prefs', (e, prefs = {}) => {
    assertAppUiSender(e);
    if (typeof prefs.selectionToolbar === 'boolean') helixPagePrefs.selectionToolbar = prefs.selectionToolbar;
    if (typeof prefs.liveOverlay === 'boolean') helixPagePrefs.liveOverlay = prefs.liveOverlay;
    return { ...helixPagePrefs };
  });
  ipcMain.handle('helix:mcp-info', (e) => {
    assertAppUiSender(e);
    let scriptPath = '';
    let error = '';
    try { scriptPath = installMcpBridge(); }
    catch (err) { error = err.message || 'Could not prepare the MCP bridge.'; log('helix:mcp-info', err); }
    return { scriptPath, configPath: path.join(os.homedir(), '.vastra-agent.json'), error };
  });
  // Tab preloads ask once per selection whether to show the Helix toolbar.
  ipcMain.on('helix:selection-enabled', (e) => { e.returnValue = !!helixPagePrefs.selectionToolbar; });
  // A trusted click on the page toolbar asks the owning window's Helix to act
  // on the selected text. Helix only reads the text; it takes no page actions.
  ipcMain.on('helix:selection-action', (e, payload = {}) => {
    const action = String(payload.action || '');
    const text = String(payload.text || '').trim().slice(0, 12000);
    if (!HELIX_SELECTION_ACTIONS.has(action) || !text) return;
    const owner = windowForWebContents(e.sender);
    if (!owner) return;
    try {
      owner.webContents.send('helix:ask', { action, text, url: e.sender.getURL(), title: e.sender.getTitle() });
    } catch (err) { log('helix:selection-action', err); }
  });
  ipcMain.on('helix:overlay-stop', (e) => {
    const owner = windowForWebContents(e.sender);
    try { owner?.webContents.send('helix:stop-requested'); } catch {}
  });
  ipcMain.handle('agent:action', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentServer.handleAction(String(payload.command || ''), payload.args || {}, {
      source: 'renderer',
      approved: payload.approved === true,
      approvalId: payload.approvalId,
    });
  });
  ipcMain.handle('agent:observe', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentServer.handleObserve(payload.screenshot !== false, payload);
  });
  ipcMain.handle('agent:ai-get-config', (e) => {
    assertAppUiSender(e);
    return agentAi.getConfig();
  });
  ipcMain.handle('agent:ai-set-config', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentAi.setConfig(payload);
  });
  ipcMain.handle('agent:ai-complete', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentAi.complete(payload);
  });
  ipcMain.handle('agent:ai-test', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentAi.testConnection(payload);
  });
  ipcMain.handle('agent:live-start', (e, payload = {}) => {
    assertAppUiSender(e);
    return geminiLive.start(e.sender, payload);
  });
  ipcMain.handle('agent:live-stop', (e) => {
    assertAppUiSender(e);
    return geminiLive.close(e.sender);
  });
  ipcMain.on('agent:live-audio', (e, payload = {}) => {
    if (!isAppUiContents(e.sender)) return;
    geminiLive.sendAudio(e.sender, payload.data);
  });
  ipcMain.handle('agent:live-text', (e, payload = {}) => {
    assertAppUiSender(e);
    return geminiLive.sendText(e.sender, payload.text);
  });
  ipcMain.handle('agent:live-audio-end', (e) => {
    assertAppUiSender(e);
    return geminiLive.endAudio(e.sender);
  });
  ipcMain.handle('agent:live-tool-response', (e, payload = {}) => {
    assertAppUiSender(e);
    return geminiLive.toolResponse(e.sender, payload.responses);
  });
  ipcMain.handle('agent:get-capabilities', (e) => {
    assertAppUiSender(e);
    return agentServer.handleAction('agent.get_capabilities', {}, { source: 'renderer' });
  });
  ipcMain.handle('agent:get-approvals', (e) => {
    assertAppUiSender(e);
    return agentServer.getPendingApprovals();
  });
  ipcMain.handle('agent:controls-get', (e) => {
    assertAppUiSender(e);
    return agentControls.publicState();
  });
  ipcMain.handle('agent:controls-pause', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentControls.setPaused(!!payload.paused, payload.reason);
  });
  ipcMain.handle('agent:controls-site', (e, payload = {}) => {
    assertAppUiSender(e);
    agentControls.setPermission(payload.origin, payload.scope, payload.decision);
    return agentControls.publicState();
  });
  ipcMain.handle('agent:controls-site-reset', (e, payload = {}) => {
    assertAppUiSender(e);
    agentControls.resetSite(payload.origin);
    return agentControls.publicState();
  });
  ipcMain.handle('agent:resolve-approval', (e, payload = {}) => {
    assertAppUiSender(e);
    return agentServer.resolveApproval(payload.id, payload.decision);
  });

  // When the OS scheme changes (relevant in "system" mode), re-theme web pages.
  nativeTheme.on('updated', () => { try { applyWebThemeAll(); } catch (e) { log('nativeTheme updated', e); } });

  // ----- clipboard --------------------------------------------------------
  ipcMain.handle('clipboard:writeText', (e, payload = {}) => {
    assertAppUiSender(e);
    const text = typeof payload?.text === 'string' ? payload.text.slice(0, 1024 * 1024) : '';
    try { clipboard.writeText(text); return true; }
    catch (e) { log('clipboard:writeText', e); return false; }
  });
  ipcMain.handle('clipboard:clearText', (e, payload = {}) => {
    assertAppUiSender(e);
    const expected = typeof payload?.expected === 'string' ? payload.expected.slice(0, 4096) : null;
    if (expected == null) return false;
    try {
      if (clipboard.readText() !== expected) return false;
      clipboard.clear();
      return true;
    } catch (error) { log('clipboard:clearText', error); return false; }
  });

  // ----- prefs helpers ----------------------------------------------------
  ipcMain.handle('prefs:getDownloadsPath', () => app.getPath('downloads'));
  ipcMain.handle('prefs:pickDownloadsPath', async () => {
    if (!mainWindow) return null;
    const r = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose download folder',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: app.getPath('downloads'),
    });
    if (r.canceled || !r.filePaths?.[0]) return null;
    return r.filePaths[0];
  });
  ipcMain.handle('prefs:setLaunchAtLogin', (_e, { enabled }) => {
    try {
      app.setLoginItemSettings({ openAtLogin: !!enabled });
      return app.getLoginItemSettings().openAtLogin;
    } catch (e) { log('setLoginItemSettings', e); return false; }
  });
  ipcMain.handle('prefs:getLaunchAtLogin', () => {
    try { return app.getLoginItemSettings().openAtLogin; } catch { return false; }
  });

  // ----- window -----------------------------------------------------------
  ipcMain.handle('window:toggleFullscreen', (e) => {
    const w = winFromEvent(e);
    if (!w) return false;
    const next = !w.isFullScreen();
    w.__userFullscreen = next;
    w.setFullScreen(next);
    return next;
  });

  ipcMain.handle('default:status', async () => {
    await refreshUserChoice();
    return readStatus();
  });
  ipcMain.handle('default:setAsDefault', async () => {
    const before = readStatus();
    const registered = registerProtocolCandidates();
    await refreshUserChoice();
    const after = readStatus();
    // If we genuinely became default already (older Windows / dev), great.
    if (after.isHttp && after.isHttps) {
      return { ok: true, mode: 'silent', status: after };
    }
    // Otherwise open the OS settings pane so the user can pick Vastra.
    let opened = false;
    try {
      if (process.platform === 'win32') {
        await shell.openExternal('ms-settings:defaultapps');
        opened = true;
      } else if (process.platform === 'darwin') {
        // macOS shows its own dialog inside setAsDefaultProtocolClient.
        opened = registered;
      } else {
        // Linux: try xdg-mime so the user is guided to a settings GUI.
        opened = registered;
      }
    } catch (e) { log('openExternal default-apps failed', e); }
    return { ok: opened || registered, mode: opened ? 'os-settings' : 'registered', status: after, before };
  });
  ipcMain.handle('default:openSettings', async () => {
    try {
      if (process.platform === 'win32') {
        await shell.openExternal('ms-settings:defaultapps');
        return true;
      }
    } catch (e) { log('openSettings failed', e); }
    return false;
  });

  // Push status changes to the renderer on focus return + interval polling.
  // The user is most likely to flip the OS setting then come back to us.
  let lastStatus = readStatus();
  const broadcast = async () => {
    await refreshUserChoice();
    const s = readStatus();
    if (s.isHttp !== lastStatus.isHttp || s.isHttps !== lastStatus.isHttps || s.isMailto !== lastStatus.isMailto) {
      lastStatus = s;
      try { mainWindow?.webContents.send('default:status', s); } catch {}
      log('default browser status changed', s);
    }
  };
  app.on('browser-window-focus', () => { broadcast().catch((e) => log('broadcast', e)); });
  setInterval(() => { broadcast().catch((e) => log('broadcast', e)); }, 4000);
  // Prime the cache immediately so the first status() returns real data.
  refreshUserChoice().then(() => {
    lastStatus = readStatus();
    log('initial default-browser status', lastStatus);
  });
}

// Cache the user-choice ProgIds so polling doesn't spam reg.exe.
const userChoiceCache = { ts: 0, http: null, https: null, mailto: null };

function regQueryProgId(scheme) {
  return new Promise((resolve) => {
    const key = scheme === 'mailto'
      ? `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\mailto\\UserChoice`
      : `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\${scheme}\\UserChoice`;
    execFile('reg', ['query', key, '/v', 'ProgId'], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null);
      const m = /ProgId\s+REG_SZ\s+(\S+)/i.exec(stdout || '');
      resolve(m ? m[1] : null);
    });
  });
}

async function refreshUserChoice() {
  if (process.platform !== 'win32') return;
  const [http, https, mailto] = await Promise.all([
    regQueryProgId('http'),
    regQueryProgId('https'),
    regQueryProgId('mailto'),
  ]);
  userChoiceCache.http   = http;
  userChoiceCache.https  = https;
  userChoiceCache.mailto = mailto;
  userChoiceCache.ts     = Date.now();
}

// The ProgId Electron's setAsDefaultProtocolClient writes is derived from
// the executable's filename. For our Windows build that's `Vastra.exe`
// → ProgId roughly "VastraURL" — but the exact spelling varies by Electron
// version. Be permissive: any ProgId that mentions "vastra" is us.
function isVastraProgId(progId) {
  if (!progId) return false;
  return /vastra/i.test(progId);
}

// Chrome's discrete zoom stops. We work in zoomFactor (not zoomLevel) so the
// percentages map cleanly to what users expect (100%, 110%, 125%, …).
const ZOOM_FACTORS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

function tabIdForWebContents(wc) {
  if (!tabManager || !wc) return null;
  for (const [id, view] of tabManager.tabs.entries()) {
    if (view.webContents === wc) return id;
  }
  return null;
}
function nearestZoomIndex(factor) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < ZOOM_FACTORS.length; i++) {
    const d = Math.abs(ZOOM_FACTORS[i] - factor);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
function zoomPercent(id) {
  const v = viewForId(id);
  if (!v) return 100;
  try { return Math.round(v.webContents.getZoomFactor() * 100); } catch { return 100; }
}
function emitZoom(id) { emitToRenderer('zoom:level', { id, percent: zoomPercent(id) }); }

function setZoomFactor(id, factor) {
  const v = viewForId(id);
  if (!v) return 100;
  const f = Math.max(0.25, Math.min(5, factor));
  try { v.webContents.setZoomFactor(f); } catch (e) { log('setZoomFactor', e); }
  emitZoom(id);
  return Math.round(f * 100);
}
function stepZoom(id, dir) {
  const v = viewForId(id);
  if (!v) return 100;
  let cur = 1;
  try { cur = v.webContents.getZoomFactor(); } catch {}
  let idx = nearestZoomIndex(cur);
  if (dir > 0 && ZOOM_FACTORS[idx] <= cur + 1e-3) idx = Math.min(ZOOM_FACTORS.length - 1, idx + 1);
  else if (dir < 0 && ZOOM_FACTORS[idx] >= cur - 1e-3) idx = Math.max(0, idx - 1);
  return setZoomFactor(id, ZOOM_FACTORS[idx]);
}

// Forward find-in-page result events from the active tab's webContents
// to the renderer's FindBar overlay (matches, currentMatch, etc.).
function attachFindEventsTo(view) {
  view.webContents.on('found-in-page', (_e, result) => {
    const w = windowForWebContents(view.webContents) || mainWindow;
    try {
      w.webContents.send('find:result', {
        matches: result.matches,
        currentMatch: result.activeMatchOrdinal,
        finalUpdate: result.finalUpdate,
      });
    } catch { /* window gone */ }
  });
}

// Reserved browser shortcuts: when one of these is pressed while a web
// tab is focused, we steal the keystroke and ask the renderer to run the
// matching handler. Everything else (Ctrl+A, Ctrl+C, etc.) reaches the
// page normally. Combos use the same string format as the renderer's
// ShortcutsProvider so handlers stay in one place.
const RESERVED_SHORTCUTS = new Set([
  'mod+t', 'mod+n', 'mod+shift+n', 'mod+w', 'mod+shift+t', 'mod+tab', 'mod+shift+tab',
  'mod+digit1', 'mod+digit2', 'mod+digit3', 'mod+digit4',
  'mod+digit5', 'mod+digit6', 'mod+digit7', 'mod+digit8',
  'alt+arrowleft', 'alt+arrowright',
  'mod+l', 'mod+r', 'f5',
  'mod+k', 'mod+f', 'mod+p', 'mod+s',
  'mod+shift+delete', 'mod+shift+a', 'alt+shift+i',
  'mod++', 'mod+-', 'mod+0',
  'mod+h', 'mod+j', 'mod+d',
  'mod+b', 'mod+shift+e', 'mod+alt+c', 'f11', 'escape',
  'alt+a', 'alt+s', 'alt+e', 'alt+k', 'alt+c', 'alt+n', 'alt+r', 'mod+shift+p',
  'alt+digit1', 'alt+digit2', 'alt+digit3', 'alt+digit4', 'alt+digit5', 'alt+digit6',
  'mod+shift+i', 'mod+shift+j', 'mod+shift+c', 'f12',
]);

const FOCUS_UI_COMBOS = new Set(['mod+f', 'mod+l', 'mod+k', 'mod+t', 'mod+shift+a', 'f6', 'alt+c', 'alt+n', 'mod+shift+p']);

function buildComboFromInput(input) {
  const parts = [];
  if (input.control || input.meta) parts.push('mod');
  if (input.alt)   parts.push('alt');
  if (input.shift) parts.push('shift');
  let key = (input.key || '').toLowerCase();
  if (key.length === 1 && key >= '1' && key <= '9') key = `digit${key}`;
  if (key === '=' || key === 'plus') key = '+';
  // Electron reports 'F5', 'Escape', 'ArrowLeft' for special keys — lowercase
  // matches the renderer's normalizer.
  parts.push(key);
  return parts.join('+');
}

function forwardShortcutsFrom(wc) {
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const combo = buildComboFromInput(input);
    if (RESERVED_SHORTCUTS.has(combo)) {
      event.preventDefault();
      const owner = windowForWebContents(wc) || mainWindow;
      // Shortcuts that open a text field in the browser UI (find, address
      // bar, command palette…) must move keyboard focus out of the page,
      // or typing keeps going into the website.
      if (FOCUS_UI_COMBOS.has(combo)) {
        try { owner?.webContents.focus(); } catch { /* window gone */ }
      }
      try { owner?.webContents.send('shortcut:fired', { combo }); }
      catch (error) { log('shortcut forward failed', combo, error); }
    }
  });
}

// Right-click context menu for web pages. Mirrors Chrome's most useful
// items while staying inside Vastra's flow: links open in new tabs,
// "Search …" routes through our active search engine, etc.
function attachContextMenuTo(wc) {
  wc.on('context-menu', (_e, params) => {
    const sel = (params.selectionText || '').trim();
    const linkUrl = params.linkURL;
    const isLink = !!linkUrl;
    const isImage = !!params.srcURL && params.mediaType === 'image';

    // Route "open in new tab" to the window that actually owns this tab.
    const emitOpen = (url) => {
      const w = windowForWebContents(wc) || mainWindow;
      try { w.webContents.send('tab:open-request', { url }); } catch { /* window gone */ }
    };

    const items = [];

    // Link-specific section
    // Which tab (id) owns this page — for Glance / split requests.
    const ownerWin = windowForWebContents(wc) || mainWindow;
    const sourceId = (() => {
      for (const [id, view] of ownerWin?.__tabManager?.tabs || []) if (view.webContents === wc) return id;
      return null;
    })();
    const isHttpLink = isLink && /^https?:\/\//i.test(linkUrl);
    if (isLink) {
      items.push(
        { label: 'Open link in new tab', click: () => emitOpen(linkUrl) },
        ...(isHttpLink && sourceId ? [
          { label: 'Open link in Glance', click: () => { try { ownerWin.webContents.send('tab:glance-request', { id: sourceId, url: linkUrl }); } catch {} } },
          { label: 'Open link in split view', click: () => { try { ownerWin.webContents.send('tab:split-request', { id: sourceId, url: linkUrl }); } catch {} } },
        ] : []),
        { label: 'Copy link address',    click: () => clipboard.writeText(linkUrl) },
        { type: 'separator' },
      );
    }

    // Video: Picture in picture (Chrome puts it on the video's own menu).
    if (params.mediaType === 'video' && sourceId) {
      items.push(
        { label: 'Picture in picture', click: () => { ownerWin?.__tabManager?.pictureInPicture(sourceId); } },
        { type: 'separator' },
      );
    }

    // Image-specific section
    if (isImage) {
      items.push(
        { label: 'Open image in new tab', click: () => emitOpen(params.srcURL) },
        { label: 'Copy image address',    click: () => clipboard.writeText(params.srcURL) },
        { label: 'Save image as…',        click: () => wc.downloadURL(params.srcURL) },
        { type: 'separator' },
      );
    }

    // Editable / selection-aware actions
    if (params.isEditable) {
      items.push(
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' },  { role: 'copy' }, { role: 'paste' },
        { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' },
        { type: 'separator' },
      );
    } else if (sel) {
      const askHelix = (action) => {
        const w = windowForWebContents(wc) || mainWindow;
        try { w.webContents.send('helix:ask', { action, text: sel.slice(0, 12000), url: wc.getURL(), title: wc.getTitle() }); } catch { /* window gone */ }
      };
      items.push(
        { role: 'copy' },
        { label: `Search "${sel.length > 32 ? sel.slice(0, 30) + '…' : sel}" with Google`,
          click: () => emitOpen(`https://www.google.com/search?q=${encodeURIComponent(sel)}`) },
        { type: 'separator' },
        { label: 'Explain with AI',   click: () => askHelix('explain') },
        { label: 'Summarise with AI', click: () => askHelix('summarize') },
        { label: 'Draft a reply with AI', click: () => askHelix('reply') },
        { label: 'Compare AI answers…', click: () => askHelix('compare') },
        { label: 'Add to notes', click: () => askHelix('note') },
        { type: 'separator' },
      );
    } else if (!isLink && !isImage && params.mediaType !== 'video' && /^https?:/i.test(wc.getURL())) {
      // Nothing selected on a normal page: ask AI about the whole page.
      const pageAction = (action) => { try { ownerWin.webContents.send('ai:page-action', { id: sourceId, action }); } catch {} };
      items.push(
        { label: 'Summarise this page with AI', click: () => pageAction('summarize') },
        { label: 'Explain this page simply', click: () => pageAction('explain') },
        { type: 'separator' },
      );
    }

    // Page navigation
    items.push(
      { label: 'Back',    enabled: wc.navigationHistory.canGoBack(),    accelerator: 'Alt+Left',  click: () => wc.navigationHistory.goBack() },
      { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), accelerator: 'Alt+Right', click: () => wc.navigationHistory.goForward() },
      { label: 'Reload',  accelerator: 'CmdOrCtrl+R', click: () => wc.reload() },
      { type: 'separator' },
    );

    // Page-level actions
    items.push(
      { label: 'Save as…', accelerator: 'CmdOrCtrl+S', click: () => wc.downloadURL(wc.getURL()) },
      { label: 'Print…',   accelerator: 'CmdOrCtrl+P', click: () => wc.print() },
      { type: 'separator' },
      { label: 'View page source', accelerator: 'CmdOrCtrl+U', click: () => emitOpen('view-source:' + wc.getURL()) },
      { label: 'Inspect',          accelerator: 'CmdOrCtrl+Shift+I',
        click: () => {
          const ref = tabRefForWebContents(wc);
          if (ref) { ref.manager.inspectAt(ref.id, params.x, params.y); return; }
          // Not a tab (e.g. a sign-in popup): fall back to a DevTools window.
          try { if (wc.debugger.isAttached()) wc.debugger.detach(); } catch {}
          try { wc.inspectElement(params.x, params.y); }
          catch { try { wc.openDevTools({ mode: 'detach' }); } catch {} }
        } },
    );

    try {
      Menu.buildFromTemplate(items).popup();   // pops on the focused window
    } catch (e) { log('context menu popup failed', e); }
  });
}

function readStatus() {
  if (process.platform !== 'win32') {
    // macOS / Linux: trust Electron's API (it goes through OS-native checks).
    try {
      return {
        isHttp:   app.isDefaultProtocolClient('http'),
        isHttps:  app.isDefaultProtocolClient('https'),
        isMailto: app.isDefaultProtocolClient('mailto'),
        platform: process.platform,
        source:   'electron-api',
      };
    } catch (e) {
      log('readStatus(non-win) failed', e);
      return { isHttp: false, isHttps: false, isMailto: false, platform: process.platform };
    }
  }
  // Windows: derive from the cached UserChoice registry read. The cache is
  // refreshed on focus + interval (see `broadcast` below).
  return {
    isHttp:   isVastraProgId(userChoiceCache.http),
    isHttps:  isVastraProgId(userChoiceCache.https),
    isMailto: isVastraProgId(userChoiceCache.mailto),
    platform: process.platform,
    source:   'win-userchoice',
    progId:   userChoiceCache.http,
  };
}

function registerProtocolCandidates() {
  try {
    const schemes = ['http', 'https', 'mailto', 'ftp'];
    let allOk = true;
    for (const s of schemes) {
      const ok = app.setAsDefaultProtocolClient(s);
      if (!ok) allOk = false;
    }
    // On Windows, also write the modern Capabilities registry so Vastra
    // appears in `ms-settings:defaultapps` under "Web browser". Without
    // these keys, the Default Apps picker simply doesn't list us.
    if (process.platform === 'win32') {
      registerWindowsCapabilities().catch((e) => log('capabilities write failed', e));
    }
    return allOk;
  } catch (e) {
    log('registerProtocolCandidates failed', e);
    return false;
  }
}

function regAdd(key, valueName, type, data) {
  return new Promise((resolve) => {
    const args = ['add', key, '/f'];
    if (valueName === '@') args.push('/ve');
    else if (valueName) args.push('/v', valueName);
    if (type) args.push('/t', type);
    if (data !== undefined && data !== null) args.push('/d', data);
    execFile('reg', args, { windowsHide: true }, (err) => {
      if (err) log('reg add failed', key, valueName, err.message);
      resolve(!err);
    });
  });
}

// Write the Capabilities registry tree so Vastra appears in Windows 11's
// Default Apps picker as a real candidate for "Web browser".
//
// All keys go under HKCU (no admin required). Keys written:
//   HKCU\Software\Vastra
//     (default)                        = "Vastra"
//   HKCU\Software\Vastra\Capabilities
//     ApplicationName                  = "Vastra"
//     ApplicationDescription           = "Calm, productivity-first browser"
//   HKCU\Software\Vastra\Capabilities\URLAssociations
//     http   = VastraHTML
//     https  = VastraHTML
//     mailto = VastraHTML
//   HKCU\Software\Vastra\Capabilities\FileAssociations
//     .htm   = VastraHTML
//     .html  = VastraHTML
//     .pdf   = VastraHTML
//     .svg   = VastraHTML
//     .webp  = VastraHTML
//     .shtml = VastraHTML
//     .mhtml = VastraHTML
//   HKCU\Software\Classes\VastraHTML
//     (default)                        = "Vastra HTML Document"
//   HKCU\Software\Classes\VastraHTML\Application
//     ApplicationName                  = "Vastra"
//     ApplicationIcon                  = "<exe>,0"
//     ApplicationDescription           = "Calm, productivity-first browser"
//   HKCU\Software\Classes\VastraHTML\DefaultIcon
//     (default)                        = "<exe>,0"
//   HKCU\Software\Classes\VastraHTML\shell\open\command
//     (default)                        = "<exe>" "%1"
//   HKCU\Software\RegisteredApplications
//     Vastra                           = Software\Vastra\Capabilities
async function registerWindowsCapabilities() {
  const exe = process.execPath;
  const cmd = `"${exe}" "%1"`;
  const iconRef = `"${exe}",0`;

  await regAdd('HKCU\\Software\\Vastra', '@', 'REG_SZ', 'Vastra');
  await regAdd('HKCU\\Software\\Vastra\\Capabilities', 'ApplicationName', 'REG_SZ', 'Vastra');
  await regAdd('HKCU\\Software\\Vastra\\Capabilities', 'ApplicationDescription', 'REG_SZ',
               'Calm, productivity-first browser');

  // URL protocols
  for (const scheme of ['http', 'https', 'mailto']) {
    await regAdd('HKCU\\Software\\Vastra\\Capabilities\\URLAssociations',
                 scheme, 'REG_SZ', 'VastraHTML');
  }
  // File types
  for (const ext of ['.htm', '.html', '.shtml', '.mhtml', '.svg', '.webp', '.pdf']) {
    await regAdd('HKCU\\Software\\Vastra\\Capabilities\\FileAssociations',
                 ext, 'REG_SZ', 'VastraHTML');
  }

  // ProgId Vastra owns.
  await regAdd('HKCU\\Software\\Classes\\VastraHTML', '@', 'REG_SZ', 'Vastra HTML Document');
  await regAdd('HKCU\\Software\\Classes\\VastraHTML\\Application', 'ApplicationName', 'REG_SZ', 'Vastra');
  await regAdd('HKCU\\Software\\Classes\\VastraHTML\\Application', 'ApplicationIcon', 'REG_SZ', iconRef);
  await regAdd('HKCU\\Software\\Classes\\VastraHTML\\Application', 'ApplicationDescription', 'REG_SZ',
               'Calm, productivity-first browser');
  await regAdd('HKCU\\Software\\Classes\\VastraHTML\\DefaultIcon', '@', 'REG_SZ', iconRef);
  await regAdd('HKCU\\Software\\Classes\\VastraHTML\\shell\\open\\command', '@', 'REG_SZ', cmd);

  // Surface in Windows' RegisteredApplications.
  await regAdd('HKCU\\Software\\RegisteredApplications', 'Vastra', 'REG_SZ',
               'Software\\Vastra\\Capabilities');

  log('Windows Capabilities registered for', exe);
}

// ---------- single-instance --------------------------------------------
// Ensures double-clicking the exe twice focuses the existing window
// instead of spawning a ghost process.
if (!allowMultipleInstances && !app.requestSingleInstanceLock()) {
  log('another instance is running — quitting');
  app.quit();
} else {
  crashGuard.begin();
  app.on('second-instance', (_event, argv) => {
    if (helixPairing.handleArgs(argv)) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show(); mainWindow.focus();
      } else createWindow();
      return;
    }
    const siteApp = parseSiteAppArgs(argv);
    if (siteApp) {
      try { createSiteAppWindow(siteApp.url, siteApp.title); } catch (error) { log('second-instance site app', error); }
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    } else {
      createWindow();
    }
  });

  app.whenReady().then(async () => {
    try {
      // Serve renderer assets over `app://` so the production build's
      // <script type="module" crossorigin> tags actually execute.
      const distRoot = resolveDistRoot();
      if (distRoot) {
        protocol.handle('app', (request) => {
          try {
            const url = new URL(request.url);
            // `app://./index.html` → host="", pathname="/index.html"
            // also tolerate `app://app/...` or `app://index.html`
            let rel = decodeURIComponent(url.pathname || '');
            if (!rel || rel === '/') rel = '/index.html';
            rel = rel.replace(/^\/+/, '');
            const filePath = path.join(distRoot, rel);
            // prevent escaping dist root
            if (!filePath.startsWith(distRoot)) {
              log('!! refused to serve outside distRoot', filePath);
              return new Response('forbidden', { status: 403 });
            }
            return net.fetch(pathToFileURL(filePath).toString());
          } catch (err) {
            log('!! app:// handler error', err);
            return new Response('error', { status: 500 });
          }
        });
        log('app:// protocol handler bound to', distRoot);
      } else if (!IS_DEV) {
        log('!! no distRoot in production — renderer will fail to load');
      }

      registerIpc();
      startCountersEmitter();
      // Register Vastra as a candidate protocol client on every boot — this
      // is what makes Vastra show up in Windows' "Default apps → Web browser"
      // picker. Idempotent: writing the same registry keys again is a no-op.
      try {
        const ok = registerProtocolCandidates();
        log('registered protocol candidates ok=' + ok);
      } catch (e) { log('register at boot failed', e); }

      // Tune BOTH the default session and the persistent 'persist:vastra'
      // partition (where all normal web tabs — and their logins — actually
      // live): clean Chrome UA, faster fetches, the real download manager, and
      // the DNT/GPC privacy header. Idempotent.
      try { tuneSession(session.defaultSession); } catch (e) { log('tuneSession default failed', e); }
      try { tuneSession(persistSession()); log('persist session tuned'); } catch (e) { log('tuneSession persist failed', e); }

      // Permissions: our own UI (mic dictation) is always allowed; web tabs
      // get the common browser permissions so sites work normally.
      try { configurePermissions(session.defaultSession); } catch (e) { log('configurePermissions default failed', e); }
      try { configurePermissions(persistSession()); log('permissions configured'); } catch (e) { log('configurePermissions persist failed', e); }

      if (SAFE_MODE) log('[SafeMode] extensions not loaded');
      else await extensionManager.restore();
      crashGuard.start();

      // An approved Helix pairing is durable. Resume it before the renderer
      // paints; no second consent popup is needed until either side disconnects.
      helixPairing.resume();
      helixPairing.handleArgs(process.argv);

      const enableAgent = process.argv.includes('--enable-agent-api') || process.env.VASTRA_AGENT_API_ENABLED === '1';
      if (enableAgent) {
        agentApiEnabled = true;
        const crypto = require('node:crypto');
        const portArg = process.argv.find((value) => value.startsWith('--agent-api-port='));
        const tokenArg = process.argv.find((value) => value.startsWith('--agent-api-token='));
        const port = Number(portArg?.slice('--agent-api-port='.length) || process.env.VASTRA_AGENT_API_PORT) || 9090;
        const token = tokenArg?.slice('--agent-api-token='.length) || process.env.VASTRA_AGENT_API_TOKEN || crypto.randomUUID();
        forcedAgentConfig = { port, token };
        log(`[CLI]: Forcing Vastra Agent API server to start on port ${port}...`);
        if (agentServer) {
          agentServer.configure({ enabled: true, port, token });
        }
      }

      const siteApp = parseSiteAppArgs(process.argv);
      if (siteApp) createSiteAppWindow(siteApp.url, siteApp.title);
      else createWindow();

      try {
        helixBridge = startHelixBridge(agentServer);
      } catch (bridgeErr) {
        log('Failed to start Helix Bridge:', bridgeErr);
      }

      extensionManager.scheduleUpdates();
      updater.start();
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
      });
    } catch (e) {
      log('!! boot threw', e);
      try { dialog.showErrorBox('Vastra crashed during startup', `${e.message}\n\nLog: ${getLogFile()}`); } catch {}
    }
  }).catch((e) => log('!! whenReady rejected', e));
}

// ---------- session persistence (fixes "logged out on restart") ------------
// Chromium writes cookies AND DOM storage (localStorage/IndexedDB) to disk
// LAZILY. Many sites — Discord especially — keep their auth token in
// localStorage, which only commits when its renderer shuts down gracefully or
// the storage thread is told to flush. If we hard-kill the process first, the
// token is lost → "Please log in again". Fix: ask each tab's renderer (via the
// devtools/CDP `Storage` + `Page` domains) to flush, flush cookie stores, and
// on quit close the web views GRACEFULLY before exiting.

function eachWebView(fn) {
  for (const w of BrowserWindow.getAllWindows()) {
    const m = w.__tabManager;
    if (!m) continue;
    for (const v of m.tabs.values()) { try { fn(v); } catch {} }
  }
}

// Flush EVERYTHING to disk: cookies AND DOM storage (localStorage / IndexedDB).
// `session.flushStorageData()` is the key call — it commits localStorage, which
// is where Discord (and many sites) keep their auth token. We were only
// flushing cookies before, so the token was lost on quit → logged out.
function flushAll() {
  const sessions = [];
  try { sessions.push(session.defaultSession); } catch {}
  try { const p = session.fromPartition(NORMAL_PARTITION); if (p) sessions.push(p); } catch {}
  // include any per-tab sessions too (defensive)
  eachWebView((v) => { try { const s = v.webContents.session; if (s && !sessions.includes(s)) sessions.push(s); } catch {} });
  for (const ses of sessions) {
    try { ses.cookies.flushStore?.(); } catch {}
    try { ses.flushStorageData?.(); } catch {}   // ← commits localStorage/IndexedDB
  }
}

// Periodic flush so even a hard kill loses at most ~15s of session state.
setInterval(() => { try { flushAll(); } catch {} }, 15000);

app.on('widevine-ready', (version) => {
  log('Widevine CDM is ready', { version });
});
app.on('widevine-error', (err) => {
  log('Widevine CDM failed to load', err);
});

function compactSqliteDatabases() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const uPath = app.getPath('userData');
    const targets = [
      'History',
      'Cookies',
      'Web Data',
      'Favicons',
      'Network Action Predictor',
      'Trust Tokens',
      'Login Data',
      path.join('Default', 'History'),
      path.join('Default', 'Cookies'),
      path.join('Default', 'Web Data'),
      path.join('Default', 'Favicons'),
      path.join('Default', 'Network Action Predictor'),
      path.join('Default', 'Trust Tokens'),
      path.join('Default', 'Login Data')
    ];
    for (const relative of targets) {
      const fullPath = path.join(uPath, relative);
      if (fs.existsSync(fullPath)) {
        try {
          const db = new DatabaseSync(fullPath);
          db.exec('VACUUM;');
          db.close();
        } catch (dbErr) {
          // Locked db, ignore
        }
      }
    }
  } catch (err) {
    log('SQLite compacting failed', err);
  }
}

function startHelixBridge(agentServer) {
  let ws = null;
  let retryTimer = null;
  
  async function scanAndConnect() {
    for (const port of [8000, 8001, 8002, 8003, 8004, 8005]) {
      try {
        const helloUrl = `http://127.0.0.1:${port}/api/ext/hello`;
        const res = await net.fetch(helloUrl);
        if (res.ok) {
          const data = await res.json();
          if (data && data.pin) {
            log(`[Helix Bridge] Found Helix agent on port ${port}. Connecting...`);
            connectToWs(port, data.pin);
            return;
          }
        }
      } catch (e) {
        // Skip silently
      }
    }
    retryTimer = setTimeout(scanAndConnect, 10000);
  }
  
  function connectToWs(port, pin) {
    const url = `ws://127.0.0.1:${port}/api/ext/ws?pin=${encodeURIComponent(pin)}`;
    try {
      ws = new WebSocket(url);
      
      ws.onopen = () => {
        log(`[Helix Bridge] Connected to Helix server on port ${port}`);
        try {
          ws.send(JSON.stringify({ type: "hello", data: { version: "1.1.0" } }));
        } catch (e) {}
      };
      
      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ping") {
            try { ws.send(JSON.stringify({ type: "pong" })); } catch {}
          } else if (msg.type === "call") {
            log(`[Helix Bridge] Received call: ${msg.name}`, msg.params);
            let result = { ok: false };
            try {
              if (msg.name === "open") {
                const url = msg.params?.url;
                const r = await agentServer.handleAction('tab.create', { url });
                result = { ok: r.ok !== false, url, lane: msg.params?.lane };
              } else if (msg.name === "click") {
                const r = await agentServer.handleAction('interaction.click', { 
                  selector: msg.params?.selector, 
                  elementId: msg.params?.ref 
                });
                result = { ok: r.ok !== false };
              } else if (msg.name === "type") {
                const r = await agentServer.handleAction('interaction.type', {
                  selector: msg.params?.selector,
                  elementId: msg.params?.ref,
                  text: msg.params?.text
                });
                result = { ok: r.ok !== false };
              } else if (msg.name === "screenshot") {
                const mainWin = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && !w.__incognitoOnly) || BrowserWindow.getAllWindows()[0];
                if (mainWin) {
                  const image = await mainWin.capturePage();
                  const base64 = image.toPNG().toString('base64');
                  result = { ok: true, data: base64 };
                } else {
                  result = { ok: false, error: "No window" };
                }
              } else if (msg.name === "tabs") {
                const list = await agentServer.handleAction('tab.list', {});
                result = { ok: true, list };
              } else if (msg.name === "close") {
                const r = await agentServer.handleAction('tab.close', { id: msg.params?.id });
                result = { ok: r.ok !== false };
              } else {
                const r = await agentServer.handleAction(msg.name, msg.params || {});
                result = { ok: r.ok !== false, result: r };
              }
            } catch (err) {
              result = { ok: false, error: err.message };
            }
            try {
              ws.send(JSON.stringify({
                type: "result",
                rid: msg.rid,
                data: result
              }));
            } catch (e) {}
          }
        } catch (e) {
          log('[Helix Bridge] Message handling error:', e);
        }
      };
      
      ws.onclose = () => {
        log('[Helix Bridge] Connection closed. Retrying...');
        cleanup();
        retryTimer = setTimeout(scanAndConnect, 5000);
      };
      
      ws.onerror = (err) => {
        log('[Helix Bridge] WebSocket error:', err.message);
        try { ws.close(); } catch {}
      };
    } catch (e) {
      log('[Helix Bridge] WebSocket initialization failed:', e);
      retryTimer = setTimeout(scanAndConnect, 5000);
    }
  }
  
  function cleanup() {
    if (ws) {
      try { ws.close(); } catch {}
      ws = null;
    }
    clearTimeout(retryTimer);
  }
  
  scanAndConnect();
  return { cleanup };
}

let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  // Hold the quit, force a full storage flush (cookies + localStorage), then
  // exit once it's had a beat to land on disk — so logins survive the restart.
  e.preventDefault();
  quitting = true;
  try { crashGuard.markCleanExit(); } catch {}
  try { flushAll(); } catch {}
  if (agentServer) {
    try { agentServer.stop(); } catch {}
  }
  try { geminiLive.closeAll(); } catch {}
  try { googleOAuth.close(); } catch {}
  if (helixBridge) {
    try { helixBridge.cleanup(); } catch {}
  }
  try { compactSqliteDatabases(); } catch {}
  setTimeout(() => app.exit(0), 500);
});

app.on('window-all-closed', () => {
  try { flushAll(); } catch {}
  if (process.platform !== 'darwin') app.quit();
});
