import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Columns3, X, Check, FileText } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useTabStore } from '@/store/tabStore';
import { Favicon } from '../ui/Favicon';
import { cn } from '@/utils/cn';
import { AI_PROVIDERS } from '@/features/ai/aiProviders';
import { runCompare } from '@/features/ai/aiActions';

// Ask once, compare answers: opens the chosen AIs side by side in split view
// and sends each the same prompt.
export function CompareDialog() {
  const compare = useUIStore((s) => s.compare);
  const close = useUIStore((s) => s.closeCompare);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const saved = usePrefsStore((s) => s.compareProviders) || ['chatgpt', 'gemini', 'claude'];
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const [prompt, setPrompt] = useState('');
  const [picked, setPicked] = useState(saved);
  const [withPage, setWithPage] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const open = !!compare;

  useEffect(() => {
    if (!open) return undefined;
    setPrompt(compare.prompt || '');
    setPicked(usePrefsStore.getState().compareProviders || ['chatgpt', 'gemini', 'claude']);
    setWithPage(false);
    setNativeOverlay('compare', true);
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); setNativeOverlay('compare', false); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const canUsePage = activeTab?.kind === 'web' && !activeTab.asleep;
  const toggle = (id) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 4 ? cur : [...cur, id]));

  const submit = async () => {
    let text = prompt.trim();
    if (!text || picked.length < 2 || busy) return;
    setBusy(true);
    if (withPage && canUsePage) {
      const page = await window.vastra?.ai?.pageContent?.(activeTab.id).catch(() => null);
      if (page?.ok) {
        const body = page.selection || page.text || '';
        text = `${text}\n\nAbout: "${page.title}" (${page.url})${body ? `\n\n"""\n${body.slice(0, 12000)}\n"""` : ''}`;
      }
    }
    close();
    setBusy(false);
    runCompare(text, picked);
  };

  return createPortal(
    <div className="fixed inset-0 z-[150] grid place-items-center p-6">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onMouseDown={close} />
      <motion.div
        role="dialog"
        aria-label="Compare AI answers"
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className="relative w-full max-w-[560px] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
      >
        <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent"><Columns3 size={16} /></span>
          <div className="flex-1">
            <div className="text-[13.5px] font-semibold text-ink">Compare AI answers</div>
            <div className="text-[11px] text-ink-soft">Ask once. Each AI answers side by side, using your own accounts.</div>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={15} /></button>
        </div>

        <div className="space-y-3 p-4">
          <textarea
            ref={inputRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); }}
            rows={4}
            placeholder="What do you want to ask? e.g. Plan a 3-day trip to Goa on a student budget"
            data-composite-input="true"
            className="w-full resize-none rounded-xl border border-border bg-card px-3 py-2.5 text-[13px] text-ink outline-none placeholder:text-ink-soft/70 focus:border-accent/60"
          />

          <div>
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Ask these ({picked.length}/4)</div>
            <div className="flex flex-wrap gap-1.5">
              {AI_PROVIDERS.map((p) => {
                const on = picked.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggle(p.id)}
                    aria-pressed={on}
                    className={cn(
                      'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors',
                      on ? 'border-accent/60 bg-accent-soft text-ink' : 'border-border text-ink-soft hover:bg-muted hover:text-ink',
                    )}
                  >
                    <Favicon url={p.url} src={p.icon} size={13} />
                    {p.name}
                    {on && <Check size={12} className="text-accent" />}
                  </button>
                );
              })}
            </div>
          </div>

          <label className={cn('flex items-center gap-2 text-[12px]', canUsePage ? 'cursor-pointer text-ink' : 'cursor-not-allowed text-ink-soft/60')}>
            <input type="checkbox" checked={withPage && canUsePage} disabled={!canUsePage} onChange={(e) => setWithPage(e.target.checked)} className="accent-[rgb(var(--accent))]" />
            <FileText size={13} />
            Include the page I'm on{canUsePage ? ` (${activeTab.title || 'this page'})` : ' (open a web page first)'}
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
          <span className="text-[10.5px] text-ink-soft">Not signed in to one? It opens anyway — sign in there and paste.</span>
          <div className="flex gap-2">
            <button type="button" onClick={close} className="rounded-lg px-3 py-2 text-[12px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <button
              type="button"
              onClick={submit}
              disabled={!prompt.trim() || picked.length < 2 || busy}
              className="rounded-lg bg-accent px-3.5 py-2 text-[12px] font-semibold text-accent-fg hover:brightness-105 disabled:opacity-50"
            >
              Compare {picked.length ? `(${picked.length})` : ''} · Ctrl+Enter
            </button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
