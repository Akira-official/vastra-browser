import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Trash2, History as HistoryIcon, X, MoreHorizontal } from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Favicon } from '@/components/ui/Favicon';
import { Illustration } from '@/components/ui/Illustration';
import { useHistoryStore } from '@/store/historyStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';

export function HistoryPage() {
  const entries  = useHistoryStore((s) => s.entries);
  const recent   = useHistoryStore((s) => s.recentlyClosed);
  const clear    = useHistoryStore((s) => s.clear);
  const openWeb  = useTabStore((s) => s.openWeb);
  const ws       = useWorkspaceStore((s) => s.activeId);
  const [q, setQ] = useState('');

  const filtered = useMemo(
    () => entries.filter((e) => !q.trim() || e.title.toLowerCase().includes(q.toLowerCase()) || e.url.toLowerCase().includes(q.toLowerCase())),
    [entries, q]
  );

  // Group by day key for headers ("today", "yesterday", "May 22", ...).
  const grouped = useMemo(() => {
    const groups = new Map();
    for (const e of filtered) {
      if (!groups.has(e.day)) groups.set(e.day, []);
      groups.get(e.day).push(e);
    }
    return Array.from(groups.entries());
  }, [filtered]);

  return (
    <PageShell>
      <PageHeader
        title="History"
        subtitle="Your browsing journeys."
        right={
          <>
            <div className="relative hidden md:block">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
              <input value={q} onChange={(e) => setQ(e.target.value)}
                placeholder="Search history"
                className="h-8 w-64 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60"
              />
            </div>
            {entries.length > 0 && (
              <button onClick={clear} className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1.5 text-[12px] font-medium text-accent hover:bg-accent-soft/70">
                <Trash2 size={12} /> Clear History
              </button>
            )}
          </>
        }
      />

      {entries.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 md:col-span-8">
            {grouped.map(([day, items]) => (
              <Section key={day} title={dayHeader(day)} items={items} onOpen={(url) => openWeb(url, ws)} />
            ))}

            {recent.length > 0 && (
              <div className="mt-6">
                <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Recently Closed</div>
                <Card className="p-2">
                  {recent.map((r) => (
                    <button key={r.id} onClick={() => openWeb(r.url, ws)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted/60">
                      <Favicon url={r.url} src={r.favicon} size={18} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px]">{r.title}</div>
                        <div className="truncate text-[10.5px] text-ink-soft">{r.url}</div>
                      </div>
                      <X size={12} className="text-ink-soft" />
                    </button>
                  ))}
                </Card>
              </div>
            )}
          </div>

          <aside className="col-span-12 md:col-span-4">
            <Card className="p-4">
              <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Your Activity</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Pages" value={entries.length} />
                <Stat label="Sites" value={new Set(entries.map((e) => hostOf(e.url))).size} />
                <Stat label="Today" value={entries.filter((e) => e.day === 'today').length} />
              </div>
            </Card>
          </aside>
        </div>
      )}
    </PageShell>
  );
}

function dayHeader(day) {
  if (day === 'today') return 'Today';
  if (day === 'yesterday') return 'Yesterday';
  return day;
}
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }

function Section({ title, items, onOpen }) {
  return (
    <div className="mb-6">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{title}</div>
      <Card className="p-1">
        {items.map((e) => (
          <motion.button key={e.id} whileHover={{ x: 2 }} onClick={() => onOpen(e.url)}
            className="group flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted/60">
            <Favicon url={e.url} src={e.favicon} size={18} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-medium">{e.title}</div>
              <div className="truncate text-[10.5px] text-ink-soft">{e.url}</div>
            </div>
            <span className="hidden text-[10.5px] text-ink-soft md:inline">{e.time}</span>
            <MoreHorizontal size={14} className="text-ink-soft opacity-0 group-hover:opacity-100" />
          </motion.button>
        ))}
      </Card>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-border/60 bg-app/60 p-3">
      <div className="font-serif-display text-2xl text-ink">{value}</div>
      <div className="text-[10.5px] text-ink-soft">{label}</div>
    </div>
  );
}

function EmptyState() {
  return (
    <Card className="relative overflow-hidden p-10 text-center">
      <Illustration name="wave" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full opacity-50" />
      <div className="relative mx-auto max-w-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent">
          <HistoryIcon size={22} />
        </div>
        <div className="mt-3 font-serif-display text-2xl">Your history is empty</div>
        <p className="mt-1 text-[12.5px] text-ink-soft">
          Sites you visit will appear here, grouped by day. Search across the full list with Ctrl+K.
        </p>
      </div>
    </Card>
  );
}
