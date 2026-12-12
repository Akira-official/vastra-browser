import React, { useMemo, useRef, useState } from 'react';
import { Globe } from 'lucide-react';
import { cn } from '@/utils/cn';
import {
  bestFaviconUrl,
  faviconSources,
  hashHue,
  letterFor,
  markFaviconBad,
  markFaviconOk,
  normalizeHost,
} from '@/utils/favicon';

// Drop-in <Favicon/> — tries Google s2, falls through DuckDuckGo / origin
// /favicon.ico / Apple touch icons, and finally renders a gradient letter
// tile if every remote source fails. Caches winners in localStorage.

export function Favicon({ url, src, size = 18, rounded = true, className }) {
  const host = useMemo(() => normalizeHost(url || src || ''), [url, src]);
  // Always fetch a crisp, high-resolution icon (≥128px) so app tiles and
  // bookmarks render sharp on hi-DPI screens — never upscaled/blurry.
  const px = Math.max(128, size * 4);
  const sources = useMemo(() => faviconSources(host, px), [host, px]);

  // Caller may pass an explicit src (e.g. from the page-favicon-updated
  // event). Try that first, then the remote chain. Sit on the cached
  // winner if we have one.
  const initial = useMemo(() => {
    if (src) return src;
    return bestFaviconUrl(host, px);
  }, [src, host, px]);

  const [stage, setStage] = useState(0);   // index into [explicit, ...sources]
  const [failed, setFailed] = useState(false);
  const lastTried = useRef(initial);

  if (!host) {
    return <Globe size={size - 2} className={cn('text-ink-soft', className)} />;
  }

  if (failed) {
    const hue = hashHue(host);
    return (
      <span
        className={cn('inline-flex items-center justify-center text-[10px] font-semibold text-white', rounded && 'rounded-[5px]', className)}
        style={{
          width: size, height: size,
          background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 30) % 360} 65% 50%))`,
        }}
      >
        {letterFor(host)}
      </span>
    );
  }

  const candidates = src ? [src, ...sources] : sources;
  const current = candidates[stage] || candidates[candidates.length - 1];
  lastTried.current = current;

  return (
    <img
      src={current}
      alt=""
      width={size}
      height={size}
      draggable={false}
      referrerPolicy="no-referrer"
      onLoad={() => { if (current !== src) markFaviconOk(host, current); }}
      onError={() => {
        markFaviconBad(host, current);
        if (stage + 1 < candidates.length) setStage(stage + 1);
        else setFailed(true);
      }}
      className={cn(rounded && 'rounded-[5px]', className)}
      style={{ width: size, height: size }}
    />
  );
}
