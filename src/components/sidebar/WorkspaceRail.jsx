import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Pin } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { useSessionStore } from '@/store/sessionStore';
import { Tooltip } from '../ui/Tooltip';
import { Glyph } from '../ui/Glyph';
import { Avatar } from '../ui/Avatar';
import { WorkspaceContextMenu } from '../overlays/WorkspaceContextMenu';
import { cn } from '@/utils/cn';

const COLOR_BG = {
  orange:  'from-orange-400/25 to-orange-500/35  text-orange-600',
  rose:    'from-rose-400/25 to-rose-500/35    text-rose-600',
  amber:   'from-amber-400/25 to-amber-500/35   text-amber-600',
  emerald: 'from-emerald-400/25 to-emerald-500/35 text-emerald-600',
  sky:     'from-sky-400/25 to-sky-500/35      text-sky-600',
  violet:  'from-violet-400/25 to-violet-500/35  text-violet-600',
  slate:   'from-slate-400/25 to-slate-500/35   text-slate-600',
};

export function WorkspaceRail({ collapsed = false }) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setActive = useWorkspaceStore((s) => s.setActive);
  const addWorkspace = useWorkspaceStore((s) => s.addWorkspace);
  const toggleProfile = useUIStore((s) => s.toggleProfile);
  const profile = useSessionStore((s) => s.profile);

  // Pinned workspaces float to the top of the rail. Order is stable
  // within each group.
  const ordered = useMemo(() => {
    // Defensive: never let a partially-written workspace (missing id/name/
    // glyph from an interrupted save) crash the rail. Spread first, then fill
    // any missing fields so the fallbacks always win.
    const safe = (workspaces || []).filter(Boolean).map((w, i) => ({
      ...w,
      id: w.id || `ws-${i}`,
      name: w.name || 'Workspace',
      color: w.color || 'orange',
      glyph: w.glyph || 'sparkle',
      pinned: !!w.pinned,
    }));
    const pinned   = safe.filter((w) => w.pinned);
    const unpinned = safe.filter((w) => !w.pinned);
    return [...pinned, ...unpinned];
  }, [workspaces]);

  const [menu, setMenu] = useState(null); // { x, y, workspace }

  const openContext = (e, w) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, workspace: w });
  };

  return (
    <div className="flex h-full w-12 flex-col items-center gap-1.5 border-r border-border/60 bg-app/40 py-3">
      {ordered.map((w) => {
        const active = w.id === activeId;
        const tone = COLOR_BG[w.color] || COLOR_BG.orange;
        return (
          <Tooltip key={w.id} label={w.name + (w.pinned ? '  (pinned)' : '')} side="right">
            <motion.button
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setActive(w.id)}
              onContextMenu={(e) => openContext(e, w)}
              className={cn(
                'relative grid h-9 w-9 place-items-center rounded-xl transition-shadow',
                'bg-gradient-to-br', tone,
                active ? 'shadow-soft ring-1 ring-border/70' : 'opacity-70 hover:opacity-100'
              )}
            >
              <Glyph name={w.glyph || 'sparkle'} size={16} />
              {w.pinned && (
                <span className="absolute -right-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-accent text-accent-fg shadow-soft">
                  <Pin size={8} />
                </span>
              )}
              {active && (
                <motion.span
                  layoutId="ws-active-bar"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute -left-2 top-1.5 h-6 w-1 rounded-r-full bg-accent"
                />
              )}
            </motion.button>
          </Tooltip>
        );
      })}
      <Tooltip label="New workspace" side="right">
        <motion.button
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => addWorkspace({ name: `Workspace ${workspaces.length + 1}` })}
          className="mt-1 grid h-9 w-9 place-items-center rounded-xl border border-dashed border-border text-ink-soft hover:border-accent/40 hover:bg-muted hover:text-ink"
        >
          <Plus size={14} />
        </motion.button>
      </Tooltip>

      {/* Profile avatar at the bottom — the only way to reach the profile
          menu while the sidebar is collapsed (the full nav column is hidden). */}
      {collapsed && (
        <Tooltip label="Profile" side="right">
          <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={toggleProfile}
            className="mt-auto"
          >
            <Avatar name={profile?.name || "Guest"} src={profile?.avatar} size={32} className="rounded-xl" plan={useSessionStore.getState().user?.plan} />
          </motion.button>
        </Tooltip>
      )}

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
