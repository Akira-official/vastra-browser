// Lightweight localStorage persistence helper used by stores.
// Avoids the Zustand persist middleware so we can stay flexible & SSR-free.

export const safeStorage = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* quota / privacy mode — ignore */
    }
  },
};

export const persistStore = (store, key, pick) => {
  store.subscribe((state) => {
    safeStorage.write(key, pick ? pick(state) : state);
  });
};
