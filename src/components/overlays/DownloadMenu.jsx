import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link, FolderOpen, ExternalLink, Trash2, Copy, FileText } from 'lucide-react';

// Chrome-style per-row menu used by Downloads page + popup.
// Anchored via `anchorRect`; closes on outside click or Esc.

export function DownloadMenu({ open, anchorRect, item, onClose, onRemove }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !item) return null;

  const style = anchorRect
    ? { top: anchorRect.bottom + 6, left: Math.max(8, anchorRect.right - 220) }
    : { top: 80, right: 12 };

  const copy = (text) => {
    if (!text) return;
    if (window.vastra?.clipboard?.writeText) window.vastra.clipboard.writeText(text);
    else navigator.clipboard?.writeText?.(text);
  };

  const isDone = item.state === 'completed';

  return (
    <AnimatePresence>
      <motion.div
        ref={ref}
        initial={{ opacity: 0, scale: 0.96, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -4 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        style={style}
        className="fixed z-[55] w-[220px] overflow-hidden rounded-2xl border border-border bg-elevated/95 shadow-pop backdrop-blur"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-1">
          <Item
            icon={ExternalLink}
            label="Open file"
            disabled={!isDone}
            onClick={() => { window.vastra?.downloads?.openFile(item.savePath); onClose(); }}
          />
          <Item
            icon={FolderOpen}
            label="Show in folder"
            disabled={!item.savePath}
            onClick={() => { window.vastra?.downloads?.openFolder(item.savePath); onClose(); }}
          />
        </div>
        <Divider />
        <div className="p-1">
          <Item
            icon={Link}
            label="Copy download link"
            disabled={!item.url}
            onClick={() => { copy(item.url); onClose(); }}
          />
          <Item
            icon={Copy}
            label="Copy file name"
            disabled={!item.name}
            onClick={() => { copy(item.name); onClose(); }}
          />
          <Item
            icon={FileText}
            label="Copy file path"
            disabled={!item.savePath}
            onClick={() => { copy(item.savePath); onClose(); }}
          />
        </div>
        <Divider />
        <div className="p-1">
          <Item
            icon={Trash2}
            label="Remove from list"
            danger
            onClick={() => { onRemove?.(); onClose(); }}
          />
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

function Item({ icon: Icon, label, hint, onClick, disabled, danger }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={
        'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] disabled:opacity-40 ' +
        (danger
          ? 'text-rose-500 hover:bg-rose-500/10'
          : 'text-ink-soft hover:bg-muted/60 hover:text-ink')
      }
    >
      <Icon size={13} />
      <span className="flex-1 truncate">{label}</span>
      {hint && <span className="text-[10px] text-ink-soft/70">{hint}</span>}
    </button>
  );
}

function Divider() { return <div className="h-px bg-border/70" />; }
