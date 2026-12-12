import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, ShieldCheck, ArrowUpRight, Settings as SettingsIcon } from 'lucide-react';
import { AppIcon } from '../ui/AppIcon';
import { useDefaultBrowser } from '@/hooks/useDefaultBrowser';

// Chrome/Arc-style first-launch banner.
// Win11 won't let any app silently flip the default — so we register
// Vastra as a candidate, open `ms-settings:defaultapps`, and watch for
// the status flip when the user returns.

const KEY = 'vastra.defaultBrowserDismissed';

export function DefaultBrowserPrompt() {
  const { status, isDefault, busy, mode, awaitingReturn, setAwaitingReturn, setAsDefault } = useDefaultBrowser();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);

  // Show only when (a) we're not the default, and (b) the user hasn't dismissed.
  useEffect(() => {
    const dismissed = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
    if (dismissed) { setOpen(false); return; }
    if (isDefault) { setOpen(false); return; }
    setOpen(true);
  }, [isDefault]);

  // When status flips to default while the banner is open → celebrate then dismiss.
  useEffect(() => {
    if (!open) return;
    if (isDefault) {
      setDone(true);
      const t = setTimeout(() => { dismiss(); }, 1600);
      return () => clearTimeout(t);
    }
  }, [isDefault, open]);

  const dismiss = () => {
    try { localStorage.setItem(KEY, '1'); } catch {}
    setOpen(false);
    setDone(false);
  };

  const handleSetDefault = async () => {
    const r = await setAsDefault();
    if (r?.mode === 'silent' && (r.status?.isHttp && r.status?.isHttps)) {
      setDone(true);
      setTimeout(dismiss, 1400);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ y: 32, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 32, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3"
        >
          <div className="pointer-events-auto flex w-full max-w-2xl items-center gap-3 rounded-2xl border border-border bg-elevated/95 px-3 py-2 shadow-pop backdrop-blur">
            <motion.span
              initial={{ scale: 0.6, rotate: -8 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 18 }}
              className="drop-shadow-[0_6px_18px_rgba(249,115,22,0.35)]"
            >
              <AppIcon size={38} />
            </motion.span>

            <div className="min-w-0 flex-1">
              <AnimatePresence mode="wait" initial={false}>
                {done ? (
                  <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <div className="text-[12.5px] font-semibold leading-tight text-emerald-600">
                      Vastra is now your default browser
                    </div>
                    <div className="truncate text-[11px] text-ink-soft">All web links open in calm space — thank you.</div>
                  </motion.div>
                ) : awaitingReturn ? (
                  <motion.div key="awaiting" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <div className="text-[12.5px] font-semibold leading-tight">
                      We opened your Windows settings
                    </div>
                    <div className="truncate text-[11px] text-ink-soft">
                      Pick <span className="font-medium text-ink">Vastra</span> under <span className="font-medium text-ink">Web browser</span>, then come back.
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key="cta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <div className="text-[12.5px] font-semibold leading-tight">
                      Make Vastra your default browser
                    </div>
                    <div className="truncate text-[11px] text-ink-soft">
                      Open every link in calm, focused space — switch any time in Settings.
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <motion.span
                  key="badge"
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-[12px] font-medium text-emerald-600"
                >
                  <Check size={13} /> Default
                </motion.span>
              ) : awaitingReturn ? (
                <motion.div key="awaiting-cta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <button onClick={dismiss} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">
                    Maybe later
                  </button>
                  <button
                    onClick={() => setAwaitingReturn(false)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-muted"
                  >
                    <SettingsIcon size={12} /> Reopen settings
                  </button>
                </motion.div>
              ) : (
                <motion.div key="cta-buttons" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
                  <button
                    onClick={dismiss}
                    className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink"
                  >
                    Not now
                  </button>
                  <motion.button
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleSetDefault}
                    disabled={busy}
                    className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft disabled:opacity-70"
                  >
                    {busy ? (
                      <>
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/70 border-t-transparent" />
                        Opening…
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={13} /> Set as default <ArrowUpRight size={12} />
                      </>
                    )}
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              onClick={dismiss}
              aria-label="Dismiss"
              className="grid h-7 w-7 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
            >
              <X size={13} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
