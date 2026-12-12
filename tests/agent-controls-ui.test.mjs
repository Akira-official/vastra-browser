import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaskPreview, checkpointTabs, safeOrigin, traceSummary } from '../src/features/agent/agentControls.js';

test('site permissions ignore internal opaque browser pages', () => {
  assert.equal(safeOrigin('vastra://home'), '');
  assert.equal(safeOrigin('data:text/html,hello'), '');
  assert.equal(safeOrigin('https://example.com/path'), 'https://example.com');
});

test('complex and consequential goals produce a reviewable plan preview', () => {
  const tabs = [{ id: 'tab-1', kind: 'web', url: 'https://shop.example/item', title: 'Item' }];
  const preview = buildTaskPreview('Compare this product and buy the best option', tabs, 'tab-1', {});
  assert.equal(preview.complex, true);
  assert.equal(preview.approvalLikely, true);
  assert.equal(preview.currentSite, 'https://shop.example');
  assert.ok(preview.expected.some((step) => /approval/i.test(step)));
});

test('checkpoints exclude secrets and traces retain verifiable action outcomes', () => {
  const checkpoint = checkpointTabs([{ id: '1', kind: 'web', url: 'https://example.com', title: 'Example', workspaceId: 'personal' }], '1');
  assert.deepEqual(Object.keys(checkpoint.tabs[0]).sort(), ['id', 'incognito', 'kind', 'page', 'title', 'url', 'workspaceId']);
  const trace = traceSummary([{ action: { command: 'page.get_title', args: { id: '1' } }, result: 'Example' }, { action: { command: 'interaction.click', args: { id: '1' } }, error: 'blocked' }]);
  assert.deepEqual(trace.map((item) => item.ok), [true, false]);
});
