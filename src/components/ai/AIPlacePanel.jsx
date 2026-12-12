import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  X, Sparkles, ChevronDown, ExternalLink, RotateCw, Columns3, FileText, Lightbulb, ListChecks, Bot,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Favicon } from '../ui/Favicon';
import { Tooltip } from '../ui/Tooltip';
import { cn } from '@/utils/cn';
import { AI_PROVIDERS, providerById } from '@/features/ai/aiProviders';
import { openAIPanel, askAboutPage } from '@/features/ai/aiActions';

// AI Place: your own AI sites (ChatGPT, Gemini, Claude, Perplexity, Copilot)
// docked beside any page. Each runs on its real website with your own login.
export function AIPlacePanel({ framed = false }) {
  const provider = usePrefsStore((s) => s.aiProvider) || 'chatgpt';
  const enabled = usePrefsStore((s) => s.aiProviders) || AI_PROVIDERS.map((p) => p.id);
  const width = usePrefsStore((s) => s.aiPanelWidth) || 440;
  const setPref = usePrefsStore((s) => s.setKey);
  const setAIPanel = useUIStore((s) => s.setAIPanel);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const aiTab = useTabStore((s) => s.tabs.find((t) => t.aiPanel === provider));
  const ensureAITab = useTabStore((s) => s.ensureAITab);
  const blocked = useUIStore((s) => (
    s.showCommandPalette || s.showProfile || s.showNotifications || s.showDownloadsPopup || s.showTabSearch
    || Object.keys(s.nativeOverlays || {}).length > 0 || !!s.compare
  ));
  const slotRef = useRef(null);
  const [snapshot, setSnapshot] = useState(null);
  const [menu, setMenu] = useState(null); // anchor rect for "Ask about this page"
  const [dragging, setDragging] = useState(false);
  const info = providerById(provider);

  // Make sure the chosen AI has its (hidden) tab.
  useEffect(() => { ensureAITab(provider, providerById(provider).url); }, [provider, ensureAITab]);

  // Dock the AI page's web view over the slot.
  useLayoutEffect(() => {
    if (!window.vastra?.tabs?.setSide || !aiTab) return undefined;
    if (blocked) return undefined;
    const push = () => {
      const r = slotRef.current?.getBoundingClientRect();
      if (!r) return;
      window.vastra.tabs.setSide({ id: aiTab.id, x: r.left, y: r.top, width: r.width, height: r.height, radius: 8 });
    };
    push();
    const t = setTimeout(push, 200);
    const ro = new ResizeObserver(push);
    if (slotRef.current) ro.observe(slotRef.current);
    window.addEventListener('resize', push);
    return () => { clearTimeout(t); ro.disconnect(); window.removeEventListener('resize', push); };
  }, [aiTab?.id, blocked, width]);

  // Menus/popovers open: freeze the AI page as a picture (a web page is a
  // native layer and would cover them), then put it back.
  useEffect(() => {
    if (!window.vastra?.tabs || !aiTab) return undefined;
    let cancelled = false;
    if (blocked) {
      window.vastra.tabs.capture?.(aiTab.id).then((img) => {
        if (cancelled) return;
        setSnapshot(img || null);
        window.vastra.tabs.setSide(null);
      }).catch(() => window.vastra.tabs.setSide(null));
    } else {
      setSnapshot(null);
    }
    return () => { cancelled = true; };
  }, [blocked, aiTab?.id]);

  // Closing the panel undocks the view (the chat keeps running).
  useEffect(() => () => { window.vastra?.tabs?.setSide?.(null); }, []);

  // Our own "Ask about this page" menu overlaps the web views.
  useEffect(() => {
    setNativeOverlay('ai-menu', !!menu);
    return () => setNativeOverlay('ai-menu', false);
  }, [menu, setNativeOverlay]);

  const beginResize = (event) => {
    event.preventDefault();
    setDragging(true);
    const startX = event.clientX;
    const start = width;
    const onMove = (e) => setPref('aiPanelWidth', Math.max(320, Math.min(760, Math.round(start - (e.clientX - startX)))));
    const onUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const openInTab = () => {
    const url = aiTab?.url || info.url;
    useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId);
    setAIPanel(false);
  };

  const providers = AI_PROVIDERS.filter((p) => enabled.includes(p.id));

  return (
    <motion.aside
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      style={{ width }}
      className={cn(
        'relative z-20 flex h-full shrink-0 flex-col overflow-hidden bg-surface text-ink',
        framed ? 'ml-2 rounded-[10px] border border-border/80 dark:border-border/50 shadow-[0_1px_3px_rgb(0_0_0/0.10),0_8px_24px_rgb(0_0_0/0.08)]' : 'border-l border-border/60',
      )}
      aria-label="AI Place"
    >
      {/* Resize handle */}
      <div
        role="separator"
        aria-label="Resize AI panel"
        onPointerDown={beginResize}
        className={cn('absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize hover:bg-accent/30', dragging && 'bg-accent/40')}
      />

      {/* Header: provider switcher + actions */}
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border/60 px-2">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {providers.map((p, i) => {
            const active = p.id === provider;
            return (
              <Tooltip key={p.id} label={`${p.name} (Alt+${i + 1})`} side="bottom">
                <button
                  type="button"
                  onClick={() => openAIPanel(p.id)}
                  aria-label={p.name}
                  aria-pressed={active}
                  className={cn(
                    'flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium transition-colors',
                    active ? 'bg-card text-ink shadow-[inset_0_0_0_1px_rgb(var(--border))]' : 'text-ink-soft hover:bg-muted/70 hover:text-ink',
                  )}
                >
                  <Favicon url={p.url} src={p.icon} size={14} />
                  {active && <span>{p.name}</span>}
                </button>
              </Tooltip>
            );
          })}
          <Tooltip label="Helix (Vastra's assistant)" side="bottom">
            <button
              type="button"
              onClick={() => openAIPanel('helix')}
              aria-label="Helix"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
            >
              <Bot size={14} />
            </button>
          </Tooltip>
        </div>
        <button
          type="button"
          onClick={(e) => setMenu(menu ? null : e.currentTarget.getBoundingClientRect())}
          className={cn(
            'flex h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 text-[11.5px] font-semibold text-accent-fg transition hover:brightness-105',
          )}
          aria-haspopup="menu"
          aria-expanded={!!menu}
        >
          <Sparkles size={12} /> Ask <ChevronDown size={12} />
        </button>
        <HeaderButton label="Reload" onClick={() => aiTab && window.vastra?.tabs?.reload?.(aiTab.id)}><RotateCw size={13} /></HeaderButton>
        <HeaderButton label="Open in a tab" onClick={openInTab}><ExternalLink size={13} /></HeaderButton>
        <HeaderButton label="Close (Alt+A)" onClick={() => setAIPanel(false)}><X size={14} /></HeaderButton>
      </div>

      {/* The AI site docks here */}
      <div
        ref={slotRef}
        className="relative min-h-0 flex-1 bg-app"
        style={snapshot ? { backgroundImage: `url(${snapshot})`, backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat' } : undefined}
      >
        {!snapshot && (
          <div className="absolute inset-0 grid place-items-center text-center">
            <div className="px-6">
              <Favicon url={info.url} src={info.icon} size={22} />
              <p className="mt-2 text-[12px] text-ink-soft">Opening {info.name}…</p>
              <p className="mt-1 text-[10.5px] text-ink-soft/70">Sign in once with your own account. Vastra never sees your password.</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-border/60 px-3 text-[10px] text-ink-soft">
        <span><Kbd>Alt+S</Kbd> summarise</span>
        <span><Kbd>Alt+E</Kbd> explain</span>
        <span><Kbd>Alt+K</Kbd> key points</span>
        <span><Kbd>Alt+C</Kbd> compare</span>
      </div>

      {menu && <AskMenu anchor={menu} onClose={() => setMenu(null)} />}
    </motion.aside>
  );
}

function HeaderButton({ label, onClick, children }) {
  return (
    <Tooltip label={label} side="bottom">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-muted/70 hover:text-ink"
      >
        {children}
      </button>
    </Tooltip>
  );
}

function Kbd({ children }) {
  return <span className="rounded border border-border/70 bg-card px-1 py-px font-medium text-ink-soft">{children}</span>;
}

// "Ask about this page" menu (also used by the toolbar button).
export function AskMenu({ anchor, onClose, align = 'right' }) {
  const items = [
    { icon: FileText, label: 'Summarise this page', hint: 'Alt+S', run: () => askAboutPage('summarize') },
    { icon: Lightbulb, label: 'Explain it simply', hint: 'Alt+E', run: () => askAboutPage('explain') },
    { icon: ListChecks, label: 'Key points', hint: 'Alt+K', run: () => askAboutPage('keypoints') },
    { divider: true },
    { icon: Columns3, label: 'Compare AI answers…', hint: 'Alt+C', run: () => useUIStore.getState().openCompare('') },
  ];
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const W = 236;
  const left = align === 'right'
    ? Math.max(8, Math.min(anchor.right - W, window.innerWidth - W - 8))
    : Math.max(8, Math.min(anchor.left, window.innerWidth - W - 8));
  return createPortal(
    <>
      <div className="fixed inset-0 z-[119]" onPointerDown={onClose} />
      <motion.div
        role="menu"
        initial={{ opacity: 0, y: -4, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        style={{ left, top: anchor.bottom + 6, width: W }}
        className="fixed z-[120] overflow-hidden rounded-xl border border-border bg-elevated p-1 shadow-pop"
      >
        {items.map((it, i) => (it.divider ? <div key={i} className="mx-1 my-1 h-px bg-border/70" /> : (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            onClick={() => { onClose(); it.run(); }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink-soft hover:bg-muted hover:text-ink"
          >
            <it.icon size={14} />
            <span className="flex-1">{it.label}</span>
            <span className="text-[10px] text-ink-soft/70">{it.hint}</span>
          </button>
        )))}
      </motion.div>
    </>,
    document.body,
  );
}
