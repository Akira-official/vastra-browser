import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle, BookOpen, Bug, Camera, CheckCircle2, ChevronDown, Clipboard,
  FileText, HelpCircle, Info, Keyboard, RefreshCw, ShieldCheck, Sparkles,
  TerminalSquare, Wrench,
} from 'lucide-react';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { AppIcon } from '@/components/ui/AppIcon';
import { toast } from '@/components/overlays/Toast';
import { useUIStore } from '@/store/uiStore';
import { formatBytes, useUpdateStore } from '@/store/updateStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { siteUrl } from '@/utils/site';
import { CURRENT_RELEASE } from '@/features/releaseNotes';

const openSite = (url) => useTabStore.getState().openWeb(url, useWorkspaceStore.getState().activeId);
import { cn } from '@/utils/cn';

const TABS = [
  { id: 'about', label: 'About', icon: Info },
  { id: 'new', label: 'What’s new', icon: Sparkles },
  { id: 'docs', label: 'Help & shortcuts', icon: BookOpen },
  { id: 'troubleshoot', label: 'Troubleshooting', icon: Wrench },
  { id: 'report', label: 'Report an issue', icon: Bug },
];

const SHORTCUTS = [
  ['New tab', 'Ctrl + T'], ['New window', 'Ctrl + N'], ['Incognito window', 'Ctrl + Shift + N'],
  ['Downloads', 'Ctrl + J'], ['Clear browsing data', 'Ctrl + Shift + Delete'], ['Print', 'Ctrl + P'],
  ['Find', 'Ctrl + F'], ['Save page', 'Ctrl + S'], ['Tab search', 'Ctrl + Shift + A'],
  ['Developer tools', 'Ctrl + Shift + I'], ['Report issue', 'Alt + Shift + I'],
];

// Highlights of the current release. The full history is on the website.
const RELEASE_TITLE = CURRENT_RELEASE.title;
const RELEASE_NOTES = CURRENT_RELEASE.items.map((it) => it.text);

const FAQ = [
  ['Does Google sign-in turn on Chrome Sync?', 'No. Chrome Sync is reserved for Google Chrome. Signing in to Google inside a Vastra tab keeps you signed in across Gmail, YouTube, Docs and “Sign in with Google” on other sites, but your bookmarks, passwords and history stay on this device.'],
  ['Is Incognito really separate?', 'Yes. Private windows are forced by the Electron main process onto a memory-only Chromium partition and are excluded from Vastra history and recently closed tabs.'],
  ['Where are passwords stored?', 'The vault is encrypted with your operating-system account through Electron safeStorage. Vastra never falls back to plaintext storage.'],
  ['Why can’t Vastra cast yet?', 'Electron does not expose Chromium’s native Cast controller. Vastra surfaces the command honestly but does not fake a receiver connection.'],
];

export function HelpPage() {
  const requested = useUIStore((s) => s.helpSection);
  const consumeRequested = useUIStore((s) => s.consumeHelpSection);
  const [tab, setTab] = useState(requested || 'about');
  const [info, setInfo] = useState(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    window.vastra?.app?.getInfo?.().then(setInfo).catch(() => {});
  }, []);

  useEffect(() => {
    if (!requested) return;
    setTab(requested);
    consumeRequested();
  }, [requested, consumeRequested]);

  const saveScreenshot = async () => {
    const result = await window.vastra?.app?.saveScreenshot?.();
    if (result?.ok) toast.success('Screenshot saved');
    else if (!result?.canceled) toast.error(result?.error || 'Screenshot could not be saved');
  };

  const saveDiagnostics = async () => {
    const result = await window.vastra?.app?.saveDiagnostics?.(note);
    if (result?.ok) toast.success('Diagnostic report saved');
    else if (!result?.canceled) toast.error(result?.error || 'Report could not be saved');
  };

  return (
    <PageShell className="max-w-7xl">
      <PageHeader title="Help & About" subtitle="Version details, shortcuts, troubleshooting, and privacy-conscious issue reporting." />

      <div className="mb-5 flex flex-wrap gap-1 rounded-2xl border border-border/75 bg-card/75 p-1.5 shadow-soft">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-[11.5px] font-medium transition-all',
              tab === id ? 'bg-elevated text-ink shadow-sm' : 'text-ink-soft hover:bg-muted/55 hover:text-ink',
            )}
          >
            <Icon size={13} className={tab === id ? 'text-accent' : ''} /> {label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18 }}>
          {tab === 'about' && <About info={info} />}
          {tab === 'new' && <WhatsNew version={info?.version} />}
          {tab === 'docs' && <Docs />}
          {tab === 'troubleshoot' && <Troubleshooting onLogs={() => window.vastra?.app?.openLogs?.()} />}
          {tab === 'report' && <Report note={note} setNote={setNote} onScreenshot={saveScreenshot} onSave={saveDiagnostics} onLogs={() => window.vastra?.app?.openLogs?.()} />}
        </motion.div>
      </AnimatePresence>
    </PageShell>
  );
}

