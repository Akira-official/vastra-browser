import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pencil, Check, X, Plus, RotateCcw } from 'lucide-react';
import { useGoogleAppsStore, GOOGLE_APPS, MAX_FAVORITES, normalizeSiteUrl } from '@/store/googleAppsStore';
import { useSessionStore } from '@/store/sessionStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { Avatar } from '../ui/Avatar';
import { Favicon } from '../ui/Favicon';
import { cn } from '@/utils/cn';

function DotsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      {[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.1" />))}
    </svg>
  );
}

// Icon for one app tile: the Google product logo, your avatar for Account,
// or the site's favicon for your own additions.
function AppIcon({ app, size = 40 }) {
  const name = useSessionStore((s) => s.profile?.name || s.user?.name || 'Account');
  const avatar = useSessionStore((s) => s.profile?.avatar || s.user?.avatar || null);
  if (app.avatar) return <Avatar name={name} src={avatar} size={size} />;
  if (app.icon) return <img src={app.icon} alt="" width={size} height={size} className="object-contain" draggable={false} />;
  return <span className="grid place-items-center rounded-xl bg-muted" style={{ width: size, height: size }}><Favicon url={app.url} size={Math.round(size * 0.6)} /></span>;
}

// Chrome-style top-right bar for Home and New Tab: Gmail, Images, the Google
// apps launcher (9 dots) with editable favorites, and your avatar.
export function GoogleBar({ className }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [site, setSite] = useState({ name: '', url: '' });
  const [dragId, setDragId] = useState(null);
  const ref = useRef(null);
  const favorites = useGoogleAppsStore((s) => s.favorites);
  const custom = useGoogleAppsStore((s) => s.custom);
  const store = useGoogleAppsStore.getState();
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  const user = useSessionStore((s) => s.user);
  const profileName = useSessionStore((s) => s.profile?.name || s.user?.name || 'Vastra');
  const profileAvatar = useSessionStore((s) => s.profile?.avatar || s.user?.avatar || null);

  useEffect(() => {
    if (!open) { setEditing(false); setAdding(false); return undefined; }
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const go = (url) => { setOpen(false); navigateOrOpen(url, ws); };
  const favApps = favorites.map((id) => store.byId(id)).filter(Boolean);
  const more = GOOGLE_APPS.filter((a) => !favorites.includes(a.id));
  const full = favorites.length >= MAX_FAVORITES;
  const saveSite = (e) => {
    e.preventDefault();
    if (!normalizeSiteUrl(site.url)) return;
    store.addCustom(site);
    setSite({ name: '', url: '' });
    setAdding(false);
  };

  const tile = (app, { fav }) => (
    <div
      key={app.id}
      draggable={editing && fav}
      onDragStart={() => setDragId(app.id)}
      onDragOver={(e) => { if (editing && fav && dragId) e.preventDefault(); }}
      onDrop={() => { if (dragId && dragId !== app.id) store.moveFavorite(dragId, favorites.indexOf(app.id)); setDragId(null); }}
      onDragEnd={() => setDragId(null)}
      className={cn('group/app relative', dragId === app.id && 'opacity-40')}
    >
      <button
        type="button"
        onClick={() => (editing ? (fav ? null : !full && store.addFavorite(app.id)) : go(app.url))}
        title={app.name}
        className={cn(
          'flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 pb-2 pt-3 transition-colors',
          editing ? (fav ? 'cursor-grab' : 'hover:bg-muted/70') : 'hover:bg-muted/70',
          editing && fav && 'animate-[v-wiggle_0.5s_ease-in-out_infinite_alternate]',
        )}
      >
        <AppIcon app={app} />
        <span className="w-full truncate px-0.5 text-center text-[12px] text-ink">{app.short || app.name}</span>
      </button>
      {editing && fav && (
        <button type="button" onClick={() => store.removeFavorite(app.id)} aria-label={`Remove ${app.name}`}
          className="absolute right-2 top-1.5 grid h-5 w-5 place-items-center rounded-full border border-border bg-elevated text-ink-soft shadow-sm hover:text-rose-500">
          <X size={11} />
        </button>
      )}
      {editing && !fav && !full && (
        <span className="pointer-events-none absolute right-2 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-fg shadow-sm"><Plus size={11} /></span>
      )}
    </div>
  );

  return (
    <div ref={ref} className={cn(className || 'relative', 'flex items-center gap-1 text-[13px]')}>
      <button type="button" onClick={() => go('https://mail.google.com/')} className="rounded-full px-2.5 py-1.5 text-ink hover:underline">Gmail</button>
      <button type="button" onClick={() => go('https://www.google.com/imghp')} className="rounded-full px-2.5 py-1.5 text-ink hover:underline">Images</button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Google apps"
        aria-expanded={open}
        title="Google apps"
        className={cn('grid h-10 w-10 place-items-center rounded-full text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink', open && 'bg-muted/80 text-ink')}
      >
        <DotsIcon />
      </button>
      <button
        type="button"
        onClick={() => useUIStore.getState().toggleProfile('toolbar')}
        aria-label="Profile"
        title={user?.plan?.name ? `${profileName} · ${user.plan.name}` : profileName}
        className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted/70"
      >
        <Avatar name={profileName} src={profileAvatar} size={user?.plan ? 26 : 32} plan={user?.plan} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.2, 0.7, 0.2, 1] }}
            role="dialog"
            aria-label="Google apps"
            className="absolute right-0 top-12 z-40 max-h-[min(640px,calc(100vh-140px))] w-[360px] origin-top-right overflow-y-auto rounded-[28px] border border-border bg-elevated p-2 shadow-pop [scrollbar-width:thin]"
          >
            <div className="rounded-[22px] bg-muted/55 p-2 pb-1">
              <div className="flex items-center justify-between px-2 pb-1 pt-1">
                <span className="text-[17px] font-medium text-ink">Your favorites</span>
                <div className="flex items-center gap-1">
                  {editing && (
                    <button type="button" onClick={() => store.reset()} title="Reset to default" aria-label="Reset favorites"
                      className="grid h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-card hover:text-ink"><RotateCcw size={15} /></button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setEditing((v) => !v); setAdding(false); }}
                    aria-label={editing ? 'Done editing' : 'Edit favorites'}
                    title={editing ? 'Done' : 'Edit favorites'}
                    className={cn('grid h-10 w-10 place-items-center rounded-2xl transition-colors', editing ? 'bg-accent text-accent-fg' : 'bg-card/80 text-ink-soft hover:text-ink')}
                  >
                    {editing ? <Check size={16} /> : <Pencil size={15} />}
                  </button>
                </div>
              </div>
              {editing && <p className="px-2 pb-1 text-[11.5px] text-ink-soft">Drag to reorder, × to remove, or tap an app below to add it.</p>}
              <div className="grid grid-cols-3">
                {favApps.map((a) => tile(a, { fav: true }))}
                {editing && !full && !adding && (
                  <button type="button" onClick={() => setAdding(true)}
                    className="flex flex-col items-center gap-1.5 rounded-2xl px-1 pb-2 pt-3 text-ink-soft hover:bg-muted/70 hover:text-ink">
                    <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-dashed border-border"><Plus size={16} /></span>
                    <span className="text-[12px]">Add a site</span>
                  </button>
                )}
              </div>
              {adding && (
                <form onSubmit={saveSite} className="mx-1 mb-2 mt-1 space-y-1.5 rounded-2xl bg-card/80 p-2.5">
                  <input autoFocus value={site.url} onChange={(e) => setSite({ ...site, url: e.target.value })} placeholder="Address, e.g. notion.so" spellCheck={false}
                    className="h-9 w-full rounded-lg border border-border bg-elevated px-2.5 text-[12.5px] outline-none focus:border-accent/70" />
                  <input value={site.name} onChange={(e) => setSite({ ...site, name: e.target.value })} placeholder="Name (optional)" maxLength={24}
                    className="h-9 w-full rounded-lg border border-border bg-elevated px-2.5 text-[12.5px] outline-none focus:border-accent/70" />
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={() => setAdding(false)} className="h-8 rounded-lg px-3 text-[12px] text-ink-soft hover:bg-muted">Cancel</button>
                    <button type="submit" disabled={!normalizeSiteUrl(site.url)} className="h-8 rounded-lg bg-accent px-3.5 text-[12px] font-semibold text-accent-fg disabled:opacity-40">Add</button>
                  </div>
                </form>
              )}
            </div>

            {more.length > 0 && (
              <div className="grid grid-cols-3 px-2 pb-1 pt-2">
                {more.map((a) => tile(a, { fav: false }))}
              </div>
            )}
            {custom.length === 0 && !editing && (
              <p className="px-4 pb-2 pt-1 text-center text-[11px] text-ink-soft">Tap the pencil to change your favorites or add your own sites.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
