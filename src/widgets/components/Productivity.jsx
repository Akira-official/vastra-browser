import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Pause, RotateCcw, Plus, Check, Square, Coffee, Heart, GlassWater, Footprints, Wind, Smile, Frown, Meh, SmilePlus, Laugh } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { cn } from '@/utils/cn';
import { useSharedTasks } from './Daily';

// ---------- focus / pomodoro ----------------------------------------------
export function FocusTimerWidget() {
  const initial = 25 * 60;
  const [remaining, setRemaining] = useState(initial);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => { if (remaining === 0) setRunning(false); }, [remaining]);
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  const pct = 1 - remaining / initial;

  return (
    <WidgetCard title="Focus Timer">
      <div className="font-serif-display text-4xl leading-none">{mm}:{ss}</div>
      <p className="mt-1 text-[11px] text-ink-soft">Stay focused, breathe deep.</p>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button onClick={() => setRunning((v) => !v)}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[11.5px] font-medium text-accent-fg shadow-soft">
          {running ? <><Pause size={11} /> Pause</> : <><Play size={11} /> Start</>}
        </button>
        <button onClick={() => { setRunning(false); setRemaining(initial); }}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-muted px-3 text-[11.5px] text-ink-soft hover:text-ink">
          <RotateCcw size={11} /> Reset
        </button>
      </div>
    </WidgetCard>
  );
}

// ---------- tasks (local-only) --------------------------------------------
export function TasksWidget() {
  // Same list as the Today card, kept in sync live.
  const [items, setItems] = useSharedTasks();
  const [input, setInput] = useState('');

  return (
    <WidgetCard title="Tasks">
      <ul className="space-y-1.5">
        {items.slice(0, 4).map((t) => (
          <li key={t.id} className="flex items-center gap-2 text-[12.5px]">
            <button onClick={() => setItems(items.map((i) => i.id === t.id ? { ...i, done: !i.done } : i))}
              className={cn('grid h-4 w-4 place-items-center rounded border', t.done ? 'bg-accent border-accent text-accent-fg' : 'border-border')}>
              {t.done && <Check size={10} />}
            </button>
            <span className={cn('flex-1 truncate', t.done && 'line-through text-ink-soft')}>{t.text}</span>
          </li>
        ))}
        {items.length === 0 && <li className="text-[11.5px] text-ink-soft">Nothing yet — add a task below.</li>}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (!input.trim()) return; setItems([...items, { id: Date.now(), text: input.trim(), done: false }]); setInput(''); }}
        className="mt-3 flex items-center gap-1.5">
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add a task…"
          className="h-7 flex-1 rounded-md border border-border bg-app/60 px-2 text-[11.5px] outline-none focus:border-accent/60" />
        <button className="grid h-7 w-7 place-items-center rounded-md bg-accent text-accent-fg"><Plus size={12} /></button>
      </form>
    </WidgetCard>
  );
}

// ---------- sticky notes --------------------------------------------------
export function StickyNotesWidget() {
  const [text, setText] = useState(() => safe('vastra.w.note', ''));
  useEffect(() => persist('vastra.w.note', text), [text]);
  return (
    <WidgetCard title="Note">
      <textarea value={text} onChange={(e) => setText(e.target.value)}
        placeholder="Quick scratchpad — typed here, kept locally."
        className="h-28 w-full resize-none rounded-lg border border-border bg-app/60 p-2 text-[12px] outline-none focus:border-accent/60" />
    </WidgetCard>
  );
}

