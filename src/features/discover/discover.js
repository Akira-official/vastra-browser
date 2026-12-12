import { create } from 'zustand';
import { safeStorage, persistStore } from '@/store/persist';

// Discover: a stories feed built from RSS/Atom. Vastra fetches each feed
// itself from an empty, cookie-less session — no ad network, no account,
// no tracking. Users can turn sources on/off, add any feed and mute sites.

export const CATEGORIES = [
  { id: 'foryou', label: 'For you' },
  { id: 'india', label: 'India' },
  { id: 'world', label: 'World' },
  { id: 'tech', label: 'Tech' },
  { id: 'sports', label: 'Sports' },
  { id: 'science', label: 'Science' },
  { id: 'business', label: 'Business' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'weather', label: 'Weather' },
];

export const BUILTIN_SOURCES = [
  { id: 'hindu', name: 'The Hindu', cat: 'india', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },
  { id: 'iexpress', name: 'Indian Express', cat: 'india', url: 'https://indianexpress.com/feed/' },
  { id: 'toi', name: 'Times of India', cat: 'india', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms' },
  { id: 'ndtv', name: 'NDTV', cat: 'india', url: 'https://feeds.feedburner.com/ndtvnews-top-stories' },
  { id: 'bbcworld', name: 'BBC World', cat: 'world', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'verge', name: 'The Verge', cat: 'tech', url: 'https://www.theverge.com/rss/index.xml' },
  { id: 'wired', name: 'Wired', cat: 'tech', url: 'https://www.wired.com/feed/rss' },
  { id: 'bbctech', name: 'BBC Technology', cat: 'tech', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  { id: 'ars', name: 'Ars Technica', cat: 'tech', url: 'https://feeds.arstechnica.com/arstechnica/index' },
  { id: 'hn', name: 'Hacker News', cat: 'tech', url: 'https://hnrss.org/frontpage' },
  { id: 'bbcsport', name: 'BBC Sport', cat: 'sports', url: 'https://feeds.bbci.co.uk/sport/rss.xml' },
  { id: 'espn', name: 'ESPN', cat: 'sports', url: 'https://www.espn.com/espn/rss/news' },
  { id: 'bbcsci', name: 'BBC Science', cat: 'science', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  { id: 'nasa', name: 'NASA', cat: 'science', url: 'https://www.nasa.gov/feed/' },
  { id: 'sciencedaily', name: 'ScienceDaily', cat: 'science', url: 'https://www.sciencedaily.com/rss/top.xml' },
  { id: 'bbcbiz', name: 'BBC Business', cat: 'business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { id: 'mint', name: 'Mint', cat: 'business', url: 'https://www.livemint.com/rss/news' },
  { id: 'et', name: 'Economic Times', cat: 'business', url: 'https://economictimes.indiatimes.com/rssfeedstopstories.cms' },
  { id: 'bbcent', name: 'BBC Entertainment', cat: 'entertainment', url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml' },
  { id: 'variety', name: 'Variety', cat: 'entertainment', url: 'https://variety.com/feed/' },
];

// ---- store -----------------------------------------------------------------
const KEY = 'vastra.discover.v1';
const defaults = {
  disabled: ['hn', 'ndtv', 'et'], // on by default except a few noisy ones
  custom: [],                     // [{ id, name, cat, url }]
  muted: [],                      // hostnames
  category: 'foryou',
  saved: [],                      // read later: [{ id, url, title, image, source, addedAt }]
};
const initial = { ...defaults, ...safeStorage.read(KEY, defaults) };

export const useDiscoverStore = create((set, get) => ({
  ...initial,
  setCategory: (category) => set({ category }),
  toggleSource: (id) => {
    const d = new Set(get().disabled);
    if (d.has(id)) d.delete(id); else d.add(id);
    set({ disabled: [...d] });
  },
  addSource: ({ name, url, cat = 'foryou' }) => {
    const src = { id: `c-${Date.now().toString(36)}`, name: String(name || hostOf(url)).slice(0, 40), url, cat };
    set({ custom: [src, ...get().custom].slice(0, 40) });
    return src;
  },
  removeSource: (id) => set({ custom: get().custom.filter((s) => s.id !== id) }),
  muteHost: (host) => set({ muted: [...new Set([...get().muted, host])] }),
  unmuteHost: (host) => set({ muted: get().muted.filter((h) => h !== host) }),
  // Read later (also feeds Home's "Continue reading")
  saveForLater: (item) => {
    if (get().saved.some((s) => s.url === item.url)) return;
    set({ saved: [{ id: crypto.randomUUID(), url: item.url, title: item.title, image: item.image || null, source: item.source || hostOf(item.url), addedAt: Date.now() }, ...get().saved].slice(0, 200) });
  },
  removeSaved: (url) => set({ saved: get().saved.filter((s) => s.url !== url) }),
}));
persistStore(useDiscoverStore, KEY, (s) => ({ disabled: s.disabled, custom: s.custom, muted: s.muted, category: s.category, saved: s.saved }));

export function allSources(state = useDiscoverStore.getState()) {
  return [...BUILTIN_SOURCES, ...(state.custom || [])];
}
export function activeSources(category, state = useDiscoverStore.getState()) {
  const disabled = new Set(state.disabled || []);
  return allSources(state).filter((s) => !disabled.has(s.id) && (category === 'foryou' || s.cat === category));
}

// ---- fetching + parsing ------------------------------------------------------
export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

const CACHE_PREFIX = 'vastra.feed.';
const TTL = 20 * 60 * 1000;
const inflight = new Map();

async function fetchText(url) {
  if (window.vastra?.feeds?.fetch) {
    const res = await window.vastra.feeds.fetch(url);
    if (!res?.ok) throw new Error(res?.error || 'Feed unavailable');
    return res.text;
  }
  const res = await fetch(url); // browser preview
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

function firstImg(html) {
  const m = /<img[^>]+src=["']([^"']+)["']/i.exec(String(html || ''));
  return m ? m[1] : null;
}

export function parseFeed(xml, source) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return [];
  const nodes = Array.from(doc.querySelectorAll('item, entry')).slice(0, 30);
  const byTag = (n, tag) => Array.from(n.getElementsByTagName(tag));
  return nodes.map((n) => {
    const title = stripHtml(n.querySelector('title')?.textContent || '');
    const linkEl = Array.from(n.getElementsByTagName('link')).find((l) => !l.getAttribute('rel') || l.getAttribute('rel') === 'alternate') || n.querySelector('link');
    const link = (linkEl?.getAttribute('href') || linkEl?.textContent || '').trim();
    const dateText = n.querySelector('pubDate')?.textContent || byTag(n, 'dc:date')[0]?.textContent || n.querySelector('published, updated')?.textContent;
    const descHtml = byTag(n, 'content:encoded')[0]?.textContent || n.querySelector('description, summary, content')?.textContent || byTag(n, 'media:description')[0]?.textContent || '';
    let image = null;
    for (const tag of ['media:thumbnail', 'media:content']) {
      const els = byTag(n, tag).filter((el) => el.getAttribute('url') && (tag === 'media:thumbnail' || !el.getAttribute('medium') || el.getAttribute('medium') === 'image' || /^image\//.test(el.getAttribute('type') || '')));
      // Prefer the largest declared width.
      els.sort((a, b) => (Number(b.getAttribute('width')) || 0) - (Number(a.getAttribute('width')) || 0));
      if (els[0]) { image = els[0].getAttribute('url'); break; }
    }
    if (!image) {
      const enc = byTag(n, 'enclosure').find((e) => /^image\//.test(e.getAttribute('type') || '') || /\.(jpe?g|png|webp)(\?|$)/i.test(e.getAttribute('url') || ''));
      if (enc) image = enc.getAttribute('url');
    }
    if (!image) image = firstImg(descHtml);
    if (image && image.startsWith('//')) image = `https:${image}`;
    if (image && !/^https:\/\//.test(image)) image = null;
    const ts = dateText ? Date.parse(dateText) : NaN;
    return {
      id: link || title,
      title,
      link,
      summary: stripHtml(descHtml).slice(0, 320),
      image,
      ts: Number.isFinite(ts) ? ts : 0,
      source: source.name,
      sourceId: source.id,
      cat: source.cat,
      host: hostOf(link),
    };
  }).filter((i) => i.title && /^https:\/\//.test(i.link));
}

export async function loadSource(source, { force = false } = {}) {
  const key = CACHE_PREFIX + source.id;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (cached && Date.now() - cached.at < TTL) return cached.items;
    } catch { /* ignore */ }
  }
  if (inflight.has(key)) return inflight.get(key);
  const job = fetchText(source.url)
    .then((xml) => {
      const items = parseFeed(xml, source);
      try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), items })); } catch { /* full */ }
      return items;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

export function cachedItems(source) {
  try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + source.id) || 'null')?.items || []; } catch { return []; }
}

// Merge sources: newest first, interleaved so one site can't flood the feed,
// de-duplicated by link and title, muted sites removed.
export function mergeItems(lists, muted = []) {
  const mutedSet = new Set(muted);
  const seen = new Set();
  const all = lists.flat().filter((i) => !mutedSet.has(i.host));
  all.sort((a, b) => b.ts - a.ts);
  const perSource = new Map();
  const out = [];
  for (const it of all) {
    const key = it.link.split('?')[0];
    const tkey = it.title.toLowerCase().slice(0, 60);
    if (seen.has(key) || seen.has(tkey)) continue;
    seen.add(key); seen.add(tkey);
    const n = (perSource.get(it.sourceId) || 0) + 1;
    perSource.set(it.sourceId, n);
    out.push({ ...it, rank: out.length + n * 3 });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export function timeAgo(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
