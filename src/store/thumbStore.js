import { create } from 'zustand';

// Small in-memory cache of tab thumbnails for the hover preview. Thumbnails
// are captured while a tab is on screen (a hidden web view can't be
// screenshotted), so the preview always shows what you last saw.
export const useThumbStore = create((set, get) => ({
  thumbs: {},
  put: (id, dataUrl) => {
    if (!id || !dataUrl) return;
    const thumbs = { ...get().thumbs, [id]: dataUrl };
    // Keep the cache bounded (each entry is a ~15-30 KB JPEG).
    const keys = Object.keys(thumbs);
    if (keys.length > 60) delete thumbs[keys[0]];
    set({ thumbs });
  },
  drop: (id) => {
    if (!get().thumbs[id]) return;
    const thumbs = { ...get().thumbs };
    delete thumbs[id];
    set({ thumbs });
  },
}));
