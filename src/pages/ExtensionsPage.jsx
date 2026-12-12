import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle, Code2, ExternalLink, FolderOpen, LoaderCircle, PackageOpen,
  Plus, Puzzle, RefreshCw, ShieldCheck, Store, Trash2,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/overlays/Toast';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { cn } from '@/utils/cn';
import { usePrefsStore } from '@/store/prefsStore';

export function ExtensionsPage() {
  const [extensions, setExtensions] = useState([]);
  const [storeInput, setStoreInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [updating, setUpdating] = useState(false);
  const openWeb = useTabStore((state) => state.openWeb);
  const workspaceId = useWorkspaceStore((state) => state.activeId);
  const [agentStatus, setAgentStatus] = useState({ enabled: false, port: 9090, token: '' });
  const [agentLogs, setAgentLogs] = useState([]);
  const [helixPairing, setHelixPairing] = useState({ linked: false });

  useEffect(() => {
    const enabled = usePrefsStore.getState().agentApiEnabled;
    const port = usePrefsStore.getState().agentApiPort;
    const token = usePrefsStore.getState().agentApiToken;
    setAgentStatus({ enabled, port, token });

    if (window.vastra?.agent) {
      const unsubStatus = window.vastra.agent.onStatus((status) => {
        setAgentStatus(status);
      });
      const unsubCommand = window.vastra.agent.onCommand((cmd) => {
        setAgentLogs((prev) => [cmd, ...prev].slice(0, 5));
      });
      window.vastra?.helix?.getPairing?.().then((value) => setHelixPairing(value || { linked: false }));
      const unsubHelix = window.vastra?.helix?.onPairingStatus?.((value) => setHelixPairing(value || { linked: false }));
      return () => {
        if (typeof unsubStatus === 'function') unsubStatus();
        if (typeof unsubCommand === 'function') unsubCommand();
        if (typeof unsubHelix === 'function') unsubHelix();
      };
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const items = await window.vastra?.extensions?.list?.();
      setExtensions(Array.isArray(items) ? items : []);
    } catch {
      toast.error('Could not read installed extensions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => window.vastra?.extensions?.onChanged?.(() => refresh()), [refresh]);

  const installFromStore = async (event) => {
    event?.preventDefault();
    if (!storeInput.trim()) {
      toast.info('Paste a Chrome Web Store link or extension ID');
      return;
    }
    if (!window.vastra?.extensions?.installFromStore) {
      toast.error('Store installation is available in the Vastra desktop app');
      return;
    }
    setInstalling(true);
    try {
      const result = await window.vastra.extensions.installFromStore(storeInput.trim());
      if (!result || result.canceled) return;
      if (!result.ok) {
        toast.error(result.error || 'Extension could not be installed');
        return;
      }
      setStoreInput('');
      toast.success(`${result.extension?.name || 'Extension'} installed`);
      await refresh();
    } finally {
      setInstalling(false);
    }
  };

  const loadUnpacked = async () => {
    const result = await window.vastra?.extensions?.loadUnpacked?.();
    if (!result || result.canceled) return;
    if (!result.ok) {
      toast.error(result.error || 'Extension could not be loaded');
      return;
    }
    toast.success(`${result.extension?.name || 'Extension'} loaded`);
    refresh();
  };

  const updateAll = async () => {
    setUpdating(true);
    try {
      const result = await window.vastra?.extensions?.updateAll?.();
      if (!result) return;
      if (result.failed) toast.error(`${result.failed} extension update${result.failed === 1 ? '' : 's'} failed`);
      else if (result.updated) toast.success(`${result.updated} extension${result.updated === 1 ? '' : 's'} updated`);
      else toast.success('Chrome Web Store extensions are up to date');
      await refresh();
    } finally {
      setUpdating(false);
    }
  };

  const remove = async (extension) => {
    const ok = await window.vastra?.extensions?.remove?.(extension.id);
    if (!ok) {
      toast.error('Extension could not be removed');
      return;
    }
    setExtensions((items) => items.filter((item) => item.id !== extension.id));
    toast.success(`${extension.name} removed`);
  };

  return (
    <PageShell>
      <PageHeader
        title="Extensions"
        subtitle="Install from the Chrome Web Store or manage local developer extensions."
        right={(
          <div className="flex items-center gap-2">
            <button type="button" onClick={updateAll} disabled={updating} className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-[12px] font-semibold text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-60">
              <RefreshCw size={13} className={updating ? 'animate-spin' : ''} /> Check updates
            </button>
            <button type="button" onClick={loadUnpacked} className="inline-flex h-9 items-center gap-2 rounded-xl bg-accent px-3.5 text-[12px] font-semibold text-accent-fg shadow-soft hover:brightness-105">
              <Plus size={14} /> Load unpacked
            </button>
          </div>
        )}
      />

      <Card className="mb-5 overflow-hidden border-accent/25">
        <div className="flex items-start gap-3 bg-accent-soft/35 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-card text-accent shadow-soft"><Store size={18} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold">Install from Chrome Web Store</div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
              Paste a Store page URL or its 32-character extension ID. Vastra downloads the signed CRX from Google, shows its requested access, then installs and keeps it updated.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[9.5px] font-semibold text-emerald-600"><ShieldCheck size={11} /> Verified source</span>
        </div>
        <form onSubmit={installFromStore} className="flex items-center gap-2 border-t border-border/70 p-3">
          <div className="relative min-w-0 flex-1">
            <Puzzle size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              value={storeInput}
              onChange={(event) => setStoreInput(event.target.value)}
              placeholder="Chrome Web Store URL or extension ID"
              aria-label="Chrome Web Store URL or extension ID"
              className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-[12.5px] outline-none focus:border-accent/60"
            />
          </div>
          <button type="submit" disabled={installing} className="inline-flex h-10 min-w-[116px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[12px] font-semibold text-accent-fg shadow-soft hover:brightness-105 disabled:opacity-60">
            {installing ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}
            {installing ? 'Preparing…' : 'Install'}
          </button>
        </form>
      </Card>

      {helixPairing.linked && (
        <Card className="mb-6 overflow-hidden border-orange-500/25">
          <div className="flex items-center gap-3 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-500/10 font-bold text-orange-500">H</span>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-[13px] font-bold">Helix <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[9px] uppercase tracking-wider text-emerald-600">Paired</span></div><p className="mt-0.5 text-[11.5px] text-ink-soft">Approved local AI connection. It reconnects after restarts and still follows Vastra safety approvals.</p></div>
            <button type="button" onClick={async()=>{await window.vastra?.helix?.disconnect?.();setHelixPairing({linked:false});toast.info('Helix disconnected');}} className="inline-flex h-9 items-center rounded-xl border border-rose-500/25 bg-rose-500/5 px-3 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/10">Disconnect Helix</button>
          </div>
        </Card>
      )}

      <Card className="mb-6 overflow-hidden border-violet-500/20 shadow-sm">
        <div className="flex items-start justify-between bg-gradient-to-r from-violet-500/5 via-fuchsia-500/5 to-transparent p-4 border-b border-border/60">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-500 shadow-sm">
              <Code2 size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-bold">Vastra Agent OS Controller</span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${agentStatus.enabled ? 'bg-emerald-500/10 text-emerald-600' : 'bg-muted text-ink-soft'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${agentStatus.enabled ? 'bg-emerald-500 animate-pulse' : 'bg-ink-soft'}`}></span>
                  {agentStatus.enabled ? 'Running' : 'Offline'}
                </span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-ink-soft leading-relaxed">
                First-party system controller allowing external AI agents (like Helix) to automate browsing tasks in real-time.
              </p>
            </div>
          </div>
          <button
            title={helixPairing.linked ? 'Disconnect Helix to stop the paired controller' : 'Turn Agent Controller on or off'}
            onClick={async () => {
              if (helixPairing.linked) {
                await window.vastra?.helix?.disconnect?.();
                setHelixPairing({ linked: false });
                usePrefsStore.getState().setKey('agentApiEnabled', false);
                toast.info('Helix disconnected and Agent Controller stopped');
                return;
              }
              const next = !agentStatus.enabled;
              window.vastra?.agent?.configure({ enabled: next, port: agentStatus.port, token: agentStatus.token });
              usePrefsStore.getState().setKey('agentApiEnabled', next);
            }}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
              agentStatus.enabled ? "bg-violet-500" : "bg-border"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
                agentStatus.enabled ? "translate-x-5" : "translate-x-0"
              )}
            />
          </button>
        </div>

        {agentStatus.enabled && (
          <div className="p-4 grid gap-4 md:grid-cols-2 bg-card/30">
            <div className="space-y-3">
              <div className="text-[11.5px] uppercase font-semibold tracking-wider text-ink-soft">Connection Information</div>
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <div className="rounded-lg bg-app/50 p-2.5 border border-border/80">
                  <div className="text-ink-soft text-[10.5px]">Local Endpoint</div>
                  <div className="font-semibold font-mono mt-0.5 text-violet-500 select-all">http://127.0.0.1:{agentStatus.port}</div>
                </div>
                <div className="rounded-lg bg-app/50 p-2.5 border border-border/80 relative group">
                  <div className="text-ink-soft text-[10.5px]">Authentication Token</div>
                  <div className="font-mono mt-0.5 font-semibold select-all truncate pr-6">{agentStatus.token ? agentStatus.token.slice(0, 16) + '...' : 'None'}</div>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(agentStatus.token);
                      toast.success('Copied API token to clipboard');
                    }}
                    className="absolute right-2.5 bottom-2.5 text-ink-soft hover:text-violet-500 text-[10.5px] font-semibold"
                  >
                    Copy
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11.5px] uppercase font-semibold tracking-wider text-ink-soft flex items-center justify-between">
                <span>Real-Time Operation Monitor</span>
                {agentLogs.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-violet-500 animate-ping"></span>}
              </div>
              <div className="rounded-lg bg-app/50 p-2.5 border border-border/80 min-h-[76px] flex flex-col justify-center gap-1.5">
                {agentLogs.length === 0 ? (
                  <div className="text-center py-2 text-ink-soft text-[11px] italic">No remote commands received yet...</div>
                ) : (
                  agentLogs.map((log, i) => (
                    <motion.div key={i} initial={{ opacity: 0, x: -5 }} animate={{ opacity: 1, x: 0 }} className="flex items-center justify-between text-[11px] border-b border-border/40 pb-1 last:border-0 last:pb-0 font-mono">
                      <div className="flex items-center gap-1.5">
                        <span className="text-violet-500 font-semibold">{log.command}</span>
                        <span className={`text-[9px] px-1 rounded font-bold uppercase ${log.status === 'success' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                          {log.status}
                        </span>
                      </div>
                      <span className="text-ink-soft text-[10px]">{new Date(log.timestamp).toLocaleTimeString()}</span>
                    </motion.div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="mb-3 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Installed</div>
        <div className="text-[10.5px] text-ink-soft">{extensions.length} {extensions.length === 1 ? 'extension' : 'extensions'}</div>
      </div>

      {loading ? (
        <div className="grid place-items-center py-20 text-ink-soft"><RefreshCw size={20} className="animate-spin" /></div>
      ) : extensions.length === 0 ? (
        <Card className="grid place-items-center px-6 py-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-muted text-ink-soft"><PackageOpen size={24} /></span>
          <h2 className="mt-4 text-[15px] font-semibold">No extensions installed</h2>
          <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-ink-soft">Paste a Chrome Web Store link above, or load a local developer folder.</p>
          <button type="button" onClick={loadUnpacked} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-[12px] font-semibold hover:bg-muted"><Code2 size={14} /> Choose developer folder</button>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {extensions.map((extension, index) => (
            <motion.div key={extension.id || extension.path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.035 }}>
              <Card className="content-auto h-full p-4">
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Puzzle size={19} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-[13px] font-semibold">{extension.name}</div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-wide ${extension.source === 'chrome-web-store' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-muted text-ink-soft'}`}>
                        {extension.source === 'chrome-web-store' ? 'Store' : 'Local'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-ink-soft">Version {extension.version} · Manifest V{extension.manifestVersion || '?'}</div>
                    {extension.description && <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-ink-soft">{extension.description}</p>}
                    {extension.status === 'error' && <p className="mt-2 text-[10.5px] text-rose-500">Could not start: {extension.error}</p>}
                  </div>
                </div>
                {!!extension.permissions?.length && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {extension.permissions.slice(0, 3).map((permission) => <span key={permission} className="max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 text-[9px] text-ink-soft">{permission}</span>)}
                    {extension.permissions.length > 3 && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[9px] text-ink-soft">+{extension.permissions.length - 3}</span>}
                  </div>
                )}
                <div className="mt-4 flex items-center gap-1.5 border-t border-border/70 pt-3">
                  {extension.storeUrl && (
                    <button type="button" onClick={() => openWeb(extension.storeUrl, workspaceId)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-muted px-2 py-1.5 text-[11px] font-medium text-ink-soft hover:text-ink"><ExternalLink size={11} /> Store</button>
                  )}
                  {extension.source === 'unpacked' && (
                    <button type="button" onClick={async () => {
                      try {
                        await window.vastra?.extensions?.reload?.(extension.id);
                        toast.success('Extension reloaded successfully');
                        refresh();
                      } catch (e) {
                        toast.error(`Reload failed: ${e.message}`);
                      }
                    }} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-muted px-2 py-1.5 text-[11px] font-medium text-ink-soft hover:text-ink"><RefreshCw size={11} /> Reload</button>
                  )}
                  <button type="button" onClick={() => window.vastra?.extensions?.showFolder?.(extension.path)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-muted px-2 py-1.5 text-[11px] font-medium text-ink-soft hover:text-ink"><FolderOpen size={11} /> Folder</button>
                  <button type="button" onClick={() => remove(extension)} className="inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10"><Trash2 size={11} /> Remove</button>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <div className="mt-5 flex items-start gap-2 rounded-xl border border-border bg-card/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-soft">
        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-500" />
        Electron supports a subset of Chrome extension APIs. Installation and updates work through the Chrome Web Store, but an extension relying on unsupported APIs may have limited features. Install only extensions you trust.
      </div>
    </PageShell>
  );
}
