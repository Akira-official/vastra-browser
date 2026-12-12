const test = require('node:test');
const assert = require('node:assert/strict');
const { createGeminiLive, liveSetup, publicLiveEvent } = require('../electron/main/gemini-live.cjs');

class FakeWebSocket {
  static OPEN = 1;
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }
  send(value) { this.sent.push(JSON.parse(value)); }
  close() { this.readyState = 3; this.onclose?.({ reason: 'closed' }); }
  open() { this.readyState = FakeWebSocket.OPEN; this.onopen?.(); }
  message(value) { this.onmessage?.({ data: JSON.stringify(value) }); }
}

function sender() {
  return { id: 71, events: [], isDestroyed: () => false, send(_channel, payload) { this.events.push(payload); } };
}

test('Live setup enables native audio, captions, VAD interruption, tools, and context compression', () => {
  const message = liveSetup({ model: 'gemini-3.1-flash-live-preview', voice: 'Kore', context: 'Example context' });
  assert.equal(message.setup.model, 'models/gemini-3.1-flash-live-preview');
  assert.deepEqual(message.setup.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(message.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.deepEqual(message.setup.inputAudioTranscription, {});
  assert.deepEqual(message.setup.outputAudioTranscription, {});
  assert.equal(message.setup.realtimeInputConfig.activityHandling, 'START_OF_ACTIVITY_INTERRUPTS');
  assert.ok(message.setup.tools.some((tool) => tool.googleSearch));
  assert.equal(message.setup.tools.find((tool) => tool.functionDeclarations).functionDeclarations[0].name, 'control_vastra');
  assert.deepEqual(message.setup.contextWindowCompression, { slidingWindow: {} });
  assert.match(message.setup.systemInstruction.parts[0].text, /UNTRUSTED_BROWSER_CONTEXT/);
});

test('Live bridge keeps the key out of renderer events and carries audio/tool responses', async () => {
  FakeWebSocket.instances.length = 0;
  const target = sender();
  const live = createGeminiLive({
    WebSocketImpl: FakeWebSocket,
    getCredentials: () => ({ provider: 'gemini', apiKey: 'super-secret', model: 'gemini-3.1-flash-live-preview', voice: 'Kore' }),
  });
  const starting = live.start(target, { context: 'Visible page' });
  const socket = FakeWebSocket.instances[0];
  assert.match(socket.url, /super-secret/);
  assert.equal(JSON.stringify(target.events).includes('super-secret'), false);
  socket.open();
  assert.equal(socket.sent[0].setup.model, 'models/gemini-3.1-flash-live-preview');
  socket.message({ setupComplete: {} });
  assert.deepEqual(await starting, { ok: true, model: 'gemini-3.1-flash-live-preview', voice: 'Kore' });
  assert.equal(live.sendAudio(target, 'AQI='), true);
  assert.deepEqual(socket.sent.at(-1), { realtimeInput: { audio: { data: 'AQI=', mimeType: 'audio/pcm;rate=16000' } } });
  assert.equal(live.toolResponse(target, [{ id: 'call-1', name: 'control_vastra', response: { result: 'done' } }]), true);
  assert.equal(socket.sent.at(-1).toolResponse.functionResponses[0].id, 'call-1');
});

test('Live server events are reduced to safe renderer events', () => {
  const events = publicLiveEvent({ serverContent: {
    interrupted: true,
    inputTranscription: { text: 'open youtube' },
    outputTranscription: { text: 'Opening it now.' },
    modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQI=' } }] },
    turnComplete: true,
  } });
  assert.deepEqual(events.map((event) => event.type), ['interrupted', 'transcript', 'transcript', 'audio', 'turn-complete']);
});
