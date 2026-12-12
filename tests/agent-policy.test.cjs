'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getActionPolicy, getCapabilityCatalog } = require('../electron/main/agent-policy.cjs');

test('capability catalog is explicit, broad, and duplicate-free', () => {
  const catalog = getCapabilityCatalog();
  assert.ok(catalog.totals.namespaces >= 35);
  assert.ok(catalog.totals.commands >= 200);
  const commands = catalog.commands.map((entry) => entry.command);
  assert.equal(new Set(commands).size, commands.length);
  assert.equal(commands.includes('tab.create'), true);
  assert.equal(commands.includes('agent.observe'), true);
  assert.equal(commands.includes('vision.click_magic_button'), false);
});

test('policy requires confirmation for consequential actions', () => {
  assert.equal(getActionPolicy('forms.submit').risk, 'confirm');
  assert.equal(getActionPolicy('uploads.set_files').risk, 'confirm');
  assert.equal(getActionPolicy('credentials.fill').risk, 'confirm');
  assert.equal(getActionPolicy('interaction.click', { selector: 'text=Buy now' }).risk, 'confirm');
  assert.equal(getActionPolicy('interaction.click', { selector: 'text=Learn more' }).risk, 'auto');
  assert.equal(getActionPolicy('made.up').supported, false);
});
