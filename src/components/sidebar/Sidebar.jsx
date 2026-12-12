import React, { useEffect, useRef } from 'react';
import { motion, Reorder, useReducedMotion } from 'framer-motion';
import {
  Home, Search, Sparkles, Pin, Volume2, VolumeX, PanelLeftClose, PanelLeftOpen, ChevronDown,
  PanelTop, Plus, Moon, Columns2,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useTabStore } from '@/store/tabStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useSessionStore } from '@/store/sessionStore';
import { useThemeStore } from '@/store/themeStore';
import { Avatar } from '../ui/Avatar';
import { Tooltip } from '../ui/Tooltip';
import { Favicon } from '../ui/Favicon';
import { Glyph } from '../ui/Glyph';
import { AppIcon } from '../ui/AppIcon';
import { PageIcon } from '../ui/PageIcon';
import { cn } from '@/utils/cn';
import { AppsPanel } from './AppsPanel';
import { SidebarMenu } from './SidebarMenu';
import { EssentialsGrid, SpaceHeader, SidebarBottomBar, CompactSpaces } from './ZenParts';
import { BookmarksBar } from '../topbar/BookmarksBar';
import { TabContextMenu } from '../overlays/TabContextMenu';
import { TabHoverCard, useTabHover } from './TabHoverCard';

// Minimalization: only Home lives in the sidebar as a primary entry. Every
// other destination (Tabs, Bookmarks, Downloads, History, Extensions, Notes,
// Workspaces, Settings) now lives in the top-left More menu. Search was
// removed (the address bar / Ctrl+K already cover it).
const NAV = [
  { key: 'home', label: 'Home', icon: Home },
];

