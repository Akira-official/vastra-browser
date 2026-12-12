import React, { useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Glyph } from '../ui/Glyph';
import { Tooltip } from '../ui/Tooltip';
import { WorkspaceContextMenu } from '../overlays/WorkspaceContextMenu';
import { SPACE_TONE, useOrderedSpaces } from './SpaceSwitcher';
import { cn } from '@/utils/cn';

export { SPACE_TONE } from './SpaceSwitcher';
export { SidebarBottomBar } from './SpaceSwitcher';
export { EssentialsGrid } from './EssentialsGrid';

// Active space title above the tab list (Zen shows the space name + icon
// here). Right-click or the "…" button opens the space options.
export function SpaceHeader() {
  const ws = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId));
  const [menu, setMenu] = useState(null);
  if (!ws) return null;
  const openMenu = (x, y) => setMenu({ x, y, workspace: ws });

  return (
    <div
      className="group/space mx-2 mt-3 flex h-8 items-center gap-2 rounded-lg px-2"
      onContextMenu={(e) => { e.preventDefault(); openMenu(e.clientX, e.clientY); }}
    >
      <span className={cn('grid h-4 w-4 shrink-0 place-items-center', SPACE_TONE[ws.color] || SPACE_TONE.orange)}>
        <Glyph name={ws.glyph || 'sunrise'} size={14} />
      </span>
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{ws.name}</span>
      <button
        type="button"
        aria-label="Space options"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu(r.left, r.bottom + 4); }}
        className="grid h-6 w-6 place-items-center rounded-md text-ink-soft opacity-0 transition-opacity hover:bg-muted hover:text-ink focus-visible:opacity-100 group-hover/space:opacity-100"
      >
        <MoreHorizontal size={14} />
      </button>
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

// Collapsed rail: one icon per space so switching still works with the
// sidebar folded away.
export function CompactSpaces() {
  const spaces = useOrderedSpaces();
  const activeId = useWorkspaceStore((s) => s.activeId);
  const setActive = useWorkspaceStore((s) => s.setActive);
  if (spaces.length < 2) return null;
  return (
    <div className="flex flex-col items-center gap-0.5 pb-1">
      {spaces.map((w) => {
        const active = w.id === activeId;
        return (
          <Tooltip key={w.id} label={w.name} side="right">
            <button
              type="button"
              onClick={() => setActive(w.id)}
              aria-label={`Switch to ${w.name}`}
              aria-pressed={active}
              className={cn(
                'grid h-8 w-8 place-items-center rounded-lg transition-colors',
                active ? cn('bg-muted', SPACE_TONE[w.color] || SPACE_TONE.orange) : 'text-ink-soft/70 hover:bg-muted/70 hover:text-ink',
              )}
            >
              <Glyph name={w.glyph || 'sunrise'} size={14} />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
