import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy, LineChart, Hourglass, BookmarkCheck, Flame, Globe2, Music2, CalendarDays,
  Play, Pause, SkipBack, SkipForward, Plus, X, Check,
} from 'lucide-react';
import { WidgetCard } from './Productivity';
import { useLive } from '../live';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useDiscoverStore, hostOf } from '@/features/discover/discover';
import { Favicon } from '@/components/ui/Favicon';
import { cn } from '@/utils/cn';

const openUrl = (url) => useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId);
const store = (k, fb) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
function usePersisted(key, initial) {
  const [v, setV] = useState(() => store(key, initial));
  useEffect(() => save(key, v), [key, v]);
  return [v, setV];
}

function Empty({ children }) {
  return <p className="py-3 text-center text-[11.5px] text-ink-soft">{children}</p>;
}

// ---------------------------------------------------------------------------
// Live scores (ESPN's free scoreboards): cricket or football, live first.
const FOOTBALL_LEAGUES = [
  ['eng.1', 'Premier League'], ['esp.1', 'LaLiga'], ['uefa.champions', 'Champions League'],
  ['ger.1', 'Bundesliga'], ['ita.1', 'Serie A'], ['ind.1', 'Indian Super League'],
];
export function LiveScoresWidget({ settings, onSettings }) {
  const sport = settings?.sport === 'football' ? 'football' : 'cricket';
  const league = settings?.league || 'eng.1';
  const url = sport === 'cricket'
    ? 'https://site.api.espn.com/apis/site/v2/sports/cricket/scorepanel'
    : `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard`;
  const live = useLive(`scores.${sport}.${sport === 'football' ? league : 'all'}`, url, { ttl: 60_000, refreshMs: 60_000 });

  const matches = useMemo(() => {
    const d = live.data;
    if (!d) return [];
    const events = sport === 'cricket'
      ? (d.scores || []).flatMap((l) => (l.events || []).map((e) => ({ ...e, league: l.leagues?.[0]?.abbreviation || l.leagues?.[0]?.name })))
      : (d.events || []).map((e) => ({ ...e, league: d.leagues?.[0]?.abbreviation }));
    return events.map((e) => {
      const c = e.competitions?.[0] || {};
      const state = e.status?.type?.state || c.status?.type?.state; // pre | in | post
      return {
        id: e.id,
        league: e.league || '',
        state,
        detail: e.status?.type?.shortDetail || e.status?.type?.description || '',
        note: c.status?.summary || e.status?.summary || c.notes?.[0]?.text || '',
        link: e.links?.find((l) => l.rel?.includes('summary'))?.href || e.links?.[0]?.href || '',
        teams: (c.competitors || []).map((t) => ({
          name: t.team?.shortDisplayName || t.team?.abbreviation || t.team?.name || '',
          abbr: t.team?.abbreviation || '',
          logo: t.team?.logo || '',
          score: t.score ?? '',
          winner: !!t.winner,
        })),
      };
    }).sort((a, b) => ({ in: 0, pre: 1, post: 2 }[a.state] ?? 3) - ({ in: 0, pre: 1, post: 2 }[b.state] ?? 3)).slice(0, 5);
  }, [live.data, sport]);

  return (
    <WidgetCard title="Live scores" icon={Trophy} action={
      <div className="flex rounded-full bg-muted/70 p-0.5 text-[10.5px]">
        {['cricket', 'football'].map((s) => (
          <button key={s} type="button" onClick={() => onSettings?.({ sport: s })} className={cn('rounded-full px-2 py-0.5 capitalize', s === sport ? 'bg-card text-ink shadow-sm' : 'text-ink-soft')}>{s}</button>
        ))}
      </div>
    }>
      {sport === 'football' && (
        <select value={league} onChange={(e) => onSettings?.({ league: e.target.value })} className="mb-2 w-full rounded-lg border border-border/70 bg-card px-2 py-1 text-[11px]" aria-label="League">
          {FOOTBALL_LEAGUES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      {!matches.length && (live.loading ? <Empty>Loading scores…</Empty> : <Empty>{live.error ? "Couldn't load scores right now." : 'No matches right now.'}</Empty>)}
      <ul className="space-y-1.5">
        {matches.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => m.link && openUrl(m.link)} className="w-full rounded-xl bg-muted/45 px-2.5 py-2 text-left transition-colors hover:bg-muted/80">
              <div className="mb-1 flex items-center gap-1.5 text-[9.5px] uppercase tracking-wider text-ink-soft">
                {m.state === 'in' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />}
                <span className="truncate">{m.league}</span>
                <span className="ml-auto shrink-0 normal-case tracking-normal">{m.state === 'in' ? 'Live' : m.detail}</span>
              </div>
              {m.teams.map((t) => (
                <div key={t.abbr + t.name} className="flex items-center gap-2 text-[12px]">
                  {t.logo ? <img src={t.logo} alt="" className="h-4 w-4 object-contain" loading="lazy" /> : <span className="grid h-4 w-4 place-items-center rounded bg-card text-[7px] font-bold">{t.abbr.slice(0, 3)}</span>}
                  <span className={cn('min-w-0 flex-1 truncate', t.winner && 'font-semibold')}>{t.name}</span>
                  <span className="tabular-nums text-ink">{t.score}</span>
                </div>
              ))}
              {m.note && <div className="mt-1 truncate text-[10px] text-ink-soft">{m.note}</div>}
            </button>
          </li>
        ))}
      </ul>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Watchlist: stocks (Yahoo Finance, delayed) and crypto (CoinGecko) in one
// list, each with a sparkline of today's moves.
const CRYPTO = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', DOGE: 'dogecoin', XRP: 'ripple', BNB: 'binancecoin' };
function Spark({ points, up }) {
  if (!points || points.length < 2) return <span className="h-5 w-14" />;
  const min = Math.min(...points); const max = Math.max(...points);
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 56},${18 - ((p - min) / (max - min || 1)) * 16}`).join(' ');
  return (
    <svg width="56" height="20" className={up ? 'text-emerald-500' : 'text-rose-500'} aria-hidden="true">
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
function WatchRow({ sym, onRemove }) {
  const cryptoId = CRYPTO[sym];
  const url = cryptoId
    ? `https://api.coingecko.com/api/v3/coins/${cryptoId}/market_chart?vs_currency=usd&days=1`
    : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=15m`;
  const live = useLive(`watch.${sym}`, url, { ttl: 5 * 60_000, refreshMs: 5 * 60_000 });
  let price; let prev; let points = [];
  if (cryptoId && live.data?.prices) {
    points = live.data.prices.map((p) => p[1]).filter((_, i, a) => i % Math.ceil(a.length / 40) === 0);
    price = live.data.prices.at(-1)?.[1];
    prev = live.data.prices[0]?.[1];
  } else if (live.data?.chart?.result?.[0]) {
    const r = live.data.chart.result[0];
    points = (r.indicators?.quote?.[0]?.close || []).filter((v) => v != null);
    price = r.meta?.regularMarketPrice;
    prev = r.meta?.chartPreviousClose ?? r.meta?.previousClose;
  }
  const ch = price && prev ? ((price - prev) / prev) * 100 : NaN;
  const cur = cryptoId ? '$' : (live.data?.chart?.result?.[0]?.meta?.currency === 'INR' ? '₹' : '');
  return (
    <li className="group grid grid-cols-[1fr_56px_auto] items-center gap-2 rounded-lg px-1 py-1 text-[12px] hover:bg-muted/50">
      <div className="min-w-0">
        <div className="truncate font-semibold">{sym.replace(/\.(NS|BO)$/, '')}</div>
        <div className="text-[10px] text-ink-soft">{cryptoId ? 'Crypto' : /\.(NS|BO)$/.test(sym) ? 'NSE/BSE' : 'Stock'}</div>
      </div>
      <Spark points={points} up={!(ch < 0)} />
      <div className="text-right">
        <div className="tabular-nums">{price ? `${cur}${price >= 1 ? price.toLocaleString(undefined, { maximumFractionDigits: 2 }) : price.toFixed(4)}` : live.loading ? '…' : '—'}</div>
        <div className={cn('text-[10px] tabular-nums', ch < 0 ? 'text-rose-500' : 'text-emerald-500')}>
          {Number.isFinite(ch) ? `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%` : ''}
          <button type="button" onClick={onRemove} aria-label={`Remove ${sym}`} className="ml-1 hidden text-ink-soft hover:text-ink group-hover:inline"><X size={10} /></button>
        </div>
      </div>
    </li>
  );
}
export function WatchlistWidget({ settings, onSettings }) {
  const symbols = settings?.symbols || ['RELIANCE.NS', 'TCS.NS', 'AAPL', 'BTC', 'ETH'];
  const [draft, setDraft] = useState('');
  const add = (e) => {
    e.preventDefault();
    const s = draft.trim().toUpperCase();
    if (s && /^[A-Z0-9.^=-]{1,15}$/.test(s) && !symbols.includes(s)) onSettings?.({ symbols: [...symbols, s].slice(-8) });
    setDraft('');
  };
  return (
    <WidgetCard title="Watchlist" icon={LineChart}>
      <ul className="space-y-0.5">{symbols.map((s) => <WatchRow key={s} sym={s} onRemove={() => onSettings?.({ symbols: symbols.filter((x) => x !== s) })} />)}</ul>
      <form onSubmit={add} className="mt-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add TCS.NS, NVDA, BTC…" className="h-7 w-full rounded-lg border border-border/70 bg-card px-2 text-[11px] outline-none focus:border-accent/60" />
      </form>
      <p className="mt-1 text-[9.5px] text-ink-soft">Stocks delayed (Yahoo Finance) · crypto in USD (CoinGecko)</p>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Countdowns: exams, trips, launches — with a progress ring.
export function ExamCountdownWidget() {
  const [items, setItems] = usePersisted('vastra.w.countdowns', [
    { id: 1, name: 'Exams', date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), created: Date.now() },
  ]);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = (d) => Math.ceil((new Date(`${d}T00:00:00`) - today) / 86400000);
  const sorted = [...items].sort((a, b) => days(a.date) - days(b.date));
  const next = sorted[0];
  const add = (e) => {
    e.preventDefault();
    if (!name.trim() || !date) return;
    setItems([...items, { id: Date.now(), name: name.trim().slice(0, 30), date, created: Date.now() }]);
    setName(''); setDate('');
  };
  const ring = (it) => {
    const total = Math.max(1, (new Date(`${it.date}T00:00:00`) - (it.created || Date.now() - 30 * 86400000)) / 86400000);
    const left = Math.max(0, days(it.date));
    return Math.max(0, Math.min(1, 1 - left / total));
  };
  return (
    <WidgetCard title="Countdown" icon={Hourglass}>
      {next ? (
        <div className="flex items-center gap-3">
          <svg width="64" height="64" viewBox="0 0 64 64" className="shrink-0 -rotate-90">
            <circle cx="32" cy="32" r="27" fill="none" strokeWidth="6" className="stroke-muted" />
            <circle cx="32" cy="32" r="27" fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-accent" strokeDasharray={`${ring(next) * 169.6} 169.6`} />
          </svg>
          <div className="min-w-0">
            <div className="font-serif-display text-[30px] leading-none text-ink">{Math.max(0, days(next.date))}<span className="ml-1 text-[13px] font-sans text-ink-soft">days</span></div>
            <div className="mt-1 truncate text-[12px] text-ink">{next.name}</div>
            <div className="text-[10.5px] text-ink-soft">{new Date(`${next.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
          </div>
        </div>
      ) : <Empty>Add an exam, trip or deadline.</Empty>}
      {sorted.length > 1 && (
        <ul className="mt-2 space-y-0.5">
          {sorted.slice(1, 4).map((it) => (
            <li key={it.id} className="group flex items-center gap-2 text-[11.5px]">
              <span className="min-w-0 flex-1 truncate">{it.name}</span>
              <span className="tabular-nums text-ink-soft">{Math.max(0, days(it.date))}d</span>
              <button type="button" onClick={() => setItems(items.filter((x) => x.id !== it.id))} aria-label={`Remove ${it.name}`} className="hidden text-ink-soft hover:text-ink group-hover:block"><X size={11} /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-2 flex gap-1">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="What's coming?" className="h-7 min-w-0 flex-1 rounded-lg border border-border/70 bg-card px-2 text-[11px] outline-none focus:border-accent/60" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-7 w-[110px] rounded-lg border border-border/70 bg-card px-1.5 text-[10.5px] outline-none focus:border-accent/60" aria-label="Date" />
        <button type="submit" aria-label="Add countdown" className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-fg"><Plus size={12} /></button>
      </form>
      {next && sorted.length === 1 && <button type="button" onClick={() => setItems([])} className="mt-1 text-[10px] text-ink-soft hover:text-ink">Clear</button>}
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Read later: the queue shared with Discover cards and the Today card.
export function ReadLaterWidget() {
  const saved = useDiscoverStore((s) => s.saved);
  const removeSaved = useDiscoverStore((s) => s.removeSaved);
  const saveForLater = useDiscoverStore((s) => s.saveForLater);
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const canAdd = activeTab?.kind === 'web' && !saved.some((s) => s.url === activeTab.url);
  return (
    <WidgetCard title="Read later" icon={BookmarkCheck} action={<span className="text-[10.5px] text-ink-soft">{saved.length || ''}</span>}>
      {!saved.length && <Empty>Save stories from Discover, or pages you want to finish.</Empty>}
      <ul className="space-y-1">
        {saved.slice(0, 5).map((it) => (
          <li key={it.url} className="group flex items-center gap-2">
            {it.image
              ? <img src={it.image} alt="" className="h-9 w-12 shrink-0 rounded-md object-cover" loading="lazy" />
              : <span className="grid h-9 w-12 shrink-0 place-items-center rounded-md bg-muted"><Favicon url={it.url} size={14} /></span>}
            <button type="button" onClick={() => openUrl(it.url)} className="min-w-0 flex-1 text-left">
              <span className="line-clamp-2 text-[11.5px] leading-snug text-ink group-hover:text-accent">{it.title}</span>
              <span className="text-[10px] text-ink-soft">{it.source || hostOf(it.url)}</span>
            </button>
            <button type="button" onClick={() => removeSaved(it.url)} aria-label="Done" title="Done" className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-soft opacity-0 hover:bg-muted hover:text-emerald-500 group-hover:opacity-100"><Check size={12} /></button>
          </li>
        ))}
      </ul>
      {canAdd && activeTab && (
        <button type="button" onClick={() => saveForLater({ url: activeTab.url, title: activeTab.title })} className="mt-2 text-[10.5px] text-accent hover:underline">+ Save “{(activeTab.title || '').slice(0, 30)}”</button>
      )}
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Habit streaks: several habits, 7-day dots and a 🔥 streak count.
const dayKey = (d) => d.toISOString().slice(0, 10);
export function HabitStreakWidget() {
  const [habits, setHabits] = usePersisted('vastra.w.habits', [
    { id: 1, name: 'Read 20 min', done: [] },
    { id: 2, name: 'Exercise', done: [] },
  ]);
  const [draft, setDraft] = useState('');
  const today = new Date();
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (6 - i)); return d; });
  const streak = (h) => {
    let n = 0;
    const d = new Date(today);
    if (!h.done.includes(dayKey(d))) d.setDate(d.getDate() - 1);
    while (h.done.includes(dayKey(d))) { n += 1; d.setDate(d.getDate() - 1); }
    return n;
  };
  const toggle = (id, key) => setHabits(habits.map((h) => (h.id === id ? { ...h, done: h.done.includes(key) ? h.done.filter((x) => x !== key) : [...h.done, key].slice(-400) } : h)));
  return (
    <WidgetCard title="Habits" icon={Flame}>
      <ul className="space-y-2">
        {habits.map((h) => (
          <li key={h.id} className="group">
            <div className="mb-1 flex items-center gap-1.5 text-[12px]">
              <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
              <span className={cn('text-[11px] tabular-nums', streak(h) ? 'text-accent' : 'text-ink-soft')}>🔥 {streak(h)}</span>
              <button type="button" onClick={() => setHabits(habits.filter((x) => x.id !== h.id))} aria-label={`Remove ${h.name}`} className="hidden text-ink-soft hover:text-ink group-hover:block"><X size={11} /></button>
            </div>
            <div className="flex gap-1">
              {week.map((d) => {
                const k = dayKey(d);
                const on = h.done.includes(k);
                const isToday = k === dayKey(today);
                return (
                  <button key={k} type="button" onClick={() => toggle(h.id, k)} title={d.toLocaleDateString(undefined, { weekday: 'long' })}
                    className={cn('grid h-6 flex-1 place-items-center rounded-md text-[9px] transition-colors', on ? 'bg-accent text-accent-fg' : 'bg-muted/70 text-ink-soft hover:bg-muted', isToday && !on && 'ring-1 ring-accent/50')}>
                    {d.toLocaleDateString(undefined, { weekday: 'narrow' })}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) setHabits([...habits, { id: Date.now(), name: draft.trim().slice(0, 28), done: [] }].slice(0, 6)); setDraft(''); }} className="mt-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a habit…" className="h-7 w-full rounded-lg border border-border/70 bg-card px-2 text-[11px] outline-none focus:border-accent/60" />
      </form>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Team clocks: several cities, day/night, and who's in working hours.
const ZONES = [
  ['Asia/Kolkata', 'India'], ['America/New_York', 'New York'], ['America/Los_Angeles', 'San Francisco'],
  ['Europe/London', 'London'], ['Europe/Berlin', 'Berlin'], ['Asia/Dubai', 'Dubai'], ['Asia/Singapore', 'Singapore'],
  ['Asia/Tokyo', 'Tokyo'], ['Australia/Sydney', 'Sydney'], ['America/Sao_Paulo', 'São Paulo'],
];
export function TeamClockWidget({ settings, onSettings }) {
  const zones = settings?.zones || ['Asia/Kolkata', 'Europe/London', 'America/New_York', 'America/Los_Angeles'];
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(id); }, []);
  const hourIn = (tz) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
  return (
    <WidgetCard title="Team clocks" icon={Globe2}>
      <ul className="space-y-1">
        {zones.map((tz) => {
          const h = hourIn(tz);
          const working = h >= 9 && h < 18;
          const night = h < 6 || h >= 20;
          return (
            <li key={tz} className="group flex items-center gap-2 rounded-lg px-1 py-1 text-[12px] hover:bg-muted/50">
              <span className="w-4 text-center" aria-hidden="true">{night ? '🌙' : '☀️'}</span>
              <span className="min-w-0 flex-1 truncate">{ZONES.find((z) => z[0] === tz)?.[1] || tz.split('/').pop().replace(/_/g, ' ')}</span>
              {working && <span className="rounded bg-emerald-500/15 px-1 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">WORK</span>}
              <span className="font-serif-display text-[17px] tabular-nums text-ink">{now.toLocaleTimeString([], { timeZone: tz, hour: 'numeric', minute: '2-digit' })}</span>
              <button type="button" onClick={() => onSettings?.({ zones: zones.filter((z) => z !== tz) })} aria-label="Remove" className="hidden text-ink-soft hover:text-ink group-hover:block"><X size={11} /></button>
            </li>
          );
        })}
      </ul>
      <select value="" onChange={(e) => e.target.value && onSettings?.({ zones: [...zones, e.target.value].slice(0, 6) })} className="mt-2 w-full rounded-lg border border-border/70 bg-card px-2 py-1 text-[11px]" aria-label="Add a city">
        <option value="">+ Add a city</option>
        {ZONES.filter(([z]) => !zones.includes(z)).map(([z, n]) => <option key={z} value={z}>{n}</option>)}
      </select>
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Playing now: what's playing in your tabs (YouTube, Spotify, YT Music…).
export function useNowPlaying(intervalMs = 2500) {
  const [sessions, setSessions] = useState([]);
  useEffect(() => {
    if (!window.vastra?.media) return undefined;
    let alive = true;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      window.vastra.media.sessions().then((list) => { if (alive) setSessions(list || []); }).catch(() => {});
    };
    tick();
    const id = setInterval(tick, intervalMs);
    return () => { alive = false; clearInterval(id); };
  }, [intervalMs]);
  const control = async (id, action) => {
    await window.vastra?.media?.control(id, action);
    setTimeout(() => window.vastra?.media?.sessions().then((l) => setSessions(l || [])).catch(() => {}), 400);
  };
  return { sessions, control };
}

export function MediaPlayer({ compact = false }) {
  const { sessions, control } = useNowPlaying();
  const s = sessions[0];
  if (!s) {
    return (
      <div className={cn('flex items-center gap-3', compact ? '' : 'py-2')}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-ink-soft"><Music2 size={18} /></span>
        <div className="min-w-0 flex-1 text-[11.5px] text-ink-soft">Nothing playing. Start music or a video in any tab and control it here.</div>
        {!compact && (
          <div className="flex gap-1">
            <button type="button" onClick={() => openUrl('https://open.spotify.com/')} className="rounded-full bg-muted px-2 py-1 text-[10.5px] hover:text-ink">Spotify</button>
            <button type="button" onClick={() => openUrl('https://music.youtube.com/')} className="rounded-full bg-muted px-2 py-1 text-[10.5px] hover:text-ink">YT Music</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3">
      {s.artwork
        ? <img src={s.artwork} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm" />
        : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-muted"><Favicon url={s.url} size={18} /></span>}
      <button type="button" onClick={() => useTabStore.getState().setActive(s.id)} className="min-w-0 flex-1 text-left" title="Go to tab">
        <div className="truncate text-[12.5px] font-semibold text-accent">{s.title}</div>
        <div className="truncate text-[11px] text-ink-soft">{s.artist || s.host}</div>
      </button>
      <div className="flex items-center gap-0.5">
        <button type="button" onClick={() => control(s.id, 'prev')} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"><SkipBack size={14} /></button>
        <button type="button" onClick={() => control(s.id, 'toggle')} aria-label={s.playing ? 'Pause' : 'Play'} className="grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-fg shadow-sm hover:brightness-105">{s.playing ? <Pause size={15} /> : <Play size={15} className="translate-x-px" />}</button>
        <button type="button" onClick={() => control(s.id, 'next')} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"><SkipForward size={14} /></button>
      </div>
    </div>
  );
}

export function NowPlayingWidget() {
  return (
    <WidgetCard title="Playing now" icon={Music2}>
      <MediaPlayer />
    </WidgetCard>
  );
}

// ---------------------------------------------------------------------------
// Calendar week: this week's days with event dots + today's agenda (from the
// iCal link set in the Google card).
export function useCalendarWeek() {
  const url = usePrefsStore((s) => s.calendarIcsUrl);
  const [state, setState] = useState({ events: [], loading: false });
  useEffect(() => {
    if (!url || !window.vastra?.home?.calendarToday) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    window.vastra.home.calendarToday(url).then((r) => { if (alive) setState({ events: r?.ok ? r.events : [], loading: false, error: r?.ok ? null : r?.reason }); }).catch(() => alive && setState({ events: [], loading: false }));
    return () => { alive = false; };
  }, [url]);
  return { ...state, hasCalendar: !!url };
}

export function CalendarWeekWidget() {
  const { events, hasCalendar } = useCalendarWeek();
  const today = new Date();
  const start = new Date(today); start.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  return (
    <WidgetCard title={today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} icon={CalendarDays}>
      <div className="grid grid-cols-7 gap-1 text-center">
        {days.map((d) => {
          const isToday = d.toDateString() === today.toDateString();
          return (
            <div key={d.toISOString()} className={cn('rounded-xl py-1.5', isToday ? 'bg-accent text-accent-fg' : 'text-ink')}>
              <div className={cn('text-[9.5px] uppercase', isToday ? 'opacity-80' : 'text-ink-soft')}>{d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}</div>
              <div className="text-[14px] font-semibold tabular-nums">{d.getDate()}</div>
              <div className={cn('mx-auto mt-0.5 h-1 w-1 rounded-full', isToday && events.length ? 'bg-accent-fg' : 'bg-transparent')} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 space-y-1">
        {!hasCalendar && <p className="text-[11px] text-ink-soft">Add your calendar link in the Google card to see today's events.</p>}
        {hasCalendar && !events.length && <p className="text-[11px] text-ink-soft">Nothing scheduled today.</p>}
        {events.slice(0, 3).map((e, i) => (
          <div key={i} className="flex items-center gap-2 rounded-lg bg-muted/50 px-2 py-1.5 text-[11.5px]">
            <span className="h-6 w-1 rounded-full bg-accent" />
            <span className="min-w-0 flex-1 truncate">{e.title}</span>
            <span className="text-[10.5px] tabular-nums text-ink-soft">{e.allDay ? 'All day' : new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          </div>
        ))}
      </div>
    </WidgetCard>
  );
}

