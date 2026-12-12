import { useTabStore } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { toast } from '@/components/overlays/Toast';
import { useNotesStore } from '@/store/notesStore';
import {
  AI_PROVIDERS, providerById, buildPagePrompt, buildSelectionPrompt, PAGE_ACTIONS,
} from './aiProviders';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function copy(text) {
  try {
    if (window.vastra?.clipboard?.writeText) { await window.vastra.clipboard.writeText(text); return true; }
    await navigator.clipboard.writeText(text);
    return true;
  } catch { return false; }
}

// Send to a specific tab id; retries while the tab's view is still being
// created (the renderer creates views a tick after the tab is added).
async function sendToTab(id, provider, prompt) {
  if (!window.vastra?.ai?.send) return { ok: false, reason: 'unavailable' };
  const submit = usePrefsStore.getState().aiAutoSend !== false;
  let res = { ok: false, reason: 'no-tab' };
  for (let i = 0; i < 12 && res.reason === 'no-tab'; i += 1) {
    res = await window.vastra.ai.send({ id, provider, prompt, submit }).catch(() => ({ ok: false, reason: 'error' }));
    if (res.reason === 'no-tab') await sleep(300);
  }
  return res;
}

async function reportFailure(provider, prompt, res) {
  const name = providerById(provider).name;
  const copied = await copy(prompt);
  const tail = copied ? ' Your prompt is copied — press Ctrl+V in the chat box.' : '';
  if (res?.reason === 'no-input') toast.error(`Couldn't find ${name}'s chat box. You may need to sign in to ${name} first.${tail}`);
  else if (res?.reason === 'unavailable') toast.error(`AI Place works in the Vastra desktop app.${tail}`);
  else toast.error(`Couldn't send to ${name}.${tail}`);
}

// Open AI Place on `provider` (default: the last one used).
export function openAIPanel(provider) {
  const prefs = usePrefsStore.getState();
  const id = provider || prefs.aiProvider || 'chatgpt';
  if (id === 'helix') { useUIStore.getState().setHelixPanel(true); return; }
  prefs.setKey('aiProvider', id);
  useTabStore.getState().ensureAITab(id, providerById(id).url);
  useUIStore.getState().setAIPanel(true);
}

export function toggleAIPanel() {
  const ui = useUIStore.getState();
  if (ui.showAIPanel) ui.setAIPanel(false);
  else openAIPanel();
}

// Put a prompt into the AI Place chat and send it.
export async function sendToAI(prompt, { provider } = {}) {
  const id = provider || usePrefsStore.getState().aiProvider || 'chatgpt';
  openAIPanel(id);
  const tab = useTabStore.getState().tabs.find((t) => t.aiPanel === id);
  if (!tab) return false;
  const res = await sendToTab(tab.id, id, prompt);
  if (!res.ok) { await reportFailure(id, prompt, res); return false; }
  if (!res.sent) toast.info(`Your prompt is ready in ${providerById(id).name} — press Enter to send.`);
  return true;
}

// "Ask about this page": summarise / explain / key points for the active tab
// (or just the selected text on it, if any).
export async function askAboutPage(action = 'summarize', { provider } = {}) {
  const { tabs, activeId } = useTabStore.getState();
  const tab = tabs.find((t) => t.id === activeId);
  if (!tab || tab.kind !== 'web' || tab.asleep) {
    toast.info('Open a web page first, then ask AI about it.');
    return false;
  }
  const page = await window.vastra?.ai?.pageContent?.(tab.id).catch(() => null);
  const data = page?.ok ? page : { url: tab.url, title: tab.title, kind: 'page', text: '' };
  const label = PAGE_ACTIONS[action]?.label || 'Summarise';
  toast.info(`${label}: sending ${data.selection ? 'your selection' : data.kind === 'youtube' ? 'this video' : 'this page'} to ${providerById(provider || usePrefsStore.getState().aiProvider).name}…`);
  return sendToAI(buildPagePrompt(action, data), { provider });
}

// Selection toolbar / right-click actions on selected text.
export function askSelection({ action, text, url, title }) {
  if (!text) return;
  if (action === 'note') {
    // Quote the selection into this page's note and open the Notes panel.
    if (/^https?:/.test(url || '')) {
      const notes = useNotesStore.getState();
      const existing = notes.forUrl(url);
      const quote = String(text).trim().split('\n').map((l) => `> ${l}`).join('\n');
      const before = existing?.body ? `${existing.body.trimEnd()}\n\n` : '';
      notes.upsertForUrl(url, title, { body: `${before}${quote}\n— ${title || url}\n` });
      useUIStore.getState().setSidePanel('notes');
      toast.success('Added to your notes for this page');
    }
    return;
  }
  if (action === 'compare') {
    useUIStore.getState().openCompare(buildSelectionPrompt('explain', text, { url, title }));
    return;
  }
  if (usePrefsStore.getState().aiSelectionTarget === 'helix') {
    useUIStore.getState().requestHelix({ kind: 'selection', action, text, url, title });
    return;
  }
  sendToAI(buildSelectionPrompt(action, text, { url, title }));
}

// Compare answers: open each AI in split view and ask them all the same thing.
export async function runCompare(prompt, providers) {
  const list = (providers || []).filter((id) => AI_PROVIDERS.some((p) => p.id === id)).slice(0, 4);
  const text = String(prompt || '').trim();
  if (!text || list.length < 2) { toast.info('Pick at least two AIs to compare.'); return false; }
  usePrefsStore.getState().setKey('compareProviders', list);
  const ws = useWorkspaceStore.getState().activeId;
  const store = useTabStore.getState();
  const ids = list.map((id) => store.openWeb(providerById(id).url, ws, { activate: false }).id);
  useTabStore.getState().setActive(ids[0]);
  ids.slice(1).forEach((tid) => useTabStore.getState().addToSplit(tid));
  useTabStore.getState().setSplitLayout(ids.length === 4 ? 'grid' : 'cols');
  useUIStore.getState().setAIPanel(false);
  toast.info(`Asking ${list.map((id) => providerById(id).name).join(', ')}…`);
  const results = await Promise.all(ids.map((tid, i) => sendToTab(tid, list[i], text)));
  const failed = results.map((r, i) => (!r.ok ? providerById(list[i]).name : null)).filter(Boolean);
  const unsent = results.map((r, i) => (r.ok && !r.sent ? providerById(list[i]).name : null)).filter(Boolean);
  if (failed.length) {
    const copied = await copy(text);
    toast.error(`Couldn't reach ${failed.join(', ')} (sign in there first?).${copied ? ' The prompt is copied — paste it with Ctrl+V.' : ''}`);
  } else if (unsent.length) {
    toast.info(`Prompt is ready in ${unsent.join(', ')} — press Enter there to send.`);
  }
  return !failed.length;
}
