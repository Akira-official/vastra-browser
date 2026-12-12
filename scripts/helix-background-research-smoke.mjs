import assert from 'node:assert/strict';
import { runAgentGoal } from '../src/features/agent/agentRuntime.js';

const baseUrl = process.env.VASTRA_SMOKE_BASE_URL || 'http://127.0.0.1:9230/api/v1';
const token = process.env.VASTRA_SMOKE_TOKEN || 'vastra-160-live';
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers, ...options });
  let body;
  try { body = await response.json(); } catch { body = { ok: false, error: await response.text() }; }
  return { status: response.status, body };
}

async function main() {
  const session = await request('/session');
  assert.equal(session.status, 200, 'The packaged Vastra Agent API is unavailable.');
  assert.equal(session.body?.result?.app?.version, '1.8.0');
  assert.equal(session.body?.result?.features?.backgroundTabs, true);
  assert.equal(session.body?.result?.features?.screenshots, true);

  const capabilitiesResponse = await request('/capabilities');
  assert.equal(capabilitiesResponse.status, 200);
  const before = await request('/observe?screenshot=false&detail=fast');
  const visibleTabBefore = before.body?.result?.activeTab?.id;
  assert.ok(visibleTabBefore, 'The isolated app did not create a visible user tab.');

  const created = [];
  const plannerCalls = [];
  let turn = 0;
  const result = await runAgentGoal({
    goal: 'Research Vastra browser automation using Google and the W3C accessibility guide in independent background lanes.',
    capabilities: capabilitiesResponse.body,
    maxSteps: 8,
    complete: async (_messages, options = {}) => {
      plannerCalls.push({ role: options.role, images: options.images || [] });
      turn += 1;
      if (turn === 1) return { text: JSON.stringify({ status: 'continue', actions: [
        { command: 'tab.create', args: { url: 'https://www.google.com/search?q=Vastra+browser+automation' } },
        { command: 'tab.create', args: { url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/' } },
      ] }) };
      if (turn === 2) return { text: JSON.stringify({ status: 'continue', actions: created.map((id) => ({ command: 'wait.for_load', args: { id, timeout: 30000 } })) }) };
      if (turn === 3) return { text: JSON.stringify({ status: 'continue', actions: created.map((id) => ({ command: 'page.get_visible_text', args: { id } })) }) };
      return { text: JSON.stringify({ status: 'done', message: 'Two background research lanes were visually inspected and read.', actions: [] }) };
    },
    observe: async ({ screenshot = false, detail = 'fast', id } = {}) => {
      const query = new URLSearchParams({ screenshot: screenshot ? '1' : '0', detail });
      if (id) query.set('id', id);
      const response = await request(`/observe?${query}`);
      assert.equal(response.status, 200, response.body?.error || 'Observe failed.');
      return response.body;
    },
    execute: async (command, args, approval = {}) => {
      const response = await request('/action', { method: 'POST', body: JSON.stringify({ command, args, ...approval }) });
      if (command === 'tab.create' && response.body?.result?.id) created.push(response.body.result.id);
      return response.body;
    },
    requestApproval: async () => false,
  });

  try {
    assert.equal(result.ok, true, result.message);
    assert.equal(created.length, 2);
    const tabCreates = result.trace.filter((item) => item.action?.command === 'tab.create');
    assert.equal(tabCreates.length, 2);
    assert.ok(tabCreates.every((item) => item.action.args.background === true && item.action.args.activate === false));
    assert.ok(tabCreates.every((item) => item.result?.active === false));

    const visualLaneCall = plannerCalls.find((call, index) => index > 0 && call.images.length === 2);
    if (!visualLaneCall) console.error('Planner lane diagnostics:', JSON.stringify(plannerCalls.map((call) => ({ role: call.role, imageLengths: call.images.map((image) => image.length) })), null, 2));
    assert.ok(visualLaneCall, 'Helix did not send both lane screenshots to a visual planner turn.');
    assert.equal(visualLaneCall.role, 'vision');
    assert.ok(visualLaneCall.images.every((image) => /^data:image\/png;base64,/.test(image) && image.length > 1000), 'A background tab screenshot was empty.');

    const reads = result.trace.filter((item) => item.action?.command === 'page.get_visible_text');
    assert.equal(reads.length, 2);
    assert.ok(reads.every((item) => !item.error && String(item.result || '').length > 100));

    const after = await request('/observe?screenshot=false&detail=fast');
    const visibleTabAfter = after.body?.result?.activeTab?.id;
    assert.equal(visibleTabAfter, visibleTabBefore, 'Background research stole the user-visible tab focus.');

    console.log(JSON.stringify({
      ok: true,
      packagedVersion: session.body.result.app.version,
      visibleTabBefore,
      visibleTabAfter,
      focusPreserved: true,
      lanes: created,
      screenshotLengths: visualLaneCall.images.map((image) => image.length),
      readableTextLengths: reads.map((item) => String(item.result || '').length),
      commands: result.trace.map((item) => item.action?.command),
    }, null, 2));
  } finally {
    await Promise.all(created.map((id) => request('/action', { method: 'POST', body: JSON.stringify({ command: 'tab.close', args: { id } }) }).catch(() => {})));
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
