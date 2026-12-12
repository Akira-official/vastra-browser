import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Folder, Plus } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { cn } from '@/utils/cn';

const TONE = {
  orange: 'text-orange-500', rose: 'text-rose-500', amber: 'text-amber-500',
  emerald: 'text-emerald-500', sky: 'text-sky-500', violet: 'text-violet-500', slate: 'text-slate-500',
};

// In top-tabs mode there is no sidebar, so Spaces live in this small chip at
// the start of the tab row. One click lists every space; picking one swaps
// the tab strip to that space's tabs.
export function WorkspaceChip() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setActive = useWorkspaceStore((s) => s.setActive);
  const addWorkspace = useWorkspaceStore((s) => s.addWorkspace);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const active = workspaces.find((w) => w.id === activeId);
  const ordered = useMemo(() => {
    const list = (workspaces || []).filter(Boolean);
    return [...list.filter((w) => w.pinned), ...list.filter((w) => !w.pinned)];
  }, [workspaces]);

  // The menu drops over the page, which is a native view that would paint
  // above React. Registering the overlay reveals the app UI while it's open.
  useEffect(() => {
    if (!open) return undefined;
    setNativeOverlay('workspace-chip', true);
    const onDoc = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      setNativeOverlay('workspace-chip', false);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setNativeOverlay]);

  return (
    <div ref={ref} className="no-drag relative flex items-center">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title="Switch space"
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          'flex h-7 max-w-[140px] items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-colors',
          open ? 'bg-surface text-ink shadow-[inset_0_0_0_1px_rgb(var(--border))]' : 'text-ink-soft hover:bg-surface/65 hover:text-ink'
        )}
      >
        <Folder size={13} className={TONE[active?.color] || TONE.orange} />
        <span className="truncate">{active?.name || 'Space'}</span>
        <ChevronDown size={12} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute left-0 top-9 z-50 w-56 rounded-xl border border-border bg-elevated p-1.5 shadow-pop"
          >
            <div className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Spaces</div>
            {ordered.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitem"
                onClick={() => { setActive(w.id); setOpen(false); }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink hover:bg-muted"
              >
                <Folder size={14} className={TONE[w.color] || TONE.orange} />
                <span className="min-w-0 flex-1 truncate">{w.name}</span>
                {w.id === activeId && <Check size={13} className="text-accent" />}
              </button>
            ))}
            <div className="my-1 h-px bg-border/60" />
            <button
              type="button"
              role="menuitem"
              onClick={() => { addWorkspace({ name: `Workspace ${workspaces.length + 1}` }); setOpen(false); }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink-soft hover:bg-muted hover:text-ink"
            >
              <Plus size={14} /> New space
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
