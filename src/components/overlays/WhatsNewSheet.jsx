import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, ExternalLink } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { CURRENT_RELEASE } from '@/features/releaseNotes';
import { siteUrl } from '@/utils/site';
import { cn } from '@/utils/cn';

const TAG = {
  new: { label: 'New', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  improved: { label: 'Better', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  fixed: { label: 'Fixed', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
};

// "What's new" after an update: shown inside Vastra (no website, no download
// buttons) with a close button. Also opened from Help → What's new.
export function WhatsNewSheet() {
  const open = useUIStore((s) => !!s.whatsNew);
  const version = useUIStore((s) => s.whatsNew?.version);
  const close = useUIStore((s) => s.closeWhatsNew);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);

  useEffect(() => {
    if (!open) return undefined;
    setNativeOverlay('whats-new', true);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); setNativeOverlay('whats-new', false); };
  }, [open, close, setNativeOverlay]);

  const release = CURRENT_RELEASE;
  const allReleases = () => {
    useTabStore.getState().openWeb(siteUrl.changelog(version), useWorkspaceStore.getState().activeId);
    close();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[160] grid place-items-center p-6">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onMouseDown={close} />
          <motion.div
            role="dialog"
            aria-label={`What's new in Vastra ${version || release.version}`}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            className="relative flex max-h-[min(720px,calc(100vh-48px))] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
          >
            <div className="relative border-b border-border/70 bg-accent-soft/40 px-6 pb-5 pt-6">
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                autoFocus
                className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-elevated/80 text-ink-soft shadow-sm transition-colors hover:bg-muted hover:text-ink"
              >
                <X size={17} />
              </button>
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-accent">
                <Sparkles size={12} /> What's new · Vastra {version || release.version}
              </div>
              <h2 className="mt-1.5 font-serif-display text-[30px] leading-tight text-ink">{release.title}</h2>
              <p className="mt-1 text-[12px] text-ink-soft">You're up to date. Here's what changed.</p>
            </div>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5">
              {release.items.map((it, i) => (
                <li key={i} className="flex items-start gap-3 rounded-xl border border-border/60 bg-card/60 p-3">
                  <span className={cn('mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold', (TAG[it.tag] || TAG.new).cls)}>{(TAG[it.tag] || TAG.new).label}</span>
                  <span className="text-[12.5px] leading-relaxed text-ink">{it.text}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-3">
              <button type="button" onClick={allReleases} className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-soft hover:text-ink">
                All releases <ExternalLink size={11} />
              </button>
              <button type="button" onClick={close} className="rounded-lg bg-accent px-4 py-2 text-[12px] font-semibold text-accent-fg hover:brightness-105">
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
