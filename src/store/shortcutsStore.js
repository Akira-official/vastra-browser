import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';
import { normalizeHost } from '@/utils/favicon';

const KEY = 'vastra.shortcuts.v1';

// Ship with just two sensible defaults (Discord + Spotify) so a fresh install
// isn't empty but also isn't cluttered. The user adds/removes from the "+ Add"
// and Edit tiles. Keeping the same storage key means existing users keep
// whatever they've already added. Icons are fetched live by the favicon
// service from each url's host (never hardcoded).
const defaults = {
  items: [
    { id: 'discord', name: 'Discord', url: 'https://discord.com/login' },
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com' },
  ],
};

const initial = safeStorage.read(KEY, defaults);

export const useShortcutsStore = create((set, get) => ({
  ...initial,
  add: (item) => {
    const host = normalizeHost(item.url);
    if (!host) return;
    const exists = get().items.some((s) => normalizeHost(s.url) === host);
    if (exists) return;
    const name = item.name || hostToName(host);
    const next = { id: crypto.randomUUID(), name, url: item.url, ...item };
    set({ items: [...get().items, next] });
  },
  remove: (id) => set({ items: get().items.filter((s) => s.id !== id) }),
  rename: (id, name) => set({ items: get().items.map((s) => s.id === id ? { ...s, name } : s) }),
  reorder: (ids) => {
    const byId = new Map(get().items.map((s) => [s.id, s]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    const rest = get().items.filter((s) => !ids.includes(s.id));
    set({ items: [...ordered, ...rest] });
  },
}));

persistStore(useShortcutsStore, KEY, (s) => ({ items: s.items }));

function hostToName(host) {
  const brand = host.split('.').slice(-2, -1)[0] || host;
  return brand.charAt(0).toUpperCase() + brand.slice(1);
}
