'use strict';

// Vastra updater — a thin, testable wrapper around electron-updater.
//
// Why electron-updater and not the old "hot update" zip:
//   • the whole app (main, preloads, renderer) updates together, so they can
//     never drift apart;
//   • `latest.yml` carries a SHA-512 the updater verifies, and on Windows a
//     signed installer's publisher is checked before anything runs;
//   • NSIS `.blockmap` files make downloads differential (a few MB).
//
// Release feed layout (generic provider), e.g. https://<site>/releases/:
//   latest.yml / beta.yml       — written by electron-builder
//   Vastra-Setup-x.y.z.exe(.blockmap)
//   policy.json                 — { minimumVersion, flags: { … } } (optional)

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_FEED = 'https://vastra.vyomagroup.online/releases';
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const FIRST_CHECK_DELAY_MS = 12 * 1000;
const NAG_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
const CHANNELS = new Set(['latest', 'beta']);

function parseVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(value || '').trim());
  if (!match) return null;
  return { parts: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] || '' };
}

// Semver precedence for the subset we publish (x.y.z with optional -pre).
function compareVersions(a, b) {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] > pb.parts[i] ? 1 : -1;
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;   // 1.0.0 > 1.0.0-beta.1
  if (!pb.pre) return -1;
  return pa.pre > pb.pre ? 1 : -1;
}

// Policy is remote, so treat every field as untrusted input.
function sanitizePolicy(raw) {
  const policy = { minimumVersion: null, flags: {} };
  if (!raw || typeof raw !== 'object') return policy;
  if (parseVersion(raw.minimumVersion)) policy.minimumVersion = String(raw.minimumVersion);
  if (raw.flags && typeof raw.flags === 'object') {
    for (const [key, value] of Object.entries(raw.flags)) {
      if (/^[a-zA-Z][\w-]{0,40}$/.test(key) && typeof value === 'boolean') policy.flags[key] = value;
    }
  }
  return policy;
}

function releaseNotesText(notes) {
  if (!notes) return '';
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) return notes.map((n) => n?.note || '').filter(Boolean).join('\n\n');
  return '';
}

// The pre-1.10 updater unpacked renderer/preload code into userData and
// loaded it from there. Remove it so nothing outside the signed bundle runs.
function removeLegacyHotUpdates(userData, log = () => {}) {
  let removed = false;
  for (const target of [path.join(userData, 'active-update.json'), path.join(userData, 'updates')]) {
    try {
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
        removed = true;
      }
    } catch (err) { log('[Updater] legacy cleanup failed', target, err); }
  }
  return removed;
}

