import React from 'react';
import { motion } from 'framer-motion';
import { Pin, PinOff, EyeOff, MoreHorizontal } from 'lucide-react';
import { Card } from '../ui/Card';
import { Favicon } from '../ui/Favicon';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useHistoryStore } from '@/store/historyStore';

// Dynamic Top Sites — automatically pulls most-visited from history.
// Hover reveals pin + hide actions. Icons are always fetched live.

export function TopSites() {
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  const sites = useHistoryStore((s) => s.topSites(6));
  const pinSite = useHistoryStore((s) => s.pinSite);
  const unpinSite = useHistoryStore((s) => s.unpinSite);
  const hideSite = useHistoryStore((s) => s.hideSite);

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Top Sites</div>
        <button className="text-[11px] text-ink-soft hover:text-ink">View all</button>
      </div>

      {sites.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-app/40 p-4 text-center text-[11.5px] text-ink-soft">
          Sites you visit often will show up here.
        </div>
      ) : (
        <ul className="space-y-1">
          {sites.map((s, i) => (
            <motion.li
              key={s.host}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="group flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-muted/60"
            >
              <button
                onClick={(e) => navigateOrOpen(s.lastUrl || `https://${s.host}`, ws, { forceNew: e.ctrlKey || e.metaKey })}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <Favicon url={s.lastUrl || `https://${s.host}`} size={22} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium">{s.lastTitle || s.host}</div>
                  <div className="truncate text-[10.5px] text-ink-soft">{s.host}</div>
                </div>
              </button>
              <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100">
                <button
                  onClick={() => (s.pinned ? unpinSite(s.host) : pinSite(s.host))}
                  className={'grid h-6 w-6 place-items-center rounded-md ' + (s.pinned ? 'text-accent' : 'text-ink-soft hover:text-ink')}
                  aria-label={s.pinned ? 'Unpin' : 'Pin'}
                >
                  {s.pinned ? <Pin size={12} /> : <PinOff size={12} />}
                </button>
                <button
                  onClick={() => hideSite(s.host)}
                  className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:text-ink"
                  aria-label="Hide"
                >
                  <EyeOff size={12} />
                </button>
                <button className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:text-ink" aria-label="More">
                  <MoreHorizontal size={12} />
                </button>
              </div>
            </motion.li>
          ))}
        </ul>
      )}
    </Card>
  );
}
