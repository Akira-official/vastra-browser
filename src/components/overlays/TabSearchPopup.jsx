import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X, Clock3 } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '@/components/ui/Favicon';
import { PageIcon } from '@/components/ui/PageIcon';

// Text of open pages, for "search inside tabs". Read from each tab when the
// popup opens (only awake tabs can be read); sleeping tabs use the last copy.
const TEXT_CACHE = new Map(); // url -> text

export function TabSearchPopup() {
  const open = useUIStore((s) => s.showTabSearch);
  const setOpen = useUIStore((s) => s.setTabSearch);
  const tabs = useTabStore((s) => s.tabs).filter((t) => !t.glance && !t.aiPanel);
  const activeId = useTabStore((s) => s.activeId);
  const setActive = useTabStore((s) => s.setActive);
  const close = useTabStore((s) => s.close);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);

  const [indexTick, setIndexTick] = useState(0);
  useEffect(() => {
    if (!open || !window.vastra?.ai?.pageContent) return;
    let alive = true;
    const readable = tabs.filter((t) => t.kind === 'web' && !t.asleep && !t.incognito);
    Promise.all(readable.map((t) => window.vastra.ai.pageContent(t.id).then((p) => {
      if (p?.ok && p.text) TEXT_CACHE.set(t.url, p.text);
    }).catch(() => {}))).then(() => alive && setIndexTick((n) => n + 1));
    return () => { alive = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const byTitle = tabs
      .filter((tab) => !needle || `${tab.title} ${tab.url}`.toLowerCase().includes(needle))
      .sort((a, b) => (b.lastActiveAt || b.createdAt || 0) - (a.lastActiveAt || a.createdAt || 0));
    if (needle.length < 3) return byTitle;
    const titleIds = new Set(byTitle.map((t) => t.id));
    const inText = [];
    for (const tab of tabs) {
      if (titleIds.has(tab.id) || tab.kind !== 'web') continue;
      const text = TEXT_CACHE.get(tab.url);
      if (!text) continue;
      const at = text.toLowerCase().indexOf(needle);
      if (at === -1) continue;
      const start = Math.max(0, at - 50);
      const snippet = `${start ? '…' : ''}${text.slice(start, at + needle.length + 70).replace(/\s+/g, ' ')}…`;
      inText.push({ ...tab, snippet, matchText: true });
    }
    return [...byTitle, ...inText];
  }, [query, tabs, indexTick]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => { setCursor((current) => Math.min(current, Math.max(0, results.length - 1))); }, [results.length]);

  const choose = (tab) => {
    if (!tab) return;
    setActive(tab.id);
    setOpen(false);
    // Found inside the page: jump to it with Find in page.
    if (tab.matchText) setTimeout(() => useUIStore.setState({ showFindBar: true, findPrefill: query.trim() }), 250);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') setOpen(false);
    if (event.key === 'ArrowDown') { event.preventDefault(); setCursor((value) => Math.min(results.length - 1, value + 1)); }
    if (event.key === 'ArrowUp') { event.preventDefault(); setCursor((value) => Math.max(0, value - 1)); }
    if (event.key === 'Enter') { event.preventDefault(); choose(results[cursor]); }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[114] bg-black/10" onPointerDown={() => setOpen(false)} />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Search tabs"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            className="fixed right-36 top-11 z-[115] w-[420px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop"
          >
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <Search size={15} className="text-ink-soft" />
              <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
                placeholder="Search tabs — titles and the text inside them" className="h-8 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-soft/70" />
              <button type="button" aria-label="Close tab search" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={14} /></button>
            </div>
            <div className="max-h-[420px] overflow-y-auto p-1.5">
              <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft"><Clock3 size={11} /> Open tabs</div>
              {results.map((tab, index) => {
                const workspace = workspaces.find((item) => item.id === tab.workspaceId);
                return (
                  <div key={tab.id} className={`group flex items-center gap-2 rounded-xl px-2 py-2 ${index === cursor ? 'bg-muted text-ink' : 'text-ink-soft hover:bg-muted/60'}`}>
                    <button type="button" onMouseEnter={() => setCursor(index)} onClick={() => choose(tab)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                      {tab.kind === 'page' ? <PageIcon page={tab.page} size={16} /> : <Favicon url={tab.url} src={tab.favicon} size={16} />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-ink">{tab.title || 'New Tab'}</span>
                        {tab.matchText
                          ? <span className="line-clamp-2 text-[10.5px] text-ink-soft"><span className="mr-1 rounded bg-accent-soft px-1 font-semibold text-accent">In page</span>{tab.snippet}</span>
                          : <span className="block truncate text-[10.5px]">{workspace?.name || 'Workspace'} · {tab.url}</span>}
                      </span>
                      {tab.id === activeId && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[9px] font-semibold text-accent">Active</span>}
                    </button>
                    <button type="button" aria-label={`Close ${tab.title || 'tab'}`} onClick={() => close(tab.id)} className="grid h-7 w-7 place-items-center rounded-lg opacity-0 hover:bg-card group-hover:opacity-100 focus:opacity-100"><X size={12} /></button>
                  </div>
                );
              })}
              {results.length === 0 && <div className="px-3 py-8 text-center text-[12px] text-ink-soft">No matching tabs</div>}
            </div>
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}
