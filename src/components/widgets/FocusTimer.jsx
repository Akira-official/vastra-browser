import React, { useEffect, useRef, useState } from 'react';
import { Card } from '../ui/Card';
import { Play, Pause, RotateCcw } from 'lucide-react';

export function FocusTimer({ initial = 25 * 60 }) {
  const [remaining, setRemaining] = useState(initial);
  const [running, setRunning] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!running) return;
    ref.current = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(ref.current);
  }, [running]);

  useEffect(() => { if (remaining === 0) setRunning(false); }, [remaining]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  const pct = 1 - remaining / initial;

  return (
    <Card className="overflow-hidden p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Focus Timer</div>
          <div className="mt-1 font-serif-display text-4xl leading-none">{mm}:{ss}</div>
          <div className="mt-1 text-[11.5px] text-ink-soft">Stay focused, breathe deep</div>
        </div>
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => setRunning((v) => !v)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-[11.5px] font-medium text-accent-fg shadow-soft transition-all hover:brightness-110"
        >
          {running ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Start</>}
        </button>
        <button
          onClick={() => { setRunning(false); setRemaining(initial); }}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-muted px-3 text-[11.5px] font-medium text-ink-soft hover:bg-muted/80 hover:text-ink"
        >
          <RotateCcw size={12} /> Reset
        </button>
      </div>
    </Card>
  );
}
