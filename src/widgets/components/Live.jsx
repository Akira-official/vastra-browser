import React, { useMemo, useState } from 'react';
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, Moon, MoonStar,
  MapPin, TrendingUp, Bitcoin, Newspaper, Wind, Leaf, RefreshCw, Search, ArrowLeftRight, Sparkles, ArrowUpRight,
  Sunrise, Sunset, Droplets, X,
} from 'lucide-react';
import { WidgetCard } from './Productivity';
import { searchPlaces, timeAgo, useGeo, useLive } from '../live';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';

// ---------- shared bits ----------------------------------------------------
function Status({ loading, error, onRetry, children }) {
  if (children) return children;
  if (loading) return <Skeleton />;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-[11.5px] text-ink-soft">
      <span>{error ? 'Couldn’t load right now.' : 'No data yet.'}</span>
      {onRetry && <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium text-accent hover:underline"><RefreshCw size={11} /> Retry</button>}
    </div>
  );
}
function Skeleton({ lines = 3 }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-3.5 animate-pulse rounded bg-muted/70" style={{ width: `${90 - i * 18}%` }} />
      ))}
    </div>
  );
}
function Change({ value }) {
  if (!Number.isFinite(value)) return <span className="text-[11px] text-ink-soft">—</span>;
  return (
    <span className={cn('text-[11px] tabular-nums', value >= 0 ? 'text-emerald-500' : 'text-rose-500')}>
      {value >= 0 ? '+' : ''}{value.toFixed(2)}%
    </span>
  );
}

// Inline city picker shared by weather, sun and air quality.
function PlacePicker({ place, onPick }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { setResults(await searchPlaces(q)); } catch { setResults([]); } finally { setBusy(false); }
  };
  if (!onPick) return <span className="truncate">{place?.name}{place?.country ? `, ${place.country}` : ''}</span>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title="Change location" className="inline-flex max-w-full items-center gap-1 truncate hover:text-accent">
        <MapPin size={10} className="shrink-0" /> <span className="truncate">{place?.name ? `${place.name}${place.country ? `, ${place.country}` : ''}` : 'Set location'}</span>
      </button>
    );
  }
  return (
    <div className="mt-1 space-y-1">
      <form onSubmit={run} className="flex items-center gap-1">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a city"
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-app/60 px-2 text-[11.5px] outline-none focus:border-accent/60" />
        <button type="submit" disabled={busy} aria-label="Search" className="grid h-7 w-7 place-items-center rounded-md bg-muted hover:bg-muted/70"><Search size={12} /></button>
        <button type="button" aria-label="Cancel" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><X size={12} /></button>
      </form>
      {results.map((r) => (
        <button key={`${r.lat},${r.lon}`} type="button" onClick={() => { onPick(r); setOpen(false); }}
          className="block w-full truncate rounded-md px-2 py-1 text-left text-[11.5px] hover:bg-muted">
          {r.name}<span className="text-ink-soft">{r.admin ? `, ${r.admin}` : ''}{r.country ? ` · ${r.country}` : ''}</span>
        </button>
      ))}
      {place && (
        <button type="button" onClick={() => { onPick(null); setOpen(false); }} className="px-2 text-[11px] text-ink-soft hover:text-ink">Use my approximate location</button>
      )}
    </div>
  );
}
const pickHandler = (onSettings) => (onSettings ? (p) => onSettings({ place: p }) : null);

// WMO weather codes (Open-Meteo) → label + icon.
function describeWeather(code, isDay = 1) {
  if (code === 0) return { label: 'Clear', Icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: 'Partly cloudy', Icon: CloudSun };
  if (code === 3) return { label: 'Overcast', Icon: Cloud };
  if (code <= 48) return { label: 'Fog', Icon: CloudFog };
  if (code <= 57) return { label: 'Drizzle', Icon: CloudDrizzle };
  if (code <= 67 || (code >= 80 && code <= 82)) return { label: 'Rain', Icon: CloudRain };
  if (code <= 77 || code === 85 || code === 86) return { label: 'Snow', Icon: CloudSnow };
  if (code >= 95) return { label: 'Thunderstorm', Icon: CloudLightning };
  return { label: 'Cloudy', Icon: Cloud };
}

