import React from 'react';
import { Star, History as HistoryIcon, LayoutGrid, Pencil, Download as DownIcon, Bookmark } from 'lucide-react';
import { WidgetCard } from './Productivity';
import { Favicon } from '@/components/ui/Favicon';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useHistoryStore } from '@/store/historyStore';
import { useDownloadsStore } from '@/store/downloadsStore';
import { useShortcutsStore } from '@/store/shortcutsStore';
import { motion } from 'framer-motion';
import { useNotificationsStore } from '@/store/notificationsStore';

// ---------- top sites (uses real history.hostStats) ----------------------
export function TopSitesWidget() {
  const sites = useHistoryStore((s) => s.topSites(6));
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <WidgetCard title="Top Sites">
      {sites.length === 0
        ? <p className="text-[11.5px] text-ink-soft">Sites you visit often will show up here.</p>
        : (
          <ul className="space-y-1">
            {sites.map((s) => (
              <li key={s.host}>
                <button onClick={(e) => navigateOrOpen(s.lastUrl || `https://${s.host}`, ws, { forceNew: e.ctrlKey || e.metaKey })}
                  className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-muted/60">
                  <Favicon url={s.lastUrl || `https://${s.host}`} size={18} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium">{s.lastTitle || s.host}</div>
                    <div className="truncate text-[10.5px] text-ink-soft">{s.host}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
    </WidgetCard>
  );
}

// ---------- quick shortcuts ----------------------------------------------
export function QuickShortcutsWidget() {
  const items = useShortcutsStore((s) => s.items);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <WidgetCard title="Shortcuts">
      <div className="grid grid-cols-4 gap-2">
        {items.slice(0, 8).map((it) => (
          <motion.button key={it.id} whileHover={{ y: -2 }} onClick={(e) => navigateOrOpen(it.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
            className="group flex flex-col items-center gap-1.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-card shadow-soft group-hover:shadow-pop">
              <Favicon url={it.url} size={20} />
            </span>
            <span className="line-clamp-1 max-w-full text-[10px] text-ink-soft">{it.name}</span>
          </motion.button>
        ))}
      </div>
    </WidgetCard>
  );
}

// ---------- recent bookmarks ---------------------------------------------
export function RecentBookmarksWidget() {
  const bms = useBookmarksStore((s) => s.bookmarks).slice(0, 5);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <WidgetCard title="Bookmarks" icon={Bookmark}>
      {bms.length === 0
        ? <p className="text-[11.5px] text-ink-soft">Star any page to add it.</p>
        : (
          <ul className="space-y-1">
            {bms.map((b) => (
              <li key={b.id}>
                <button onClick={(e) => navigateOrOpen(b.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
                  className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-muted/60">
                  <Favicon url={b.url} src={b.favicon} size={16} />
                  <span className="truncate text-[12px]">{b.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </WidgetCard>
  );
}

// ---------- recent history -----------------------------------------------
export function RecentHistoryWidget() {
  const items = useHistoryStore((s) => s.entries).slice(0, 5);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <WidgetCard title="Recent" icon={HistoryIcon}>
      {items.length === 0
        ? <p className="text-[11.5px] text-ink-soft">Your recent pages will appear here.</p>
        : (
          <ul className="space-y-1">
            {items.map((h) => (
              <li key={h.id}>
                <button onClick={(e) => navigateOrOpen(h.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
                  className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-muted/60">
                  <Favicon url={h.url} src={h.favicon} size={16} />
                  <span className="truncate text-[12px]">{h.title}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-ink-soft">{h.time}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </WidgetCard>
  );
}

// ---------- recent downloads ---------------------------------------------
export function RecentDownloadsWidget() {
  const items = useDownloadsStore((s) => s.items).slice(0, 5);
  return (
    <WidgetCard title="Downloads" icon={DownIcon}>
      {items.length === 0
        ? <p className="text-[11.5px] text-ink-soft">No downloads yet.</p>
        : (
          <ul className="space-y-1.5">
            {items.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-[12px]">
                <span className="truncate flex-1">{d.name}</span>
                <span className="shrink-0 text-[10px] text-ink-soft">{d.state}</span>
              </li>
            ))}
          </ul>
        )}
    </WidgetCard>
  );
}

// ---------- open tabs count + workspaces ---------------------------------
export function TabsOverviewWidget() {
  const tabs = useTabStore((s) => s.tabs);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  return (
    <WidgetCard title="Tabs" icon={LayoutGrid}>
      <div className="flex items-end justify-between">
        <div>
          <div className="font-serif-display text-4xl">{tabs.length}</div>
          <p className="text-[11px] text-ink-soft">open tabs</p>
        </div>
        <div className="text-right">
          <div className="font-serif-display text-2xl">{workspaces.length}</div>
          <p className="text-[10.5px] text-ink-soft">workspaces</p>
        </div>
      </div>
    </WidgetCard>
  );
}

// ---------- notifications -----------------------------------------------
export function NotificationsWidget() {
  const items = useNotificationsStore((s) => s.items).slice(0, 4);
  return (
    <WidgetCard title="Notifications">
      {items.length === 0
        ? <p className="text-[11.5px] text-ink-soft">No new notifications.</p>
        : (
          <ul className="space-y-1.5">
            {items.map((n) => (
              <li key={n.id} className="flex items-center gap-2 text-[12px]">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                <span className="truncate flex-1">{n.title}</span>
                <span className="shrink-0 text-[10px] text-ink-soft">{n.time}</span>
              </li>
            ))}
          </ul>
        )}
    </WidgetCard>
  );
}

// ---------- inspirational quote -----------------------------------------
export function QuoteWidget() {
  const quotes = [
    { q: "Slow is smooth, smooth is fast.", a: "Navy SEAL adage" },
    { q: "Doing nothing is the hardest thing in the world — and the most intellectual.", a: "Oscar Wilde" },
    { q: "The best way to find yourself is to lose yourself in the service of others.", a: "Gandhi" },
    { q: "Almost everything will work again if you unplug it for a few minutes, including you.", a: "Anne Lamott" },
  ];
  const q = quotes[new Date().getDay() % quotes.length];
  return (
    <WidgetCard title="Inspiration">
      <p className="font-serif-display text-[15px] leading-snug">"{q.q}"</p>
      <p className="mt-2 text-[10.5px] text-ink-soft">— {q.a}</p>
    </WidgetCard>
  );
}

// ---------- continue where you left off (recent activity) ----------------
export function RecentActivityWidget() {
  const entries = useHistoryStore((s) => s.entries).slice(0, 4);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <WidgetCard title="Continue where you left off">
      {entries.length === 0
        ? <p className="text-[11.5px] text-ink-soft">Pages you visit will reappear here.</p>
        : (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {entries.map((e) => (
              <button key={e.id} onClick={(ev) => navigateOrOpen(e.url, ws, { forceNew: ev.ctrlKey || ev.metaKey })}
                className="flex items-center gap-2 rounded-xl border border-border/60 bg-app/60 p-2 text-left hover:bg-app">
                <Favicon url={e.url} src={e.favicon} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-medium">{e.title}</div>
                  <div className="truncate text-[10px] text-ink-soft">{hostOf(e.url)}</div>
                </div>
              </button>
            ))}
          </div>
        )}
    </WidgetCard>
  );
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }
