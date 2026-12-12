import React, { useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { useAppsStore, MAX_APPS } from '@/store/appsStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { Tooltip } from '../ui/Tooltip';
import { AppEditPopover } from './AppEditPopover';
import { cn } from '@/utils/cn';

// Zen-style "Essentials": your pinned web apps as rounded tiles, three per
// row, up to six. Hover a tile for its pencil (edit / move / remove); empty
// slots are "+" placeholders that add an app in one click. A live app gets an
// accent dot; the one you're looking at gets an accent ring.
export function EssentialsGrid() {
  const openApp = useTabStore((s) => s.openApp);
  const ws = useWorkspaceStore((s) => s.activeId);
  const liveTabs = useAppsStore((s) => s.liveTabs);
  const apps = useAppsStore((s) => s.apps);
  const activeId = useTabStore((s) => s.activeId);
  const [edit, setEdit] = useState(null); // { appId|null, anchor }
  const empty = Math.max(0, MAX_APPS - apps.length);
  const openEditor = (e, appId) => {
    e.preventDefault();
    e.stopPropagation();
    const tile = e.currentTarget.closest('[data-app-tile]') || e.currentTarget;
    setEdit({ appId, anchor: tile.getBoundingClientRect() });
  };

  return (
    <div className="grid grid-cols-3 gap-1.5 px-2 pt-1">
      {apps.map((app) => {
        const live = !!liveTabs[app.id];
        const active = live && liveTabs[app.id] === activeId;
        return (
          <div key={app.id} data-app-tile className="group/app relative">
            <Tooltip label={app.name} side="bottom" className="w-full">
              <button
                type="button"
                onClick={() => openApp(app, ws)}
                onContextMenu={(e) => openEditor(e, app.id)}
                aria-label={app.name}
                className={cn(
                  'relative grid h-11 w-full place-items-center rounded-xl border transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]',
                  active
                    ? 'border-accent/45 bg-card shadow-[0_1px_3px_rgb(0_0_0/0.12)]'
                    : 'border-border/70 bg-card/70 hover:border-border hover:bg-card dark:border-border/40 dark:bg-muted/45 dark:hover:border-border/80 dark:hover:bg-muted/80',
                )}
              >
                <Favicon url={app.icon || app.url} size={18} />
                {live && !active && <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-accent" />}
              </button>
            </Tooltip>
            <button
              type="button"
              onClick={(e) => openEditor(e, app.id)}
              aria-label={`Edit ${app.name}`}
              className="absolute right-0.5 top-0.5 z-10 grid h-[18px] w-[18px] place-items-center rounded-md border border-border/70 bg-elevated/95 text-ink-soft opacity-0 shadow-sm transition-opacity hover:text-ink focus-visible:opacity-100 group-hover/app:opacity-100"
            >
              <Pencil size={10} />
            </button>
          </div>
        );
      })}
      {Array.from({ length: empty }, (_, i) => (
        <div key={`slot-${i}`} data-app-tile>
          <Tooltip label="Add an app" side="bottom" className="w-full">
            <button
              type="button"
              onClick={(e) => openEditor(e, null)}
              aria-label="Add an app"
              className="grid h-11 w-full place-items-center rounded-xl border border-dashed border-border/80 text-ink-soft/60 transition-colors hover:border-accent/60 hover:bg-muted/50 hover:text-accent dark:border-border/50"
            >
              <Plus size={15} />
            </button>
          </Tooltip>
        </div>
      ))}
      {edit && <AppEditPopover appId={edit.appId} anchor={edit.anchor} onClose={() => setEdit(null)} />}
    </div>
  );
}
