import React from 'react';
import { useUIStore } from '@/store/uiStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { Star, FolderOpen } from 'lucide-react';

// Bookmarks strip. Two placements:
//   • 'top'  — Chrome-style horizontal bar under the toolbar (Top tabs mode)
//   • 'side' — Zen-style vertical list at the top of the sidebar, above the
//              tab list (Side tabs mode)
// Toggled from Settings → Appearance → "Show bookmarks bar", auto-revealed on
// first bookmark. Click reuses the current blank tab; Ctrl/⌘-click forces new.
export function BookmarksBar({ placement = 'top' }) {
  const show = useUIStore((s) => s.showBookmarksBar);
  const setRoute = useUIStore((s) => s.setSidebarRoute);
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const openPage = useTabStore((s) => s.openPage);
  const ws = useWorkspaceStore((s) => s.activeId);

  if (!show) return null;

  const openAll = () => { openPage('bookmarks', ws, 'Bookmarks'); setRoute('bookmarks'); };

  // ----- Zen-style vertical list (in the sidebar) -----
  if (placement === 'side') {
    return (
      <div className="px-2 pb-2 pt-1">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Bookmarks</span>
          {bookmarks.length > 0 && (
            <button onClick={openAll} title="Open all bookmarks" className="text-ink-soft hover:text-ink"><FolderOpen size={12} /></button>
          )}
        </div>
        {bookmarks.length === 0 ? (
          <div className="flex items-center gap-1.5 px-1 text-[11px] text-ink-soft"><Star size={11} /> Star a page to pin it</div>
        ) : (
          <ul className="space-y-0.5">
            {bookmarks.map((b) => (
              <li key={b.id}>
                <button
                  onClick={(e) => navigateOrOpen(b.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
                  title={b.title || b.url}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
                >
                  <Favicon url={b.url} src={b.favicon} size={15} />
                  <span className="truncate">{b.title || b.url}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // ----- Chrome-style horizontal bar (under the toolbar) -----
  return (
    <div className="no-drag flex h-8 items-center border-b border-border/60 bg-surface px-2">
      {/* Scrollable bookmarks (left) */}
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
        {bookmarks.length === 0 ? (
          <span className="flex items-center gap-1.5 px-1 text-[11.5px] text-ink-soft">
            <Star size={12} /> Star a page to pin it to this bar
          </span>
        ) : (
          bookmarks.map((b) => (
            <button
              key={b.id}
              onClick={(e) => navigateOrOpen(b.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
              title={b.title || b.url}
              className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
            >
              <Favicon url={b.url} src={b.favicon} size={16} />
              <span className="max-w-[150px] truncate">{b.title || b.url}</span>
            </button>
          ))
        )}
      </div>

      {/* All Bookmarks (right, pinned) — like Chrome */}
      <div className="ml-1 flex shrink-0 items-center gap-1 border-l border-border/60 pl-2">
        <button
          onClick={openAll}
          title="Open all bookmarks"
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
        >
          <FolderOpen size={14} />
          <span>All Bookmarks</span>
        </button>
      </div>
    </div>
  );
}
