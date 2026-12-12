import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/utils/cn';

// Theme-aware tooltip. Rendered in a portal with fixed positioning so it is
// never clipped by an overflow-hidden parent (the sidebar) and never trapped
// under a sibling stacking context. Colors use the elevated surface + ink so
// it stays readable in both light and dark themes.
export function Tooltip({ label, side = 'right', children, className }) {
  const anchorRef = useRef(null);
  const [pos, setPos] = useState(null);

  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (rect) setPos(rect);
  };
  const hide = () => setPos(null);

  return (
    <span
      ref={anchorRef}
      className={cn('relative inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      // Keyboard focus only: a mouse click also focuses the button, and
      // showing on that focus left tooltips stuck open after clicking.
      onFocus={(e) => { if (e.target?.matches?.(':focus-visible')) show(); }}
      onBlur={hide}
      onPointerDown={hide}
    >
      {children}
      {pos && label && createPortal(<TooltipBubble rect={pos} side={side} label={label} />, document.body)}
    </span>
  );
}

function TooltipBubble({ rect, side, label }) {
  const ref = useRef(null);
  const [style, setStyle] = useState({ left: -9999, top: -9999 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 8;
    let left;
    let top;
    if (side === 'left') { left = rect.left - w - gap; top = rect.top + rect.height / 2 - h / 2; }
    else if (side === 'top') { left = rect.left + rect.width / 2 - w / 2; top = rect.top - h - gap; }
    else if (side === 'bottom') { left = rect.left + rect.width / 2 - w / 2; top = rect.bottom + gap; }
    else { left = rect.right + gap; top = rect.top + rect.height / 2 - h / 2; }
    const maxX = window.innerWidth - w - 6;
    const maxY = window.innerHeight - h - 6;
    setStyle({ left: Math.max(6, Math.min(left, maxX)), top: Math.max(6, Math.min(top, maxY)) });
  }, [rect, side, label]);

  return (
    <span
      ref={ref}
      role="tooltip"
      style={style}
      className={cn(
        'pointer-events-none fixed z-[200] whitespace-nowrap rounded-md border border-border/80 px-2 py-1',
        'bg-elevated text-[11px] font-medium text-ink shadow-pop animate-fade-in',
      )}
    >
      {label}
    </span>
  );
}
