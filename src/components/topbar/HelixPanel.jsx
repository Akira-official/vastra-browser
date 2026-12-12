import React, { useEffect, useMemo, useRef, useState } from 'react';
import { startVoice, VOICE_MESSAGES } from '@/features/voice/voice';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot, CheckCircle2, ChevronDown, ChevronLeft, Copy, Eye, Globe2, History, KeyRound, Layers3, ListChecks, LoaderCircle, Mic, MicOff,
  MessageSquare, Pause, Play, Radio, RotateCcw, Scale, Send, Settings, ShieldAlert, ShieldCheck, Sparkles, Square, Trash2, UserRound, Volume2, X,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { usePrefsStore } from '@/store/prefsStore';
import { openAIPanel } from '@/features/ai/aiActions';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { ASSISTANT_NAME, executableCapabilityEntries, runAgentGoal, runLocalQuickAction } from '@/features/agent/agentRuntime';
import { buildTaskPreview, checkpointTabs, safeOrigin, traceSummary } from '@/features/agent/agentControls';
import { collectTabPages, researchMessages, selectionMessages, selectionTaskLabel, tabsMessages } from '@/features/agent/helixDirect';
import { HelixConnectionForm } from '@/components/helix/HelixConnectionForm';

const HISTORY_KEY = 'vastra.agent.history.v2';
const MEMORY_KEY = 'vastra.agent.memory.v1';
const ROUTINES_KEY = 'vastra.agent.routines.v1';
const DEFAULT_CONFIG = {
  provider: 'gemini', model: 'gemma-4-31b-it', reasonerModel: 'gemma-4-31b-it',
  plannerModel: 'gemini-3.5-flash-lite', visionModel: 'gemini-3.5-flash-lite',
  liveModel: 'gemini-3.1-flash-live-preview', liveVoice: 'Kore',
  baseUrl: 'http://127.0.0.1:1234/v1', hasApiKey: false, secureStorage: true,
};

function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function base64ToPcm(base64) {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Int16Array(buffer);
}

function resamplePcm16(input, inputRate, outputRate = 16000) {
  if (!input?.length || !inputRate) return new Int16Array();
  const ratio = inputRate / outputRate;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const output = new Int16Array(length);
  for (let index = 0; index < length; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((index + 1) * ratio)));
    let sum = 0;
    for (let source = start; source < end; source += 1) sum += input[source];
    const sample = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    output[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return output;
}

function readHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function readMemory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MEMORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

function readRoutines() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ROUTINES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch { return []; }
}

function PlanPreviewCard({ preview, onRun, onCancel }) {
  return <div className="rounded-xl border border-accent/30 bg-accent/[0.07] p-3 text-left" role="dialog" aria-label="Review Helix task plan">
    <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-accent"><Eye size={14} /> Review before Helix starts</div>
    <p className="text-[11px] leading-relaxed text-ink-soft">{preview.reasons.join(' ') || 'Review the task and available context.'}</p>
    <ol className="my-2 list-decimal space-y-1 pl-4 text-[10.5px] text-ink">{preview.expected.map((step) => <li key={step}>{step}</li>)}</ol>
    <div className="mb-3 flex flex-wrap gap-1.5 text-[9.5px] text-ink-soft">
      {preview.currentSite ? <span className="rounded-full bg-surface px-2 py-1">Site: {preview.currentSite}</span> : null}
      <span className="rounded-full bg-surface px-2 py-1">{preview.pagesShared} shared {preview.pagesShared === 1 ? 'page' : 'pages'}</span>
      {preview.approvalLikely ? <span className="rounded-full bg-amber-500/10 px-2 py-1 text-amber-600">Approval expected</span> : null}
    </div>
    <div className="flex gap-2"><button type="button" onClick={onRun} className="flex-1 rounded-lg bg-accent px-3 py-2 text-[11px] font-semibold text-accent-fg">Run this plan</button><button type="button" onClick={onCancel} className="rounded-lg border border-border px-3 py-2 text-[11px] font-semibold text-ink-soft">Cancel</button></div>
  </div>;
}

function actionLabel(action) {
  const target = action.args?.url || action.args?.selector || action.args?.elementId || '';
  return `${action.command}${target ? ` · ${String(target).slice(0, 64)}` : ''}`;
}

function friendlyActionLabel(action) {
  const command = String(action?.command || '');
  if (/^(?:task\.search|search\.)/.test(command)) return 'Searching the web';
  if (/^(?:task\.open|tab\.create|navigation\.go)/.test(command)) return 'Opening a page';
  if (/^(?:page\.|extract\.|content\.)/.test(command)) return 'Reading the page';
  if (/^media\./.test(command)) return 'Checking the media';
  if (/^(?:forms\.|interaction\.type|element\.type)/.test(command)) return 'Filling in the page';
  if (/^(?:interaction\.|element\.|task\.find_and_click)/.test(command)) return 'Using the page';
  if (/^(?:screenshot\.|vision\.)/.test(command)) return 'Looking at the screen';
  if (/^(?:tab\.|window\.|navigation\.|scroll\.)/.test(command)) return 'Controlling the browser';
  return 'Completing the task';
}

