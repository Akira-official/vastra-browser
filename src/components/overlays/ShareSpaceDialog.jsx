import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Share2, X, Copy, Check, Download, Link2, ShieldCheck } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { toast } from './Toast';
import { buildSpacePayload, encodeSpace, decodeSpace, importSpace } from '@/features/share/shareSpace';

// Share a space as a link, or import one a friend sent you.
export function ShareSpaceDialog() {
  const dialog = useUIStore((s) => s.shareDialog);
  const close = () => useUIStore.setState({ shareDialog: null });
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const ws = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === dialog?.workspaceId));
  const [link, setLink] = useState('');
  const [payload, setPayload] = useState(null);
  const [withNotes, setWithNotes] = useState(true);
  const [copied, setCopied] = useState(false);
  const [paste, setPaste] = useState('');
  const [incoming, setIncoming] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog) return undefined;
    setNativeOverlay('share-space', true);
    setCopied(false); setError(''); setPaste(dialog.link || ''); setIncoming(null);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); setNativeOverlay('share-space', false); };
  }, [dialog]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (dialog?.mode !== 'share' || !dialog.workspaceId) return;
    const p = buildSpacePayload(dialog.workspaceId, { includeNotes: withNotes });
    setPayload(p);
    encodeSpace(p).then(setLink).catch(() => setError("Couldn't build the link."));
  }, [dialog, withNotes]);

  useEffect(() => {
    if (dialog?.mode !== 'import' || !paste.trim()) { setIncoming(null); return; }
    decodeSpace(paste.trim()).then((d) => { setIncoming(d); setError(''); }).catch((e) => { setIncoming(null); setError(e.message); });
  }, [dialog, paste]);

  if (!dialog) return null;

  const copy = () => {
    window.vastra?.clipboard?.writeText?.(link) || navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const doImport = () => {
    if (!incoming) return;
    const created = importSpace(incoming);
    if (created) toast.success(`Added space “${created.name}” with ${incoming.t.length} tab${incoming.t.length === 1 ? '' : 's'}`);
    close();
  };

  return createPortal(
    <div className="fixed inset-0 z-[150] grid place-items-center p-6">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onMouseDown={close} />
      <div role="dialog" aria-label={dialog.mode === 'share' ? 'Share space' : 'Import a space'} className="relative w-full max-w-[520px] overflow-hidden rounded-2xl border border-border bg-elevated shadow-pop">
        <div className="flex items-center gap-2 border-b border-border/70 px-5 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent">{dialog.mode === 'share' ? <Share2 size={15} /> : <Download size={15} />}</span>
          <div className="flex-1">
            <div className="text-[14px] font-semibold text-ink">{dialog.mode === 'share' ? `Share “${ws?.name || 'space'}”` : 'Import a shared space'}</div>
            <div className="text-[11px] text-ink-soft">{dialog.mode === 'share' ? 'Send this link to a friend. They get your tabs (and notes) as a new space.' : 'Paste a Vastra space link someone sent you.'}</div>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={15} /></button>
        </div>

        {dialog.mode === 'share' ? (
          <div className="space-y-3 p-5">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
              <Link2 size={13} className="shrink-0 text-ink-soft" />
              <input readOnly value={link} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none" data-composite-input="true" />
              <button type="button" onClick={copy} disabled={!link} className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-accent-fg disabled:opacity-50">
                {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-ink">
              <input type="checkbox" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} className="accent-[rgb(var(--accent))]" />
              Include my notes on these pages ({payload?.o?.length || 0})
            </label>
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-muted/40 p-2">
              {(payload?.t || []).map((t) => (
                <li key={t.u} className="flex items-center gap-2 text-[11.5px]"><Favicon url={t.u} size={12} /><span className="min-w-0 flex-1 truncate text-ink">{t.t || t.u}</span></li>
              ))}
              {!payload?.t?.length && <li className="text-[11.5px] text-ink-soft">This space has no web pages open to share.</li>}
            </ul>
            <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-ink-soft"><ShieldCheck size={12} className="mt-0.5 shrink-0 text-emerald-500" /> Everything is inside the link itself — nothing is uploaded or stored on any server. Anyone with the link can see these pages.</p>
          </div>
        ) : (
          <div className="space-y-3 p-5">
            <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="https://vastra.vyomagroup.online/share.html#s=…" autoFocus data-composite-input="true"
              className="h-10 w-full rounded-xl border border-border bg-card px-3 font-mono text-[11px] text-ink outline-none focus:border-accent/60" />
            {error && paste && <p className="text-[11px] text-rose-500">{error}</p>}
            {incoming && (
              <div className="rounded-xl bg-muted/40 p-3">
                <div className="mb-1.5 text-[12.5px] font-semibold text-ink">{incoming.n} · {incoming.t.length} tabs{incoming.o.length ? ` · ${incoming.o.length} notes` : ''}</div>
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {incoming.t.map((t) => <li key={t.u} className="flex items-center gap-2 text-[11.5px]"><Favicon url={t.u} size={12} /><span className="min-w-0 flex-1 truncate">{t.t || t.u}</span></li>)}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="rounded-lg px-3 py-2 text-[12px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
              <button type="button" onClick={doImport} disabled={!incoming} className="rounded-lg bg-accent px-4 py-2 text-[12px] font-semibold text-accent-fg disabled:opacity-50">Add as a new space</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
