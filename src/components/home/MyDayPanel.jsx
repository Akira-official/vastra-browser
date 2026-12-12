import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, CloudSun, Bell } from 'lucide-react';
import { useNotificationsStore } from '@/store/notificationsStore';
import { useSharedTasks } from '@/widgets/components/Daily';
import { MediaPlayer, useCalendarWeek } from '@/widgets/components/More';
import { useLive, useGeo } from '@/widgets/live';
import { cn } from '@/utils/cn';

// Re-map the theme's colors inside a container: dark themes get a bright
// panel with dark text and light themes a dark one — the "one bright card"
// look of the split Home. Every child keeps using the normal theme tokens.
function useInvertedVars() {
  const [vars, setVars] = useState({});
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      const get = (k) => cs.getPropertyValue(k).trim().split(/\s+/).map(Number);
      const ink = get('--ink');
      const bg = get('--bg');
      const accent = get('--accent');
      if (ink.length !== 3 || bg.length !== 3) return;
      const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t)).join(' ');
      setVars({
        '--card': mix(ink, bg, 0.0),
        '--surface': mix(ink, bg, 0.04),
        '--muted': mix(ink, bg, 0.07),
        '--elevated': mix(ink, bg, 0.02),
        '--border': mix(ink, bg, 0.14),
        '--ink': mix(bg, ink, 0.0),
        '--ink-soft': mix(bg, ink, 0.42),
        '--subtle': mix(bg, ink, 0.5),
        '--accent-soft': mix(ink, accent, 0.18),
      });
    };
    read();
    window.addEventListener('vastra:theme-applied', read);
    return () => window.removeEventListener('vastra:theme-applied', read);
  }, []);
  return vars;
}

const WMO = (code) => (code === 0 ? 'Clear' : code <= 3 ? 'Partly cloudy' : code <= 48 ? 'Fog' : code <= 67 ? 'Rain' : code <= 77 ? 'Snow' : code <= 82 ? 'Showers' : 'Storms');

export function MyDayPanel({ greet, firstName }) {
  const vars = useInvertedVars();
  const unreadNotes = useNotificationsStore((s) => s.items.filter((n) => n.unread).length);
  const [mail, setMail] = useState(0);
  const [tasks, setTasks] = useSharedTasks();
  const { events, hasCalendar } = useCalendarWeek();
  const { place } = useGeo();
  const weather = useLive(
    place ? `myday.wx.${place.lat.toFixed(2)},${place.lon.toFixed(2)}` : null,
    place ? `https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(3)}&longitude=${place.lon.toFixed(3)}&current=temperature_2m,weather_code&timezone=auto` : null,
    { ttl: 20 * 60_000, refreshMs: 30 * 60_000 },
  );

  useEffect(() => {
    if (!window.vastra?.home?.gmailUnread) return undefined;
    let alive = true;
    const load = () => window.vastra.home.gmailUnread().then((r) => { if (alive && r?.ok) setMail(r.unread || 0); }).catch(() => {});
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const badge = unreadNotes + mail;
  const nextTask = tasks.find((t) => !t.done);
  const nextEvent = events.find((e) => e.allDay || new Date(e.start) > new Date()) || events[0];
  const temp = weather.data?.current?.temperature_2m;
  const today = new Date();
  const start = new Date(today); start.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });

  return (
    <aside style={vars} className="rounded-[28px] bg-card p-5 text-ink shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)] lg:sticky lg:top-6">
      <div className="flex items-start justify-between">
        <h2 className="font-serif-display text-[34px] leading-[1.05] text-ink">
          <span className="font-semibold">{greet},</span><br />
          <span className="italic">{firstName}</span>
        </h2>
        {badge > 0 && (
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-fg" title={`${mail} unread mail · ${unreadNotes} notifications`}>
            <Bell size={11} /> {badge > 99 ? '99+' : badge}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11.5px] text-ink-soft">{today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Tile icon={CalendarDays} accent>
          <div className="text-[20px] font-semibold leading-none">{hasCalendar ? events.length : '—'}</div>
          <div className="mt-1 text-[10.5px] opacity-80">{hasCalendar ? (events.length === 1 ? 'Event today' : 'Events today') : 'Add calendar'}</div>
        </Tile>
        <Tile icon={CheckCircle2}>
          <div className="line-clamp-2 text-[11.5px] font-medium leading-snug">{nextTask ? nextTask.text : 'All clear'}</div>
          {nextTask && (
            <button type="button" onClick={() => setTasks((prev) => prev.map((t) => (t.id === nextTask.id ? { ...t, done: true } : t)))} className="mt-1 text-[10px] text-accent hover:underline">Mark done</button>
          )}
        </Tile>
        <Tile icon={CloudSun}>
          <div className="text-[20px] font-semibold leading-none">{Number.isFinite(temp) ? `${Math.round(temp)}°` : '—'}</div>
          <div className="mt-1 text-[10.5px] text-ink-soft">{weather.data ? WMO(weather.data.current?.weather_code) : 'Weather'}</div>
        </Tile>
      </div>

      {nextEvent && (
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-muted px-3 py-2.5 text-[12px]">
          <span className="h-7 w-1 rounded-full bg-accent" />
          <span className="min-w-0 flex-1 truncate font-medium">{nextEvent.title}</span>
          <span className="text-[11px] tabular-nums text-ink-soft">{nextEvent.allDay ? 'All day' : new Date(nextEvent.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
        </div>
      )}

      <div className="mt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">Playing now</div>
      <div className="mt-2 rounded-2xl bg-muted p-3"><MediaPlayer compact /></div>

      <div className="mt-5 flex items-center justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">This week</div>
        <div className="text-[11px] text-ink-soft">{today.toLocaleDateString(undefined, { month: 'long' })}</div>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center">
        {days.map((d) => {
          const isToday = d.toDateString() === today.toDateString();
          return (
            <div key={d.toISOString()} className={cn('rounded-xl py-1.5', isToday ? 'bg-accent text-accent-fg' : '')}>
              <div className={cn('text-[9.5px] uppercase', isToday ? 'opacity-80' : 'text-ink-soft')}>{d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}</div>
              <div className="text-[14px] font-semibold tabular-nums">{d.getDate()}</div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function Tile({ icon: Icon, accent = false, children }) {
  return (
    <div className={cn('flex min-h-[96px] flex-col justify-between rounded-2xl p-3', accent ? 'bg-accent text-accent-fg' : 'bg-muted text-ink')}>
      <Icon size={15} className={accent ? 'opacity-90' : 'text-accent'} />
      <div className="mt-2">{children}</div>
    </div>
  );
}
