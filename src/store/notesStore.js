import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Real, persistent notes. Stored locally (localStorage) via the shared
// persist helper. Each note: { id, title, body, createdAt, updatedAt }.
const KEY = 'vastra.notes.v1';

const defaults = { notes: [] };
const initial = safeStorage.read(KEY, defaults);

export const pageKey = (url) => String(url || '').split('#')[0].replace(/\/$/, '');

export const useNotesStore = create((set, get) => ({
  notes: initial.notes || [],

  // Create a fresh empty note and return it (caller selects + focuses it).
  create: () => {
    const now = Date.now();
    const note = { id: crypto.randomUUID(), title: '', body: '', createdAt: now, updatedAt: now };
    set({ notes: [note, ...get().notes] });
    return note;
  },

  update: (id, patch) => set({
    notes: get().notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
  }),

  remove: (id) => set({ notes: get().notes.filter((n) => n.id !== id) }),
  // Notes beside a page: one note per page address (hash ignored).
  forUrl: (url) => get().notes.find((n) => n.url && pageKey(n.url) === pageKey(url)) || null,
  upsertForUrl: (url, pageTitle, patch) => {
    const existing = get().forUrl(url);
    if (existing) { get().update(existing.id, { ...patch, pageTitle: pageTitle || existing.pageTitle }); return existing.id; }
    const now = Date.now();
    const note = { id: crypto.randomUUID(), title: pageTitle || '', body: '', url, pageTitle: pageTitle || '', createdAt: now, updatedAt: now, ...patch };
    set({ notes: [note, ...get().notes] });
    return note.id;
  },
}));

persistStore(useNotesStore, KEY, (s) => ({ notes: s.notes }));
