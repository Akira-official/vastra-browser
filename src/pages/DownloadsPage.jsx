import React, { useMemo, useState, useRef } from 'react';
import {
  Search, FolderOpen, MoreHorizontal, Pause, Play, X, FileText, FileImage,
  FileVideo, FileSpreadsheet, File, Archive, Download as DownloadIcon, Trash2,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { useDownloadsStore } from '@/store/downloadsStore';
import { Illustration } from '@/components/ui/Illustration';
import { DownloadMenu } from '@/components/overlays/DownloadMenu';
import { cn } from '@/utils/cn';

const KB = 1024; const MB = KB * 1024; const GB = MB * 1024;
const fmtBytes = (n) => { n = Number(n) || 0;
  if (n < KB) return `${n} B`;
  if (n < MB) return `${(n / KB).toFixed(0)} KB`;
  if (n < GB) return `${(n / MB).toFixed(1)} MB`;
  return `${(n / GB).toFixed(2)} GB`;
};
const fmtSpeed = (bps) => bps ? `${fmtBytes(bps)}/s` : '';
const fmtAgo = (ts) => {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
};

const iconFor = (name) => {
  const e = (name || '').split('.').pop()?.toLowerCase();
  if (['png','jpg','jpeg','gif','webp','svg'].includes(e)) return { I: FileImage,       c: 'text-rose-500 bg-rose-500/10' };
  if (['mp4','mov','mkv','webm'].includes(e))               return { I: FileVideo,       c: 'text-violet-500 bg-violet-500/10' };
  if (['xls','xlsx','csv','ods'].includes(e))               return { I: FileSpreadsheet, c: 'text-emerald-500 bg-emerald-500/10' };
  if (['pdf'].includes(e))                                   return { I: FileText,        c: 'text-orange-500 bg-orange-500/10' };
  if (['zip','rar','7z'].includes(e))                        return { I: Archive,         c: 'text-amber-500 bg-amber-500/10' };
  return { I: File, c: 'text-ink-soft bg-muted' };
};

export function DownloadsPage() {
  const items = useDownloadsStore((s) => s.items);
  const clearCompleted = useDownloadsStore((s) => s.clearCompleted);
  const remove = useDownloadsStore((s) => s.remove);
  const [tab, setTab] = useState('All');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    let arr = items;
    if (tab === 'Active')    arr = arr.filter((i) => i.state === 'progressing' || i.state === 'paused');
    if (tab === 'Completed') arr = arr.filter((i) => i.state === 'completed');
    if (tab === 'Failed')    arr = arr.filter((i) => i.state === 'cancelled' || i.state === 'interrupted');
    if (q.trim()) {
      const t = q.toLowerCase();
      arr = arr.filter((i) => (i.name || '').toLowerCase().includes(t));
    }
    return arr;
  }, [items, tab, q]);

  const active    = filtered.filter((i) => i.state === 'progressing' || i.state === 'paused');
  const completed = filtered.filter((i) => i.state === 'completed');
  const failed    = filtered.filter((i) => i.state === 'cancelled' || i.state === 'interrupted');

  return (
    <PageShell>
      <PageHeader
        title="Downloads"
        subtitle="Manage your downloads and files."
        right={
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search downloads"
              className="h-8 w-64 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60"
            />
          </div>
        }
      />

      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px]">
          {['All','Active','Completed','Failed'].map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn('rounded-full border px-3 py-1',
              tab === t ? 'border-accent/40 bg-accent-soft text-accent' : 'border-border text-ink-soft hover:bg-muted')}>{t}</button>
          ))}
        </div>
        {completed.length > 0 && (
          <button onClick={clearCompleted} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">
            <Trash2 size={11} /> Clear completed
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {active.length > 0 && (
            <Section title={`Active (${active.length})`}>
              {active.map((it) => <Row key={it.id} item={it} onRemove={remove} />)}
            </Section>
          )}
          {completed.length > 0 && (
            <Section title={`Completed (${completed.length})`}>
              {completed.map((it) => <Row key={it.id} item={it} onRemove={remove} />)}
            </Section>
          )}
          {failed.length > 0 && (
            <Section title={`Failed (${failed.length})`}>
              {failed.map((it) => <Row key={it.id} item={it} onRemove={remove} />)}
            </Section>
          )}
        </>
      )}
    </PageShell>
  );
}

function EmptyState() {
  return (
    <Card className="relative overflow-hidden p-10 text-center">
      <Illustration name="wave" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full opacity-50" />
      <div className="relative mx-auto max-w-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
          <DownloadIcon size={22} />
        </div>
        <div className="mt-3 font-serif-display text-2xl">No downloads yet</div>
        <p className="mt-1 text-[12.5px] text-ink-soft">
          Files you download will appear here with live progress, speed, and a one-click open.
        </p>
      </div>
    </Card>
  );
}

function Section({ title, children }) {
  return (
    <div className="mb-5">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{title}</div>
      <Card className="divide-y divide-border/60">{children}</Card>
    </div>
  );
}

function Row({ item, onRemove }) {
  const { I, c } = iconFor(item.name);
  const total = item.totalBytes || 0;
  const received = item.receivedBytes || 0;
  const pct = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
  const progressing = item.state === 'progressing' || item.state === 'paused';
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuRect, setMenuRect] = useState(null);
  const moreRef = useRef(null);

  const pause  = () => window.vastra?.downloads?.pause(item.id);
  const resume = () => window.vastra?.downloads?.resume(item.id);
  const cancel = () => window.vastra?.downloads?.cancel(item.id);
  const openFile   = () => window.vastra?.downloads?.openFile(item.savePath);
  const openFolder = () => window.vastra?.downloads?.openFolder(item.savePath);

  const openMenu = () => {
    const r = moreRef.current?.getBoundingClientRect();
    if (r) setMenuRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    setMenuOpen(true);
  };

  return (
    <div className="flex items-center gap-3 p-3">
      <div className={cn('grid h-9 w-9 place-items-center rounded-lg', c)}>
        <I size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <button onClick={item.state === 'completed' ? openFile : undefined} className="block w-full truncate text-left text-[12.5px] font-medium hover:underline">
          {item.name}
        </button>
        <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-ink-soft">
          <span>{fmtBytes(received)}{total ? ` / ${fmtBytes(total)}` : ''}</span>
          <span>·</span>
          <span>{progressing ? fmtSpeed(item.bytesPerSec) : (item.endTs ? fmtAgo(item.endTs) : fmtAgo(item.startTs))}</span>
          {item.state === 'paused' && <><span>·</span><span className="text-amber-600">Paused</span></>}
          {progressing && item.state !== 'paused' && <><span>·</span><span className="text-accent">Downloading…</span></>}
        </div>
        {progressing && (
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="flex items-center gap-0.5 text-ink-soft">
        {progressing ? (
          <>
            {item.state === 'paused'
              ? <button onClick={resume} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><Play size={13} /></button>
              : <button onClick={pause}  className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><Pause size={13} /></button>}
            <button onClick={cancel} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><X size={13} /></button>
          </>
        ) : (
          <button onClick={openFolder} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><FolderOpen size={13} /></button>
        )}
        <span ref={moreRef}>
          <button onClick={openMenu} className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><MoreHorizontal size={13} /></button>
        </span>
        <DownloadMenu open={menuOpen} item={item} anchorRect={menuRect} onClose={() => setMenuOpen(false)} onRemove={() => onRemove(item.id)} />
      </div>
    </div>
  );
}
