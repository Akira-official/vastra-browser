import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

const KEY = 'vastra.ui';
const defaults = {
  sidebarCollapsed: false,
  // A little wider by default so labels, favicons and close controls breathe.
  // Persisted user widths still win via the merge below.
  sidebarWidth: 216,
  showBookmarksBar: false,          // bookmarks strip under the toolbar
  showProfile: false,
  showCommandPalette: false,
  showNotifications: false,
  showSearch: false,
  showDownloadsPopup: false,
  showFindBar: false,
  showTabSearch: false,
  showHelixPanel: false,
  nativeOverlays: {},                // overlays that must sit above WebContentsView
  focusAddressBarTick: 0,           // bumped to ask the address bar to focus
  sidebarRoute: 'home',
  settingsSection: null,            // when set, Settings opens on this category
  helpSection: null,                // requested Help page tab
};
const initial = { ...defaults, ...safeStorage.read(KEY, {}) };
// 236px was the old default width; move people who never resized to the slimmer one.
if (initial.sidebarWidth === 236) initial.sidebarWidth = defaults.sidebarWidth;

export const useUIStore = create((set, get) => ({
  ...initial,
  // Helix and AI Place share the right side of the window: one at a time.
  toggleHelixPanel: () => set({ showHelixPanel: !get().showHelixPanel, ...(!get().showHelixPanel ? { showAIPanel: false, sidePanel: null } : {}) }),
  setHelixPanel: (v) => set({ showHelixPanel: v, ...(v ? { showAIPanel: false, sidePanel: null } : {}) }),
  // Right-side tool panel: 'notes' | 'dev' | null (one right panel at a time
  // with AI Place and Helix).
  sidePanel: null,
  toggleSidePanel: (name) => set(get().sidePanel === name ? { sidePanel: null } : { sidePanel: name, showAIPanel: false, showHelixPanel: false }),
  setSidePanel: (name) => set(name ? { sidePanel: name, showAIPanel: false, showHelixPanel: false } : { sidePanel: null }),
  showAIPanel: false,
  toggleAIPanel: () => set({ showAIPanel: !get().showAIPanel, ...(!get().showAIPanel ? { showHelixPanel: false, sidePanel: null } : {}) }),
  setAIPanel: (v) => set({ showAIPanel: !!v, ...(v ? { showHelixPanel: false, sidePanel: null } : {}) }),
  // Command palette in "commands" mode (Ctrl+Shift+P, like VS Code).
  commandMode: false,
  openCommandMode: () => set({ showCommandPalette: true, commandMode: true }),
  // In-app "What's new" sheet: { version } when open.
  whatsNew: null,
  openWhatsNew: (version) => set({ whatsNew: { version: version || null } }),
  closeWhatsNew: () => set({ whatsNew: null }),
  // Compare answers dialog: { prompt } when open.
  compare: null,
  openCompare: (prompt = '') => set({ compare: { prompt: String(prompt || '') } }),
  closeCompare: () => set({ compare: null }),
  showProfileSetup: false,
  setProfileSetup: (v) => set({ showProfileSetup: !!v }),
  helixDraft: '',
  askHelix: (text) => set({ helixDraft: String(text || ''), showHelixPanel: true, showAIPanel: false }),
  consumeHelixDraft: () => { const d = get().helixDraft; set({ helixDraft: '' }); return d; },
  // A ready-to-run Helix job (selection action, tab summary, comparison…).
  // Opening the panel mounts HelixPanel, which runs and clears it.
  helixRequest: null,
  requestHelix: (request) => set({ helixRequest: { ...request, id: crypto.randomUUID() }, showHelixPanel: true, showAIPanel: false }),
  consumeHelixRequest: () => { const r = get().helixRequest; set({ helixRequest: null }); return r; },
  toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
  setSidebarWidth: (v) => set({ sidebarWidth: Math.max(196, Math.min(320, Math.round(v))) }),

  toggleBookmarksBar: () => set({ showBookmarksBar: !get().showBookmarksBar }),
  setBookmarksBar: (v) => set({ showBookmarksBar: v }),

  // anchor: 'toolbar' (top-right profile button) or 'sidebar' (footer). The
  // panel opens next to whichever control was clicked.
  // Compact mode: which floating panel is out ('sidebar' | 'toolbar' | null).
  compactReveal: null,
  setCompactReveal: (v) => set({ compactReveal: v === 'sidebar' || v === 'toolbar' ? v : null }),
  // Screenshot of the page under an open Glance preview.
  glanceSnapshot: null,
  profileAnchor: 'sidebar',
  toggleProfile: (anchor) => set({
    showProfile: !get().showProfile,
    profileAnchor: anchor === 'toolbar' ? 'toolbar' : 'sidebar',
  }),
  setProfile: (v, anchor) => set(anchor ? { showProfile: v, profileAnchor: anchor === 'toolbar' ? 'toolbar' : 'sidebar' } : { showProfile: v }),

  toggleCommandPalette: () => set({ showCommandPalette: !get().showCommandPalette, commandMode: false }),
  setCommandPalette: (v) => set(v ? { showCommandPalette: true } : { showCommandPalette: false, commandMode: false }),

  toggleNotifications: () => set({ showNotifications: !get().showNotifications }),
  setNotifications: (v) => set({ showNotifications: v }),

  toggleSearch: () => set({ showSearch: !get().showSearch }),
  setSearch: (v) => set({ showSearch: v }),

  toggleDownloadsPopup: () => set({ showDownloadsPopup: !get().showDownloadsPopup }),
  setDownloadsPopup: (v) => set({ showDownloadsPopup: v }),

  toggleFindBar: () => set({ showFindBar: !get().showFindBar }),
  setFindBar: (v) => set({ showFindBar: v }),

  toggleTabSearch: () => set({ showTabSearch: !get().showTabSearch }),
  setTabSearch: (v) => set({ showTabSearch: v }),

  // WebContentsViews are native surfaces and normally paint above React.
  // Popovers register while open so ViewportHost can reveal the app UI.
  setNativeOverlay: (key, open) => set((state) => {
    const next = { ...state.nativeOverlays };
    if (open) next[key] = true;
    else delete next[key];
    return { nativeOverlays: next };
  }),

  focusAddressBar: () => set({ focusAddressBarTick: get().focusAddressBarTick + 1 }),

  setSidebarRoute: (r) => set({ sidebarRoute: r }),

  // Ask the Settings page to open on a specific category (consumed once).
  openSettingsSection: (s) => set({ settingsSection: s }),
  consumeSettingsSection: () => set({ settingsSection: null }),

  openHelpSection: (s) => set({ helpSection: s }),
  consumeHelpSection: () => set({ helpSection: null }),
}));

persistStore(useUIStore, KEY, (s) => ({
  sidebarCollapsed: s.sidebarCollapsed,
  sidebarWidth: s.sidebarWidth,
  showBookmarksBar: s.showBookmarksBar,
  sidebarRoute: s.sidebarRoute,
  showHelixPanel: s.showHelixPanel,
}));
