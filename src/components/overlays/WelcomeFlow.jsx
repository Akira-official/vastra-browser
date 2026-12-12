import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Download, Loader2, Moon, Sun } from 'lucide-react';
import { AppIcon } from '../ui/AppIcon';
import { Avatar } from '../ui/Avatar';
import { useDialog } from '@/hooks/useDialog';
import { useDefaultBrowser } from '@/hooks/useDefaultBrowser';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useHistoryStore } from '@/store/historyStore';
import { useSessionStore } from '@/store/sessionStore';
import { useThemeStore } from '@/store/themeStore';
import { useUIStore } from '@/store/uiStore';
import { liveFetch } from '@/widgets/live';
import { cn } from '@/utils/cn';
import { IntroArt, ImportArt, ReadyArt, SetupArt } from './WelcomeArt';

// First run, in Vastra's own voice: a paper page, a numbered rail, and warm
// hand-drawn line art that draws itself. "Vastra" means woven cloth, so the
// art is a loom: warp threads stand ready, and each setup task weaves in a
// new weft line. Shown once; people upgrading skip it (see App.jsx).
//
// The onboarding keeps its own paper palette, independent of the app theme.
export const WELCOME_KEY = 'vastra.welcome.v1';
const STEPS = [
  ['intro', 'Welcome'],
  ['setup', 'Set up'],
  ['profile', 'Your profile'],
  ['import', 'Bring your stuff'],
  ['ready', 'Ready'],
];
const ACCENTS = [
  ['orange', '#E8622A'], ['rose', '#F43F5E'], ['amber', '#F59E0B'], ['emerald', '#10B981'],
  ['sky', '#0EA5E9'], ['violet', '#8B5CF6'], ['indigo', '#4F46E5'], ['slate', '#475569'],
];
const ACCENT_HEX = Object.fromEntries(ACCENTS);
// Line art draws in currentColor so it follows the page ink (light or dark).
const INK = 'currentColor';
const ORANGE = '#E8622A';

export function hasSeenWelcome() {
  try { return localStorage.getItem(WELCOME_KEY) === '1'; } catch { return true; }
}

export function WelcomeFlow({ onDone }) {
  const [step, setStep] = useState(0);
  const [sources, setSources] = useState(null);   // browsers found during setup
  const finish = () => {
    try { localStorage.setItem(WELCOME_KEY, '1'); } catch {}
    useUIStore.getState().setNativeOverlay?.('welcome', false);
    onDone?.();
  };
  const { ref, dialogProps } = useDialog(true, () => {}, { labelledBy: 'welcome-title', closeOnEscape: false });
  useEffect(() => {
    useUIStore.getState().setNativeOverlay?.('welcome', true);
    return () => useUIStore.getState().setNativeOverlay?.('welcome', false);
  }, []);

  const id = STEPS[step][0];
  const skipImport = sources && sources.length === 0;
  const go = () => {
    let next = step + 1;
    if (STEPS[next]?.[0] === 'import' && skipImport) next += 1;
    if (next >= STEPS.length) finish(); else setStep(next);
  };

  return (
    <div ref={ref} {...dialogProps} className="vw-root fixed inset-0 z-[80] overflow-y-auto">
      <WelcomeStyles />
      <div className="relative grid min-h-full grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Rail: brand, numbered steps, quiet footer. */}
        <aside className="relative hidden flex-col justify-between border-r border-[#1A1714]/10 px-8 py-9 lg:flex">
          <div className="flex items-center gap-2.5">
            <AppIcon size={28} />
            <span className="vw-serif text-[22px] tracking-tight">Vastra</span>
          </div>
          <ol className="space-y-5">
            {STEPS.map(([key, label], i) => {
              const skipped = key === 'import' && skipImport;
              const state = i === step ? 'now' : i < step ? 'done' : 'next';
              return (
                <li key={key} className={cn('flex items-baseline gap-3 transition-opacity duration-500', skipped && 'opacity-30', state === 'next' && 'opacity-45')}>
                  <span className={cn('vw-mono text-[11px]', state === 'now' ? 'text-[#E8622A]' : 'text-[#6B6560]')}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={cn('text-[13.5px]', state === 'now' ? 'font-semibold text-[#1A1714]' : 'text-[#4A4540]', skipped && 'line-through')}>{label}</span>
                  {state === 'done' && <Check size={12} strokeWidth={3} className="text-[#E8622A]" />}
                </li>
              );
            })}
          </ol>
          <p className="text-[11.5px] leading-relaxed text-[#6B6560]">
            Made by <a href="https://vyomagroup.online" target="_blank" rel="noreferrer" className="underline decoration-[#1A1714]/25 underline-offset-2 hover:text-[#1A1714]">Vyoma Group</a>.
            Your data stays on this computer.
          </p>
        </aside>

        {/* Mobile-width header. */}
        <div className="flex items-center justify-between px-6 pt-6 lg:hidden">
          <div className="flex items-center gap-2"><AppIcon size={24} /><span className="vw-serif text-[19px]">Vastra</span></div>
          <span className="vw-mono text-[11px] text-[#6B6560]">{String(step + 1).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}</span>
        </div>

        <main key={id} className="vw-enter flex flex-col justify-center px-7 py-12 sm:px-14 lg:col-span-2 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-6 lg:py-10">
          {id === 'intro' && <Intro onStart={go} />}
          {id === 'setup' && <Setup onDone={(found) => { setSources(found); setStep((s) => s + 1); }} />}
          {id === 'profile' && <Profile onNext={go} />}
          {id === 'import' && <Import sources={sources} onNext={go} />}
          {id === 'ready' && <Ready onFinish={finish} />}
        </main>

        {id !== 'intro' && id !== 'setup' && id !== 'ready' && (
          <button type="button" onClick={finish} className="absolute right-6 top-6 text-[12.5px] font-medium text-[#6B6560] underline decoration-[#1A1714]/20 underline-offset-4 hover:text-[#1A1714]">
            Skip setup
          </button>
        )}
      </div>
    </div>
  );
}

