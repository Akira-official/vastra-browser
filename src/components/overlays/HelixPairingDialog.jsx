import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, Check, ShieldCheck, X } from 'lucide-react';
import { toast } from './Toast';
import { useDialog } from '@/hooks/useDialog';

export function HelixPairingDialog() {
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    window.vastra?.helix?.getPairing?.().then((state) => { if (alive && state?.pending) setRequest(state.pending); });
    const off = window.vastra?.helix?.onPairingRequested?.((value) => setRequest(value));
    return () => { alive = false; off?.(); };
  }, []);
  // This is a security prompt, so dismissing it must never mean "approve".
  // Escape declines, matching how browsers treat a dismissed permission
  // request. The focus trap keeps keyboard users from tabbing onto the page
  // behind an unanswered grant request.
  const { ref: dialogRef } = useDialog(!!request, () => { if (!busy) answer(false); }, { labelledBy: 'helix-pair-title' });

  const answer = async (approved) => {
    if (!request || busy) return;
    setBusy(true);
    try {
      const result = await window.vastra?.helix?.respondPairing?.(request.requestId, approved);
      if (!result?.ok) throw new Error(result?.error || 'The connection request expired.');
      setRequest(null);
      approved ? toast.success('Helix connected to Vastra') : toast.info('Helix connection declined');
    } catch (error) { toast.error(error.message || 'Could not answer the Helix request'); setRequest(null); }
    finally { setBusy(false); }
  };
  return <AnimatePresence>{request && (
    <motion.div className="fixed inset-0 z-[100] grid place-items-center bg-black/55 p-5 backdrop-blur-sm" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
      <motion.div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="helix-pair-title" className="w-full max-w-[470px] overflow-hidden rounded-3xl border border-border bg-elevated shadow-pop" initial={{y:20,opacity:0,scale:.97}} animate={{y:0,opacity:1,scale:1}} exit={{y:12,opacity:0,scale:.98}}>
        <div className="flex items-start gap-4 border-b border-border bg-gradient-to-br from-orange-500/10 via-violet-500/5 to-transparent p-6">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-orange-500 text-white shadow-soft"><Bot size={24}/></span>
          <div><div className="mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-orange-500"><ShieldCheck size={13}/> Secure local connection</div><h2 id="helix-pair-title" className="text-[20px] font-bold text-ink">Connect Helix to Vastra?</h2><p className="mt-1 text-[12px] leading-relaxed text-ink-soft">Helix requested access to Vastra’s local AI browser controls.</p></div>
        </div>
        <div className="space-y-4 p-6">
          <div className="rounded-2xl border border-border bg-app/60 p-4 text-[12px] leading-relaxed text-ink-soft"><div className="mb-2 font-semibold text-ink">If you approve, Helix can:</div><div className="space-y-2"><div className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-500"/>Read and operate websites in separate background tabs.</div><div className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-500"/>Run research and multiple parallel agents with isolated tabs.</div><div className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-emerald-500"/>Reconnect after restarts until you disconnect in either app.</div></div></div>
          <p className="text-[11px] leading-relaxed text-ink-soft">This does not share passwords or copy authentication cookies. Sensitive actions still use Vastra’s approval gates. Disconnect anytime in either app.</p>
          <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={()=>answer(false)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-[12px] font-semibold text-ink hover:bg-muted disabled:opacity-60"><X size={14}/>Not now</button><button type="button" disabled={busy} onClick={()=>answer(true)} autoFocus className="inline-flex h-10 items-center gap-2 rounded-xl bg-orange-500 px-4 text-[12px] font-semibold text-white shadow-soft hover:brightness-105 disabled:opacity-60"><ShieldCheck size={14}/>{busy?'Connecting…':'Connect Helix'}</button></div>
        </div>
      </motion.div>
    </motion.div>
  )}</AnimatePresence>;
}
