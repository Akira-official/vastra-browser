import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search as SearchIcon, X, Check } from 'lucide-react';
import { useWidgetsStore } from '@/store/widgetsStore';
import { WIDGETS, CATEGORIES } from './registry';
import { cn } from '@/utils/cn';

// Modal: pick any widget from the registry and add it to the home page.
// Already-added widgets show a green check (you can still add duplicates).

export function WidgetPicker({ open, onClose }) {
  const items = useWidgetsStore((s) => s.items);
  const add   = useWidgetsStore((s) => s.add);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');

  const usedKinds = useMemo(() => new Set(items.map((i) => i.kind)), [items]);

  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase();
    return WIDGETS.filter((w) =>
      (cat === 'All' || w.category === cat) &&
      (!text || w.name.toLowerCase().includes(text) || w.description.toLowerCase().includes(text))
    );
  }, [q, cat]);

  if (!open) return null;
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm"
      >
        <motion.div
          initial={{ y: 12, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
          onClick={(e) => e.stopPropagation()}
          className="flex h-[80vh] w-[760px] max-w-[94vw] flex-col overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
        >
          <header className="flex items-center justify-between gap-3 border-b border-border/70 p-4">
            <div className="min-w-0">
              <div className="text-[14px] font-semibold">Add a widget</div>
              <div className="text-[11px] text-ink-soft">Pick from {WIDGETS.length} widgets across {CATEGORIES.length} categories.</div>
            </div>
            <div className="relative">
              <SearchIcon size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search widgets"
                className="h-8 w-56 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60" />
            </div>
            <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"><X size={14} /></button>
          </header>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 px-4 py-2.5">
            {['All', ...CATEGORIES].map((c) => (
              <button key={c} onClick={() => setCat(c)}
                className={cn('rounded-full border px-3 py-1 text-[11.5px]',
                  cat === c ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border text-ink-soft hover:bg-muted')}>
                {c}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filtered.map((w) => {
                const used = usedKinds.has(w.kind);
                return (
                  <button key={w.kind}
                    onClick={() => { add(w.kind, w.defaultSpan); }}
                    className="group flex items-start gap-3 rounded-2xl border border-border/60 bg-card p-3 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-pop"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                      <w.icon size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[12.5px] font-semibold">{w.name}</span>
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9.5px] text-ink-soft">{w.category}</span>
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-ink-soft">{w.description}</div>
                    </div>
                    {used ? (
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500/15 text-emerald-600"><Check size={11} /></span>
                    ) : (
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-accent-fg"><Plus size={11} /></span>
                    )}
                  </button>
                );
              })}
            </div>

            {filtered.length === 0 && (
              <div className="grid place-items-center py-16 text-center text-[12px] text-ink-soft">No widgets match.</div>
            )}
          </div>

          <footer className="flex items-center justify-between border-t border-border/70 px-4 py-2.5">
            <span className="text-[11px] text-ink-soft">{filtered.length} of {WIDGETS.length} shown</span>
            <button onClick={onClose} className="inline-flex items-center gap-1 rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110">
              Done
            </button>
          </footer>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
