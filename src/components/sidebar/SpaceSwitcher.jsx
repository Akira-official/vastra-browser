import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, MoreHorizontal, UserPlus, Check, ChevronUp } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useSessionStore } from '@/store/sessionStore';
import { useUIStore } from '@/store/uiStore';
import { Glyph } from '../ui/Glyph';
import { Avatar } from '../ui/Avatar';
import { Tooltip } from '../ui/Tooltip';
import { WorkspaceContextMenu } from '../overlays/WorkspaceContextMenu';
import { SidebarMenu } from './SidebarMenu';
import { cn } from '@/utils/cn';

export const SPACE_TONE = {
  orange: 'text-orange-500',
  rose: 'text-rose-500',
  amber: 'text-amber-500',
  emerald: 'text-emerald-500',
  sky: 'text-sky-500',
  violet: 'text-violet-500',
  slate: 'text-slate-400',
};

export function useOrderedSpaces() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  return React.useMemo(() => {
    const list = (workspaces || []).filter(Boolean);
    return [...list.filter((w) => w.pinned), ...list.filter((w) => !w.pinned)];
  }, [workspaces]);
}

// Bottom bar: menu on the left, the current space as one pill in the middle
// (click to expand every space, scroll over it to flip through them), and
// your profile on the right. The list opens upward inside the sidebar, so
// nothing gets cut off however narrow the sidebar is.
export function SidebarBottomBar() {
  const spaces = useOrderedSpaces();
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setActive = useWorkspaceStore((s) => s.setActive);
  const addWorkspace = useWorkspaceStore((s) => s.addWorkspace);
  const tabs = useTabStore((s) => s.tabs);
  const sessionUser = useSessionStore((s) => s.user);
  const profile = useSessionStore((s) => s.profile);
  const showProfile = useUIStore((s) => s.showProfile);
  const isGuest = !sessionUser && (!profile?.name || profile.name === 'Guest');
  const [menu, setMenu] = useState(null);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const wheelAt = useRef(0);
  const current = spaces.find((w) => w.id === activeId) || spaces[0];

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target) && !e.target.closest?.('[role="menu"][data-space-menu]')) setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const countFor = (id) => tabs.filter((t) => t.workspaceId === id && !t.glance && !t.aiPanel).length;
  const newSpace = () => {
    // Like Zen: create the space and switch straight into it, each with its
    // own color so the window tint tells spaces apart at a glance.
    const palette = ['violet', 'sky', 'emerald', 'rose', 'amber', 'slate', 'orange'];
    const used = new Set(spaces.map((w) => w.color));
    const color = palette.find((c) => !used.has(c)) || palette[spaces.length % palette.length];
    addWorkspace({ name: `Space ${spaces.length + 1}`, color });
    const list = useWorkspaceStore.getState().workspaces;
    const created = list[list.length - 1];
    if (created) setActive(created.id);
    setOpen(false);
  };
  const onWheel = (e) => {
    if (spaces.length < 2 || Date.now() - wheelAt.current < 220) return;
    wheelAt.current = Date.now();
    const i = spaces.findIndex((w) => w.id === activeId);
    const next = spaces[(i + (e.deltaY > 0 ? 1 : -1) + spaces.length) % spaces.length];
    if (next) setActive(next.id);
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.2, 0.7, 0.2, 1] }}
            className="absolute inset-x-2 bottom-full z-30 mb-1 origin-bottom overflow-hidden rounded-xl border border-border bg-elevated p-1 shadow-pop"
            role="menu"
            aria-label="Spaces"
          >
            <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Spaces</span>
              <span className="text-[10.5px] tabular-nums text-ink-soft/80">{spaces.length}</span>
            </div>
            <div className="max-h-[50vh] overflow-y-auto">
              {spaces.map((w) => {
                const active = w.id === activeId;
                return (
                  <div key={w.id} className={cn('group/sp flex items-center gap-1 rounded-lg pr-1', active ? 'bg-muted' : 'hover:bg-muted/60')}>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => { setActive(w.id); setOpen(false); }}
                      onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, workspace: w }); }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left"
                    >
                      <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-md bg-card/80', SPACE_TONE[w.color] || SPACE_TONE.orange)}>
                        <Glyph name={w.glyph || 'sunrise'} size={13} />
                      </span>
                      <span className={cn('min-w-0 flex-1 truncate text-[12.5px] text-ink', active && 'font-semibold')}>{w.name}</span>
                      {active
                        ? <Check size={13} className="shrink-0 text-accent" />
                        : <span className="text-[10.5px] tabular-nums text-ink-soft group-hover/sp:hidden">{countFor(w.id)}</span>}
                    </button>
                    <button
                      type="button"
                      aria-label={`${w.name} options`}
                      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.right + 4, y: r.top, workspace: w }); }}
                      className="hidden h-6 w-6 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-card hover:text-ink focus-visible:grid group-hover/sp:grid"
                    >
                      <MoreHorizontal size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={newSpace}
              className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink-soft hover:bg-muted/60 hover:text-ink"
            >
              <span className="grid h-6 w-6 place-items-center rounded-md border border-dashed border-border"><Plus size={12} /></span>
              New space
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex h-12 items-center gap-1 px-2">
        <SidebarMenu placement="up" />

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          onWheel={onWheel}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={`Space: ${current?.name || ''}. Show all spaces`}
          title="Click for all spaces · scroll to switch"
          className={cn(
            'flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left transition-colors',
            open ? 'bg-muted' : 'hover:bg-muted/70',
          )}
        >
          {current && (
            <span className={cn('grid h-5 w-5 shrink-0 place-items-center', SPACE_TONE[current.color] || SPACE_TONE.orange)}>
              <Glyph name={current.glyph || 'sunrise'} size={13} />
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">{current?.name || 'Spaces'}</span>
          <ChevronUp size={13} className={cn('shrink-0 text-ink-soft transition-transform duration-200', !open && 'rotate-180')} />
        </button>

        <Tooltip label={isGuest ? 'Set up your profile' : (profile?.name || sessionUser?.name || 'Profile')} side="top">
          <button
            type="button"
            onClick={() => (isGuest ? useUIStore.getState().setProfileSetup(true) : useUIStore.getState().toggleProfile('sidebar'))}
            aria-label={isGuest ? 'Set up your profile' : 'Profile'}
            className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-muted/70', showProfile && 'bg-muted/80')}
          >
            {isGuest
              ? <span className="grid h-6 w-6 place-items-center rounded-full border border-dashed border-accent/70 text-accent"><UserPlus size={12} /></span>
              : <Avatar name={profile?.name || sessionUser?.name} src={profile?.avatar || sessionUser?.avatar} size={sessionUser?.plan ? 20 : 24} plan={sessionUser?.plan} />}
          </button>
        </Tooltip>
      </div>

      <WorkspaceContextMenu
        open={!!menu}
        x={menu?.x || 0}
        y={menu?.y || 0}
        workspace={menu?.workspace}
        onClose={() => setMenu(null)}
      />
    </div>
  );
}
