import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { TopBar } from '@/components/topbar/TopBar';
import { BookmarksBar } from '@/components/topbar/BookmarksBar';
import { useTabStore } from '@/store/tabStore';
import { usePrefsStore } from '@/store/prefsStore';
import { ViewportHost } from './ViewportHost';
import { FindBar } from '@/components/overlays/FindBar';
import { useUIStore } from '@/store/uiStore';
import { HelixPanel } from '@/components/topbar/HelixPanel';
import { AIPlacePanel } from '@/components/ai/AIPlacePanel';
import { NotesPanel } from '@/components/panels/NotesPanel';
import { DevPanel } from '@/components/panels/DevPanel';
import { ListenBar } from '@/components/panels/ListenBar';

const SPRING = { type: 'spring', stiffness: 420, damping: 38, mass: 0.7 };

export function BrowserShell({ children }) {
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  // In "side" tabs mode the bookmarks bar moves INTO the sidebar (above the
  // tab list, Zen-style); only show the top horizontal bar in "top" mode.
  const tabsPosition = usePrefsStore((s) => s.tabsPosition);
  const compact = usePrefsStore((s) => !!s.compactMode);
  const showFindBar = useUIStore((s) => s.showFindBar);
  const showHelixPanel = useUIStore((s) => s.showHelixPanel);
  const showAIPanel = useUIStore((s) => s.showAIPanel);
  const sidePanel = useUIStore((s) => s.sidePanel);

  const isSide = tabsPosition === 'side';

  if (compact) {
    return (
      <CompactShell isSide={isSide} activeTab={activeTab} showFindBar={showFindBar} showHelixPanel={showHelixPanel} showAIPanel={showAIPanel}>
        {children}
      </CompactShell>
    );
  }

  return (
    <div className={isSide ? 'flex h-screen w-screen overflow-hidden bg-frame text-app' : 'flex h-screen w-screen overflow-hidden bg-app text-app'}>
      {/* Top tabs work like Chrome: no sidebar at all, so the page gets the
          full window width. The sidebar only exists for vertical tabs. */}
      {isSide && <Sidebar />}
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <TopBar />
        {tabsPosition !== 'side' && <BookmarksBar placement="top" />}
        <ListenBar />
        {showFindBar && (
          <div className="relative h-11 shrink-0 border-b border-border bg-surface/95">
            <FindBar />
          </div>
        )}
        <div className={isSide ? 'relative flex min-h-0 flex-1 pb-2 pr-2' : 'relative flex min-h-0 flex-1'}>
          {/* Side-tabs mode (Zen-style): the page is a rounded card inset in
              the window frame. The native web view gets the same radius. */}
          <main className={isSide
            ? 'relative h-full min-h-0 flex-1 overflow-hidden rounded-[10px] border border-border/80 bg-app dark:border-border/50 shadow-[0_1px_3px_rgb(0_0_0/0.10),0_8px_24px_rgb(0_0_0/0.08)]'
            : 'relative h-full min-h-0 flex-1 overflow-hidden'}>
            {/* The renderer shows React content for internal pages; for web tabs
                the Electron WebContentsView is positioned over the viewport. */}
            <ViewportHost activeTab={activeTab} radius={isSide ? 9 : 0}>
              {children}
            </ViewportHost>
          </main>
          {showHelixPanel && <HelixPanel />}
          {showAIPanel && <AIPlacePanel framed={isSide} />}
          {sidePanel === 'notes' && <NotesPanel framed={isSide} />}
          {sidePanel === 'dev' && <DevPanel framed={isSide} />}
        </div>
      </div>
    </div>
  );
}

