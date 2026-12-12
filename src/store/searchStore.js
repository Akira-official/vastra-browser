import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Single source of truth for "where does a free-text query go?"
// Add new engines here; the rest of the app picks them up automatically.

// Engines available for the URL bar. `locked: true` means the picker shows
// the engine but disables selection (Coming Soon). Vastra v0.1 ships only
// Google fully wired; the others land in v0.2 with proper suggest APIs.
export const SEARCH_ENGINES = {
  google: {
    id: 'google',
    name: 'Google',
    queryUrl: 'https://www.google.com/search?q=%s',
    host: 'google.com',
    suggestUrl: null,
  },
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    queryUrl: 'https://duckduckgo.com/?q=%s',
    host: 'duckduckgo.com',
    locked: true,
  },
  bing: {
    id: 'bing',
    name: 'Bing',
    queryUrl: 'https://www.bing.com/search?q=%s',
    host: 'bing.com',
    locked: true,
  },
  brave: {
    id: 'brave',
    name: 'Brave Search',
    queryUrl: 'https://search.brave.com/search?q=%s',
    host: 'brave.com',
    locked: true,
  },
  startpage: {
    id: 'startpage',
    name: 'Startpage',
    queryUrl: 'https://www.startpage.com/do/search?q=%s',
    host: 'startpage.com',
    locked: true,
  },
};

const KEY = 'vastra.search.v1';

const initial = safeStorage.read(KEY, {
  engineId: 'google',
});

export const useSearchStore = create((set, get) => ({
  ...initial,
  setEngine: (engineId) => {
    const eng = SEARCH_ENGINES[engineId];
    if (!eng || eng.locked) return;          // locked engines are no-ops
    set({ engineId });
  },
  current: () => SEARCH_ENGINES[get().engineId] || SEARCH_ENGINES.google,
  searchUrlFor: (query) => {
    const eng = SEARCH_ENGINES[get().engineId] || SEARCH_ENGINES.google;
    return eng.queryUrl.replace('%s', encodeURIComponent(query));
  },
}));

persistStore(useSearchStore, KEY, (s) => ({ engineId: s.engineId }));
