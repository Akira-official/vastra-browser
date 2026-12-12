import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Download } from 'lucide-react';

// Chrome-style "paper flying to the download icon" animation. The
// download manager fires `downloads:added` from main → renderer pushes
// a flyer here that animates from the viewport center to the URL bar
// download button (data-target="download-icon").

let pushFlyer = null;
export function emitDownloadFlyer(meta) { if (pushFlyer) pushFlyer(meta); }

export function DownloadFlyAnimation() {
  const [flyers, setFlyers] = useState([]);

  useEffect(() => {
    pushFlyer = (meta) => {
      const id = (meta?.id || Math.random().toString(36)) + ':' + Date.now();
      setFlyers((prev) => [...prev, { id, name: meta?.name || 'file' }]);
      // Auto-remove after the animation completes.
      setTimeout(() => setFlyers((prev) => prev.filter((f) => f.id !== id)), 1500);
    };
    return () => { pushFlyer = null; };
  }, []);

  return (
    <AnimatePresence>
      {flyers.map((f) => <Flyer key={f.id} flyer={f} />)}
    </AnimatePresence>
  );
}

function Flyer({ flyer }) {
  // Resolve target rect at mount; if the icon isn't on screen yet, fall
  // back to top-right corner so the animation still feels directional.
  const [target, setTarget] = useState(null);
  useEffect(() => {
    const el = document.querySelector('[data-target="download-icon"]');
    if (el) {
      const r = el.getBoundingClientRect();
      setTarget({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    } else {
      setTarget({ x: window.innerWidth - 90, y: 56 });
    }
  }, []);

  const startX = window.innerWidth / 2;
  const startY = window.innerHeight / 2;
  if (!target) return null;

  return (
    <motion.div
      initial={{ x: startX, y: startY, opacity: 0, scale: 0.6 }}
      animate={{
        x: [startX, target.x, target.x],
        y: [startY, target.y - 24, target.y],
        opacity: [0, 1, 1, 0],
        scale: [0.6, 1.05, 0.5],
      }}
      transition={{ duration: 1.1, ease: [0.22, 0.7, 0.2, 1], times: [0, 0.25, 0.8, 1] }}
      exit={{ opacity: 0 }}
      className="pointer-events-none fixed left-0 top-0 z-[60]"
    >
      <span
        className="-translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-2.5 py-1 text-[10px] font-medium text-accent-fg shadow-[0_10px_30px_rgba(249,115,22,0.45)]"
        style={{ position: 'absolute' }}
      >
        <Download size={11} /> {flyer.name?.length > 18 ? flyer.name.slice(0, 16) + '…' : flyer.name}
      </span>
    </motion.div>
  );
}
