import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Cpu, HardDrive, MemoryStick, Network, RefreshCw, ShieldAlert, Square } from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/overlays/Toast';
import { useTabStore } from '@/store/tabStore';

export function TaskManagerPage() {
  const [snapshot, setSnapshot] = useState({ processes: [], gpu: {}, sampledAt: 0 });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const result = await window.vastra?.system?.taskManager?.();
      if (result) setSnapshot(result);
    } catch {
      toast.error('Could not read browser process metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, 2000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const endProcess = async (row) => {
    if (!row.tabId) return;
    const result = await window.vastra?.system?.endTabProcess?.(row.tabId);
    if (result) {
      useTabStore.getState().close(row.tabId);
      toast.success(`${row.title || 'Tab'} ended`);
      refresh();
    } else {
      toast.error('That tab process could not be ended');
    }
  };

  const totalCpu = snapshot.processes.reduce((sum, item) => sum + Number(item.cpu || 0), 0);
  const totalRam = snapshot.processes.reduce((sum, item) => sum + Number(item.memory || 0), 0);

  return (
    <PageShell className="max-w-7xl">
      <PageHeader
        title="Vastra Task Manager"
        subtitle="Live CPU and memory usage across the browser. Refreshes every two seconds."
        right={
          <button type="button" onClick={refresh} className="v-pill py-1.5 text-[11px]">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric icon={Cpu} label="Total CPU" value={`${totalCpu.toFixed(1)}%`} tone="orange" />
        <Metric icon={MemoryStick} label="Working memory" value={formatMemory(totalRam)} tone="violet" />
        <Metric icon={Activity} label="Processes" value={snapshot.processes.length} tone="emerald" />
        <Metric icon={HardDrive} label="GPU status" value={gpuSummary(snapshot.gpu)} tone="sky" />
      </div>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-[minmax(240px,1fr)_100px_120px_110px_100px_52px] gap-2 border-b border-border/70 bg-muted/45 px-4 py-2 text-[9.5px] font-semibold uppercase tracking-wider text-ink-soft">
          <span>Task</span><span className="text-right">CPU</span><span className="text-right">Memory</span><span className="text-right">Network</span><span className="text-right">Process</span><span />
        </div>
        {snapshot.processes.length === 0 ? (
          <div className="grid min-h-56 place-items-center text-center">
            <div>
              <Activity className="mx-auto text-ink-soft" size={26} />
              <div className="mt-2 text-[13px] font-medium">{loading ? 'Sampling browser processes…' : 'Process metrics unavailable'}</div>
              <div className="mt-1 text-[10.5px] text-ink-soft">This view requires the packaged Electron browser.</div>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-border/55">
            {snapshot.processes.map((row) => (
              <motion.div
                layout
                key={`${row.pid}-${row.tabId || row.type}`}
                className="grid min-h-[58px] grid-cols-[minmax(240px,1fr)_100px_120px_110px_100px_52px] items-center gap-2 px-4 py-2 text-[11px] transition-colors hover:bg-muted/30"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    {row.tabId ? <Square size={13} /> : <Cpu size={13} />}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium">{row.title || row.name || row.type || 'Browser process'}</div>
                    <div className="truncate text-[9.5px] text-ink-soft">{row.url || row.type || 'Vastra system process'}</div>
                  </div>
                </div>
                <span className="text-right tabular-nums">{Number(row.cpu || 0).toFixed(1)}%</span>
                <span className="text-right tabular-nums">{formatMemory(row.memory)}</span>
                <span className="text-right text-ink-soft">{row.network == null ? '—' : formatBytes(row.network)}</span>
                <span className="text-right font-mono text-[10px] text-ink-soft">{row.pid}</span>
                <button
                  type="button"
                  disabled={!row.tabId}
                  onClick={() => endProcess(row)}
                  title={row.tabId ? 'End tab process' : 'Protected browser process'}
                  aria-label={row.tabId ? `End ${row.title || 'tab'} process` : 'Protected browser process'}
                  className="grid h-8 w-8 place-items-center rounded-xl text-ink-soft transition hover:bg-rose-500/10 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-25"
                >
                  <Square size={12} fill="currentColor" />
                </button>
              </motion.div>
            ))}
          </div>
        )}
      </Card>

      <div className="mt-3 flex items-start gap-2 rounded-2xl border border-border/70 bg-card/65 p-3 text-[10.5px] leading-relaxed text-ink-soft">
        <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber-500" />
        <span>Ending is limited to a Vastra tab process. Browser, GPU, network, and utility processes are protected so one click cannot corrupt the profile. Electron does not expose reliable per-process network throughput, so unsupported values appear as “—”.</span>
      </div>
    </PageShell>
  );
}

function Metric({ icon: Icon, label, value, tone }) {
  const tones = {
    orange: 'bg-orange-500/12 text-orange-500',
    violet: 'bg-violet-500/12 text-violet-500',
    emerald: 'bg-emerald-500/12 text-emerald-500',
    sky: 'bg-sky-500/12 text-sky-500',
  };
  return (
    <Card className="flex items-center gap-3 p-3.5">
      <span className={`grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}><Icon size={16} /></span>
      <div className="min-w-0">
        <div className="truncate text-[9.5px] font-semibold uppercase tracking-wider text-ink-soft">{label}</div>
        <div className="mt-0.5 truncate text-[15px] font-semibold tabular-nums">{value}</div>
      </div>
    </Card>
  );
}

function formatMemory(kilobytes = 0) {
  return formatBytes(Number(kilobytes || 0) * 1024);
}

function formatBytes(bytes = 0) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function gpuSummary(status = {}) {
  const values = Object.values(status || {});
  if (!values.length) return 'Unknown';
  const accelerated = values.filter((value) => value === 'enabled_on' || value === 'enabled').length;
  return accelerated ? `${accelerated} active` : 'Software';
}
