import React, { useEffect, useCallback } from 'react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { toast } from '@/components/overlays/Toast';
import { toggleAIPanel, askAboutPage, openAIPanel } from '@/features/ai/aiActions';
import { AI_PROVIDERS } from '@/features/ai/aiProviders';
import { listenToPage, useListenStore } from '@/features/listen/listen';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { usePrefsStore } from '@/store/prefsStore';

// ---------- shortcut engine ------------------------------------------------
// Central manager: one keydown listener, a single source of truth for the
// browser-wide shortcut map. Add a new combo here and it just works.
//
// Notes:
//  - "mod" matches Ctrl on Win/Linux and Cmd on macOS.
//  - inputs/textareas/contenteditable suppress shortcut handling unless the
//    combo includes a modifier (mod or alt) or is Escape — so typing
//    "h" into the URL bar doesn't open History.

function normalizeKey(e) {
  const mod   = e.metaKey || e.ctrlKey;
  const alt   = e.altKey;
  const shift = e.shiftKey;
  let key = (e.key || '').toLowerCase();
  // Synthesize a stable token for digit keys (Ctrl+1, Ctrl+2, …).
  if (key.length === 1 && key >= '1' && key <= '9') key = `digit${key}`;
  if (key === '=') key = '+';
  const parts = [];
  if (mod)   parts.push('mod');
  if (alt)   parts.push('alt');
  if (shift) parts.push('shift');
  parts.push(key);
  return parts.join('+');
}

function isTypingTarget() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea') return true;
  if (el.isContentEditable) return true;
  return false;
}

