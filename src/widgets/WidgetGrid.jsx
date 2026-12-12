import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowUp, ArrowDown, Maximize2, Minimize2 } from 'lucide-react';
import { useWidgetsStore } from '@/store/widgetsStore';
import { getWidget } from './registry';
import { cn } from '@/utils/cn';

// Renders the user's widget layout. In edit mode each tile gets remove +
// move + resize controls, plus a wobble animation that mirrors iOS.

// 12-column bento grid. Tall/big tiles span two rows; the grid packs
// densely so smaller tiles fill the gaps.
const SPAN_CLASS = {
  sm: 'sm:col-span-3',
  md: 'sm:col-span-4',
  lg: 'sm:col-span-6',
  wide: 'sm:col-span-8',
  xl: 'sm:col-span-12',
  tall: 'sm:col-span-4 sm:row-span-2',
  big: 'sm:col-span-6 sm:row-span-2',
};
const NEXT_SPAN = { sm: 'md', md: 'lg', lg: 'wide', wide: 'xl', xl: 'tall', tall: 'big', big: 'sm' };

export function WidgetGrid({ editing }) {
  const items   = useWidgetsStore((s) => s.items);
  const remove  = useWidgetsStore((s) => s.remove);
  const moveUp  = useWidgetsStore((s) => s.moveUp);
  const moveDown= useWidgetsStore((s) => s.moveDown);
  const setSpan = useWidgetsStore((s) => s.setSpan);
  const update  = useWidgetsStore((s) => s.update);

  return (
    <motion.div
      initial="hidden" animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04 } } }}
      className="mx-auto grid w-full max-w-5xl grid-flow-row-dense auto-rows-[minmax(150px,auto)] grid-cols-1 gap-3 sm:grid-cols-12"
    >
      <AnimatePresence>
        {items.map((it, idx) => {
          const def = getWidget(it.kind);
          if (!def) return null;
          const { Component } = def;
          return (
            <motion.div
              key={it.id}
              layout
              // Each tile animates itself in, so widgets added later appear too
              // (relying on the parent's stagger left new tiles at opacity 0).
              initial={{ opacity: 0, y: 12 }}
              animate={editing
                ? { opacity: 1, y: 0, rotate: [-0.4, 0.4, -0.4], transition: { rotate: { repeat: Infinity, duration: 1.6 }, opacity: { duration: 0.25 }, y: { duration: 0.25 } } }
                : { opacity: 1, y: 0, rotate: 0, transition: { duration: 0.25, delay: Math.min(idx, 10) * 0.03 } }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={cn('relative col-span-1', SPAN_CLASS[it.span] || SPAN_CLASS.md)}
            >
              <Component settings={it.settings} onSettings={(patch) => update(it.id, { settings: { ...(it.settings || {}), ...patch } })} />

              {editing && (
                <div className="absolute -right-1.5 -top-1.5 z-10 flex items-center gap-0.5">
                  <button onClick={() => moveUp(it.id)} className="grid h-6 w-6 place-items-center rounded-full bg-elevated text-ink-soft shadow-pop hover:text-ink" aria-label="Move up"   disabled={idx === 0}><ArrowUp size={11} /></button>
                  <button onClick={() => moveDown(it.id)} className="grid h-6 w-6 place-items-center rounded-full bg-elevated text-ink-soft shadow-pop hover:text-ink" aria-label="Move down" disabled={idx === items.length - 1}><ArrowDown size={11} /></button>
                  <button onClick={() => setSpan(it.id, NEXT_SPAN[it.span] || 'md')} className="grid h-6 w-6 place-items-center rounded-full bg-elevated text-ink-soft shadow-pop hover:text-ink" aria-label="Resize">
                    {it.span === 'xl' ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                  </button>
                  <button onClick={() => remove(it.id)} className="grid h-6 w-6 place-items-center rounded-full bg-rose-500 text-white shadow-pop hover:brightness-110" aria-label="Remove"><X size={11} /></button>
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </motion.div>
  );
}
