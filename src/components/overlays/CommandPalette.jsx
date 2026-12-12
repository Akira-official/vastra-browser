import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Compass, Bookmark, Download, Settings, History as HistoryIcon, Layers, Home,
  ArrowRight, Plus, Globe, FileText, MessageSquare, Sparkles, Scale, ListChecks, PanelTop,
} from 'lucide-react';
import { usePrefsStore } from '@/store/prefsStore';
import { useUIStore } from '@/store/uiStore';
import { useSearchStore } from '@/store/searchStore';
import { openAIPanel, askAboutPage, sendToAI } from '@/features/ai/aiActions';
import { useTabStore, normalizeUrl } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useHistoryStore } from '@/store/historyStore';
import { Favicon } from '../ui/Favicon';
import { cn } from '@/utils/cn';
import { useDialog } from '@/hooks/useDialog';
import { searchCommands } from '@/features/commands/commands';
import { Terminal, Palette as PaletteIcon, Code2, Eye, AppWindow, Home as HomeIcon2, Bot } from 'lucide-react';

const ICONS = { Tabs: Layers, Window: AppWindow, View: Eye, Page: FileText, AI: Bot, Developer: Code2, 'Go to': ArrowRight, Home: HomeIcon2, Themes: PaletteIcon };

export function CommandPalette() {
  const open  = useUIStore((s) => s.showCommandPalette);
  const close = useUIStore((s) => s.setCommandPalette);
  const setRoute = useUIStore((s) => s.setSidebarRoute);

  const navigateOrOpen  = useTabStore((s) => s.navigateOrOpen);
  const openPage = useTabStore((s) => s.openPage);
  const openNewTab = useTabStore((s) => s.openNewTab);
  const ws       = useWorkspaceStore((s) => s.activeId);
  const bookmarks= useBookmarksStore((s) => s.bookmarks);
  const history  = useHistoryStore((s) => s.entries);

  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      // Ctrl+Shift+P opens straight into commands, like VS Code ("> ").
      setQ(useUIStore.getState().commandMode ? '> ' : ''); setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const QUICK = [
    { id: 'new-tab',    label: 'New Tab',           icon: Plus,       action: () => { openNewTab(ws); close(false); }, shortcut: 'Ctrl+T' },
    { id: 'home',       label: 'Open Home',         icon: Home,       action: () => { openPage('home', ws); close(false); setRoute('home'); } },
    { id: 'bookmarks',  label: 'Open Bookmarks',    icon: Bookmark,   action: () => { openPage('bookmarks', ws); close(false); setRoute('bookmarks'); } },
    { id: 'downloads',  label: 'Open Downloads',    icon: Download,   action: () => { openPage('downloads', ws); close(false); setRoute('downloads'); } },
    { id: 'history',    label: 'Open History',      icon: HistoryIcon,action: () => { openPage('history', ws); close(false); setRoute('history'); } },
    { id: 'workspaces', label: 'Open Workspaces',   icon: Layers,     action: () => { openPage('workspaces', ws); close(false); setRoute('workspaces'); } },
    { id: 'settings',   label: 'Open Settings',     icon: Settings,   action: () => { openPage('settings', ws); close(false); setRoute('settings'); } },
    { id: 'ai-open',       label: 'AI: Open AI Place',            icon: Sparkles,   action: () => { close(false); openAIPanel(); }, shortcut: 'Alt+A' },
    { id: 'ai-summarise',  label: 'AI: Summarise this page',      icon: ListChecks, action: () => { close(false); askAboutPage('summarize'); }, shortcut: 'Alt+S' },
    { id: 'ai-explain',    label: 'AI: Explain this page simply', icon: Sparkles,   action: () => { close(false); askAboutPage('explain'); }, shortcut: 'Alt+E' },
    { id: 'ai-keypoints',  label: 'AI: Key points of this page',  icon: ListChecks, action: () => { close(false); askAboutPage('keypoints'); }, shortcut: 'Alt+K' },
    { id: 'ai-compare',    label: 'AI: Compare answers',          icon: Scale,      action: () => { close(false); useUIStore.getState().openCompare(q.trim()); }, shortcut: 'Alt+C' },
    { id: 'helix-summary', label: 'Helix: Summarise my tabs', icon: ListChecks, action: () => { close(false); useUIStore.getState().requestHelix({ kind: 'tabs', mode: 'summarize' }); } },
    { id: 'helix-compare', label: 'Helix: Compare my tabs',   icon: Scale,      action: () => { close(false); useUIStore.getState().requestHelix({ kind: 'tabs', mode: 'compare' }); } },
    { id: 'tab-layout',    label: 'Switch tabs between top and side', icon: PanelTop, action: () => { close(false); usePrefsStore.getState().toggleTabsPosition(); }, shortcut: 'Ctrl+Shift+E' },
  ];

  const results = useMemo(() => {
    const text = q.trim().toLowerCase();
    const groups = [];

    // "> query" = every Vastra action, fuzzy-matched (VS Code style).
    if (q.trimStart().startsWith('>')) {
      const found = searchCommands(q.trimStart().slice(1)).slice(0, 60);
      groups.push({
        key: 'cmd',
        title: found.length ? 'Commands' : 'No matching command',
        items: found.map((c) => ({
          id: `cmd-${c.id}`, label: c.label, sub: c.category, icon: ICONS[c.category] || ArrowRight, shortcut: c.shortcut,
          action: () => { close(false); setTimeout(() => c.run(), 0); },
        })),
      });
      return groups;
    }

    if (!text) {
      groups.push({ key: 'quick', title: 'Quick Actions', items: QUICK });
    } else {
      // Commands must stay searchable once the user starts typing, otherwise
      // the palette cannot do the one thing its placeholder promises ("Type a
      // command"). They rank above web suggestions because an exact command
      // match is almost always what was meant.
      const commands = QUICK.filter((item) => item.label.toLowerCase().includes(text));
      if (commands.length) groups.push({ key: 'quick', title: 'Commands', items: commands });

      const suggestions = [
        { id: 'sug-google', label: `${q} — Google search`, sub: 'Press Enter to search', icon: Search,
          action: () => { navigateOrOpen(normalizeUrl(q), ws); close(false); } },
        { id: 'sug-ai', label: `Ask AI: ${q}`, sub: 'Send to your AI in AI Place', icon: Sparkles,
          action: () => { close(false); sendToAI(q); } },
        { id: 'sug-helix', label: `Ask Helix: ${q}`, sub: 'Researched answer with sources', icon: Sparkles,
          action: () => { close(false); useUIStore.getState().requestHelix({ kind: 'research', question: q }); } },
      ];
      try {
        const u = normalizeUrl(q);
        // Looks like an address (no spaces, has a dot or a scheme): Enter
        // should open the site, like Chrome's omnibox, so it goes first.
        const urlLike = !/\s/.test(q.trim()) && (q.includes('.') || /^https?:/i.test(q) || /^localhost/i.test(q));
        if (u && urlLike) {
          suggestions.unshift({ id: 'sug-go', label: `Go to ${u}`, sub: 'Press Enter to open', icon: Globe, action: () => { navigateOrOpen(u, ws); close(false); } });
          const engine = useSearchStore.getState();
          suggestions[1] = {
            ...suggestions[1],
            label: `${q} — ${engine.current().name} search`,
            sub: 'Search the web instead',
            action: () => { navigateOrOpen(engine.searchUrlFor(q), ws); close(false); },
          };
        }
      } catch {}
      groups.push({ key: 'sug', title: 'Search Suggestions', items: suggestions });

      const bm = bookmarks.filter((b) => b.title.toLowerCase().includes(text) || b.url.toLowerCase().includes(text)).slice(0, 4);
      if (bm.length) groups.push({
        key: 'bm', title: 'Bookmarks',
        items: bm.map((b) => ({ id: 'b-' + b.id, label: b.title, sub: b.url, icon: 'favicon', favUrl: b.url,
          action: () => { navigateOrOpen(b.url, ws); close(false); } })),
      });

      const hs = history.filter((h) => h.title.toLowerCase().includes(text) || h.url.toLowerCase().includes(text)).slice(0, 4);
      if (hs.length) groups.push({
        key: 'hs', title: 'History',
        items: hs.map((h) => ({ id: 'h-' + h.id, label: h.title, sub: h.url, icon: 'favicon', favUrl: h.url,
          action: () => { navigateOrOpen(h.url, ws); close(false); } })),
      });
    }
    return groups;
  }, [q, bookmarks, history, ws]);

  const flat = results.flatMap((g) => g.items);
  // The palette is a combobox: the input keeps focus while the arrow keys move
  // a virtual cursor through the list. Screen readers only announce that
  // movement if the active option is named by aria-activedescendant, so each
  // row carries a stable id.
  const optionId = (item) => (item ? `cmdk-option-${item.id}` : undefined);
  const { ref: dialogRef, dialogProps } = useDialog(open, () => close(false), { label: 'Command palette' });

  // Arrowing past the visible rows must bring the highlight with it, or the
  // keyboard cursor silently disappears below the fold.
  useEffect(() => {
    if (!open) return;
    const active = flat[idx];
    if (!active) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  }, [open, idx, flat]);

  useEffect(() => {
    const onKey = (e) => {
      if (!open) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(flat.length - 1, i + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
      else if (e.key === 'Enter')   { e.preventDefault(); flat[idx]?.action?.(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, idx, flat]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 grid place-items-start justify-center bg-black/30 pt-[18vh] backdrop-blur-sm"
          onClick={() => close(false)}
        >
          <motion.div
            ref={dialogRef}
            {...dialogProps}
            initial={{ y: -12, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -8, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-[640px] max-w-[92vw] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
          >
            <div className="flex items-center gap-2 border-b border-border/70 px-4">
              <Search size={15} className="text-ink-soft" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setIdx(0); }}
                placeholder={q.trimStart().startsWith('>') ? 'Type a command…' : 'Search, or type > for commands…'}
                role="combobox"
                aria-expanded={flat.length > 0}
                aria-controls="cmdk-results"
                aria-activedescendant={optionId(flat[idx])}
                aria-autocomplete="list"
                aria-label="Type a command or search anything"
                data-composite-input="true"
                autoComplete="off"
                spellCheck="false"
                className="h-12 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-soft/70"
              />
              <span className="text-[10px] text-ink-soft">Press Enter to search</span>
            </div>

            <div id="cmdk-results" role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
              {results.map((group) => (
                <div key={group.key} role="group" aria-labelledby={`cmdk-group-${group.key}`} className="mb-1.5">
                  <div id={`cmdk-group-${group.key}`} className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">{group.title}</div>
                  <ul role="presentation">
                    {group.items.map((it) => {
                      const i = flat.indexOf(it);
                      const active = i === idx;
                      return (
                        <li key={it.id} role="presentation">
                          <button
                            id={optionId(it)}
                            role="option"
                            aria-selected={active}
                            tabIndex={-1}
                            onMouseEnter={() => setIdx(i)}
                            onClick={() => it.action?.()}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors',
                              active ? 'bg-accent-soft text-ink' : 'hover:bg-muted/60'
                            )}
                          >
                            <span className="grid h-7 w-7 place-items-center rounded-lg bg-muted text-ink-soft">
                              {it.icon === 'favicon' ? <Favicon url={it.favUrl} size={14} /> : <it.icon size={13} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <div className="truncate">{it.label}</div>
                              {it.sub && <div className="truncate text-[10.5px] text-ink-soft">{it.sub}</div>}
                            </span>
                            {it.shortcut && <span className="kbd">{it.shortcut}</span>}
                            <ArrowRight size={12} className={cn('text-ink-soft', active && 'text-accent')} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              {flat.length === 0 && (
                <div role="status" className="grid place-items-center p-8 text-center text-ink-soft">
                  <Compass size={20} className="mb-1.5" />
                  <div className="text-[12.5px]">No matches. Start typing to search.</div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border/70 bg-app/40 px-3 py-2 text-[10px] text-ink-soft">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1"><span className="kbd">↑</span><span className="kbd">↓</span> Navigate</span>
                <span className="flex items-center gap-1"><span className="kbd">↵</span> Open</span>
                <span className="flex items-center gap-1"><span className="kbd">Esc</span> Close</span>
              </div>
              <span className="flex items-center gap-1">
                <MessageSquare size={10} /> Powered by Vastra
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
