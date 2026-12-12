'use strict';

// Import bookmarks and history from Chromium-family browsers on this machine
// (Chrome, Edge, Brave, Vivaldi, Opera). Read-only: the source profile is
// never written, and History is read from a temporary copy because the
// browser keeps it locked while running.
//
// Passwords are deliberately not imported: Chrome encrypts them with an
// app-bound key no other application can (or should) unwrap. Users export a
// CSV from the source browser and use Passwords → Import instead.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_HISTORY = 1000;
const HISTORY_DAYS = 90;
const MAX_BOOKMARKS = 5000;
// Chromium stores times as microseconds since 1601-01-01 UTC.
const WEBKIT_EPOCH_OFFSET_MS = 11644473600000;

function sourceRoots({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [
      { id: 'chrome', name: 'Google Chrome', root: path.join(local, 'Google', 'Chrome', 'User Data') },
      { id: 'edge', name: 'Microsoft Edge', root: path.join(local, 'Microsoft', 'Edge', 'User Data') },
      { id: 'brave', name: 'Brave', root: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data') },
      { id: 'vivaldi', name: 'Vivaldi', root: path.join(local, 'Vivaldi', 'User Data') },
      { id: 'opera', name: 'Opera', root: path.join(roaming, 'Opera Software', 'Opera Stable'), single: true },
    ];
  }
  if (platform === 'darwin') {
    const support = path.join(home, 'Library', 'Application Support');
    return [
      { id: 'chrome', name: 'Google Chrome', root: path.join(support, 'Google', 'Chrome') },
      { id: 'edge', name: 'Microsoft Edge', root: path.join(support, 'Microsoft Edge') },
      { id: 'brave', name: 'Brave', root: path.join(support, 'BraveSoftware', 'Brave-Browser') },
      { id: 'vivaldi', name: 'Vivaldi', root: path.join(support, 'Vivaldi') },
    ];
  }
  const config = env.XDG_CONFIG_HOME || path.join(home, '.config');
  return [
    { id: 'chrome', name: 'Google Chrome', root: path.join(config, 'google-chrome') },
    { id: 'chromium', name: 'Chromium', root: path.join(config, 'chromium') },
    { id: 'edge', name: 'Microsoft Edge', root: path.join(config, 'microsoft-edge') },
    { id: 'brave', name: 'Brave', root: path.join(config, 'BraveSoftware', 'Brave-Browser') },
  ];
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function listProfiles(source) {
  if (!fs.existsSync(source.root)) return [];
  if (source.single) {
    return fs.existsSync(path.join(source.root, 'Bookmarks')) || fs.existsSync(path.join(source.root, 'History'))
      ? [{ dir: '', name: 'Default' }] : [];
  }
  const cache = readJson(path.join(source.root, 'Local State'))?.profile?.info_cache || {};
  const dirs = Object.keys(cache).length ? Object.keys(cache) : ['Default'];
  return dirs
    .filter((dir) => /^[\w .-]{1,64}$/.test(dir) && fs.existsSync(path.join(source.root, dir)))
    .map((dir) => ({ dir, name: String(cache[dir]?.name || dir).slice(0, 80) }));
}

function detect(options) {
  return sourceRoots(options)
    .map((source) => ({ id: source.id, name: source.name, profiles: listProfiles(source) }))
    .filter((source) => source.profiles.length > 0);
}

function profileDir(sourceId, profile, options) {
  const source = sourceRoots(options).find((s) => s.id === sourceId);
  if (!source) throw new Error('Unknown browser.');
  const known = listProfiles(source).find((p) => p.dir === String(profile || ''));
  if (!known) throw new Error('That browser profile was not found.');
  return path.join(source.root, known.dir);
}

function safeUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function readBookmarks(dir) {
  const data = readJson(path.join(dir, 'Bookmarks'));
  if (!data?.roots) return [];
  const out = [];
  const walk = (node, trail) => {
    if (!node || out.length >= MAX_BOOKMARKS) return;
    if (node.type === 'url') {
      const url = safeUrl(node.url);
      if (url) out.push({ title: String(node.name || '').slice(0, 300) || url, url, folder: trail.join(' / ') });
      return;
    }
    const name = String(node.name || '').trim();
    for (const child of node.children || []) walk(child, name ? [...trail, name] : trail);
  };
  for (const key of ['bookmark_bar', 'other', 'synced']) walk(data.roots[key], []);
  return out;
}

function readHistory(dir, { now = Date.now(), tmpdir = os.tmpdir() } = {}) {
  const source = path.join(dir, 'History');
  if (!fs.existsSync(source)) return { entries: [], error: null };
  const copy = path.join(tmpdir, `vastra-import-${process.pid}-${Date.now()}.sqlite`);
  try {
    fs.copyFileSync(source, copy);
  } catch {
    return { entries: [], error: 'History is in use. Close that browser and try again to import history.' };
  }
  let db = null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(copy, { readOnly: true });
    // Microsecond timestamps overflow a JS number; compare in milliseconds.
    const since = now - HISTORY_DAYS * 86400000 + WEBKIT_EPOCH_OFFSET_MS;
    const rows = db.prepare(
      'SELECT url, title, visit_count AS visits, last_visit_time / 1000 AS t FROM urls WHERE hidden = 0 AND last_visit_time / 1000 > ? ORDER BY last_visit_time DESC LIMIT ?',
    ).all(since, MAX_HISTORY);
    const entries = [];
    for (const row of rows) {
      const url = safeUrl(row.url);
      if (!url) continue;
      entries.push({
        url,
        title: String(row.title || '').slice(0, 300),
        visits: Math.max(1, Number(row.visits) || 1),
        ts: Math.round(Number(row.t) - WEBKIT_EPOCH_OFFSET_MS),
      });
    }
    return { entries, error: null };
  } catch (err) {
    return { entries: [], error: `History could not be read (${err.message}).` };
  } finally {
    try { db?.close(); } catch {}
    try { fs.unlinkSync(copy); } catch {}
  }
}

function importProfile(sourceId, profile, { bookmarks = true, history = true } = {}, options) {
  const dir = profileDir(sourceId, profile, options);
  const result = { bookmarks: [], history: [], warnings: [] };
  if (bookmarks) result.bookmarks = readBookmarks(dir);
  if (history) {
    const h = readHistory(dir, options);
    result.history = h.entries;
    if (h.error) result.warnings.push(h.error);
  }
  return result;
}

module.exports = { detect, importProfile, readBookmarks, readHistory, sourceRoots, WEBKIT_EPOCH_OFFSET_MS };
