import { create } from 'zustand';
import { toast } from '@/components/overlays/Toast';
import { useTabStore } from '@/store/tabStore';

// Listen: read an article (or any text) aloud with the system's voices
// (Windows' own text-to-speech through the Web Speech API — offline, free,
// nothing sent anywhere). Text is spoken sentence by sentence so long
// articles don't hit the engine's length limit and you can skip around.

function splitSentences(text) {
  const clean = String(text || '').replace(/^##\s+/gm, '').replace(/^-\s+/gm, '').replace(/\s+/g, ' ').trim();
  const parts = clean.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) || [];
  const out = [];
  for (const p of parts) {
    const s = p.trim();
    if (!s) continue;
    if (s.length <= 260) { out.push(s); continue; }
    for (let i = 0; i < s.length; i += 240) out.push(s.slice(i, i + 240));
  }
  return out;
}

export const useListenStore = create((set, get) => ({
  active: false,
  playing: false,
  title: '',
  sentences: [],
  index: 0,
  rate: Number(localStorage.getItem('vastra.listen.rate')) || 1,

  start: (text, title = '') => {
    if (!('speechSynthesis' in window)) { toast.error('Read aloud is not available on this computer.'); return; }
    const sentences = splitSentences(text);
    if (!sentences.length) { toast.info('Nothing to read on this page.'); return; }
    window.speechSynthesis.cancel();
    set({ active: true, playing: true, title, sentences, index: 0 });
    get().speakFrom(0);
  },
  speakFrom: (i) => {
    const { sentences } = get();
    if (i >= sentences.length) { set({ playing: false, index: sentences.length - 1 }); return; }
    const u = new SpeechSynthesisUtterance(sentences[i]);
    u.rate = get().rate;
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.onend = () => {
      if (!get().playing || get().index !== i) return;
      set({ index: i + 1 });
      get().speakFrom(i + 1);
    };
    u.onerror = () => {};
    set({ index: i });
    window.speechSynthesis.speak(u);
  },
  toggle: () => {
    if (!get().active) return;
    if (get().playing) { window.speechSynthesis.cancel(); set({ playing: false }); }
    else { set({ playing: true }); get().speakFrom(get().index); }
  },
  skip: (delta) => {
    const i = Math.max(0, Math.min(get().sentences.length - 1, get().index + delta));
    window.speechSynthesis.cancel();
    set({ index: i, playing: true });
    get().speakFrom(i);
  },
  setRate: (rate) => {
    localStorage.setItem('vastra.listen.rate', String(rate));
    set({ rate });
    if (get().playing) { window.speechSynthesis.cancel(); get().speakFrom(get().index); }
  },
  stop: () => {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    set({ active: false, playing: false, sentences: [], index: 0, title: '' });
  },
}));

function pickVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const lang = (navigator.language || 'en').toLowerCase();
  return voices.find((v) => v.lang?.toLowerCase() === lang && /natural|neural|online/i.test(v.name))
    || voices.find((v) => v.lang?.toLowerCase() === lang)
    || voices.find((v) => v.lang?.toLowerCase().startsWith(lang.slice(0, 2)))
    || null;
}

// Read the current tab's article aloud.
export async function listenToPage() {
  const { tabs, activeId } = useTabStore.getState();
  const tab = tabs.find((t) => t.id === activeId);
  if (!tab || tab.kind !== 'web' || tab.asleep) { toast.info('Open an article first, then press Listen.'); return; }
  const page = await window.vastra?.ai?.pageContent?.(tab.id).catch(() => null);
  const text = page?.selection || page?.text || '';
  if (!text) { toast.info("Couldn't find readable text on this page."); return; }
  useListenStore.getState().start(text, page?.title || tab.title || '');
}
