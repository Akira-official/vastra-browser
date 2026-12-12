import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

const KEY = 'vastra.tabs.v2';
let forcedIncognitoWindow = false;

// A tab can be:
//   - an internal page (kind: 'page', page: 'newtab' | 'home' | 'settings' | ...)
//   - a webview tab    (kind: 'web', url: '...')
// 'newtab' = minimal search-only page (Ctrl+T / the + button).
// 'home'   = full dashboard with widgets (the sidebar "Home" entry).

const newTab = (overrides = {}) => ({
  id: crypto.randomUUID(),
  workspaceId: 'personal',
  kind: 'page',
  page: 'newtab',
  url: 'vastra://newtab',
  title: 'New Tab',
  favicon: null,
  loading: false,
  canGoBack: false,
  canGoForward: false,
  pinned: false,
  muted: false,
  audible: false,
  groupId: null,
  appId: null,        // set for pinned "Apps" (Discord/Instagram/…) keep-alive
  incognito: forcedIncognitoWindow, // private windows force every tab private
  createdAt: Date.now(),
  lastActiveAt: Date.now(),
  asleep: false,      // web tab unloaded to save memory; reloads when opened
  glance: false,      // floating Glance preview (not listed in tab lists)
  ...overrides,
});

// A "detached" window (a tab dragged out into its own Vastra window) is told
// what to open via URL query params. It must NOT read or write the shared
// persisted tab list — otherwise it would clobber the main window's tabs.
function readDetachParams() {
  try {
    const q = new URLSearchParams(window.location.search);
    if (!q.has('detached')) return null;
    return {
      url:   q.get('u') || '',
      title: q.get('t') || '',
      page:  q.get('page') || null,
      workspaceId: q.get('ws') || 'personal',
      incognito: q.get('incognito') === '1',
    };
  } catch { return null; }
}
const DETACH = readDetachParams();
export const IS_DETACHED = !!DETACH;
forcedIncognitoWindow = !!DETACH?.incognito;
export const IS_INCOGNITO_WINDOW = forcedIncognitoWindow;

const initial = DETACH
  ? (() => {
      const t = DETACH.page
        ? newTab({ workspaceId: DETACH.workspaceId, kind: 'page', page: DETACH.page, title: DETACH.title || 'New Tab', url: `vastra://${DETACH.page}` })
        : DETACH.url
          ? newTab({ workspaceId: DETACH.workspaceId, kind: 'web', page: null, url: DETACH.url, title: DETACH.title || prettyHost(DETACH.url) })
          : newTab({ workspaceId: DETACH.workspaceId });   // plain New Tab
      return { tabs: [t], activeId: t.id, groups: [], closedStack: [] };
    })()
  : (safeStorage.read(KEY, null) || (() => {
      // First-ever launch → land on the Home dashboard (not a blank New Tab).
      const first = newTab({ workspaceId: 'personal', kind: 'page', page: 'home', title: 'Home', url: 'vastra://home' });
      return { tabs: [first], activeId: first.id, groups: [], closedStack: [] };
    })());

// Older builds could receive both the navigation and stop-loading rejection
// events and persist multiple recovery tabs. Collapse them once at startup and
// repair any stale title inherited from Google's 400 response.
if (Array.isArray(initial.tabs)) {
  // Crash and audio state belong to the previous run's processes.
  for (const tab of initial.tabs) {
    if (tab && typeof tab === 'object') { delete tab.crashed; tab.audible = false; }
  }
}

