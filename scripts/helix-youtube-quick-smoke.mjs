import assert from 'node:assert/strict';
import { runLocalQuickAction } from '../src/features/agent/agentRuntime.js';

const baseUrl = process.env.VASTRA_SMOKE_BASE_URL || 'http://127.0.0.1:9200/api/v1';
const token = process.env.VASTRA_SMOKE_TOKEN || 'vastra-youtube-quick';
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers, ...options });
  let body;
  try { body = await response.json(); } catch { body = { ok: false, error: await response.text() }; }
  return { status: response.status, body };
}

async function main() {
  const capabilityResponse = await request('/capabilities');
  assert.equal(capabilityResponse.status, 200, 'Vastra Agent API is unavailable.');
  const events = [];
  let createdTabId = null;
  try {
    const result = await runLocalQuickAction({
      goal: "open youtube and play video of senpai spider's latest video!",
      capabilities: capabilityResponse.body,
      observe: async ({ screenshot = false, detail = 'fast', id } = {}) => {
        const query = new URLSearchParams({ screenshot: screenshot ? '1' : '0', detail });
        if (id) query.set('id', id);
        const response = await request(`/observe?${query}`);
        assert.equal(response.status, 200, response.body?.error || 'Observe failed.');
        return response.body;
      },
      execute: async (command, args, approval = {}) => {
        const response = await request('/action', { method: 'POST', body: JSON.stringify({ command, args, ...approval }) });
        if (command === 'tab.create' && response.body?.result?.id) createdTabId = response.body.result.id;
        return response.body;
      },
      onEvent: (event) => events.push(event),
    });

    assert.equal(result.ok, true, result.message || 'Quick mode failed.');
    assert.match(result.message, /verified that playback started/i);
    assert.deepEqual(result.trace.map((item) => item.action.command), ['tab.create', 'wait.for_load', 'search.open_result', 'wait.for_load', 'media.play']);
    assert.ok(createdTabId, 'The workflow did not create a YouTube tab.');
    assert.ok(result.trace.slice(1).every((item) => item.action.args.id === createdTabId), 'A dependent action escaped to the previously active tab.');
    assert.equal(result.trace.at(-1).result.paused, false, 'The selected video is still paused.');

    const tabState = await request('/action', { method: 'POST', body: JSON.stringify({ command: 'tab.get_state', args: { id: createdTabId } }) });
    assert.equal(tabState.body?.ok, true, tabState.body?.error || 'Could not read the YouTube tab.');
    assert.match(String(tabState.body.result?.url || ''), /youtube\.com\/watch\?v=/i, 'The workflow did not open a real YouTube watch URL.');

    console.log(JSON.stringify({
      ok: true,
      tabId: createdTabId,
      finalUrl: tabState.body.result.url,
      title: tabState.body.result.title,
      paused: result.trace.at(-1).result.paused,
      commands: result.trace.map((item) => item.action.command),
      events: events.length,
    }, null, 2));
  } finally {
    if (createdTabId) {
      await request('/action', { method: 'POST', body: JSON.stringify({ command: 'media.pause', args: { id: createdTabId, index: 0 } }) }).catch(() => {});
      await request('/action', { method: 'POST', body: JSON.stringify({ command: 'tab.close', args: { id: createdTabId } }) }).catch(() => {});
    }
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
