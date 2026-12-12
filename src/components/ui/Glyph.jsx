import React from 'react';
import { cn } from '@/utils/cn';

// Custom SVG glyph set used in place of emoji throughout the app.
// Each glyph is a small abstract mark (16-24px range) tuned to feel
// calm, modern, and slightly hand-drawn. Stroked with currentColor.

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

const GLYPHS = {
  // Workspaces
  sunrise: (
    <g {...STROKE}>
      <path d="M3 18h18" />
      <path d="M5 18a7 7 0 0 1 14 0" />
      <path d="M12 3v4M5 7l2 2M19 7l-2 2" />
    </g>
  ),
  palette: (
    <g {...STROKE}>
      <path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.7-1 1.2-2-.6-1.2.2-2.5 1.5-2.5H17a4 4 0 0 0 4-4A8 8 0 0 0 12 3Z" />
      <circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="11" r="1" fill="currentColor" stroke="none" />
    </g>
  ),
  megaphone: (
    <g {...STROKE}>
      <path d="M3 11v2a1 1 0 0 0 1 1h2l8 5V5l-8 5H4a1 1 0 0 0-1 1Z" />
      <path d="M17 8a5 5 0 0 1 0 8" />
    </g>
  ),
  book: (
    <g {...STROKE}>
      <path d="M4 4h7a3 3 0 0 1 3 3v13" />
      <path d="M20 4h-7a3 3 0 0 0-3 3v13" />
      <path d="M4 4v15h7" />
      <path d="M20 4v15h-7" />
    </g>
  ),
  wallet: (
    <g {...STROKE}>
      <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2H5a2 2 0 0 0-2 2V7Z" />
      <path d="M3 11h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6Z" />
      <circle cx="16" cy="15" r="1.1" fill="currentColor" stroke="none" />
    </g>
  ),
  sparkle: (
    <g {...STROKE}>
      <path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6Z" />
      <path d="M19 16l.7 1.8L21.5 18l-1.8.7L19 20.5l-.7-1.8L16.5 18l1.8-.7Z" />
    </g>
  ),
  leaf: (
    <g {...STROKE}>
      <path d="M4 20c0-9 7-16 16-16 0 9-7 16-16 16Z" />
      <path d="M4 20 14 10" />
    </g>
  ),
  compass: (
    <g {...STROKE}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5 13 14l-5.5 2.5L10 11Z" />
    </g>
  ),
  flame: (
    <g {...STROKE}>
      <path d="M12 3c2 4 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 1 .5 2 1.5 2C10 7 11 5 12 3Z" />
    </g>
  ),
  rocket: (
    <g {...STROKE}>
      <path d="M14 4c4 0 6 2 6 6-2 2-4 3-6 3-1 1-3 2-4 2-1-1-2-3-2-4 0-2 1-4 3-6 0 0 1.5-1 3-1Z" />
      <path d="M9 13c-1 0-3 1-4 4 3-1 4-3 4-4Z" />
      <circle cx="15" cy="9" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
};

export function Glyph({ name, size = 18, className, style }) {
  const inner = GLYPHS[name] || GLYPHS.sparkle;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      style={style}
      aria-hidden="true"
    >
      {inner}
    </svg>
  );
}

export const GLYPH_NAMES = Object.keys(GLYPHS);
