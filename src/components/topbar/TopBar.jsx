import React from 'react';
import { TabStrip } from './TabStrip';
import { AddressBar } from './AddressBar';
import { WindowControls } from './WindowControls';
import { BrandMenu } from './BrandMenu';
import { UpdatePill } from './UpdatePill';
import { usePrefsStore } from '@/store/prefsStore';
import { TabSearchPopup } from '@/components/overlays/TabSearchPopup';
import { PanelLeft, Sparkles } from 'lucide-react';
import { WorkspaceChip } from './WorkspaceChip';
import { useUIStore } from '@/store/uiStore';
import { toggleAIPanel } from '@/features/ai/aiActions';

export function TopBar() {
  // In "side" tabs mode the horizontal strip is hidden — tabs live only in
  // the sidebar's vertical list. We still keep a slim drag bar + window
  // controls row so the window stays movable and closable.
  const tabsPosition = usePrefsStore((s) => s.tabsPosition);
  const showStrip = tabsPosition !== 'side';
  const showHelixPanel = useUIStore((s) => s.showHelixPanel);
  const showAIPanel = useUIStore((s) => s.showAIPanel);
  const aiOpen = showHelixPanel || showAIPanel;
  const toggleTabsPosition = usePrefsStore((s) => s.toggleTabsPosition);

  const controls = (
    <div className="no-drag flex h-11 shrink-0 items-center self-start pr-1">
      <UpdatePill />
      {showStrip && (
        <button
          type="button"
          onClick={toggleTabsPosition}
          title="Switch to vertical tabs (Ctrl+Shift+E)"
          aria-label="Switch to vertical tabs"
          className="mr-1 grid h-7 w-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface/65 hover:text-ink"
        >
          <PanelLeft size={15} strokeWidth={1.75} />
        </button>
      )}
      <button
        type="button"
        title="AI Place — ChatGPT, Gemini, Claude, Perplexity, Copilot and Helix (Alt+A)"
        onClick={() => {
          const ui = useUIStore.getState();
          if (ui.showHelixPanel) ui.setHelixPanel(false);
          else toggleAIPanel();
        }}
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-200 ${
          aiOpen
            ? 'border-accent/60 bg-accent/15 text-accent shadow-sm'
            : 'border-border/50 bg-surface/50 text-ink-soft hover:bg-muted hover:text-ink'
        }`}
      >
        <Sparkles size={11} className={aiOpen ? 'text-accent' : 'text-ink-soft'} />
        <span>Ask AI</span>
      </button>
      <div className="mx-1 h-4 w-[1px] bg-border/40" />
      <WindowControls />
    </div>
  );

  // Side-tabs mode (Zen-style): ONE toolbar row — address bar, Helix and the
  // window controls share it, instead of an empty title row stacked above
  // the address bar. The sidebar already carries the logo and tabs.
  if (!showStrip) {
    return (
      <div className="drag-region relative z-30 flex items-center bg-frame">
        <div className="min-w-0 flex-1"><AddressBar inline /></div>
        {controls}
        <TabSearchPopup />
      </div>
    );
  }

  return (
    // Chrome-style frame: the tab row sits on the darker "frame" (app) color so
    // the active tab — painted in the lighter toolbar color — pops out and
    // connects seamlessly into the address-bar toolbar below it.
    <div className="drag-region relative z-30 border-b border-border/60 bg-frame">
      <div className="flex items-end justify-between">
        <div className="flex h-11 items-center gap-0.5 self-start">
          <BrandMenu />
          <WorkspaceChip />
        </div>
        <div className="min-w-0 flex-1">
          <TabStrip />
        </div>
        {controls}
      </div>
      <AddressBar />
      <TabSearchPopup />
    </div>
  );
}
