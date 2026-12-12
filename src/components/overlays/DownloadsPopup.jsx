import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Pause, Play, X, FolderOpen, MoreHorizontal, FileText, FileImage, FileVideo, FileSpreadsheet, File, Archive } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useDownloadsStore } from '@/store/downloadsStore';
import { DownloadMenu } from './DownloadMenu';
import { cn } from '@/utils/cn';
import { useDialog } from '@/hooks/useDialog';

// Mini popover anchored to the download icon in the URL bar. Live progress
// for active downloads + recent completed list. Opens the full Downloads
// page via the footer link.

const KB = 1024; const MB = KB * 1024; const GB = MB * 1024;
function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < KB) return `${n} B`;
  if (n < MB) return `${(n / KB).toFixed(0)} KB`;
  if (n < GB) return `${(n / MB).toFixed(1)} MB`;
  return `${(n / GB).toFixed(2)} GB`;
}
function fmtSpeed(bps) {
  if (!bps) return '';
  return `${fmtBytes(bps)}/s`;
}
function iconFor(name) {
  const e = (name || '').split('.').pop()?.toLowerCase();
  if (['png','jpg','jpeg','gif','webp','svg'].includes(e)) return { I: FileImage,       c: 'text-rose-500 bg-rose-500/10' };
  if (['mp4','mov','mkv','webm'].includes(e))               return { I: FileVideo,       c: 'text-violet-500 bg-violet-500/10' };
  if (['xls','xlsx','csv','ods'].includes(e))               return { I: FileSpreadsheet, c: 'text-emerald-500 bg-emerald-500/10' };
  if (['pdf'].includes(e))                                   return { I: FileText,        c: 'text-orange-500 bg-orange-500/10' };
  if (['zip','rar','7z'].includes(e))                        return { I: Archive,         c: 'text-amber-500 bg-amber-500/10' };
  return { I: File, c: 'text-ink-soft bg-muted' };
}

export function DownloadsPopup() {
  const open = useUIStore((s) => s.showDownloadsPopup);
  const setOpen = useUIStore((s) => s.setDownloadsPopup);
  // Escape, focus trap and focus restoration for the downloads flyout.
  const { ref: popupRef, dialogProps } = useDialog(open, () => setOpen(false), { labelledBy: 'downloads-popup-title' });
  const items = useDownloadsStore((s) => s.items);
  const openPage = (route) => { useUIStore.getState().setSidebarRoute('downloads'); setOpen(false); };

  if (!open) return null;
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 z-40" onClick={() => setOpen(false)}
      />
      <motion.div
        ref={popupRef}
        {...dialogProps}
        initial={{ y: -8, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: -8, opacity: 0, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 380, damping: 26 }}
        className="absolute right-3 top-[5.5rem] z-50 w-[340px] overflow-hidden rounded-2xl border border-border bg-elevated/95 shadow-pop backdrop-blur"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-border/70 px-3 py-2">
          <div>
            <div id="downloads-popup-title" className="text-[12.5px] font-semibold">Downloads</div>
            <div className="text-[10.5px] text-ink-soft">{items.length === 0 ? 'No downloads yet' : `${items.length} item${items.length === 1 ? '' : 's'}`}</div>
          </div>
          <button type="button" aria-label="Close downloads panel" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><X size={13} /></button>
        </header>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="grid place-items-center py-10 text-center text-[12px] text-ink-soft">
              Files you download will show up here.
            </div>
          ) : items.slice(0, 8).map((it) => <Row key={it.id} item={it} />)}
        </div>

        <footer className="border-t border-border/70 px-3 py-2 text-center">
          <button onClick={openPage} className="text-[11px] font-medium text-accent hover:underline">Open downloads page →</button>
        </footer>
      </motion.div>
    </AnimatePresence>
  );
}

function Row({ item }) {
  const { I, c } = iconFor(item.name);
  const total    = item.totalBytes || 0;
  const received = item.receivedBytes || 0;
  const pct      = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
  const progressing = item.state === 'progressing' || item.state === 'paused';
  const remove = useDownloadsStore((s) => s.remove);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuRect, setMenuRect] = useState(null);
  const moreRef = useRef(null);

  const pause  = () => window.vastra?.downloads?.pause(item.id);
  const resume = () => window.vastra?.downloads?.resume(item.id);
  const cancel = () => window.vastra?.downloads?.cancel(item.id);
  const openFile   = () => window.vastra?.downloads?.openFile(item.savePath);
  const openFolder = () => window.vastra?.downloads?.openFolder(item.savePath);
  const openMenu = () => {
    const r = moreRef.current?.getBoundingClientRect();
    if (r) setMenuRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    setMenuOpen(true);
  };

  return (
    <div className="mb-1 flex items-start gap-2 rounded-lg p-2 hover:bg-muted/60">
      <span className={cn('mt-0.5 grid h-9 w-9 place-items-center rounded-lg', c)}>
        <I size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <button onClick={item.state === 'completed' ? openFile : undefined} className="min-w-0 truncate text-left text-[12.5px] font-medium hover:underline">
            {item.name}
          </button>
          <span className="shrink-0 text-[10.5px] text-ink-soft">{item.state}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-ink-soft">
          <span>{fmtBytes(received)}{total ? ` / ${fmtBytes(total)}` : ''}</span>
          {progressing && <><span>·</span><span>{fmtSpeed(item.bytesPerSec)}</span></>}
        </div>
        {progressing && (
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="flex items-center gap-0.5 text-ink-soft">
        {progressing ? (
          <>
            {item.state === 'paused'
              ? <button onClick={resume} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><Play size={12} /></button>
              : <button onClick={pause}  className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><Pause size={12} /></button>}
            <button onClick={cancel} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><X size={12} /></button>
          </>
        ) : (
          <button onClick={openFolder} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><FolderOpen size={12} /></button>
        )}
        <span ref={moreRef}>
          <button onClick={openMenu} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><MoreHorizontal size={12} /></button>
        </span>
        <DownloadMenu open={menuOpen} item={item} anchorRect={menuRect} onClose={() => setMenuOpen(false)} onRemove={() => remove(item.id)} />
      </div>
    </div>
  );
}
