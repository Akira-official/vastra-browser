import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, ExternalLink, FileJson2, Home, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useSessionStore } from '@/store/sessionStore';

export function GoogleAuthPage() {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const workspaceId = useWorkspaceStore((state) => state.activeId);
  const openHome = useTabStore((state) => state.openHome);
  const checkGoogleConnection = useSessionStore((state) => state.checkGoogleConnection);
  const oauth = status?.oauth || {};

  const refresh = async () => {
    try {
      // Verify with Google first (this also mirrors the approved identity into
      // the persisted Vastra profile), then read back the settled status so a
      // revoked grant is not briefly shown as connected.
      await checkGoogleConnection({ verify: true, force: true });
      setStatus(await window.vastra?.account?.googleStatus?.());
    } catch {
      setError('Google connection status could not be checked.');
    }
  };

  useEffect(() => { refresh(); }, []);

  const run = async (name, action) => {
    if (busy) return;
    setBusy(name);
    setError('');
    try {
      const result = await action();
      if (!result?.ok) {
        if (!result?.canceled) setError(result?.error || 'The Google connection could not be completed.');
      } else if (result?.warning) {
        // e.g. disconnected locally, but Google could not be reached to revoke.
        setError(result.warning);
      }
      await refresh();
    } catch {
      setError('The Google connection could not be completed.');
    } finally {
      setBusy('');
    }
  };

  const openExternal = (action) => run(`external-${action}`, () => window.vastra?.account?.openGoogleExternal?.(action));
  const importClient = () => run('import', () => window.vastra?.account?.importGoogleOAuthClient?.());
  const connect = () => run('connect', () => window.vastra?.account?.connectGoogleOAuth?.());
  const disconnect = () => run('disconnect', () => window.vastra?.account?.disconnectGoogleOAuth?.());

  return (
    <PageShell className="flex min-h-full items-center justify-center py-10">
      <motion.div initial={{ opacity: 0, y: 12, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.28 }} className="w-full max-w-4xl">
        <Card className="overflow-hidden">
          <div className="border-b border-border/70 bg-elevated/70 px-7 py-6">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-xl font-bold text-[#4285f4] shadow-soft" aria-hidden="true">G</span>
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent">Secure desktop account connection</div>
                <h1 className="mt-1 font-serif-display text-4xl tracking-tight">Connect Google without the error loop</h1>
              </div>
            </div>
          </div>

          <div className="grid gap-6 p-7 md:grid-cols-[1fr_280px]">
            <div>
              <p className="text-[14px] leading-7 text-ink">
                Google blocked its sign-in page inside Vastra’s controllable web view. Vastra now uses Google’s supported desktop flow in your default browser and receives only the approved account result through a private localhost callback.
              </p>

              {oauth.connected ? (
                <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-4">
                  <div className="flex items-center gap-3">
                    {oauth.profile?.picture ? <img src={oauth.profile.picture} alt="" className="h-10 w-10 rounded-full" /> : <CheckCircle2 size={30} className="text-emerald-500" />}
                    <div className="min-w-0">
                      <div className="font-semibold text-ink">Google connected to Vastra</div>
                      <div className="truncate text-[11px] text-ink-soft">{oauth.profile?.email || oauth.profile?.name || 'Approved account'}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className={`rounded-2xl border p-4 ${oauth.configured ? 'border-emerald-500/25 bg-emerald-500/[0.06]' : 'border-border/70 bg-muted/25'}`}>
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold"><FileJson2 size={16} className={oauth.configured ? 'text-emerald-500' : 'text-accent'} /> 1. Desktop OAuth client</div>
                    <p className="mt-2 min-h-10 text-[10.5px] leading-relaxed text-ink-soft">{oauth.configured ? `Configured${oauth.projectId ? ` for ${oauth.projectId}` : ''}.` : 'Import the official JSON from Google Cloud Console. It stays encrypted on this PC.'}</p>
                    <button type="button" onClick={importClient} disabled={!!busy} className="v-pill mt-3 h-9 w-full justify-center text-[11px]">
                      {busy === 'import' ? <LoaderCircle size={13} className="animate-spin" /> : <FileJson2 size={13} />} {oauth.configured ? 'Replace client JSON' : 'Import client JSON'}
                    </button>
                    {!oauth.configured ? (
                      <button type="button" onClick={() => openExternal('setup')} disabled={!!busy} className="mt-2 inline-flex w-full items-center justify-center gap-1 text-[10.5px] font-semibold text-accent hover:underline disabled:opacity-45">
                        Create a Desktop client <ArrowUpRight size={12} />
                      </button>
                    ) : null}
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-muted/25 p-4">
                    <div className="flex items-center gap-2 text-[12.5px] font-semibold"><ExternalLink size={16} className="text-accent" /> 2. Connect securely</div>
                    <p className="mt-2 min-h-10 text-[10.5px] leading-relaxed text-ink-soft">Google opens in your trusted browser, then returns the approved identity to Vastra automatically.</p>
                    <button type="button" onClick={connect} disabled={!!busy || !oauth.configured} className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-full bg-accent px-4 text-[11px] font-semibold text-accent-fg shadow-soft transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45">
                      {busy === 'connect' ? <LoaderCircle size={13} className="animate-spin" /> : <ExternalLink size={13} />} Connect with Google
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-5 space-y-3">
                {[
                  'Your password is entered only in your trusted default browser on Google’s page.',
                  'PKCE, a random state value, and a one-time localhost callback protect the handoff.',
                  'OAuth credentials and tokens are encrypted by Windows secure storage and never exposed to webpages or Helix.',
                  'This connects Google APIs to Vastra; it does not copy browser cookies into Docs, Gmail, or YouTube tabs.',
                ].map((text) => (
                  <div key={text} className="flex items-start gap-2.5 text-[11.5px] leading-relaxed text-ink-soft">
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" /><span>{text}</span>
                  </div>
                ))}
              </div>

              {error ? <p role="alert" className="mt-4 rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500">{error}</p> : null}

              <div className="mt-6 flex flex-wrap gap-2">
                <button type="button" onClick={() => openExternal('signin')} disabled={!!busy} className="v-pill h-10 text-[11.5px]"><ExternalLink size={14} /> Open Google in browser</button>
                {oauth.connected ? <button type="button" onClick={disconnect} disabled={!!busy} className="v-pill h-10 text-[11.5px] text-rose-500"><LogOut size={14} /> Disconnect</button> : null}
                <button type="button" onClick={() => openHome(workspaceId)} className="v-pill h-10 text-[11.5px]"><Home size={13} /> Return home</button>
              </div>
            </div>

            <aside className="rounded-2xl border border-border/70 bg-muted/30 p-4">
              <ShieldCheck size={20} className="text-accent" />
              <h2 className="mt-2 text-[13px] font-semibold">Why Chrome and Zen differ</h2>
              <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">
                Chrome has Google’s trusted browser identity integration, while Zen is built directly on Firefox. Vastra currently uses Electron web-content views, which Google classifies as embedded when the app can control them.
              </p>
              <p className="mt-3 text-[10.5px] leading-relaxed text-ink-soft">
                Pretending to be Chrome or importing session cookies would weaken your account security and still be unreliable. Desktop OAuth is the durable supported route.
              </p>
              <button type="button" onClick={() => openExternal('help')} className="mt-4 inline-flex items-center gap-1.5 text-[10.5px] font-medium text-accent hover:underline">Google’s supported-browser help <ArrowUpRight size={11} /></button>
            </aside>
          </div>
        </Card>
      </motion.div>
    </PageShell>
  );
}
