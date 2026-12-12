import React, { useState, useRef, useEffect } from 'react';
import { Search, Mic, Image as ImageIcon, ArrowRight, X, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { isUrlLike, resolveNavigation } from '@/utils/url';
import { toast } from '@/components/overlays/Toast';
import { useSearchStore } from '@/store/searchStore';
import { startVoice, VOICE_MESSAGES } from '@/features/voice/voice';

// Google AI Mode (udm=50). Only used when someone asks for it with Shift+Enter;
// a normal search goes to their chosen engine's regular results.
const aiModeUrl = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}&udm=50`;

// Is focus somewhere the user is already typing into?
function isEditable(el) {
  if (!el || el === document.body) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function HomeSearch() {
  const [v, setV] = useState('');
  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false); // false | 'starting' | true
  const [image, setImage] = useState(null); // { name, dataUrl }
  const [busy, setBusy] = useState(false);
  const stopVoiceRef = useRef(null);
  const fileRef = useRef(null);
  const inputRef = useRef(null);

  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);

  useEffect(() => () => { try { stopVoiceRef.current?.(); } catch {} }, []);

  // Type anywhere: on New Tab / Home, the first key you press goes straight
  // into the search box even when it doesn't have focus (like ChatGPT).
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key.length !== 1 || isEditable(document.activeElement)) return;
      const input = inputRef.current;
      // Only the page you're looking at reacts (background tabs stay mounted).
      if (!input || input.offsetParent === null || !input.getClientRects().length) return;
      if (document.querySelector('[role="dialog"],[role="menu"]')) return;
      e.preventDefault();
      input.focus();
      setV((cur) => cur + e.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const engineName = useSearchStore((st) => st.current().name);

  const searchImage = async (img, text) => {
    if (!window.vastra?.lens?.search) {
      navigateOrOpen('https://lens.google.com/', ws);
      toast.info('Opening Google Lens. Drop your image there to search by it');
      setImage(null);
      return;
    }
    setBusy(true);
    const res = await window.vastra.lens.search(img.dataUrl, text).catch(() => null);
    setBusy(false);
    if (res?.ok && res.url) {
      setImage(null);
      setV('');
      navigateOrOpen(res.url, ws);
    } else {
      toast.error(`Couldn't search by image${res?.error ? ` (${res.error})` : ''}. Check your connection and try again.`);
    }
  };

  const submit = (e, { aiMode = false } = {}) => {
    e?.preventDefault();
    if (busy) return;
    // Image attached: search it on Google Lens right away, with any typed
    // words as part of the search ("this, but in blue").
    if (image) { searchImage(image, v.trim()); return; }
    const s = v.trim();
    if (!s) return;
    // A real URL/host opens directly; anything else is a normal web search
    // with the user's engine. Shift+Enter asks Google AI Mode instead.
    const target = !isUrlLike(s) && aiMode ? aiModeUrl(s) : resolveNavigation(s);
    if (target) navigateOrOpen(target, ws);
  };

  // ----- voice typing -------------------------------------------------------
  const toggleDictation = () => {
    if (listening) { try { stopVoiceRef.current?.(); } catch {} setListening(false); return; }
    setListening('starting');
    stopVoiceRef.current = startVoice({
      onListening: () => setListening(true),
      onText: (txt, final) => {
        setV(txt);
        // Like Google voice search: once you stop speaking, it searches.
        if (final && txt.trim()) {
          setTimeout(() => {
            const target = resolveNavigation(txt.trim());
            if (target) navigateOrOpen(target, ws);
          }, 450);
        }
      },
      onError: (kind) => toast.info(VOICE_MESSAGES[kind] || VOICE_MESSAGES.unavailable),
      onDone: () => setListening(false),
    });
  };

  // ----- image attach (button, paste or drop) -------------------------------
  const pickImage = () => fileRef.current?.click();
  const takeFile = (f) => {
    if (!f) return false;
    if (!/^image\//.test(f.type)) { toast.error('Pick an image file'); return false; }
    if (f.size > 8_000_000) { toast.error('Image too large (max 8 MB)'); return false; }
    const fr = new FileReader();
    fr.onload = () => { setImage({ name: f.name || 'Pasted image', dataUrl: fr.result }); inputRef.current?.focus(); };
    fr.readAsDataURL(f);
    return true;
  };
  const onFile = (e) => { takeFile(e.target.files?.[0]); e.target.value = ''; };
  const onPaste = (e) => {
    const item = [...(e.clipboardData?.items || [])].find((it) => it.kind === 'file' && /^image\//.test(it.type));
    if (item && takeFile(item.getAsFile())) e.preventDefault();
  };
  const onDrop = (e) => {
    const f = [...(e.dataTransfer?.files || [])].find((x) => /^image\//.test(x.type));
    if (f) { e.preventDefault(); takeFile(f); }
  };

  const placeholder = busy ? 'Searching your image…'
    : image ? 'Add words to your image search, or press Enter'
    : listening === 'starting' ? 'Starting the mic…'
    : listening ? 'Listening… speak now'
    : `Search ${engineName} or type a URL`;

  return (
    <motion.form
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.05 }}
      onSubmit={submit}
      onDragOver={(e) => { if ([...(e.dataTransfer?.items || [])].some((it) => it.kind === 'file')) e.preventDefault(); }}
      onDrop={onDrop}
      className="relative mx-auto mt-6 w-full max-w-2xl"
    >
      {/* focus halo */}
      <AnimatePresence>
        {focused && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="pointer-events-none absolute -inset-2 rounded-full bg-accent/15 blur-xl"
          />
        )}
      </AnimatePresence>

      <div
        className={`relative flex items-center gap-1.5 rounded-full border bg-card pl-4 pr-1.5 transition-all ${
          listening ? 'border-rose-400/70 shadow-[0_0_0_3px_rgb(244,63,94,0.18)]'
          : focused ? 'border-border shadow-[0_10px_30px_rgba(0,0,0,0.09)]'
          : 'border-border shadow-soft'
        }`}
      >
        <Search size={16} className="shrink-0 text-ink-soft" />

        {/* attached image sits inside the bar, so it never covers the page */}
        <AnimatePresence>
          {image && (
            <motion.span
              initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/70 py-0.5 pl-0.5 pr-1"
            >
              <img src={image.dataUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
              <span className="max-w-[110px] truncate text-[11px] text-ink-soft">{image.name}</span>
              <button type="button" onClick={() => setImage(null)} aria-label="Remove image" className="grid h-5 w-5 place-items-center rounded-full text-ink-soft hover:bg-card hover:text-ink">
                <X size={11} />
              </button>
            </motion.span>
          )}
        </AnimatePresence>

        <input
          ref={inputRef}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onPaste={onPaste}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => { if (e.key === 'Enter' && e.shiftKey) submit(e, { aiMode: true }); }}
          aria-label="Search the web or enter an address"
          data-composite-input="true"
          placeholder={placeholder}
          className="h-12 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-soft/80"
        />

        <AnimatePresence>
          {v && (
            <motion.button
              type="button" onClick={() => setV('')}
              initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}
              className="grid h-7 w-7 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
              aria-label="Clear"
            ><X size={13} /></motion.button>
          )}
        </AnimatePresence>

        {/* mic */}
        <button
          type="button"
          onClick={toggleDictation}
          className={`relative grid h-8 w-8 place-items-center rounded-full transition-colors ${
            listening ? 'bg-rose-500 text-white' : 'text-ink-soft hover:bg-muted hover:text-ink'
          }`}
          aria-label={listening ? 'Stop voice search' : 'Voice search'}
          title={listening ? 'Stop' : 'Search by voice'}
        >
          {listening === true && <span className="absolute inset-0 animate-ping rounded-full bg-rose-400/40" />}
          <Mic size={15} className="relative" />
        </button>

        {/* image */}
        <button
          type="button"
          onClick={pickImage}
          className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${image ? 'bg-accent/15 text-accent' : 'text-ink-soft hover:bg-muted hover:text-ink'}`}
          aria-label="Search by image"
          title="Search by image (or paste / drop one)"
        >
          <ImageIcon size={15} />
        </button>
        <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="hidden" />

        {/* submit */}
        <motion.button
          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.93 }}
          type="submit"
          disabled={busy}
          className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/80 text-accent-fg shadow-soft"
          aria-label="Search"
        >
          {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <ArrowRight size={15} />}
        </motion.button>
      </div>

      {/* Search hint */}
      <div className="mt-2 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-soft">
        <Sparkles size={11} className="text-accent" />
        Searches with {engineName} · Shift + Enter asks Google AI Mode
      </div>
    </motion.form>
  );
}
