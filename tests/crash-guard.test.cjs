'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCrashGuard, SAFE_MODE_AFTER } = require('../electron/main/crash-guard.cjs');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-crash-'));

test('a clean exit never counts as a crash', () => {
  const userData = dir();
  const guard = createCrashGuard({ userData }); guard.begin(); guard.markCleanExit();
  const next = createCrashGuard({ userData });
  assert.equal(next.previousCrashed, false);
  assert.equal(next.safeMode, false);
});

test('repeated early crashes start safe mode', () => {
  const userData = dir();
  let guard;
  for (let i = 0; i <= SAFE_MODE_AFTER; i++) { guard = createCrashGuard({ userData }); guard.begin(); } // never exits
  assert.equal(guard.earlyCrashes, SAFE_MODE_AFTER);
  assert.equal(guard.safeMode, true);
});

test('a launch that became stable resets the count', () => {
  const userData = dir();
  createCrashGuard({ userData }).begin();
  const stable = createCrashGuard({ userData });
  stable.begin(); stable.markStable();              // crashed later, after being stable
  const next = createCrashGuard({ userData });
  assert.equal(next.previousCrashed, true);
  assert.equal(next.earlyCrashes, 0);
  assert.equal(next.safeMode, false);
});

test('a second instance that never began leaves the record alone', () => {
  const userData = dir();
  const first = createCrashGuard({ userData }); first.begin(); first.markStable();
  createCrashGuard({ userData }).markCleanExit();   // hands off args and quits
  const after = JSON.parse(fs.readFileSync(path.join(userData, 'boot-state.json'), 'utf8'));
  assert.equal(after.running, true);
});

test('safe mode can be forced from the command line', () => {
  assert.equal(createCrashGuard({ userData: dir(), forceSafeMode: true }).safeMode, true);
});