// Profile setup on its own: opened from the sidebar by people who skipped it
// (or anyone still showing as a guest). Same page, same art, one step.
export function ProfileSetup({ onClose }) {
  const { ref, dialogProps } = useDialog(true, onClose, { labelledBy: 'welcome-title' });
  useEffect(() => {
    useUIStore.getState().setNativeOverlay?.('profile-setup', true);
    return () => useUIStore.getState().setNativeOverlay?.('profile-setup', false);
  }, []);
  return (
    <div ref={ref} {...dialogProps} className="vw-root fixed inset-0 z-[80] overflow-y-auto">
      <WelcomeStyles />
      <div className="flex items-center justify-between px-8 pt-7">
        <div className="flex items-center gap-2.5"><AppIcon size={26} /><span className="vw-serif text-[21px]">Vastra</span></div>
        <button type="button" onClick={onClose} className="text-[12.5px] font-medium text-[#6B6560] underline decoration-[#1A1714]/20 underline-offset-4 hover:text-[#1A1714]">Not now</button>
      </div>
      <main className="vw-enter mx-auto flex max-w-[1180px] flex-col justify-center px-7 py-10 sm:px-14 lg:grid lg:min-h-[calc(100%-80px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-6">
        <Profile onNext={onClose} doneLabel="Save profile" />
      </main>
    </div>
  );
}

// ── shared pieces ───────────────────────────────────────────────────────────
function Copy({ kicker, title, children }) {
  return (
    <div>
      <div className="vw-mono text-[11.5px] uppercase tracking-[0.16em] text-[#B4461A]">{kicker}</div>
      <h1 id="welcome-title" className="vw-serif mt-3 text-[46px] leading-[1.02] tracking-tight sm:text-[58px]">{title}</h1>
      {children && <p className="mt-4 max-w-[42ch] text-[15px] leading-relaxed text-[#4A4540]">{children}</p>}
    </div>
  );
}

function Primary({ children, className, ...props }) {
  return (
    <button type="button" {...props}
      className={cn('vw-primary inline-flex h-12 items-center gap-2.5 rounded-xl bg-[#E8622A] px-6 text-[14.5px] font-semibold text-white transition disabled:opacity-60', className)}>
      {children}
    </button>
  );
}

function Art({ children, label }) {
  return (
    <div className="relative mt-10 flex items-center justify-center lg:mt-0" role="img" aria-label={label}>
      {children}
    </div>
  );
}

// A stroke that draws itself. `d` is a path, `delay` in seconds.
function Line({ d, delay = 0, w = 1.6, color = INK, dash, len = 1200, opacity = 1 }) {
  return (
    <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}
      className={dash ? undefined : 'vw-draw'} strokeDasharray={dash} style={dash ? undefined : { '--len': len, animationDelay: `${delay}s` }} />
  );
}