if (!DETACH && Array.isArray(initial.tabs)) {
  let recovery = null;
  const removedIds = new Set();
  initial.tabs = initial.tabs.filter((tab) => {
    if (tab?.page !== 'google-auth') return true;
    if (!recovery) {
      recovery = tab;
      tab.kind = 'page';
      tab.url = 'vastra://google-auth';
      tab.title = 'Google account';
      tab.loading = false;
      return true;
    }
    removedIds.add(tab.id);
    return false;
  });
  if (recovery && removedIds.has(initial.activeId)) initial.activeId = recovery.id;

  // Lazy restore (Chrome/Edge style): restored background web tabs start
  // asleep and only load when opened. Leftover Glance previews are dropped.
  initial.tabs = initial.tabs.filter((tab) => !tab?.glance);
  for (const tab of initial.tabs) {
    if (tab?.kind === 'web' && tab.id !== initial.activeId && !tab.appId) tab.asleep = true;
    else if (tab) tab.asleep = false;
  }

  // Older builds opened a new tab every time an internal page was clicked.
  // Collapse saved duplicates (same page in the same space) to one tab,
  // keeping the active one when it is among them. New Tab pages are exempt.
  const keep = new Map();
  for (const tab of initial.tabs) {
    if (tab?.kind !== 'page' || !tab.page || tab.page === 'newtab' || tab.page === 'google-auth') continue;
    const key = `${tab.workspaceId}::${tab.page}`;
    if (!keep.has(key) || tab.id === initial.activeId) keep.set(key, tab.id);
  }
  const dropped = new Map();
  initial.tabs = initial.tabs.filter((tab) => {
    if (tab?.kind !== 'page' || !tab.page || tab.page === 'newtab' || tab.page === 'google-auth') return true;
    const key = `${tab.workspaceId}::${tab.page}`;
    if (keep.get(key) === tab.id) return true;
    dropped.set(tab.id, keep.get(key));
    return false;
  });
  if (dropped.has(initial.activeId)) initial.activeId = dropped.get(initial.activeId);
}

function sanitizeSplit(split, tabs) {
  const webIds = new Set((tabs || []).filter((t) => t?.kind === 'web' && !t.glance && !t.aiPanel).map((t) => t.id));
  const ids = Array.isArray(split?.ids) ? split.ids.filter((id) => webIds.has(id)).slice(0, 4) : [];
  const layout = ['cols', 'rows', 'grid'].includes(split?.layout) ? split.layout : 'cols';
  return ids.length >= 2 ? { ids, layout } : { ids: [], layout };
}

