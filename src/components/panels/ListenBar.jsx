import React from 'react';
import { Headphones, Play, Pause, SkipBack, SkipForward, X } from 'lucide-react';
import { useListenStore } from '@/features/listen/listen';
import { cn } from '@/utils/cn';

const RATES = [0.8, 1, 1.25, 1.5, 2];

// Slim player shown under the toolbar while an article is read aloud.
export function ListenBar() {
  const { active, playing, title, sentences, index, rate, toggle, skip, setRate, stop } = useListenStore();
  if (!active) return null;
  const pct = sentences.length ? Math.round(((index + 1) / sentences.length) * 100) : 0;
  return (
    <div className="relative flex h-10 shrink-0 items-center gap-2 border-b border-border/60 bg-surface/95 px-3 text-[12px]" role="region" aria-label="Read aloud">
      <Headphones size={14} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 truncate text-ink"><span className="text-ink-soft">Listening · </span>{title || 'Article'}</span>
      <div className="flex items-center gap-0.5">
        <button type="button" onClick={() => skip(-1)} aria-label="Back a sentence" className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><SkipBack size={13} /></button>
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-7 w-7 place-items-center rounded-full bg-accent text-accent-fg">{playing ? <Pause size={13} /> : <Play size={13} className="translate-x-px" />}</button>
        <button type="button" onClick={() => skip(1)} aria-label="Next sentence" className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><SkipForward size={13} /></button>
      </div>
      <div className="flex items-center gap-0.5">
        {RATES.map((r) => (
          <button key={r} type="button" onClick={() => setRate(r)} className={cn('rounded-md px-1.5 py-0.5 text-[10.5px] tabular-nums', r === rate ? 'bg-ink text-[rgb(var(--bg))]' : 'text-ink-soft hover:bg-muted')}>{r}×</button>
        ))}
      </div>
      <span className="w-9 text-right text-[10.5px] tabular-nums text-ink-soft">{pct}%</span>
      <button type="button" onClick={stop} aria-label="Stop" className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><X size={13} /></button>
      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent/70 transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}
