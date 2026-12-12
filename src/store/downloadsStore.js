import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

const KEY = 'vastra.downloads.v2';

// Items shape (driven by main process IPC):
//   id, name, url, mime, savePath, totalBytes, receivedBytes, bytesPerSec,
//   state: 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted',
//   startTs, endTs

const defaults = { items: [] };
const initial = safeStorage.read(KEY, defaults);

export const useDownloadsStore = create((set, get) => ({
  ...initial,

  // Called by the renderer when main emits 'downloads:added'.
  added: (meta) => set({ items: [{ ...meta, state: 'progressing', receivedBytes: 0, bytesPerSec: 0 }, ...get().items] }),

  // Called by main on 'downloads:updated' (throttled in main).
  updated: (patch) => set({
    items: get().items.map((i) => (i.id === patch.id ? { ...i, ...patch } : i)),
  }),

  // Called by main on 'downloads:done'.
  done: ({ id, state, finalPath }) => set({
    items: get().items.map((i) => (i.id === id
      ? { ...i, state, savePath: finalPath || i.savePath, endTs: Date.now() }
      : i)),
  }),

  remove: (id) => set({ items: get().items.filter((i) => i.id !== id) }),

  clearCompleted: () => set({ items: get().items.filter((i) => i.state === 'progressing' || i.state === 'paused') }),

  active:    () => get().items.filter((i) => i.state === 'progressing' || i.state === 'paused'),
  completed: () => get().items.filter((i) => i.state === 'completed'),
  failed:    () => get().items.filter((i) => i.state === 'cancelled' || i.state === 'interrupted'),
}));

persistStore(useDownloadsStore, KEY, (s) => ({ items: s.items.filter((i) => i.state !== 'progressing') }));

if (typeof window !== 'undefined') {
  window.useDownloadsStore = useDownloadsStore;
}
