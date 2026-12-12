import { createPortal } from 'react-dom';
import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Pin, PinOff, Volume2, VolumeX, Copy, FolderPlus, X, PanelRightClose, ListX, Columns2, Moon, PictureInPicture2 } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';

export function TabContextMenu({ tab, point, onClose }) {
  const groups = useTabStore((s) => s.groups);
  const pin = useTabStore((s) => s.pin);
  const toggleMute = useTabStore((s) => s.toggleMute);
  const close = useTabStore((s) => s.close);
  const closeOthers = useTabStore((s) => s.closeOthers);
  const closeToRight = useTabStore((s) => s.closeToRight);
  const createGroup = useTabStore((s) => s.createGroup);
  const assignGroup = useTabStore((s) => s.assignGroup);
  const openWeb = useTabStore((s) => s.openWeb);
  const openPage = useTabStore((s) => s.openPage);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const split = useTabStore((s) => s.split);
  const activeTab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const addToSplit = useTabStore((s) => s.addToSplit);
  const removeFromSplit = useTabStore((s) => s.removeFromSplit);
  const sleepTab = useTabStore((s) => s.sleepTab);

  useEffect(() => {
    if (!tab) return undefined;
    setNativeOverlay('tab-context', true);
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      setNativeOverlay('tab-context', false);
    };
  }, [tab, onClose, setNativeOverlay]);

  if (!tab) return null;
  const left = Math.min(point?.x || 12, window.innerWidth - 244);
  const top = Math.min(point?.y || 44, window.innerHeight - 500);
  const run = (fn) => { fn(); onClose(); };
  const duplicate = () => {
    if (tab.kind === 'web') openWeb(tab.url, tab.workspaceId, { incognito: tab.incognito });
    else openPage(tab.page, tab.workspaceId, tab.title);
  };

  // Portal to <body>: menus opened from the sidebar must not be trapped
  // under the page in the sidebar's stacking context.
  return createPortal(
    <>
      <div className="fixed inset-0 z-[109]" onPointerDown={onClose} />
      <motion.div
        role="menu"
        aria-label={`Actions for ${tab.title || 'tab'}`}
        initial={{ opacity: 0, scale: 0.97, y: -3 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ left, top }}
        className="fixed z-[110] w-[232px] overflow-hidden rounded-xl border border-border bg-elevated p-1 shadow-pop"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <MenuItem icon={tab.pinned ? PinOff : Pin} label={tab.pinned ? 'Unpin tab' : 'Pin tab'} onClick={() => run(() => pin(tab.id))} />
        <MenuItem icon={tab.muted ? Volume2 : VolumeX} label={tab.muted ? 'Unmute site' : 'Mute site'} disabled={tab.kind !== 'web'} onClick={() => run(() => toggleMute(tab.id))} />
        <MenuItem icon={Copy} label="Duplicate tab" onClick={() => run(duplicate)} />
        <Divider />
        {split.ids.includes(tab?.id)
          ? <MenuItem icon={Columns2} label="Remove from split view" onClick={() => run(() => removeFromSplit(tab.id))} />
          : (
            <MenuItem
              icon={Columns2}
              label={split.ids.includes(activeTab?.id) ? 'Add to split view' : 'Split with current tab'}
              disabled={tab?.kind !== 'web' || activeTab?.kind !== 'web' || activeTab?.id === tab?.id || split.ids.length >= 4 && split.ids.includes(activeTab?.id)}
              onClick={() => run(() => addToSplit(tab.id))}
            />
          )}
        <MenuItem icon={PictureInPicture2} label="Picture in picture" disabled={tab?.kind !== 'web' || tab?.asleep} onClick={() => run(() => window.vastra?.tabs?.pictureInPicture?.(tab.id))} />
        <MenuItem icon={Moon} label="Put tab to sleep" disabled={tab?.kind !== 'web' || tab?.asleep || tab?.id === activeTab?.id} onClick={() => run(() => sleepTab(tab.id))} />
        <Divider />
        <MenuItem icon={FolderPlus} label="Add to new group" onClick={() => run(() => createGroup(tab.id))} />
        {groups.map((group) => (
          <button
            type="button"
            role="menuitem"
            key={group.id}
            onClick={() => run(() => assignGroup(tab.id, group.id))}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-ink-soft hover:bg-muted hover:text-ink"
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: group.color }} />
            <span className="truncate">{group.name}</span>
          </button>
        ))}
        {tab.groupId && <MenuItem icon={ListX} label="Remove from group" onClick={() => run(() => assignGroup(tab.id, null))} />}
        <Divider />
        <MenuItem icon={PanelRightClose} label="Close tabs to the right" onClick={() => run(() => closeToRight(tab.id))} />
        <MenuItem icon={ListX} label="Close other tabs" onClick={() => run(() => closeOthers(tab.id))} />
        <MenuItem icon={X} label="Close tab" onClick={() => run(() => close(tab.id))} />
      </motion.div>
    </>
  , document.body);
}

function MenuItem({ icon: Icon, label, onClick, disabled }) {
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-40">
      <Icon size={13} />
      <span className="flex-1 truncate">{label}</span>
    </button>
  );
}

function Divider() { return <div className="my-1 h-px bg-border/75" />; }
