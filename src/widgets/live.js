import { useCallback, useEffect, useState } from 'react';

// Live data for widgets. Requests go through the main process (allowlisted,
// key-free public APIs), are cached in localStorage with a TTL so a new tab
// paints instantly, and identical in-flight requests are shared.
const PREFIX = 'vastra.live.';
const inflight = new Map();

function readCache(key) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key) || 'null'); } catch { return null; }
}
function writeCache(key, data) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data })); } catch { /* full */ }
}

async function rawFetch(url) {
  const api = typeof window !== 'undefined' ? window.vastra?.widgets?.fetch : null;
  if (api) {
    const res = await api(url);
    if (!res?.ok) throw new Error(res?.error || 'Request failed');
    return res.text;
  }
  // Browser preview (no Electron): try a direct request.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function liveFetch(key, url, { ttl = 15 * 60_000, parse = 'json', force = false } = {}) {
  const cached = readCache(key);
  if (!force && cached && Date.now() - cached.at < ttl) return cached.data;
  if (inflight.has(key)) return inflight.get(key);
  const job = rawFetch(url)
    .then((text) => {
      const data = parse === 'json' ? JSON.parse(text) : text;
      writeCache(key, data);
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

// { data, error, loading, refresh } — shows cached data immediately (even if
// stale) and revalidates in the background.
export function useLive(key, url, options = {}) {
  const [state, setState] = useState(() => {
    const cached = key ? readCache(key) : null;
    return { data: cached?.data ?? null, error: null, loading: !!key };
  });
  const run = useCallback(async (force = false) => {
    if (!key || !url) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await liveFetch(key, url, { ...options, force });
      setState({ data, error: null, loading: false });
    } catch (err) {
      setState((s) => ({ data: s.data, error: err.message || 'Unavailable', loading: false }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, url]);
  useEffect(() => { run(false); }, [run]);
  useEffect(() => {
    if (!options.refreshMs) return undefined;
    const t = setInterval(() => run(true), options.refreshMs);
    return () => clearInterval(t);
  }, [run, options.refreshMs]);
  return { ...state, refresh: () => run(true) };
}

// Where the user is, for weather / sun / air: a city they chose in the widget,
// otherwise an approximate location from their IP (city level, cached 6 h).
export function useGeo(settings) {
  const manual = settings?.place && Number.isFinite(settings.place.lat) ? settings.place : null;
  const ip = useLive(manual ? null : 'geo.ip', manual ? null : 'https://get.geojs.io/v1/ip/geo.json', { ttl: 6 * 3600_000 });
  if (manual) return { place: manual, loading: false, error: null };
  const d = ip.data;
  const place = d && d.latitude ? {
    name: d.city || d.region || d.country,
    country: d.country_code || d.country || '',
    lat: Number(d.latitude), lon: Number(d.longitude), tz: d.timezone,
  } : null;
  return { place, loading: ip.loading, error: ip.error };
}

export async function searchPlaces(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const data = await liveFetch(`geo.search.${q.toLowerCase()}`, `https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=${encodeURIComponent(q)}`, { ttl: 7 * 86400_000 });
  return (data?.results || []).map((r) => ({
    name: r.name, country: r.country_code || r.country || '', admin: r.admin1 || '',
    lat: r.latitude, lon: r.longitude, tz: r.timezone,
  }));
}

export function timeAgo(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
