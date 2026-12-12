import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RotateCw } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { SplitView, GlanceLayer } from './SplitAndGlance';

// ViewportHost measures its own rect and pushes it to Electron so the
// WebContentsView for the active web tab lines up perfectly. For
// internal pages it hides the view and shows the React children instead.

export function ViewportHost({ activeTab, children, radius = 0 }) {
  const ref = useRef(null);
  const radiusRef = useRef(radius);
  const [pageSnapshot, setPageSnapshot] = useState(null);
  const crashed = activeTab?.kind === 'web' && !!activeTab?.crashed;
  // A crashed tab has no live view; render the recovery surface instead.
  const isWeb = activeTab?.kind === 'web' && !crashed;
  const blocksNativeView = useUIStore((s) => (
    s.showCommandPalette
    || s.showProfile
    || s.showNotifications
    || s.showDownloadsPopup
    || s.showTabSearch
    || Object.keys(s.nativeOverlays || {}).length > 0
  ));

  // Layout mode: a Glance preview wins, then split view, then the single tab.
  const glance = useTabStore((s) => s.tabs.find((t) => t.glance));
  const split = useTabStore((s) => s.split);
  const splitTabsReady = useTabStore((s) => s.split.ids.every((id) => s.tabs.some((t) => t.id === id && t.kind === 'web')));
  const inSplit = !!activeTab && split.ids.length >= 2 && split.ids.includes(activeTab.id) && splitTabsReady;
  const mode = glance ? 'glance' : inSplit ? 'split' : 'single';
  const lastMode = useRef('single');

  const pushRef = useRef(null);
  // Re-send bounds when the card radius changes (switching tab layouts).
  useEffect(() => { radiusRef.current = radius; pushRef.current?.(); }, [radius]);

  // Push bounds to main process whenever size changes
  useEffect(() => {
    if (!window.vastra) return;
    const el = ref.current;
    if (!el) return;
    const push = () => {
      const rect = el.getBoundingClientRect();
      window.vastra.tabs.setBounds({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        radius: radiusRef.current,
      });
    };
    pushRef.current = push;
    push();
    const ro = new ResizeObserver(push);
    ro.observe(el);
    const onResize = () => push();
    window.addEventListener('resize', onResize);
    return () => { ro.disconnect(); window.removeEventListener('resize', onResize); };
  }, []);

  // Show/hide the underlying view based on tab kind
  useEffect(() => {
    if (!window.vastra) return;
    // Split view and Glance place their own views (see SplitAndGlance.jsx).
    if (mode !== 'single') { lastMode.current = mode; return undefined; }
    if (lastMode.current !== 'single') {
      lastMode.current = 'single';
      window.vastra.tabs.setPanes?.([]);
    }
    let cancelled = false;
    if (isWeb && blocksNativeView) {
      // Freeze the live page behind React popovers. WebContentsView is a
      // native surface, so DOM overlays cannot paint above it directly.
      window.vastra.tabs.capture?.(activeTab.id)
        .then((image) => {
          if (cancelled) return;
          setPageSnapshot(image || null);
          window.vastra.tabs.hide();
        })
        .catch(() => window.vastra.tabs.hide());
    } else if (isWeb) {
      setPageSnapshot(null);
      window.vastra.tabs.show();
    } else {
      setPageSnapshot(null);
      window.vastra.tabs.hide();
    }
    return () => { cancelled = true; };
  }, [isWeb, activeTab?.id, blocksNativeView, mode]);

  // Glance over a web page: the page underneath is shown as the screenshot
  // App.jsx took just before the preview opened.
  const glanceBg = useUIStore((s) => s.glanceSnapshot);

  if (mode === 'split') {
    return (
      <div ref={ref} className="relative h-full w-full">
        <SplitView ids={split.ids} layout={split.layout} activeId={activeTab.id} frozen={blocksNativeView} />
      </div>
    );
  }

  if (mode === 'glance') {
    const background = isWeb
      ? <div className="absolute inset-0 bg-app" style={glanceBg ? { backgroundImage: `url(${glanceBg})`, backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat' } : undefined} />
      : <div className="absolute inset-0 overflow-y-auto bg-app">{crashed ? <SadTab tab={activeTab} /> : children}</div>;
    return (
      <div ref={ref} className="relative h-full w-full">
        <GlanceLayer glance={glance} background={background} frozen={blocksNativeView} />
      </div>
    );
  }

  return (
    <div ref={ref} className="relative h-full w-full">
      {/* Internal page surface. The old page leaves instantly (no exit
          animation) and the new one fades in, so two pages are never painted
          on top of each other mid-switch — that overlap read as the sidebar
          "jumping back". */}
      <AnimatePresence initial={false}>
        {(!isWeb || blocksNativeView) && (
          <motion.div
            key={activeTab?.id || 'empty'}
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
            className="absolute inset-0 overflow-y-auto bg-app"
            style={isWeb && pageSnapshot ? {
              backgroundImage: `url(${pageSnapshot})`,
              backgroundPosition: 'top left',
              backgroundRepeat: 'no-repeat',
              backgroundSize: '100% 100%',
            } : undefined}
          >
            {crashed ? <SadTab tab={activeTab} /> : !isWeb && children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SadTab({ tab }) {
  const killed = tab.crashed === 'killed';
  const oom = tab.crashed === 'oom';
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-3xl bg-accent-soft text-accent" aria-hidden>
        <svg viewBox="0 0 32 32" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 11c4-4 8 4 12 0s8-4 12 0" />
          <path d="M4 17c4-4 8 4 12 0" />
          <path d="M20 19.5c2.5 2 5 .5 8-2.5" strokeDasharray="2 3" />
          <path d="M4 23c4-4 8 4 12 0s8-4 12 0" opacity=".45" />
        </svg>
      </div>
      <div>
        <h2 className="font-serif-display text-3xl tracking-tight text-ink">
          {killed ? 'This page was closed' : 'This page came undone'}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-[12.5px] leading-relaxed text-ink-soft">
          {oom
            ? 'It ran out of memory. Closing a few heavy tabs can help.'
            : killed
              ? 'Its process was ended. Reload to bring it back.'
              : 'Something on the page made it crash. Your other tabs are fine.'}
        </p>
        {tab.url && <p className="mx-auto mt-1 max-w-md truncate text-[11px] text-ink-soft/70">{tab.url}</p>}
      </div>
      <button
        type="button"
        autoFocus
        onClick={() => window.vastra?.tabs?.reload?.(tab.id)}
        className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[12.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110"
      >
        <RotateCw size={14} /> Reload page
      </button>
    </div>
  );
}
