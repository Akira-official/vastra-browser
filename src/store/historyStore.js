import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';
import { normalizeHost } from '@/utils/favicon';

const KEY = 'vastra.history.v3';

// Clean defaults — no seed entries.
const defaults = {
  entries: [],
  recentlyClosed: [],
  hostStats: {}, // host -> { visits, lastTitle, lastUrl, lastTs, pinned, hidden }
};

const initial = safeStorage.read(KEY, defaults);

const sameDay = (a, b) => {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
};

function dayLabel(ts) {
  const now = Date.now();
  if (sameDay(ts, now)) return 'today';
  if (sameDay(ts, now - 86400000)) return 'yesterday';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

if (Array.isArray(initial.entries)) initial.entries = initial.entries.filter((e) => /^https?:/i.test(e?.url || ''));
if (initial.hostStats) {
  for (const [host, v] of Object.entries(initial.hostStats)) {
    if (!host || (v?.lastUrl && !/^https?:/i.test(v.lastUrl))) delete initial.hostStats[host];
  }
}

export const useHistoryStore = create((set, get) => ({
  ...initial,

  // Record a visit. Bumps per-host counter, prepends to history (deduped
  // against the most recent same-URL entry to avoid spam on reloads).
  add: (e) => {
    const url = e.url || '';
    if (!url || !/^https?:/i.test(url)) return;
    const host = normalizeHost(url);
    const ts = e.ts || Date.now();

    const entries = get().entries.slice();
    // Dedupe: if the most recent entry is the same URL, just bump its title.
    if (entries[0] && entries[0].url === url && (ts - entries[0].ts) < 60_000) {
      entries[0] = { ...entries[0], title: e.title || entries[0].title, ts };
    } else {
      entries.unshift({
        id: crypto.randomUUID(),
        url,
        title: e.title || host || url,
        favicon: e.favicon || null,
        ts,
        day: dayLabel(ts),
        time: timeLabel(ts),
      });
      // Cap at a reasonable size for perf.
      if (entries.length > 1000) entries.length = 1000;
    }

    const stats = { ...(get().hostStats || {}) };
    if (host) {
      const prev = stats[host] || { visits: 0 };
      stats[host] = {
        visits: prev.visits + 1,
        lastTitle: e.title || prev.lastTitle || host,
        lastUrl: url || prev.lastUrl,
        lastTs: ts,
        pinned: prev.pinned,
        hidden: prev.hidden,
      };
    }
    set({ entries, hostStats: stats });
  },

  // Merge history imported from another browser: newest first, deduped by
  // URL, capped like live history. Visit counts seed Top Sites.
  importMany: (items) => {
    const seen = new Set(get().entries.map((e) => e.url));
    const incoming = [];
    const stats = { ...(get().hostStats || {}) };
    for (const item of items || []) {
      if (!item?.url || seen.has(item.url)) continue;
      seen.add(item.url);
      const ts = Number(item.ts) || Date.now();
      const host = normalizeHost(item.url);
      incoming.push({ id: crypto.randomUUID(), url: item.url, title: item.title || host || item.url, favicon: null, ts, day: dayLabel(ts), time: timeLabel(ts) });
      if (host) {
        const prev = stats[host] || { visits: 0 };
        stats[host] = {
          ...prev,
          visits: prev.visits + (Number(item.visits) || 1),
          lastTitle: prev.lastTitle || item.title || host,
          lastUrl: prev.lastUrl || item.url,
          lastTs: Math.max(prev.lastTs || 0, ts),
        };
      }
    }
    const entries = [...get().entries, ...incoming].sort((a, b) => b.ts - a.ts).slice(0, 1000);
    set({ entries, hostStats: stats });
    return incoming.length;
  },

  pushRecentlyClosed: (tab) => {
    if (!tab || tab.kind !== 'web') return;
    const item = { id: crypto.randomUUID(), title: tab.title, url: tab.url, favicon: tab.favicon || null, ts: Date.now() };
    const next = [item, ...get().recentlyClosed].slice(0, 25);
    set({ recentlyClosed: next });
  },
  popRecentlyClosed: () => {
    const list = get().recentlyClosed.slice();
    const head = list.shift();
    if (head) set({ recentlyClosed: list });
    return head || null;
  },

  clear: () => set({ entries: [], hostStats: {} }),

  // Top sites surface
  topSites: (limit = 8) => {
    const stats = get().hostStats || {};
    const all = Object.entries(stats).map(([host, v]) => ({ host, ...v })).filter((s) => !s.hidden);
    all.sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      if (b.visits !== a.visits) return b.visits - a.visits;
      return (b.lastTs || 0) - (a.lastTs || 0);
    });
    return all.slice(0, limit);
  },
  pinSite:    (host) => set({ hostStats: { ...get().hostStats, [host]: { ...(get().hostStats[host] || {}), pinned: true } } }),
  unpinSite:  (host) => set({ hostStats: { ...get().hostStats, [host]: { ...(get().hostStats[host] || {}), pinned: false } } }),
  hideSite:   (host) => set({ hostStats: { ...get().hostStats, [host]: { ...(get().hostStats[host] || {}), hidden: true } } }),
}));

persistStore(useHistoryStore, KEY);

if (typeof window !== 'undefined') {
  window.useHistoryStore = useHistoryStore;
}
