import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Catch-all preferences store covering Downloads / Startup / Tabs panes.
// Lives separately from the renderer-only uiStore so settings here can be
// pushed to the main process when relevant (e.g. download path).

const KEY = 'vastra.prefs.v1';

const defaults = {
  // Downloads
  downloadPath: null,                // null = OS default; set via dialog
  askBeforeSave: false,              // Phase 2 toggle (placeholder)
  autoOpen: { pdf: false, image: false, archive: false },
  showNotifications: true,

  // Startup
  onLaunch: 'home',                  // 'home' | 'newtab' | 'restore' | 'urls'
  startupUrls: [],                   // array of strings when onLaunch==='urls'
  launchAtLogin: false,

  // Tabs
  tabsPosition: 'top',               // 'top' | 'side' | 'both'
  showFavicons: true,
  closeButton: 'always',             // 'always' | 'hover' | 'active'
  muteByDefault: false,
  tabSleepMinutes: 30,               // unload background tabs after N min (0 = never)
  compactMode: false,                // hide sidebar/toolbar until the mouse reaches an edge
  spaceTint: false,                  // tint the window frame with the active space's color (off: themes decide)
  glanceEnabled: true,
  homeLayout: 'classic',             // Home: classic | split | minimal
  discoverEnabled: true,             // Discover stories feed on Home
  calendarIcsUrl: null,              // shared iCal link (Google card, Calendar widget, My day)
  devMode: false,                    // developer tools (Code space, dev panel)
  homeArt: 'auto',                   // Home art: auto | weave | contours | halftone | ascii | orion | off               // Alt+click links → floating preview

  // AI Place (your own AI sites, signed in with your own accounts)
  aiProvider: 'chatgpt',             // last used in the AI panel
  aiProviders: ['chatgpt', 'gemini', 'claude', 'perplexity', 'copilot'], // shown in the panel
  aiPanelWidth: 440,
  aiSelectionTarget: 'aiplace',      // 'aiplace' | 'helix' — where Explain/Summarise go
  aiAutoSend: true,                  // press Enter for you after putting the prompt in
  compareProviders: ['chatgpt', 'gemini', 'claude'],

  // Performance (applied at launch via the main process — needs a restart)
  hardwareAccel: true,
  smoothScroll: true,

  // Helix on the page
  helixSelectionToolbar: true,       // Explain / Summarise / Reply on selected text
  helixLiveOverlay: true,            // show AI actions live on the page

  // Agent API
  agentApiEnabled: false,
  agentApiPort: 9090,
  agentApiToken: '',
};

const initial = { ...defaults, ...safeStorage.read(KEY, defaults) };
// 1.15.1: themes now own the window color; the space tint starts off once.
if (!initial.themes1151) { initial.spaceTint = false; initial.themes1151 = true; }
// Old Home art ids from 1.15.2 map onto the new pieces.
{ const map = { loom: 'weave', mountains: 'contours', constellation: 'orion' }; if (map[initial.homeArt]) initial.homeArt = map[initial.homeArt]; }
// "Both" tab position was removed — migrate any existing setting to "top".
if (initial.tabsPosition === 'both') initial.tabsPosition = 'top';

// Generate default token if empty
if (!initial.agentApiToken) {
  initial.agentApiToken = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

export const usePrefsStore = create((set, get) => ({
  ...initial,

  set: (patch) => set(patch),
  setKey: (key, value) => set({ [key]: value }),
  toggle: (key) => set({ [key]: !get()[key] }),
  // Flip between Chrome-style top tabs and the vertical sidebar.
  toggleTabsPosition: () => set({ tabsPosition: get().tabsPosition === 'side' ? 'top' : 'side' }),

  setAutoOpen: (type, on) => set({ autoOpen: { ...(get().autoOpen || {}), [type]: on } }),

  // Startup URLs editor
  addStartupUrl:    (u)   => set({ startupUrls: [...(get().startupUrls || []), u] }),
  removeStartupUrl: (idx) => set({ startupUrls: (get().startupUrls || []).filter((_, i) => i !== idx) }),
  updateStartupUrl: (idx, u) => set({ startupUrls: (get().startupUrls || []).map((v, i) => (i === idx ? u : v)) }),
}));

persistStore(usePrefsStore, KEY);

if (typeof window !== 'undefined') {
  window.usePrefsStore = usePrefsStore;
}
