import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUIStore } from '@/store/uiStore';
import { createPortal } from 'react-dom';
import { Moon, Volume2, Columns2, Pin, Globe } from 'lucide-react';
import { useThumbStore } from '@/store/thumbStore';
import { useTabStore } from '@/store/tabStore';
import { PageIcon } from '../ui/PageIcon';
import { Favicon } from '../ui/Favicon';

// Chrome-style tab hover card: title, site and a thumbnail of the page as
// you last saw it. Replaces the native Windows tooltip on tab rows.
export function useTabHover(delay = 450) {
  const [hover, setHover] = useState(null); // { tab, rect }
  const timer = useRef(null);
  const onEnter = (tab, el) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const rect = el?.getBoundingClientRect?.();
      if (rect) setHover({ tabId: tab.id, rect });
    }, delay);
  };
  const onLeave = () => { clearTimeout(timer.current); setHover(null); };
  return { hover, onEnter, onLeave };
}

export function TabHoverCard({ hover, side = 'right' }) {
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === hover?.tabId));
  const inSplit = useTabStore((s) => s.split.ids.includes(hover?.tabId));
  const thumb = useThumbStore((s) => (hover ? s.thumbs[hover.tabId] : null));
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const visible = !!(hover && tab);
  // The card overlaps the page, and a web page is a native layer that would
  // paint over it — so freeze the page as a screenshot while the card shows.
  useEffect(() => {
    if (!visible) return undefined;
    setNativeOverlay('tab-hover', true);
    return () => setNativeOverlay('tab-hover', false);
  }, [visible, setNativeOverlay]);

  useLayoutEffect(() => {
    if (!hover || !ref.current) return;
    const w = ref.current.offsetWidth;
    const h = ref.current.offsetHeight;
    const r = hover.rect;
    let left = side === 'below' ? r.left : r.right + 10;
    let top = side === 'below' ? r.bottom + 8 : r.top - 6;
    left = Math.max(6, Math.min(left, window.innerWidth - w - 6));
    top = Math.max(6, Math.min(top, window.innerHeight - h - 6));
    setPos({ left, top });
  }, [hover, side, thumb]);

  if (!hover || !tab) return null;
  const host = (() => {
    if (tab.kind !== 'web') return `vastra://${tab.page || 'newtab'}`;
    try { return new URL(tab.url).hostname.replace(/^www\./, ''); } catch { return tab.url; }
  })();

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={pos}
      className="pointer-events-none fixed z-[210] w-[260px] overflow-hidden rounded-xl border border-border/80 bg-elevated shadow-pop animate-fade-in"
    >
      <div className="px-3 pb-2 pt-2.5">
        <div className="line-clamp-2 text-[12px] font-semibold leading-snug text-ink">{tab.title || 'New Tab'}</div>
        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-ink-soft">
          {tab.kind === 'page' ? <PageIcon page={tab.page} size={11} /> : <Favicon url={tab.url} src={tab.favicon} size={11} />}
          <span className="truncate">{host}</span>
        </div>
        {(tab.asleep || tab.audible || inSplit || tab.pinned) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {tab.pinned && <Badge icon={Pin} label="Pinned" />}
            {tab.asleep && <Badge icon={Moon} label="Asleep · saving memory" />}
            {tab.audible && <Badge icon={Volume2} label="Playing audio" />}
            {inSplit && <Badge icon={Columns2} label="In split view" />}
          </div>
        )}
      </div>
      {tab.kind === 'web' && (
        thumb
          ? <img src={thumb} alt="" className="block h-[146px] w-full border-t border-border/60 object-cover object-top" />
          : (
            <div className="grid h-[72px] place-items-center border-t border-border/60 bg-muted/40 text-ink-soft/60">
              <Globe size={20} />
            </div>
          )
      )}
    </div>,
    document.body,
  );
}

function Badge({ icon: Icon, label }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[9.5px] font-medium text-ink-soft">
      <Icon size={9} /> {label}
    </span>
  );
}
