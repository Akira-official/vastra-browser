import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  VenetianMask, EyeOff, Cookie, Crosshair, ShieldCheck, Shield, Lock,
  Plus, ExternalLink, Search, Home as HomeIcon, ArrowRight,
  Sparkle,
} from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { resolveNavigation } from '@/utils/url';
import { cn } from '@/utils/cn';

const FEATURES = [
  { icon: EyeOff,      title: 'No history',  desc: 'Nothing you do here is saved.' },
  { icon: Cookie,      title: 'No cookies',  desc: "We don't store your session cookies." },
  { icon: Crosshair,   title: 'No trackers', desc: "No one's tracking you behind the scenes." },
  { icon: ShieldCheck, title: 'No traces',   desc: 'What you search here stays here.' },
];

export function IncognitoPage({ tab }) {
  const openIncognito = useTabStore((s) => s.openIncognito);
  const openWeb       = useTabStore((s) => s.openWeb);
  const setUrl        = useTabStore((s) => s.setUrl);
  const ws            = useWorkspaceStore((s) => s.activeId);
  const setRoute      = useUIStore((s) => s.setSidebarRoute);
  const [q, setQ] = useState('');

  const search = (e) => {
    e?.preventDefault();
    const u = resolveNavigation(q);
    if (!u) return;
    // Convert THIS incognito landing tab into an incognito web tab so the
    // private session is preserved (incognito flag stays on the tab).
    if (tab) setUrl(tab.id, u);
    else openWeb(u, ws, { incognito: true });
  };

  return (
    <div className="incognito-surface relative min-h-full overflow-hidden">
      {/* subtle private-mode ambient */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_80%_0%,rgb(var(--accent)/0.10),transparent_60%)]" />

      <div className="relative mx-auto grid min-h-full max-w-6xl grid-cols-1 items-center gap-8 px-10 py-12 lg:grid-cols-2">
        {/* Left — copy */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-medium text-ink-soft">
            <VenetianMask size={13} /> Incognito mode
          </span>

          <h1 className="mt-4 font-serif-display text-7xl leading-none tracking-tight">
            Shhh<span className="text-accent">!</span>
          </h1>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink">
            Some browsers remember everything.{' '}
            <span className="font-serif-display italic">Vastra prefers to </span>
            <span className="font-serif-display italic text-accent">forget.</span>
          </p>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <Sparkle size={12} className="text-accent" aria-hidden />
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Feature grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="text-center sm:text-left">
                <f.icon size={20} className="mx-auto text-accent sm:mx-0" />
                <div className="mt-2 text-[12.5px] font-semibold">{f.title}</div>
                <div className="mt-0.5 text-[10.5px] leading-snug text-ink-soft">{f.desc}</div>
              </div>
            ))}
          </div>

          {/* Private note */}
          <div className="mt-5 flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Shield size={15} />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold">Totally private. Nowhere stored.</div>
              <div className="text-[10.5px] text-ink-soft">Not on this device. Not in our servers. Not anywhere.</div>
            </div>
          </div>

          {/* Private search to start browsing right away */}
          <form onSubmit={search} className="mt-4 flex items-center gap-1.5 rounded-full border border-border bg-card pl-4 pr-1.5 focus-within:border-accent/50">
            <Search size={15} className="text-ink-soft" />
            <input
              value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search privately, or paste a URL"
              autoFocus
              data-composite-input="true"
              className="h-10 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-soft/80"
            />
            <button type="submit" className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 text-accent-fg shadow-soft" aria-label="Search privately">
              <ArrowRight size={14} />
            </button>
          </form>

          {/* Open another incognito tab */}
          <motion.button
            whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}
            onClick={() => openIncognito(ws)}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-4 py-3 text-[13.5px] font-medium text-accent-fg shadow-soft"
          >
            <Plus size={15} /> Open a new Incognito tab
          </motion.button>
        </motion.div>

        {/* Right — panda mascot */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, delay: 0.1 }}
          className="relative hidden place-items-center lg:grid"
        >
          {/* soft halo behind the panda */}
          <div className="pointer-events-none absolute h-72 w-72 rounded-full bg-[radial-gradient(circle,rgb(var(--accent)/0.12),transparent_70%)]" />
          <img
            src={`${import.meta.env.BASE_URL || './'}incognito-panda.png`}
            alt="Incognito panda"
            className="relative w-[22rem] max-w-full select-none drop-shadow-[0_24px_50px_rgba(0,0,0,0.18)]"
            draggable={false}
          />
        </motion.div>
      </div>

      {/* Disclaimer footer */}
      <div className="relative mx-10 mb-6 flex items-center gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-ink-soft">
          <Lock size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold">Incognito mode is not completely anonymous.</div>
          <div className="text-[10.5px] text-ink-soft">Your employer, internet service provider, or websites you visit can still see your activity.</div>
        </div>
        <button
          onClick={() => { setRoute('home'); useTabStore.getState().openHome(ws); }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11.5px] font-medium text-ink-soft hover:bg-muted hover:text-ink"
        >
          <HomeIcon size={12} /> Go home
        </button>
      </div>
    </div>
  );
}
