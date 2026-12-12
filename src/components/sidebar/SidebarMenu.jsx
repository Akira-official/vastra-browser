import React, { useRef, useState } from 'react';
import { Menu as MenuIcon } from 'lucide-react';
import { MoreMenu } from '../overlays/MoreMenu';
import { Tooltip } from '../ui/Tooltip';
import { cn } from '@/utils/cn';

// Sidebar menu button. It opens the same full browser menu as the toolbar's
// ⋮ button, as a floating popover. (The old inline list pushed the sidebar
// content down and snapped shut on every click, which read as the sidebar
// jumping back.)
//  - placement "up": from the bottom bar, the menu grows upward.
//  - placement "right": from the collapsed rail, it opens to the right.
export function SidebarMenu({ placement = 'up', className }) {
  const btnRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState(null);

  const toggle = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      setAnchor(placement === 'up'
        ? { placement: 'top-start', top: r.top, bottom: r.bottom, left: r.left, right: r.right }
        // MoreMenu's default placement is "below, right-aligned"; this
        // synthetic rect puts the menu's top-left just right of the button.
        : { top: r.top, bottom: r.top - 7, left: r.right + 8, right: r.right + 8 + 330 });
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <Tooltip label="Menu" side={placement === 'up' ? 'top' : 'right'}>
        <button
          ref={btnRef}
          type="button"
          onClick={toggle}
          aria-label="Open browser menu"
          aria-expanded={open}
          className={cn(
            'grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink',
            open && 'bg-muted/80 text-ink',
            className,
          )}
        >
          <MenuIcon size={15} strokeWidth={1.8} />
        </button>
      </Tooltip>
      <MoreMenu open={open} anchorRect={anchor} onClose={() => setOpen(false)} />
    </>
  );
}
