// AI Place providers. Each runs on its own website with the user's own
// login — no API keys. `id` must match INPUT_SELECTORS in
// electron/main/ai-place.cjs.
export const AI_PROVIDERS = [
  { id: 'chatgpt',    name: 'ChatGPT',    url: 'https://chatgpt.com/',              icon: 'https://chatgpt.com/favicon.ico',          tint: '#10a37f' },
  { id: 'gemini',     name: 'Gemini',     url: 'https://gemini.google.com/app',     icon: 'https://gemini.google.com/favicon.ico',    tint: '#4285f4' },
  { id: 'claude',     name: 'Claude',     url: 'https://claude.ai/new',             icon: 'https://claude.ai/favicon.ico',            tint: '#d97757' },
  { id: 'perplexity', name: 'Perplexity', url: 'https://www.perplexity.ai/',        icon: 'https://www.perplexity.ai/favicon.ico',    tint: '#20808d' },
  { id: 'copilot',    name: 'Copilot',    url: 'https://copilot.microsoft.com/',    icon: 'https://copilot.microsoft.com/favicon.ico', tint: '#7b61ff' },
];

export const providerById = (id) => AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];

// The workspace id AI Place tabs live in: hidden from every space's tab list
// and never touched by "close other tabs" or space switching.
export const AI_WORKSPACE = '__ai';

// ---------------------------------------------------------------------------
// Prompt templates

export const PAGE_ACTIONS = {
  summarize: { label: 'Summarise', instruction: 'Summarise this in short bullet points, then give a one-line takeaway.' },
  explain:   { label: 'Explain simply', instruction: 'Explain this simply, as if to a smart 12-year-old. Avoid jargon and keep it short.' },
  keypoints: { label: 'Key points', instruction: 'List the key points, plus any important numbers, dates, names or things I need to do.' },
};

export const SELECTION_ACTIONS = {
  explain:   'Explain this simply and briefly:',
  summarize: 'Summarise this in a few bullet points:',
  reply:     'Write a short, friendly reply to this:',
  translate: 'Translate this into English (or, if it is already English, into simple English):',
  ask:       'Here is some text. Tell me the most useful things to know about it:',
  compare:   'Explain this simply and briefly:',
};

// Build a prompt from the current page (see readPageContent in ai-place.cjs).
export function buildPagePrompt(action, page) {
  const act = PAGE_ACTIONS[action] || PAGE_ACTIONS.summarize;
  const title = page?.title ? `"${page.title}"` : 'this page';
  if (page?.selection) {
    return `${act.instruction}\n\nFrom ${title} (${page.url}):\n\n"""\n${page.selection}\n"""`;
  }
  if (page?.kind === 'youtube') {
    const desc = page.description ? `\n\nVideo description:\n"""\n${page.description}\n"""` : '';
    return `${act.instruction}\n\nThis is a YouTube video: ${title}\n${page.url}${desc}`;
  }
  if (page?.kind === 'pdf' || !page?.text) {
    return `${act.instruction}\n\nThe document is ${title} at ${page?.url || ''}. Please open and read it.`;
  }
  const more = page.truncated ? '\n\n(The page continues; this is the first part.)' : '';
  return `${act.instruction}\n\nPage: ${title}\n${page.url}\n\n"""\n${page.text}\n"""${more}`;
}

export function buildSelectionPrompt(action, text, meta = {}) {
  const lead = SELECTION_ACTIONS[action] || SELECTION_ACTIONS.ask;
  const from = meta.title || meta.url ? `\n\n(From ${meta.title || ''}${meta.url ? ` — ${meta.url}` : ''})` : '';
  return `${lead}\n\n"""\n${String(text || '').trim()}\n"""${from}`;
}
