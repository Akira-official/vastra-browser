const fs = require('node:fs');
const path = require('node:path');
const ASSISTANT_NAME = 'Helix Omni';

const DEFAULT_CONFIG = Object.freeze({
  provider: 'gemini',
  model: 'gemma-4-31b-it',
  reasonerModel: 'gemma-4-31b-it',
  plannerModel: 'gemini-3.5-flash-lite',
  visionModel: 'gemini-3.5-flash-lite',
  liveModel: 'gemini-3.1-flash-live-preview',
  liveVoice: 'Kore',
  baseUrl: 'http://127.0.0.1:1234/v1',
  apiKey: '',
});

const PROVIDERS = new Set(['gemini', 'openai']);
const MODEL_ROLES = new Set(['planner', 'reasoner', 'vision']);

class ProviderError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = options.code || 'PROVIDER_ERROR';
    this.status = options.status || 0;
    this.retryAfterMs = options.retryAfterMs || 0;
    this.retryable = !!options.retryable;
    this.model = options.model || '';
  }
}

function cleanText(value, max = 200) {
  return String(value == null ? '' : value).replace(/\0/g, '').trim().slice(0, max);
}

function normalizeBaseUrl(value) {
  const raw = cleanText(value || DEFAULT_CONFIG.baseUrl, 2048).replace(/\/+$/, '');
  const parsed = new URL(raw);
  const loopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    throw new Error('AI endpoints must use HTTPS, except loopback localhost endpoints.');
  }
  parsed.username = '';
  parsed.password = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '');
}

function normalizeConfig(candidate = {}, current = DEFAULT_CONFIG) {
  const provider = PROVIDERS.has(candidate.provider) ? candidate.provider : current.provider;
  const legacyModel = cleanText(candidate.model != null ? candidate.model : current.model, 160)
    || (provider === 'gemini' ? DEFAULT_CONFIG.model : 'local-model');
  const reasonerModel = cleanText(candidate.reasonerModel != null ? candidate.reasonerModel : (candidate.model != null ? candidate.model : current.reasonerModel), 160)
    || legacyModel;
  const plannerModel = cleanText(candidate.plannerModel != null ? candidate.plannerModel : current.plannerModel, 160)
    || (provider === 'gemini' ? DEFAULT_CONFIG.plannerModel : legacyModel);
  const visionModel = cleanText(candidate.visionModel != null ? candidate.visionModel : current.visionModel, 160)
    || plannerModel;
  const liveModel = cleanText(candidate.liveModel != null ? candidate.liveModel : current.liveModel, 160)
    || DEFAULT_CONFIG.liveModel;
  const liveVoice = cleanText(candidate.liveVoice != null ? candidate.liveVoice : current.liveVoice, 80)
    || DEFAULT_CONFIG.liveVoice;
  const baseUrl = normalizeBaseUrl(candidate.baseUrl != null ? candidate.baseUrl : current.baseUrl);
  const apiKey = candidate.clearApiKey
    ? ''
    : (typeof candidate.apiKey === 'string' ? candidate.apiKey.trim().slice(0, 4096) : current.apiKey);
  return { provider, model: reasonerModel, reasonerModel, plannerModel, visionModel, liveModel, liveVoice, baseUrl, apiKey };
}

function publicConfig(config, secureStorage) {
  return {
    assistantName: ASSISTANT_NAME,
    provider: config.provider,
    model: config.reasonerModel,
    reasonerModel: config.reasonerModel,
    plannerModel: config.plannerModel,
    visionModel: config.visionModel,
    liveModel: config.liveModel,
    liveVoice: config.liveVoice,
    baseUrl: config.baseUrl,
    hasApiKey: !!config.apiKey,
    secureStorage: !!secureStorage,
  };
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('AI completion requires at least one message.');
  }
  let total = 0;
  const normalized = messages.slice(-24).map((message) => {
    const role = ['system', 'user', 'assistant'].includes(message?.role) ? message.role : 'user';
    const content = cleanText(message?.content, 18000);
    total += content.length;
    return { role, content };
  });
  if (total > 48000) throw new Error('AI conversation is too large. Vastra stopped it before it could exhaust the provider token window.');
  return normalized;
}

function normalizeImages(payload = {}) {
  const supplied = Array.isArray(payload.images) ? payload.images : (payload.image ? [payload.image] : []);
  return supplied.slice(0, 4).map((value) => {
    const match = String(value || '').match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match || match[2].length > 12_000_000) return null;
    return { mimeType: match[1].toLowerCase(), data: match[2] };
  }).filter(Boolean);
}

function openAiCompletionUrl(baseUrl) {
  const clean = baseUrl.replace(/\/+$/, '');
  return clean.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
}

