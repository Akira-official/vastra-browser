import React from 'react';
import { Card } from '../ui/Card';

const ITEMS = [
  { title: 'Product design review',     time: 'Today · 3 PM' },
  { title: 'Design system updates',     time: 'Wed · 11 AM' },
  { title: 'Marketing strategy brainstorming', time: 'Thu · 2 PM' },
];

export function ProductivityList() {
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Productivity</div>
        <button className="text-[11px] text-ink-soft hover:text-ink">View all tasks</button>
      </div>
      <ul className="space-y-1.5">
        {ITEMS.map((it, i) => (
          <li key={i} className="flex items-start justify-between gap-3 rounded-lg p-1.5 hover:bg-muted/60">
            <div className="min-w-0">
              <div className="truncate text-[12.5px] font-medium">{it.title}</div>
              <div className="text-[10.5px] text-ink-soft">{it.time}</div>
            </div>
            <input type="checkbox" className="mt-1 h-3.5 w-3.5 rounded border-border accent-[color:rgb(var(--accent))]" />
          </li>
        ))}
      </ul>
    </Card>
  );
}
