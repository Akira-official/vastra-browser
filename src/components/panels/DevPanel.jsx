import React, { useState } from 'react';
import {
  X, Code2, Github, Braces, Pipette, Ruler, Camera, Smartphone, Tablet, Laptop, Wrench, Copy, Check,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { toast } from '../overlays/Toast';
import { cn } from '@/utils/cn';

// Developer tools beside the page: Code space, vscode.dev, a JSON viewer,
// colour picker, ruler, full-page screenshot and responsive preview.
export function DevPanel({ framed = false }) {
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const isWeb = tab?.kind === 'web' && !tab.asleep;
  const ws = useWorkspaceStore((s) => s.activeId);
  const close = () => useUIStore.getState().setSidePanel(null);
  const [repo, setRepo] = useState('');
  const [json, setJson] = useState('');
  const [jsonErr, setJsonErr] = useState('');
  const [colors, setColors] = useState(() => { try { return JSON.parse(localStorage.getItem('vastra.dev.colors') || '[]'); } catch { return []; } });
  const [device, setDevice] = useState(null);
  const [copied, setCopied] = useState('');

  const needWeb = () => { if (!isWeb) { toast.info('Open a web page first.'); return false; } return true; };

  const openRepo = (e) => {
    e.preventDefault();
    const m = /github\.com\/([^/\s]+\/[^/\s#?]+)/i.exec(repo) || /^([\w.-]+\/[\w.-]+)$/.exec(repo.trim());
    if (!m) { toast.info('Type owner/repo or paste a GitHub link.'); return; }
    useTabStore.getState().openWeb(`https://vscode.dev/github/${m[1].replace(/\.git$/, '')}`, ws);
  };

  const formatJson = (mode) => {
    try {
      const value = JSON.parse(json);
      setJson(mode === 'min' ? JSON.stringify(value) : JSON.stringify(value, null, 2));
      setJsonErr('');
    } catch (err) { setJsonErr(err.message); }
  };
  const jsonFromPage = async () => {
    if (!needWeb()) return;
    const page = await window.vastra?.ai?.pageContent?.(tab.id).catch(() => null);
    const raw = page?.text || '';
    setJson(raw);
    try { setJson(JSON.stringify(JSON.parse(raw), null, 2)); setJsonErr(''); } catch { setJsonErr("This page isn't JSON."); }
  };

  const pickColor = async () => {
    if (!('EyeDropper' in window)) { toast.error('The colour picker isn’t available here.'); return; }
    try {
      const { sRGBHex } = await new window.EyeDropper().open();
      const next = [sRGBHex, ...colors.filter((c) => c !== sRGBHex)].slice(0, 10);
      setColors(next);
      localStorage.setItem('vastra.dev.colors', JSON.stringify(next));
      copy(sRGBHex);
    } catch { /* cancelled */ }
  };
  const copy = (text) => {
    window.vastra?.clipboard?.writeText?.(text) || navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(''), 1200);
  };

  const ruler = async () => { if (!needWeb()) return; const r = await window.vastra?.tabs?.toggleRuler?.(tab.id); if (r?.ok) toast.info(r.on ? 'Ruler on — drag to measure, Esc to close.' : 'Ruler off.'); };
  const screenshot = async () => {
    if (!needWeb()) return;
    toast.info('Capturing the whole page…');
    const r = await window.vastra?.tabs?.fullScreenshot?.(tab.id);
    if (r?.ok) toast.success(`Saved full-page screenshot (${r.width}×${r.height})`, { action: { label: 'Show', onClick: () => window.vastra?.files?.show?.(r.path) } });
    else toast.error(r?.error || 'Screenshot failed.');
  };
  const emulate = async (d) => {
    if (!needWeb()) return;
    const next = device === d ? null : d;
    const r = await window.vastra?.tabs?.setDevice?.(tab.id, next);
    if (r?.ok) setDevice(next);
  };

  return (
    <aside className={cn('relative z-20 flex h-full w-[360px] shrink-0 flex-col overflow-hidden bg-surface text-ink', framed ? 'ml-2 rounded-[10px] border border-border/80 dark:border-border/50' : 'border-l border-border/60')} aria-label="Developer tools">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-3">
        <Code2 size={15} className="text-accent" />
        <span className="flex-1 text-[13px] font-semibold">Developer</span>
        <button type="button" onClick={close} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><X size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <Section title="Code">
          <button type="button" onClick={() => useTabStore.getState().openPage('code', ws, 'Code space')} className="flex w-full items-center gap-2.5 rounded-xl bg-accent px-3 py-2.5 text-left text-accent-fg hover:brightness-105">
            <Code2 size={16} />
            <span className="flex-1"><span className="block text-[12.5px] font-semibold">Open Code space</span><span className="block text-[10.5px] opacity-85">HTML, CSS and JS with a live preview</span></span>
          </button>
          <form onSubmit={openRepo} className="mt-2 flex gap-1.5">
            <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2 focus-within:border-accent/60">
              <Github size={12} className="shrink-0 text-ink-soft" />
              <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo or GitHub link" data-composite-input="true" className="min-w-0 flex-1 bg-transparent text-[11.5px] outline-none" />
            </div>
            <button type="submit" className="rounded-lg border border-border px-2.5 text-[11px] text-ink-soft hover:bg-muted hover:text-ink">vscode.dev</button>
          </form>
        </Section>

        <Section title="This page">
          <div className="grid grid-cols-2 gap-1.5">
            <Tool icon={Ruler} label="Ruler" onClick={ruler} />
            <Tool icon={Camera} label="Full screenshot" onClick={screenshot} />
            <Tool icon={Pipette} label="Pick a colour" onClick={pickColor} />
            <Tool icon={Wrench} label="DevTools" onClick={() => needWeb() && window.vastra?.tabs?.toggleDevTools?.(tab.id)} />
          </div>
          <div className="mt-2 text-[10.5px] text-ink-soft">Responsive preview</div>
          <div className="mt-1 grid grid-cols-4 gap-1">
            {[['iphone', Smartphone, 'iPhone'], ['pixel', Smartphone, 'Pixel'], ['ipad', Tablet, 'iPad'], ['laptop', Laptop, 'Laptop']].map(([id, Icon, name]) => (
              <button key={id} type="button" onClick={() => emulate(id)} aria-pressed={device === id}
                className={cn('flex flex-col items-center gap-0.5 rounded-lg border py-1.5 text-[10px] transition-colors', device === id ? 'border-accent bg-accent-soft text-ink' : 'border-border/70 text-ink-soft hover:bg-muted hover:text-ink')}>
                <Icon size={13} /> {name}
              </button>
            ))}
          </div>
          {colors.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {colors.map((c) => (
                <button key={c} type="button" onClick={() => copy(c)} title={`Copy ${c}`} className="flex items-center gap-1 rounded-md border border-border/70 bg-card px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink">
                  <span className="h-3 w-3 rounded-sm border border-black/10" style={{ background: c }} />{c}{copied === c && <Check size={10} className="text-emerald-500" />}
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title="JSON viewer" action={<button type="button" onClick={jsonFromPage} className="text-[10.5px] text-accent hover:underline">From this page</button>}>
          <textarea value={json} onChange={(e) => setJson(e.target.value)} spellCheck="false" placeholder='Paste JSON here, e.g. {"name":"Vastra"}' data-composite-input="true"
            className="h-40 w-full resize-y rounded-lg border border-border/70 bg-card p-2 font-mono text-[11px] leading-relaxed text-ink outline-none focus:border-accent/60" />
          {jsonErr && <p className="mt-1 text-[10.5px] text-rose-500">{jsonErr}</p>}
          <div className="mt-1.5 flex gap-1.5">
            <button type="button" onClick={() => formatJson('pretty')} className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg">Format</button>
            <button type="button" onClick={() => formatJson('min')} className="rounded-lg border border-border px-2.5 py-1 text-[11px] text-ink-soft hover:text-ink">Minify</button>
            <button type="button" onClick={() => copy(json)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] text-ink-soft hover:text-ink"><Copy size={11} /> Copy</button>
          </div>
        </Section>
        <p className="px-1 text-[10.5px] text-ink-soft">Shortcuts: Ctrl+Shift+P command palette · Ctrl+Shift+I DevTools</p>
      </div>
    </aside>
  );
}

function Section({ title, action, children }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card/50 p-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{title}</div>
        {action}
      </div>
      {children}
    </div>
  );
}

function Tool({ icon: Icon, label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-2 text-left text-[11.5px] text-ink hover:border-accent/50 hover:bg-muted">
      <Icon size={13} className="text-accent" /> {label}
    </button>
  );
}