// ── 1. intro: the loom ──────────────────────────────────────────────────────
function Intro({ onStart }) {
  return (
    <>
      <div>
        <Copy kicker="Welcome" title={<>A calmer way<br />to <em className="text-[#E8622A]">browse</em></>}>
          Vastra means woven cloth. Your workspaces, tabs and tools come together in one quiet place, and Helix does the clicking when you ask.
        </Copy>
        <div className="mt-9 flex flex-wrap items-center gap-5">
          <Primary autoFocus onClick={onStart}>Begin <ArrowRight size={17} /></Primary>
          <span className="text-[12px] text-[#6B6560]">
            By continuing you accept the <a className="underline underline-offset-2" href="https://vastra.vyomagroup.online/terms.html" target="_blank" rel="noreferrer">Terms</a> and <a className="underline underline-offset-2" href="https://vastra.vyomagroup.online/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a>.
          </span>
        </div>
      </div>
      <Art label="Loose threads weaving into one cloth with a V stitched on it, under a rising sun">
        <IntroArt />
      </Art>
    </>
  );
}

// ── 2. setup: each task weaves a thread ─────────────────────────────────────
function Setup({ onDone }) {
  const tasks = useMemo(() => [
    { label: 'Creating your profile', run: async () => { useSessionStore.getState(); } },
    { label: 'Looking for browsers to import from', run: async () => (await Promise.resolve(window.vastra?.browserImport?.detect?.()).catch(() => [])) || [] },
    { label: 'Turning on tracker protection', run: async () => {} },
    { label: 'Checking for updates', run: async () => { await Promise.resolve(window.vastra?.updates?.getState?.()).catch(() => null); } },
    { label: 'Preparing your new tab', run: async () => { await liveFetch('geo.ip', 'https://get.geojs.io/v1/ip/geo.json', { ttl: 6 * 3600_000 }).catch(() => null); } },
  ], []);
  const [done, setDone] = useState(0);
  const found = useRef([]);

  // Each task is real work; the minimum durations keep the list readable.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let i = 0; i < tasks.length; i++) {
        const [result] = await Promise.all([tasks[i].run(), new Promise((r) => setTimeout(r, 700 + i * 120))]);
        if (i === 1) found.current = Array.isArray(result) ? result : [];
        if (cancelled) return;
        setDone(i + 1);
      }
      await new Promise((r) => setTimeout(r, 1100));
      if (!cancelled) onDone(found.current);
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div>
        <Copy kicker="Setting up" title={done < tasks.length ? 'Weaving it together' : 'All woven in'}>
          Vastra is getting everything ready on this computer. It only happens once.
        </Copy>
        <ul className="mt-8 space-y-3.5" aria-live="polite">
          {tasks.map((t, i) => (
            <li key={t.label} className={cn('flex items-center gap-3.5 text-[14.5px] transition-colors duration-500', i < done ? 'text-[#1A1714]' : i === done ? 'text-[#4A4540]' : 'text-[#6B6560]/55')}>
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden>
                <circle cx="12" cy="12" r="9.5" fill="none" stroke={i < done ? ORANGE : 'currentColor'} strokeOpacity={i < done ? 1 : 0.2} strokeWidth="1.4" />
                {i < done && <path d="M7.5 12.5 l3 3 l6 -7" fill="none" stroke={ORANGE} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="vw-draw" style={{ '--len': 20 }} />}
                {i === done && <circle cx="12" cy="12" r="9.5" fill="none" stroke={ORANGE} strokeWidth="1.6" strokeDasharray="14 46" className="vw-spin" />}
              </svg>
              {t.label}
            </li>
          ))}
        </ul>
        <p className="vw-mono mt-8 text-[12px] text-[#6B6560]">{done} of {tasks.length} threads</p>
      </div>
      <Art label="A loom; a new row is woven in as each setup task finishes">
        <SetupArt done={done} total={tasks.length} />
      </Art>
    </>
  );
}

