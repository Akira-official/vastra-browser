'use strict';

// Crash-loop guard. Each launch records that it is running; a launch that
// reaches STABLE_AFTER_MS, or quits cleanly, resets the count. If the app
// keeps dying early, the next launch starts in safe mode (no extensions, no
// automatic agent server) so the user can still get in and recover.

const fs = require('node:fs');
const path = require('node:path');

const STABLE_AFTER_MS = 60 * 1000;
const SAFE_MODE_AFTER = 3;

function createCrashGuard({ userData, log = () => {}, now = () => Date.now(), forceSafeMode = false }) {
  const file = path.join(userData, 'boot-state.json');
  let timer = null;

  function read() {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; }
  }
  function write(value) {
    try {
      fs.mkdirSync(userData, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, ...value }));
    } catch (err) { log('[CrashGuard] write failed', err); }
  }

  const previous = read();
  const crashedEarly = previous.running === true && previous.stable !== true;
  const earlyCrashes = crashedEarly ? (Number(previous.earlyCrashes) || 0) + 1 : 0;
  const safeMode = forceSafeMode || earlyCrashes >= SAFE_MODE_AFTER;
  if (crashedEarly) log(`[CrashGuard] previous launch ended unexpectedly (${earlyCrashes} in a row)`);
  if (safeMode) log('[CrashGuard] starting in safe mode');

  // Nothing is written until begin(): a second instance that only hands its
  // arguments to the running one and quits must not touch the record.
  let began = false;
  function begin() {
    if (began) return;
    began = true;
    write({ running: true, stable: false, earlyCrashes, startedAt: now() });
  }
  function markStable() {
    if (!began) return;
    write({ running: true, stable: true, earlyCrashes: 0, startedAt: now() });
  }
  function start() {
    begin();
    timer = setTimeout(markStable, STABLE_AFTER_MS);
    timer.unref?.();
  }
  function markCleanExit() {
    if (!began) return;
    if (timer) clearTimeout(timer);
    write({ running: false, stable: true, earlyCrashes: 0, exitedAt: now() });
  }

  return {
    safeMode,
    previousCrashed: previous.running === true,
    earlyCrashes,
    begin,
    start,
    markStable,
    markCleanExit,
  };
}

module.exports = { createCrashGuard, SAFE_MODE_AFTER, STABLE_AFTER_MS };
