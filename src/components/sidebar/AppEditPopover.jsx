import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAppsStore, APP_SUGGESTIONS, normalizeAppUrl, nameFromUrl } from '@/store/appsStore';
import { useUIStore } from '@/store/uiStore';
import { Favicon } from '../ui/Favicon';
import { cn } from '@/utils/cn';

// Small popover beside the sidebar for adding or editing an Essentials app.
// `anchor` is the tile's DOMRect; `appId` null means "add".
export function AppEditPopover({ anchor, appId, onClose }) {
  const apps = useAppsStore((s) => s.apps);
  const app = apps.find((a) => a.id === appId) || null;
  const index = app ? apps.indexOf(app) : -1;
  const [name, setName] = useState(app?.name || '');
  const [url, setUrl] = useState(app?.url || '');
  const [error, setError] = useState('');
  const ref = useRef(null);
  const urlRef = useRef(null);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);

  useEffect(() => {
    // The page is a native layer above the DOM: freeze it while we're open.
    setNativeOverlay('app-edit', true);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    setTimeout(() => urlRef.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      setNativeOverlay('app-edit', false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const store = useAppsStore.getState();
  const taken = new Set(apps.map((a) => { try { return new URL(a.url).hostname.replace(/^www\./, ''); } catch { return a.url; } }));
  const suggestions = APP_SUGGESTIONS.filter((s) => {
    try { return !taken.has(new URL(s.url).hostname.replace(/^www\./, '')); } catch { return true; }
  }).filter((s, i, arr) => arr.findIndex((x) => x.url === s.url) === i).slice(0, 9);

  const save = (e) => {
    e?.preventDefault();
    const href = normalizeAppUrl(url);
    if (!href) { setError('Enter a web address, like notion.so'); return; }
    if (app) store.updateApp(app.id, { name, url: href });
    else store.addApp({ name, url: href });
    onClose();
  };
  const pick = (s) => {
    if (app) store.updateApp(app.id, { name: s.name, url: s.url });
    else store.addApp(s);
    onClose();
  };

  // Sit just right of the tile, kept on screen.
  const top = Math.max(8, Math.min((anchor?.top || 80) - 6, window.innerHeight - 360));
  const left = Math.min((anchor?.right || 200) + 10, window.innerWidth - 300);
  const previewUrl = normalizeAppUrl(url);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={app ? `Edit ${app.name}` : 'Add an app'}
      style={{ top, left }}
      className="fixed z-[160] w-[284px] rounded-2xl border border-border bg-elevated p-3 text-ink shadow-pop"
    >
      <div className="mb-2.5 flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-card">
          {previewUrl ? <Favicon url={app?.icon && app.url === previewUrl ? app.icon : previewUrl} size={16} /> : <span className="text-[15px] text-ink-soft">+</span>}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{app ? 'Edit app' : 'Add an app'}</div>
          <div className="text-[11px] text-ink-soft">{app ? 'Change it, move it or remove it' : `${apps.length} of 6 slots used`}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink"><X size={14} /></button>
      </div>

      <form onSubmit={save} className="space-y-2">
        <label className="block">
          <span className="text-[10.5px] font-medium uppercase tracking-wider text-ink-soft">Address</span>
          <input
            ref={urlRef}
            value={url}
            onChange={(e) => { setUrl(e.target.value); setError(''); }}
            placeholder="notion.so"
            spellCheck={false}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2.5 text-[12.5px] outline-none placeholder:text-ink-soft/70 focus:border-accent/70"
          />
        </label>
        <label className="block">
          <span className="text-[10.5px] font-medium uppercase tracking-wider text-ink-soft">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={previewUrl ? nameFromUrl(previewUrl) : 'Notion'}
            maxLength={30}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-2.5 text-[12.5px] outline-none placeholder:text-ink-soft/70 focus:border-accent/70"
          />
        </label>
        {error && <p className="text-[11.5px] text-rose-500">{error}</p>}
        <div className="flex items-center gap-1.5 pt-1">
          {app && (
            <>
              <button type="button" onClick={() => { store.removeApp(app.id); onClose(); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-rose-500 hover:bg-rose-500/10">
                <Trash2 size={13} /> Remove
              </button>
              <button type="button" disabled={index <= 0} onClick={() => store.moveApp(app.id, -1)} aria-label="Move left" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-30"><ChevronLeft size={14} /></button>
              <button type="button" disabled={index >= apps.length - 1} onClick={() => store.moveApp(app.id, 1)} aria-label="Move right" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-30"><ChevronRight size={14} /></button>
            </>
          )}
          <button type="submit" className="ml-auto inline-flex h-8 items-center rounded-lg bg-accent px-3.5 text-[12px] font-semibold text-accent-fg hover:opacity-90">
            {app ? 'Save' : 'Add'}
          </button>
        </div>
      </form>

      {suggestions.length > 0 && (
        <div className="mt-3 border-t border-border/60 pt-2.5">
          <div className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-ink-soft">{app ? 'Or swap for' : 'Popular'}</div>
          <div className="grid grid-cols-3 gap-1">
            {suggestions.map((s) => (
              <button
                key={s.url}
                type="button"
                onClick={() => pick(s)}
                className={cn('flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-left text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink')}
              >
                <Favicon url={s.icon || s.url} size={14} />
                <span className="truncate">{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
