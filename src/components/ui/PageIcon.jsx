import React from 'react';
import {
  Home, LayoutGrid, Bookmark, Download, History as HistoryIcon,
  Puzzle, StickyNote, Layers, Settings, Code2,
} from 'lucide-react';
import { AppIcon } from './AppIcon';

// Maps an internal page key (tab.page) to a distinct lucide icon so each
// internal tab (Home, Bookmarks, Downloads, History…) is identifiable in
// the tab strip + sidebar tab list — instead of every page sharing the
// Vastra app icon.

const PAGE_ICONS = {
  home:       Home,
  tabs:       LayoutGrid,
  bookmarks:  Bookmark,
  downloads:  Download,
  history:    HistoryIcon,
  extensions: Puzzle,
  notes:      StickyNote,
  code:       Code2,
  workspaces: Layers,
  settings:   Settings,
};

export function PageIcon({ page, size = 14, className }) {
  // New Tab keeps the Vastra mark (it's the new-tab face); every other page
  // — including Home — gets its own glyph tinted with the accent.
  if (page === 'newtab' || !page) {
    return <AppIcon size={size} className={className} />;
  }
  const Icon = PAGE_ICONS[page] || Home;
  return <Icon size={size} className={className || 'text-accent'} />;
}
