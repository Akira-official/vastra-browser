import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AppIcon } from '../ui/AppIcon';

// First-paint splash. Fades out shortly after mount so the user
// always sees the calm Vastra moment, then the dashboard arrives.
export function Splash() {
  const [show, setShow] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShow(false), 900);
    return () => clearTimeout(t);
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="bg-vastra-mesh pointer-events-none fixed inset-0 z-[100] grid place-items-center bg-app"
        >
          <motion.div
            initial={{ scale: 0.85, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 240, damping: 22 }}
            className="flex flex-col items-center gap-3"
          >
            <motion.div
              animate={{ y: [0, -3, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="drop-shadow-[0_12px_30px_rgba(249,115,22,0.35)]"
            >
              <AppIcon size={96} />
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 }}
              className="text-center"
            >
              <div className="font-serif-display text-2xl tracking-tight">Vastra</div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-ink-soft">Browse Beyond</div>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 96 }}
              transition={{ delay: 0.4, duration: 0.6 }}
              className="mt-1 h-[2px] overflow-hidden rounded-full bg-muted"
            >
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '100%' }}
                transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
                className="h-full w-1/3 rounded-full bg-accent"
              />
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
