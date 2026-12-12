import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    window.vastra?.app?.reportRendererError?.({
      message: error?.message || 'Unknown renderer error',
      stack: error?.stack || '',
      componentStack: info?.componentStack || '',
      source: 'react-error-boundary',
    });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="grid min-h-screen place-items-center bg-app p-6 text-ink">
        <section className="w-full max-w-xl rounded-3xl border border-border bg-elevated p-7 shadow-pop" role="alert">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-500/12 text-amber-500"><AlertTriangle size={21} /></span>
          <h1 className="mt-4 font-serif-display text-3xl">Vastra recovered from a display error</h1>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">Your browsing data is still safe. Reload the interface to continue; if the problem repeats, Help → Report issue can create a privacy-conscious diagnostic file.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => location.reload()} className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-[12px] font-semibold text-accent-fg"><RefreshCw size={13} /> Reload Vastra</button>
            <button type="button" onClick={() => { location.href = 'app://./index.html'; }} className="v-pill h-10 text-[11.5px]"><Home size={13} /> Open home</button>
          </div>
        </section>
      </main>
    );
  }
}
