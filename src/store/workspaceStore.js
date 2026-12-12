import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

const KEY = 'vastra.workspaces.v2';
// Ship CLEAN: a fresh install has a single "Personal" workspace. The user
// creates more with the "+" in the rail. (We previously seeded 5 sample
// workspaces, which looked like the browser auto-added them on first run.)
const defaults = {
  workspaces: [
    { id: 'personal', name: 'Personal', color: 'orange', glyph: 'sunrise', proxyEnabled: false, proxyRules: '', proxyBypassRules: '' },
  ],
  activeId: 'personal',
};

const initial = safeStorage.read(KEY, defaults);

export const useWorkspaceStore = create((set, get) => ({
  ...initial,
  setActive: (id) => set({ activeId: id }),
  addWorkspace: (ws) => {
    set({ workspaces: [...get().workspaces, { id: crypto.randomUUID(), color: 'orange', glyph: 'sparkle', proxyEnabled: false, proxyRules: '', proxyBypassRules: '', ...ws }] });
    // Push updated workspace proxies to Electron
    window.vastra?.workspaces?.configureProxies?.(get().workspaces);
  },
  removeWorkspace: (id) => {
    set({
      workspaces: get().workspaces.filter((w) => w.id !== id),
      activeId: get().activeId === id ? get().workspaces[0]?.id : get().activeId,
    });
    // Push updated workspace proxies to Electron
    window.vastra?.workspaces?.configureProxies?.(get().workspaces);
  },
  updateWorkspace: (id, patch) => {
    set({
      workspaces: get().workspaces.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    });
    // Push updated workspace proxies to Electron
    window.vastra?.workspaces?.configureProxies?.(get().workspaces);
  },
  rename: (id, name) => set({
    workspaces: get().workspaces.map((w) => (w.id === id ? { ...w, name } : w)),
  }),
  togglePin: (id) => set({
    workspaces: get().workspaces.map((w) => (w.id === id ? { ...w, pinned: !w.pinned } : w)),
  }),
  // Move a workspace up/down in the rail order. Pinned workspaces sort
  // ahead of unpinned in the rail (see WorkspaceRail), so we only move
  // within the same group.
  moveUp: (id) => {
    const list = get().workspaces.slice();
    const i = list.findIndex((w) => w.id === id);
    if (i <= 0) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    set({ workspaces: list });
  },
  moveDown: (id) => {
    const list = get().workspaces.slice();
    const i = list.findIndex((w) => w.id === id);
    if (i < 0 || i >= list.length - 1) return;
    [list[i + 1], list[i]] = [list[i], list[i + 1]];
    set({ workspaces: list });
  },
}));

persistStore(useWorkspaceStore, KEY, (s) => ({ workspaces: s.workspaces, activeId: s.activeId }));
