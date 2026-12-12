import { create } from 'zustand';
import { safeStorage } from './persist';

// Sidebar "Essentials": web apps pinned as tiles at the top of the sidebar.
// They open in their own persistent tabs (kept alive briefly after you close
// them, so re-opening is instant). The list is yours to edit: up to six apps
// (two rows of three); empty slots show a "+" placeholder.

// `icon` (optional) is the host the favicon is fetched from when it differs
// from the open URL — e.g. web.whatsapp.com serves a poor/empty favicon, but
// the apex whatsapp.com resolves a crisp logo.
export const DEFAULT_APPS = [
  { id: 'discord',   name: 'Discord',   url: 'https://discord.com/login' },
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com' },
  { id: 'whatsapp',  name: 'WhatsApp',  url: 'https://web.whatsapp.com', icon: 'https://whatsapp.com' },
  { id: 'github',    name: 'GitHub',    url: 'https://github.com' },
  { id: 'twitch',    name: 'Twitch',    url: 'https://www.twitch.tv' },
];
// Back-compat alias.
export const APPS = DEFAULT_APPS;

export const MAX_APPS = 6;

// One-click suggestions in the "Add app" popover.
export const APP_SUGGESTIONS = [
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: 'Gmail', url: 'https://mail.google.com' },
  { name: 'ChatGPT', url: 'https://chatgpt.com' },
  { name: 'Spotify', url: 'https://open.spotify.com' },
  { name: 'X', url: 'https://x.com' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com' },
  { name: 'Notion', url: 'https://www.notion.so' },
  { name: 'Slack', url: 'https://app.slack.com' },
  { name: 'Telegram', url: 'https://web.telegram.org' },
  { name: 'Reddit', url: 'https://www.reddit.com' },
  { name: 'Figma', url: 'https://www.figma.com' },
  { name: 'Netflix', url: 'https://www.netflix.com' },
  ...DEFAULT_APPS.map(({ name, url, icon }) => ({ name, url, icon })),
];

const KEY = 'vastra.apps.v1';

// "github.com" / "https://github.com/x" → a full https URL, or null.
export function normalizeAppUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch { return null; }
}

// "https://www.notion.so/x" → "Notion"
export function nameFromUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|web|app|open|mail)\./, '');
    const base = host.split('.')[0] || host;
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch { return 'App'; }
}

const clean = (list) => (Array.isArray(list) ? list : [])
  .filter((a) => a && a.id && normalizeAppUrl(a.url))
  .slice(0, MAX_APPS);

export const useAppsStore = create((set, get) => ({
  apps: (() => { const saved = safeStorage.read(KEY, null); return saved ? clean(saved) : DEFAULT_APPS; })(),
  // appId -> tabId of the live web tab hosting that app (if open).
  liveTabs: {},

  addApp: ({ name, url, icon }) => {
    const href = normalizeAppUrl(url);
    if (!href || get().apps.length >= MAX_APPS) return null;
    const app = { id: `app-${Date.now().toString(36)}`, name: (name || '').trim() || nameFromUrl(href), url: href, ...(icon && { icon }) };
    set({ apps: [...get().apps, app] });
    return app;
  },
  updateApp: (id, patch) => {
    const href = patch.url !== undefined ? normalizeAppUrl(patch.url) : undefined;
    if (patch.url !== undefined && !href) return false;
    set({
      apps: get().apps.map((a) => {
        if (a.id !== id) return a;
        const next = { ...a, ...patch, ...(href && { url: href }) };
        if (href && href !== a.url) delete next.icon; // new site → its own icon
        next.name = (next.name || '').trim() || nameFromUrl(next.url);
        return next;
      }),
    });
    return true;
  },
  removeApp: (id) => set({ apps: get().apps.filter((a) => a.id !== id) }),
  moveApp: (id, dir) => {
    const list = [...get().apps];
    const i = list.findIndex((a) => a.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set({ apps: list });
  },
  resetApps: () => set({ apps: DEFAULT_APPS }),

  setLiveTab: (appId, tabId) => set({ liveTabs: { ...get().liveTabs, [appId]: tabId } }),
  clearLiveTab: (appId) => {
    const next = { ...get().liveTabs };
    delete next[appId];
    set({ liveTabs: next });
  },
  appForTab: (tabId) => {
    const entries = Object.entries(get().liveTabs);
    const hit = entries.find(([, tid]) => tid === tabId);
    return hit ? hit[0] : null;
  },
}));

useAppsStore.subscribe((state, prev) => {
  if (state.apps !== prev.apps) safeStorage.write(KEY, state.apps);
});
