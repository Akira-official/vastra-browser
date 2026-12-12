'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { detect, importProfile, WEBKIT_EPOCH_OFFSET_MS } = require('../electron/main/browser-import.cjs');

function fakeChrome() {
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-import-'));
  const root = path.join(local, 'Google', 'Chrome', 'User Data');
  const profile = path.join(root, 'Default');
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(root, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Work' }, '../escape': { name: 'x' } } } }));
  fs.writeFileSync(path.join(profile, 'Bookmarks'), JSON.stringify({ roots: {
    bookmark_bar: { type: 'folder', name: 'Bookmarks bar', children: [
      { type: 'url', name: 'Vastra', url: 'https://vastra.vyomagroup.online/' },
      { type: 'folder', name: 'Dev', children: [{ type: 'url', name: 'MDN', url: 'https://developer.mozilla.org/' }] },
      { type: 'url', name: 'Evil', url: 'javascript:alert(1)' },
    ] },
    other: { type: 'folder', name: 'Other', children: [] },
  } }));
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(profile, 'History'));
  db.exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, last_visit_time INTEGER, hidden INTEGER)');
  const t = (ms) => (ms + WEBKIT_EPOCH_OFFSET_MS) * 1000;
  const insert = db.prepare('INSERT INTO urls (url, title, visit_count, last_visit_time, hidden) VALUES (?, ?, ?, ?, ?)');
  insert.run('https://example.com/', 'Example', 4, t(Date.now() - 3600e3), 0);
  insert.run('https://old.example/', 'Old', 1, t(Date.now() - 400 * 86400e3), 0);
  insert.run('https://hidden.example/', 'Hidden', 1, t(Date.now()), 1);
  insert.run('file:///C:/secret.txt', 'File', 1, t(Date.now()), 0);
  db.close();
  return { options: { platform: 'win32', env: { LOCALAPPDATA: local, APPDATA: local }, home: local } };
}

test('detects installed Chromium browsers and their named profiles only', () => {
  const { options } = fakeChrome();
  assert.deepEqual(detect(options), [{ id: 'chrome', name: 'Google Chrome', profiles: [{ dir: 'Default', name: 'Work' }] }]);
});

test('imports web bookmarks with folder paths and drops unsafe schemes', () => {
  const { options } = fakeChrome();
  const { bookmarks } = importProfile('chrome', 'Default', { history: false }, options);
  assert.deepEqual(bookmarks.map((b) => [b.title, b.folder]), [['Vastra', 'Bookmarks bar'], ['MDN', 'Bookmarks bar / Dev']]);
});

test('imports recent visible web history with converted timestamps', () => {
  const { options } = fakeChrome();
  const { history, warnings } = importProfile('chrome', 'Default', { bookmarks: false }, options);
  assert.deepEqual(warnings, []);
  assert.equal(history.length, 1);
  assert.equal(history[0].url, 'https://example.com/');
  assert.equal(history[0].visits, 4);
  assert.ok(Math.abs(history[0].ts - (Date.now() - 3600e3)) < 5000);
});

test('refuses profiles that were not detected', () => {
  const { options } = fakeChrome();
  assert.throws(() => importProfile('chrome', '../escape', {}, options), /not found/);
  assert.throws(() => importProfile('netscape', 'Default', {}, options), /Unknown browser/);
});