export const useTabStore = create((set, get) => ({
  tabs: initial.tabs,
  activeId: initial.activeId,
  groups: initial.groups || [],
  closedStack: initial.closedStack || [],
  // Split view: up to four web tabs shown side by side. Shown whenever the
  // active tab is one of them. layout: 'cols' | 'rows' | 'grid'.
  split: sanitizeSplit(initial.split, initial.tabs),

  // -- queries
  byWorkspace: (wsId) => get().tabs.filter((t) => t.workspaceId === wsId),
  active: () => get().tabs.find((t) => t.id === get().activeId) || null,

  // -- actions
  // A fresh, minimal New Tab (just the search box + shortcuts).
  openNewTab: (workspaceId) => {
    const t = newTab({ workspaceId, kind: 'page', page: 'newtab', title: 'New Tab', url: 'vastra://newtab' });
    set({ tabs: [...get().tabs, t], activeId: t.id });
    return t;
  },
  // The full Home dashboard (greeting + search + widgets).
  openHome: (workspaceId) => {
    const t = newTab({ workspaceId, kind: 'page', page: 'home', title: 'Home', url: 'vastra://home' });
    set({ tabs: [...get().tabs, t], activeId: t.id });
    return t;
  },
  // Open a pinned "App" (Opera-GX style). If a tab for this app already exists
  // (e.g. still alive from the keep-alive window), just focus it; otherwise
  // open a new web tab tagged with the appId so we can reuse/keep-alive it.
  openApp: (app, workspaceId) => {
    const existing = get().tabs.find((t) => t.appId === app.id);
    if (existing) {
      if (window.vastra?.tabs?.cancelKeepAlive) window.vastra.tabs.cancelKeepAlive(existing.id);
      set({ activeId: existing.id });
      return existing;
    }
    const t = newTab({
      workspaceId, kind: 'web', page: null, url: app.url,
      title: app.name, appId: app.id,
    });
    set({ tabs: [...get().tabs, t], activeId: t.id });
    return t;
  },
  // Startup helper: collapse every tab down to a single Home tab. Used when
  // "On launch → Open the Home page" so reopening Vastra lands on Home with a
  // clean slate (the user opens any further tabs themselves).
  resetToHome: (workspaceId) => {
    const t = newTab({ workspaceId: workspaceId || 'personal', kind: 'page', page: 'home', title: 'Home', url: 'vastra://home' });
    set({ tabs: [t], activeId: t.id });
    return t;
  },
  openPage: (page, workspaceId, title) => {
    // Chrome-style: internal pages (Settings, Extensions, History, Home…) are
    // singletons — clicking them again focuses the open tab instead of piling
    // up duplicates. New Tab is the exception; Google sign-in is global.
    const existing = page === 'newtab'
      ? null
      : get().tabs.find((tab) => tab.kind === 'page' && tab.page === page
        && (page === 'google-auth' || !workspaceId || tab.workspaceId === workspaceId));
    if (existing) {
      set({ activeId: existing.id });
      return existing;
    }
    const t = newTab({
      workspaceId,
      kind: 'page',
      page,
      title: title || page.charAt(0).toUpperCase() + page.slice(1),
      url: `vastra://${page}`,
    });
    set({ tabs: [...get().tabs, t], activeId: t.id });
    return t;
  },
  openWeb: (url, workspaceId, opts = {}) => {
    const t = newTab({
      id: opts.id || crypto.randomUUID(),
      workspaceId,
      kind: 'web',
      url,
      page: null,
      title: prettyHost(url),
      incognito: forcedIncognitoWindow || !!opts.incognito,
    });
    set({
      tabs: [...get().tabs, t],
      ...(opts.activate === false ? {} : { activeId: t.id }),
    });
    return t;
  },
  // Agent/API tab requests carry a caller-generated ID so the main process can
  // wait for exactly the tab it opened. Keep vastra:// destinations as native
  // pages instead of accidentally creating a WebContentsView that tries to
  // load an unsupported custom URL.
  openRequested: ({ id, url, workspaceId, incognito = false, activate = true }) => {
    const requestedUrl = url || 'vastra://newtab';
    if (requestedUrl.startsWith('vastra://')) {
      const page = requestedUrl.slice('vastra://'.length).split(/[/?#]/)[0] || 'newtab';
      if (page === 'google-auth') {
        const existing = get().tabs.find((tab) => tab.kind === 'page' && tab.page === 'google-auth');
        if (existing) {
          if (activate !== false) set({ activeId: existing.id });
          return existing;
        }
      }
      const titles = { newtab: 'New Tab', home: 'Home', incognito: 'Incognito', 'google-auth': 'Google account' };
      const t = newTab({
        id: id || crypto.randomUUID(), workspaceId: workspaceId || 'personal',
        kind: 'page', page, url: `vastra://${page}`, title: titles[page] || page.charAt(0).toUpperCase() + page.slice(1),
        incognito: forcedIncognitoWindow || incognito || page === 'incognito',
      });
      set({
        tabs: [...get().tabs, t],
        ...(activate === false ? {} : { activeId: t.id }),
      });
      return t;
    }
    return get().openWeb(requestedUrl, workspaceId, { id, incognito, activate });
  },
  // Chrome-style: clicking a shortcut / top-site / bookmark while sitting on a
  // blank New Tab page should navigate *that* tab in place rather than spawning
  // a brand-new tab. Anything else (a live web tab, or `forceNew`) opens fresh.
  navigateOrOpen: (url, workspaceId, opts = {}) => {
    const active = get().tabs.find((t) => t.id === get().activeId);
    const reuse =
      !opts.forceNew &&
      active &&
      active.kind === 'page' &&
      active.page !== 'incognito' &&
      (workspaceId == null || active.workspaceId === workspaceId);
    if (reuse) {
      get().setUrl(active.id, url);
      return active;
    }
    return get().openWeb(url, workspaceId, opts);
  },
  // Private window/tab landing — browsing from here stays incognito.
  openIncognito: (workspaceId) => {
    const t = newTab({
      workspaceId,
      kind: 'page',
      page: 'incognito',
      title: 'Incognito',
      url: 'vastra://incognito',
      incognito: true,
    });
    set({ tabs: [...get().tabs, t], activeId: t.id });
    return t;
  },
  setActive: (id) => set({
    activeId: id,
    // Opening a sleeping tab wakes it (the view is recreated and reloads).
    tabs: get().tabs.map((t) => (t.id === id ? { ...t, lastActiveAt: Date.now(), asleep: false } : t)),
  }),
  // ---- Tab sleeping -------------------------------------------------------
  sleepTab: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab || tab.kind !== 'web' || tab.id === get().activeId || tab.asleep) return;
    if (get().split.ids.includes(id) && get().split.ids.includes(get().activeId)) return;
    set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, asleep: true, loading: false, audible: false } : t)) });
  },
  // ---- Split view -----------------------------------------------------------
  // Add a tab to the split with the active tab (or to the existing group).
  addToSplit: (id) => {
    const { activeId, tabs } = get();
    const isWeb = (tid) => tabs.find((t) => t.id === tid)?.kind === 'web';
    if (!isWeb(id)) return false;
    let ids = get().split.ids.includes(activeId) ? get().split.ids.slice() : (isWeb(activeId) && activeId !== id ? [activeId] : []);
    if (!ids.includes(id)) ids.push(id);
    ids = ids.filter(isWeb).slice(0, 4);
    if (ids.length < 2) return false;
    const layout = ids.length === 4 ? 'grid' : get().split.layout === 'grid' ? 'cols' : get().split.layout;
    set({
      split: { ids, layout },
      activeId: id,
      tabs: tabs.map((t) => (ids.includes(t.id) ? { ...t, asleep: false } : t)),
    });
    return true;
  },
  removeFromSplit: (id) => {
    const ids = get().split.ids.filter((x) => x !== id);
    set({ split: ids.length >= 2 ? { ...get().split, ids } : { ids: [], layout: get().split.layout } });
  },
  clearSplit: () => set({ split: { ids: [], layout: get().split.layout } }),
  setSplitLayout: (layout) => {
    if (!['cols', 'rows', 'grid'].includes(layout)) return;
    set({ split: { ...get().split, layout } });
  },
  // ---- Glance ---------------------------------------------------------------
  // A floating preview tab. It is a real web tab (so it can be expanded into
  // a normal tab instantly) but hidden from every tab list.
  openGlance: (url, parentId) => {
    const parent = get().tabs.find((t) => t.id === parentId) || get().tabs.find((t) => t.id === get().activeId);
    // Only one Glance at a time.
    const tabs = get().tabs.filter((t) => !t.glance);
    const t = newTab({
      workspaceId: parent?.workspaceId || 'personal',
      kind: 'web', page: null, url, title: prettyHost(url),
      incognito: forcedIncognitoWindow || !!parent?.incognito,
      glance: true,
      glanceParentId: parent?.id || null,
    });
    set({ tabs: [...tabs, t] });
    return t;
  },
  expandGlance: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    set({
      activeId: id,
      tabs: get().tabs.map((t) => (t.id === id ? { ...t, glance: false, glanceParentId: null, lastActiveAt: Date.now() } : t)),
    });
  },
  closeGlance: () => set({ tabs: get().tabs.filter((t) => !t.glance) }),
  // ---- AI Place -------------------------------------------------------------
  // One hidden tab per AI site, kept alive so your conversation survives
  // closing the panel. Lives in its own workspace so no tab list shows it.
  ensureAITab: (provider, url) => {
    const existing = get().tabs.find((t) => t.aiPanel === provider);
    if (existing) {
      if (existing.asleep) set({ tabs: get().tabs.map((t) => (t.id === existing.id ? { ...t, asleep: false } : t)) });
      return existing;
    }
    const t = newTab({
      workspaceId: '__ai', kind: 'web', page: null, url, title: provider,
      incognito: forcedIncognitoWindow, aiPanel: provider,
    });
    set({ tabs: [...get().tabs, t] });
    return t;
  },
  close: (id) => {
    const closing = get().tabs.find((t) => t.id === id);
    const tabs = get().tabs.filter((t) => t.id !== id);
    if (get().split.ids.includes(id)) get().removeFromSplit(id);
    let activeId = get().activeId;
    if (activeId === id) {
      const wsTabs = tabs.filter((t) => t.workspaceId === closing?.workspaceId && !t.glance);
      activeId = wsTabs[wsTabs.length - 1]?.id || tabs[tabs.length - 1]?.id || null;
    }
    // Push web tabs onto the closed stack so Ctrl+Shift+T can restore them.
    let closedStack = get().closedStack;
    if (closing && closing.kind === 'web') {
      closedStack = [{
        url: closing.url, title: closing.title, favicon: closing.favicon || null,
        workspaceId: closing.workspaceId, ts: Date.now(),
      }, ...closedStack].slice(0, 25);
    }
    // Never leave the browser tab-less: closing the last tab lands on a fresh
    // Home tab (the window only quits via the title-bar close button, never by
    // closing tabs). Matches Chrome/Arc.
    if (tabs.length === 0) {
      const home = newTab({ workspaceId: closing?.workspaceId || 'personal', kind: 'page', page: 'home', title: 'Home', url: 'vastra://home' });
      set({ tabs: [home], activeId: home.id, closedStack });
      return;
    }
    set({ tabs, activeId, closedStack });
  },
  // Pop most recently closed tab (web only) and reopen it in its original workspace.
  reopenLastClosed: () => {
    const stack = get().closedStack.slice();
    const head = stack.shift();
    if (!head) return null;
    const t = newTab({
      workspaceId: head.workspaceId,
      kind: 'web',
      url: head.url,
      page: null,
      title: head.title || prettyHost(head.url),
      favicon: head.favicon || null,
    });
    set({ tabs: [...get().tabs, t], activeId: t.id, closedStack: stack });
    return t;
  },
  update: (id, patch) => set({
    tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  }),
  replaceWithPage: (id, page, title) => {
    const existing = page === 'google-auth'
      ? get().tabs.find((tab) => tab.id !== id && tab.kind === 'page' && tab.page === page)
      : null;
    if (existing) {
      const replaced = get().tabs.find((tab) => tab.id === id);
      const tabs = get().tabs.filter((tab) => tab.id !== id);
      const closedStack = replaced?.kind === 'web'
        ? [{ url: replaced.url, title: replaced.title, favicon: replaced.favicon || null, workspaceId: replaced.workspaceId, ts: Date.now() }, ...get().closedStack].slice(0, 25)
        : get().closedStack;
      set({ tabs, activeId: existing.id, closedStack });
      return existing;
    }
    set({
      tabs: get().tabs.map((t) => (t.id === id ? {
      ...t,
      kind: 'page',
      page,
      url: `vastra://${page}`,
      title: title || page.charAt(0).toUpperCase() + page.slice(1),
      favicon: null,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      audible: false,
      } : t)),
      activeId: id,
    });
    return get().tabs.find((tab) => tab.id === id) || null;
  },
  setUrl: (id, url) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    set({
      tabs: get().tabs.map((t) =>
        t.id === id ? { ...t, kind: 'web', page: null, url, title: prettyHost(url), loading: true, asleep: false } : t
      ),
    });
  },
  pin: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    const pinned = !tab.pinned;
    window.vastra?.tabs?.setPinned?.(id, pinned);
    // Pinned tabs sit at the top of their space, like Zen and Chrome.
    const others = get().tabs.filter((t) => t.id !== id);
    const updated = { ...tab, pinned };
    const firstUnpinned = others.findIndex((t) => t.workspaceId === tab.workspaceId && !t.pinned);
    const lastPinned = others.reduce((idx, t, i) => (t.workspaceId === tab.workspaceId && t.pinned ? i : idx), -1);
    const at = pinned
      ? (firstUnpinned === -1 ? others.length : firstUnpinned)
      : lastPinned + 1;
    others.splice(at, 0, updated);
    set({ tabs: others });
  },
  toggleMute: (id) => {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    const muted = !tab.muted;
    window.vastra?.tabs?.setMuted?.(id, muted);
    set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, muted } : t)) });
  },
  closeOthers: (id) => {
    const keep = get().tabs.find((t) => t.id === id);
    if (!keep) return;
    const tabs = get().tabs.filter((t) => t.id === id || t.pinned || t.workspaceId !== keep.workspaceId);
    set({ tabs, activeId: id });
  },
  closeToRight: (id) => {
    const tabs = get().tabs;
    const index = tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    const pivot = tabs[index];
    set({
      tabs: tabs.filter((t, i) => i <= index || t.pinned || t.workspaceId !== pivot.workspaceId),
      activeId: id,
    });
  },
  createGroup: (tabId) => {
    const palette = ['#f97316', '#3b82f6', '#8b5cf6', '#10b981', '#ec4899', '#eab308'];
    const id = crypto.randomUUID();
    const group = { id, name: `Group ${get().groups.length + 1}`, color: palette[get().groups.length % palette.length], collapsed: false };
    set({
      groups: [...get().groups, group],
      tabs: get().tabs.map((t) => (t.id === tabId ? { ...t, groupId: id } : t)),
    });
    return group;
  },
  assignGroup: (tabId, groupId) => set({
    tabs: get().tabs.map((t) => (t.id === tabId ? { ...t, groupId: groupId || null } : t)),
  }),
  renameGroup: (id, name) => set({
    groups: get().groups.map((g) => (g.id === id ? { ...g, name: name.trim() || g.name } : g)),
  }),
  setGroupColor: (id, color) => set({
    groups: get().groups.map((g) => (g.id === id ? { ...g, color } : g)),
  }),
  toggleGroupCollapsed: (id) => set({
    groups: get().groups.map((g) => (g.id === id ? { ...g, collapsed: !g.collapsed } : g)),
  }),
  removeGroup: (id) => set({
    groups: get().groups.filter((g) => g.id !== id),
    tabs: get().tabs.map((t) => (t.groupId === id ? { ...t, groupId: null } : t)),
  }),
  reorder: (ids) => {
    const map = new Map(get().tabs.map((t) => [t.id, t]));
    set({ tabs: ids.map((id) => map.get(id)).filter(Boolean).concat(get().tabs.filter((t) => !ids.includes(t.id))) });
  },
}));

// Detached windows never persist — only the primary window owns the saved set.
if (!IS_DETACHED) {
  persistStore(useTabStore, KEY, (s) => ({
    tabs: s.tabs,
    activeId: s.activeId,
    groups: s.groups,
    closedStack: s.closedStack,
    split: s.split,
  }));
}

if (typeof window !== 'undefined') {
  window.useTabStore = useTabStore;
}

function prettyHost(u) {
  try {
    const url = new URL(u);
    return url.hostname.replace(/^www\./, '') + (url.pathname && url.pathname !== '/' ? url.pathname : '');
  } catch { return u; }
}

// `normalizeUrl` is kept for back-compat. New code should call
// `resolveNavigation` from utils/url.js directly.
import { resolveNavigation } from '@/utils/url';
export function normalizeUrl(input) { return resolveNavigation(input); }
