import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Plus, MoreHorizontal, Pencil, Trash2, Check, Globe, ShieldAlert
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Glyph } from '@/components/ui/Glyph';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useTabStore } from '@/store/tabStore';
import { cn } from '@/utils/cn';

const COLORS = {
  orange:  'from-orange-400/40 to-rose-400/40',
  rose:    'from-rose-400/40 to-pink-400/40',
  amber:   'from-amber-400/40 to-orange-400/40',
  emerald: 'from-emerald-400/40 to-teal-400/40',
  sky:     'from-sky-400/40 to-indigo-400/40',
  violet:  'from-violet-400/40 to-fuchsia-400/40',
  slate:   'from-slate-400/40 to-zinc-400/40',
};
const COLOR_SWATCH = {
  orange:  '#F97316', rose:   '#F43F5E', amber:  '#F59E0B',
  emerald: '#10B981', sky:    '#0EA5E9', violet: '#8B5CF6', slate: '#475569',
};

export function WorkspacesPage() {
  const workspaces   = useWorkspaceStore((s) => s.workspaces);
  const setActive    = useWorkspaceStore((s) => s.setActive);
  const addWorkspace = useWorkspaceStore((s) => s.addWorkspace);
  const removeWs     = useWorkspaceStore((s) => s.removeWorkspace);
  const updateWs     = useWorkspaceStore((s) => s.updateWorkspace);
  const tabs         = useTabStore((s) => s.tabs);

  const [menuFor, setMenuFor]   = useState(null);  // workspace id with menu open
  const [editingId, setEditing] = useState(null);  // workspace id in inline-rename mode
  const [tempName, setTempName] = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const [proxyConfigWs, setProxyConfigWs] = useState(null);

  const startRename = (w) => { setEditing(w.id); setTempName(w.name); setMenuFor(null); };
  const commitRename = (w) => {
    const name = (tempName || '').trim();
    if (name && name !== w.name) updateWs(w.id, { name });
    setEditing(null);
  };
  const cancelRename = () => setEditing(null);

  return (
    <PageShell>
      <PageHeader
        title="Workspaces"
        subtitle="Organize your browsing into meaningful collections and get more done."
        right={
          <button
            onClick={() => addWorkspace({ name: `Workspace ${workspaces.length + 1}` })}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110"
          >
            <Plus size={12} /> New Workspace
          </button>
        }
      />

      <motion.div
        initial="hidden" animate="show"
        variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {workspaces.map((w) => {
          const count = tabs.filter((t) => t.workspaceId === w.id).length;
          const isEditing = editingId === w.id;
          return (
            <motion.div
              key={w.id}
              variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
              className="group relative overflow-visible"
            >
              <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-soft transition-shadow hover:shadow-pop">
                <button
                  onClick={() => !isEditing && setActive(w.id)}
                  className="block w-full text-left"
                >
                  <div className={cn('relative h-28 overflow-hidden bg-gradient-to-br', COLORS[w.color] || COLORS.orange)}>
                    <svg viewBox="0 0 200 80" className="absolute inset-0 h-full w-full opacity-60">
                      <path d="M0 60 Q50 30 100 50 T200 40 L200 80 L0 80 Z" fill="currentColor" className="text-white/40" />
                      <circle cx="160" cy="22" r="14" fill="currentColor" className="text-white/40" />
                    </svg>
                  </div>
                  <div className="flex items-center justify-between p-4">
                    {isEditing ? (
                      <input
                        autoFocus value={tempName}
                        onChange={(e) => setTempName(e.target.value)}
                        onBlur={() => commitRename(w)}
                        onKeyDown={(e) => { if (e.key === 'Enter') commitRename(w); if (e.key === 'Escape') cancelRename(); }}
                        className="w-full rounded-md border border-accent/40 bg-app/60 px-2 py-1 text-[13px] font-semibold outline-none"
                      />
                    ) : (
                      <div>
                        <div className="text-[13px] font-semibold flex items-center gap-1.5">
                          <span>{w.name}</span>
                          {w.proxyEnabled && <Globe size={11} className="text-accent animate-pulse" title="Proxy Active" />}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-ink-soft">Tap to switch</div>
                      </div>
                    )}
                  </div>
                </button>

                {/* glyph badge in upper-left */}
                <div className="pointer-events-none absolute left-3 top-3 grid h-10 w-10 place-items-center rounded-xl bg-white/85 text-ink shadow-soft backdrop-blur">
                  <Glyph name={w.glyph || 'sparkle'} size={18} />
                </div>
                {/* tab count badge */}
                <div className="pointer-events-none absolute right-12 top-3 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-medium text-ink-soft backdrop-blur">
                  {count} tabs
                </div>
                {/* 3-dots button — always visible on the card */}
                <button
                  onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === w.id ? null : w.id); }}
                  className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/85 text-ink-soft shadow-soft backdrop-blur hover:bg-white"
                  aria-label="Workspace menu"
                >
                  <MoreHorizontal size={14} />
                </button>

                <WorkspaceMenu
                  open={menuFor === w.id}
                  workspace={w}
                  onClose={() => setMenuFor(null)}
                  onRename={() => startRename(w)}
                  onColor={(color) => updateWs(w.id, { color })}
                  onDelete={() => { setMenuFor(null); setConfirmDel(w); }}
                  onProxy={() => { setMenuFor(null); setProxyConfigWs(w); }}
                />
              </div>
            </motion.div>
          );
        })}

        <motion.button
          variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
          onClick={() => addWorkspace({ name: `Workspace ${workspaces.length + 1}` })}
          className="grid place-items-center rounded-2xl border-2 border-dashed border-border bg-app/40 p-6 text-center text-ink-soft transition-colors hover:border-accent/40 hover:bg-app/60"
        >
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-muted text-ink-soft"><Plus size={16} /></div>
          <div className="mt-2 text-[12px] font-medium">Create Workspace</div>
        </motion.button>
      </motion.div>

      <ConfirmDeleteDialog
        workspace={confirmDel}
        onCancel={() => setConfirmDel(null)}
        onConfirm={() => { if (confirmDel) removeWs(confirmDel.id); setConfirmDel(null); }}
      />

      <ProxySettingsDialog
        workspace={proxyConfigWs}
        onCancel={() => setProxyConfigWs(null)}
        onSave={(id, enabled, rules, bypass) => {
          updateWs(id, { proxyEnabled: enabled, proxyRules: rules, proxyBypassRules: bypass });
          setProxyConfigWs(null);
        }}
      />
    </PageShell>
  );
}

