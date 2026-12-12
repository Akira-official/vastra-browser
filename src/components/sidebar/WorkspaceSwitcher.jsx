import React, { useMemo, useState } from 'react';
import { Folder, Plus } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { WorkspaceContextMenu } from '../overlays/WorkspaceContextMenu';
import { cn } from '@/utils/cn';

// Accent tint per workspace color — kept subtle (Zen-like): a soft folder
// chip, the active one filled with the workspace's hue. Uses our existing
// palette so it never clashes with the theme.
const TONE = {
  orange:  'text-orange-500',
  rose:    'text-rose-500',
  amber:   'text-amber-500',
  emerald: 'text-emerald-500',
  sky:     'text-sky-500',
  violet:  'text-violet-500',
  slate:   'text-slate-500',
};

// Zen-style space switcher: a clean list of folder chips in the sidebar.
// Active space is highlighted and shows its name; others are compact. Click to
// switch, right-click for the full context menu, "+" to add. Minimal markup,
// no heavy gradients — light on resources.
export function WorkspaceSwitcher() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeId   = useWorkspaceStore((s) => s.activeId);
  const setActive  = useWorkspaceStore((s) => s.setActive);
  const addWorkspace = useWorkspaceStore((s) => s.addWorkspace);

  const ordered = useMemo(() => {
    const list = (workspaces || []).filter(Boolean);
    const pinned = list.filter((w) => w.pinned);
    const rest   = list.filter((w) => !w.pinned);
    return [...pinned, ...rest];
  }, [workspaces]);

  const [menu, setMenu] = useState(null); // { x, y, workspace }

  return (
    <div className="px-2 pt-2">
      <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Spaces</div>
      <ul className="space-y-0.5">
        {ordered.map((w) => {
          const active = w.id === activeId;
          const tone = TONE[w.color] || TONE.orange;
          return (
            <li key={w.id}>
              <button
                onClick={() => setActive(w.id)}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, workspace: w }); }}
                title={w.name}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] transition-colors',
                  active
                    ? 'bg-card text-ink shadow-[inset_0_0_0_1px_rgb(var(--border))]'
                    : 'text-ink-soft hover:bg-muted/70 hover:text-ink'
                )}
              >
                <Folder size={15} className={cn(active ? tone : 'text-ink-soft group-hover:text-ink')} />
                <span className="truncate">{w.name}</span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            onClick={() => addWorkspace({ name: `Workspace ${workspaces.length + 1}` })}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
            title="New space"
          >
            <Plus size={15} />
            <span className="truncate">New space</span>
          </button>
        </li>
      </ul>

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
