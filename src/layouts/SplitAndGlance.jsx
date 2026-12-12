import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { X, Maximize2, Columns2, Rows2, LayoutGrid, ExternalLink } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { Favicon } from '@/components/ui/Favicon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/utils/cn';

// Measures a set of DOM slots and tells the main process to lay the matching
// web views over them. Re-measures on resize and whenever `deps` change.
function usePanes(slots, { enabled, radius = 8, deps = [] }) {
  useLayoutEffect(() => {
    if (!enabled || !window.vastra?.tabs?.setPanes) return undefined;
    const push = () => {
      const panes = slots.current
        .filter((s) => s?.el && s.id)
        .map((s) => {
          const r = s.el.getBoundingClientRect();
          return { id: s.id, x: r.left, y: r.top, width: r.width, height: r.height, radius };
        });
      window.vastra.tabs.setPanes(panes);
    };
    push();
    // A second pass after layout/animation settles.
    const t = setTimeout(push, 180);
    const ro = new ResizeObserver(push);
    slots.current.forEach((s) => s?.el && ro.observe(s.el));
    window.addEventListener('resize', push);
    return () => { clearTimeout(t); ro.disconnect(); window.removeEventListener('resize', push); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, radius, ...deps]);
}

// ---------------------------------------------------------------------------
// Split view: up to four web tabs side by side. Each pane has a slim header
// (site, title, remove-from-split); the focused pane gets an accent outline.
export function SplitView({ ids, layout, activeId, frozen }) {
  const tabs = useTabStore((s) => s.tabs);
  const setActive = useTabStore((s) => s.setActive);
  const removeFromSplit = useTabStore((s) => s.removeFromSplit);
  const clearSplit = useTabStore((s) => s.clearSplit);
  const setSplitLayout = useTabStore((s) => s.setSplitLayout);
  const slots = useRef([]);
  const [snapshots, setSnapshots] = useState({});
  const paneTabs = ids.map((id) => tabs.find((t) => t.id === id)).filter(Boolean);

  // A popover is open over the split: freeze every pane as a screenshot.
  useEffect(() => {
    if (!frozen || !window.vastra) { setSnapshots({}); return undefined; }
    let cancelled = false;
    Promise.all(ids.map((id) => window.vastra.tabs.capture?.(id).then((img) => [id, img]).catch(() => [id, null])))
      .then((pairs) => {
        if (cancelled) return;
        setSnapshots(Object.fromEntries(pairs));
        window.vastra.tabs.hide();
      });
    return () => { cancelled = true; };
  }, [frozen, ids.join('|')]);

  useEffect(() => {
    if (!frozen && window.vastra) window.vastra.tabs.show();
  }, [frozen]);

  usePanes(slots, { enabled: !frozen, radius: 7, deps: [ids.join('|'), layout] });

  const gridClass = layout === 'rows'
    ? 'grid-flow-row'
    : layout === 'grid'
      ? 'grid-cols-2 grid-rows-2'
      : 'grid-flow-col auto-cols-fr';

  return (
    <div className="absolute inset-0 flex flex-col bg-frame">
      <div className={cn('grid min-h-0 flex-1 gap-1.5 p-1.5', gridClass)} style={layout === 'rows' ? { gridTemplateRows: `repeat(${paneTabs.length}, minmax(0, 1fr))` } : undefined}>
        {paneTabs.map((tab, i) => {
          const active = tab.id === activeId;
          return (
            <div
              key={tab.id}
              className={cn(
                'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[10px] border bg-app transition-colors',
                active ? 'border-accent/70 shadow-[0_0_0_1px_rgb(var(--accent)/0.35)]' : 'border-border/60',
              )}
            >
              <div
                className="flex h-7 shrink-0 cursor-default items-center gap-1.5 border-b border-border/50 px-2 text-[11px]"
                onMouseDown={() => !active && setActive(tab.id)}
              >
                <Favicon url={tab.url} src={tab.favicon} size={12} />
                <span className={cn('min-w-0 flex-1 truncate', active ? 'text-ink' : 'text-ink-soft')}>{tab.title || tab.url}</span>
                {i === 0 && (
                  <div className="flex items-center gap-0.5">
                    <PaneButton label="Side by side" onClick={() => setSplitLayout('cols')} active={layout === 'cols'}><Columns2 size={11} /></PaneButton>
                    <PaneButton label="Stacked" onClick={() => setSplitLayout('rows')} active={layout === 'rows'}><Rows2 size={11} /></PaneButton>
                    {paneTabs.length >= 3 && (
                      <PaneButton label="Grid" onClick={() => setSplitLayout('grid')} active={layout === 'grid'}><LayoutGrid size={11} /></PaneButton>
                    )}
                    <PaneButton label="Close split view" onClick={clearSplit}><Maximize2 size={11} /></PaneButton>
                  </div>
                )}
                <PaneButton label="Remove from split" onClick={() => removeFromSplit(tab.id)}><X size={11} /></PaneButton>
              </div>
              <div
                ref={(el) => { slots.current[i] = { id: tab.id, el }; }}
                className="relative min-h-0 flex-1"
                style={snapshots[tab.id] ? {
                  backgroundImage: `url(${snapshots[tab.id]})`, backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat',
                } : undefined}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PaneButton({ label, onClick, active, children }) {
  return (
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClick(); }}
        aria-label={label}
        className={cn(
          'grid h-5 w-5 place-items-center rounded text-ink-soft transition-colors hover:bg-muted hover:text-ink',
          active && 'bg-muted text-ink',
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// Glance: a floating preview of a link over the dimmed current page. Expand
// turns it into a normal tab; Split puts it beside the page; click outside or
// press Escape to close.
export function GlanceLayer({ glance, background, frozen }) {
  const closeGlance = useTabStore((s) => s.closeGlance);
  const expandGlance = useTabStore((s) => s.expandGlance);
  const addToSplit = useTabStore((s) => s.addToSplit);
  const setActive = useTabStore((s) => s.setActive);
  const slots = useRef([]);

  useEffect(() => {
    if (!window.vastra) return;
    if (frozen) window.vastra.tabs.hide();
    else window.vastra.tabs.show();
  }, [frozen]);

  usePanes(slots, { enabled: !frozen, radius: 10, deps: [glance.id] });

  const host = (() => { try { return new URL(glance.url).hostname.replace(/^www\./, ''); } catch { return glance.url; } })();

  const split = () => {
    const parentId = glance.glanceParentId;
    useTabStore.getState().update(glance.id, { glance: false, glanceParentId: null });
    if (parentId) setActive(parentId);
    if (!addToSplit(glance.id)) expandGlance(glance.id);
  };

  return (
    <div className="absolute inset-0">
      {background}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onMouseDown={closeGlance}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className="absolute inset-x-[6%] inset-y-[5%] flex flex-col overflow-hidden rounded-2xl border border-border bg-app shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
        role="dialog"
        aria-label={`Glance: ${glance.title || host}`}
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 bg-elevated px-3">
          <Favicon url={glance.url} src={glance.favicon} size={14} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-medium text-ink">{glance.title || host}</div>
            <div className="truncate text-[10px] text-ink-soft">{host}</div>
          </div>
          <GlanceButton label="Open in split view" onClick={split}><Columns2 size={14} /></GlanceButton>
          <GlanceButton label="Open as a tab" onClick={() => expandGlance(glance.id)}><ExternalLink size={14} /></GlanceButton>
          <GlanceButton label="Close (Esc)" onClick={closeGlance}><X size={15} /></GlanceButton>
        </div>
        <div ref={(el) => { slots.current[0] = { id: glance.id, el }; }} className="relative min-h-0 flex-1 bg-app">
          {glance.loading && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-accent" />}
        </div>
      </motion.div>
    </div>
  );
}

function GlanceButton({ label, onClick, children }) {
  return (
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted hover:text-ink"
      >
        {children}
      </button>
    </Tooltip>
  );
}
