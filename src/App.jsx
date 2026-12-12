import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { BrowserShell } from './layouts/BrowserShell';
import { useTabStore, IS_DETACHED } from './store/tabStore';
import { useUIStore } from './store/uiStore';
import { useThumbStore } from './store/thumbStore';
import { askSelection, askAboutPage } from './features/ai/aiActions';
import { CompareDialog } from './components/ai/CompareDialog';
import { WhatsNewSheet } from './components/overlays/WhatsNewSheet';
import { ShareSpaceDialog } from './components/overlays/ShareSpaceDialog';
import { isShareLink } from './features/share/shareSpace';
import { applyTheme, useThemeStore } from './store/themeStore';
import { useHotkeys } from './hooks/useHotkeys';
import { useWorkspaceStore } from './store/workspaceStore';

import { CommandPalette } from './components/overlays/CommandPalette';
import { NotificationCenter } from './components/overlays/NotificationCenter';
import { ProfileDropdown } from './components/overlays/ProfileDropdown';
import { DefaultBrowserPrompt } from './components/overlays/DefaultBrowserPrompt';
import { WelcomeFlow, ProfileSetup, hasSeenWelcome, WELCOME_KEY } from './components/overlays/WelcomeFlow';
import { Splash } from './components/overlays/Splash';
import { DownloadsPopup } from './components/overlays/DownloadsPopup';
import { DownloadFlyAnimation, emitDownloadFlyer } from './components/overlays/DownloadFlyAnimation';
import { ToastHost } from './components/overlays/Toast';
import { toast } from './components/overlays/Toast';
import { HelixPairingDialog } from './components/overlays/HelixPairingDialog';

import { ShortcutsProvider } from './shortcuts';
import { useDownloadsStore } from './store/downloadsStore';
import { useNotificationsStore } from './store/notificationsStore';
import { useHistoryStore } from './store/historyStore';
import { useZoomStore } from './store/zoomStore';
import { usePrefsStore } from './store/prefsStore';
import { useSessionStore } from './store/sessionStore';
import { usePrivacyStore } from './store/privacyStore';
import { useVpnStore } from './store/vpnStore';
import { useUsageStore } from './store/usageStore';
import { useAppsStore } from './store/appsStore';
import { useUpdateStore } from './store/updateStore';
import { siteUrl } from './utils/site';
import { resolveNavigation } from './utils/url';
import { liveIsDark } from './features/theme/wallpapers';

const lazyNamed = (loader, name) => lazy(() => loader().then((module) => ({ default: module[name] })));
const HomePage = lazyNamed(() => import('./pages/HomePage'), 'HomePage');
const NewTabPage = lazyNamed(() => import('./pages/NewTabPage'), 'NewTabPage');
const BookmarksPage = lazyNamed(() => import('./pages/BookmarksPage'), 'BookmarksPage');
const DownloadsPage = lazyNamed(() => import('./pages/DownloadsPage'), 'DownloadsPage');
const HistoryPage = lazyNamed(() => import('./pages/HistoryPage'), 'HistoryPage');
const ExtensionsPage = lazyNamed(() => import('./pages/ExtensionsPage'), 'ExtensionsPage');
const PasswordsPage = lazyNamed(() => import('./pages/PasswordsPage'), 'PasswordsPage');
const TaskManagerPage = lazyNamed(() => import('./pages/TaskManagerPage'), 'TaskManagerPage');
const HelpPage = lazyNamed(() => import('./pages/HelpPage'), 'HelpPage');
const GoogleAuthPage = lazyNamed(() => import('./pages/GoogleAuthPage'), 'GoogleAuthPage');
const SettingsPage = lazyNamed(() => import('./pages/SettingsPage'), 'SettingsPage');
const WorkspacesPage = lazyNamed(() => import('./pages/WorkspacesPage'), 'WorkspacesPage');
const TabsPage = lazyNamed(() => import('./pages/TabsPage'), 'TabsPage');
const NotesPage = lazyNamed(() => import('./pages/NotesPage'), 'NotesPage');
const CodePage = lazyNamed(() => import('./pages/CodePage'), 'CodePage');
const IncognitoPage = lazyNamed(() => import('./pages/IncognitoPage'), 'IncognitoPage');

const PAGE_MAP = {
  newtab: NewTabPage,
  home: HomePage,
  bookmarks: BookmarksPage,
  downloads: DownloadsPage,
  history: HistoryPage,
  extensions: ExtensionsPage,
  passwords: PasswordsPage,
  'task-manager': TaskManagerPage,
  help: HelpPage,
  'google-auth': GoogleAuthPage,
  settings: SettingsPage,
  workspaces: WorkspacesPage,
  tabs: TabsPage,
  notes: NotesPage,
  code: CodePage,
  incognito: IncognitoPage,
};

