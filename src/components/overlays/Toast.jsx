import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, Info, AlertTriangle } from 'lucide-react';
import { cn } from '@/utils/cn';

// Lightweight toast/snackbar system. Anywhere in the app:
//   import { toast } from '@/components/overlays/Toast';
//   toast.success('Bookmark added');
//   toast.info('URL copied');
//   toast.error('Couldn\'t save file');

let push = null;

export const toast = {
  success: (msg, opts) => push?.({ kind: 'success', msg, ...opts }),
  info:    (msg, opts) => push?.({ kind: 'info',    msg, ...opts }),
  error:   (msg, opts) => push?.({ kind: 'error',   msg, ...opts }),
  dismiss: (id)        => push?.({ kind: 'dismiss', id }),
};

const ICONS = {
  success: { I: Check,          c: 'text-emerald-500 bg-emerald-500/15' },
  info:    { I: Info,           c: 'text-accent bg-accent-soft' },
  error:   { I: AlertTriangle,  c: 'text-rose-500 bg-rose-500/15' },
};

export function ToastHost() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    push = (msg) => {
      if (msg.kind === 'dismiss') {
        setItems((prev) => prev.filter((t) => t.id !== msg.id));
        return;
      }
      const id = Math.random().toString(36).slice(2);
      const ttl = msg.ttl ?? 2400;
      setItems((prev) => [...prev, { id, ...msg }]);
      setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id));
      }, ttl);
    };
    return () => { push = null; };
  }, []);

  return (
    // Toasts carry the only confirmation for many actions (saved, copied,
    // disconnected), so they must reach screen readers. Errors interrupt;
    // everything else waits for a pause. The container is always in the DOM so
    // assistive tech has a live region to watch before the first toast fires.
    <div
      className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex flex-col items-center gap-2"
      role="region"
      aria-label="Notifications"
    >
      <AnimatePresence initial={false}>
        {items.map((t) => {
          const { I, c } = ICONS[t.kind] || ICONS.info;
          return (
            <motion.div
              key={t.id}
              // Errors interrupt whatever the screen reader is saying; the rest
              // are announced at the next natural pause.
              role={t.kind === 'error' ? 'alert' : 'status'}
              aria-live={t.kind === 'error' ? 'assertive' : 'polite'}
              initial={{ y: 24, opacity: 0, scale: 0.96 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 8, opacity: 0, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-elevated/95 px-3 py-1.5 shadow-pop backdrop-blur"
            >
              <span className={cn('grid h-5 w-5 place-items-center rounded-full', c)}>
                <I size={11} />
              </span>
              <span className="text-[12px] font-medium text-ink">{t.msg}</span>
              {t.action && (
                <button
                  onClick={() => { t.action.onClick?.(); toast.dismiss(t.id); }}
                  className="ml-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium text-accent hover:brightness-110"
                >
                  {t.action.label}
                </button>
              )}
              <button
                onClick={() => toast.dismiss(t.id)}
                className="grid h-5 w-5 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
                aria-label="Dismiss"
              >
                <X size={10} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
