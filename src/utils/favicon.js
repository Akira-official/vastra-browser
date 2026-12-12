// --- Vastra favicon service ---------------------------------------------
// One place for "give me an icon for this URL".
// Strategy:
//   1. Try Google's s2 favicons proxy (fast, almost always returns something).
//   2. On <img> error, fall through DuckDuckGo's icon service.
//   3. Then the site's own /favicon.ico.
//   4. Then /apple-touch-icon.png.
//   5. If everything fails, the caller falls back to a generated gradient
//      tile with the site's first letter (see <Favicon/>).
//
// Results are cached so we never re-probe the same domain.

const HOST_CACHE = new Map(); // host -> { ok: boolean, src: string }
// v2: dropped low-res page-favicons that were poisoning high-res icon tiles.
const STORAGE_KEY = 'vastra.faviconCache.v2';

// hydrate from localStorage on first use
let hydrated = false;
function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      for (const [k, v] of Object.entries(obj)) HOST_CACHE.set(k, v);
    }
  } catch { /* ignore */ }
}

let persistTimer = null;
function persist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const obj = {};
      for (const [k, v] of HOST_CACHE) obj[k] = v;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch { /* quota */ }
  }, 800);
}

export function normalizeHost(input) {
  if (!input) return '';
  try {
    const u = /^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? new URL(input) : new URL(`https://${input}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return String(input).trim().toLowerCase();
  }
}

// Ordered list of remote sources tried in turn. `sz` controls preferred px.
export function faviconSources(host, sz = 128) {
  if (!host) return [];
  return [
    `https://www.google.com/s2/favicons?domain=${host}&sz=${sz}`,
    `https://icons.duckduckgo.com/ip3/${host}.ico`,
    `https://${host}/favicon.ico`,
    `https://${host}/apple-touch-icon.png`,
    `https://${host}/apple-touch-icon-precomposed.png`,
  ];
}

// Synchronous "give me the best URL to try first". Pair with <Favicon/>'s
// onError fallthrough for free.
export function bestFaviconUrl(urlOrHost, sz = 128) {
  hydrate();
  const host = urlOrHost.includes('://') || urlOrHost.includes('.')
    ? normalizeHost(urlOrHost)
    : urlOrHost.toLowerCase();
  if (!host) return null;
  const hit = HOST_CACHE.get(host);
  if (hit?.ok) return hit.src;
  return faviconSources(host, sz)[0];
}

// Stable, deterministic hue derived from a host string — used as the
// gradient tile color when remote sources all fail.
export function hashHue(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

// Called by <Favicon/> when an <img> loads successfully — caches the winner.
export function markFaviconOk(host, src) {
  if (!host) return;
  HOST_CACHE.set(host, { ok: true, src });
  persist();
}

// Called by <Favicon/> when an <img> fails — caches the negative so we
// don't retry that exact src on every render.
export function markFaviconBad(host, src) {
  if (!host) return;
  const prev = HOST_CACHE.get(host);
  HOST_CACHE.set(host, { ok: false, src: prev?.src || src });
  persist();
}

// Letter for the gradient fallback tile.
export function letterFor(host) {
  if (!host) return '•';
  // strip leading TLD-ish prefix; prefer the brand letter
  const parts = host.split('.');
  const brand = parts.length >= 2 ? parts[parts.length - 2] : host;
  return (brand[0] || '•').toUpperCase();
}
