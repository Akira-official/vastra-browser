import { create } from 'zustand';

// Live page-zoom percentage per tab id. Fed by the main process `zoom:level`
// broadcast (Ctrl+wheel, Ctrl +/-, the More menu). The address bar shows a
// "125%" reset pill whenever the active tab isn't at 100%, just like Chrome.
export const useZoomStore = create((set, get) => ({
  levels: {},                                  // { [tabId]: percent }
  set: (id, percent) => set({ levels: { ...get().levels, [id]: percent } }),
  get: (id) => get().levels[id] ?? 100,
  clear: (id) => {
    const next = { ...get().levels };
    delete next[id];
    set({ levels: next });
  },
}));
