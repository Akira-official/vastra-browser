import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Download, RefreshCw, Users, ShieldCheck, Megaphone, Sparkles,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useNotificationsStore } from '@/store/notificationsStore';
import { cn } from '@/utils/cn';
import { useDialog } from '@/hooks/useDialog';

const ICONS = {
  download: { i: Download,    c: 'text-emerald-500 bg-emerald-500/15' },
  update:   { i: Sparkles,    c: 'text-violet-500 bg-violet-500/15' },
  team:     { i: Users,       c: 'text-sky-500 bg-sky-500/15' },
  sync:     { i: RefreshCw,   c: 'text-amber-500 bg-amber-500/15' },
  system:   { i: ShieldCheck, c: 'text-rose-500 bg-rose-500/15' },
  default:  { i: Megaphone,   c: 'text-ink-soft bg-muted' },
};

export function NotificationCenter() {
  const open  = useUIStore((s) => s.showNotifications);
  const close = useUIStore((s) => s.setNotifications);
  // Keyboard users need Escape, a focus trap, and focus handed back to the
  // bell button when the panel closes.
  const { ref: panelRef, dialogProps } = useDialog(open, () => close(false), { labelledBy: 'notification-center-title' });
  const items = useNotificationsStore((s) => s.items);
  const markAllRead = useNotificationsStore((s) => s.markAllRead);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/10"
            onClick={() => close(false)}
          />
          <motion.aside
            ref={panelRef}
            {...dialogProps}
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="fixed right-4 top-16 z-50 w-[360px] max-w-[92vw] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
          >
            <header className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <div>
                <div id="notification-center-title" className="text-[13.5px] font-semibold">Notification Center</div>
                <div className="text-[10.5px] text-ink-soft">{items.filter((i) => i.unread).length} unread</div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={markAllRead} className="text-[10.5px] text-accent">Mark all read</button>
                <button type="button" aria-label="Close notification center" onClick={() => close(false)} className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted">
                  <X size={13} />
                </button>
              </div>
            </header>

            <div className="flex items-center gap-1.5 border-b border-border/70 px-3 py-2 text-[10.5px]">
              {['All','Downloads','Sync','Updates','Activity'].map((t, i) => (
                <button key={t} className={cn('rounded-full border px-2 py-0.5', i === 0 ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border text-ink-soft hover:bg-muted')}>
                  {t}
                </button>
              ))}
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Recent</div>
              {items.map((n) => {
                const meta = ICONS[n.kind] || ICONS.default;
                return (
                  <div key={n.id} className={cn('mb-1 flex items-start gap-2 rounded-lg p-2 transition-colors hover:bg-muted/60', n.unread && 'bg-accent-soft/40')}>
                    <span className={cn('mt-0.5 grid h-8 w-8 place-items-center rounded-lg', meta.c)}>
                      <meta.i size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="truncate text-[12.5px] font-medium">{n.title}</span>
                        <span className="ml-2 text-[10px] text-ink-soft">{n.time}</span>
                      </div>
                      <div className="truncate text-[11px] text-ink-soft">{n.detail}</div>
                    </div>
                    <button className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">Open</button>
                  </div>
                );
              })}
            </div>

            <footer className="border-t border-border/70 px-4 py-2 text-center">
              <button className="text-[11px] text-ink-soft hover:text-ink">View all notifications</button>
            </footer>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