function openMarkdownLink(event, href) {
  event.preventDefault();
  try {
    const url = new URL(String(href || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return;
    useTabStore.getState().openWeb(url.href, useWorkspaceStore.getState().activeId || 'personal');
  } catch {}
}

const markdownComponents = {
  h1: ({ children }) => <h1 className="mb-2 mt-3 text-sm font-bold first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-1.5 mt-3 text-[13px] font-bold first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-1 mt-2.5 text-xs font-semibold first:mt-0">{children}</h3>,
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-4">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-accent/50 pl-2.5 text-ink-soft">{children}</blockquote>,
  a: ({ href, children }) => <a href={href} onClick={(event) => openMarkdownLink(event, href)} className="font-medium text-accent underline decoration-accent/35 underline-offset-2 hover:decoration-accent">{children}</a>,
  code: ({ className, children }) => className ? <code className={className}>{children}</code> : <code className="rounded bg-surface/80 px-1 py-0.5 font-mono text-[10.5px]">{children}</code>,
  pre: ({ children }) => <pre className="my-2 max-w-full overflow-x-auto rounded-lg bg-surface/90 p-2.5 font-mono text-[10px] leading-relaxed">{children}</pre>,
  table: ({ children }) => <table className="my-2 w-full border-collapse text-[10.5px]">{children}</table>,
  th: ({ children }) => <th className="border border-border px-1.5 py-1 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-1.5 py-1 align-top">{children}</td>,
};

function AssistantMessage({ message, working }) {
  const text = message.text || (working ? 'Working…' : '');
  const activities = Array.isArray(message.activities) ? message.activities : [];
  const sources = Array.isArray(message.sources) ? message.sources : [];
  const speak = () => {
    if (!text || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/[#*_`>\[\]()]/g, ' ')));
  };
  return <div className="max-w-[92%] rounded-2xl rounded-tl-sm border border-border/40 bg-muted px-3 py-2.5 text-xs leading-relaxed text-ink">
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{text}</ReactMarkdown>
    {text && !working ? <div className="mt-2 flex items-center gap-1 border-t border-border/40 pt-1.5">
      <button type="button" title="Copy answer" onClick={() => window.vastra?.clipboard?.writeText?.(text)} className="rounded p-1 text-ink-soft hover:bg-surface hover:text-ink"><Copy size={11} /></button>
      <button type="button" title="Read answer aloud" onClick={speak} className="rounded p-1 text-ink-soft hover:bg-surface hover:text-ink"><Volume2 size={11} /></button>
    </div> : null}
    {sources.length ? <div className="mt-2 border-t border-border/40 pt-2">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">Sources</div>
      <div className="flex flex-wrap gap-1">{sources.map((source, index) => {
        let host = source.title || '';
        try { host ||= new URL(source.url).hostname.replace(/^www\./, ''); } catch {}
        return <a key={`${source.url}-${index}`} href={source.url} onClick={(event) => openMarkdownLink(event, source.url)} title={source.url} className="max-w-[160px] truncate rounded-full border border-border/60 bg-surface/70 px-2 py-0.5 text-[10px] text-ink-soft hover:border-accent/40 hover:text-accent">{index + 1}. {host}</a>;
      })}</div>
    </div> : null}
    {activities.length ? <details className="mt-2 border-t border-border/40 pt-2 text-[10.5px] text-ink-soft">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium"><ChevronDown size={11} /> What Helix checked ({activities.length})</summary>
      <ul className="mt-1.5 space-y-1 pl-4">{activities.map((item, index) => <li key={`${item}-${index}`} className="list-disc">{item}</li>)}</ul>
    </details> : null}
  </div>;
}

function ApprovalCard({ approval, onDecision }) {
  const action = approval?.action || { command: approval?.command, args: approval?.args || {} };
  return (
    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-left" role="alert" aria-live="assertive">
      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400"><ShieldAlert size={14} /> Your approval is required</div>
      <p className="mb-2 text-[11px] leading-relaxed text-ink">{approval?.risk?.reason || approval?.reason || 'This action can change data or share information.'}</p>
      <div className="mb-3 rounded-md bg-surface/70 px-2 py-1.5 font-mono text-[10px] text-ink-soft">{actionLabel(action)}</div>
      <div className="flex gap-2">
        <button type="button" onClick={() => onDecision(true)} className="flex-1 rounded-lg bg-amber-500 px-3 py-2 text-[11px] font-semibold text-white hover:bg-amber-600">Approve once</button>
        <button type="button" onClick={() => onDecision(false)} className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-[11px] font-semibold text-ink-soft hover:bg-muted hover:text-ink">Deny</button>
      </div>
    </div>
  );
}

export function HelixPanel() {
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  // "Ask Helix" from elsewhere (new-tab widget) arrives as a draft prompt.
  const helixDraft = useUIStore((s) => s.helixDraft);
  useEffect(() => {
    if (helixDraft) setInputValue(useUIStore.getState().consumeHelixDraft());
  }, [helixDraft]);
  const [loading, setLoading] = useState(false);
  const [activity, setActivity] = useState('Ready');
  const [activeSkills, setActiveSkills] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [historyList, setHistoryList] = useState(readHistory);
  const [memoryList, setMemoryList] = useState(readMemory);
  const [routines, setRoutines] = useState(readRoutines);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [researchMode, setResearchMode] = useState(false);
  const helixRequest = useUIStore((s) => s.helixRequest);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeId);
  const [configError, setConfigError] = useState('');
  const [capabilities, setCapabilities] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(null);
  const [pendingPlan, setPendingPlan] = useState(null);
  const [controls, setControls] = useState({ paused: false, sites: [], defaults: { read: 'allow', interact: 'allow', sensitive: 'ask' } });
  const [showControls, setShowControls] = useState(false);
  const [lastRun, setLastRun] = useState(null);
  const [activityLog, setActivityLog] = useState([]);
  const [researchLanes, setResearchLanes] = useState([]);
  const [showContext, setShowContext] = useState(false);
  const [sharedTabIds, setSharedTabIds] = useState([]);
  const [contextTouched, setContextTouched] = useState(false);
  const [listening, setListening] = useState(false);
  const [liveState, setLiveState] = useState('idle');
  const [liveMuted, setLiveMuted] = useState(false);
  const [liveCaptions, setLiveCaptions] = useState([]);
  const [liveError, setLiveError] = useState('');
  const chatEndRef = useRef(null);
  const abortRef = useRef(null);
  const approvalResolverRef = useRef(null);
  const liveMediaRef = useRef(null);
  const livePlaybackRef = useRef({ context: null, nextTime: 0, sources: new Set() });
  const liveToolRunnerRef = useRef(null);
  const liveMutedRef = useRef(false);
  const executableCount = useMemo(() => executableCapabilityEntries(capabilities).length, [capabilities]);
  const tabs = useTabStore((state) => state.tabs);
  const activeTabId = useTabStore((state) => state.activeId);
  const webTabs = useMemo(() => tabs.filter((tab) => tab.kind === 'web' && !tab.incognito).slice(-20).reverse(), [tabs]);
  const activeOrigin = useMemo(() => safeOrigin(tabs.find((tab) => tab.id === activeTabId)?.url), [activeTabId, tabs]);
  const activeSiteRules = useMemo(() => controls.sites?.find((site) => site.origin === activeOrigin) || {}, [activeOrigin, controls.sites]);

  useEffect(() => {
    if (!contextTouched) setSharedTabIds(activeTabId && webTabs.some((tab) => tab.id === activeTabId) ? [activeTabId] : []);
  }, [activeTabId, contextTouched, webTabs]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => chatEndRef.current?.scrollIntoView({ behavior: loading ? 'auto' : 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [messages.length, loading, pendingApproval]);

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(historyList));
  }, [historyList]);

  useEffect(() => {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memoryList));
  }, [memoryList]);

  useEffect(() => {
    localStorage.setItem(ROUTINES_KEY, JSON.stringify(routines));
  }, [routines]);

  useEffect(() => {
    let alive = true;
    const configPromise = window.vastra?.agent?.getAiConfig?.();
    const capabilityPromise = window.vastra?.agent?.getCapabilities?.();
    const controlsPromise = window.vastra?.agent?.getControls?.();
    const approvalsPromise = window.vastra?.agent?.getApprovals?.();
    Promise.allSettled([configPromise, capabilityPromise, controlsPromise, approvalsPromise]).then(([configResult, capabilityResult, controlsResult, approvalsResult]) => {
      if (!alive) return;
      if (configResult.status === 'fulfilled' && configResult.value) {
        setConfig(configResult.value);
      }
      setConfigLoaded(true);
      if (capabilityResult.status === 'fulfilled' && capabilityResult.value) setCapabilities(capabilityResult.value);
      if (controlsResult.status === 'fulfilled' && controlsResult.value) setControls(controlsResult.value);
      const waiting = approvalsResult.status === 'fulfilled' && Array.isArray(approvalsResult.value) ? approvalsResult.value[0] : null;
      if (waiting) setPendingApproval({ ...waiting, external: true });
    });
    const offApproval = window.vastra?.agent?.onApprovalRequested?.((approval) => {
      if (alive && !approvalResolverRef.current) setPendingApproval({ ...approval, external: true });
    });
    return () => {
      alive = false;
      offApproval?.();
      abortRef.current?.abort();
      approvalResolverRef.current?.(false);
      approvalResolverRef.current = null;
    };
  }, []);

  const flushLivePlayback = () => {
    const playback = livePlaybackRef.current;
    for (const source of playback.sources) { try { source.stop(); } catch {} }
    playback.sources.clear();
    playback.nextTime = playback.context?.currentTime || 0;
  };

  const playLiveAudio = async (data, mimeType) => {
    if (!data) return;
    const rate = Number(/rate=(\d+)/i.exec(String(mimeType || ''))?.[1] || 24000);
    const playback = livePlaybackRef.current;
    playback.context ||= new AudioContext({ sampleRate: rate });
    if (playback.context.state === 'suspended') await playback.context.resume();
    const samples = base64ToPcm(data);
    const buffer = playback.context.createBuffer(1, samples.length, rate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) channel[index] = samples[index] / 32768;
    const source = playback.context.createBufferSource();
    source.buffer = buffer;
    source.connect(playback.context.destination);
    playback.nextTime = Math.max(playback.nextTime, playback.context.currentTime + 0.02);
    source.start(playback.nextTime);
    playback.nextTime += buffer.duration;
    playback.sources.add(source);
    source.onended = () => playback.sources.delete(source);
    setLiveState('speaking');
  };

  const appendLiveCaption = (role, text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    setLiveCaptions((current) => {
      const next = [...current];
      const last = next.at(-1);
      if (last?.role === role) {
        if (last.text === clean) return current;
        last.text = clean.startsWith(last.text) ? clean : `${last.text} ${clean}`.slice(-4000);
      } else next.push({ id: crypto.randomUUID(), role, text: clean });
      return next.slice(-12);
    });
  };

  useEffect(() => {
    const off = window.vastra?.agent?.live?.onEvent?.((event) => {
      if (event.type === 'status') setLiveState(event.status || 'connecting');
      if (event.type === 'ready') setLiveState('listening');
      if (event.type === 'audio') playLiveAudio(event.data, event.mimeType).catch(() => setLiveError('Could not play Gemini audio.'));
      if (event.type === 'transcript') appendLiveCaption(event.role, event.text);
      if (event.type === 'text') appendLiveCaption('assistant', event.text);
      if (event.type === 'interrupted') { flushLivePlayback(); setLiveState('listening'); }
      if (event.type === 'turn-complete') setLiveState('listening');
      if (event.type === 'error') { setLiveError(event.message || 'Gemini Live failed.'); setLiveState('error'); }
      if (event.type === 'closed' && !event.expected) { setLiveError(event.reason || 'Gemini Live disconnected.'); setLiveState('error'); }
      if (event.type === 'tool-call') liveToolRunnerRef.current?.(event.calls || []);
    });
    return () => off?.();
  }, []);

  const stopLiveMedia = async () => {
    const media = liveMediaRef.current;
    liveMediaRef.current = null;
    if (media) {
      try { media.node?.disconnect(); } catch {}
      try { media.source?.disconnect(); } catch {}
      for (const track of media.stream?.getTracks?.() || []) track.stop();
      try { await media.context?.close(); } catch {}
    }
    flushLivePlayback();
    const playback = livePlaybackRef.current;
    try { await playback.context?.close(); } catch {}
    livePlaybackRef.current = { context: null, nextTime: 0, sources: new Set() };
  };

  const stopLive = async () => {
    await stopLiveMedia();
    try { await window.vastra?.agent?.live?.stop?.(); } catch {}
    setLiveState('idle');
    setLiveMuted(false);
    liveMutedRef.current = false;
  };

  useEffect(() => () => {
    stopLiveMedia();
    window.vastra?.agent?.live?.stop?.();
  }, []);

  const startLiveMicrophone = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const node = context.createScriptProcessor(2048, 1, 1);
    const silent = context.createGain();
    silent.gain.value = 0;
    node.onaudioprocess = (event) => {
      if (liveMutedRef.current) return;
      const pcm = resamplePcm16(event.inputBuffer.getChannelData(0), context.sampleRate, 16000);
      if (pcm.length) window.vastra?.agent?.live?.sendAudio?.(bytesToBase64(new Uint8Array(pcm.buffer)));
    };
    source.connect(node);
    node.connect(silent);
    silent.connect(context.destination);
    liveMediaRef.current = { stream, context, source, node, silent };
  };

  const startLive = async () => {
    if (!config.hasApiKey || config.provider !== 'gemini') { setShowConfig(true); setConfigError('Gemini Live needs a Gemini API key. Save one here first.'); return; }
    setLiveError('');
    setLiveCaptions([]);
    setLiveState('connecting');
    try {
      const selected = sharedTabIds.slice(0, 10);
      const observations = await Promise.all(selected.map((id) => window.vastra.agent.observe({ id, screenshot: false, detail: 'fast' }).catch(() => null)));
      const context = observations.filter(Boolean).map((raw) => {
        const value = raw?.result || raw || {};
        return { title: value.activeTab?.title, url: value.activeTab?.url, text: String(value.page?.textSample || '').slice(0, 1200) };
      });
      await window.vastra.agent.live.start({ context: JSON.stringify(context), voice: config.liveVoice || 'Kore' });
      await startLiveMicrophone();
      setLiveState('listening');
    } catch (error) {
      await stopLiveMedia();
      try { await window.vastra?.agent?.live?.stop?.(); } catch {}
      setLiveError(error.message || 'Could not start Gemini Live.');
      setLiveState('error');
    }
  };

  const toggleLiveMute = async () => {
    const next = !liveMuted;
    setLiveMuted(next);
    liveMutedRef.current = next;
    for (const track of liveMediaRef.current?.stream?.getAudioTracks?.() || []) track.enabled = !next;
    if (next) await window.vastra?.agent?.live?.endAudio?.();
    setLiveState(next ? 'muted' : 'listening');
  };

  const updateAssistant = (id, updater) => {
    setMessages((current) => current.map((message) => (
      message.id === id ? { ...message, text: updater(message.text) } : message
    )));
  };

  const handleClearHistory = () => {
    setHistoryList([]);
    setMessages([]);
    localStorage.removeItem(HISTORY_KEY);
  };

  const stopTask = () => {
    approvalResolverRef.current?.(false);
    approvalResolverRef.current = null;
    setPendingApproval(null);
    abortRef.current?.abort();
    setActivity('Stopping…');
  };

  // One model call, no page actions: selection help, tab summaries,
  // comparisons and grounded research. Much faster than the agent loop, and
  // on the fast model lane by default (large context, answers in seconds).
  const runDirect = async ({ userText, messages: modelMessages, grounding = false, activityText = 'Thinking…', role = 'planner' }) => {
    if (loading) return;
    const userMessage = { id: crypto.randomUUID(), role: 'user', text: userText };
    const assistantId = crypto.randomUUID();
    const assistantMessage = { id: assistantId, role: 'assistant', text: '', activities: [] };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    if (!(config.provider === 'openai' || config.hasApiKey)) {
      const text = 'Connect a model first: add your Gemini API key, or point Helix at any OpenAI-compatible engine (OpenAI, Claude, OpenRouter, Groq, Ollama, LM Studio). It takes a minute in **Settings → Helix & AI**.';
      setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, text } : message));
      setShowConfig(true);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setActivity(activityText);
    setActivityLog([]);
    setResearchLanes([]);
    let finalText = '';
    let sources = [];
    try {
      const result = await window.vastra.agent.complete(modelMessages, { role, format: 'text', grounding: grounding && config.provider === 'gemini' });
      if (controller.signal.aborted) throw Object.assign(new Error('Task stopped.'), { name: 'AbortError' });
      finalText = String(result?.text || '').trim() || 'The model returned an empty answer.';
      if (grounding && result?.grounded === false) finalText += "\n\n> Live web search was unavailable just now, so this answer comes from the model's own knowledge and may miss the latest news.";
      else if (grounding && config.provider !== 'gemini') finalText += "\n\n> Live web search needs a Gemini connection; this answer comes from the model's own knowledge.";
      sources = Array.isArray(result?.sources) ? result.sources : [];
      setActivity('Done');
    } catch (error) {
      const stopped = error?.name === 'AbortError';
      finalText = stopped ? 'Task stopped.' : `Could not get an answer: ${error.message}`;
      setActivity(stopped ? 'Stopped' : 'Failed');
    } finally {
      abortRef.current = null;
      setLoading(false);
      setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, text: finalText, sources } : message));
      const savedAssistant = { ...assistantMessage, text: finalText, sources };
      setHistoryList((current) => [{
        id: crypto.randomUUID(), title: userText.slice(0, 48), messages: [userMessage, savedAssistant],
        goal: userText, trace: [], ok: true, createdAt: Date.now(),
      }, ...current].slice(0, 20));
    }
  };

  // Summarise or compare tabs. Uses the pages shared with Helix when there are
  // enough of them, otherwise every web tab in the current space (max 10).
  const runTabs = async (mode, question = '') => {
    if (loading) return;
    const shared = webTabs.filter((tab) => sharedTabIds.includes(tab.id));
    const minimum = mode === 'compare' ? 2 : 1;
    const inSpace = tabs.filter((tab) => tab.kind === 'web' && !tab.incognito && tab.workspaceId === activeWorkspaceId);
    const chosen = (shared.length >= minimum ? shared : inSpace).slice(0, 10);
    if (chosen.length < minimum) {
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', text: mode === 'compare' ? 'Open at least two pages to compare, for example two product pages, then ask again.' : 'Open a webpage first and Helix will summarise it.' }]);
      return;
    }
    setActivity(`Reading ${chosen.length} ${chosen.length === 1 ? 'tab' : 'tabs'}…`);
    const pages = await collectTabPages(chosen, (command, args) => window.vastra.agent.action(command, args));
    const label = mode === 'compare' ? `Compare ${pages.length} tabs` : `Summarise ${pages.length === 1 ? 'this tab' : `${pages.length} tabs`}`;
    await runDirect({
      userText: question ? `${label}: ${question}` : label,
      messages: tabsMessages(mode, pages, question),
      activityText: mode === 'compare' ? 'Comparing…' : 'Summarising…',
    });
  };

  const runResearch = async (question) => {
    const shared = webTabs.filter((tab) => sharedTabIds.includes(tab.id)).slice(0, 3);
    const pages = shared.length ? await collectTabPages(shared, (command, args) => window.vastra.agent.action(command, args)) : [];
    setInputValue('');
    await runDirect({ userText: question, messages: researchMessages(question, pages), grounding: true, activityText: 'Researching the web…' });
  };

  // Jobs handed over from elsewhere: the page selection toolbar, the
  // right-click menu, the command palette.
  useEffect(() => {
    if (!configLoaded || !helixRequest || loading) return;
    const request = useUIStore.getState().consumeHelixRequest();
    if (!request) return;
    if (request.kind === 'selection') {
      const preview = request.text.length > 140 ? `${request.text.slice(0, 140)}…` : request.text;
      runDirect({
        userText: `${selectionTaskLabel(request.action)}: "${preview}"`,
        messages: selectionMessages(request.action, request),
        activityText: `${selectionTaskLabel(request.action)}…`,
      });
    } else if (request.kind === 'tabs') {
      runTabs(request.mode === 'compare' ? 'compare' : 'summarize', request.question || '');
    } else if (request.kind === 'research' && request.question) {
      runResearch(request.question);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configLoaded, helixRequest, loading]);

  // "Stop" on the page overlay ends whatever Helix is doing.
  useEffect(() => window.vastra?.helix?.onStopRequested?.(() => stopTask()));

  const setAgentPaused = async (paused, reason = '') => {
    try {
      const next = await window.vastra?.agent?.setPaused?.(paused, reason);
      if (next) setControls(next);
      if (paused) {
        approvalResolverRef.current?.(false);
        approvalResolverRef.current = null;
        abortRef.current?.abort();
        setActivity(reason || 'Paused for your takeover');
      }
    } catch (error) { setActivity(error.message || 'Could not change Helix control state'); }
  };

  const takeOver = () => setAgentPaused(true, 'User took control of the browser');

  const updateSitePermission = async (scope, decision) => {
    if (!activeOrigin) return;
    try {
      const next = await window.vastra?.agent?.setSitePermission?.(activeOrigin, scope, decision);
      if (next) setControls(next);
    } catch (error) { setActivity(error.message || 'Could not update site permission'); }
  };

  const resetActiveSitePermission = async () => {
    if (!activeOrigin) return;
    try {
      const next = await window.vastra?.agent?.resetSitePermission?.(activeOrigin);
      if (next) setControls(next);
    } catch (error) { setActivity(error.message || 'Could not reset site permission'); }
  };

  const saveRoutine = () => {
    if (!lastRun?.goal) return;
    setRoutines((current) => [{ id: crypto.randomUUID(), title: lastRun.goal.slice(0, 60), prompt: lastRun.goal, createdAt: Date.now() }, ...current.filter((item) => item.prompt !== lastRun.goal)].slice(0, 30));
    setActivity('Routine saved');
  };

  const restoreCheckpoint = async () => {
    const checkpoint = lastRun?.checkpoint;
    if (!checkpoint) return;
    const current = useTabStore.getState();
    const currentUrls = new Set(current.tabs.map((tab) => tab.url));
    for (const tab of checkpoint.tabs) {
      if (!tab.url || currentUrls.has(tab.url) || tab.incognito) continue;
      if (tab.kind === 'web') current.openWeb(tab.url, tab.workspaceId, { activate: false });
      else if (tab.page) current.openPage(tab.page, tab.workspaceId, tab.title);
    }
    const active = checkpoint.tabs.find((tab) => tab.id === checkpoint.activeId);
    const restored = active ? useTabStore.getState().tabs.find((tab) => tab.url === active.url) : null;
    if (restored) useTabStore.getState().setActive(restored.id);
    setActivity('Checkpoint restored');
  };

  const stopVoiceRef = useRef(null);
  const toggleDictation = () => {
    if (listening) {
      try { stopVoiceRef.current?.(); } catch { /* ignore */ }
      setListening(false);
      return;
    }
    setListening(true);
    setActivity('Starting the mic...');
    stopVoiceRef.current = startVoice({
      onListening: () => setActivity('Listening... speak now'),
      onText: (transcript, final) => {
        if (final && transcript.trim()) setInputValue((current) => `${current}${current ? ' ' : ''}${transcript.trim()}`);
      },
      onError: (kind) => setActivity(VOICE_MESSAGES[kind] || VOICE_MESSAGES.unavailable),
      onDone: () => { setListening(false); setActivity((a) => (/^(Listening|Starting the mic)/.test(a || '') ? '' : a)); },
    });
  };

  const requestApproval = ({ action, risk }) => new Promise((resolve) => {
    approvalResolverRef.current = resolve;
    setPendingApproval({ id: crypto.randomUUID(), action, risk, external: false });
    setActivity('Waiting for your approval...');
  });

  const resolvePendingApproval = async (approved) => {
    const current = pendingApproval;
    setPendingApproval(null);
    if (current?.external) {
      try { await window.vastra?.agent?.resolveApproval?.(current.id, approved ? 'approve' : 'deny'); }
      catch (error) { setActivity(error.message || 'Could not resolve approval'); }
      return;
    }
    const resolve = approvalResolverRef.current;
    approvalResolverRef.current = null;
    resolve?.(approved);
    setActivity(approved ? 'Approval received...' : 'Action denied');
  };

  const handleSendMessage = async (suggestedText, options = {}) => {
    const promptText = String(suggestedText || inputValue).trim();
    if (!promptText || loading) return;
    if (researchMode && !options.planApproved) {
      await runResearch(promptText);
      return;
    }
    if (controls.paused && !options.resumeApproved) {
      setActivity('Resume Helix before starting a task');
      return;
    }
    const preview = buildTaskPreview(promptText, tabs.filter((tab) => sharedTabIds.includes(tab.id)), activeTabId, capabilities);
    if (preview.complex && !options.planApproved) {
      setPendingPlan(preview);
      return;
    }
    setPendingPlan(null);
    if (!window.vastra?.agent?.observe || !window.vastra?.agent?.action) {
      setMessages((current) => [...current,
        { id: crypto.randomUUID(), role: 'user', text: promptText },
        { id: crypto.randomUUID(), role: 'assistant', text: 'Browser automation is available in the Vastra desktop app.' },
      ]);
      return;
    }

    const userMessage = { id: crypto.randomUUID(), role: 'user', text: promptText };
    const assistantId = crypto.randomUUID();
    const assistantMessage = { id: assistantId, role: 'assistant', text: '', activities: [] };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInputValue('');
    setLoading(true);
    setActiveSkills([]);
    setActivityLog([]);
    setResearchLanes([]);
    setActivity('Starting…');
    const controller = new AbortController();
    abortRef.current = controller;
    let finalText = '';
    let capturedTrace = [];
    let runSucceeded = false;
    const runCheckpoint = checkpointTabs(tabs, activeTabId);
    // Recent turns give follow-ups their context, but long answers (tab
    // comparisons, research) must not crowd the page out of the model budget.
    const conversationContext = messages.slice(-6).map((item) => `${item.role === 'user' ? 'User' : ASSISTANT_NAME}: ${String(item.text || '').slice(0, 1200)}`).join('\n\n');
    const memoryContext = memoryList.slice(0, 20).map((item) => `- ${item.text}`).join('\n');

    const runActivities = [];
    const onEvent = (event) => {
      if (event.type === 'skill') setActiveSkills(event.skills || []);
      if (event.type === 'status') setActivity(event.message);
      if (event.type === 'action') {
        const label = friendlyActionLabel(event.action);
        setActivity(`${label}…`);
        if (runActivities.at(-1) !== label) runActivities.push(label);
        setActivityLog([...runActivities]);
        const elementId = event.action?.args?.elementId;
        const tabId = event.action?.args?.id;
        if (elementId && tabId && event.action?.command !== 'element.highlight') {
          window.vastra.agent.action('element.highlight', { id: tabId, elementId }, { approved: true }).catch(() => {});
        }
      }
      if (event.type === 'lane') {
        setResearchLanes((current) => {
          const next = current.filter((lane) => lane.id !== event.id);
          return [...next, event].sort((left, right) => left.index - right.index).slice(0, 10);
        });
      }
    };

    try {
      const common = {
        goal: promptText,
        observe: (options) => window.vastra.agent.observe(options),
        execute: (command, args, options) => window.vastra.agent.action(command, args, options),
        executeMany: (actions) => window.vastra.agent.action('parallel.execute', { actions }),
        requestApproval,
        capabilities,
        conversationContext,
        memoryContext,
        contextTabIds: sharedTabIds,
        shareActiveTab: sharedTabIds.includes(activeTabId),
        onEvent,
        signal: controller.signal,
      };
      const canReason = config.provider === 'openai' || config.hasApiKey;
      const result = canReason
        ? await runAgentGoal({ ...common, complete: (plannerMessages, options) => window.vastra.agent.complete(plannerMessages, options) })
        : await runLocalQuickAction(common);
      finalText = result.message || (result.ok ? 'Done — the result was verified.' : 'The task needs your input.');
      setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, text: finalText, activities: [...runActivities] } : message));
      if (result.ok && /\b(?:remember|save (?:this|the important|these) .*?(?:memory|knowledge)|always (?:explain|answer|respond|use))\b/i.test(promptText)) {
        const remembered = /^\s*(?:please\s+)?remember\s+(?:that\s+)?(.+)/i.exec(promptText)?.[1]
          || (/\balways\b/i.test(promptText) ? promptText : result.message);
        if (remembered) setMemoryList((current) => [{ id: crypto.randomUUID(), text: String(remembered).slice(0, 4000), createdAt: Date.now() }, ...current].slice(0, 40));
      }
      setActivity(result.ok ? 'Completed' : 'Needs input');
      capturedTrace = traceSummary(result.trace);
      runSucceeded = !!result.ok;
      setLastRun({ goal: promptText, checkpoint: runCheckpoint, trace: capturedTrace, ok: runSucceeded, finishedAt: Date.now() });
    } catch (error) {
      const stopped = error?.name === 'AbortError';
      finalText = stopped ? 'Task stopped.' : `Could not complete the task: ${error.message}`;
      setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, text: finalText, activities: [...runActivities] } : message));
      setActivity(stopped ? 'Stopped' : 'Failed');
      setLastRun({ goal: promptText, checkpoint: runCheckpoint, trace: [], ok: false, finishedAt: Date.now() });
    } finally {
      approvalResolverRef.current = null;
      setPendingApproval(null);
      abortRef.current = null;
      setLoading(false);
      const savedAssistant = { ...assistantMessage, text: finalText || 'Task ended without a result.', activities: [...runActivities] };
      setHistoryList((current) => [{
        id: crypto.randomUUID(), title: promptText.slice(0, 48),
        messages: [userMessage, savedAssistant], goal: promptText, checkpoint: runCheckpoint,
        trace: capturedTrace, ok: runSucceeded, createdAt: Date.now(),
      }, ...current].slice(0, 20));
    }
  };

  liveToolRunnerRef.current = async (calls) => {
    const responses = [];
    for (const call of calls.slice(0, 4)) {
      if (call.name !== 'control_vastra') {
        responses.push({ id: call.id, name: call.name, response: { error: 'Unsupported Live tool.' } });
        continue;
      }
      const request = String(call.args?.request || '').trim();
      if (!request) {
        responses.push({ id: call.id, name: call.name, response: { error: 'A browser request was not provided.' } });
        continue;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setLiveState('working');
      setActivity(`Live request · ${request.slice(0, 80)}`);
      setResearchLanes([]);
      try {
        const result = await runAgentGoal({
          goal: request,
          observe: (options) => window.vastra.agent.observe(options),
          execute: (command, args, options) => window.vastra.agent.action(command, args, options),
          executeMany: (actions) => window.vastra.agent.action('parallel.execute', { actions }),
          requestApproval,
          capabilities,
          contextTabIds: sharedTabIds,
          shareActiveTab: sharedTabIds.includes(activeTabId),
          complete: (plannerMessages, options) => window.vastra.agent.complete(plannerMessages, options),
          onEvent: (event) => {
            if (event.type === 'status') setActivity(event.message);
            if (event.type === 'lane') setResearchLanes((current) => [...current.filter((lane) => lane.id !== event.id), event].sort((a, b) => a.index - b.index).slice(0, 10));
          },
          signal: controller.signal,
        });
        responses.push({ id: call.id, name: call.name, response: { result: result.message || (result.ok ? 'The verified browser task completed.' : 'The browser task needs user input.'), ok: !!result.ok } });
      } catch (error) {
        responses.push({ id: call.id, name: call.name, response: { error: error.message || 'The browser task failed.' } });
      } finally {
        abortRef.current = null;
      }
    }
    await window.vastra?.agent?.live?.respondToTool?.(responses);
    if (liveState !== 'error') setLiveState(liveMuted ? 'muted' : 'listening');
  };

  const modelReady = config.provider === 'openai' || config.hasApiKey;

  return (
    <aside className="relative z-20 flex h-full w-[400px] max-w-[42vw] shrink-0 flex-col border-l border-border/60 bg-surface/95 text-ink shadow-[-12px_0_32px_rgba(0,0,0,0.06)]">
      <div className="drag-region flex h-12 items-center justify-between border-b border-border/60 px-3 select-none">
        <div className="no-drag flex min-w-0 items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-accent/10 text-accent"><Bot size={15} /></div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold"><span>{ASSISTANT_NAME}</span><ShieldCheck size={11} className="text-emerald-500" /></div>
            <div className="truncate text-[10px] text-ink-soft">{loading ? activity : (modelReady ? 'Agentic smart mode · ready' : 'Quick mode ready · connect a model for open-ended goals')}</div>
          </div>
        </div>
        <div className="no-drag flex items-center gap-1">
          {loading || controls.paused ? <button type="button" title={controls.paused ? 'Resume Helix' : 'Pause and take over'} onClick={() => controls.paused ? setAgentPaused(false) : takeOver()} className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold ${controls.paused ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500' : 'border-amber-500/35 bg-amber-500/10 text-amber-600'}`}>{controls.paused ? <Play size={10} /> : <UserRound size={10} />}{controls.paused ? 'Resume' : 'Take over'}</button> : null}
          <button type="button" title="Talk with Gemini Live" onClick={liveState === 'idle' ? startLive : stopLive} className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition ${liveState !== 'idle' ? 'border-orange-500/40 bg-orange-500/12 text-orange-500' : 'border-border text-ink-soft hover:border-accent/40 hover:bg-accent/10 hover:text-accent'}`}><Radio size={11} className={liveState !== 'idle' && liveState !== 'error' ? 'animate-pulse' : ''} /> Live</button>
          <button type="button" title="Recent tasks" onClick={() => setShowHistory(true)} className="rounded-md p-1.5 text-ink-soft hover:bg-muted hover:text-ink"><History size={14} /></button>
          <button type="button" title="Helix controls and permissions" onClick={() => setShowControls(true)} className="rounded-md p-1.5 text-ink-soft hover:bg-muted hover:text-ink"><ShieldCheck size={14} /></button>
          <button type="button" title="AI settings" onClick={() => setShowConfig(true)} className="rounded-md p-1.5 text-ink-soft hover:bg-muted hover:text-ink"><Settings size={14} /></button>
          <button type="button" title="Switch to AI Place (ChatGPT, Gemini, Claude…)" onClick={() => openAIPanel(usePrefsStore.getState().aiProvider === 'helix' ? 'chatgpt' : usePrefsStore.getState().aiProvider)} className="rounded-md px-2 py-1 text-[11px] font-medium text-ink-soft hover:bg-muted hover:text-ink">AI Place</button>
          <button type="button" title="Close panel" onClick={() => useUIStore.getState().setHelixPanel(false)} className="rounded-md p-1.5 text-ink-soft hover:bg-[#c42b1c] hover:text-white"><X size={14} /></button>
        </div>
      </div>

      {showHistory ? (
        <div className="absolute inset-0 top-12 z-30 flex flex-col bg-surface p-4">
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => setShowHistory(false)} className="flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink"><ChevronLeft size={14} /> Back</button>
            <button type="button" onClick={handleClearHistory} title="Clear task history" className="rounded p-1 text-ink-soft hover:text-red-500"><Trash2 size={13} /></button>
          </div>
          <h3 className="mb-2 text-xs font-bold">Recent tasks</h3>
          <div className="flex-1 space-y-1.5 overflow-y-auto">
            {historyList.length ? historyList.map((item) => (
              <button key={item.id} type="button" onClick={() => { setMessages(item.messages || []); if (item.checkpoint) setLastRun({ goal: item.goal || item.title, checkpoint: item.checkpoint, trace: item.trace || [], ok: !!item.ok, finishedAt: item.createdAt }); setShowHistory(false); }} className="flex w-full items-center gap-2 rounded-lg border border-border/40 p-2.5 text-left text-xs hover:bg-muted">
                <MessageSquare size={12} className="shrink-0 text-ink-soft" /><span className="flex-1 truncate">{item.title}</span>
              </button>
            )) : <div className="p-6 text-center text-xs text-ink-soft">No saved tasks yet.</div>}
          </div>
        </div>
      ) : null}

      {showControls ? (
        <div className="absolute inset-0 top-12 z-30 flex flex-col overflow-y-auto bg-surface p-4">
          <button type="button" onClick={() => setShowControls(false)} className="mb-5 flex items-center gap-1 self-start text-xs font-semibold text-ink-soft hover:text-ink"><ChevronLeft size={14} /> Back</button>
          <div className="mb-1 flex items-center gap-2"><ShieldCheck size={15} className="text-accent" /><h3 className="text-sm font-bold">Helix control center</h3></div>
          <p className="mb-4 text-[11px] leading-relaxed text-ink-soft">Pause every mutating AI action, inspect site permissions, restore the previous tab checkpoint, or replay a saved routine.</p>
          <button type="button" onClick={() => setAgentPaused(!controls.paused, controls.paused ? '' : 'Paused from Helix control center')} className={`mb-4 flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-semibold ${controls.paused ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500' : 'border-amber-500/30 bg-amber-500/10 text-amber-600'}`}>{controls.paused ? <Play size={14} /> : <Pause size={14} />}{controls.paused ? 'Resume AI control' : 'Pause AI control'}</button>
          <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-ink-soft">Site permissions</h4>
          {activeOrigin ? <div className="mb-3 rounded-xl border border-accent/20 bg-accent/[0.05] p-3">
            <div className="mb-2 truncate text-[10.5px] font-semibold">Current: {activeOrigin}</div>
            {['read', 'interact', 'sensitive'].map((scope) => <label key={scope} className="mb-2 flex items-center justify-between gap-3 text-[10.5px]"><span className="capitalize">{scope}</span><select value={activeSiteRules[scope] || controls.defaults[scope]} onChange={(event) => updateSitePermission(scope, event.target.value)} className="rounded-md border border-border bg-surface px-2 py-1 text-[10px]"><option value="allow">Allow</option><option value="ask">Ask</option><option value="deny">Deny</option></select></label>)}
            {Object.keys(activeSiteRules).length > 1 ? <button type="button" onClick={resetActiveSitePermission} className="text-[10px] font-semibold text-red-500 hover:underline">Reset current site</button> : null}
          </div> : <div className="mb-3 rounded-xl border border-border/60 p-3 text-[10.5px] text-ink-soft">Open a webpage to configure its AI permissions.</div>}
          <div className="mb-4 space-y-2">
            {controls.sites?.length ? controls.sites.map((site) => <div key={site.origin} className="rounded-xl border border-border/60 bg-muted/40 p-2.5"><div className="truncate text-[10.5px] font-semibold">{site.origin}</div><div className="mt-1 text-[9.5px] text-ink-soft">Read {site.read || controls.defaults.read} · Interact {site.interact || controls.defaults.interact} · Sensitive {site.sensitive || controls.defaults.sensitive}</div></div>) : <div className="rounded-xl border border-border/60 p-3 text-[10.5px] text-ink-soft">No custom site rules. Defaults: read and interact allowed; sensitive actions always ask.</div>}
          </div>
          {lastRun ? <div className="mb-4 rounded-xl border border-border/60 bg-muted/40 p-3"><div className="text-[10.5px] font-semibold">Last task checkpoint</div><div className="mt-1 truncate text-[10px] text-ink-soft">{lastRun.goal} · {lastRun.trace.length} traced actions</div><div className="mt-2 flex gap-2"><button type="button" onClick={restoreCheckpoint} className="v-pill h-8 text-[10px]"><RotateCcw size={11} /> Restore tabs</button><button type="button" onClick={saveRoutine} className="v-pill h-8 text-[10px]"><Sparkles size={11} /> Save routine</button></div></div> : null}
          {routines.length ? <><h4 className="mb-2 text-[10px] font-bold uppercase tracking-wide text-ink-soft">Saved routines</h4><div className="space-y-1.5">{routines.map((routine) => <button key={routine.id} type="button" onClick={() => { setShowControls(false); handleSendMessage(routine.prompt); }} className="flex w-full items-center gap-2 rounded-lg border border-border/50 p-2.5 text-left text-[10.5px] hover:bg-muted"><Play size={11} className="text-accent" /><span className="truncate">{routine.title}</span></button>)}</div></> : null}
        </div>
      ) : null}

      {showConfig ? (
        <div className="absolute inset-0 top-12 z-30 flex flex-col overflow-y-auto bg-surface p-4">
          <button type="button" onClick={() => setShowConfig(false)} className="mb-5 flex items-center gap-1 self-start text-xs font-semibold text-ink-soft hover:text-ink"><ChevronLeft size={14} /> Back</button>
          <div className="mb-1 flex items-center gap-2"><KeyRound size={15} className="text-accent" /><h3 className="text-sm font-bold">{ASSISTANT_NAME} connection</h3></div>
          <p className="mb-4 text-[11px] leading-relaxed text-ink-soft">Pick an engine, paste a key, and Helix is ready. Cloud or fully local on this PC. More options, including connecting your own AI agent, are in Settings → Helix &amp; AI.</p>

          <HelixConnectionForm config={config} notice={configError} onSaved={(next) => { setConfig(next); setConfigError(''); }} />
          <div className="mt-3 flex items-center justify-between rounded-lg border border-border/60 bg-muted/50 px-2.5 py-2 text-[10px] text-ink-soft">
            <span>{memoryList.length} local memory {memoryList.length === 1 ? 'item' : 'items'} · saved only when you ask</span>
            {memoryList.length ? <button type="button" onClick={() => setMemoryList([])} className="ml-2 font-semibold text-red-500 hover:underline">Clear</button> : null}
          </div>
        </div>
      ) : null}

      {liveState !== 'idle' && !showConfig && !showHistory && !showControls ? <div className="absolute inset-x-0 bottom-0 top-12 z-20 flex flex-col overflow-hidden bg-surface">
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 text-center">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(249,115,22,0.16),transparent_48%)]" />
          <div className={`relative mb-5 grid h-24 w-24 place-items-center rounded-full border border-orange-400/30 bg-orange-500/10 shadow-[0_0_50px_rgba(249,115,22,0.18)] ${['listening','speaking'].includes(liveState) ? 'animate-pulse' : ''}`}>
            <div className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-orange-400 to-amber-600 text-white shadow-lg"><Radio size={28} /></div>
          </div>
          <h2 className="relative text-base font-bold">{liveState === 'connecting' ? 'Connecting to Gemini Live…' : liveState === 'working' ? 'Using Vastra…' : liveState === 'speaking' ? 'Helix is speaking' : liveState === 'muted' ? 'Microphone muted' : liveState === 'error' ? 'Live needs attention' : 'Listening'}</h2>
          <p className="relative mt-1 text-[11px] text-ink-soft">{config.liveModel || 'gemini-3.1-flash-live-preview'} · interrupt anytime</p>
          {liveError ? <div className="relative mt-4 max-w-[310px] rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] leading-relaxed text-red-500">{liveError}</div> : null}
          <div className="relative mt-5 max-h-44 w-full space-y-2 overflow-y-auto text-left">
            {liveCaptions.map((caption) => <div key={caption.id} className={`text-[11px] leading-relaxed ${caption.role === 'user' ? 'text-ink-soft' : 'font-medium text-ink'}`}><span className="mr-1.5 text-[9px] font-bold uppercase tracking-wide text-accent">{caption.role === 'user' ? 'You' : 'Helix'}</span>{caption.text}</div>)}
          </div>
        </div>
        {researchLanes.length ? <div className="mx-4 mb-3 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-border/60 bg-muted/40 p-2">
          <div className="text-[9.5px] font-semibold uppercase tracking-wide text-ink-soft">Browser activity</div>
          {researchLanes.map((lane) => <div key={lane.id} className="flex items-center gap-2 truncate text-[10.5px]"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${lane.status === 'ready' ? 'bg-emerald-500' : 'animate-pulse bg-orange-500'}`} /><span className="truncate">{lane.title || lane.url || 'Reading source'}</span></div>)}
        </div> : null}
        {pendingApproval ? <div className="mx-4 mb-3"><ApprovalCard approval={pendingApproval} onDecision={resolvePendingApproval} /></div> : null}
        <div className="flex items-center justify-center gap-3 border-t border-border/60 bg-surface/90 p-4">
          <button type="button" onClick={toggleLiveMute} title={liveMuted ? 'Unmute microphone' : 'Mute microphone'} className={`grid h-11 w-11 place-items-center rounded-full border ${liveMuted ? 'border-red-500/40 bg-red-500/10 text-red-500' : 'border-border bg-muted text-ink hover:bg-card'}`}>{liveMuted ? <MicOff size={18} /> : <Mic size={18} />}</button>
          <button type="button" onClick={stopLive} title="End Live conversation" className="grid h-12 w-12 place-items-center rounded-full bg-red-500 text-white shadow-lg hover:bg-red-600"><Square size={15} fill="currentColor" /></button>
          <button type="button" onClick={() => { stopLive(); setInputValue(liveCaptions.at(-1)?.text || ''); }} title="Switch to text" className="grid h-11 w-11 place-items-center rounded-full border border-border bg-muted text-ink hover:bg-card"><MessageSquare size={18} /></button>
        </div>
      </div> : null}

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {pendingPlan ? <PlanPreviewCard preview={pendingPlan} onRun={() => handleSendMessage(pendingPlan.goal, { planApproved: true })} onCancel={() => setPendingPlan(null)} /> : null}
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-3 text-center">
            <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 text-accent"><Sparkles size={22} /></div>
            <h2 className="mb-1 text-sm font-bold">What should {ASSISTANT_NAME} do?</h2>
            <p className="mb-2 max-w-[280px] text-xs leading-relaxed text-ink-soft">Understand pages, PDFs, videos, screenshots, and open tabs. Helix can research in the background, write or explain from evidence, recover from failed controls, and ask before sensitive actions.</p>
            {capabilities?.totals ? <p className="mb-5 text-[10px] font-medium text-emerald-500">{executableCount} executable actions · {capabilities.totals.commands} verified API commands</p> : <div className="mb-4" />}
            <div className="w-full max-w-[270px] space-y-2">
              {[
                { label: 'Summarise my open tabs', run: () => runTabs('summarize') },
                { label: 'Compare the products in my tabs', run: () => runTabs('compare') },
                { label: 'Explain this video with timestamps', run: () => handleSendMessage('Explain this video with timestamps') },
                { label: 'Fact-check this page with evidence', run: () => handleSendMessage('Fact-check this page with evidence') },
                { label: 'What am I looking at on screen?', run: () => handleSendMessage('What am I looking at on screen?') },
              ].map((suggestion) => (
                <button key={suggestion.label} type="button" onClick={suggestion.run} className="w-full rounded-lg border border-border/60 p-2.5 text-left text-xs text-ink-soft transition hover:bg-muted hover:text-ink">{suggestion.label}</button>
              ))}
              <p className="pt-2 text-[10px] leading-relaxed text-ink-soft">Tip: select text on any page for instant Explain, Summarise and Reply.</p>
            </div>
          </div>
        ) : messages.map((message) => (
          <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.role === 'user'
              ? <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-accent px-3 py-2.5 text-xs leading-relaxed text-accent-fg">{message.text}</div>
              : <AssistantMessage message={{ ...message, activities: message.activities?.length ? message.activities : (!message.text && loading ? activityLog : []) }} working={!message.text && loading} />}
          </div>
        ))}
        {loading && activeSkills.length ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Active AI skills">
            {activeSkills.map((skill) => <span key={skill.id} className="rounded-full border border-accent/20 bg-accent/10 px-2 py-1 text-[10px] font-medium text-accent">{skill.title}</span>)}
          </div>
        ) : null}
        {loading && researchLanes.length ? <div className="space-y-1 rounded-xl border border-border/60 bg-muted/45 p-2" aria-label="Live background research">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft"><Radio size={11} className="text-accent" /> Live research</div>
          {researchLanes.map((lane) => {
            let host = '';
            try { host = new URL(lane.url).hostname.replace(/^www\./, ''); } catch {}
            return <div key={lane.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-surface/70 px-2 py-1.5">
              {lane.status === 'reading' ? <LoaderCircle size={11} className="shrink-0 animate-spin text-accent" /> : <CheckCircle2 size={11} className="shrink-0 text-emerald-500" />}
              <div className="min-w-0 flex-1"><div className="truncate text-[10.5px] font-medium">{lane.title || host || 'Background source'}</div><div className="truncate text-[9.5px] text-ink-soft">{host || (lane.status === 'reading' ? 'Connecting…' : `${lane.textLength || 0} characters checked`)}</div></div>
            </div>;
          })}
        </div> : null}
        {loading ? <div className="flex items-center gap-2 text-[11px] text-ink-soft"><LoaderCircle size={12} className="animate-spin text-accent" /><span>{activity}</span></div> : null}
        {pendingApproval ? <ApprovalCard approval={pendingApproval} onDecision={resolvePendingApproval} /> : null}
        {!loading && activity === 'Completed' ? <div className="flex items-center gap-1.5 text-[11px] text-emerald-500"><CheckCircle2 size={12} />Verified task completion</div> : null}
        <div ref={chatEndRef} />
      </div>

      <div className="border-t border-border/60 bg-surface/70 p-3">
        {showContext ? <div className="mb-2 max-h-52 overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-soft">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10.5px] font-semibold"><span>Pages Helix may read</span><span className="text-ink-soft">{sharedTabIds.length}/10</span></div>
          {webTabs.length ? webTabs.map((tab) => {
            const selected = sharedTabIds.includes(tab.id);
            return <label key={tab.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted">
              <input type="checkbox" checked={selected} disabled={!selected && sharedTabIds.length >= 10} onChange={() => { setContextTouched(true); setSharedTabIds((current) => selected ? current.filter((id) => id !== tab.id) : [...current, tab.id].slice(0, 10)); }} className="accent-accent" />
              <span className="min-w-0 flex-1 truncate text-[10.5px]">{tab.title || tab.url}</span>
            </label>;
          }) : <p className="p-2 text-[10.5px] text-ink-soft">Open a webpage to share it with Helix.</p>}
        </div> : null}
        <div className="mb-2 flex gap-1.5 overflow-x-auto v-no-scrollbar">
          <button type="button" disabled={loading} onClick={() => runTabs('summarize')} title="Summarise the shared pages, or every tab in this space" className="flex shrink-0 items-center gap-1 rounded-full border border-border/70 px-2.5 py-1 text-[10.5px] font-medium text-ink-soft transition hover:border-accent/40 hover:bg-accent/10 hover:text-accent disabled:opacity-40"><ListChecks size={11} /> Summarise tabs</button>
          <button type="button" disabled={loading} onClick={() => runTabs('compare')} title="Compare the shared pages side by side" className="flex shrink-0 items-center gap-1 rounded-full border border-border/70 px-2.5 py-1 text-[10.5px] font-medium text-ink-soft transition hover:border-accent/40 hover:bg-accent/10 hover:text-accent disabled:opacity-40"><Scale size={11} /> Compare</button>
          <button type="button" onClick={() => setResearchMode((value) => !value)} aria-pressed={researchMode} title={config.provider === 'gemini' ? 'Answer with live Google Search results and sources' : 'Answer as a researched write-up (live web search needs Gemini)'} className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition ${researchMode ? 'border-accent/60 bg-accent/15 text-accent' : 'border-border/70 text-ink-soft hover:border-accent/40 hover:bg-accent/10 hover:text-accent'}`}><Globe2 size={11} /> Research{researchMode ? ' · on' : ''}</button>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted px-3 py-2 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/30">
          <input type="text" value={inputValue} onChange={(event) => setInputValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) handleSendMessage(); }} placeholder={researchMode ? 'Ask anything — Helix searches the web…' : 'Describe a task…'} disabled={loading} className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-soft/60 disabled:opacity-60" />
          {!loading ? <button type="button" onClick={toggleDictation} title="Voice typing" className={`rounded p-1 hover:bg-surface ${listening ? 'text-red-500' : 'text-ink-soft hover:text-accent'}`}>{listening ? <MicOff size={14} /> : <Mic size={14} />}</button> : null}
          {loading ? <button type="button" onClick={stopTask} title="Stop task" className="rounded p-1 text-red-500 hover:bg-red-500/10"><Square size={12} fill="currentColor" /></button> : <button type="button" onClick={() => handleSendMessage()} disabled={!inputValue.trim()} title="Run task" className="rounded p-1 text-ink-soft hover:text-accent disabled:opacity-30"><Send size={14} /></button>}
        </div>
        <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-ink-soft">
          <button type="button" onClick={() => setShowContext((value) => !value)} className="flex items-center gap-1 hover:text-ink"><Layers3 size={10} />{sharedTabIds.length ? `${sharedTabIds.length} ${sharedTabIds.length === 1 ? 'page' : 'pages'} shared` : 'No page shared'}</button>
          <button type="button" onClick={() => setShowConfig(true)} className={`flex items-center gap-1 hover:underline ${modelReady ? 'text-emerald-500' : 'text-amber-500'}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{modelReady ? 'Model ready' : 'Quick mode'}</button>
        </div>
      </div>
    </aside>
  );
}
