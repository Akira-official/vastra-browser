import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, Check } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useShortcutsStore } from '@/store/shortcutsStore';
import { Favicon } from '../ui/Favicon';
import { isUrlLike } from '@/utils/url';
import { normalizeHost } from '@/utils/favicon';
import { cn } from '@/utils/cn';

// Chrome/Arc-style shortcut grid for the new tab page.
// - icons are auto-fetched via the favicon service (never hardcoded)
// - hover lift + sheen, dark/light supported
// - add (with URL detection) + remove (× on hover)

export function QuickLinks() {
  const items = useShortcutsStore((s) => s.items);
  const removeShortcut = useShortcutsStore((s) => s.remove);
  const addShortcut = useShortcutsStore((s) => s.add);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);

  const [editing, setEditing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04, delayChildren: 0.18 } } }}
      className="mx-auto mt-8 flex w-full max-w-2xl flex-wrap justify-center gap-3"
    >
      {items.map((it) => (
        <ShortcutTile
          key={it.id}
          item={it}
          editing={editing}
          onOpen={(e) => navigateOrOpen(it.url, ws, { forceNew: e?.ctrlKey || e?.metaKey })}
          onRemove={() => removeShortcut(it.id)}
        />
      ))}

      <motion.button
        variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
        whileHover={{ y: -3 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setShowAdd(true)}
        className="group flex w-[68px] flex-col items-center gap-1.5"
      >
        <span className="grid h-12 w-12 place-items-center rounded-2xl border border-dashed border-border bg-transparent text-ink-soft transition-all group-hover:border-accent/40 group-hover:bg-muted group-hover:text-ink">
          <Plus size={16} />
        </span>
        <span className="text-[10.5px] font-medium text-ink-soft">Add</span>
      </motion.button>

      {items.length > 0 && (
        <motion.button
          variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setEditing((v) => !v)}
          className="group flex w-[68px] flex-col items-center gap-1.5"
        >
          <span className={cn(
            'grid h-12 w-12 place-items-center rounded-2xl border text-ink-soft transition-all',
            editing ? 'border-accent/50 bg-accent-soft text-accent' : 'border-border bg-card group-hover:bg-muted'
          )}>
            {editing ? <Check size={16} /> : <SquaresIcon />}
          </span>
          <span className="text-[10.5px] font-medium text-ink-soft">{editing ? 'Done' : 'Edit'}</span>
        </motion.button>
      )}

      <AddShortcutDialog
        open={showAdd}
        onClose={() => setShowAdd(false)}
        onSubmit={(payload) => { addShortcut(payload); setShowAdd(false); }}
      />
    </motion.div>
  );
}

function ShortcutTile({ item, editing, onOpen, onRemove }) {
  return (
    <motion.div
      variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.96 }}
      className="group relative flex w-[68px] flex-col items-center gap-1.5"
    >
      <button onClick={editing ? undefined : onOpen} className="contents">
        <span className="relative grid h-12 w-12 place-items-center overflow-hidden rounded-2xl bg-card shadow-soft transition-all group-hover:shadow-pop">
          <span className="absolute inset-0 bg-gradient-to-br from-white/40 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          <Favicon url={item.url} size={26} />
        </span>
        <span className="mt-1.5 line-clamp-1 max-w-full text-[10.5px] font-medium text-ink-soft">{item.name}</span>
      </button>

      <AnimatePresence>
        {editing && (
          <motion.button
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            onClick={onRemove}
            className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-rose-500 text-white shadow-soft"
            aria-label={`Remove ${item.name}`}
          >
            <X size={11} />
          </motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SquaresIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3"  width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function AddShortcutDialog({ open, onClose, onSubmit }) {
  const [name, setName] = useState('');
  const [url, setUrl]   = useState('');
  const validUrl = url.trim() && isUrlLike(url);
  const hostName = validUrl ? normalizeHost(url) : '';

  React.useEffect(() => {
    if (open) { setName(''); setUrl(''); }
  }, [open]);

  if (!open) return null;
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm"
      >
        <motion.div
          initial={{ y: 8, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="w-[400px] max-w-[90vw] rounded-2xl border border-border bg-elevated p-5 shadow-pop"
        >
          <div className="mb-3 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
              {validUrl ? <Favicon url={url} size={22} /> : <Plus size={16} className="text-ink-soft" />}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold">Add shortcut</div>
              <div className="text-[10.5px] text-ink-soft">{hostName || 'paste a URL to fetch the icon'}</div>
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="YouTube"
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60"
            />
          </label>
          <label className="mt-3 block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">URL</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="youtube.com"
              autoFocus
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60"
            />
          </label>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button onClick={onClose} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              disabled={!validUrl}
              onClick={() => onSubmit({ name: name.trim() || hostName, url: url.startsWith('http') ? url : `https://${url}` })}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft disabled:opacity-50"
            >
              <Plus size={12} /> Add shortcut
            </motion.button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
