'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAgentControls, normalizeOrigin } = require('../electron/main/agent-controls.cjs');

test('agent controls persist scoped site permissions and keep pause session-only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-agent-controls-'));
  const app = { getPath: () => dir };
  const first = createAgentControls({ app });
  assert.equal(normalizeOrigin('https://example.com/private?q=1'), 'https://example.com');
  assert.equal(first.decision('https://example.com/page', 'read').decision, 'allow');
  assert.equal(first.decision('https://example.com/page', 'sensitive').decision, 'ask');
  first.setPermission('https://example.com/path', 'interact', 'deny');
  first.setPaused(true, 'User takeover');
  assert.equal(first.publicState().paused, true);

  const second = createAgentControls({ app });
  assert.equal(second.decision('https://example.com/other', 'interact').decision, 'deny');
  assert.equal(second.publicState().paused, false);
  assert.equal(second.resetSite('https://example.com'), true);
  assert.equal(second.decision('https://example.com', 'interact').decision, 'allow');
});

test('agent controls reject unsafe permission records', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-agent-controls-'));
  const controls = createAgentControls({ app: { getPath: () => dir } });
  assert.throws(() => controls.setPermission('file:///secret', 'read', 'allow'));
  assert.throws(() => controls.setPermission('https://example.com', 'everything', 'allow'));
  assert.throws(() => controls.setPermission('https://example.com', 'read', 'forever'));
});
