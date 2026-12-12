import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Star, Trash2, Pencil, Check, X } from 'lucide-react';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { Favicon } from '../ui/Favicon';
import { useUIStore } from '@/store/uiStore';

// Chrome-style "Bookmark added" inline editor. Pops anchored to the URL
// bar star button. Lets the user retitle or remove immediately.

export function BookmarkAddedPopover({ open, anchorRect, bookmark, onClose }) {
  const ref = useRef(null);
  const edit = useBookmarksStore((s) => s.edit);
  const remove = useBookmarksStore((s) => s.remove);
  const removeByUrl = useBookmarksStore((s) => s.removeByUrl);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);

  const [name, setName] = useState('');
  useEffect(() => { if (open && bookmark) setName(bookmark.title || ''); }, [open, bookmark]);

  useEffect(() => {
    setNativeOverlay('bookmark-popover', !!open);
    return () => setNativeOverlay('bookmark-popover', false);
  }, [open, setNativeOverlay]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        if (bookmark?.id && name.trim() && name !== bookmark.title) edit(bookmark.id, { title: name.trim() });
        onClose();
      }
    };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, bookmark, name, edit]);

  if (!open || !bookmark) return null;

  const W = 280;
  const left = anchorRect ? Math.max(8, Math.min(window.innerWidth - W - 8, anchorRect.right - W)) : 200;
  const top  = anchorRect ? anchorRect.bottom + 8 : 80;

  const done = () => {
    if (name.trim() && name !== bookmark.title) edit(bookmark.id, { title: name.trim() });
    onClose();
  };
  const removeIt = () => {
    if (bookmark.id) remove(bookmark.id);
    else if (bookmark.url) removeByUrl(bookmark.url);
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        ref={ref}
        initial={{ opacity: 0, scale: 0.96, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -4 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        style={{ position: 'fixed', left, top, width: W }}
        className="z-[60] overflow-hidden rounded-2xl border border-border bg-elevated/95 shadow-pop backdrop-blur"
      >
        <header className="flex items-center justify-between border-b border-border/70 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-accent-soft text-accent">
              <Star size={13} className="fill-accent" />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold">Bookmark added</div>
              <div className="truncate text-[10.5px] text-ink-soft">Saved to All Bookmarks</div>
            </div>
          </div>
          <button type="button" aria-label="Close bookmark editor" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
            <X size={13} />
          </button>
        </header>

        <div className="p-3">
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-border/60 bg-app/60 p-2">
            <Favicon url={bookmark.url} src={bookmark.favicon} size={16} />
            <div className="min-w-0 truncate text-[11px] text-ink-soft">{bookmark.url}</div>
          </div>
          <label className="block">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Name</span>
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card pl-2">
              <Pencil size={11} className="text-ink-soft" />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') done(); }}
                placeholder="Bookmark name"
                autoFocus
                className="h-8 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-soft/70"
              />
            </div>
          </label>
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
          <button
            onClick={removeIt}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-rose-500 hover:bg-rose-500/10"
          >
            <Trash2 size={11} /> Remove
          </button>
          <button
            onClick={done}
            className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11.5px] font-medium text-accent-fg shadow-soft hover:brightness-110"
          >
            <Check size={11} /> Done
          </button>
        </footer>
      </motion.div>
    </AnimatePresence>
  );
}
