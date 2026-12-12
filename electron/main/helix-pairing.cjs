'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createHelixPairing({ app, safeStorage, configureAgent, emit, log, allowedRequestRoot }) {
  const statePath = path.join(app.getPath('userData'), 'helix-pairing.json');
  const requestRoot = path.resolve(allowedRequestRoot || path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Helix'));
  let pending = null;
  let state = {};
  let loaded = false;

  function encodeToken(token) {
    if (safeStorage?.isEncryptionAvailable?.()) {
      return { protectedToken: safeStorage.encryptString(token).toString('base64') };
    }
    return { plainToken: Buffer.from(token, 'utf8').toString('base64') };
  }
  function decodeToken(value) {
    if (value?.protectedToken && safeStorage?.isEncryptionAvailable?.()) {
      return safeStorage.decryptString(Buffer.from(value.protectedToken, 'base64'));
    }
    return value?.plainToken ? Buffer.from(value.plainToken, 'base64').toString('utf8') : '';
  }
  function readState() {
    try {
      const value = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      if (value.schemaVersion !== 1) return {};
      return { ...value, token: decodeToken(value) };
    } catch { return {}; }
  }
  function ensureLoaded() {
    if (!loaded) {
      state = readState();
      loaded = true;
    }
    return state;
  }
  function writeState() {
    ensureLoaded();
    const serial = { ...state, schemaVersion: 1, ...encodeToken(state.token || '') };
    delete serial.token;
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    const tmp = statePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(serial, null, 2));
    fs.renameSync(tmp, statePath);
  }
  function publicState() {
    ensureLoaded();
    return {
      linked: !!state.linked,
      id: String(state.pairingId || ''),
      client: String(state.client || 'Helix'),
      approvedAt: Number(state.approvedAt || 0),
      port: Number(state.port || 0),
      pending: pending ? {
        requestId: pending.requestId, client: pending.client,
        createdAt: pending.createdAt, expiresAt: pending.expiresAt,
      } : null,
    };
  }
  function enforceConfig(requested = {}) {
    ensureLoaded();
    if (!state.linked) return { ...(requested || {}) };
    return { enabled: true, port: state.port, token: state.token };
  }
  function writeClientSignal(value, nextState) {
    const target = String(value?.clientStatePath || state.clientStatePath || '');
    const resolved = target ? path.resolve(target) : '';
    if (!resolved || path.dirname(resolved) !== requestRoot
        || path.basename(resolved) !== 'vastra-pairing-state.json') return;
    try {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, JSON.stringify({ schemaVersion: 1,
        pairingId: value?.pairingId || state.pairingId, state: nextState,
        at: Date.now() }, null, 2));
    } catch (error) { log('Helix pairing signal failed:', error.message); }
  }
  function parseRequestArg(argv = []) {
    const arg = argv.find((value) => String(value).startsWith('--helix-pairing-request='));
    if (!arg) return null;
    const requestPath = path.resolve(arg.slice('--helix-pairing-request='.length));
    if (path.dirname(requestPath) !== requestRoot
        || !/^vastra-pairing-request-[0-9a-f-]{36}\.json$/i.test(path.basename(requestPath))) {
      log('Helix pairing request path was outside the trusted Helix state directory.');
      return null;
    }
    let value;
    try {
      value = JSON.parse(fs.readFileSync(requestPath, 'utf8'));
      fs.unlinkSync(requestPath);
    } catch (error) {
      log('Helix pairing request rejected:', error.message);
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    const valid = value?.schemaVersion === 1
      && /^[0-9a-f-]{36}$/i.test(String(value.requestId || ''))
      && /^[0-9a-f-]{36}$/i.test(String(value.pairingId || ''))
      && String(value.client || '') === 'Helix'
      && String(value.token || '').length >= 40
      && Number.isInteger(value.port) && value.port >= 1024 && value.port <= 65535
      && value.createdAt <= now + 30 && value.expiresAt > now
      && value.expiresAt - value.createdAt <= 600;
    const signalPath = path.resolve(String(value.clientStatePath || ''));
    const safeSignal = path.dirname(signalPath) === requestRoot
      && path.basename(signalPath) === 'vastra-pairing-state.json';
    if (!valid || !safeSignal) {
      log('Helix pairing request failed validation.');
      return null;
    }
    return value;
  }
  function handleArgs(argv) {
    const value = parseRequestArg(argv);
    if (!value) return false;
    pending = value;
    emit('helix:pairing-requested', publicState().pending);
    return true;
  }
  function respond(requestId, approved) {
    ensureLoaded();
    if (!pending || pending.requestId !== requestId) return { ok: false, error: 'Pairing request is no longer available.' };
    if (pending.expiresAt <= Math.floor(Date.now() / 1000)) {
      pending = null;
      return { ok: false, error: 'Pairing request expired.' };
    }
    const value = pending;
    pending = null;
    if (!approved) {
      writeClientSignal(value, 'denied');
      emit('helix:pairing-status', publicState());
      return { ok: true, approved: false };
    }
    state = {
      linked: true, pairingId: value.pairingId, client: value.client,
      token: value.token, port: value.port, approvedAt: Date.now(),
      clientStatePath: value.clientStatePath,
    };
    writeState();
    configureAgent({ enabled: true, port: state.port, token: state.token });
    writeClientSignal(value, 'connected');
    emit('helix:pairing-status', publicState());
    return { ok: true, approved: true, state: publicState() };
  }
  function resume() {
    ensureLoaded();
    if (!state.linked || !state.token || !state.port) return false;
    configureAgent({ enabled: true, port: state.port, token: state.token });
    return true;
  }
  function disconnect(source = 'vastra') {
    ensureLoaded();
    if (state.linked) writeClientSignal(state, 'disconnected');
    state = {};
    pending = null;
    try { fs.unlinkSync(statePath); } catch {}
    configureAgent({ enabled: false });
    emit('helix:pairing-status', publicState());
    log(`Helix pairing disconnected by ${source}.`);
    return publicState();
  }

  return { handleArgs, respond, resume, disconnect, publicState, enforceConfig };
}

module.exports = { createHelixPairing };
