import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { EditorView } from '@codemirror/view';
import { Code2, Play, Download, ExternalLink, RotateCcw, FileCode2, Paintbrush, Braces } from 'lucide-react';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useUIStore } from '@/store/uiStore';
import { cn } from '@/utils/cn';

// Code space: write HTML, CSS and JavaScript and see it live. The preview is
// a real Chromium page (a hidden tab docked beside the editor), so scripts,
// fonts and APIs behave exactly as they would on a website.

const KEY = 'vastra.codespace.v1';
const STARTER = {
  html: '<main class="card">\n  <h1>Hello, Vastra 👋</h1>\n  <p>Edit the HTML, CSS and JS — the preview updates as you type.</p>\n  <button id="btn">Click me</button>\n</main>\n',
  css: 'body {\n  margin: 0; min-height: 100vh; display: grid; place-items: center;\n  font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0;\n}\n.card { padding: 32px 40px; border-radius: 20px; background: #1e293b; text-align: center; }\nbutton { padding: 10px 18px; border: 0; border-radius: 999px; background: #f97316; color: white; font-weight: 600; cursor: pointer; }\n',
  js: "document.getElementById('btn').addEventListener('click', () => {\n  document.querySelector('h1').textContent = 'You clicked it 🎉';\n});\n",
};

function buildDoc({ html: h, css: c, js: j }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${c}</style></head><body>${h}<script>${j.replace(/<\/script/gi, '<\\/script')}<\/script></body></html>`;
}
const toDataUrl = (doc) => `data:text/html;charset=utf-8,${encodeURIComponent(doc)}`;

// Editor colors follow the Vastra theme.
const vastraTheme = EditorView.theme({
  '&': { backgroundColor: 'rgb(var(--card))', color: 'rgb(var(--ink))', height: '100%', fontSize: '13px' },
  '.cm-content': { fontFamily: 'ui-monospace, "Cascadia Code", Consolas, monospace', caretColor: 'rgb(var(--accent))' },
  '.cm-gutters': { backgroundColor: 'rgb(var(--surface))', color: 'rgb(var(--ink-soft))', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'rgb(var(--muted) / 0.6)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgb(var(--muted))' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'rgb(var(--accent) / 0.25) !important' },
  '.cm-cursor': { borderLeftColor: 'rgb(var(--accent))' },
});

export function CodePage() {
  const [files, setFiles] = useState(() => { try { return { ...STARTER, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return STARTER; } });
  const [active, setActive] = useState('html');
  const [auto, setAuto] = useState(true);
  const slotRef = useRef(null);
  const previewTab = useTabStore((s) => s.tabs.find((t) => t.aiPanel === 'code-preview'));
  const blocked = useUIStore((s) => s.showCommandPalette || s.showProfile || Object.keys(s.nativeOverlays || {}).length > 0);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(files)); }, [files]);

  // One hidden tab renders the preview.
  useEffect(() => {
    useUIStore.getState().setAIPanel(false);
    useTabStore.getState().ensureAITab('code-preview', toDataUrl(buildDoc(files)));
    return () => window.vastra?.tabs?.setSide?.(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = () => { if (previewTab) window.vastra?.tabs?.loadUrl?.(previewTab.id, toDataUrl(buildDoc(files))); };
  useEffect(() => {
    if (!auto || !previewTab) return undefined;
    const t = setTimeout(run, 450);
    return () => clearTimeout(t);
  }, [files, auto, previewTab?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dock the preview over the right-hand slot.
  useLayoutEffect(() => {
    if (!previewTab || blocked || !window.vastra?.tabs?.setSide) { window.vastra?.tabs?.setSide?.(null); return undefined; }
    const push = () => {
      const r = slotRef.current?.getBoundingClientRect();
      if (r) window.vastra.tabs.setSide({ id: previewTab.id, x: r.left, y: r.top, width: r.width, height: r.height, radius: 10 });
    };
    push();
    const ro = new ResizeObserver(push);
    if (slotRef.current) ro.observe(slotRef.current);
    window.addEventListener('resize', push);
    return () => { ro.disconnect(); window.removeEventListener('resize', push); };
  }, [previewTab?.id, blocked]);

  const extensions = useMemo(() => [vastraTheme, EditorView.lineWrapping, active === 'html' ? html() : active === 'css' ? css() : javascript({ jsx: false })], [active]);

  const download = () => {
    const blob = new Blob([buildDoc(files)], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'vastra-code-space.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const TABS = [['html', 'HTML', FileCode2], ['css', 'CSS', Paintbrush], ['js', 'JavaScript', Braces]];

  return (
    <div className="flex h-full flex-col bg-app">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/60 px-4">
        <Code2 size={17} className="text-accent" />
        <span className="text-[14px] font-semibold text-ink">Code space</span>
        <div className="ml-3 flex rounded-lg bg-muted/70 p-0.5">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setActive(id)} className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px]', active === id ? 'bg-card text-ink shadow-sm' : 'text-ink-soft hover:text-ink')}>
              <Icon size={12} /> {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <label className="flex items-center gap-1.5 text-[11.5px] text-ink-soft"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-[rgb(var(--accent))]" /> Live</label>
          <button type="button" onClick={run} className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-accent-fg"><Play size={12} /> Run</button>
          <button type="button" onClick={() => useTabStore.getState().openWeb(toDataUrl(buildDoc(files)), useWorkspaceStore.getState().activeId)} title="Open preview in a tab" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><ExternalLink size={14} /></button>
          <button type="button" onClick={download} title="Download as one HTML file" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><Download size={14} /></button>
          <button type="button" onClick={() => { if (window.confirm('Start over with the example?')) setFiles(STARTER); }} title="Reset" className="grid h-8 w-8 place-items-center rounded-lg text-ink-soft hover:bg-muted hover:text-ink"><RotateCcw size={14} /></button>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 p-2">
        <div className="min-h-0 overflow-hidden rounded-[10px] border border-border/60">
          <CodeMirror
            value={files[active]}
            height="100%"
            style={{ height: '100%' }}
            theme="none"
            extensions={extensions}
            onChange={(value) => setFiles((f) => ({ ...f, [active]: value }))}
            basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true, bracketMatching: true, closeBrackets: true, highlightActiveLine: true }}
          />
        </div>
        <div ref={slotRef} className="relative min-h-0 rounded-[10px] border border-border/60 bg-white">
          {!previewTab && <div className="grid h-full place-items-center text-[12px] text-ink-soft">Starting preview…</div>}
        </div>
      </div>
    </div>
  );
}
