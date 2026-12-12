import React from 'react';
import { useAppsStore } from '@/store/appsStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { Tooltip } from '../ui/Tooltip';
import { cn } from '@/utils/cn';

// Opera-GX-style fixed Apps. Sign in once; click to open instantly. A live
// app (open, or still in its 10s keep-alive window) shows a small accent dot.
// `compact` renders just the icons (collapsed sidebar); otherwise icon + name.
export function AppsPanel({ compact = false }) {
  const openApp = useTabStore((s) => s.openApp);
  const ws = useWorkspaceStore((s) => s.activeId);
  const liveTabs = useAppsStore((s) => s.liveTabs);
  const APPS = useAppsStore((s) => s.apps);
  const activeId = useTabStore((s) => s.activeId);

  if (compact) {
    return (
      <div className="flex flex-col items-center gap-1">
        {APPS.map((app) => {
          const live = !!liveTabs[app.id];
          const active = live && liveTabs[app.id] === activeId;
          return (
            <Tooltip key={app.id} label={app.name} side="right">
              <button
                onClick={() => openApp(app, ws)}
                className={cn(
                  'relative grid h-9 w-9 place-items-center rounded-xl transition-colors',
                  active ? 'bg-card shadow-[inset_0_0_0_1px_rgb(var(--border))]' : 'hover:bg-muted/70'
                )}
                aria-label={app.name}
              >
                <Favicon url={app.icon || app.url} size={18} />
                {live && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />}
              </button>
            </Tooltip>
          );
        })}
      </div>
    );
  }

  return (
    <div className="px-2 pt-2">
      <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Apps</div>
      <ul className="space-y-0.5">
        {APPS.map((app) => {
          const live = !!liveTabs[app.id];
          const active = live && liveTabs[app.id] === activeId;
          return (
            <li key={app.id}>
              <button
                onClick={() => openApp(app, ws)}
                title={app.name}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] transition-colors',
                  active
                    ? 'bg-card text-ink shadow-[inset_0_0_0_1px_rgb(var(--border))]'
                    : 'text-ink-soft hover:bg-muted/70 hover:text-ink'
                )}
              >
                <Favicon url={app.icon || app.url} size={16} />
                <span className="truncate">{app.name}</span>
                {live && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