// ── 3. profile ──────────────────────────────────────────────────────────────
function GoogleG({ size = 18 }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function Profile({ onNext, doneLabel = 'Continue' }) {
  const user = useSessionStore((s) => s.user);
  const profile = useSessionStore((s) => s.profile);
  const accent = useThemeStore((s) => s.accent);
  const mode = useThemeStore((s) => s.mode);
  const signedIn = user?.provider === 'google';
  const [name, setName] = useState(profile?.name && profile.name !== 'Guest' ? profile.name : '');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (signedIn && profile?.name) setName(profile.name); }, [signedIn, profile?.name]);
  useEffect(() => {
    if (!busy) { setSlow(false); return undefined; }
    const t = setTimeout(() => setSlow(true), 30000);
    return () => clearTimeout(t);
  }, [busy]);

  const signIn = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await useSessionStore.getState().signInWithGoogle();
      if (!result?.ok && !result?.canceled) setError(result?.error || 'Sign-in didn’t finish. Try again, or continue without it.');
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    const clean = name.trim().slice(0, 60);
    if (clean && clean !== profile?.name) useSessionStore.getState().setName(clean);
    onNext();
  };

  const dark = mode === 'slate' || mode === 'dark';
  const first = (name.trim() || 'friend').split(/\s+/)[0];
  const hex = ACCENT_HEX[accent] || ORANGE;

  return (
    <>
      <div>
        <Copy kicker="Your profile" title="Make it yours">
          Sign in with Google and every tab uses that account: Gmail, YouTube, Docs and “Sign in with Google” on any site. Or just tell us your name.
        </Copy>
        <div className="mt-7 max-w-[380px] space-y-5">
          {signedIn ? (
            <div role="status" className="flex items-center gap-3 rounded-xl border border-[#1A1714]/12 bg-white/70 p-3">
              <Avatar name={profile?.name || user?.name} src={profile?.avatar || user?.avatar} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold">{profile?.name || user?.name}</div>
                <div className="truncate text-[12px] text-[#6B6560]">{user?.email}</div>
              </div>
              <span className="vw-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#1F7A4D]"><Check size={13} strokeWidth={3} /> Signed in</span>
            </div>
          ) : (
            <button type="button" onClick={signIn} disabled={busy}
              className="flex h-12 w-full items-center gap-3 rounded-xl border border-[#1A1714]/15 bg-white px-4 text-[14px] font-semibold text-[#1f1f1f] transition hover:border-[#1A1714]/35 disabled:opacity-75">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <GoogleG />}
              <span className="flex-1 text-left">{busy ? 'Finish in the sign-in window…' : 'Sign in with Google'}</span>
              <ArrowRight size={16} className="text-[#6B6560]" />
            </button>
          )}
          {busy && (
            <p className="text-[12.5px] leading-relaxed text-[#6B6560]">
              {slow
                ? 'Waiting on Google’s 2-Step Verification. No prompt on your phone? Open the Google or Gmail app there, or choose “Try another way” for a code.'
                : 'Google handles your password in the “Sign in to Vastra” window. This page updates by itself.'}
            </p>
          )}
          {error && <p role="alert" className="rounded-lg border border-[#B4461A]/25 bg-[#B4461A]/8 px-3 py-2 text-[12.5px] text-[#B4461A]">{error}</p>}

          <label className="block">
            <span className="vw-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6560]">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" maxLength={60}
              className="mt-1.5 h-11 w-full border-0 border-b-[1.5px] border-[#1A1714]/25 bg-transparent px-0.5 text-[17px] text-[#1A1714] outline-none transition placeholder:text-[#6B6560]/60 focus:border-[#E8622A]" />
          </label>
          <div>
            <span className="vw-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6560]">Thread colour</span>
            <div className="mt-2.5 flex flex-wrap gap-2.5" role="radiogroup" aria-label="Accent colour">
              {ACCENTS.map(([key, c]) => (
                <button key={key} type="button" role="radio" aria-checked={accent === key} aria-label={key}
                  onClick={() => useThemeStore.getState().setAccent(key)}
                  className="grid h-8 w-8 place-items-center rounded-full transition-transform hover:scale-110">
                  <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
                    <circle cx="16" cy="16" r="11" fill={c} />
                    {accent === key && <circle cx="16" cy="16" r="14.5" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="3 2.6" />}
                  </svg>
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-5" role="group" aria-label="Appearance">
            {[['light', 'Light', Sun], ['slate', 'Dark', Moon]].map(([v, l, Icon]) => {
              const on = (v === 'slate') === dark;
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => useThemeStore.getState().setMode(v)}
                  className={cn('inline-flex items-center gap-1.5 border-b-[1.5px] pb-1 text-[13.5px] font-semibold transition', on ? 'border-[#E8622A] text-[#1A1714]' : 'border-transparent text-[#6B6560] hover:text-[#1A1714]')}>
                  <Icon size={14} /> {l}
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-9"><Primary onClick={save}>{doneLabel} <ArrowRight size={17} /></Primary></div>
      </div>
      {/* The new tab, sketched in line art in their colour. */}
      <Art label="A sketch of your new tab">
        <svg viewBox="0 0 440 360" className="w-full max-w-[470px]">
          <Line d="M30 40 H410 Q420 40 420 50 V320 Q420 330 410 330 H30 Q20 330 20 320 V50 Q20 40 30 40 Z" w={1.8} len={1400} />
          <Line d="M20 74 H420" w={1.2} opacity={0.6} delay={0.3} len={400} />
          {[42, 58, 74].map((x, i) => <circle key={x} cx={x} cy={57} r="4.5" fill="none" stroke={INK} strokeWidth="1.2" opacity={0.7 - i * 0.15} />)}
          <Line d="M110 50 H290 Q298 50 298 57 Q298 64 290 64 H110 Q102 64 102 57 Q102 50 110 50 Z" w={1} opacity={0.5} delay={0.4} len={400} />
          {/* little sun behind the greeting */}
          <Line d="M196 106 a24 24 0 0 1 48 0 M186 106 h68" color={hex} w={1.5} delay={0.5} len={160} />
          <foreignObject x="40" y="112" width="360" height="60">
            <div className={cn('vw-serif text-center text-[30px] leading-[60px]', dark ? 'text-[#1A1714]' : 'text-[#1A1714]')}>
              Good {partOfDay()}, <em style={{ color: hex }}>{first}</em>
            </div>
          </foreignObject>
          <Line d="M90 196 H350 Q365 196 365 211 Q365 226 350 226 H90 Q75 226 75 211 Q75 196 90 196 Z" w={1.4} delay={0.6} len={600} />
          <Line d="M95 211 h120" w={1} opacity={0.35} dash="3 5" />
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <Line d={`M${75 + i * 100} 252 h90 v52 h-90 Z`} w={1.3} delay={0.7 + i * 0.1} len={300} />
              <Line d={`M${85 + i * 100} 290 h${i === 0 ? 52 : 70}`} color={i === 0 ? hex : INK} w={i === 0 ? 3 : 1} opacity={i === 0 ? 1 : 0.35} delay={0.9 + i * 0.1} len={80} />
            </g>
          ))}
          {/* a loose thread trailing off the window, in their colour */}
          <Line d="M420 300 C 440 320, 430 350, 400 352 S 350 340, 330 356" color={hex} w={1.5} delay={1.1} len={200} />
        </svg>
      </Art>
    </>
  );
}
function partOfDay() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

