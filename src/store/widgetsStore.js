import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

const KEY = 'vastra.widgets.v1';

// Each item is a placed instance of a widget kind from the registry:
//   { id, kind, span: 'sm' | 'md' | 'lg', settings? }
// Layout is just the array order; the grid flows top-to-bottom.

const defaults = {
  items: [
    { id: 'w_daily',       kind: 'daily',         span: 'xl' },
    { id: 'w_helix',       kind: 'ask-helix',     span: 'md' },
    { id: 'w_google',      kind: 'google',        span: 'md' },
    { id: 'w_weather',     kind: 'weather',       span: 'md' },
    { id: 'w_topsites',    kind: 'top-sites',     span: 'md' },
    { id: 'w_productivity',kind: 'tasks',         span: 'md' },
    { id: 'w_focus',       kind: 'focus-timer',   span: 'md' },
    { id: 'w_news',        kind: 'news',          span: 'md' },
    { id: 'w_recent',      kind: 'recent-activity', span: 'lg' },
  ],
};

const initial = safeStorage.read(KEY, defaults);
// 1.15: existing Home layouts get the new Today and Google cards once.
if (!initial.seeded115 && Array.isArray(initial.items)) {
  const kinds = new Set(initial.items.map((i) => i.kind));
  if (!kinds.has('daily')) initial.items.unshift({ id: 'w_daily', kind: 'daily', span: 'xl' });
  if (!kinds.has('google')) initial.items.splice(Math.min(2, initial.items.length), 0, { id: 'w_google', kind: 'google', span: 'md' });
  initial.seeded115 = true;
}

export const useWidgetsStore = create((set, get) => ({
  ...initial,

  add: (kind, span = 'md', settings) => {
    const item = { id: 'w_' + crypto.randomUUID().slice(0, 8), kind, span, settings };
    set({ items: [...get().items, item] });
    return item;
  },
  remove: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
  update: (id, patch) => set({ items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
  setSpan: (id, span) => get().update(id, { span }),
  reorder: (ids) => {
    const byId = new Map(get().items.map((i) => [i.id, i]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    const rest = get().items.filter((i) => !ids.includes(i.id));
    set({ items: [...ordered, ...rest] });
  },
  moveUp: (id) => {
    const list = get().items.slice();
    const i = list.findIndex((x) => x.id === id);
    if (i <= 0) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    set({ items: list });
  },
  moveDown: (id) => {
    const list = get().items.slice();
    const i = list.findIndex((x) => x.id === id);
    if (i < 0 || i >= list.length - 1) return;
    [list[i + 1], list[i]] = [list[i], list[i + 1]];
    set({ items: list });
  },
  reset: () => set({ items: defaults.items.slice() }),
}));

persistStore(useWidgetsStore, KEY, (s) => ({ items: s.items, seeded115: true }));
