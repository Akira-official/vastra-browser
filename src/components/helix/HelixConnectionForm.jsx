import React, { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';

// Ready-made engines. Everything except Gemini speaks the OpenAI chat
// completions format, so a preset is just a base URL plus sensible models.
// Keys are optional for the local ones (Ollama, LM Studio).
export const HELIX_PRESETS = [
  { id: 'gemini', label: 'Google Gemini', provider: 'gemini', note: 'Free tier available · web search grounding · Live voice', keyUrl: 'https://aistudio.google.com/apikey',
    reasonerModel: 'gemma-4-31b-it', plannerModel: 'gemini-3.5-flash-lite', visionModel: 'gemini-3.5-flash-lite' },
  { id: 'openai', label: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', note: 'GPT models with your OpenAI key', keyUrl: 'https://platform.openai.com/api-keys',
    reasonerModel: 'gpt-5', plannerModel: 'gpt-5-mini', visionModel: 'gpt-5-mini' },
  { id: 'anthropic', label: 'Claude', provider: 'openai', baseUrl: 'https://api.anthropic.com/v1', note: 'Anthropic models via their OpenAI-compatible endpoint', keyUrl: 'https://console.anthropic.com/settings/keys',
    reasonerModel: 'claude-sonnet-5-5', plannerModel: 'claude-haiku-5-5', visionModel: 'claude-sonnet-5-5' },
  { id: 'openrouter', label: 'OpenRouter', provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', note: 'One key, hundreds of models', keyUrl: 'https://openrouter.ai/keys',
    reasonerModel: 'openrouter/auto', plannerModel: 'openrouter/auto', visionModel: 'openrouter/auto' },
  { id: 'groq', label: 'Groq', provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', note: 'Very fast open models', keyUrl: 'https://console.groq.com/keys',
    reasonerModel: 'llama-3.3-70b-versatile', plannerModel: 'llama-3.1-8b-instant', visionModel: 'llama-3.3-70b-versatile' },
  { id: 'ollama', label: 'Ollama (local)', provider: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', note: 'Runs on this PC · no key, nothing leaves your machine', keyUrl: '',
    reasonerModel: 'qwen3:14b', plannerModel: 'qwen3:14b', visionModel: 'qwen3:14b' },
  { id: 'lmstudio', label: 'LM Studio (local)', provider: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', note: 'Runs on this PC · start the local server in LM Studio', keyUrl: '',
    reasonerModel: 'local-model', plannerModel: 'local-model', visionModel: 'local-model' },
];

export function presetFor(config) {
  if (!config) return null;
  if (config.provider === 'gemini') return HELIX_PRESETS[0];
  const base = String(config.baseUrl || '').replace(/\/+$/, '');
  return HELIX_PRESETS.find((preset) => preset.baseUrl === base) || null;
}

const field = 'w-full rounded-lg border border-border bg-muted px-2.5 py-2 text-xs outline-none focus:border-accent';
const labelCls = 'mb-1 mt-3 block text-[10px] font-semibold uppercase tracking-wide text-ink-soft';

/**
 * Connect Helix to a model. Shared by the Helix panel and Settings → Helix & AI.
 * Owns its own draft so half-typed edits never touch the live config until
 * Save or Test.
 */
export function HelixConnectionForm({ config, onSaved, notice = '' }) {
  const [draft, setDraft] = useState(config);
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => { setDraft(config); }, [config]);
  useEffect(() => { if (notice) setError(notice); }, [notice]);

  const active = presetFor(draft);
  const choosePreset = (preset) => {
    setStatus('');
    setError('');
    setDraft((value) => ({
      ...value,
      provider: preset.provider,
      baseUrl: preset.baseUrl || value.baseUrl,
      reasonerModel: preset.reasonerModel,
      plannerModel: preset.plannerModel,
      visionModel: preset.visionModel,
    }));
  };

  const save = async () => {
    setError('');
    if (!window.vastra?.agent?.setAiConfig) { setError('AI settings are available in the Vastra desktop app.'); return null; }
    try {
      const next = await window.vastra.agent.setAiConfig({
        provider: draft.provider,
        reasonerModel: draft.reasonerModel || draft.model,
        plannerModel: draft.plannerModel,
        visionModel: draft.visionModel,
        liveModel: draft.liveModel,
        liveVoice: draft.liveVoice,
        baseUrl: draft.baseUrl,
        ...(apiKey ? { apiKey } : {}),
      });
      setApiKey('');
      onSaved?.(next);
      return next;
    } catch (err) {
      setError(err.message || 'Could not save AI settings.');
      return null;
    }
  };

  const test = async () => {
    setBusy(true);
    setStatus('');
    try {
      const saved = await save();
      if (!saved) return;
      const planner = await window.vastra.agent.testAiConnection({ role: 'planner' });
      const reasoner = await window.vastra.agent.testAiConnection({ role: 'reasoner' });
      const fallback = reasoner.fallback ? ` (${reasoner.fallback.from} was limited; fallback verified)` : '';
      setStatus(planner.model === reasoner.model ? `Connected: ${planner.model}` : `Connected: ${planner.model} + ${reasoner.model}${fallback}`);
    } catch (err) {
      setError(err.message || 'Connection test failed.');
    } finally {
      setBusy(false);
    }
  };

  const clearKey = async () => {
    setError('');
    try {
      const next = await window.vastra.agent.setAiConfig({ ...draft, clearApiKey: true });
      setApiKey('');
      onSaved?.(next);
    } catch (err) { setError(err.message || 'Could not clear the API key.'); }
  };

  const local = active && !active.keyUrl;

  return (
    <div>
      <div className="grid grid-cols-2 gap-1.5">
        {HELIX_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => choosePreset(preset)}
            className={cn(
              'rounded-lg border px-2.5 py-2 text-left transition-colors',
              active?.id === preset.id ? 'border-accent/60 bg-accent/10' : 'border-border hover:bg-muted'
            )}
          >
            <div className="text-[11.5px] font-semibold text-ink">{preset.label}</div>
            <div className="mt-0.5 line-clamp-2 text-[9.5px] leading-snug text-ink-soft">{preset.note}</div>
          </button>
        ))}
      </div>

      <label className={labelCls}>
        API key {config.hasApiKey ? '· stored' : ''}
        {active?.keyUrl ? (
          <a href={active.keyUrl} onClick={(event) => { event.preventDefault(); useTabStore.getState().openWeb(active.keyUrl, useWorkspaceStore.getState().activeId); }}
            className="ml-2 normal-case tracking-normal text-accent hover:underline">Get a key →</a>
        ) : null}
      </label>
      <input
        type="password"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        placeholder={config.hasApiKey ? 'Leave blank to keep the stored key' : (local ? 'Not needed for local engines' : 'Paste your API key')}
        className={field}
      />

      {draft.provider === 'openai' ? (
        <>
          <label className={labelCls}>Base URL</label>
          <input value={draft.baseUrl || ''} onChange={(event) => setDraft((value) => ({ ...value, baseUrl: event.target.value }))} placeholder="https://api.openai.com/v1" className={field} />
        </>
      ) : null}

      <label className={labelCls}>Model</label>
      <input value={draft.reasonerModel || draft.model || ''} onChange={(event) => setDraft((value) => ({ ...value, reasonerModel: event.target.value }))} placeholder={active?.reasonerModel || 'model id'} className={field} />

      <button type="button" onClick={() => setShowAdvanced((value) => !value)} className="mt-2 text-[10.5px] font-medium text-ink-soft hover:text-ink">
        {showAdvanced ? 'Hide' : 'Show'} advanced models
      </button>
      {showAdvanced ? (
        <>
          <label className={labelCls}>Fast planner model</label>
          <input value={draft.plannerModel || ''} onChange={(event) => setDraft((value) => ({ ...value, plannerModel: event.target.value }))} className={field} />
          <label className={labelCls}>Vision model</label>
          <input value={draft.visionModel || ''} onChange={(event) => setDraft((value) => ({ ...value, visionModel: event.target.value }))} className={field} />
          {draft.provider === 'gemini' ? (
            <>
              <label className={labelCls}>Live voice model</label>
              <input value={draft.liveModel || ''} onChange={(event) => setDraft((value) => ({ ...value, liveModel: event.target.value }))} placeholder="gemini-3.1-flash-live-preview" className={field} />
              <label className={labelCls}>Live voice</label>
              <input value={draft.liveVoice || ''} onChange={(event) => setDraft((value) => ({ ...value, liveVoice: event.target.value }))} placeholder="Kore" className={field} />
            </>
          ) : null}
        </>
      ) : null}

      {error ? <div className="mt-3 rounded-lg bg-red-500/10 p-2 text-[11px] text-red-500">{error}</div> : null}
      {status ? <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-500/10 p-2 text-[11px] text-emerald-500"><CheckCircle2 size={12} />{status}</div> : null}

      <div className="mt-4 flex gap-2">
        <button type="button" onClick={async () => { if (await save()) setStatus('Saved'); }} className="flex-1 rounded-lg bg-accent py-2 text-xs font-semibold text-accent-fg hover:bg-accent/90">Save</button>
        <button type="button" onClick={test} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-ink-soft hover:bg-muted disabled:opacity-60">
          {busy ? <LoaderCircle size={12} className="animate-spin" /> : null} Test
        </button>
        {config.hasApiKey ? <button type="button" onClick={clearKey} className="rounded-lg border border-border px-3 text-xs text-ink-soft hover:bg-muted">Clear key</button> : null}
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-[10px] text-ink-soft">
        <ShieldCheck size={11} className="text-emerald-500" />
        {config.secureStorage ? 'Keys are encrypted with Windows protection and never leave this PC except to your provider.' : 'Kept in memory only; OS encryption unavailable.'}
      </div>
    </div>
  );
}
