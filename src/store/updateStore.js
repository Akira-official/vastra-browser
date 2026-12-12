import { create } from 'zustand';

// Mirror of the main-process updater state (electron/main/updater.cjs).
// The main process is the single source of truth; this store only listens.
const api = () => (typeof window !== 'undefined' ? window.vastra?.updates : null);

export const useUpdateStore = create((set) => ({
  state: null,
  init: () => {
    const updates = api();
    if (!updates) return () => {};
    updates.getState?.().then((state) => set({ state })).catch(() => {});
    return updates.onState?.((state) => set({ state })) || (() => {});
  },
  check: async () => {
    const state = await api()?.check?.();
    if (state) set({ state });
    return state;
  },
  download: () => api()?.download?.(),
  install: () => api()?.install?.(),
  setPrefs: async (prefs) => {
    const state = await api()?.setPrefs?.(prefs);
    if (state) set({ state });
  },
  ackUpdated: () => api()?.ackUpdated?.(),
}));

export function formatBytes(bytes) {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}