function retryAfterMs(response, body, detail) {
  const header = Number(response?.headers?.get?.('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header * 1000);
  const typed = body?.error?.details?.find?.((item) => String(item?.['@type'] || '').endsWith('RetryInfo'))?.retryDelay;
  const source = String(typed || detail || '');
  const match = source.match(/(?:retry(?:Delay| in)?[: ]+)?(\d+(?:\.\d+)?)s/i);
  return match ? Math.ceil(Number(match[1]) * 1000) : 0;
}

function classifyProviderError(response, body, detail, model) {
  const status = Number(response?.status || 0);
  const retryMs = retryAfterMs(response, body, detail);
  const raw = String(detail || '').slice(0, 1200);
  if (status === 429) {
    const windowText = /input[_ -]?token|tokens per minute|free_tier_input_token_count/i.test(raw)
      ? 'its rolling input-token limit'
      : 'a temporary provider quota';
    return new ProviderError(`${model} reached ${windowText}${retryMs ? `; retry in about ${Math.ceil(retryMs / 1000)} seconds` : ''}.`, {
      code: 'PROVIDER_RATE_LIMIT', status, retryAfterMs: retryMs, retryable: true, model,
    });
  }
  if (status === 401 || status === 403) return new ProviderError('The provider rejected this API key or project permission. Verify the key in AI settings.', { code: 'PROVIDER_AUTH', status, model });
  if (status === 404 || /model.*not found|not supported/i.test(raw)) return new ProviderError(`The configured model "${model}" is unavailable for this API key.`, { code: 'MODEL_NOT_FOUND', status, model });
  return new ProviderError(`AI provider error (${status || 'network'}): ${raw || 'Unknown provider response'}`, { code: 'PROVIDER_ERROR', status, retryable: status >= 500, model });
}

function createAgentAi({ app, safeStorage, net, log = () => {} }) {
  let cache = null;
  const secureStorage = () => !!safeStorage?.isEncryptionAvailable?.();
  const filePath = () => path.join(app.getPath('userData'), 'vastra-agent-ai.json');

  function read() {
    if (cache) return cache;
    try {
      const envelope = JSON.parse(fs.readFileSync(filePath(), 'utf8'));
      if (!envelope?.encrypted || !secureStorage()) return (cache = { ...DEFAULT_CONFIG });
      const decoded = safeStorage.decryptString(Buffer.from(envelope.encrypted, 'base64'));
      cache = normalizeConfig(JSON.parse(decoded), DEFAULT_CONFIG);
    } catch (error) {
      if (error?.code !== 'ENOENT') log('agent ai config read', error);
      cache = { ...DEFAULT_CONFIG };
    }
    return cache;
  }

  function write(candidate) {
    const next = normalizeConfig(candidate, read());
    cache = next;
    if (!secureStorage()) return publicConfig(next, false);
    const encrypted = safeStorage.encryptString(JSON.stringify(next)).toString('base64');
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify({ version: 2, encrypted }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temporary, target);
    return publicConfig(next, true);
  }

  function getConfig() {
    return publicConfig(read(), secureStorage());
  }

  // Main-process only. Never expose this value through preload/IPC.
  function getLiveCredentials() {
    const config = read();
    return { provider: config.provider, apiKey: config.apiKey, model: config.liveModel, voice: config.liveVoice };
  }

  async function fetchJson(url, options, model) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await net.fetch(url, { ...options, signal: controller.signal });
      const text = await response.text();
      let body = null;
      try { body = JSON.parse(text); } catch {}
      if (!response.ok) {
        const detail = body?.error?.message || body?.error || text || `HTTP ${response.status}`;
        throw classifyProviderError(response, body, detail, model);
      }
      return body;
    } catch (error) {
      if (error?.name === 'AbortError') throw new ProviderError('The model connection timed out after 60 seconds. Check the provider or choose a faster model.', { code: 'PROVIDER_TIMEOUT', retryable: true, model });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function completeGemini(config, messages, images, model, role, options = {}) {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    if (images.length) {
      const lastUser = [...contents].reverse().find((item) => item.role === 'user');
      if (lastUser) lastUser.parts.push(...images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } })));
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body = await fetchJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        // Plain-text answers (explain, summarise, compare) skip the JSON
        // planner contract; grounded answers add Google Search as a tool.
        tools: options.grounding ? [{ google_search: {} }] : undefined,
        generationConfig: options.format === 'text'
          ? { temperature: 0.3, candidateCount: 1, maxOutputTokens: 8192 }
          : { temperature: 0.1, responseMimeType: 'application/json', candidateCount: 1, maxOutputTokens: role === 'reasoner' ? 4096 : 2600 },
      }),
    }, model);
    const candidate = body?.candidates?.[0];
    const text = candidate?.content?.parts?.map((part) => part.text || '').join('').trim();
    if (!text) throw new ProviderError(body?.promptFeedback?.blockReason || 'The AI provider returned an empty response.', { code: 'PROVIDER_EMPTY', model });
    const sources = (candidate?.groundingMetadata?.groundingChunks || [])
      .map((chunk) => chunk?.web)
      .filter((web) => web?.uri)
      .slice(0, 12)
      .map((web) => ({ url: String(web.uri), title: cleanText(web.title || '', 200) }));
    return { text, provider: config.provider, model, role, assistantName: ASSISTANT_NAME, ...(sources.length ? { sources } : {}) };
  }

  async function complete(payload = {}) {
    const config = read();
    const messages = normalizeMessages(payload.messages);
    const images = normalizeImages(payload);
    const role = MODEL_ROLES.has(payload.role) ? payload.role : (images.length ? 'vision' : 'planner');
    const options = { format: payload.format === 'text' ? 'text' : 'json', grounding: payload.grounding === true };
    if (config.provider === 'gemini') {
      if (!config.apiKey) throw new Error(`Add a Gemini API key in ${ASSISTANT_NAME} settings first.`);
      // Search grounding is a Gemini-model feature (Gemma has no tools), so
      // grounded requests always go to the planner lane.
      const selectedModel = options.grounding
        ? config.plannerModel
        : (role === 'reasoner' ? config.reasonerModel : (role === 'vision' ? config.visionModel : config.plannerModel));
      if (options.grounding) {
        try {
          return await completeGemini(config, messages, images, selectedModel, role, options);
        } catch (error) {
          // Without search (unsupported, or its separate quota used up) the
          // answer still comes back from the same model, ungrounded and
          // flagged. Only if that model is busy too does the reasoner step in.
          log('agent ai grounding unavailable', { model: selectedModel, code: error?.code });
          const plain = { ...options, grounding: false };
          try {
            const result = await completeGemini(config, messages, images, selectedModel, role, plain);
            return { ...result, grounded: false };
          } catch (plainError) {
            const busy = plainError?.code === 'PROVIDER_RATE_LIMIT' || plainError?.code === 'PROVIDER_TIMEOUT';
            if (!busy || config.reasonerModel === selectedModel) throw plainError;
            const result = await completeGemini(config, messages, images, config.reasonerModel, role, plain);
            return { ...result, grounded: false, fallback: { from: selectedModel, reason: plainError.code } };
          }
        }
      }
      try {
        return await completeGemini(config, messages, images, selectedModel, role, options);
      } catch (error) {
        // A busy, overloaded or timed-out model falls back to the fast planner model.
        const canFallback = (error?.code === 'PROVIDER_RATE_LIMIT' || error?.code === 'PROVIDER_TIMEOUT' || (error?.code === 'PROVIDER_ERROR' && error?.status >= 500)) && selectedModel !== config.plannerModel;
        if (!canFallback) throw error;
        log('agent ai model fallback', { from: selectedModel, to: config.plannerModel, retryAfterMs: error.retryAfterMs });
        const result = await completeGemini(config, messages, images, config.plannerModel, role, options);
        return { ...result, fallback: { from: selectedModel, reason: error.code, retryAfterMs: error.retryAfterMs } };
      }
    }

    const model = config.reasonerModel;
    const headers = { 'Content-Type': 'application/json' };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    const openAiMessages = images.length ? messages.map((message, index) => {
      if (index !== messages.length - 1 || message.role !== 'user') return message;
      return { ...message, content: [{ type: 'text', text: message.content }, ...images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.data}` } }))] };
    }) : messages;
    const body = await fetchJson(openAiCompletionUrl(config.baseUrl), {
      method: 'POST', headers,
      body: JSON.stringify({ model, messages: openAiMessages, temperature: options.format === 'text' ? 0.3 : 0.1, max_tokens: options.format === 'text' ? 8192 : 4096, stream: false }),
    }, model);
    const text = body?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new ProviderError('The OpenAI-compatible provider returned an empty response.', { code: 'PROVIDER_EMPTY', model });
    return { text: text.trim(), provider: config.provider, model, role, assistantName: ASSISTANT_NAME };
  }

  async function testConnection(payload = {}) {
    const role = MODEL_ROLES.has(payload.role) ? payload.role : 'planner';
    const result = await complete({ role, messages: [{ role: 'user', content: 'Return exactly this JSON object and nothing else: {"status":"done","message":"connection ok","actions":[]}' }] });
    return { ok: true, provider: result.provider, model: result.model, fallback: result.fallback || null };
  }

  return { getConfig, getLiveCredentials, setConfig: write, complete, testConnection };
}

module.exports = {
  ASSISTANT_NAME,
  DEFAULT_CONFIG,
  ProviderError,
  classifyProviderError,
  createAgentAi,
  normalizeBaseUrl,
  normalizeConfig,
  normalizeImages,
  normalizeMessages,
  openAiCompletionUrl,
};