export function Sidebar() {
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const sidebarWidth = useUIStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUIStore((s) => s.setSidebarWidth);
  const toggle = useUIStore((s) => s.toggleSidebar);
  const setRoute = useUIStore((s) => s.setSidebarRoute);
  const setProfile = useUIStore((s) => s.toggleProfile);
  const toggleCmd = useUIStore((s) => s.toggleCommandPalette);
  const openNewTab = useTabStore((s) => s.openNewTab);

  const activeWs = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const sessionUser = useSessionStore((s) => s.user);
  const guestId = useSessionStore((s) => s.guestId);
  const profile = useSessionStore((s) => s.profile);
  // Nobody signed in and no name chosen yet: invite them to set up.
  const isGuest = !sessionUser && (!profile?.name || profile.name === 'Guest');
  const allTabs = useTabStore((s) => s.tabs);
  const groups = useTabStore((s) => s.groups);
  const activeTabId = useTabStore((s) => s.activeId);
  const tabs = React.useMemo(
    () => allTabs.filter((t) => {
      if (t.glance || t.workspaceId !== activeWs?.id) return false;
      const group = groups.find((item) => item.id === t.groupId);
      return !group?.collapsed || t.id === activeTabId;
    }),
    [allTabs, activeWs?.id, groups, activeTabId]
  );
  // Home is shown as its own row above the list, so leave it out here.
  const listTabs = React.useMemo(() => tabs.filter((t) => !(t.kind === 'page' && t.page === 'home')), [tabs]);
  const pinnedTabs = React.useMemo(() => listTabs.filter((t) => t.pinned), [listTabs]);
  const normalTabs = React.useMemo(() => listTabs.filter((t) => !t.pinned), [listTabs]);
  const splitIds = useTabStore((s) => s.split.ids);
  const addToSplit = useTabStore((s) => s.addToSplit);
  const [dragTarget, setDragTarget] = React.useState(null); // { id, kind: 'split' | 'window' }
  const tabHover = useTabHover();
  const hoverHandlers = { onEnter: tabHover.onEnter, onLeave: tabHover.onLeave };
  const openPage = useTabStore((s) => s.openPage);
  const setActive = useTabStore((s) => s.setActive);
  const closeTab = useTabStore((s) => s.close);
  const reorderTabs = useTabStore((s) => s.reorder);
  const toggleMute = useTabStore((s) => s.toggleMute);
  const toggleGroup = useTabStore((s) => s.toggleGroup);
  const deleteGroup = useTabStore((s) => s.deleteGroup);
  const tabsPosition = usePrefsStore((s) => s.tabsPosition);
  const showFavicons = usePrefsStore((s) => s.showFavicons);
  // Tabs live in the sidebar list unless the user chose "Top" only.
  const showTabList = tabsPosition !== 'top';
  const resizeCleanupRef = useRef(null);
  const tabListRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const animationsEnabled = useThemeStore((s) => s.animations !== false);
  const reduceMotionSetting = useThemeStore((s) => !!s.reduceMotion);
  const [tabContext, setTabContext] = React.useState(null);
  const [resizing, setResizing] = React.useState(false);
  const [detachingId, setDetachingId] = React.useState(null);
  const motionDisabled = prefersReducedMotion || reduceMotionSetting || !animationsEnabled;

  useEffect(() => () => resizeCleanupRef.current?.(), []);

  const beginResize = (event) => {
    if (collapsed) return;
    event.preventDefault();
    setResizing(true);
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    const onMove = (e) => setSidebarWidth(startWidth + e.clientX - startX);
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      resizeCleanupRef.current = null;
      setResizing(false);
    };
    resizeCleanupRef.current?.();
    resizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup, { once: true });
  };

  const reorderSidebarTabs = (newOrder) => {
    // reorder() keeps tabs not in the list (other spaces, Home) after them.
    reorderTabs(newOrder.map((tab) => tab.id));
  };

  // Where would this tab land if released now?
  //  - over the page → split view with the current tab (web tabs only)
  //  - outside the window → a new window
  const dropKindFor = (event, info, tab) => {
    const x = Number.isFinite(event?.clientX) ? event.clientX : info?.point?.x;
    const y = Number.isFinite(event?.clientY) ? event.clientY : info?.point?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return 'window';
    const list = tabListRef.current?.getBoundingClientRect();
    if (list && x <= list.right + 44) return null;
    const main = document.querySelector('main')?.getBoundingClientRect();
    if (main && x >= main.left && x <= main.right && y >= main.top && y <= main.bottom) {
      const active = useTabStore.getState().tabs.find((t) => t.id === useTabStore.getState().activeId);
      return tab.kind === 'web' && active?.kind === 'web' && active.id !== tab.id ? 'split' : 'window';
    }
    return null;
  };

  const detachSidebarTab = async (tab) => {
    if (!tab || detachingId || !window.vastra?.window?.detachTab) return false;
    setDetachingId(tab.id);
    try {
      const detached = await window.vastra.window.detachTab({
        kind: tab.kind,
        url: tab.url,
        page: tab.page,
        title: tab.title,
        workspaceId: tab.workspaceId,
        incognito: !!tab.incognito,
      });
      // Never lose the source tab if IPC fails or the new window cannot open.
      if (detached === true) closeTab(tab.id);
      return detached === true;
    } catch {
      return false;
    } finally {
      setDetachingId(null);
    }
  };

  // Highlight the nav item that matches the ACTIVE TAB's page — not a manually
  // stored route. This auto-fixes the stale-highlight glitch: close Settings
  // and the highlight follows wherever you land; a web tab or New Tab leaves
  // nothing highlighted; Home highlights Home.
  const activeTab = allTabs.find((t) => t.id === activeTabId);
  const currentPage = activeTab && activeTab.kind === 'page' && activeTab.page !== 'newtab'
    ? activeTab.page
    : null;

  const handleNav = (key) => {
    setRoute(key);
    if (key === 'search') {
      toggleCmd();
      return;
    }
    if (['home','bookmarks','downloads','history','extensions','notes','workspaces','settings','tabs'].includes(key)) {
      openPage(key, activeWs?.id, NAV.find((n) => n.key === key)?.label);
    }
  };

  return (
    <motion.aside
      animate={{ width: collapsed ? 64 : sidebarWidth }}
      transition={motionDisabled || resizing
        ? { duration: 0 }
        : { type: 'spring', stiffness: 390, damping: 36, mass: 0.72 }}
      className="relative z-10 flex h-full shrink-0 bg-frame"
    >
      {/* Clip wrapper keeps collapsed navigation from leaving invisible
          clickable hitboxes over the page. */}
      <div className="flex h-full w-full overflow-hidden">
      {/* Expanded → Zen-style space switcher lives inside the nav column (no
          separate icon rail). Collapsed → a single clean Mac/Arc-style icon
          rail (workspace rail folds away too). */}
      {collapsed && (
        <div className="flex h-full w-full flex-col items-center gap-1 px-2 pb-2">
          <div className="drag-region flex h-11 w-full shrink-0 items-center justify-center">
            <Tooltip label="Expand sidebar (Ctrl+B)" side="right">
              <motion.button
                type="button"
                onClick={toggle}
                whileHover={motionDisabled ? undefined : { scale: 1.06 }}
                whileTap={motionDisabled ? undefined : { scale: 0.94 }}
                aria-label="Expand sidebar"
                className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
              >
                <PanelLeftOpen size={15} strokeWidth={1.75} />
              </motion.button>
            </Tooltip>
          </div>
          <AppIcon size={26} className="mb-1 mt-0.5 shrink-0" />
          <nav className="flex flex-col items-center gap-1">
            {NAV.map(({ key, label, icon: Icon }) => {
              const active = currentPage === key;
              return (
                <Tooltip key={key} label={label} side="right">
                  <button
                    onClick={() => handleNav(key)}
                    className={cn(
                      'grid h-9 w-9 place-items-center rounded-xl transition-colors',
                      active
                        ? 'bg-card text-accent shadow-[inset_0_0_0_1px_rgb(var(--border))]'
                        : 'text-ink-soft hover:bg-muted/70 hover:text-ink'
                    )}
                    aria-label={label}
                  >
                    <Icon size={17} />
                  </button>
                </Tooltip>
              );
            })}
            {/* Full browser menu, as a popover to the right of the rail */}
            <SidebarMenu placement="right" className="h-9 w-9 rounded-xl" />
          </nav>
          {/* Apps (Opera-GX style) */}
          <div className="my-1 h-px w-7 bg-border/60" />
          <div className="flex-1 overflow-y-auto"><AppsPanel compact /></div>
          <CompactSpaces />
          <Tooltip label={isGuest ? 'Set up your profile' : (profile?.name || sessionUser?.name)} side="right">
            <button onClick={() => (isGuest ? useUIStore.getState().setProfileSetup(true) : setProfile('sidebar'))} className="mt-auto" aria-label="Profile">
              <Avatar name={profile?.name || sessionUser?.name || 'Guest'} src={profile?.avatar || sessionUser?.avatar} size={sessionUser?.plan ? 26 : 32} className={sessionUser?.plan ? '' : 'rounded-xl'} plan={sessionUser?.plan} />
            </button>
          </Tooltip>
        </div>
      )}

      {/* The nav column only renders when expanded. */}
      {!collapsed && (
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <header className="drag-region flex h-11 shrink-0 items-center justify-between px-3">
          <div className="flex min-w-0 items-center gap-2">
            <AppIcon size={20} className="shrink-0" />
            <span className="font-serif-display truncate text-[17px] leading-none tracking-[-0.01em] text-ink">Vastra</span>
          </div>
          <div className="flex items-center gap-0.5">
          <Tooltip label="Top tabs, like Chrome (Ctrl+Shift+E)" side="bottom">
            <button
              type="button"
              onClick={() => usePrefsStore.getState().toggleTabsPosition()}
              aria-label="Switch to top tabs"
              className="no-drag grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
            >
              <PanelTop size={15} strokeWidth={1.75} />
            </button>
          </Tooltip>
          <Tooltip label="Collapse sidebar (Ctrl+B)" side="bottom">
            <motion.button
              type="button"
              onClick={toggle}
              whileHover={motionDisabled ? undefined : { scale: 1.06 }}
              whileTap={motionDisabled ? undefined : { scale: 0.94 }}
              aria-label="Collapse sidebar"
              className="no-drag grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
            >
              <PanelLeftClose size={15} strokeWidth={1.75} />
            </motion.button>
          </Tooltip>
          </div>
        </header>

        {/* Zen-style layout: Essentials grid → space title → Home + New Tab
            → tab list → bottom bar. Everything else lives in the Menu
            popover (bottom-left) or the toolbar. */}
        <EssentialsGrid />

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
          <SpaceHeader />

          {/* Zen-style pinned tabs: they belong to this space and sit above
              the divider. Unpin from the right-click menu. */}
          {showTabList && pinnedTabs.length > 0 && (
            <ul className="mb-1 space-y-0.5 px-2">
              {pinnedTabs.map((t) => (
                <li key={t.id}>
                  <TabRow
                    tab={t}
                    active={t.id === activeTabId}
                    inSplit={splitIds.includes(t.id)}
                    showFavicons={showFavicons}
                    onSelect={() => setActive(t.id)}
                    onClose={null}
                    onToggleMute={() => toggleMute(t.id)}
                    onContext={(point) => setTabContext({ tab: t, point })}
                    hoverHandlers={hoverHandlers}
                  />
                </li>
              ))}
            </ul>
          )}

          {/* Zen-style: in Side tabs mode, bookmarks sit above the tab list. */}
          {showTabList && <BookmarksBar placement="side" />}

          <div className="px-2">
            <ul className="space-y-0.5">
              {NAV.map(({ key, label, icon: Icon }) => {
                const active = currentPage === key;
                return (
                  <li key={key}>
                    <button
                      onClick={() => handleNav(key)}
                      className={cn(
                        'group flex h-8 w-full items-center gap-2.5 rounded-lg border px-2 text-[12.5px] transition-colors',
                        active
                          ? 'border-border/60 bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                          : 'border-transparent text-ink-soft hover:bg-muted/65 hover:text-ink'
                      )}
                    >
                      <Icon size={15} className={cn(active ? 'text-accent' : 'text-ink-soft group-hover:text-ink')} />
                      <span className="truncate">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mx-1 my-2 h-px bg-border/50" />
            <button
              type="button"
              onClick={() => openNewTab(activeWs?.id)}
              className="group flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[12.5px] text-ink-soft transition-colors hover:bg-muted/65 hover:text-ink"
            >
              <Plus size={15} />
              <span className="truncate">New Tab</span>
              <span className="ml-auto text-[10px] text-ink-soft/60 opacity-0 transition-opacity group-hover:opacity-100">Ctrl+T</span>
            </button>
          </div>

          {/* Tabs list inside the active space (Home and pinned are above). */}
          {showTabList && normalTabs.length > 0 && (
            <div className="mt-0.5 px-2">
              <Reorder.Group
                ref={tabListRef}
                as="ul"
                axis="y"
                values={normalTabs}
                onReorder={reorderSidebarTabs}
                className="space-y-0.5"
              >
                {normalTabs.map((t, index) => {
                  const dropTarget = dragTarget?.id === t.id ? dragTarget.kind : null;
                  const detaching = detachingId === t.id;
                  const showHeader = t.groupId && (index === 0 || normalTabs[index - 1].groupId !== t.groupId);
                  const group = t.groupId ? groups.find((g) => g.id === t.groupId) : null;
                  return (
                    <React.Fragment key={t.id}>
                      {showHeader && group && (
                        <li className="mt-2.5 mb-1 px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold select-none group/folder bg-card/45 border border-border/40 rounded-xl">
                          <button
                            type="button"
                            onClick={() => toggleGroup(group.id)}
                            className="flex items-center gap-2 text-ink-soft hover:text-ink text-left min-w-0 flex-1 animate-fadeIn"
                          >
                            <ChevronDown
                              size={12}
                              className={cn("transition-transform shrink-0", group.collapsed && "-rotate-90")}
                            />
                            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: group.color }} />
                            <span className="truncate">{group.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteGroup(group.id)}
                            className="opacity-0 group-hover/folder:opacity-100 text-[10px] text-rose-500 hover:text-rose-600 transition-opacity px-1"
                          >
                            Ungroup
                          </button>
                        </li>
                      )}
                      <Reorder.Item
                        value={t}
                        as="li"
                        dragElastic={0.08}
                        whileDrag={motionDisabled ? undefined : {
                          scale: dropTarget ? 0.98 : 1.018,
                          zIndex: 30,
                          boxShadow: '0 14px 34px rgb(0 0 0 / 0.20)',
                        }}
                        transition={motionDisabled ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
                        onDragStart={() => hoverHandlers.onLeave()}
                        onDrag={(event, info) => {
                          const kind = dropKindFor(event, info, t);
                          setDragTarget(kind ? { id: t.id, kind } : null);
                        }}
                        onDragEnd={(event, info) => {
                          const kind = dropKindFor(event, info, t);
                          setDragTarget(null);
                          if (kind === 'split') addToSplit(t.id);
                          else if (kind === 'window') void detachSidebarTab(t);
                        }}
                        className="relative cursor-grab active:cursor-grabbing"
                      >
                        <TabRow
                          tab={t}
                          active={t.id === activeTabId}
                          inSplit={splitIds.includes(t.id)}
                          showFavicons={showFavicons}
                          group={group}
                          dropTarget={dropTarget}
                          detaching={detaching}
                          onSelect={() => setActive(t.id)}
                          onClose={() => closeTab(t.id)}
                          onToggleMute={() => toggleMute(t.id)}
                          onContext={(point) => setTabContext({ tab: t, point })}
                          hoverHandlers={hoverHandlers}
                        />
                      </Reorder.Item>
                    </React.Fragment>
                  );
                })}
              </Reorder.Group>
            </div>
          )}
        </div>

        <div className="border-t border-border/40">
          <SidebarBottomBar />
        </div>
      </div>
      )}
      </div>

      {/* One-pixel resize affordance; the collapse control lives in the header. */}
      {!collapsed && (
        <div
          role="separator"
          aria-label="Resize sidebar"
          aria-orientation="vertical"
          onPointerDown={beginResize}
          className="no-drag absolute inset-y-0 right-0 z-10 w-1 cursor-col-resize transition-colors hover:bg-accent/35"
        />
      )}

      <TabContextMenu tab={tabContext?.tab} point={tabContext?.point} onClose={() => setTabContext(null)} />
      <TabHoverCard hover={tabHover.hover} />
    </motion.aside>
  );
}

// One tab row in the sidebar (pinned list and normal list share it).
function TabRow({
  tab: t, active, inSplit, showFavicons, group, dropTarget, detaching,
  onSelect, onClose, onToggleMute, onContext, hoverHandlers,
}) {
  const rowRef = React.useRef(null);
  return (
    <div
      ref={rowRef}
      onMouseEnter={() => hoverHandlers.onEnter(t, rowRef.current)}
      onMouseLeave={hoverHandlers.onLeave}
      onPointerDown={hoverHandlers.onLeave}
      onContextMenu={(event) => { event.preventDefault(); hoverHandlers.onLeave(); onContext({ x: event.clientX, y: event.clientY }); }}
      className={cn(
        'group relative flex h-8 items-center gap-2 rounded-lg border px-2 text-[12.5px] transition-[background-color,border-color,opacity,transform,box-shadow]',
        active ? 'border-border/60 bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)]' : 'border-transparent text-ink-soft hover:bg-muted/65 hover:text-ink',
        dropTarget && 'border-accent/50 bg-accent-soft/55 text-ink ring-2 ring-accent/20',
        detaching && 'pointer-events-none opacity-55',
        t.groupId && 'ml-3 border-l-[3px]'
      )}
      style={t.groupId && group ? { borderLeftColor: group.color } : undefined}
    >
      <button onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {!showFavicons ? null
          : t.kind === 'page'
            ? <PageIcon page={t.page} size={15} />
            : <span className={cn('inline-flex shrink-0', t.asleep && 'opacity-45 grayscale')}><Favicon url={t.url} src={t.favicon} size={15} /></span>}
        <span className={cn('truncate', t.asleep && !active && 'text-ink-soft/70')}>{t.title || 'New Tab'}</span>
      </button>
      {dropTarget && (
        <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-[9.5px] font-semibold text-accent-fg">
          {dropTarget === 'split' ? 'Split view' : 'New window'}
        </span>
      )}
      {!dropTarget && inSplit && <Columns2 size={11} className="shrink-0 text-accent/80" aria-label="In split view" />}
      {!dropTarget && t.asleep && <Moon size={11} className="shrink-0 text-ink-soft/55 group-hover:hidden" aria-label="Asleep" />}
      {t.kind === 'web' && (t.audible || t.muted) && (
        <button type="button" onPointerDownCapture={(event) => event.stopPropagation()} onClick={onToggleMute} aria-label={t.muted ? 'Unmute tab' : 'Mute tab'} className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
          {t.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
        </button>
      )}
      {onClose && (
        <button
          type="button"
          onPointerDownCapture={(event) => event.stopPropagation()}
          onClick={onClose}
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-lg text-ink-soft opacity-0 transition-all hover:bg-muted hover:text-ink group-hover:opacity-100 group-focus-within:opacity-100"
          aria-label="Close tab"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
