import React from 'react';

// Abstract SVG illustrations used in hero/empty states.
// All scale via viewBox, render at the size of their container,
// and use currentColor + accent for theming.

export function Illustration({ name, className }) {
  switch (name) {
    case 'mountain': return <Mountain className={className} />;
    case 'orbit':    return <Orbit className={className} />;
    case 'horizon':  return <Horizon className={className} />;
    case 'wave':     return <Wave className={className} />;
    case 'grid':     return <Grid className={className} />;
    default:         return null;
  }
}

function Mountain({ className }) {
  return (
    <svg viewBox="0 0 320 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"  stopColor="rgb(var(--accent))" stopOpacity="0.18" />
          <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgb(var(--accent))" stopOpacity="0.55" />
          <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <rect width="320" height="120" fill="url(#sky-grad)" />
      <circle cx="240" cy="38" r="14" fill="rgb(var(--accent))" opacity="0.85" />
      <path d="M0 120 L0 96 L60 60 L110 92 L150 70 L210 100 L260 80 L320 110 L320 120 Z" fill="url(#m1)" />
      <path d="M0 120 L0 110 L70 92 L130 108 L180 90 L240 110 L320 96 L320 120 Z" fill="rgb(var(--accent))" opacity="0.2" />
    </svg>
  );
}

function Orbit({ className }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="ob-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%"  stopColor="rgb(var(--accent))" stopOpacity="0.9" />
          <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="60" fill="url(#ob-core)" />
      <ellipse cx="100" cy="100" rx="85" ry="34" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.35" strokeWidth="1" />
      <ellipse cx="100" cy="100" rx="85" ry="34" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.2" strokeWidth="1" transform="rotate(60 100 100)" />
      <ellipse cx="100" cy="100" rx="85" ry="34" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.2" strokeWidth="1" transform="rotate(120 100 100)" />
      <circle cx="185" cy="100" r="3" fill="rgb(var(--accent))" />
      <circle cx="58"  cy="146" r="2.5" fill="rgb(var(--accent))" opacity="0.8" />
      <circle cx="142" cy="54"  r="2"   fill="rgb(var(--accent))" opacity="0.7" />
    </svg>
  );
}

function Horizon({ className }) {
  return (
    <svg viewBox="0 0 320 80" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="h-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"  stopColor="rgb(var(--accent))" stopOpacity="0.9" />
          <stop offset="100%" stopColor="rgb(var(--accent))" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <circle cx="160" cy="62" r="38" fill="url(#h-sun)" />
      <rect x="0" y="62" width="320" height="2" fill="rgb(var(--accent))" opacity="0.35" />
      <rect x="0" y="68" width="320" height="1" fill="rgb(var(--accent))" opacity="0.22" />
      <rect x="0" y="73" width="320" height="1" fill="rgb(var(--accent))" opacity="0.14" />
    </svg>
  );
}

function Wave({ className }) {
  return (
    <svg viewBox="0 0 320 60" className={className} aria-hidden="true">
      <path d="M0 30 Q40 10 80 30 T160 30 T240 30 T320 30" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.5" strokeWidth="1.5" />
      <path d="M0 40 Q40 22 80 40 T160 40 T240 40 T320 40" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.3" strokeWidth="1.2" />
      <path d="M0 50 Q40 34 80 50 T160 50 T240 50 T320 50" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.2" strokeWidth="1" />
    </svg>
  );
}

function Grid({ className }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <defs>
        <pattern id="dot-grid" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="rgb(var(--accent))" fillOpacity="0.18" />
        </pattern>
      </defs>
      <rect width="200" height="200" fill="url(#dot-grid)" />
    </svg>
  );
}