function About({ info }) {
  const update = useUpdateStore((s) => s.state);
  const check = useUpdateStore((s) => s.check);
  const download = useUpdateStore((s) => s.download);
  const install = useUpdateStore((s) => s.install);
  const setPrefs = useUpdateStore((s) => s.setPrefs);
  const status = update?.status || 'idle';
  const checking = status === 'checking';
  const lastChecked = update?.lastChecked ? new Date(update.lastChecked).toLocaleString() : 'Never';

  const onCheck = async () => {
    const next = await check();
    if (next?.status === 'up-to-date') toast.success(`Vastra ${next.currentVersion} is up to date`);
    else if (next?.status === 'error' || next?.status === 'unsupported') toast.error(next.error || 'Update status could not be checked');
  };

  return (
    <div className="grid grid-cols-12 gap-4">
      <Card className="relative col-span-12 overflow-hidden p-6 lg:col-span-8">
        <div className="bg-vastra-mesh pointer-events-none absolute inset-0 opacity-55" />
        <div className="relative flex items-center gap-5">
          <AppIcon size={92} />
          <div className="min-w-0">
            <h2 className="font-serif-display text-4xl tracking-tight">Vastra</h2>
            <p className="mt-1 max-w-lg text-[12px] leading-relaxed text-ink-soft">A calm, productive Chromium browser built around workspaces, vertical tabs, and explicit privacy boundaries.</p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[10.5px] text-ink-soft">
              <Badge>Version {info?.version || '—'}</Badge>
              <Badge>Build {info?.build || '—'}</Badge>
              <Badge>Chromium {info?.chromium || '—'}</Badge>
              <Badge>Electron {info?.electron || '—'}</Badge>
            </div>
          </div>
        </div>
      </Card>

      <Card className="col-span-12 flex flex-col justify-between p-5 lg:col-span-4">
        <div>
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <RefreshCw size={15} className="text-accent" /> Updates
          </div>
          <UpdateStatus update={update} />
          <p className="mt-2 text-[10px] text-ink-soft/70">Last checked: {lastChecked}</p>
        </div>

        <div className="mt-4 space-y-3">
          {status === 'ready' ? (
            <button type="button" onClick={install} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-3 text-[11.5px] font-semibold text-white shadow-soft hover:brightness-110">
              Restart to update
            </button>
          ) : status === 'available' ? (
            <button type="button" onClick={download} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110">
              Download update
            </button>
          ) : (
            <button type="button" onClick={onCheck} disabled={checking || status === 'downloading'} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110 disabled:opacity-60">
              <RefreshCw size={12} className={checking ? 'animate-spin' : ''} /> {checking ? 'Checking…' : 'Check for updates'}
            </button>
          )}
          <label className="flex items-center justify-between gap-2 text-[10.5px] text-ink-soft">
            <span>Download updates automatically</span>
            <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={update?.autoDownload !== false} onChange={(e) => setPrefs({ autoDownload: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between gap-2 text-[10.5px] text-ink-soft">
            <span>Get beta versions early</span>
            <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={update?.channel === 'beta'} onChange={(e) => setPrefs({ channel: e.target.checked ? 'beta' : 'latest' })} />
          </label>
        </div>
      </Card>
    </div>
  );
}

function UpdateStatus({ update }) {
  const status = update?.status;
  const box = 'mt-3 flex items-start gap-1.5 rounded-xl p-2.5 text-[10.5px] font-medium leading-relaxed';
  if (update?.required && status !== 'ready') {
    return <div className={cn(box, 'bg-amber-500/12 text-amber-600')}><AlertTriangle size={13} className="mt-0.5 shrink-0" /> This version has a known security issue. Update now to stay protected.</div>;
  }
  switch (status) {
    case 'up-to-date':
      return <div className={cn(box, 'bg-emerald-500/10 text-emerald-600')}><CheckCircle2 size={13} className="mt-0.5 shrink-0" /> Vastra {update.currentVersion} is up to date.</div>;
    case 'available':
      return <ReleaseBlurb update={update} lead={`Vastra ${update.available?.version} is available.`} />;
    case 'downloading': {
      const p = update.progress;
      return (
        <div className="mt-3 space-y-1.5">
          <div className="text-[10.5px] font-medium text-ink">Downloading Vastra {update.available?.version}…</div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${p?.percent || 2}%` }} /></div>
          <div className="text-[10px] text-ink-soft/70">{p?.total ? `${formatBytes(p.transferred)} of ${formatBytes(p.total)}` : 'Starting…'} · you can keep browsing</div>
        </div>
      );
    }
    case 'ready':
      return <ReleaseBlurb update={update} lead={`Vastra ${update.available?.version} is ready. Restart now, or it installs when you quit. Your tabs reopen either way.`} />;
    case 'error':
      return <div className={cn(box, 'bg-rose-500/10 text-rose-500')}><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {update.error}</div>;
    case 'unsupported':
      return <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">Automatic updates run in the installed app. This development build updates from source.</p>;
    default:
      return <p className="mt-2 text-[10.5px] leading-relaxed text-ink-soft">Vastra checks for updates in the background and installs them the next time you restart. Every update is integrity-checked before it runs.</p>;
  }
}

function ReleaseBlurb({ update, lead }) {
  return (
    <div className="mt-3 space-y-2">
      <div className="text-[11px] font-semibold text-accent">{lead}</div>
      {update.available?.releaseNotes && (
        <p className="max-h-32 overflow-auto whitespace-pre-line rounded-lg border border-border bg-app/50 p-2 text-[10.5px] leading-relaxed text-ink-soft">
          {update.available.releaseNotes.replace(/<[^>]+>/g, '')}
        </p>
      )}
    </div>
  );
}

function WhatsNew({ version }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-border/70 bg-accent-soft/45 p-5">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">Release notes</div>
        <h2 className="mt-1 text-[20px] font-semibold">{RELEASE_TITLE}</h2>
        <p className="mt-1 text-[11px] text-ink-soft">Vastra {version || ''} highlights. Every release is listed in the changelog.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => openSite(siteUrl.changelog(version))} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-[11.5px] font-semibold text-accent-fg hover:brightness-110">
            <FileText size={12} /> Full changelog
          </button>
          <button type="button" onClick={() => openSite(siteUrl.privacy())} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[11.5px] font-medium text-ink-soft hover:text-ink">
            <ShieldCheck size={12} /> Privacy policy
          </button>
        </div>
      </div>
      <div className="grid gap-2 p-5 md:grid-cols-2">
        {RELEASE_NOTES.map((note, index) => (
          <div key={note} className="flex items-start gap-2.5 rounded-2xl border border-border/65 bg-app/45 p-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-accent-soft text-[10px] font-bold text-accent">{index + 1}</span>
            <span className="text-[11px] leading-relaxed text-ink-soft">{note}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Docs() {
  return (
    <div className="grid grid-cols-12 gap-4">
      <Card className="col-span-12 p-5 lg:col-span-7">
        <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><Keyboard size={16} className="text-accent" /> Keyboard shortcuts</div>
        <div className="divide-y divide-border/55">
          {SHORTCUTS.map(([label, shortcut]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-2 text-[11.5px]">
              <span>{label}</span><kbd className="kbd">{shortcut}</kbd>
            </div>
          ))}
        </div>
      </Card>
      <div className="col-span-12 space-y-4 lg:col-span-5">
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><HelpCircle size={16} className="text-accent" /> Frequently asked</div>
          <div className="space-y-2">{FAQ.map(([question, answer]) => <Faq key={question} question={question} answer={answer} />)}</div>
        </Card>
        <Card className="p-4 text-[10.5px] leading-relaxed text-ink-soft">
          <ShieldCheck size={14} className="mr-1.5 inline text-emerald-500" /> Password, profile, and Google-session boundaries are explained inline wherever they matter, not hidden in legal copy.
        </Card>
      </div>
    </div>
  );
}

function Troubleshooting({ onLogs }) {
  const steps = [
    ['A page looks broken', 'Reload it, disable a recently installed extension, then temporarily relax tracker blocking for that site.'],
    ['A login does not persist', 'Use a regular tab, finish the site’s sign-in flow, then exit Vastra normally once so Chromium can flush storage.'],
    ['Vastra feels slow', 'Open More tools → Task Manager, sort by CPU or memory, then end only the affected tab process.'],
    ['A shortcut is swallowed by a page', 'Browser-reserved shortcuts are forwarded from focused web pages. Check Help & shortcuts for the exact combination.'],
  ];
  return (
    <div className="grid grid-cols-12 gap-4">
      <Card className="col-span-12 overflow-hidden lg:col-span-8">
        <div className="border-b border-border/70 p-4 text-[14px] font-semibold">Troubleshooting guide</div>
        <div className="divide-y divide-border/55">
          {steps.map(([title, detail], index) => (
            <div key={title} className="flex gap-3 p-4">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-accent-soft text-[10px] font-bold text-accent">{index + 1}</span>
              <div><div className="text-[12px] font-semibold">{title}</div><div className="mt-0.5 text-[10.5px] leading-relaxed text-ink-soft">{detail}</div></div>
            </div>
          ))}
        </div>
      </Card>
      <Card className="col-span-12 p-5 lg:col-span-4">
        <TerminalSquare size={20} className="text-accent" />
        <h3 className="mt-2 text-[14px] font-semibold">Application logs</h3>
        <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">Logs help diagnose packaged-app failures. Review them before sharing because visited URLs may appear.</p>
        <button type="button" onClick={onLogs} className="v-pill mt-4 w-full justify-center py-2 text-[11px]"><FileText size={12} /> Show log file</button>
      </Card>
    </div>
  );
}

function Report({ note, setNote, onScreenshot, onSave, onLogs }) {
  return (
    <div className="grid grid-cols-12 gap-4">
      <Card className="col-span-12 p-5 lg:col-span-8">
        <div className="flex items-center gap-2 text-[14px] font-semibold"><Bug size={16} className="text-accent" /> Create a diagnostic report</div>
        <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">Describe what happened and the steps that reproduced it. The saved report includes app/build details but never embeds cookies, passwords, vault data, or logs.</p>
        <textarea value={note} onChange={(event) => setNote(event.target.value.slice(0, 5000))} placeholder="What happened? What did you expect? Which steps reproduce it?" className="mt-3 h-44 w-full resize-none rounded-2xl border border-border bg-app/60 p-3 text-[12px] leading-relaxed outline-none placeholder:text-ink-soft/65 focus:border-accent/60" />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onSave} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110"><FileText size={12} /> Save diagnostic report</button>
          <button type="button" onClick={onScreenshot} className="v-pill py-2 text-[11px]"><Camera size={12} /> Save screenshot</button>
          <button type="button" onClick={onLogs} className="v-pill py-2 text-[11px]"><TerminalSquare size={12} /> Show logs</button>
        </div>
      </Card>
      <Card className="col-span-12 p-5 lg:col-span-4">
        <AlertTriangle size={20} className="text-amber-500" />
        <h3 className="mt-2 text-[14px] font-semibold">Before sharing</h3>
        <ul className="mt-2 space-y-2 text-[10.5px] leading-relaxed text-ink-soft">
          <li>• Review screenshots for private page content.</li>
          <li>• Review logs for visited URLs.</li>
          <li>• Never include passwords, payment details, or cookie values.</li>
          <li>• The report identifies only build and operating-system architecture.</li>
        </ul>
      </Card>
    </div>
  );
}

function Badge({ children }) {
  return <span className="rounded-full border border-border/70 bg-card/75 px-2.5 py-1">{children}</span>;
}

function Faq({ question, answer }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-border/65 bg-app/40">
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-center justify-between gap-2 p-3 text-left text-[11px] font-medium">
        {question}<ChevronDown size={13} className={cn('shrink-0 text-ink-soft transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><p className="px-3 pb-3 text-[10.5px] leading-relaxed text-ink-soft">{answer}</p></motion.div>}
      </AnimatePresence>
    </div>
  );
}
