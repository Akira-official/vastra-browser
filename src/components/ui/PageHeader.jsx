import React from 'react';
import { cn } from '@/utils/cn';

export function PageHeader({ title, subtitle, right, className }) {
  return (
    <div className={cn('relative mb-6 flex items-start justify-between gap-4', className)}>
      <div>
        <h1 className="font-serif-display text-3xl tracking-tight">{title}</h1>
        {/* A loose hand-drawn thread under every page title. */}
        <svg viewBox="0 0 120 8" className="mt-1 h-2 w-24 text-accent" aria-hidden>
          <path d="M1 5 C 18 1, 30 8, 48 4 S 80 2, 96 5 S 112 6, 119 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        {subtitle && <p className="mt-1.5 text-[12.5px] text-ink-soft">{subtitle}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

// Warm line art in Vastra's woven-cloth language: a sun, a few threads and a
// ridgeline, drawn in thin strokes in the accent and ink colours. Purely
// decorative, never interactive, and quiet enough to sit behind content.
export function LineArt({ className }) {
  return (
    <svg viewBox="0 0 520 260" className={cn('pointer-events-none select-none text-accent', className)} aria-hidden>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="390" cy="96" r="44" stroke="currentColor" strokeWidth="1.4" opacity=".55" />
        {[...Array(11)].map((_, i) => {
          const a = Math.PI + (i / 10) * Math.PI;
          return (
            <path key={i} stroke="currentColor" strokeWidth="1.2" opacity=".45"
              d={`M${390 + Math.cos(a) * 56} ${96 + Math.sin(a) * 56} L${390 + Math.cos(a) * (i % 2 ? 64 : 70)} ${96 + Math.sin(a) * (i % 2 ? 64 : 70)}`} />
          );
        })}
        {[0, 1, 2, 3].map((r) => (
          <path key={r} style={{ stroke: r % 2 ? 'rgb(var(--ink))' : 'currentColor' }} strokeWidth="1.2" opacity={r % 2 ? 0.18 : 0.42}
            d={`M40 ${150 + r * 16} C 150 ${130 + r * 16}, 250 ${176 + r * 16}, 360 ${150 + r * 16} S 470 ${140 + r * 16}, 515 ${152 + r * 16}`} />
        ))}
        <path style={{ stroke: 'rgb(var(--ink))' }} strokeWidth="1.2" opacity=".22" d="M10 240 L120 198 L175 222 L262 180 L340 214 L410 190 L515 236" />
        {[...Array(7)].map((_, i) => (
          <path key={i} style={{ stroke: 'rgb(var(--ink))' }} strokeWidth="0.9" opacity=".12" d={`M${210 + i * 42} 138 V${218 - (i % 3) * 6}`} />
        ))}
      </g>
    </svg>
  );
}

export function PageShell({ children, className }) {
  return (
    <div className="bg-vastra-mesh relative min-h-full overflow-hidden">
      <LineArt className="absolute -right-16 -top-16 hidden h-[230px] w-[460px] opacity-45 xl:block" />
      <div className={cn('relative mx-auto max-w-6xl px-8 py-10', className)}>{children}</div>
    </div>
  );
}
