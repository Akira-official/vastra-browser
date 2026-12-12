import React, { useState } from 'react';
import { Dice5, Coins, Smile, Sparkles, Palette as PaletteIcon } from 'lucide-react';
import { WidgetCard } from './Productivity';

// ---------- coin flip -----------------------------------------------------
export function CoinFlipWidget() {
  const [side, setSide] = useState(null);
  return (
    <WidgetCard title="Coin Flip" icon={Coins}>
      <div className="grid place-items-center py-2">
        <div className="font-serif-display text-3xl">{side ?? '—'}</div>
      </div>
      <button onClick={() => setSide(Math.random() < 0.5 ? 'Heads' : 'Tails')}
        className="mt-1 w-full rounded-full bg-accent py-1.5 text-[12px] font-medium text-accent-fg">
        Flip
      </button>
    </WidgetCard>
  );
}

// ---------- dice ----------------------------------------------------------
export function DiceWidget() {
  const [rolls, setRolls] = useState([3, 5]);
  return (
    <WidgetCard title="Dice" icon={Dice5}>
      <div className="flex items-center justify-center gap-3 py-2">
        {rolls.map((n, i) => (
          <div key={i} className="grid h-12 w-12 place-items-center rounded-lg bg-app/60 font-serif-display text-2xl shadow-soft">
            {n}
          </div>
        ))}
      </div>
      <button onClick={() => setRolls([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)])}
        className="mt-1 w-full rounded-full bg-accent py-1.5 text-[12px] font-medium text-accent-fg">
        Roll
      </button>
    </WidgetCard>
  );
}

// ---------- random joke (static, rotates daily) -------------------------
export function JokeWidget() {
  const jokes = [
    "Why don't programmers like nature? It has too many bugs.",
    "I told my computer I needed a break and it said no problem — it'll go to sleep.",
    "There are 10 kinds of people: those who understand binary and those who don't.",
    "Why was the JavaScript developer sad? Because they didn't know how to null their feelings.",
  ];
  const today = jokes[new Date().getDate() % jokes.length];
  return (
    <WidgetCard title="Joke" icon={Smile}>
      <p className="text-[12.5px] leading-relaxed">{today}</p>
    </WidgetCard>
  );
}

// ---------- random fact ---------------------------------------------------
export function FactWidget() {
  const facts = [
    "Honey never spoils — archaeologists have found edible 3,000-year-old jars.",
    "Octopuses have three hearts and blue blood.",
    "A day on Venus is longer than its year.",
    "Bananas are berries; strawberries aren't.",
  ];
  const f = facts[new Date().getDate() % facts.length];
  return (
    <WidgetCard title="Did you know?" icon={Sparkles}>
      <p className="text-[12.5px] leading-relaxed">{f}</p>
    </WidgetCard>
  );
}

// ---------- color of the day --------------------------------------------
export function ColorOfDayWidget() {
  const colors = ['#F97316','#F43F5E','#8B5CF6','#0EA5E9','#10B981','#F59E0B','#475569'];
  const c = colors[new Date().getDay() % colors.length];
  return (
    <WidgetCard title="Color">
      <div className="flex items-center gap-3">
        <div className="h-14 w-14 shrink-0 rounded-2xl shadow-soft" style={{ background: c }} />
        <div>
          <div className="text-[13px] font-semibold">{c}</div>
          <p className="text-[11px] text-ink-soft">Today's accent</p>
        </div>
      </div>
    </WidgetCard>
  );
}

// ---------- palette generator -------------------------------------------
export function PaletteWidget() {
  const [seed, setSeed] = useState(0);
  const hues = [seed * 60 % 360, (seed * 60 + 36) % 360, (seed * 60 + 72) % 360, (seed * 60 + 108) % 360, (seed * 60 + 144) % 360];
  return (
    <WidgetCard title="Palette" icon={PaletteIcon}>
      <div className="grid grid-cols-5 gap-1.5">
        {hues.map((h, i) => (
          <div key={i} className="aspect-square rounded-lg shadow-soft" style={{ background: `hsl(${h} 70% 55%)` }} />
        ))}
      </div>
      <button onClick={() => setSeed(seed + 1)}
        className="mt-3 w-full rounded-full bg-muted py-1.5 text-[12px] font-medium text-ink-soft hover:text-ink">
        New palette
      </button>
    </WidgetCard>
  );
}

// ---------- fortune cookie -----------------------------------------------
export function FortuneWidget() {
  const fortunes = [
    'A calm mind brings inner strength.',
    'Small daily improvements compound into stunning results.',
    'A fresh tab a day keeps the chaos away.',
    'Focus on what matters — Vastra has your back.',
  ];
  const today = fortunes[new Date().getDay() % fortunes.length];
  return (
    <WidgetCard title="Fortune">
      <p className="font-serif-display italic text-[14px] leading-snug">"{today}"</p>
    </WidgetCard>
  );
}
