'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createUpdater, compareVersions, sanitizePolicy, removeLegacyHotUpdates } = require('../electron/main/updater.cjs');

function fixture({ version = '1.10.0', policy = null, enabled = true } = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-updater-'));
  const app = { getPath: () => userData, getVersion: () => version, isPackaged: true };
  const autoUpdater = Object.assign(new EventEmitter(), {
    checks: 0, installs: [],
    checkForUpdates() { this.checks++; return Promise.resolve(); },
    downloadUpdate() { return Promise.resolve(); },
    quitAndInstall(...args) { this.installs.push(args); },
  });
  const emitted = [];
  const updater = createUpdater({
    app, autoUpdater, enabled, log: () => {},
    emit: (channel, state) => emitted.push(state),
    fetchJson: async () => { if (policy instanceof Error) throw policy; return policy; },
  });
  return { userData, app, autoUpdater, updater, emitted };
}

test('compareVersions orders releases and prereleases', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.9.0', '1.10.0'), -1);
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
  assert.equal(compareVersions('2.0.0', '2.0.0-beta.1'), 1);
  assert.equal(compareVersions('v1.2.3', '1.2.3'), 0);
});

test('sanitizePolicy keeps only well-formed fields from the remote file', () => {
  const p = sanitizePolicy({ minimumVersion: 'nope', flags: { googleChromeSurface: true, bad: 'yes', 'x y': true } });
  assert.deepEqual(p, { minimumVersion: null, flags: { googleChromeSurface: true } });
  assert.equal(sanitizePolicy({ minimumVersion: '1.2.3' }).minimumVersion, '1.2.3');
});

test('start removes the legacy hot-update files so nothing outside the bundle loads', () => {
  const { userData, updater } = fixture();
  fs.mkdirSync(path.join(userData, 'updates', 'v0.2.2', 'electron', 'preload'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'active-update.json'), '{"version":"0.2.2"}');
  updater.start(); updater.stop();
  assert.equal(fs.existsSync(path.join(userData, 'active-update.json')), false);
  assert.equal(fs.existsSync(path.join(userData, 'updates')), false);
  assert.equal(removeLegacyHotUpdates(userData), false);
});

test('reports justUpdated once after the version increases', () => {
  const first = fixture({ version: '1.9.0' });
  first.updater.start(); first.updater.stop();
  const app2 = { ...first.app, getVersion: () => '1.10.0' };
  const second = createUpdater({ app: app2, autoUpdater: new EventEmitter(), enabled: false, log: () => {} });
  second.start();
  assert.deepEqual(second.getState().justUpdated, { from: '1.9.0', to: '1.10.0' });
  second.acknowledgeJustUpdated();
  assert.equal(second.getState().justUpdated, null);
});

test('downloaded update becomes ready and installs only on request', async () => {
  const { autoUpdater, updater } = fixture();
  updater.start(); updater.stop();
  autoUpdater.emit('update-available', { version: '1.11.0', releaseNotes: 'Faster tabs' });
  assert.equal(updater.getState().status, 'downloading');
  autoUpdater.emit('download-progress', { percent: 42.4, transferred: 4, total: 10 });
  assert.equal(updater.getState().progress.percent, 42);
  autoUpdater.emit('update-downloaded', { version: '1.11.0' });
  const state = updater.getState();
  assert.equal(state.status, 'ready');
  assert.equal(state.available.releaseNotes, 'Faster tabs');
  assert.equal(updater.install(), true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(autoUpdater.installs, [[false, true]]);
});

test('a minimumVersion above the running build marks the update required', async () => {
  const { updater } = fixture({ version: '1.10.0', policy: { minimumVersion: '1.10.1' } });
  updater.start(); updater.stop();
  await updater.check({ manual: true });
  assert.equal(updater.getState().required, true);
});

test('policy fetch failures keep the cached policy and still check', async () => {
  const { userData, autoUpdater, updater } = fixture({ policy: { flags: { googleChromeSurface: true } } });
  await updater.check();
  assert.equal(updater.getFlag('googleChromeSurface'), true);
  const again = createUpdater({ app: { getPath: () => userData, getVersion: () => '1.10.0', isPackaged: true }, autoUpdater, enabled: true, log: () => {}, fetchJson: async () => { throw new Error('offline'); } });
  await again.check();
  assert.equal(again.getFlag('googleChromeSurface'), true);
  assert.ok(autoUpdater.checks >= 2);
});

test('errors are reported in plain language', () => {
  const { autoUpdater, updater } = fixture();
  updater.start(); updater.stop();
  autoUpdater.emit('error', new Error('sha512 checksum mismatch'));
  assert.match(updater.getState().error, /integrity check/);
});

test('dev builds report unsupported instead of pretending to update', async () => {
  const { updater } = fixture({ enabled: false });
  const state = await updater.check({ manual: true });
  assert.equal(state.status, 'unsupported');
});
