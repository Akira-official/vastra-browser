import { createPortal } from 'react-dom';
import { useUIStore } from '@/store/uiStore';
import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Pencil, ArrowUp, ArrowDown, Pin, PinOff, Trash2, Palette, Check, Share2, Download } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';

const COLOR_SWATCH = {
  orange: '#F97316', rose: '#F43F5E', amber: '#F59E0B',
  emerald:'#10B981', sky: '#0EA5E9', violet:'#8B5CF6', slate:'#475569',
};

// Right-click context menu for a workspace in the rail. Self-contained:
// own state for inline rename + confirm delete.

export function WorkspaceContextMenu({ open, x, y, workspace, onClose }) {
  const ref = useRef(null);
  const rename = useWorkspaceStore((s) => s.rename);
  const togglePin = useWorkspaceStore((s) => s.togglePin);
  const moveUp = useWorkspaceStore((s) => s.moveUp);
  const moveDown = useWorkspaceStore((s) => s.moveDown);
  const removeWs = useWorkspaceStore((s) => s.removeWorkspace);
  const updateWs = useWorkspaceStore((s) => s.updateWorkspace);
  const workspaces = useWorkspaceStore((s) => s.workspaces);

  const [editing, setEditing] = useState(false);
  const [tempName, setTempName] = useState('');
  const [confirming, setConfirming] = useState(false);

  // The menu can overlap the page (a native layer): freeze it while open.
  const setNativeOverlay = useUIStore((st) => st.setNativeOverlay);
  useEffect(() => {
    if (!open) return undefined;
    setNativeOverlay('workspace-menu', true);
    return () => setNativeOverlay('workspace-menu', false);
  }, [open, setNativeOverlay]);

  // close on outside click / Esc
  useEffect(() => {
    if (!open) return;
    setEditing(false); setConfirming(false);
    setTempName(workspace?.name || '');
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, workspace]);

  if (!open || !workspace) return null;

  const idx = workspaces.findIndex((w) => w.id === workspace.id);
  const canMoveUp = idx > 0;
  const canMoveDown = idx >= 0 && idx < workspaces.length - 1;
  const canDelete = workspaces.length > 1;

  // Clamp position so the menu stays on screen.
  const W = 224, H = 320;
  const left = Math.max(8, Math.min(window.innerWidth - W - 8, x));
  const top  = Math.max(8, Math.min(window.innerHeight - H - 8, y));

  const commitRename = () => {
    const name = tempName.trim();
    if (name && name !== workspace.name) rename(workspace.id, name);
    setEditing(false);
    onClose();
  };

  // Portal to <body>: menus opened from the sidebar must not be trapped
  // under the page in the sidebar's stacking context.
  return createPortal(
    <AnimatePresence>
      <motion.div
        ref={ref}
        initial={{ opacity: 0, scale: 0.96, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -4 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        style={{ position: 'fixed', left, top, width: W }}
        className="z-[60] overflow-hidden rounded-2xl border border-border bg-elevated/95 shadow-pop backdrop-blur"
      >
        <div className="border-b border-border/60 px-3 py-2">
          <div className="text-[10.5px] uppercase tracking-wider text-ink-soft">Workspace</div>
          <div className="truncate text-[13px] font-semibold">{workspace.name}</div>
        </div>

        {editing ? (
          <div className="p-2">
            <input
              autoFocus value={tempName}
              onChange={(e) => setTempName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') { setEditing(false); } }}
              placeholder="Workspace name"
              className="h-8 w-full rounded-lg border border-accent/40 bg-app/60 px-3 text-[12.5px] outline-none focus:border-accent"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button onClick={() => setEditing(false)} className="rounded-full px-2.5 py-1 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
              <button onClick={commitRename} className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11.5px] font-medium text-accent-fg hover:brightness-110">
                <Check size={11} /> Save
              </button>
            </div>
          </div>
        ) : confirming ? (
          <div className="p-3">
            <div className="text-[12px] font-medium">Delete this workspace?</div>
            <div className="mt-0.5 text-[10.5px] text-ink-soft">Tabs will move to your first workspace.</div>
            <div className="mt-2 flex items-center justify-end gap-2">
              <button onClick={() => setConfirming(false)} className="rounded-full px-2.5 py-1 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
              <button onClick={() => { removeWs(workspace.id); onClose(); }}
                className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2.5 py-1 text-[11.5px] font-medium text-white hover:brightness-110">
                <Trash2 size={11} /> Delete
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-1">
              <Item icon={Pencil} label="Rename"   onClick={() => setEditing(true)} />
              <Item icon={ArrowUp}   label="Move up"   onClick={() => { moveUp(workspace.id); onClose(); }}   disabled={!canMoveUp} />
              <Item icon={ArrowDown} label="Move down" onClick={() => { moveDown(workspace.id); onClose(); }} disabled={!canMoveDown} />
              <Item
                icon={workspace.pinned ? PinOff : Pin}
                label={workspace.pinned ? 'Unpin from top' : 'Pin to top'}
                onClick={() => { togglePin(workspace.id); onClose(); }}
              />
              <Item icon={Share2} label="Share space…" onClick={() => { useUIStore.setState({ shareDialog: { mode: 'share', workspaceId: workspace.id } }); onClose(); }} />
              <Item icon={Download} label="Import a shared space…" onClick={() => { useUIStore.setState({ shareDialog: { mode: 'import' } }); onClose(); }} />
            </div>
            <div className="h-px bg-border/70" />
            <div className="p-2">
              <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">
                <Palette size={11} /> Color
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(COLOR_SWATCH).map(([key, hex]) => (
                  <button
                    key={key}
                    onClick={() => { updateWs(workspace.id, { color: key }); onClose(); }}
                    className={cn(
                      'grid h-6 w-6 place-items-center rounded-full ring-offset-1 transition-all',
                      workspace.color === key ? 'ring-2 ring-offset-elevated' : 'hover:scale-110'
                    )}
                    style={{ background: hex, ringColor: hex }}
                    aria-label={key}
                  >
                    {workspace.color === key && <Check size={12} className="text-white" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-px bg-border/70" />
            <div className="p-1">
              <Item icon={Trash2} label="Delete workspace" danger disabled={!canDelete} onClick={() => setConfirming(true)} />
            </div>
          </>
        )}
      </motion.div>
    </AnimatePresence>
  , document.body);
}

function Item({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={
        'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] disabled:opacity-40 ' +
        (danger
          ? 'text-rose-500 hover:bg-rose-500/10'
          : 'text-ink-soft hover:bg-muted/60 hover:text-ink')
      }
    >
      <Icon size={13} />
      <span className="flex-1 truncate">{label}</span>
    </button>
  );
}
