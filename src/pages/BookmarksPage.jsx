import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Folder, Star, Plus, Upload, Download as DownloadIcon,
  LayoutGrid, List as ListIcon, ArrowUpDown, X, Pencil,
  ArrowUpRight,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Favicon } from '@/components/ui/Favicon';
import { Illustration } from '@/components/ui/Illustration';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { isUrlLike } from '@/utils/url';
import { cn } from '@/utils/cn';

export function BookmarksPage() {
  const folders   = useBookmarksStore((s) => s.folders);
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const reading   = useBookmarksStore((s) => s.reading);
  const removeBm  = useBookmarksStore((s) => s.remove);
  const openWeb   = useTabStore((s) => s.openWeb);
  const ws        = useWorkspaceStore((s) => s.activeId);

  const [folder, setFolder] = useState('all');
  const [q, setQ] = useState('');
  const [view, setView] = useState('grid');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState(false);

  const list = useMemo(() => {
    let arr = bookmarks;
    if (folder !== 'all') arr = arr.filter((b) => b.folder === folder);
    if (q.trim()) {
      const t = q.toLowerCase();
      arr = arr.filter((b) => b.title.toLowerCase().includes(t) || b.url.toLowerCase().includes(t));
    }
    return arr;
  }, [bookmarks, folder, q]);

  return (
    <PageShell>
      <PageHeader
        title="Bookmarks"
        subtitle="All your saved pages in one place."
        right={
          <>
            <div className="relative hidden md:block">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input
                value={q} onChange={(e) => setQ(e.target.value)}
                placeholder="Search bookmarks"
                className="h-8 w-56 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60"
              />
            </div>
            <button onClick={() => setEditing((v) => !v)} className="v-pill text-[12px]">
              <Pencil size={12} /> {editing ? 'Done' : 'Edit'}
            </button>
            <button onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110">
              <Plus size={12} /> Add Bookmark
            </button>
          </>
        }
      />

      {bookmarks.length === 0 ? (
        <EmptyState onAdd={() => setShowAdd(true)} />
      ) : (
        <div className="grid grid-cols-12 gap-6">
          <aside className="col-span-12 md:col-span-3">
            <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Folders</div>
            <ul className="space-y-0.5">
              {folders.map((f) => {
                const count = f.id === 'all' ? bookmarks.length : bookmarks.filter((b) => b.folder === f.id).length;
                const active = f.id === folder;
                return (
                  <li key={f.id}>
                    <button
                      onClick={() => setFolder(f.id)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors',
                        active ? 'bg-card shadow-soft' : 'text-ink-soft hover:bg-muted/60 hover:text-ink'
                      )}
                    >
                      <Folder size={14} className={active ? 'text-accent' : 'text-ink-soft'} />
                      <span className="flex-1 truncate">{f.name}</span>
                      <span className="text-[10.5px] text-ink-soft">{count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <div className="col-span-12 md:col-span-9">
            <div className="mb-2 flex items-center justify-between text-[11.5px]">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">
                {folder === 'all' ? 'All Bookmarks' : folders.find((f) => f.id === folder)?.name}
                <span className="ml-1 text-ink-soft/70">({list.length})</span>
              </div>
              <div className="flex items-center gap-1.5 text-ink-soft">
                <button onClick={() => setView('grid')} className={cn('grid h-7 w-7 place-items-center rounded-md', view === 'grid' && 'bg-muted text-ink')}><LayoutGrid size={13} /></button>
                <button onClick={() => setView('list')} className={cn('grid h-7 w-7 place-items-center rounded-md', view === 'list' && 'bg-muted text-ink')}><ListIcon size={13} /></button>
              </div>
            </div>

            {list.length === 0 ? (
              <Card className="p-8 text-center text-[12.5px] text-ink-soft">
                Nothing in this folder yet.
              </Card>
            ) : view === 'grid' ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {list.map((b) => (
                  <Tile key={b.id} bookmark={b} editing={editing} onOpen={() => openWeb(b.url, ws)} onRemove={() => removeBm(b.id)} />
                ))}
              </div>
            ) : (
              <Card className="divide-y divide-border/60">
                {list.map((b) => (
                  <Row key={b.id} bookmark={b} editing={editing} onOpen={() => openWeb(b.url, ws)} onRemove={() => removeBm(b.id)} />
                ))}
              </Card>
            )}

            {reading.length > 0 && (
              <div className="mt-8 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-soft">
                <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Reading List</div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {reading.map((r) => (
                    <div key={r.id} className="flex items-start gap-3 rounded-xl border border-border/60 bg-app/60 p-3">
                      <div className="h-12 w-16 shrink-0 rounded-lg bg-gradient-to-br from-orange-300/70 to-rose-300/70" />
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 text-[12.5px] font-medium">{r.title}</div>
                        <div className="mt-0.5 text-[10.5px] text-ink-soft">{r.host}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <AddBookmarkDialog open={showAdd} onClose={() => setShowAdd(false)} />
    </PageShell>
  );
}

function EmptyState({ onAdd }) {
  return (
    <Card className="relative overflow-hidden p-10 text-center">
      <Illustration name="wave" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full opacity-50" />
      <div className="relative mx-auto max-w-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Star size={22} />
        </div>
        <div className="mt-3 font-serif-display text-2xl">No bookmarks yet</div>
        <p className="mt-1 text-[12.5px] text-ink-soft">
          Tap the star in the URL bar on any page, or add one manually below.
        </p>
        <button onClick={onAdd} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110">
          <Plus size={12} /> Add a bookmark
        </button>
      </div>
    </Card>
  );
}

function Tile({ bookmark, editing, onOpen, onRemove }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="group relative">
      <button onClick={editing ? undefined : onOpen}
        className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-border/60 bg-card p-3 text-center shadow-soft transition-shadow hover:shadow-pop"
      >
        <Favicon url={bookmark.url} src={bookmark.favicon} size={26} />
        <div className="line-clamp-1 w-full text-[11.5px] font-medium">{bookmark.title}</div>
        <div className="line-clamp-1 w-full text-[9.5px] text-ink-soft">{hostOf(bookmark.url)}</div>
      </button>
      <AnimatePresence>
        {editing && (
          <motion.button
            initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}
            onClick={onRemove}
            className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-rose-500 text-white shadow-soft"
            aria-label="Remove"
          ><X size={11} /></motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Row({ bookmark, editing, onOpen, onRemove }) {
  return (
    <div className="group flex items-center gap-3 p-3">
      <Favicon url={bookmark.url} src={bookmark.favicon} size={20} />
      <button onClick={editing ? undefined : onOpen} className="min-w-0 flex-1 text-left">
        <div className="truncate text-[12.5px] font-medium">{bookmark.title}</div>
        <div className="truncate text-[10.5px] text-ink-soft">{bookmark.url}</div>
      </button>
      {editing
        ? <button onClick={onRemove} className="grid h-7 w-7 place-items-center rounded-md text-rose-500 hover:bg-rose-500/10"><X size={13} /></button>
        : <ArrowUpRight size={13} className="text-ink-soft opacity-0 group-hover:opacity-100" aria-hidden />}
    </div>
  );
}

function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }

function AddBookmarkDialog({ open, onClose }) {
  const add = useBookmarksStore((s) => s.add);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');

  React.useEffect(() => { if (open) { setTitle(''); setUrl(''); } }, [open]);
  if (!open) return null;
  const validUrl = url.trim() && isUrlLike(url);

  const submit = () => {
    if (!validUrl) return;
    const u = url.startsWith('http') ? url : `https://${url}`;
    add({ title: title.trim() || undefined, url: u });
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm"
      >
        <motion.div
          initial={{ y: 8, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="w-[420px] max-w-[90vw] rounded-2xl border border-border bg-elevated p-5 shadow-pop"
        >
          <div className="mb-3 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted">
              {validUrl ? <Favicon url={url} size={22} /> : <Star size={16} className="text-ink-soft" />}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold">Add bookmark</div>
              <div className="truncate text-[10.5px] text-ink-soft">{validUrl ? hostOf(url) : 'paste a URL to fetch the icon'}</div>
            </div>
          </div>
          <label className="block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Name</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="(optional)"
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60" />
          </label>
          <label className="mt-3 block">
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="example.com" autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60" />
          </label>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button onClick={onClose} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <button onClick={submit} disabled={!validUrl}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft disabled:opacity-50">
              <Plus size={12} /> Add bookmark
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