// Space colors (same palette as the workspace color picker).
const SPACE_RGB = {
  orange: [249, 115, 22], rose: [244, 63, 94], amber: [245, 158, 11], emerald: [16, 185, 129],
  sky: [14, 165, 233], violet: [139, 92, 246], slate: [100, 116, 139],
};

export default function App() {
  const [startupReady, setStartupReady] = useState(IS_DETACHED);
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const openHome = useTabStore((s) => s.openHome);
  const close = useTabStore((s) => s.close);
  const activeWs = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));

  const toggleCmd = useUIStore((s) => s.toggleCommandPalette);
  const setProfile = useUIStore((s) => s.setProfile);
  const knownWebIds = useRef(new Set());
  const knownById = useRef(new Map());

  // Settings that must be mirrored into the Electron main process.
  const dlPath   = usePrefsStore((s) => s.downloadPath);
  const dlAutoOpen = usePrefsStore((s) => s.autoOpen);
  const dlAskBeforeSave = usePrefsStore((s) => s.askBeforeSave);
  const hwAccel = usePrefsStore((s) => s.hardwareAccel);
  const smoothScroll = usePrefsStore((s) => s.smoothScroll);
  const doNotTrack = usePrivacyStore((s) => s.doNotTrack);
  const httpsOnly = usePrivacyStore((s) => s.httpsOnly);
  const blockAds = usePrivacyStore((s) => s.blockAds);
  const blockTrackers = usePrivacyStore((s) => s.blockTrackers);
  const camDefault = usePrivacyStore((s) => s.cameraDefault);
  const micDefault = usePrivacyStore((s) => s.micDefault);
  const locDefault = usePrivacyStore((s) => s.locationDefault);
  const notifDefault = usePrivacyStore((s) => s.notificationsDefault);
  const customUserAgents = usePrivacyStore((s) => s.customUserAgents);

  const agentApiEnabled = usePrefsStore((s) => s.agentApiEnabled);
  const agentApiPort = usePrefsStore((s) => s.agentApiPort);
  const agentApiToken = usePrefsStore((s) => s.agentApiToken);
  const helixSelectionToolbar = usePrefsStore((s) => s.helixSelectionToolbar);
  const helixLiveOverlay = usePrefsStore((s) => s.helixLiveOverlay);

  // Apply theme on first render and whenever it changes
  const themeMode = useThemeStore((s) => s.mode);
  const themeAccent = useThemeStore((s) => s.accent);
  const themeRadius = useThemeStore((s) => s.cornerRadius);
  const themeRounded = useThemeStore((s) => s.roundedCorners);
  const themeDensity = useThemeStore((s) => s.density);
  const themeToolbar = useThemeStore((s) => s.toolbarStyle);
  const reduceMotionPref = useThemeStore((s) => !!s.reduceMotion);
  const animationsEnabled = useThemeStore((s) => s.animations !== false);
  // applyTheme() also writes the high-contrast and focus-ring classes, so these
  // have to be watched here or toggling them outside the Settings page would
  // not take effect until the next launch.
  const highContrast = useThemeStore((s) => !!s.highContrast);
  const alwaysFocusRing = useThemeStore((s) => !!s.alwaysFocusRing);
  const fontScale = useThemeStore((s) => s.fontScale);
  // Framer Motion drives animations in JavaScript, so the `prefers-reduced-
  // motion` media query and the `.reduce-motion` class in globals.css do not
  // touch them. MotionConfig is what actually honours the preference, and it
  // covers every motion component in the app at once.
  //   'always' — the user asked for it in Settings, or turned animations off
  //   'user'   — follow the operating system setting
  const reducedMotion = (reduceMotionPref || !animationsEnabled) ? 'always' : 'user';
  useEffect(() => { applyTheme(); }, [themeMode, themeAccent, themeRadius, themeRounded, themeDensity, themeToolbar, reduceMotionPref, animationsEnabled, highContrast, alwaysFocusRing, fontScale]);

  // Restore the signed-in Google identity on boot (and whenever the window
  // regains focus) so the account name, email and photo persist across
  // restarts instead of falling back to "Guest".
  useEffect(() => {
    // `verify` re-checks the grant with Google; the main process throttles it
    // to once every few minutes, so focusing the window is cheap.
    const check = () => useSessionStore.getState().checkGoogleConnection({ verify: true });
    check();
    const onFocus = () => { if (document.visibilityState === 'visible') check(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  // Updates: mirror main-process updater state, and say thanks once after an
  // update was applied (release notes live in Help → What's new).
  useEffect(() => {
    if (IS_DETACHED) return undefined;
    const off = useUpdateStore.getState().init();
    let announced = false;
    const unsub = useUpdateStore.subscribe(({ state }) => {
      if (announced || !state?.justUpdated) return;
      announced = true;
      // Show what changed inside Vastra (no website, no download buttons),
      // with a close button. The full changelog is one click away there.
      useUIStore.getState().openWhatsNew(state.justUpdated.to);
      toast.success(`Vastra updated to ${state.justUpdated.to}`, {
        action: {
          label: 'Version details',
          onClick: () => useUIStore.getState().openWhatsNew(state.justUpdated.to),
        },
      });
      useUpdateStore.getState().ackUpdated();
    });
    return () => { off?.(); unsub(); };
  }, []);

  // Safe mode follows repeated startup crashes: say so, and how to leave it.
  useEffect(() => {
    if (IS_DETACHED) return;
    window.vastra?.app?.getInfo?.().then((info) => {
      if (info?.safeMode) {
        toast.error('Vastra started in safe mode after repeated crashes. Extensions are off until you restart.', {
          action: { label: 'Restart normally', onClick: () => window.vastra?.app?.relaunch?.() },
        });
      }
    }).catch(() => {});
  }, []);

  // Push the same color scheme to Chromium's nativeTheme so web pages
  // (Google, GitHub, X…) follow Vastra instead of the OS.
  useEffect(() => {
    // Slate is dark; the live "clock" theme follows the local hour. Map both
    // to the right scheme for web pages.
    const src = themeMode === 'slate' ? 'dark'
      : themeMode === 'clock' ? (liveIsDark() ? 'dark' : 'light')
      : (themeMode || 'system');
    window.vastra?.theme?.setSource?.(src);
  }, [themeMode]);

  // Subscribe to tab meta updates from main
  useEffect(() => {
    if (!window.vastra) return;
    const off1 = window.vastra.tabs.onMeta(({ id, patch }) => {
      if (patch?.googleAuthBlocked) {
        useTabStore.getState().replaceWithPage(id, 'google-auth', 'Google sign-in');
        // The recovery page reuses the tab id but no longer needs the rejected
        // embedded WebContentsView. Remove it from reconciliation immediately
        // so the next web navigation with this id can create a fresh view.
        knownWebIds.current.delete(id);
        knownById.current.delete(id);
        window.vastra.tabs.close(id);
        return;
      }
      // A rejected WebContentsView can emit one final metadata event while it
      // is being replaced. Internal tabs must never inherit that stale 400
      // title or URL.
      if (useTabStore.getState().tabs.find((tab) => tab.id === id)?.kind !== 'web') return;
      useTabStore.getState().update(id, patch);
      // Record a history visit on load-finished events — but NEVER for
      // incognito tabs (strictly no traces saved).
      if (patch && patch.loading === false && patch.url && !patch.url.startsWith('vastra://')) {
        const tab = useTabStore.getState().tabs.find((t) => t.id === id);
        // Hidden helper tabs (Code space preview, Glance previews) and
        // data:/blob: pages are not visits.
        if (tab && !tab.incognito && !tab.glance && tab.aiPanel !== 'code-preview' && /^https?:/i.test(patch.url)) {
          useHistoryStore.getState().add({
            url: patch.url,
            title: tab.title || patch.url,
            favicon: tab.favicon || null,
          });
        }
      }
    });
    const off2 = window.vastra.tabs.onOpenRequest(({ id, url, workspaceId, incognito, activate }) => {
      const wsId = workspaceId || activeWs?.id || 'personal';
      useTabStore.getState().openRequested({ id, url, workspaceId: wsId, incognito, activate });
    });
    const off3 = window.vastra.account?.onGoogleAuthBlocked?.(({ id }) => {
      useTabStore.getState().replaceWithPage(id, 'google-auth', 'Google sign-in');
      knownWebIds.current.delete(id);
      knownById.current.delete(id);
      window.vastra.tabs.close(id);
    });
    return () => { off1?.(); off2?.(); off3?.(); };
  }, [activeWs?.id]);

  // Switching spaces (Zen-style): show that space's last-used tab, or a fresh
  // New Tab if it has none — never leave the previous space's page on screen
  // while the sidebar lists the new space's tabs.
  const lastTabBySpace = useRef({});
  useEffect(() => useTabStore.subscribe((state) => {
    const tab = state.tabs.find((t) => t.id === state.activeId);
    if (tab?.workspaceId) lastTabBySpace.current[tab.workspaceId] = tab.id;
  }), []);
  useEffect(() => {
    const wsId = activeWs?.id;
    if (!wsId) return;
    const { tabs, activeId, setActive, openNewTab } = useTabStore.getState();
    const current = tabs.find((t) => t.id === activeId);
    if (current?.workspaceId === wsId) return;
    const remembered = tabs.find((t) => t.id === lastTabBySpace.current[wsId] && t.workspaceId === wsId);
    const fallback = [...tabs].reverse().find((t) => t.workspaceId === wsId);
    const target = remembered || fallback;
    if (target) setActive(target.id);
    else openNewTab(wsId);
  }, [activeWs?.id]);

  useEffect(() => {
    return window.vastra?.vault?.onSavePrompt?.((prompt) => {
      const label = prompt.username ? `${prompt.username} on ${new URL(prompt.origin).hostname}` : new URL(prompt.origin).hostname;
      toast.info(`Save password for ${label}?`, {
        ttl: 120000,
        action: {
          label: 'Save',
          onClick: async () => {
            const result = await window.vastra?.vault?.resolveSavePrompt?.(prompt.id, 'save');
            if (result?.saved) toast.success('Password saved securely');
            else toast.error(result?.error || 'Password could not be saved');
          },
        },
      });
    });
  }, []);

  useEffect(() => {
    if (!window.vastra?.agent?.onApprovalRequested) return;
    let alive = true;
    const shown = new Set();
    const revealApproval = (approval) => {
      if (!alive || !approval?.id || shown.has(approval.id)) return;
      shown.add(approval.id);
      useUIStore.getState().setHelixPanel(true);
      useNotificationsStore.getState().add({
        kind: 'helix', title: 'Helix needs your approval', detail: approval?.summary || approval?.reason || 'Review the requested browser action.', time: 'now',
      });
    };
    // Reconcile requests created during startup before this listener mounted.
    window.vastra.agent.getApprovals?.().then((items) => (items || []).forEach(revealApproval)).catch(() => {});
    const off = window.vastra.agent.onApprovalRequested(revealApproval);
    return () => { alive = false; off?.(); };
  }, []);

  // Reconcile React tab state with the Electron-side WebContentsViews:
  // - create main-side views for new web tabs
  // - close main-side views for closed web tabs
  // - push the closed tab onto the historyStore.recentlyClosed stack
  const allTabs = useTabStore((s) => s.tabs);
  useEffect(() => {
    if (!window.vastra || !startupReady) return;
    // Sleeping tabs keep their place in the list but have no live view.
    const currentIds = new Set(allTabs.filter((t) => t.kind === 'web' && !t.asleep).map((t) => t.id));
    const sleepingIds = new Set(allTabs.filter((t) => t.kind === 'web' && t.asleep).map((t) => t.id));
    for (const t of allTabs) {
      if (t.kind === 'web' && !t.asleep && !knownWebIds.current.has(t.id)) {
        window.vastra.tabs.create(t.id, t.url, !!t.incognito, usePrefsStore.getState().muteByDefault, t.workspaceId);
        if (t.pinned) window.vastra.tabs.setPinned?.(t.id, true);
        knownWebIds.current.add(t.id);
        if (t.appId) useAppsStore.getState().setLiveTab(t.appId, t.id);
      }
      knownById.current.set(t.id, t);
    }
    for (const id of Array.from(knownWebIds.current)) {
      if (sleepingIds.has(id)) {
        // Put to sleep: free the view, but this is not a "closed" tab.
        window.vastra.tabs.close(id);
        knownWebIds.current.delete(id);
        continue;
      }
      if (!currentIds.has(id)) {
        const last = knownById.current.get(id);
        // Never remember closed incognito tabs.
        if (last && last.kind === 'web' && !last.incognito) {
          useHistoryStore.getState().pushRecentlyClosed?.(last);
        }
        // Pinned Apps get a 10s background keep-alive so a quick re-open is
        // instant (stays signed in, music keeps playing). Normal tabs close now.
        const keepAliveMs = last && last.appId ? 10000 : undefined;
        window.vastra.tabs.close(id, keepAliveMs);
        if (last && last.appId) useAppsStore.getState().clearLiveTab(last.appId);
        knownWebIds.current.delete(id);
        knownById.current.delete(id);
      }
    }
  }, [allTabs, startupReady]);

  // Tab sleeping: unload background web tabs nobody has looked at for a
  // while (Chrome/Edge "memory saver"). Never the active tab, a tab playing
  // sound, a visible split pane, a pinned App or a Glance preview.
  useEffect(() => {
    if (IS_DETACHED) return undefined;
    const tick = () => {
      const minutes = Number(usePrefsStore.getState().tabSleepMinutes) || 0;
      if (minutes <= 0) return;
      const { tabs, activeId, split, sleepTab } = useTabStore.getState();
      const splitVisible = split.ids.includes(activeId);
      const cutoff = Date.now() - minutes * 60 * 1000;
      for (const t of tabs) {
        if (t.kind !== 'web' || t.asleep || t.id === activeId || t.audible || t.appId || t.glance) continue;
        // The AI chat open in AI Place stays awake.
        if (t.aiPanel && useUIStore.getState().showAIPanel && usePrefsStore.getState().aiProvider === t.aiPanel) continue;
        if (splitVisible && split.ids.includes(t.id)) continue;
        if ((t.lastActiveAt || t.createdAt || 0) < cutoff) sleepTab(t.id);
      }
    };
    const id = setInterval(tick, 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Opening a split wakes every pane, not just the one you clicked.
  const splitIds = useTabStore((s) => s.split.ids);
  useEffect(() => {
    if (!activeTab || !splitIds.includes(activeTab.id)) return;
    const { tabs, update } = useTabStore.getState();
    for (const id of splitIds) {
      if (tabs.find((t) => t.id === id)?.asleep) update(id, { asleep: false });
    }
  }, [activeTab?.id, splitIds]);

  // Split view: clicking into a pane focuses its web view; follow it.
  // Glance: Alt+click (or a link from a pinned tab) opens a floating preview.
  useEffect(() => {
    if (!window.vastra?.tabs?.onFocused) return undefined;
    const offFocus = window.vastra.tabs.onFocused(({ id }) => {
      const { split, activeId, setActive, tabs } = useTabStore.getState();
      if (id !== activeId && split.ids.includes(id) && split.ids.includes(activeId) && tabs.some((t) => t.id === id)) setActive(id);
    });
    const offGlance = window.vastra.tabs.onGlanceRequest?.(({ id, url }) => {
      if (!usePrefsStore.getState().glanceEnabled) {
        // Glance off: behave like a normal background link open.
        useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId, { activate: false });
        return;
      }
      // Screenshot the page first: once the preview covers it, its view is
      // detached and can no longer be captured.
      const capture = window.vastra.tabs.capture?.(id) || Promise.resolve(null);
      Promise.resolve(capture).catch(() => null).then((img) => {
        useUIStore.setState({ glanceSnapshot: img || null });
        useTabStore.getState().openGlance(url, id);
      });
    });
    // "Open link in split view" from a page's right-click menu.
    const offSplit = window.vastra.tabs.onSplitRequest?.(({ id, url }) => {
      const store = useTabStore.getState();
      const source = store.tabs.find((t) => t.id === id);
      if (!source) return;
      if (store.activeId !== id) store.setActive(id);
      const created = store.openWeb(url, source.workspaceId, { activate: false });
      if (created && !useTabStore.getState().addToSplit(created.id)) useTabStore.getState().setActive(created.id);
    });
    return () => { offFocus?.(); offGlance?.(); offSplit?.(); };
  }, []);

  // Per-space window tint (Zen-style): blend the active space's color into
  // the window frame so you always know which space you're in.
  const spaceColor = activeWs?.color;
  const spaceTint = usePrefsStore((s) => s.spaceTint);
  const themeId = useThemeStore((s) => s.themeId);
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      // The theme's own frame color (solid themes) or the built-in one.
      const themeFrame = root.dataset.frameBase;
      if (themeFrame) root.style.setProperty('--frame', themeFrame);
      else root.style.removeProperty('--frame');
      const rgb = SPACE_RGB[spaceColor];
      if (!spaceTint || !rgb) return;
      const base = (themeFrame || getComputedStyle(root).getPropertyValue('--frame')).trim().split(/\s+/).map(Number);
      if (base.length !== 3 || base.some((n) => !Number.isFinite(n))) return;
      const dark = root.classList.contains('dark');
      const a = dark ? 0.16 : 0.13;
      root.style.setProperty('--frame', base.map((b, i) => Math.round(b * (1 - a) + rgb[i] * a)).join(' '));
    };
    const raf = requestAnimationFrame(apply);
    window.addEventListener('vastra:theme-applied', apply);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('vastra:theme-applied', apply); };
  }, [spaceColor, spaceTint, themeMode, themeId]);

  // Hover-card thumbnails: capture what's on screen once a page settles
  // (hidden views can't be captured, so we grab them while visible).
  useEffect(() => {
    if (!window.vastra?.tabs?.thumbnail || !activeTab || activeTab.kind !== 'web' || activeTab.loading || activeTab.asleep) return undefined;
    const ids = splitIds.includes(activeTab.id) ? splitIds : [activeTab.id];
    const t = setTimeout(() => {
      ids.forEach((id) => {
        window.vastra.tabs.thumbnail(id).then((img) => img && useThumbStore.getState().put(id, img)).catch(() => {});
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [activeTab?.id, activeTab?.loading, activeTab?.url, splitIds]);

  // Opening a Vastra space link offers to import it instead of loading the
  // share page.
  useEffect(() => {
    if (!activeTab || activeTab.kind !== 'web' || !isShareLink(activeTab.url)) return;
    const link = activeTab.url;
    useUIStore.setState({ shareDialog: { mode: 'import', link } });
    useTabStore.getState().close(activeTab.id);
  }, [activeTab?.id, activeTab?.url]);

  // Activate the right web tab when the active tab changes
  useEffect(() => {
    if (!window.vastra || !activeTab || !startupReady) return;
    if (activeTab.kind === 'web') {
      window.vastra.tabs.activate(activeTab.id);
    }
  }, [activeTab?.id, activeTab?.kind, startupReady]);

  // NOTE: We deliberately do NOT reactively call `loadUrl` when a tab's URL
  // changes. The URL changes for two reasons — (a) the user typed a new URL,
  // or (b) the page navigated itself (links, redirects, or history rewrites
  // like Google's ever-changing `zx`/`olud` params). Reacting to (b) by
  // re-loading the URL created an infinite reload/blink loop. Navigation is
  // now pushed imperatively from the address bar / search only (case a).

  // Real download manager subscription (main → renderer).
  useEffect(() => {
    if (!window.vastra?.downloads) return;
    const offAdded = window.vastra.downloads.onAdded((meta) => {
      useDownloadsStore.getState().added(meta);
      emitDownloadFlyer(meta);
      if (usePrefsStore.getState().showNotifications) {
        useNotificationsStore.getState().add({
          kind: 'download', title: meta.name, detail: 'Started download', time: 'now',
        });
      }
    });
    const offUpdated = window.vastra.downloads.onUpdated((patch) => {
      useDownloadsStore.getState().updated(patch);
    });
    const offDone = window.vastra.downloads.onDone(({ id, state, finalPath, receivedBytes }) => {
      useDownloadsStore.getState().done({ id, state, finalPath });
      if (usePrefsStore.getState().showNotifications) {
        const it = useDownloadsStore.getState().items.find((i) => i.id === id);
        useNotificationsStore.getState().add({
          kind: 'download',
          title: it?.name || 'Download',
          detail: state === 'completed' ? 'Download complete' : `Download ${state}`,
          time: 'now',
        });
      }
    });
    return () => { offAdded?.(); offUpdated?.(); offDone?.(); };
  }, []);

  useEffect(() => {
    if (!window.vastra?.agent?.onMonitorTriggered) return;
    return window.vastra.agent.onMonitorTriggered(({ monitor, detail }) => {
      useNotificationsStore.getState().add({
        kind: 'helix', title: monitor?.title || 'Helix monitor', detail: detail || 'A monitored condition was met.', time: 'now',
      });
    });
  }, []);

  // Startup behavior (Settings → Startup → "On Launch"). Runs once per real
  // app launch — a sessionStorage flag stops it from re-firing on HMR/reload.
  useLayoutEffect(() => {
    if (IS_DETACHED) return;
    let alreadyApplied = false;
    try {
      alreadyApplied = !!sessionStorage.getItem('vastra.startup.applied');
      if (!alreadyApplied) sessionStorage.setItem('vastra.startup.applied', '1');
    } catch { /* private mode — just run once per mount */ }
    if (alreadyApplied) {
      setStartupReady(true);
      return;
    }
    // One-time migration: the old shipped default was 'restore' (reopen all
    // saved tabs). The new default is 'home'. Flip it once for existing
    // installs so reopening Vastra lands on Home, not the old tab pile.
    try {
      const MIG = 'vastra.startup.homeDefault.v1';
      if (!localStorage.getItem(MIG)) {
        localStorage.setItem(MIG, '1');
        if (usePrefsStore.getState().onLaunch === 'restore') {
          usePrefsStore.getState().setKey('onLaunch', 'home');
        }
      }
    } catch { /* private mode — ignore */ }

    const prefs = usePrefsStore.getState();
    const wsId = useWorkspaceStore.getState().activeId;
    const tab = useTabStore.getState();
    setStartupReady(true);
    if (prefs.onLaunch === 'home') {
      // Land on a single clean Home tab; the user opens further tabs manually.
      tab.resetToHome(wsId);
    } else if (prefs.onLaunch === 'newtab') {
      tab.resetToHome(wsId);             // start clean, then convert to New Tab
      tab.openNewTab(wsId);
      // remove the seed Home tab so only the New Tab remains
      const st = useTabStore.getState();
      const seed = st.tabs.find((t) => t.page === 'home');
      const nt = st.tabs.find((t) => t.page === 'newtab');
      if (seed && nt) useTabStore.setState({ tabs: [nt], activeId: nt.id });
    } else if (prefs.onLaunch === 'urls') {
      const urls = (prefs.startupUrls || []).map((u) => resolveNavigation(u)).filter(Boolean);
      if (urls.length) {
        tab.resetToHome(wsId);
        let firstId = null;
        urls.forEach((u) => { const t = tab.openWeb(u, wsId); if (!firstId) firstId = t?.id; });
        // drop the seed Home tab, keep only the opened URLs
        const st = useTabStore.getState();
        const seed = st.tabs.find((t) => t.page === 'home');
        if (seed) useTabStore.setState({ tabs: st.tabs.filter((t) => t.id !== seed.id), activeId: firstId || st.activeId });
      } else {
        tab.resetToHome(wsId);
      }
    }
    // 'restore' → nothing; persisted tabs are already loaded.
  }, []);

  // Live page-zoom: main broadcasts the percentage for a tab whenever it
  // changes (Ctrl+wheel, Ctrl +/-, the More menu). Mirror it into the store
  // so the address bar can show a Chrome-style zoom pill.
  useEffect(() => {
    if (!window.vastra?.zoom?.onLevel) return;
    return window.vastra.zoom.onLevel(({ id, percent }) => {
      useZoomStore.getState().set(id, percent);
    });
  }, []);

  // Push the download folder + auto-open prefs to main (on boot + on change)
  // so files save where the user asked and open automatically when wanted.
  useEffect(() => {
    window.vastra?.downloads?.configure?.({ downloadPath: dlPath || null, askBeforeSave: !!dlAskBeforeSave, autoOpen: dlAutoOpen || {} });
  }, [dlPath, dlAskBeforeSave, dlAutoOpen]);

  // Persist launch flags (hardware accel / smooth scrolling) for next start.
  useEffect(() => {
    window.vastra?.flags?.set?.({ hardwareAccel: hwAccel !== false, smoothScroll: smoothScroll !== false });
  }, [hwAccel, smoothScroll]);

  // Push privacy settings (blocking + DNT + site-permission defaults) to main.
  useEffect(() => {
    window.vastra?.privacy?.apply?.({
      doNotTrack: !!doNotTrack,
      httpsOnly: !!httpsOnly,
      blockAds: !!blockAds,
      blockTrackers: !!blockTrackers,
      perms: { camera: camDefault, mic: micDefault, location: locDefault, notifications: notifDefault },
      customUserAgents,
    });
  }, [doNotTrack, httpsOnly, blockAds, blockTrackers, camDefault, micDefault, locDefault, notifDefault, customUserAgents]);

  // Push agent API settings (enabled, port, token) to main.
  useEffect(() => {
    window.vastra?.agent?.configure?.({
      enabled: !!agentApiEnabled,
      port: Number(agentApiPort) || 9090,
      token: agentApiToken || '',
    });
  }, [agentApiEnabled, agentApiPort, agentApiToken]);

  // Helix's on-page surfaces (selection toolbar, live action overlay).
  useEffect(() => {
    window.vastra?.helix?.setPagePrefs?.({
      selectionToolbar: helixSelectionToolbar !== false,
      liveOverlay: helixLiveOverlay !== false,
    });
  }, [helixSelectionToolbar, helixLiveOverlay]);

  // "Explain / Summarise / Reply" from a page selection or the right-click
  // menu. Handled here so it works even while the Helix panel is closed.
  // Routed to AI Place (your own ChatGPT/Gemini/…) or Helix, per Settings.
  useEffect(() => window.vastra?.helix?.onAsk?.((payload) => {
    if (!payload?.text) return;
    askSelection({ action: payload.action, text: payload.text, url: payload.url, title: payload.title });
  }), []);
  // "Summarise this page with AI" from a page's right-click menu.
  useEffect(() => window.vastra?.ai?.onPageAction?.(({ id, action }) => {
    const store = useTabStore.getState();
    if (id && store.activeId !== id && store.tabs.some((t) => t.id === id)) store.setActive(id);
    askAboutPage(action || 'summarize');
  }), []);

  // Live privacy counters (real blocked-request totals) from main.
  useEffect(() => {
    if (!window.vastra?.privacy?.onCounters) return;
    return window.vastra.privacy.onCounters((c) => usePrivacyStore.getState().setCounters(c));
  }, []);

  // Track total active "Used time". Accumulate only while the window is
  // visible, in small ticks, so it reflects real usage (not time the app sat
  // hidden/minimized). Never reset here — only the Settings button resets it.
  useEffect(() => {
    const TICK = 15000; // 15s
    let last = Date.now();
    const flush = () => {
      const now = Date.now();
      if (document.visibilityState === 'visible') {
        const delta = now - last;
        // Guard against sleep/clock jumps — ignore gaps larger than ~2 ticks.
        if (delta > 0 && delta < TICK * 2) useUsageStore.getState().addMs(delta);
      }
      last = now;
    };
    const id = setInterval(flush, TICK);
    const onVis = () => { flush(); last = Date.now(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', flush);
    return () => { flush(); clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('beforeunload', flush); };
  }, []);

  // Apply the VPN/proxy config to the engine on boot. Honors "connect on
  // start": if that's on AND the VPN was enabled, route immediately; otherwise
  // we send enabled:false so the engine stays on a direct connection.
  useEffect(() => {
    if (!window.vastra?.vpn?.apply) return;
    const vpn = useVpnStore.getState();
    const shouldConnect = vpn.enabled && vpn.connectOnStart;
    window.vastra.vpn.apply({
      enabled: shouldConnect,
      connectOnStart: vpn.connectOnStart,
      bypassSearch: vpn.bypassSearch,
      bypassIntranet: vpn.bypassIntranet,
      bypassRules: vpn.bypassRules,
    }).then((r) => {
      // If the VPN can't actually connect (no server yet), don't leave a
      // stale "enabled" flag implying protection.
      if (r && r.connected === false && vpn.enabled && !r.serverConfigured) {
        useVpnStore.getState().setKey('enabled', false);
      }
    }).catch(() => {});
  }, []);

  // Push workspaces proxy configs to Electron on boot
  useEffect(() => {
    const list = useWorkspaceStore.getState().workspaces;
    window.vastra?.workspaces?.configureProxies?.(list);
  }, []);

  // Global hotkeys still handled by ShortcutsProvider below; we keep the
  // Escape close-overlays helper here because it's tied to UI store state.
  useHotkeys({
    'escape': () => {
      setProfile(false);
      useUIStore.getState().setCommandPalette(false);
      useUIStore.getState().setNotifications(false);
    },
  });

  // Reflect the active tab in the window title, the way every other browser
  // does. Without this every Vastra window is an identical "Vastra" entry in
  // Alt-Tab and the taskbar, and screen readers announce nothing useful when
  // the window gains focus. Main lets this through untouched unless the user
  // gave the window a custom name, which keeps taking precedence.
  useEffect(() => {
    const tabTitle = (activeTab?.title || '').trim();
    const next = tabTitle && tabTitle !== 'Vastra' ? `${tabTitle} — Vastra` : 'Vastra';
    if (document.title !== next) document.title = next;
  }, [activeTab?.title, activeTab?.id]);

  // Announce tab and page changes to assistive technology. A sighted user sees
  // the viewport swap instantly; without a live region a screen-reader user
  // gets no signal that the page changed at all.
  const [routeAnnouncement, setRouteAnnouncement] = useState('');
  const showProfileSetup = useUIStore((s) => s.showProfileSetup);
  // First run only. People upgrading from an earlier Vastra already have
  // history, so they skip straight to their tabs.
  const [showWelcome, setShowWelcome] = useState(() => {
    if (IS_DETACHED || hasSeenWelcome()) return false;
    if (useHistoryStore.getState().entries.length > 0) {
      try { localStorage.setItem(WELCOME_KEY, '1'); } catch {}
      return false;
    }
    return true;
  });
  useEffect(() => {
    if (!activeTab) return undefined;
    const label = (activeTab.title || '').trim() || 'Untitled page';
    // Defer slightly so the announcement lands after the DOM settles, which is
    // what makes screen readers read it rather than drop it.
    const id = setTimeout(() => setRouteAnnouncement(`${label} — ${activeTab.loading ? 'loading' : 'ready'}`), 120);
    return () => clearTimeout(id);
  }, [activeTab?.id, activeTab?.title, activeTab?.loading]);

  // Watch system color scheme when mode === 'system'
  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => applyTheme();
    m.addEventListener?.('change', fn);
    return () => m.removeEventListener?.('change', fn);
  }, []);

  const Page = activeTab?.kind === 'page' ? (PAGE_MAP[activeTab.page] || HomePage) : null;

  return (
    <MotionConfig reducedMotion={reducedMotion}>
    <ShortcutsProvider>
      <BrowserShell>
        {!showWelcome && <DefaultBrowserPrompt />}
        {Page && (
          <Suspense fallback={<div className="grid h-full place-items-center bg-app text-[12px] text-ink-soft">Loading page…</div>}>
            <Page tab={activeTab} />
          </Suspense>
        )}
      </BrowserShell>

      <CommandPalette />
      <NotificationCenter />
      <ProfileDropdown />
      <CompareDialog />
      <WhatsNewSheet />
      <ShareSpaceDialog />
      <DownloadsPopup />
      <DownloadFlyAnimation />
      <ToastHost />
      <HelixPairingDialog />
      <Splash />
      {showWelcome && startupReady && <WelcomeFlow onDone={() => setShowWelcome(false)} />}
      {showProfileSetup && !showWelcome && <ProfileSetup onClose={() => useUIStore.getState().setProfileSetup(false)} />}
      {/* Off-screen live region: the only way a screen-reader user learns that
          the active tab or page changed. Visually hidden, never focusable. */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}
      >
        {routeAnnouncement}
      </div>
    </ShortcutsProvider>
    </MotionConfig>
  );
}
