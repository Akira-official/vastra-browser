import React, { useEffect, useState } from 'react';
import { Calculator as CalcIcon, ArrowLeftRight, Timer as TimerIcon, KeyRound, QrCode, Search, Languages, Hash } from 'lucide-react';
import { WidgetCard } from './Productivity';

// ---------- calculator ----------------------------------------------------
export function CalculatorWidget() {
  const [expr, setExpr] = useState('');
  let result = '';
  try {
    if (/^[\d+\-*/().\s]*$/.test(expr) && expr) {
      // eslint-disable-next-line no-new-func
      const v = Function(`return (${expr})`)();
      if (typeof v === 'number' && isFinite(v)) result = String(+v.toFixed(8));
    }
  } catch {}
  return (
    <WidgetCard title="Calculator" icon={CalcIcon}>
      <input value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="e.g. (12 * 7) + 3"
        className="h-9 w-full rounded-lg border border-border bg-app/60 px-3 text-[13px] tabular-nums outline-none focus:border-accent/60" />
      <div className="mt-2 text-right font-serif-display text-2xl tabular-nums">{result || '—'}</div>
    </WidgetCard>
  );
}

// ---------- unit converter (km <-> mi for MVP) --------------------------
export function ConverterWidget() {
  const [km, setKm] = useState(10);
  return (
    <WidgetCard title="Converter" icon={ArrowLeftRight}>
      <div className="grid grid-cols-2 gap-2 items-center">
        <input type="number" value={km} onChange={(e) => setKm(+e.target.value || 0)}
          className="h-9 rounded-lg border border-border bg-app/60 px-2 text-[13px] tabular-nums outline-none focus:border-accent/60" />
        <span className="text-[11px] text-ink-soft">km</span>
        <div className="h-9 rounded-lg bg-muted/60 px-2 grid items-center text-[13px] tabular-nums">{(km * 0.621371).toFixed(2)}</div>
        <span className="text-[11px] text-ink-soft">miles</span>
      </div>
    </WidgetCard>
  );
}


// ---------- stopwatch ----------------------------------------------------
export function StopwatchWidget() {
  const [running, setRunning] = useState(false);
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now() - ms;
    const t = setInterval(() => setMs(Date.now() - start), 50);
    return () => clearInterval(t);
  }, [running]);
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60), cs = Math.floor((ms % 1000) / 10);
  return (
    <WidgetCard title="Stopwatch" icon={TimerIcon}>
      <div className="font-serif-display text-3xl tabular-nums">{String(m).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}.{String(cs).padStart(2, '0')}</div>
      <div className="mt-2 flex gap-2">
        <button onClick={() => setRunning((v) => !v)}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[11.5px] font-medium text-accent-fg">
          {running ? 'Stop' : 'Start'}
        </button>
        <button onClick={() => { setRunning(false); setMs(0); }} className="text-[11px] text-ink-soft hover:text-ink">Reset</button>
      </div>
    </WidgetCard>
  );
}

// ---------- countdown timer (minutes input) -----------------------------
export function CountdownTimerWidget() {
  const [target, setTarget] = useState(5);
  const [endTs, setEndTs] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const remain = endTs ? Math.max(0, endTs - now) : target * 60_000;
  const m = Math.floor(remain / 60_000);
  const s = Math.floor((remain % 60_000) / 1000);
  return (
    <WidgetCard title="Countdown" icon={TimerIcon}>
      <div className="font-serif-display text-3xl tabular-nums">{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</div>
      <div className="mt-2 flex items-center gap-2">
        <input type="number" value={target} onChange={(e) => setTarget(Math.max(1, +e.target.value || 1))}
          className="h-7 w-16 rounded-md border border-border bg-app/60 px-2 text-[12px] tabular-nums" />
        <button onClick={() => setEndTs(Date.now() + target * 60_000)}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[11px] font-medium text-accent-fg">Start</button>
        <button onClick={() => setEndTs(null)} className="text-[11px] text-ink-soft hover:text-ink">Stop</button>
      </div>
    </WidgetCard>
  );
}

// ---------- password generator ------------------------------------------
export function PasswordWidget() {
  const [len, setLen] = useState(16);
  const [pw, setPw] = useState('');
  const gen = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    // Cryptographic randomness with rejection sampling, so every character is equally likely.
    const limit = 256 - (256 % chars.length);
    let s = '';
    while (s.length < len) {
      for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
        if (b < limit && s.length < len) s += chars[b % chars.length];
      }
    }
    setPw(s);
  };
  return (
    <WidgetCard title="Password" icon={KeyRound}>
      <div className="font-mono text-[12px] break-all rounded-lg border border-border bg-app/60 p-2 min-h-[40px]">{pw || 'Click Generate'}</div>
      <div className="mt-2 flex items-center gap-2">
        <input type="number" value={len} onChange={(e) => setLen(Math.max(4, Math.min(64, +e.target.value || 16)))}
          className="h-7 w-14 rounded-md border border-border bg-app/60 px-2 text-[12px] tabular-nums" />
        <span className="text-[11px] text-ink-soft">chars</span>
        <button onClick={gen} className="ml-auto inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[11px] font-medium text-accent-fg">Generate</button>
        <button onClick={() => pw && (navigator.clipboard?.writeText(pw))} className="text-[11px] text-ink-soft hover:text-ink">Copy</button>
      </div>
    </WidgetCard>
  );
}

// ---------- QR code (rendered by api.qrserver.com) ----------------------
export function QRWidget() {
  const [text, setText] = useState('https://vastra.vyomagroup.online');
  const src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(text)}`;
  return (
    <WidgetCard title="QR Code" icon={QrCode}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Text or URL"
        className="h-8 w-full rounded-lg border border-border bg-app/60 px-2 text-[12px] outline-none focus:border-accent/60" />
      <div className="mt-2 grid place-items-center">
        <img src={src} alt="" width={140} height={140} className="rounded-lg" />
      </div>
    </WidgetCard>
  );
}

// ---------- character counter -------------------------------------------
export function CharCounterWidget() {
  const [text, setText] = useState('');
  return (
    <WidgetCard title="Character Counter" icon={Hash}>
      <textarea value={text} onChange={(e) => setText(e.target.value)}
        className="h-24 w-full resize-none rounded-lg border border-border bg-app/60 p-2 text-[12px] outline-none focus:border-accent/60"
        placeholder="Paste text here…" />
      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-soft">
        <span>{text.length} chars</span>
        <span>{text.trim().split(/\s+/).filter(Boolean).length} words</span>
      </div>
    </WidgetCard>
  );
}

// ---------- search inline ------------------------------------------------
export function MiniSearchWidget() {
  const [q, setQ] = useState('');
  return (
    <WidgetCard title="Quick Search" icon={Search}>
      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank'); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the web…"
          className="h-9 w-full rounded-full border border-border bg-app/60 px-3 text-[12.5px] outline-none focus:border-accent/60" />
      </form>
    </WidgetCard>
  );
}
