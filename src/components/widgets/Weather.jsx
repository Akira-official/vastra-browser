import React from 'react';
import { Card } from '../ui/Card';
import { Cloud, CloudRain, Sun } from 'lucide-react';

const DAYS = [
  { d: 'Mon', i: Sun,      t: 26 },
  { d: 'Tue', i: Sun,      t: 27 },
  { d: 'Wed', i: Cloud,    t: 25 },
  { d: 'Thu', i: CloudRain,t: 23 },
  { d: 'Fri', i: Cloud,    t: 24 },
];

export function Weather() {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between p-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Weather</div>
          <div className="mt-1 text-3xl font-semibold">24°C</div>
          <div className="text-[11.5px] text-ink-soft">Partly cloudy</div>
          <div className="mt-1 text-[10.5px] text-ink-soft">Bangalore, India</div>
        </div>
        <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-amber-300/40 to-orange-400/40">
          <Cloud size={20} className="text-amber-500" />
        </div>
      </div>
      <div className="grid grid-cols-5 gap-1 border-t border-border/60 bg-muted/30 px-2 py-2 text-center text-[10.5px] text-ink-soft">
        {DAYS.map(({ d, i: Icon, t }) => (
          <div key={d} className="flex flex-col items-center gap-0.5">
            <span>{d}</span>
            <Icon size={13} className="text-ink-soft" />
            <span className="text-[10px] text-ink">{t}°</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