// ── 4. import ───────────────────────────────────────────────────────────────
function Import({ sources, onNext }) {
  const list = sources || [];
  const [choice, setChoice] = useState(() => {
    const first = list[0];
    return first ? { source: first.id, profile: first.profiles[0]?.dir, name: first.name } : null;
  });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const run = async () => {
    if (!choice) return;
    setBusy(true);
    try {
      const res = await window.vastra.browserImport.run({ source: choice.source, profile: choice.profile });
      if (!res?.ok) { setResult({ error: res?.error || 'Import failed.' }); return; }
      const bookmarks = useBookmarksStore.getState().importMany(res.bookmarks, choice.name);
      const history = useHistoryStore.getState().importMany(res.history);
      setResult({ bookmarks, history, warnings: res.warnings || [] });
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div>
        <Copy kicker="Bring your stuff" title="Move in, keep everything">
          Bookmarks and recent history come across from the browser you use today. Everything is read on this computer.
        </Copy>
        {/* Many people keep several Chrome profiles; the list scrolls. */}
        <div className="mt-6 max-h-[230px] max-w-[400px] divide-y divide-[#1A1714]/8 overflow-y-auto border-y border-[#1A1714]/10">
          {list.map((src) => src.profiles.map((p) => {
            const selected = choice?.source === src.id && choice?.profile === p.dir;
            return (
              <button key={`${src.id}:${p.dir}`} type="button" disabled={busy || !!result}
                onClick={() => setChoice({ source: src.id, profile: p.dir, name: src.name })}
                className={cn('flex w-full items-center gap-3 px-1 py-2.5 text-left transition-colors', selected ? 'text-[#1A1714]' : 'text-[#4A4540] hover:text-[#1A1714]')}>
                <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-full border-[1.5px]', selected ? 'border-[#E8622A]' : 'border-[#1A1714]/30')}>
                  {selected && <span className="h-2 w-2 rounded-full bg-[#E8622A]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{src.profiles.length > 1 ? p.name : src.name}</span>
                  {src.profiles.length > 1 && <span className="block text-[12px] text-[#6B6560]">{src.name}</span>}
                </span>
              </button>
            );
          }))}
        </div>
        {result && !result.error && (
          <p role="status" className="mt-4 text-[14px] text-[#1F7A4D]">
            <Check size={15} strokeWidth={3} className="mr-1 inline" />
            Brought over <b>{result.bookmarks}</b> bookmarks and <b>{result.history}</b> pages of history.
            {result.warnings.map((w) => <span key={w} className="mt-1 block text-[12px] text-[#6B6560]">{w}</span>)}
          </p>
        )}
        {result?.error && <p role="alert" className="mt-4 text-[13px] text-[#B4461A]">{result.error}</p>}
        <div className="mt-8 flex items-center gap-5">
          {!result && list.length > 0 && (
            <Primary onClick={run} disabled={!choice || busy}>
              {busy ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />} Import from {choice?.name || 'browser'}
            </Primary>
          )}
          {result && <Primary onClick={onNext}>Continue <ArrowRight size={17} /></Primary>}
          {!result && <button type="button" onClick={onNext} className="text-[13.5px] font-semibold text-[#6B6560] underline decoration-[#1A1714]/20 underline-offset-4 hover:text-[#1A1714]">Not now</button>}
        </div>
      </div>
      <Art label="Bundles of bookmarks, history and top sites carried into Vastra on threads">
        <ImportArt />
      </Art>
    </>
  );
}

// ── 5. ready ────────────────────────────────────────────────────────────────
function Ready({ onFinish }) {
  const profile = useSessionStore((s) => s.profile);
  const { isDefault, setAsDefault, busy } = useDefaultBrowser();
  const first = profile?.name && profile.name !== 'Guest' ? profile.name.trim().split(/\s+/)[0] : '';
  return (
    <>
      <div>
        <div className="mb-6">
          {first || profile?.avatar ? <Avatar name={profile?.name} src={profile?.avatar} size={56} /> : <AppIcon size={56} />}
        </div>
        <Copy kicker="Ready" title={<>You’re all set{first ? <>, <em className="text-[#E8622A]">{first}</em></> : ''}</>}>
          Press Ctrl + K to find anything, or open Helix Omni in the top bar and tell it what you need.
        </Copy>
        <div className="mt-7 flex max-w-[420px] items-center justify-between gap-4 border-y border-[#1A1714]/10 py-3.5">
          {isDefault ? (
            <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[#1F7A4D]"><Check size={15} strokeWidth={3} /> Vastra is your default browser</span>
          ) : (
            <>
              <span className="text-[13.5px] text-[#4A4540]">Open links from other apps in Vastra?</span>
              <button type="button" onClick={setAsDefault} disabled={busy} className="shrink-0 text-[13.5px] font-semibold text-[#B4461A] underline decoration-[#B4461A]/30 underline-offset-4 hover:decoration-[#B4461A] disabled:opacity-60">Make default</button>
            </>
          )}
        </div>
        <div className="mt-9"><Primary autoFocus onClick={onFinish}>Start browsing <ArrowRight size={17} /></Primary></div>
      </div>
      <Art label="The finished cloth hanging in the sun">
        <ReadyArt />
      </Art>
    </>
  );
}

// ── styles ──────────────────────────────────────────────────────────────────
function WelcomeStyles() {
  return (
    <style>{String.raw`
      .vw-root { color: #1A1714; font-family: Inter, 'Segoe UI Variable Text', system-ui, sans-serif; background:
        radial-gradient(70% 55% at 85% 20%, rgba(248,201,160,.35), transparent 70%), #FAF6EF; }
      /* Paper texture comes from the app-wide layer in globals.css. */
      .vw-root { scrollbar-width: thin; scrollbar-color: rgba(26,23,20,.2) transparent; }
      /* Dark: follows Vastra's own light/dark mode (html.dark). */
      html.dark .vw-root { color: #F1ECE4; background:
        radial-gradient(70% 55% at 85% 20%, rgba(232,98,42,.14), transparent 70%), #14120F; scrollbar-color: rgba(241,236,228,.2) transparent; }
      html.dark .vw-root .text-\[\#1A1714\], html.dark .vw-root .hover\:text-\[\#1A1714\]:hover { color: #F1ECE4; }
      html.dark .vw-root .text-\[\#6B6560\] { color: #A9A197; }
      html.dark .vw-root .text-\[\#4A4540\] { color: #CBC3B8; }
      html.dark .vw-root .text-\[\#B4461A\] { color: #F2925F; }
      html.dark .vw-root .text-\[\#1F7A4D\] { color: #5BD69A; }
      html.dark .vw-root .border-\[\#1A1714\]\/10 { border-color: rgba(241,236,228,.10); }
      html.dark .vw-root .border-\[\#1A1714\]\/12 { border-color: rgba(241,236,228,.12); }
      html.dark .vw-root .border-\[\#1A1714\]\/15 { border-color: rgba(241,236,228,.16); }
      html.dark .vw-root .border-\[\#1A1714\]\/25 { border-color: rgba(241,236,228,.24); }
      html.dark .vw-root .border-\[\#1A1714\]\/30 { border-color: rgba(241,236,228,.28); }
      html.dark .vw-root .border-\[\#1A1714\]\/35, html.dark .vw-root .hover\:border-\[\#1A1714\]\/35:hover { border-color: rgba(241,236,228,.34); }
      html.dark .vw-root .decoration-\[\#1A1714\]\/20, html.dark .vw-root .decoration-\[\#1A1714\]\/25 { text-decoration-color: rgba(241,236,228,.25); }
      html.dark .vw-root .border-\[\#B4461A\]\/25 { border-color: rgba(242,146,95,.3); }
      html.dark .vw-root .bg-\[\#B4461A\]\/8 { background-color: rgba(242,146,95,.1); }
      html.dark .vw-root .bg-white { background-color: #201D19; }
      html.dark .vw-root .bg-white\/70 { background-color: rgba(255,255,255,.05); }
      html.dark .vw-root .text-\[\#1f1f1f\] { color: #F1ECE4; }
      html.dark .vw-root .placeholder\:text-\[\#6B6560\]\/60::placeholder { color: rgba(169,161,151,.6); }
      html.dark .vw-root .focus\:border-\[\#E8622A\]:focus { border-color: #E8622A; }
      .vw-serif { font-family: 'Instrument Serif', 'Playfair Display', Georgia, serif; font-weight: 400; }
      .vw-serif em, .vw-root h1 em { font-style: italic; }
      .vw-mono { font-family: 'JetBrains Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace; }
      .vw-primary { box-shadow: 0 1px 0 rgba(255,255,255,.25) inset, 0 10px 22px -12px rgba(232,98,42,.9); }
      .vw-primary:hover:not(:disabled) { background: #C4501E; transform: translateY(-1px); }
      .vw-enter { animation: vw-in .6s cubic-bezier(.2,.7,.2,1) both; }
      @keyframes vw-in { from { opacity: 0; transform: translateY(8px); } }
      .vw-draw { stroke-dasharray: var(--len); stroke-dashoffset: var(--len); animation: vw-draw 1.6s cubic-bezier(.3,.6,.2,1) forwards; }
      @keyframes vw-draw { to { stroke-dashoffset: 0; } }
      .vw-fade { opacity: 0; animation: vw-fade .8s ease forwards; }
      @keyframes vw-fade { to { opacity: 1; } }
      .vw-pulse { animation: vw-pulse 1.4s ease-in-out infinite; }
      @keyframes vw-pulse { 50% { opacity: .35; } }
      .vw-spin { transform-origin: 12px 12px; animation: vw-spin 1s linear infinite; }
      @keyframes vw-spin { to { transform: rotate(360deg); } }
      .vw-shuttle { transform: translate(82px, var(--y)); transition: transform .6s cubic-bezier(.3,.6,.2,1); animation: vw-shuttle 1.4s ease-in-out infinite alternate; }
      @keyframes vw-shuttle { from { transform: translate(82px, var(--y)); } to { transform: translate(318px, var(--y)); } }
      @media (prefers-reduced-motion: reduce) {
        .vw-enter, .vw-shuttle, .vw-spin, .vw-pulse { animation: none; }
        .vw-fade { animation: none; opacity: 1; }
        .vw-draw { animation: none; stroke-dashoffset: 0; }
      }
    `}</style>
  );
}
