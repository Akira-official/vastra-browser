import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/utils/cn';

// Vastra mark — interlocking 'V' arcs with a small spark.
// Lives in the workspace header & first-run banner. Animates on mount.

export function Logo({ size = 22, animate = false, className }) {
  const arc = {
    hidden: { pathLength: 0, opacity: 0 },
    show:   { pathLength: 1, opacity: 1, transition: { duration: 0.9, ease: 'easeOut' } },
  };
  return (
    <motion.svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      initial={animate ? 'hidden' : false}
      animate={animate ? 'show' : false}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="v-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%"  stopColor="rgb(var(--accent))" />
          <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity="0.6" />
        </linearGradient>
      </defs>
      <motion.path
        d="M4 6 L16 26"
        fill="none"
        stroke="url(#v-grad)"
        strokeWidth="3.4"
        strokeLinecap="round"
        variants={arc}
      />
      <motion.path
        d="M28 6 L16 26"
        fill="none"
        stroke="url(#v-grad)"
        strokeOpacity="0.7"
        strokeWidth="3.4"
        strokeLinecap="round"
        variants={arc}
      />
      <motion.circle
        cx="24"
        cy="9"
        r="2"
        fill="rgb(var(--accent))"
        initial={animate ? { scale: 0, opacity: 0 } : false}
        animate={animate ? { scale: 1, opacity: 1 } : false}
        transition={{ delay: 0.7, type: 'spring', stiffness: 300, damping: 16 }}
      />
    </motion.svg>
  );
}
