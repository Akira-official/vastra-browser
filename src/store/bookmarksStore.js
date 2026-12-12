import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';
import { normalizeHost } from '@/utils/favicon';
import { useUIStore } from './uiStore';

const KEY = 'vastra.bookmarks.v2';

// Folders start with just an "All bookmarks" view. Bookmarks/reading are
// empty until the user adds something. No fake data.
const defaults = {
  folders: [
    { id: 'all', name: 'All Bookmarks' },
  ],
  bookmarks: [],
  reading: [],
};

const initial = safeStorage.read(KEY, defaults);

export const useBookmarksStore = create((set, get) => ({
  ...initial,

  add: (b) => {
    if (!b?.url) return null;
    const host = normalizeHost(b.url);
    // dedupe by url
    if (get().bookmarks.some((x) => x.url === b.url)) return null;
    // Chrome-style: the moment the user saves their first bookmark, reveal the
    // bookmarks bar under the toolbar so it actually shows up. (One-time nudge
    // on 0→1; the user keeps full control via Settings → Appearance.)
    if (get().bookmarks.length === 0) {
      try { useUIStore.getState().setBookmarksBar(true); } catch { /* ignore */ }
    }
    const entry = {
      id: crypto.randomUUID(),
      folder: b.folder || 'all',
      title: b.title || host || b.url,
      url: b.url,
      favicon: b.favicon || null,
      createdAt: Date.now(),
    };
    set({ bookmarks: [entry, ...get().bookmarks] });
    return entry;
  },

  // Bulk import from another browser into one "Imported from …" folder.
  // Already-saved URLs are skipped. Returns how many were added.
  importMany: (items, sourceName) => {
    const existing = new Set(get().bookmarks.map((b) => b.url));
    const folder = { id: crypto.randomUUID(), name: `Imported from ${sourceName}` };
    const added = [];
    for (const item of items || []) {
      if (!item?.url || existing.has(item.url)) continue;
      existing.add(item.url);
      added.push({
        id: crypto.randomUUID(),
        folder: folder.id,
        title: item.title || normalizeHost(item.url) || item.url,
        url: item.url,
        favicon: null,
        createdAt: Date.now(),
      });
    }
    if (!added.length) return 0;
    set({ folders: [...get().folders, folder], bookmarks: [...get().bookmarks, ...added] });
    try { useUIStore.getState().setBookmarksBar(true); } catch { /* ignore */ }
    return added.length;
  },

  remove: (id) => set({ bookmarks: get().bookmarks.filter((b) => b.id !== id) }),

  removeByUrl: (url) => set({ bookmarks: get().bookmarks.filter((b) => b.url !== url) }),

  toggle: (b) => {
    const exists = get().bookmarks.find((x) => x.url === b.url);
    if (exists) {
      get().remove(exists.id);
      return false;
    }
    get().add(b);
    return true;
  },

  isBookmarked: (url) => !!get().bookmarks.find((b) => b.url === url),

  edit: (id, patch) => set({
    bookmarks: get().bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
  }),

  // Folder ops (lightweight — full folder editor lives in Phase 2)
  addFolder: (name) => {
    const folder = { id: crypto.randomUUID(), name };
    set({ folders: [...get().folders, folder] });
    return folder;
  },
  removeFolder: (id) => set({
    folders: get().folders.filter((f) => f.id !== id),
    bookmarks: get().bookmarks.map((b) => (b.folder === id ? { ...b, folder: 'all' } : b)),
  }),

  // Reading list
  addToReading: (item) => set({ reading: [{ id: crypto.randomUUID(), ...item }, ...get().reading] }),
  removeFromReading: (id) => set({ reading: get().reading.filter((r) => r.id !== id) }),
}));

persistStore(useBookmarksStore, KEY, (s) => ({
  folders: s.folders,
  bookmarks: s.bookmarks,
  reading: s.reading,
}));

if (typeof window !== 'undefined') {
  window.useBookmarksStore = useBookmarksStore;
}
