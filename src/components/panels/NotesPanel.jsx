import React, { useMemo, useState } from 'react';
import { X, StickyNote, Quote, ExternalLink, NotebookPen } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useNotesStore, pageKey } from '@/store/notesStore';
import { Favicon } from '../ui/Favicon';
import { toast } from '../overlays/Toast';
import { cn } from '@/utils/cn';

// Notes beside any page: one note per page, saved as you type. Drag text
// from the page into it, or grab your selection — each quote keeps a link
// back to where it came from.
export function NotesPanel({ framed = false }) {
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const notes = useNotesStore((s) => s.notes);
  const upsertForUrl = useNotesStore((s) => s.upsertForUrl);
  const close = () => useUIStore.getState().setSidePanel(null);
  const [dragOver, setDragOver] = useState(false);
  const isWeb = tab?.kind === 'web' && /^https?:/.test(tab.url || '');
  const url = isWeb ? tab.url : null;
  const note = useMemo(() => (url ? notes.find((n) => n.url && pageKey(n.url) === pageKey(url)) : null), [notes, url]);
  const others = useMemo(() => notes.filter((n) => n.url && (!url || pageKey(n.url) !== pageKey(url))).slice(0, 8), [notes, url]);

  const setBody = (body) => { if (url) upsertForUrl(url, tab.title, { body, title: tab.title }); };
  const appendQuote = (text) => {
    const clean = String(text || '').trim();
    if (!clean || !url) return;
    const quote = clean.split('\n').map((l) => `> ${l}`).join('\n');
    setBody(`${note?.body ? `${note.body.trimEnd()}\n\n` : ''}${quote}\n— ${tab.title || url}\n`);
  };
  const addSelection = async () => {
    const page = await window.vastra?.ai?.pageContent?.(tab.id).catch(() => null);
    if (page?.selection) appendQuote(page.selection);
    else toast.info('Select some text on the page first, or drag it here.');
  };

  return (
    <aside className={cn('relative z-20 flex h-full w-[360px] shrink-0 flex-col overflow-hidden bg-surface text-ink', framed ? 'ml-2 rounded-[10px] border border-border/80 dark:border-border/50' : 'border-l border-border/60')} aria-label="Notes">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-3">
        <StickyNote size={15} className="text-accent" />
        <span className="flex-1 text-[13px] font-semibold">Notes</span>
        <button type="button" onClick={() => { useTabStore.getState().openPage('notes', useWorkspaceStore.getState().activeId, 'Notes'); }} className="rounded-md px-2 py-1 text-[11px] text-ink-soft hover:bg-muted hover:text-ink">All notes</button>
        <button type="button" onClick={close} aria-label="Close notes (Alt+N)" className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={14} /></button>
      </div>

      {isWeb ? (
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <div className="mb-2 flex items-center gap-2 text-[11.5px] text-ink-soft">
            <Favicon url={url} src={tab.favicon} size={13} />
            <span className="min-w-0 flex-1 truncate">{tab.title || url}</span>
          </div>
          <textarea
            value={note?.body || ''}
            onChange={(e) => setBody(e.target.value)}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); appendQuote(e.dataTransfer.getData('text/plain')); }}
            placeholder={'Write anything about this page…\n\nTip: drag text from the page into here, or select it and press “Add selection”.'}
            data-composite-input="true"
            className={cn(
              'min-h-0 flex-1 resize-none rounded-xl border bg-card p-3 text-[13px] leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-soft/70',
              dragOver ? 'border-accent bg-accent-soft/40' : 'border-border/70 focus:border-accent/60',
            )}
          />
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={addSelection} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-accent-fg hover:brightness-105">
              <Quote size={12} /> Add selection
            </button>
            <span className="text-[10.5px] text-ink-soft">{note ? `Saved ${new Date(note.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Saved as you type'}</span>
          </div>
        </div>
      ) : (
        <div className="grid flex-1 place-items-center p-6 text-center text-[12px] text-ink-soft">
          <div><NotebookPen size={22} className="mx-auto mb-2 text-accent" />Open a web page to take notes beside it.</div>
        </div>
      )}

      {others.length > 0 && (
        <div className="max-h-[40%] shrink-0 overflow-y-auto border-t border-border/60 p-3">
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Other pages</div>
          <ul className="space-y-1">
            {others.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => useTabStore.getState().openWeb(n.url, useWorkspaceStore.getState().activeId)} className="group flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted/60">
                  <Favicon url={n.url} size={13} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-ink">{n.pageTitle || n.title || n.url}</span>
                    <span className="block truncate text-[10.5px] text-ink-soft">{(n.body || '').replace(/^> /gm, '').slice(0, 80)}</span>
                  </span>
                  <ExternalLink size={11} className="mt-1 text-ink-soft opacity-0 group-hover:opacity-100" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
