import React, { useMemo, useRef, useState } from 'react';
import { Reorder, useReducedMotion } from 'framer-motion';
import { X, Plus, VenetianMask, Volume2, VolumeX, ChevronDown } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useUIStore } from '@/store/uiStore';
import { useThemeStore } from '@/store/themeStore';
import { Favicon } from '../ui/Favicon';
import { PageIcon } from '../ui/PageIcon';
import { TabContextMenu } from '../overlays/TabContextMenu';
import { TabHoverCard, useTabHover } from '../sidebar/TabHoverCard';
import { cn } from '@/utils/cn';

export function TabStrip() {
  const tabHover = useTabHover();
  const activeWs = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const allTabs = useTabStore((s) => s.tabs);
  const groups = useTabStore((s) => s.groups);
  const activeId = useTabStore((s) => s.activeId);
  const tabs = useMemo(() => {
    const current = allTabs.filter((tab) => {
      if (tab.glance || tab.workspaceId !== activeWs?.id) return false;
      const group = groups.find((item) => item.id === tab.groupId);
      return !group?.collapsed || tab.id === activeId;
    });
    return [...current.filter((tab) => tab.pinned), ...current.filter((tab) => !tab.pinned)];
  }, [allTabs, activeWs?.id, groups, activeId]);
  const setActive = useTabStore((s) => s.setActive);
  const close = useTabStore((s) => s.close);
  const reorder = useTabStore((s) => s.reorder);
  const toggleMute = useTabStore((s) => s.toggleMute);
  const openNewTab = useTabStore((s) => s.openNewTab);
  const toggleTabSearch = useUIStore((s) => s.toggleTabSearch);
  const showFavicons = usePrefsStore((s) => s.showFavicons);
  const closeButton = usePrefsStore((s) => s.closeButton);
  const stripRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const animationsEnabled = useThemeStore((s) => s.animations !== false);
  const reduceMotionSetting = useThemeStore((s) => !!s.reduceMotion);
  const [context, setContext] = useState(null);
  const [tearOffReadyId, setTearOffReadyId] = useState(null);
  const [detachingId, setDetachingId] = useState(null);
  const motionDisabled = prefersReducedMotion || reduceMotionSetting || !animationsEnabled;

  const handleReorder = (newOrder) => reorder(newOrder.map((tab) => tab.id));
  const pointerIsOutsideStrip = (event, info) => {
    const rect = stripRef.current?.getBoundingClientRect();
    if (!rect) return false;
    const pointerX = Number.isFinite(event?.clientX) ? event.clientX : info?.point?.x;
    const pointerY = Number.isFinite(event?.clientY) ? event.clientY : info?.point?.y;
    if (!Number.isFinite(pointerX) || !Number.isFinite(pointerY)) return false;
    return pointerY > rect.bottom + 48
      || pointerY < rect.top - 48
      || pointerX > rect.right + 52
      || pointerX < rect.left - 52;
  };
  const detach = async (tab) => {
    if (!tab || detachingId || !window.vastra?.window?.detachTab) return false;
    setDetachingId(tab.id);
    try {
      const detached = await window.vastra.window.detachTab({
        kind: tab.kind, url: tab.url, page: tab.page, title: tab.title, workspaceId: tab.workspaceId,
        incognito: !!tab.incognito,
      });
      // Keep the local tab unless the main process confirms the new window.
      if (detached === true) close(tab.id);
      return detached === true;
    } catch {
      return false;
    } finally {
      setDetachingId(null);
    }
  };

  // Arrow keys move between tabs the way a real tab strip does, and Home/End
  // jump to the ends. Combined with the roving tabIndex below, Tab enters the
  // strip once and the arrows take over from there, instead of forcing the
  // user to Tab through every open tab to reach the toolbar.
  const onTabKeyDown = (event, index) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    let target = null;
    if (delta) target = tabs[(index + delta + tabs.length) % tabs.length];
    else if (event.key === 'Home') target = tabs[0];
    else if (event.key === 'End') target = tabs[tabs.length - 1];
    if (!target) return;
    event.preventDefault();
    setActive(target.id);
    // Move real focus too, so the next arrow press continues from here.
    stripRef.current?.querySelector(`[data-tab-id="${target.id}"]`)?.focus();
  };

  return (
    <>
      <Reorder.Group
        ref={stripRef}
        as="div"
        axis="x"
        values={tabs}
        onReorder={handleReorder}
        role="tablist"
        aria-label="Open tabs"
        aria-orientation="horizontal"
        className="drag-region v-no-scrollbar flex h-11 items-center gap-1 overflow-x-auto px-2"
      >
        {tabs.map((tab, tabIndex) => {
          const active = tab.id === activeId;
          const group = groups.find((item) => item.id === tab.groupId);
          const tearOffReady = tearOffReadyId === tab.id;
          const detaching = detachingId === tab.id;
          return (
            <Reorder.Item
              key={tab.id}
              value={tab}
              as="div"
              dragElastic={0.08}
              whileDrag={motionDisabled ? undefined : {
                scale: tearOffReady ? 0.975 : 1.025,
                zIndex: 20,
                boxShadow: '0 14px 32px rgb(0 0 0 / 0.22)',
              }}
              transition={motionDisabled ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 38 }}
              onDrag={(event, info) => {
                const outside = pointerIsOutsideStrip(event, info);
                setTearOffReadyId(outside ? tab.id : null);
              }}
              onDragEnd={(event, info) => {
                const outside = pointerIsOutsideStrip(event, info);
                setTearOffReadyId(null);
                if (outside) void detach(tab);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setContext({ tab, point: { x: event.clientX, y: event.clientY } });
              }}
              onAuxClick={(event) => { if (event.button === 1) close(tab.id); }}
              style={group ? { boxShadow: `inset 0 -2px 0 ${group.color}` } : undefined}
              className={cn(
                'no-drag group relative flex h-8 shrink-0 cursor-grab select-none items-center gap-2 rounded-lg border text-[12.5px] transition-[background-color,border-color,color,opacity,transform,box-shadow] active:cursor-grabbing',
                tab.pinned ? 'w-9 justify-center px-2' : 'min-w-[120px] max-w-[220px] px-2.5',
                active ? 'border-border/60 bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.07),0_4px_12px_-6px_rgb(0_0_0/0.12)]' : 'border-transparent text-ink-soft hover:bg-surface/55 hover:text-ink',
                tearOffReady && 'border-accent/55 bg-accent-soft/70 text-ink ring-2 ring-inset ring-accent/20',
                detaching && 'pointer-events-none opacity-50'
              )}
              onMouseEnter={(event) => tabHover.onEnter(tab, event.currentTarget)}
              onMouseLeave={tabHover.onLeave}
              onPointerDown={tabHover.onLeave}
            >
              <button
                type="button"
                role="tab"
                data-tab-id={tab.id}
                aria-selected={active}
                // Roving tabIndex: only the selected tab is in the Tab order.
                tabIndex={active ? 0 : -1}
                // Pinned tabs render no text at all, so without this they reach
                // screen readers as an unnamed button.
                aria-label={`${tab.title || 'New Tab'}${tab.loading ? ', loading' : ''}${tab.pinned ? ', pinned' : ''}`}
                onKeyDown={(event) => onTabKeyDown(event, tabIndex)}
                onClick={() => setActive(tab.id)}
                className={cn('flex min-w-0 items-center gap-2', tab.pinned ? 'justify-center' : 'flex-1')}
              >
                {tab.loading ? (
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent/45 border-t-accent" />
                ) : tab.incognito ? (
                  <VenetianMask size={14} className="text-ink-soft" />
                ) : !showFavicons ? null : tab.kind === 'page' ? (
                  <PageIcon page={tab.page} size={14} />
                ) : (
                  <span className={cn('inline-flex', tab.asleep && 'opacity-45 grayscale')}><Favicon url={tab.url} src={tab.favicon} size={14} /></span>
                )}
                {!tab.pinned && <span className={cn('truncate', tab.asleep && !active && 'text-ink-soft/70')}>{tab.title || 'New Tab'}</span>}
              </button>

              {!tab.pinned && tab.kind === 'web' && (tab.audible || tab.muted) && (
                <button type="button" aria-label={tab.muted ? 'Unmute tab' : 'Mute tab'} title={tab.muted ? 'Unmute tab' : 'Mute tab'}
                  onPointerDownCapture={(event) => event.stopPropagation()} onClick={() => toggleMute(tab.id)}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-md hover:bg-muted">
                  {tab.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
              )}

              {!tab.pinned && (
                <button
                  type="button"
                  onPointerDownCapture={(event) => event.stopPropagation()}
                  onClick={() => close(tab.id)}
                  className={cn(
                    'grid h-4 w-4 shrink-0 place-items-center rounded-full text-ink-soft transition-all hover:bg-muted hover:text-ink',
                    closeButton === 'always' ? 'opacity-80' : closeButton === 'active'
                      ? (active ? 'opacity-80' : 'pointer-events-none opacity-0')
                      : (active ? 'opacity-80' : 'opacity-0 group-hover:opacity-80')
                  )}
                  aria-label={`Close ${tab.title || 'tab'}`}
                >
                  <X size={11} />
                </button>
              )}
            </Reorder.Item>
          );
        })}

        <button type="button" onClick={() => openNewTab(activeWs?.id)}
          className="no-drag ml-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface/65 hover:text-ink"
          title="New tab (Ctrl+T)" aria-label="New tab">
          <Plus size={14} />
        </button>
        <button type="button" onClick={toggleTabSearch}
          className="no-drag ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface/65 hover:text-ink"
          title="Search tabs" aria-label="Search tabs">
          <ChevronDown size={14} />
        </button>
      </Reorder.Group>

      <TabContextMenu tab={context?.tab} point={context?.point} onClose={() => setContext(null)} />
      <TabHoverCard hover={tabHover.hover} side="below" />
    </>
  );
}