// ---------- habit tracker (7-day grid) -----------------------------------
export function HabitTrackerWidget({ settings }) {
  const label = settings?.label || 'Daily habit';
  const [days, setDays] = useState(() => safe('vastra.w.habit', Array(7).fill(false)));
  useEffect(() => persist('vastra.w.habit', days), [days]);
  const toggle = (i) => setDays(days.map((d, j) => (j === i ? !d : d)));
  return (
    <WidgetCard title="Habit Tracker">
      <p className="text-[11.5px] text-ink-soft">{label}</p>
      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {['M','T','W','T','F','S','S'].map((l, i) => (
          <button key={i} onClick={() => toggle(i)}
            className={cn('aspect-square rounded-md text-[10px] font-medium transition-colors',
              days[i] ? 'bg-accent text-accent-fg' : 'bg-muted text-ink-soft hover:bg-muted/80')}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-2 text-[10.5px] text-ink-soft">{days.filter(Boolean).length}/7 days this week</div>
    </WidgetCard>
  );
}

// ---------- water intake --------------------------------------------------
export function WaterIntakeWidget() {
  const target = 8;
  const [glasses, setGlasses] = useState(() => safe('vastra.w.water', 0));
  useEffect(() => persist('vastra.w.water', glasses), [glasses]);
  return (
    <WidgetCard title="Water" icon={GlassWater}>
      <div className="font-serif-display text-3xl">{glasses}<span className="text-base text-ink-soft">/{target}</span></div>
      <p className="text-[11px] text-ink-soft">glasses today</p>
      <div className="mt-3 grid grid-cols-8 gap-1">
        {Array.from({ length: target }).map((_, i) => (
          <button key={i} onClick={() => setGlasses(i + 1)}
            className={cn('aspect-square rounded-md', i < glasses ? 'bg-sky-400/70' : 'bg-muted')} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button onClick={() => setGlasses(Math.min(target, glasses + 1))}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-sky-500 px-3 text-[11px] font-medium text-white">
          +1 glass
        </button>
        <button onClick={() => setGlasses(0)} className="text-[11px] text-ink-soft hover:text-ink">Reset</button>
      </div>
    </WidgetCard>
  );
}

// ---------- steps (logged by the user, resets daily) -------------------
export function StepsWidget() {
  const today = new Date().toDateString();
  const [state, setState] = useState(() => {
    const v = safe('vastra.w.steps', { day: today, steps: 0, goal: 8000 });
    return v.day === today ? v : { ...v, day: today, steps: 0 };
  });
  useEffect(() => persist('vastra.w.steps', state), [state]);
  const pct = Math.min(100, Math.round((state.steps / state.goal) * 100));
  const add = (n) => setState((s) => ({ ...s, steps: Math.max(0, s.steps + n) }));
  return (
    <WidgetCard title="Steps" icon={Footprints}>
      <div className="font-serif-display text-3xl tabular-nums">{state.steps.toLocaleString()}</div>
      <p className="text-[11px] text-ink-soft">of {state.goal.toLocaleString()} today</p>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        {[500, 1000, 2500].map((n) => (
          <button key={n} type="button" onClick={() => add(n)} className="h-7 rounded-full bg-emerald-500/12 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400">+{n.toLocaleString()}</button>
        ))}
        <button type="button" onClick={() => setState((s) => ({ ...s, steps: 0 }))} className="ml-auto text-[11px] text-ink-soft hover:text-ink">Reset</button>
      </div>
    </WidgetCard>
  );
}

// ---------- breathing exercise (4-7-8) -----------------------------------
export function BreathingWidget() {
  const [phase, setPhase] = useState(0);    // 0 in, 1 hold, 2 out
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const durations = [4000, 7000, 8000];
    const t = setTimeout(() => setPhase((phase + 1) % 3), durations[phase]);
    return () => clearTimeout(t);
  }, [running, phase]);

  const label = ['Inhale', 'Hold', 'Exhale'][phase];
  const scale = phase === 0 ? 1 : phase === 1 ? 1 : 0.6;
  const duration = phase === 0 ? 4 : phase === 1 ? 7 : 8;

  return (
    <WidgetCard title="Breathe" icon={Wind}>
      <div className="grid place-items-center py-2">
        <motion.div
          animate={{ scale }}
          transition={{ duration, ease: 'easeInOut' }}
          className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-sky-300 to-violet-300 text-white text-[12.5px] font-medium shadow-soft"
        >
          {label}
        </motion.div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10.5px] text-ink-soft">4-7-8 method</span>
        <button onClick={() => setRunning((v) => !v)}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-accent px-3 text-[11px] font-medium text-accent-fg">
          {running ? 'Stop' : 'Start'}
        </button>
      </div>
    </WidgetCard>
  );
}

// ---------- gratitude -----------------------------------------------------
export function GratitudeWidget() {
  const [text, setText] = useState(() => safe('vastra.w.gratitude', ''));
  useEffect(() => persist('vastra.w.gratitude', text), [text]);
  return (
    <WidgetCard title="Gratitude" icon={Heart}>
      <p className="text-[11px] text-ink-soft">One thing you're grateful for today.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)}
        className="mt-2 h-24 w-full resize-none rounded-lg border border-border bg-app/60 p-2 text-[12px] outline-none focus:border-accent/60"
        placeholder="Today I'm grateful for…" />
    </WidgetCard>
  );
}

// ---------- mood tracker --------------------------------------------------
export function MoodWidget() {
  const moods = [[Frown, 'Low'], [Meh, 'Okay'], [Smile, 'Good'], [SmilePlus, 'Great'], [Laugh, 'Amazing']];
  const [mood, setMood] = useState(() => safe('vastra.w.mood', 2));
  useEffect(() => persist('vastra.w.mood', mood), [mood]);
  return (
    <WidgetCard title="Mood" icon={Smile}>
      <p className="text-[11.5px] text-ink-soft">How are you feeling?</p>
      <div className="mt-3 flex items-center justify-between">
        {moods.map(([Face, label], i) => (
          <button key={label} onClick={() => setMood(i)} aria-label={label} aria-pressed={mood === i} title={label}
            className={cn('grid h-10 w-10 place-items-center rounded-xl transition-all',
              mood === i ? 'bg-accent-soft text-accent ring-2 ring-accent' : 'bg-muted/60 text-ink-soft hover:bg-muted hover:text-ink')}>
            <Face size={20} strokeWidth={1.8} />
          </button>
        ))}
      </div>
    </WidgetCard>
  );
}

// ---------- coffee count -------------------------------------------------
export function CoffeeWidget() {
  const [n, setN] = useState(() => safe('vastra.w.coffee', 0));
  useEffect(() => persist('vastra.w.coffee', n), [n]);
  return (
    <WidgetCard title="Coffee" icon={Coffee}>
      <div className="flex items-center gap-2">
        <span className="font-serif-display text-3xl tabular-nums">{n}</span>
        <span className="flex gap-0.5 text-amber-700 dark:text-amber-500" aria-hidden>
          {Array.from({ length: Math.min(n, 6) }).map((_, i) => <Coffee key={i} size={15} />)}
        </span>
      </div>
      <p className="text-[11px] text-ink-soft">cups today</p>
      <div className="mt-2 flex gap-2">
        <button onClick={() => setN(n + 1)} className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-700 px-3 text-[11px] font-medium text-white">+1</button>
        <button onClick={() => setN(0)} className="text-[11px] text-ink-soft hover:text-ink">Reset</button>
      </div>
    </WidgetCard>
  );
}

// ---------- common widget shell -----------------------------------------
// Shared bento tile: rounded 22px card, accent icon chip, optional action
// on the right of the header.
export function WidgetCard({ title, icon: Icon, action, className, children }) {
  return (
    <Card className={cn('v-widget flex h-full flex-col p-4', className)}>
      {(title || Icon) && (
        <div className="mb-2.5 flex items-center gap-2">
          {Icon && <span className="v-widget-icon"><Icon size={12} /></span>}
          <div className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{title}</div>
          {action}
        </div>
      )}
      <div className="min-h-0 flex-1">{children}</div>
    </Card>
  );
}

// tiny local helpers
function safe(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } }
function persist(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
