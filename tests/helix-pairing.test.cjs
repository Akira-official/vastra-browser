'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createHelixPairing } = require('../electron/main/helix-pairing.cjs');

function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-helix-pair-'));
  const root = path.join(base, 'Helix'); fs.mkdirSync(root);
  const configured = [], emitted = [];
  const app = { getPath: () => root };
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`safe:${value}`),
    decryptString: (value) => value.toString().slice(5),
  };
  const pairing = createHelixPairing({ app, safeStorage,
    configureAgent: (value) => configured.push(value),
    emit: (...value) => emitted.push(value), log: () => {}, allowedRequestRoot: root });
  return { root, pairing, configured, emitted };
}

function requestFile(root) {
  const now = Math.floor(Date.now() / 1000);
  const value = { schemaVersion: 1, requestId: crypto.randomUUID(),
    pairingId: crypto.randomUUID(), client: 'Helix', token: 't'.repeat(64),
    port: 48123, createdAt: now, expiresAt: now + 300,
    clientStatePath: path.join(root, 'vastra-pairing-state.json') };
  const file = path.join(root, `vastra-pairing-request-${value.requestId}.json`);
  fs.writeFileSync(file, JSON.stringify(value));
  return { file, value };
}

test('pairing requires renderer approval, persists encrypted, and resumes', () => {
  const f = fixture(); const req = requestFile(f.root);
  assert.equal(f.pairing.handleArgs([`--helix-pairing-request=${req.file}`]), true);
  assert.equal(fs.existsSync(req.file), false);
  assert.equal(f.configured.length, 0);
  assert.equal(f.pairing.respond(req.value.requestId, true).ok, true);
  assert.deepEqual(f.configured[0], { enabled: true, port: 48123, token: 't'.repeat(64) });
  const saved = fs.readFileSync(path.join(f.root, 'helix-pairing.json'), 'utf8');
  assert.equal(saved.includes('"token"'), false);
  assert.equal(saved.includes('protectedToken'), true);
  const restored = createHelixPairing({ app: { getPath: () => f.root },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (v) => Buffer.from(`safe:${v}`), decryptString: (v) => v.toString().slice(5) },
    configureAgent: (value) => f.configured.push(value), emit: () => {}, log: () => {}, allowedRequestRoot: f.root });
  assert.equal(restored.resume(), true);
  assert.equal(f.configured.at(-1).port, 48123);
});

test('denial never starts controller and disconnect revokes both sides', () => {
  const f = fixture(); let req = requestFile(f.root);
  f.pairing.handleArgs([`--helix-pairing-request=${req.file}`]);
  assert.equal(f.pairing.respond(req.value.requestId, false).approved, false);
  assert.equal(f.configured.length, 0);
  req = requestFile(f.root); f.pairing.handleArgs([`--helix-pairing-request=${req.file}`]);
  f.pairing.respond(req.value.requestId, true);
  f.pairing.disconnect('vastra');
  assert.deepEqual(f.configured.at(-1), { enabled: false });
  assert.equal(f.pairing.publicState().linked, false);
  assert.equal(JSON.parse(fs.readFileSync(req.value.clientStatePath)).state, 'disconnected');
});

test('expired and malformed requests are rejected', () => {
  const f = fixture(); const req = requestFile(f.root);
  const value = JSON.parse(fs.readFileSync(req.file)); value.expiresAt = value.createdAt - 1;
  fs.writeFileSync(req.file, JSON.stringify(value));
  assert.equal(f.pairing.handleArgs([`--helix-pairing-request=${req.file}`]), false);
  assert.equal(f.pairing.publicState().pending, null);
});
