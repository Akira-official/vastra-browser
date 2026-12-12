import React from 'react';
import { motion } from 'framer-motion';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { Pencil } from 'lucide-react';

const ITEMS = [
  { title: 'Design System — Project',     host: 'figma.com',     url: 'https://figma.com' },
  { title: 'Product Roadmap',              host: 'notion.so',     url: 'https://notion.so' },
  { title: 'Beautiful Free Images',        host: 'unsplash.com',  url: 'https://unsplash.com' },
  { title: 'Inbox · Mail',                 host: 'mail.google.com', url: 'https://mail.google.com' },
];

export function RecentActivity() {
  const navigateOrOpen = useTabStore((s) => s.navigateOrOpen);
  const ws = useWorkspaceStore((s) => s.activeId);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8">
      <div className="rounded-2xl border border-border/70 bg-card/80 p-3 shadow-soft">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Continue where you left off</div>
          <button className="inline-flex items-center gap-1 text-[11px] text-ink-soft hover:text-ink">
            <Pencil size={11} /> Edit widgets
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {ITEMS.map((it, i) => (
            <motion.button
              key={i}
              whileHover={{ y: -2 }}
              onClick={(e) => navigateOrOpen(it.url, ws, { forceNew: e.ctrlKey || e.metaKey })}
              className="flex items-center gap-2 rounded-xl border border-border/60 bg-app/60 p-2 text-left hover:bg-app"
            >
              <Favicon url={it.url} size={22} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium">{it.title}</div>
                <div className="truncate text-[10.5px] text-ink-soft">{it.host}</div>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}
