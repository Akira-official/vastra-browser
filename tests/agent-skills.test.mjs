import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  TOOL_CARDS, buildAgentSkillContext, selectAgentSkills,
} from '../src/features/agent/agentSkills.js';

const require = createRequire(import.meta.url);
const { getCapabilityCatalog } = require('../electron/main/agent-policy.cjs');

test('skill router chooses focused recipes for common browser goals', () => {
  assert.equal(selectAgentSkills('research and compare laptops')[0].id, 'research');
  assert.equal(selectAgentSkills('fill and submit this registration form')[0].id, 'forms');
  assert.equal(selectAgentSkills('debug this slow broken page')[0].id, 'diagnostics');
  assert.equal(selectAgentSkills('do something unusual')[0].id, 'general');
});

test('every predefined tool card maps to a verified Vastra capability', () => {
  const catalog = getCapabilityCatalog();
  const available = new Set(catalog.commands.map((entry) => entry.command));
  const missing = Object.keys(TOOL_CARDS).filter((command) => !available.has(command));
  assert.deepEqual(missing, []);
});

test('skill context only advertises tools present in the live catalog', () => {
  const capabilities = [
    { command: 'task.search', namespace: 'task', risk: 'auto' },
    { command: 'extract.article', namespace: 'extract', risk: 'auto' },
  ];
  const context = buildAgentSkillContext('research laptop options', capabilities);
  assert.deepEqual(context.predefined.map((tool) => tool.command), ['task.search', 'extract.article']);
  assert.deepEqual(context.additional, []);
});