// Compact mode (Zen-style): the page fills the window inside a thin frame.
// Touch the left edge to slide the sidebar in, the top edge for the toolbar.
// While a panel is out, the live page is frozen as a screenshot (a web view is
// a native surface and would otherwise paint over the panel).
function CompactShell({ isSide, activeTab, showFindBar, showHelixPanel, showAIPanel, children }) {
  const sidePanel = useUIStore((s) => s.sidePanel);
  const reveal = useUIStore((s) => s.compactReveal);
  const setReveal = useUIStore((s) => s.setCompactReveal);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const focusTick = useUIStore((s) => s.focusAddressBarTick);
  const otherOverlays = useUIStore((s) => Object.keys(s.nativeOverlays || {}).some((k) => k !== 'compact')
    || s.showCommandPalette || s.showProfile || s.showNotifications || s.showDownloadsPopup || s.showTabSearch);
  const sidebarWidth = useUIStore((s) => s.sidebarWidth);
  const hideTimer = useRef(null);
  const panelRef = useRef(null);
  const firstTick = useRef(true);

  // Freeze the page while a panel is out.
  useEffect(() => {
    setNativeOverlay('compact', !!reveal);
    return () => setNativeOverlay('compact', false);
  }, [reveal, setNativeOverlay]);

  // Ctrl+L (or anything that focuses the address bar) brings the toolbar out.
  useEffect(() => {
    if (firstTick.current) { firstTick.current = false; return; }
    setReveal('toolbar');
  }, [focusTick, setReveal]);

  // Leaving compact mode / unmounting: nothing stays revealed.
  useEffect(() => () => setReveal(null), [setReveal]);

  const show = (which) => { clearTimeout(hideTimer.current); setReveal(which); };
  const scheduleHide = () => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      const st = useUIStore.getState();
      const busy = Object.keys(st.nativeOverlays || {}).some((k) => k !== 'compact')
        || st.showCommandPalette || st.showProfile || st.showNotifications || st.showDownloadsPopup || st.showTabSearch;
      // Keep the panel while a menu from it is open or you're typing in it.
      if (busy || panelRef.current?.contains(document.activeElement)) return;
      setReveal(null);
    }, 320);
  };
  // A menu opened from the panel just closed: hide once the pointer is gone.
  useEffect(() => {
    if (!otherOverlays && reveal && !panelRef.current?.matches(':hover')) scheduleHide();
  }, [otherOverlays]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-frame text-app">
      {/* Edge hot zones (the thin frame around the page). */}
      <div className="absolute inset-y-0 left-0 z-[45] w-[7px]" onMouseEnter={() => show(isSide ? 'sidebar' : 'toolbar')} aria-hidden="true" />
      <div className="absolute inset-x-0 top-0 z-[45] h-[7px]" onMouseEnter={() => show('toolbar')} aria-hidden="true" />

      {showFindBar && (
        <div className="absolute right-3 top-2 z-40 h-11 w-[420px]">
          <FindBar />
        </div>
      )}

      <div className="absolute inset-[7px] flex">
        <main className="relative h-full min-w-0 flex-1 overflow-hidden rounded-[10px] border border-border/70 bg-app dark:border-border/50 shadow-[0_1px_3px_rgb(0_0_0/0.10),0_8px_24px_rgb(0_0_0/0.08)]">
          <ViewportHost activeTab={activeTab} radius={9}>
            {children}
          </ViewportHost>
        </main>
        {showHelixPanel && <HelixPanel />}
        {showAIPanel && <AIPlacePanel framed />}
        {sidePanel === 'notes' && <NotesPanel framed />}
        {sidePanel === 'dev' && <DevPanel framed />}
      </div>

      {/* Floating sidebar */}
      {isSide && (
        <motion.div
          ref={reveal === 'sidebar' ? panelRef : undefined}
          initial={false}
          animate={{ x: reveal === 'sidebar' ? 0 : -(sidebarWidth + 24), opacity: reveal === 'sidebar' ? 1 : 0 }}
          transition={SPRING}
          onMouseEnter={() => show('sidebar')}
          onMouseLeave={scheduleHide}
          className="absolute bottom-2 left-2 top-2 z-50 flex overflow-hidden rounded-xl border border-border/70 bg-frame shadow-[0_18px_60px_rgba(0,0,0,0.35)]"
          style={{ pointerEvents: reveal === 'sidebar' ? 'auto' : 'none' }}
        >
          <Sidebar />
        </motion.div>
      )}

      {/* Floating toolbar (and tab strip in top-tabs mode) */}
      <motion.div
        ref={reveal === 'toolbar' ? panelRef : undefined}
        initial={false}
        animate={{ y: reveal === 'toolbar' ? 0 : -140, opacity: reveal === 'toolbar' ? 1 : 0 }}
        transition={SPRING}
        onMouseEnter={() => show('toolbar')}
        onMouseLeave={scheduleHide}
        className="absolute left-2 right-2 top-2 z-50 overflow-hidden rounded-xl border border-border/70 bg-frame shadow-[0_18px_60px_rgba(0,0,0,0.35)]"
        style={{ pointerEvents: reveal === 'toolbar' ? 'auto' : 'none' }}
      >
        <TopBar />
        {!isSide && <BookmarksBar placement="top" />}
      </motion.div>
    </div>
  );
}