function WorkspaceMenu({ open, workspace, onClose, onRename, onColor, onDelete, onProxy }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -4 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="absolute right-3 top-12 z-30 w-[220px] overflow-hidden rounded-2xl border border-border bg-elevated/95 shadow-pop backdrop-blur"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-1">
            <button onClick={onRename} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink-soft hover:bg-muted/60 hover:text-ink">
              <Pencil size={13} /> <span className="flex-1">Rename</span>
            </button>
            <button onClick={onProxy} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink-soft hover:bg-muted/60 hover:text-ink">
              <Globe size={13} /> <span className="flex-1">Proxy Settings</span>
            </button>
          </div>
          <div className="h-px bg-border/70" />
          <div className="p-2">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Color</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(COLOR_SWATCH).map(([key, hex]) => (
                <button
                  key={key}
                  onClick={() => { onColor(key); onClose(); }}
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
            <button onClick={onDelete} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-rose-500 hover:bg-rose-500/10">
              <Trash2 size={13} /> <span className="flex-1">Delete workspace</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ConfirmDeleteDialog({ workspace, onCancel, onConfirm }) {
  if (!workspace) return null;
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onCancel}
        className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm"
      >
        <motion.div
          initial={{ y: 8, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="w-[400px] max-w-[90vw] rounded-2xl border border-border bg-elevated p-5 shadow-pop"
        >
          <div className="mb-2 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/15 text-rose-500"><Trash2 size={16} /></span>
            <div>
              <div className="text-[13px] font-semibold">Delete "{workspace.name}"?</div>
              <div className="text-[11px] text-ink-soft">Tabs in this workspace will move to your first workspace. This can't be undone.</div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button onClick={onCancel} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <button onClick={onConfirm} className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1.5 text-[12px] font-medium text-white shadow-soft hover:brightness-110">
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function ProxySettingsDialog({ workspace, onCancel, onSave }) {
  if (!workspace) return null;
  const [enabled, setEnabled] = useState(!!workspace.proxyEnabled);
  const [rules, setRules] = useState(workspace.proxyRules || '');
  const [bypass, setBypass] = useState(workspace.proxyBypassRules || '');

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onCancel}
        className="fixed inset-0 z-50 grid place-items-center bg-black/30 backdrop-blur-sm"
      >
        <motion.div
          initial={{ y: 8, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
          onClick={(e) => e.stopPropagation()}
          className="w-[420px] max-w-[90vw] rounded-2xl border border-border bg-elevated p-5 shadow-pop"
        >
          <div className="mb-4 flex items-center gap-3 border-b border-border/60 pb-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/15 text-accent"><Globe size={15} /></span>
            <div>
              <div className="text-[13px] font-semibold">Proxy settings: {workspace.name}</div>
              <div className="text-[11px] text-ink-soft">Assign a workspace-specific proxy rules profile.</div>
            </div>
          </div>

          <div className="space-y-4">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-border text-accent focus:ring-accent"
              />
              <span className="text-[12.5px] font-semibold text-ink">Enable proxy for this workspace</span>
            </label>

            <div className={cn("space-y-3 transition-opacity", !enabled && "opacity-45 pointer-events-none")}>
              <div>
                <label className="block text-[11px] font-bold text-ink-soft uppercase tracking-wider mb-1.5">Proxy Server Rules</label>
                <input
                  type="text"
                  placeholder="e.g. http://127.0.0.1:1080"
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-ink-soft uppercase tracking-wider mb-1.5">Bypass Rules (Comma-separated)</label>
                <textarea
                  placeholder="e.g. localhost, 127.0.0.1, *.local"
                  value={bypass}
                  onChange={(e) => setBypass(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-1 focus:ring-accent resize-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2 border-t border-border/60 pt-3">
            <button onClick={onCancel} className="rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <button
              onClick={() => onSave(workspace.id, enabled, rules, bypass)}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110"
            >
              Save Settings
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

