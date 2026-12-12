import React, { useEffect, useState } from 'react';
import { Calendar as CalIcon, Globe } from 'lucide-react';
import { WidgetCard } from './Productivity';

// ---------- digital clock -------------------------------------------------
export function ClockWidget({ settings }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const h24 = !!settings?.h24;
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: !h24 });
  const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <WidgetCard title="Clock">
      <div className="font-serif-display text-4xl leading-none tabular-nums">{time}</div>
      <p className="mt-1 text-[12px] text-ink-soft">{date}</p>
    </WidgetCard>
  );
}

// ---------- analog clock --------------------------------------------------
export function AnalogClockWidget() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const sec = now.getSeconds();
  const min = now.getMinutes() + sec / 60;
  const hr  = (now.getHours() % 12) + min / 60;
  return (
    <WidgetCard title="Analog Clock">
      <div className="grid place-items-center py-1">
        <svg viewBox="0 0 100 100" className="h-32 w-32">
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgb(var(--border))" strokeWidth="1.5" />
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
            return <line key={i} x1={50 + Math.cos(a) * 42} y1={50 + Math.sin(a) * 42}
              x2={50 + Math.cos(a) * 46} y2={50 + Math.sin(a) * 46} stroke="rgb(var(--subtle))" strokeWidth="1.5" />;
          })}
          <line x1="50" y1="50" x2={50 + Math.cos((hr / 12) * Math.PI * 2 - Math.PI / 2) * 24}
            y2={50 + Math.sin((hr / 12) * Math.PI * 2 - Math.PI / 2) * 24} stroke="rgb(var(--ink))" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="50" y1="50" x2={50 + Math.cos((min / 60) * Math.PI * 2 - Math.PI / 2) * 34}
            y2={50 + Math.sin((min / 60) * Math.PI * 2 - Math.PI / 2) * 34} stroke="rgb(var(--ink))" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="50" y1="50" x2={50 + Math.cos((sec / 60) * Math.PI * 2 - Math.PI / 2) * 38}
            y2={50 + Math.sin((sec / 60) * Math.PI * 2 - Math.PI / 2) * 38} stroke="rgb(var(--accent))" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="50" cy="50" r="2" fill="rgb(var(--accent))" />
        </svg>
      </div>
    </WidgetCard>
  );
}

// ---------- world clock (configurable zone) ------------------------------
export function WorldClockWidget({ settings }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const zone = settings?.zone || 'America/New_York';
  const label = settings?.label || zone.split('/').pop()?.replace('_', ' ');
  const time = now.toLocaleTimeString([], { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  return (
    <WidgetCard title={label} icon={Globe}>
      <div className="font-serif-display text-3xl tabular-nums">{time}</div>
      <p className="text-[11px] text-ink-soft">{zone}</p>
    </WidgetCard>
  );
}

// ---------- calendar month ------------------------------------------------
export function CalendarMonthWidget() {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days  = new Date(year, month + 1, 0).getDate();
  return (
    <WidgetCard title={now.toLocaleString('en', { month: 'long', year: 'numeric' })} icon={CalIcon}>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
        {['S','M','T','W','T','F','S'].map((d, i) => <div key={i} className="text-ink-soft">{d}</div>)}
        {Array.from({ length: first }).map((_, i) => <div key={'e' + i} />)}
        {Array.from({ length: days }).map((_, i) => {
          const day = i + 1;
          const isToday = day === now.getDate();
          return <div key={day}
            className={`grid h-7 place-items-center rounded ${isToday ? 'bg-accent text-accent-fg font-semibold' : 'text-ink hover:bg-muted/60'}`}>
            {day}
          </div>;
        })}
      </div>
    </WidgetCard>
  );
}

// ---------- date countdown -----------------------------------------------
export function CountdownWidget({ settings }) {
  const target = settings?.target ? new Date(settings.target) : new Date(new Date().getFullYear() + 1, 0, 1);
  const label = settings?.label || `New Year ${target.getFullYear()}`;
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const diff = Math.max(0, target - now);
  const days = Math.floor(diff / 86_400_000);
  const hrs  = Math.floor((diff / 3_600_000) % 24);
  return (
    <WidgetCard title="Countdown">
      <div className="font-serif-display text-3xl">{days}<span className="text-base text-ink-soft"> d</span> {hrs}<span className="text-base text-ink-soft"> h</span></div>
      <p className="text-[11px] text-ink-soft">until {label}</p>
    </WidgetCard>
  );
}

// ---------- week number / day of year ------------------------------------
export function WeekNumberWidget() {
  const d = new Date();
  const t = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d - t) / 86_400_000 + t.getDay() + 1) / 7);
  return <BigStat title="Week" value={week} sub={`of ${new Date().getFullYear()}`} />;
}
export function DayOfYearWidget() {
  const d = new Date();
  const start = new Date(d.getFullYear(), 0, 0);
  const day = Math.floor((d - start) / 86_400_000);
  return <BigStat title="Day of Year" value={day} sub={`${365 - day} left`} />;
}

function BigStat({ title, value, sub }) {
  return (
    <WidgetCard title={title}>
      <div className="font-serif-display text-4xl">{value}</div>
      <p className="text-[11px] text-ink-soft">{sub}</p>
    </WidgetCard>
  );
}