function useForecast(place) {
  const url = place
    ? `https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(3)}&longitude=${place.lon.toFixed(3)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration&timezone=auto&forecast_days=6`
    : null;
  return useLive(place ? `wx.${place.lat.toFixed(2)},${place.lon.toFixed(2)}` : null, url, { ttl: 20 * 60_000, refreshMs: 30 * 60_000 });
}

// ---------- weather ---------------------------------------------------------
export function WeatherWidget({ settings, onSettings }) {
  const geo = useGeo(settings);
  const fx = useForecast(geo.place);
  const unit = settings?.unit === 'f' ? 'f' : 'c';
  const t = (c) => Math.round(unit === 'f' ? c * 9 / 5 + 32 : c);
  const cur = fx.data?.current;
  const d = fx.data?.daily;
  const { label, Icon } = cur ? describeWeather(cur.weather_code, cur.is_day) : { label: '', Icon: Cloud };
  return (
    <WidgetCard title="Weather" icon={CloudSun}>
      <Status loading={geo.loading || fx.loading} error={geo.error || fx.error} onRetry={fx.refresh}>
        {cur && (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <button type="button" onClick={() => onSettings?.({ unit: unit === 'c' ? 'f' : 'c' })} title="Switch °C / °F"
                  className="font-serif-display text-3xl tabular-nums leading-none hover:text-accent">{t(cur.temperature_2m)}°{unit.toUpperCase()}</button>
                <div className="mt-1 text-[11.5px] text-ink-soft">{label} · feels {t(cur.apparent_temperature)}°</div>
                <div className="text-[10.5px] text-ink-soft"><PlacePicker place={geo.place} onPick={pickHandler(onSettings)} /></div>
              </div>
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-300/40 to-orange-400/40">
                <Icon size={20} className="text-amber-600 dark:text-amber-400" />
              </div>
            </div>
            <div className="mt-2 flex gap-3 text-[10.5px] text-ink-soft">
              <span className="inline-flex items-center gap-1"><Droplets size={11} /> {cur.relative_humidity_2m}%</span>
              <span className="inline-flex items-center gap-1"><Wind size={11} /> {Math.round(cur.wind_speed_10m)} km/h</span>
            </div>
            {d && (
              <div className="mt-3 grid grid-cols-5 gap-1 text-center text-[10px] text-ink-soft">
                {d.time.slice(1, 6).map((day, i) => {
                  const { Icon: DayIcon, label: dl } = describeWeather(d.weather_code[i + 1]);
                  return (
                    <div key={day} className="flex flex-col items-center gap-0.5" title={dl}>
                      <span>{new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span>
                      <DayIcon size={13} />
                      <span className="text-ink">{t(d.temperature_2m_max[i + 1])}°</span>
                      <span>{t(d.temperature_2m_min[i + 1])}°</span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- sunrise / sunset ------------------------------------------------
export function SunriseWidget({ settings, onSettings }) {
  const geo = useGeo(settings);
  const fx = useForecast(geo.place);
  const d = fx.data?.daily;
  const fmt = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  let body = null;
  if (d?.sunrise?.[0]) {
    const rise = new Date(d.sunrise[0]).getTime();
    const set = new Date(d.sunset[0]).getTime();
    // The page clock and the forecast's local times share the same offset
    // only when the user is in that place; position the sun by fraction.
    const nowFrac = Math.min(1, Math.max(0, (Date.now() - rise) / (set - rise)));
    const x = 5 + nowFrac * 90;
    const y = 45 - Math.sin(nowFrac * Math.PI) * 40;
    const daylight = Math.round((d.daylight_duration?.[0] || (set - rise) / 1000) / 60);
    body = (
      <>
        <div className="flex items-center justify-between text-[12px]">
          <div className="flex items-center gap-1.5"><Sunrise size={13} className="text-amber-500" /> {fmt(d.sunrise[0])}</div>
          <div className="flex items-center gap-1.5"><Sunset size={13} className="text-orange-600" /> {fmt(d.sunset[0])}</div>
        </div>
        <div className="relative mt-3 h-12">
          <svg viewBox="0 0 100 50" className="absolute inset-0 h-full w-full" aria-hidden>
            <path d="M5 45 Q50 -35 95 45" fill="none" stroke="rgb(var(--accent))" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="2 3" />
            <line x1="0" y1="45" x2="100" y2="45" stroke="rgb(var(--border))" strokeWidth="1" />
            <circle cx={x} cy={y} r="4" fill="rgb(var(--accent))" />
          </svg>
        </div>
        <p className="text-[10.5px] text-ink-soft">Daylight {Math.floor(daylight / 60)}h {daylight % 60}m · <PlacePicker place={geo.place} onPick={pickHandler(onSettings)} /></p>
      </>
    );
  }
  return (
    <WidgetCard title="Sun" icon={MoonStar}>
      <Status loading={geo.loading || fx.loading} error={geo.error || fx.error} onRetry={fx.refresh}>{body}</Status>
    </WidgetCard>
  );
}

// ---------- location --------------------------------------------------------
export function LocationWidget({ settings, onSettings }) {
  const geo = useGeo(settings);
  const p = geo.place;
  return (
    <WidgetCard title="Location" icon={MapPin}>
      <Status loading={geo.loading} error={geo.error}>
        {p && (
          <>
            <div className="text-[14px] font-medium"><PlacePicker place={p} onPick={pickHandler(onSettings)} /></div>
            <p className="text-[11.5px] tabular-nums text-ink-soft">{Math.abs(p.lat).toFixed(2)}°{p.lat >= 0 ? 'N' : 'S'} · {Math.abs(p.lon).toFixed(2)}°{p.lon >= 0 ? 'E' : 'W'}</p>
            {p.tz && <p className="text-[11px] text-ink-soft">{p.tz.replace('_', ' ')}</p>}
          </>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- air quality (new) ----------------------------------------------
const AQI_BANDS = [
  [20, 'Good', 'bg-emerald-500'], [40, 'Fair', 'bg-lime-500'], [60, 'Moderate', 'bg-amber-500'],
  [80, 'Poor', 'bg-orange-500'], [100, 'Very poor', 'bg-rose-500'], [Infinity, 'Extremely poor', 'bg-fuchsia-600'],
];
export function AirQualityWidget({ settings, onSettings }) {
  const geo = useGeo(settings);
  const p = geo.place;
  const air = useLive(p ? `aq.${p.lat.toFixed(2)},${p.lon.toFixed(2)}` : null,
    p ? `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&current=european_aqi,pm2_5,pm10,uv_index` : null,
    { ttl: 30 * 60_000 });
  const c = air.data?.current;
  const band = c ? AQI_BANDS.find(([max]) => c.european_aqi <= max) : null;
  return (
    <WidgetCard title="Air Quality" icon={Leaf}>
      <Status loading={geo.loading || air.loading} error={geo.error || air.error} onRetry={air.refresh}>
        {c && band && (
          <>
            <div className="flex items-baseline gap-2">
              <span className="font-serif-display text-3xl tabular-nums">{Math.round(c.european_aqi)}</span>
              <span className="text-[12px] font-medium">{band[1]}</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className={cn('h-full rounded-full', band[2])} style={{ width: `${Math.min(100, c.european_aqi)}%` }} />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1 text-[10.5px] text-ink-soft">
              <span>PM2.5 <b className="text-ink">{Math.round(c.pm2_5)}</b></span>
              <span>PM10 <b className="text-ink">{Math.round(c.pm10)}</b></span>
              <span>UV <b className="text-ink">{Math.round(c.uv_index ?? 0)}</b></span>
            </div>
            <p className="mt-1 text-[10.5px] text-ink-soft"><PlacePicker place={p} onPick={pickHandler(onSettings)} /></p>
          </>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- crypto ----------------------------------------------------------
const COINS = [['bitcoin', 'BTC'], ['ethereum', 'ETH'], ['solana', 'SOL'], ['dogecoin', 'DOGE']];
export function CryptoWidget({ settings, onSettings }) {
  const vs = settings?.vs === 'inr' ? 'inr' : 'usd';
  const live = useLive(`crypto.${vs}`, `https://api.coingecko.com/api/v3/simple/price?ids=${COINS.map((c) => c[0]).join(',')}&vs_currencies=${vs}&include_24hr_change=true`, { ttl: 5 * 60_000, refreshMs: 5 * 60_000 });
  const sym = vs === 'inr' ? '₹' : '$';
  return (
    <WidgetCard title="Crypto" icon={Bitcoin}>
      <Status loading={live.loading && !live.data} error={live.error} onRetry={live.refresh}>
        {live.data && (
          <>
            <ul className="space-y-1.5">
              {COINS.map(([id, s]) => {
                const row = live.data[id];
                if (!row) return null;
                const px = row[vs];
                return (
                  <li key={id} className="grid grid-cols-[44px_1fr_auto] items-center gap-2 text-[12px]">
                    <span className="font-medium">{s}</span>
                    <span className="text-right tabular-nums">{sym}{px >= 1 ? px.toLocaleString(undefined, { maximumFractionDigits: 0 }) : px.toFixed(4)}</span>
                    <Change value={row[`${vs}_24h_change`]} />
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={() => onSettings?.({ vs: vs === 'usd' ? 'inr' : 'usd' })} className="mt-2 text-[10.5px] text-ink-soft hover:text-accent">
              Show in {vs === 'usd' ? 'INR' : 'USD'}
            </button>
          </>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- stocks ----------------------------------------------------------
function StockRow({ sym }) {
  const live = useLive(`stock.${sym}`, `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`, { ttl: 10 * 60_000, refreshMs: 10 * 60_000 });
  const meta = live.data?.chart?.result?.[0]?.meta;
  const px = meta?.regularMarketPrice;
  const prev = meta?.chartPreviousClose ?? meta?.previousClose;
  const ch = px && prev ? ((px - prev) / prev) * 100 : NaN;
  return (
    <li className="grid grid-cols-[64px_1fr_auto] items-center gap-2 text-[12px]">
      <span className="truncate font-medium">{sym.replace(/\.(NS|BO)$/, '')}</span>
      <span className="text-right tabular-nums">{px ? px.toLocaleString(undefined, { maximumFractionDigits: 2 }) : live.loading ? '…' : '—'}</span>
      <Change value={ch} />
    </li>
  );
}
export function StockTickerWidget({ settings, onSettings }) {
  const symbols = (settings?.symbols || ['AAPL', 'NVDA', 'GOOG', 'RELIANCE.NS']).slice(0, 6);
  const [draft, setDraft] = useState('');
  const add = (e) => {
    e.preventDefault();
    const s = draft.trim().toUpperCase();
    if (s && /^[A-Z0-9.^=-]{1,15}$/.test(s) && !symbols.includes(s)) onSettings?.({ symbols: [...symbols, s].slice(-6) });
    setDraft('');
  };
  return (
    <WidgetCard title="Stocks" icon={TrendingUp}>
      <ul className="space-y-1.5">{symbols.map((s) => <StockRow key={s} sym={s} />)}</ul>
      {onSettings && (
        <form onSubmit={add} className="mt-2 flex items-center gap-1">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add symbol (e.g. TCS.NS)"
            className="h-7 min-w-0 flex-1 rounded-md border border-border bg-app/60 px-2 text-[11px] outline-none focus:border-accent/60" />
          {symbols.length > 1 && (
            <button type="button" title="Remove last" onClick={() => onSettings({ symbols: symbols.slice(0, -1) })} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><X size={12} /></button>
          )}
        </form>
      )}
      <p className="mt-1 text-[10px] text-ink-soft">Delayed quotes from Yahoo Finance</p>
    </WidgetCard>
  );
}

// ---------- news ------------------------------------------------------------
const FEEDS = {
  world: ['BBC World', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  tech: ['The Verge', 'https://www.theverge.com/rss/index.xml'],
  science: ['Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index'],
  hn: ['Hacker News', 'https://hnrss.org/frontpage'],
};
function parseFeed(xml) {
  try {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const nodes = Array.from(doc.querySelectorAll('item, entry')).slice(0, 6);
    return nodes.map((n) => {
      const title = n.querySelector('title')?.textContent?.trim() || '';
      const linkEl = n.querySelector('link');
      const link = linkEl?.getAttribute('href') || linkEl?.textContent?.trim() || '';
      const date = n.querySelector('pubDate, updated, published')?.textContent;
      return { title, link, ts: date ? Date.parse(date) : NaN };
    }).filter((i) => i.title && /^https:\/\//.test(i.link));
  } catch { return []; }
}
export function NewsWidget({ settings, onSettings }) {
  const feed = FEEDS[settings?.feed] ? settings.feed : 'world';
  const live = useLive(`news.${feed}`, FEEDS[feed][1], { ttl: 20 * 60_000, parse: 'text', refreshMs: 30 * 60_000 });
  const items = useMemo(() => (live.data ? parseFeed(live.data) : []), [live.data]);
  const open = (url) => useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId);
  return (
    <WidgetCard title="News" icon={Newspaper}>
      <div className="mb-2 flex flex-wrap gap-1">
        {Object.entries(FEEDS).map(([key, [name]]) => (
          <button key={key} type="button" onClick={() => onSettings?.({ feed: key })}
            className={cn('rounded-full px-2 py-0.5 text-[10.5px] font-medium', key === feed ? 'bg-accent text-accent-fg' : 'bg-muted/70 text-ink-soft hover:text-ink')}>
            {name}
          </button>
        ))}
      </div>
      <Status loading={live.loading && !items.length} error={!items.length ? live.error : null} onRetry={live.refresh}>
        {items.length > 0 && (
          <ul className="space-y-2">
            {items.slice(0, 4).map((it) => (
              <li key={it.link}>
                <button type="button" onClick={() => open(it.link)} className="group block w-full text-left">
                  <span className="line-clamp-2 text-[12px] leading-snug text-ink group-hover:text-accent">{it.title}</span>
                  {Number.isFinite(it.ts) && <span className="text-[10px] text-ink-soft">{timeAgo(it.ts)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- currency --------------------------------------------------------
const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'JPY', 'AED', 'SGD', 'AUD'];
export function CurrencyWidget({ settings, onSettings }) {
  const base = CURRENCIES.includes(settings?.base) ? settings.base : 'USD';
  const [amount, setAmount] = useState(100);
  const live = useLive(`fx.${base}`, `https://open.er-api.com/v6/latest/${base}`, { ttl: 6 * 3600_000 });
  const rates = live.data?.rates;
  return (
    <WidgetCard title="Currency" icon={ArrowLeftRight}>
      <div className="flex items-center gap-2">
        <select value={base} onChange={(e) => onSettings?.({ base: e.target.value })} aria-label="Base currency"
          className="h-8 rounded-lg border border-border bg-app/60 px-1.5 text-[12px] outline-none">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input type="number" value={amount} onChange={(e) => setAmount(+e.target.value || 0)} aria-label="Amount"
          className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-app/60 px-2 text-[12.5px] tabular-nums outline-none focus:border-accent/60" />
      </div>
      <Status loading={live.loading && !rates} error={!rates ? live.error : null} onRetry={live.refresh}>
        {rates && (
          <>
            <ul className="mt-2 space-y-1 text-[12px] tabular-nums">
              {CURRENCIES.filter((c) => c !== base).slice(0, 5).map((c) => (
                <li key={c} className="flex items-center justify-between">
                  <span className="text-ink-soft">{c}</span>
                  <span>{(amount * rates[c]).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                </li>
              ))}
            </ul>
            {live.data?.time_last_update_unix && <p className="mt-1 text-[10px] text-ink-soft">Rates {timeAgo(live.data.time_last_update_unix * 1000)}</p>}
          </>
        )}
      </Status>
    </WidgetCard>
  );
}

// ---------- ask helix (new) --------------------------------------------------
const SUGGESTIONS = ['Summarise this week’s top tech news', 'Find a 4-star café near me open now', 'Compare the latest iPhone and Pixel prices'];
export function AskHelixWidget() {
  const [q, setQ] = useState('');
  const ask = (text) => {
    const value = String(text || '').trim();
    if (!value) return;
    useUIStore.getState().askHelix?.(value);
    setQ('');
  };
  return (
    <WidgetCard title="Ask Helix" icon={Sparkles}>
      <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex items-center gap-1.5 rounded-xl border border-border bg-app/60 p-1 pl-3 focus-within:border-accent/60">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tell Helix what to do…" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
        <button type="submit" aria-label="Ask Helix" className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-fg hover:brightness-110"><ArrowUpRight size={14} /></button>
      </form>
      <div className="mt-2 space-y-1">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => ask(s)} className="block w-full truncate rounded-lg px-2 py-1 text-left text-[11.5px] text-ink-soft hover:bg-muted/60 hover:text-ink">{s}</button>
        ))}
      </div>
    </WidgetCard>
  );
}