export function ShortcutsProvider({ children }) {
  const map = useShortcutMap();

  // 1) Local React listener for shortcuts triggered while the *renderer*
  //    has focus (URL bar, sidebar, pages).
  useEffect(() => {
    const onKey = (e) => {
      const combo = normalizeKey(e);
      const fn = map[combo];
      if (!fn) return;
      const hasMod  = e.metaKey || e.ctrlKey || e.altKey;
      const isEscape = (e.key === 'Escape');
      if (isTypingTarget() && !hasMod && !isEscape) return;
      // Escape must keep travelling: menus (browser menu, tab and space
      // context menus, dialogs) listen for it themselves. Stopping it here
      // meant Escape never closed them.
      if (!isEscape) {
        e.preventDefault();
        e.stopPropagation();
      }
      fn(e);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [map]);

  // 2) Bridge for shortcuts forwarded from a focused web tab. Without this
  //    the page swallows Ctrl+T, Ctrl+L, Ctrl+F, etc. — the main process
  //    intercepts the keydown via `before-input-event` and emits the combo
  //    over IPC; we just look it up in the same map and fire.
  useEffect(() => {
    if (!window.vastra?.shortcuts) return;
    return window.vastra.shortcuts.onFired(({ combo }) => {
      const fn = map[combo];
      if (fn) fn();
    });
  }, [map]);

  return children;
}

// ---------- the actual map ------------------------------------------------
function useShortcutMap() {
  const openNewTab = useTabStore((s) => s.openNewTab);
  const openPage   = useTabStore((s) => s.openPage);
  const openWeb    = useTabStore((s) => s.openWeb);
  const openIncognito = useTabStore((s) => s.openIncognito);
  const close      = useTabStore((s) => s.close);
  const setActive  = useTabStore((s) => s.setActive);
  const reopen     = useTabStore((s) => s.reopenLastClosed);
  const activeWs   = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));

  const toggleSidebar    = useUIStore((s) => s.toggleSidebar);
  const toggleCmd        = useUIStore((s) => s.toggleCommandPalette);
  const setCmd           = useUIStore((s) => s.setCommandPalette);
  const setNotifs        = useUIStore((s) => s.setNotifications);
  const setProfile       = useUIStore((s) => s.setProfile);
  const setDownloadsPopup= useUIStore((s) => s.setDownloadsPopup);
  const toggleFindBar    = useUIStore((s) => s.toggleFindBar);
  const toggleTabSearch  = useUIStore((s) => s.toggleTabSearch);
  const setFindBar       = useUIStore((s) => s.setFindBar);
  const focusAddressBar  = useUIStore((s) => s.focusAddressBar);
  const setSidebarRoute  = useUIStore((s) => s.setSidebarRoute);
  const openSettingsSection = useUIStore((s) => s.openSettingsSection);
  const openHelpSection = useUIStore((s) => s.openHelpSection);

  const toggleBookmark = useBookmarksStore((s) => s.toggle);

  // Helpers
  const activeTab    = () => useTabStore.getState().tabs.find((t) => t.id === useTabStore.getState().activeId);
  const workspaceTabs= () => {
    const wsId = useWorkspaceStore.getState().activeId;
    return useTabStore.getState().tabs.filter((t) => t.workspaceId === wsId);
  };
  const moveActive = (delta) => {
    const t   = workspaceTabs();
    if (t.length === 0) return;
    const cur = t.findIndex((x) => x.id === useTabStore.getState().activeId);
    const i   = cur < 0 ? 0 : ((cur + delta + t.length) % t.length);
    setActive(t[i].id);
  };
  const navTab = (fn) => {
    const t = activeTab();
    if (t && window.vastra?.tabs) fn(t.id);
  };

  return {
    // tabs
    'mod+t':                 () => openNewTab(activeWs?.id),
    'mod+n':                 () => {
      if (window.vastra?.window?.newWindow) window.vastra.window.newWindow();
      else openNewTab(activeWs?.id);
    },
    'mod+shift+n':           () => {
      if (window.vastra?.window?.newIncognitoWindow) window.vastra.window.newIncognitoWindow();
      else openIncognito(activeWs?.id);
    },
    'mod+w':                 () => { const t = activeTab(); if (t) close(t.id); },
    'mod+shift+t':           () => reopen(),
    'mod+tab':               () => moveActive(+1),
    'mod+shift+tab':         () => moveActive(-1),
    'mod+digit1': () => jumpToTab(0),  'mod+digit2': () => jumpToTab(1),
    'mod+digit3': () => jumpToTab(2),  'mod+digit4': () => jumpToTab(3),
    'mod+digit5': () => jumpToTab(4),  'mod+digit6': () => jumpToTab(5),
    'mod+digit7': () => jumpToTab(6),  'mod+digit8': () => jumpToTab(7),
    // Every major browser maps the 9 key to "last tab", not "ninth tab".
    'mod+digit9': () => jumpToTab(-1),

    // navigation
    'alt+arrowleft':         () => navTab((id) => window.vastra.tabs.back(id)),
    'alt+arrowright':        () => navTab((id) => window.vastra.tabs.forward(id)),
    'mod+l':                 () => focusAddressBar(),
    'mod+r':                 () => navTab((id) => window.vastra.tabs.reload(id)),
    'f5':                    () => navTab((id) => window.vastra.tabs.reload(id)),
    'escape':                () => {
      setCmd(false); setNotifs(false); setProfile(false); setDownloadsPopup(false); setFindBar(false);
      if (useTabStore.getState().tabs.some((t) => t.glance)) useTabStore.getState().closeGlance();
    },

    // search & overlays
    'mod+k':                 () => toggleCmd(),
    'mod+f':                 () => toggleFindBar(),
    'mod+shift+a':           () => toggleTabSearch(),
    'mod+shift+i':           () => navTab((id) => window.vastra.tabs.toggleDevTools(id)),
    'mod+shift+j':           () => navTab((id) => window.vastra.tabs.toggleDevTools(id)),
    'mod+shift+c':           () => navTab((id) => window.vastra.tabs.toggleDevTools(id)),
    'f12':                   () => navTab((id) => window.vastra.tabs.toggleDevTools(id)),

    // zoom
    'mod++':                 () => navTab((id) => window.vastra.zoom?.in(id)),
    'mod+-':                 () => navTab((id) => window.vastra.zoom?.out(id)),
    'mod+0':                 () => navTab((id) => window.vastra.zoom?.reset(id)),

    // browser pages
    'mod+h':                 () => { setSidebarRoute('history');   openPage('history',   activeWs?.id, 'History'); },
    'mod+j':                 () => { setSidebarRoute('downloads'); openPage('downloads', activeWs?.id, 'Downloads'); },
    'mod+d':                 () => {
      const t = activeTab();
      if (t && t.kind === 'web') toggleBookmark({ url: t.url, title: t.title, favicon: t.favicon });
    },
    'mod+p':                 () => navTab((id) => window.vastra.tabs.print?.(id)),
    'mod+s':                 () => navTab((id) => window.vastra.tabs.savePage?.(id)),
    'mod+shift+delete':      () => {
      openSettingsSection('privacy');
      setSidebarRoute('settings');
      openPage('settings', activeWs?.id, 'Settings');
    },
    'alt+shift+i':           () => {
      openHelpSection('report');
      setSidebarRoute('help');
      openPage('help', activeWs?.id, 'Help & About');
    },

    // chrome
    'mod+b':                 () => toggleSidebar(),
    'mod+shift+e':           () => usePrefsStore.getState().toggleTabsPosition(),
    // Notes beside the page, read aloud, VS Code-style command palette
    'alt+n':                 () => useUIStore.getState().toggleSidePanel('notes'),
    'alt+r':                 () => (useListenStore.getState().active ? useListenStore.getState().stop() : listenToPage()),
    'mod+shift+p':           () => useUIStore.getState().openCommandMode(),
    // AI Place
    'alt+a':                 () => toggleAIPanel(),
    'alt+s':                 () => askAboutPage('summarize'),
    'alt+e':                 () => askAboutPage('explain'),
    'alt+k':                 () => askAboutPage('keypoints'),
    'alt+c':                 () => useUIStore.getState().openCompare(''),
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`alt+digit${n}`, () => {
      const enabled = usePrefsStore.getState().aiProviders || AI_PROVIDERS.map((p) => p.id);
      const list = AI_PROVIDERS.filter((p) => enabled.includes(p.id)).map((p) => p.id).concat('helix');
      if (list[n - 1]) openAIPanel(list[n - 1]);
    }])),
    // Zen's shortcut: Ctrl+Alt+C toggles compact mode.
    'mod+alt+c':             () => {
      const on = !usePrefsStore.getState().compactMode;
      usePrefsStore.getState().setKey('compactMode', on);
      toast.success(on ? 'Compact mode on — touch the left or top edge to reveal' : 'Compact mode off');
    },
    'f11':                   () => window.vastra?.window?.toggleFullscreen?.(),
  };

  function jumpToTab(i) {
    const t = workspaceTabs();
    // A negative index counts from the end, so -1 is "the last tab".
    const target = i < 0 ? t[t.length + i] : t[i];
    if (target) setActive(target.id);
  }
}