function createUpdater({ app, autoUpdater, fetchJson, emit = () => {}, log = () => {}, feedUrl = DEFAULT_FEED, now = () => Date.now(), enabled }) {
  const userData = app.getPath('userData');
  const prefsPath = path.join(userData, 'updater.json');
  const currentVersion = app.getVersion();
  const isEnabled = enabled ?? (app.isPackaged && !!autoUpdater);

  let prefs = readPrefs();
  let policy = sanitizePolicy(prefs.cachedPolicy);
  let timer = null;
  let state = {
    status: isEnabled ? 'idle' : 'unsupported',
    currentVersion,
    channel: prefs.channel,
    autoDownload: prefs.autoDownload,
    lastChecked: prefs.lastChecked || null,
    available: null,          // { version, releaseNotes, releaseDate }
    progress: null,           // { percent, transferred, total, bytesPerSecond }
    readySince: null,
    required: false,
    error: null,
    justUpdated: null,        // { from, to } on the first launch after an update
  };

  function readPrefs() {
    let value = {};
    try { value = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) || {}; } catch { /* first run */ }
    return {
      channel: CHANNELS.has(value.channel) ? value.channel : 'latest',
      autoDownload: value.autoDownload !== false,
      lastChecked: typeof value.lastChecked === 'number' ? value.lastChecked : null,
      lastRunVersion: typeof value.lastRunVersion === 'string' ? value.lastRunVersion : null,
      cachedPolicy: value.cachedPolicy || null,
    };
  }
  function writePrefs() {
    try {
      fs.mkdirSync(userData, { recursive: true });
      const tmp = `${prefsPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ schemaVersion: 1, ...prefs }, null, 2));
      fs.renameSync(tmp, prefsPath);
    } catch (err) { log('[Updater] could not save prefs', err); }
  }

  function setState(patch) {
    state = { ...state, ...patch };
    state.required = !!(policy.minimumVersion && compareVersions(currentVersion, policy.minimumVersion) < 0);
    state.stale = !!(state.readySince && now() - state.readySince > NAG_AFTER_MS);
    emit('updates:state', getState());
  }
  function getState() { return { ...state, flags: { ...policy.flags } }; }
  function getFlag(name) { return policy.flags[name] === true; }

  function configureAutoUpdater() {
    if (!autoUpdater) return;
    autoUpdater.autoDownload = prefs.autoDownload;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = prefs.channel === 'beta';
    autoUpdater.channel = prefs.channel;
    autoUpdater.allowDowngrade = false;
    autoUpdater.logger = { info: (m) => log('[Updater]', m), warn: (m) => log('[Updater] warn', m), error: (m) => log('[Updater] error', m), debug: () => {} };
  }

  function wireEvents() {
    if (!autoUpdater) return;
    autoUpdater.on('checking-for-update', () => setState({ status: 'checking', error: null }));
    autoUpdater.on('update-not-available', () => setState({ status: 'up-to-date', available: null }));
    autoUpdater.on('update-available', (info) => setState({
      status: prefs.autoDownload ? 'downloading' : 'available',
      available: { version: info?.version, releaseNotes: releaseNotesText(info?.releaseNotes), releaseDate: info?.releaseDate || null },
      progress: null,
    }));
    autoUpdater.on('download-progress', (p) => setState({
      status: 'downloading',
      progress: { percent: Math.round(p?.percent || 0), transferred: p?.transferred || 0, total: p?.total || 0, bytesPerSecond: p?.bytesPerSecond || 0 },
    }));
    autoUpdater.on('update-downloaded', (info) => setState({
      status: 'ready',
      readySince: state.readySince || now(),
      progress: null,
      available: { ...(state.available || {}), version: info?.version || state.available?.version, releaseNotes: releaseNotesText(info?.releaseNotes) || state.available?.releaseNotes || '' },
    }));
    autoUpdater.on('error', (err) => {
      log('[Updater] error', err);
      setState({ status: 'error', error: friendlyError(err) });
    });
  }

  function friendlyError(err) {
    const msg = String(err?.message || err || '');
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_/i.test(msg)) return 'Could not reach the update server. Check your connection.';
    if (/sha512|checksum/i.test(msg)) return 'The downloaded update failed its integrity check and was discarded.';
    if (/signature|publisher/i.test(msg)) return 'The update was not signed by Vastra and was blocked.';
    if (/404/.test(msg)) return 'No update information was found for this channel.';
    return 'The update could not be completed.';
  }

  async function refreshPolicy() {
    if (!fetchJson) return;
    try {
      const raw = await fetchJson(`${feedUrl.replace(/\/+$/, '')}/policy.json`);
      policy = sanitizePolicy(raw);
      prefs.cachedPolicy = policy;
      writePrefs();
    } catch (err) {
      log('[Updater] policy unavailable, keeping cached copy', err?.message || err);
    }
  }

  async function check({ manual = false } = {}) {
    await refreshPolicy();
    prefs.lastChecked = now();
    writePrefs();
    if (!isEnabled) {
      setState({ lastChecked: prefs.lastChecked, status: 'unsupported', error: manual ? 'Updates are only available in the installed app.' : null });
      return getState();
    }
    if (state.status === 'downloading' || state.status === 'ready') {
      setState({ lastChecked: prefs.lastChecked });
      return getState();
    }
    setState({ lastChecked: prefs.lastChecked });
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      setState({ status: 'error', error: friendlyError(err) });
    }
    return getState();
  }

  async function download() {
    if (!isEnabled || state.status !== 'available') return getState();
    setState({ status: 'downloading', progress: { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 } });
    try { await autoUpdater.downloadUpdate(); }
    catch (err) { setState({ status: 'error', error: friendlyError(err) }); }
    return getState();
  }

  function install() {
    if (!isEnabled || state.status !== 'ready') return false;
    // isSilent=false shows the NSIS progress window; forceRunAfter relaunches.
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  }

  function setPrefs(next = {}) {
    if (CHANNELS.has(next.channel)) prefs.channel = next.channel;
    if (typeof next.autoDownload === 'boolean') prefs.autoDownload = next.autoDownload;
    writePrefs();
    configureAutoUpdater();
    setState({ channel: prefs.channel, autoDownload: prefs.autoDownload });
    return getState();
  }

  function acknowledgeJustUpdated() { setState({ justUpdated: null }); }

  function start() {
    if (removeLegacyHotUpdates(userData, log)) log('[Updater] removed legacy hot-update files');
    if (prefs.lastRunVersion && compareVersions(currentVersion, prefs.lastRunVersion) > 0) {
      state.justUpdated = { from: prefs.lastRunVersion, to: currentVersion };
    }
    prefs.lastRunVersion = currentVersion;
    writePrefs();
    configureAutoUpdater();
    wireEvents();
    setState({});
    if (!isEnabled) return;
    const first = setTimeout(() => check().catch(() => {}), FIRST_CHECK_DELAY_MS);
    timer = setInterval(() => check().catch(() => {}), CHECK_INTERVAL_MS);
    first.unref?.(); timer.unref?.();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  return { start, stop, check, download, install, setPrefs, getState, getFlag, acknowledgeJustUpdated };
}

module.exports = { createUpdater, compareVersions, sanitizePolicy, removeLegacyHotUpdates, releaseNotesText, DEFAULT_FEED };
