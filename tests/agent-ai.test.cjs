const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  ASSISTANT_NAME, createAgentAi, normalizeBaseUrl, openAiCompletionUrl,
} = require('../electron/main/agent-ai.cjs');

function fixture(responseBody) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-agent-ai-'));
  const calls = [];
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value, 'utf8'),
    decryptString: (value) => value.toString('utf8'),
  };
  const net = {
    fetch: async (url, options) => {
      calls.push({ url, options });
      const next = typeof responseBody === 'function' ? responseBody(calls.length, url, options) : responseBody;
      return next?.ok === false
        ? { status: next.status, ok: false, headers: { get: (name) => next.headers?.[name.toLowerCase()] || null }, text: async () => JSON.stringify(next.body) }
        : { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(next) };
    },
  };
  const ai = createAgentAi({ app: { getPath: () => root }, safeStorage, net });
  return { ai, calls, root };
}

test('AI config is encrypted and never exposes the stored key', async (t) => {
  const { ai, root } = fixture({ candidates: [{ content: { parts: [{ text: '{"status":"done"}' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const saved = ai.setConfig({ provider: 'gemini', model: 'gemma-4-31b-it', apiKey: 'secret-key' });
  assert.equal(saved.hasApiKey, true);
  assert.equal(saved.assistantName, ASSISTANT_NAME);
  assert.equal(saved.liveModel, 'gemini-3.1-flash-live-preview');
  assert.equal(Object.hasOwn(saved, 'apiKey'), false);
  const disk = fs.readFileSync(path.join(root, 'vastra-agent-ai.json'), 'utf8');
  assert.equal(disk.includes('secret-key'), false);
});

test('Gemini role routing uses Gemma for reasoning and Flash Lite for planning', async (t) => {
  const { ai, calls, root } = fixture({ candidates: [{ content: { parts: [{ text: '{"status":"done"}' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key', reasonerModel: 'gemma-4-31b-it', plannerModel: 'gemini-3.5-flash-lite' });
  await ai.complete({ role: 'reasoner', messages: [{ role: 'user', content: 'Plan' }] });
  await ai.complete({ role: 'planner', messages: [{ role: 'user', content: 'Act' }] });
  assert.match(calls[0].url, /gemma-4-31b-it/);
  assert.match(calls[1].url, /gemini-3.5-flash-lite/);
});

test('screenshots are sent as Gemini inline data without entering message text', async (t) => {
  const { ai, calls, root } = fixture({ candidates: [{ content: { parts: [{ text: '{"status":"done"}' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key' });
  await ai.complete({ role: 'vision', images: ['data:image/png;base64,aGVsbG8='], messages: [{ role: 'user', content: 'Inspect' }] });
  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body.contents[0].parts[1].inlineData, { mimeType: 'image/png', data: 'aGVsbG8=' });
});

test('a Gemma TPM rejection falls back to Flash Lite and reports the switch', async (t) => {
  const { ai, calls, root } = fixture((call) => call === 1
    ? { ok: false, status: 429, body: { error: { message: 'Quota exceeded for generate_content_free_tier_input_token_count. Please retry in 12.5s' } } }
    : { candidates: [{ content: { parts: [{ text: '{"status":"done"}' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key' });
  const result = await ai.complete({ role: 'reasoner', messages: [{ role: 'user', content: 'Plan' }] });
  assert.equal(result.model, 'gemini-3.5-flash-lite');
  assert.equal(result.fallback.from, 'gemma-4-31b-it');
  assert.equal(result.fallback.retryAfterMs, 12500);
  assert.match(calls[1].url, /gemini-3.5-flash-lite/);
});

test('Gemini completion uses the protected key header and returns model text', async (t) => {
  const { ai, calls, root } = fixture({ candidates: [{ content: { parts: [{ text: '{"status":"done","message":"ok"}' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key' });
  const result = await ai.complete({ messages: [{ role: 'user', content: 'Open example.com' }] });
  assert.match(result.text, /done/);
  assert.equal(calls[0].options.headers['x-goog-api-key'], 'secret-key');
  assert.equal(calls[0].url.includes('secret-key'), false);
});

test('OpenAI-compatible URLs allow HTTPS or loopback HTTP only', () => {
  assert.equal(normalizeBaseUrl('http://127.0.0.1:1234/v1'), 'http://127.0.0.1:1234/v1');
  assert.equal(openAiCompletionUrl('https://api.example.com/v1'), 'https://api.example.com/v1/chat/completions');
  assert.throws(() => normalizeBaseUrl('http://example.com/v1'), /must use HTTPS/);
});

test('text answers skip the JSON contract and grounded answers return their sources', async (t) => {
  const { ai, calls, root } = fixture({
    candidates: [{
      content: { parts: [{ text: '## Answer\nParis.' }] },
      groundingMetadata: { groundingChunks: [{ web: { uri: 'https://example.com/paris', title: 'Example' } }, { retrievedContext: {} }] },
    }],
  });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key' });
  const result = await ai.complete({ role: 'reasoner', format: 'text', grounding: true, messages: [{ role: 'user', content: 'Capital of France?' }] });
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.generationConfig.responseMimeType, undefined);
  assert.deepEqual(body.tools, [{ google_search: {} }]);
  // Grounding needs a Gemini model, so it goes to the planner lane, not Gemma.
  assert.match(calls[0].url, /gemini-3.5-flash-lite/);
  assert.deepEqual(result.sources, [{ url: 'https://example.com/paris', title: 'Example' }]);
});

test('a model without the search tool still answers, ungrounded', async (t) => {
  const { ai, calls, root } = fixture((call) => call === 1
    ? { ok: false, status: 400, body: { error: { message: 'Search grounding is not supported for this model.' } } }
    : { candidates: [{ content: { parts: [{ text: 'Plain answer' }] } }] });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  ai.setConfig({ provider: 'gemini', apiKey: 'secret-key' });
  const result = await ai.complete({ format: 'text', grounding: true, messages: [{ role: 'user', content: 'Q' }] });
  assert.equal(result.text, 'Plain answer');
  assert.equal(result.grounded, false);
  assert.equal(JSON.parse(calls[1].options.body).tools, undefined);
});
