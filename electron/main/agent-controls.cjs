'use strict';

const fs = require('node:fs');
const path = require('node:path');

const VALID_DECISIONS = new Set(['allow', 'ask', 'deny']);
const VALID_SCOPES = new Set(['read', 'interact', 'sensitive']);

function normalizeOrigin(value) {
  try {
    const parsed = new URL(String(value || ''));
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.origin : '';
  } catch { return ''; }
}

function createAgentControls({ app, log = () => {} }) {
  const filePath = path.join(app.getPath('userData'), 'helix-agent-controls.json');
  let paused = false;
  let pauseReason = '';
  let cached = null;

  function empty() {
    return {
      version: 1,
      defaults: { read: 'allow', interact: 'allow', sensitive: 'ask' },
      sites: {},
      updatedAt: null,
    };
  }

  function read() {
    if (cached) return cached;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      cached = { ...empty(), ...parsed, sites: parsed?.sites && typeof parsed.sites === 'object' ? parsed.sites : {} };
    } catch { cached = empty(); }
    return cached;
  }

  function write(value) {
    const next = { ...empty(), ...value, updatedAt: Date.now() };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), { mode: 0o600 });
    cached = next;
    return next;
  }

  function publicState() {
    const state = read();
    return {
      paused,
      pauseReason,
      defaults: { ...state.defaults },
      sites: Object.entries(state.sites).map(([origin, rules]) => ({ origin, ...rules })),
      updatedAt: state.updatedAt,
    };
  }

  function setPaused(value, reason = '') {
    paused = !!value;
    pauseReason = paused ? String(reason || 'Paused for user takeover').slice(0, 240) : '';
    return publicState();
  }

  function setPermission(originValue, scope, decision) {
    const origin = normalizeOrigin(originValue);
    if (!origin) throw new Error('Site permission requires a valid HTTP(S) origin.');
    if (!VALID_SCOPES.has(scope)) throw new Error('Unknown site permission scope.');
    if (!VALID_DECISIONS.has(decision)) throw new Error('Site permission must be allow, ask, or deny.');
    const state = read();
    const rules = { ...(state.sites[origin] || {}) };
    rules[scope] = decision;
    state.sites[origin] = rules;
    write(state);
    return { origin, ...rules };
  }

  function resetSite(originValue) {
    const origin = normalizeOrigin(originValue);
    if (!origin) return false;
    const state = read();
    const removed = delete state.sites[origin];
    if (removed) write(state);
    return removed;
  }

  function decision(originValue, scope) {
    const origin = normalizeOrigin(originValue);
    const state = read();
    return {
      origin,
      scope,
      decision: state.sites[origin]?.[scope] || state.defaults[scope] || 'ask',
    };
  }

  function close() {
    try { cached = null; } catch (error) { log('Agent controls close failed', error); }
  }

  return { publicState, setPaused, setPermission, resetSite, decision, close, normalizeOrigin };
}

module.exports = { createAgentControls, normalizeOrigin };
