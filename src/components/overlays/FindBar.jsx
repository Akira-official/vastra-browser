import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, ChevronUp, ChevronDown, X } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';

// Floating "Find in page" bar. Anchors to the top-right of the viewport.
// Talks to Electron's `findInPage` via the find IPC.

export function FindBar() {
  const open = useUIStore((s) => s.showFindBar);
  const setOpen = useUIStore((s) => s.setFindBar);
  const activeTabId = useTabStore((s) => s.activeId);
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));

  const [text, setText] = useState('');
  const [matches, setMatches] = useState(0);
  const [current, setCurrent] = useState(0);
  const inputRef = useRef(null);

  // focus on open (and take a prefilled search, e.g. from tab search)
  useEffect(() => {
    if (!open) return;
    const prefill = useUIStore.getState().findPrefill;
    if (prefill) { setText(prefill); useUIStore.setState({ findPrefill: '' }); }
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  // subscribe to results from main
  useEffect(() => {
    if (!window.vastra?.find) return;
    return window.vastra.find.onResult(({ matches, currentMatch }) => {
      if (typeof matches === 'number') setMatches(matches);
      if (typeof currentMatch === 'number') setCurrent(currentMatch);
    });
  }, []);

  // re-issue search on text change
  useEffect(() => {
    if (!open) return;
    if (!activeTab || activeTab.kind !== 'web') return;
    if (!text) {
      window.vastra?.find?.stop(activeTabId);
      setMatches(0); setCurrent(0);
      return;
    }
    window.vastra?.find?.start(activeTabId, text);
  }, [text, open, activeTabId, activeTab]);

  // Clear the page's highlights on close. The shell unmounts this component
  // when the bar closes, so the "open" flag never flips to false here — the
  // effect cleanup is what actually runs (also when switching tabs).
  useEffect(() => {
    if (!open || !activeTabId) return undefined;
    return () => window.vastra?.find?.stop(activeTabId);
  }, [open, activeTabId]);

  const next = (forward) => {
    if (!text || !activeTab || activeTab.kind !== 'web') return;
    window.vastra?.find?.next(activeTabId, text, forward);
  };

  const onKey = (e) => {
    if (e.key === 'Enter')  { e.preventDefault(); next(!e.shiftKey); }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ y: -8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -8, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="absolute right-3 top-1 z-40 flex items-center gap-1.5 rounded-xl border border-border bg-elevated px-2 py-1 shadow-soft focus-within:border-accent/60"
          role="search"
          aria-label="Find in page"
        >
          <Search size={14} className="text-ink-soft" />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder="Find in page"
            aria-label="Find in page"
            data-composite-input="true"
            type="search"
            autoComplete="off"
            spellCheck="false"
            className="h-7 w-56 bg-transparent text-[12.5px] outline-none placeholder:text-ink-soft/70"
          />
          {text && (
            // Sighted users see the counter update as they type. Without a live
            // region a screen-reader user never learns whether the term was
            // found at all, which makes find-in-page unusable for them.
            <span role="status" aria-live="polite" aria-atomic="true" className="text-[10.5px] tabular-nums text-ink-soft">
              {matches === 0 ? 'No matches' : `${current}/${matches}`}
            </span>
          )}
          <button type="button" aria-label="Previous match" onClick={() => next(false)} disabled={!matches} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-40"><ChevronUp size={13} /></button>
          <button type="button" aria-label="Next match" onClick={() => next(true)} disabled={!matches} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-40"><ChevronDown size={13} /></button>
          <button type="button" aria-label="Close find in page" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><X size={13} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
