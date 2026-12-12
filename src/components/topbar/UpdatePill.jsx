import React from 'react';
import { ArrowDownCircle, ShieldAlert } from 'lucide-react';
import { useUpdateStore } from '@/store/updateStore';
import { cn } from '@/utils/cn';

// Quiet, Chrome-style "Restart to update" affordance. It only appears once an
// update is fully downloaded (or a security minimum is not met) — never while
// the download is still running, so it never asks the user to wait.
export function UpdatePill() {
  const state = useUpdateStore((s) => s.state);
  const install = useUpdateStore((s) => s.install);
  if (!state) return null;

  const ready = state.status === 'ready';
  if (!ready && !state.required) return null;

  const urgent = state.required || state.stale;
  const label = ready ? 'Restart to update' : 'Security update required';
  const Icon = state.required ? ShieldAlert : ArrowDownCircle;

  return (
    <button
      type="button"
      onClick={() => (ready ? install() : window.vastra?.updates?.check?.())}
      title={ready ? `Vastra ${state.available?.version || ''} is ready. Your tabs will reopen.` : 'This version is no longer supported. Update to stay protected.'}
      className={cn(
        'mr-1 flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all duration-200',
        urgent
          ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 dark:text-amber-400'
          : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400',
      )}
    >
      <Icon size={12} />
      <span>{label}</span>
    </button>
  );
}
