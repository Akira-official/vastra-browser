import React, { useMemo, useState } from 'react';
import { Check, Plus, Trash2, RotateCcw, Paintbrush, Sun, Moon, Monitor, Clock3, Sparkles, Palmtree } from 'lucide-react';
import { ViceBackdrop } from '@/components/art/ViceBackdrop';
import { VICE_VARIANTS, VICE_NEONS, normalizeVice } from '@/features/theme/vice';
import { Card } from '@/components/ui/Card';
import { useThemeStore } from '@/store/themeStore';
import { usePrefsStore } from '@/store/prefsStore';
import { HomeArt, HOME_ART, artForTime } from '@/components/art/HomeArt';
import { cn } from '@/utils/cn';
import {
  PHOTO_THEMES, SOLID_THEMES, paletteFromBase, hexToRgb, isDarkColor, DEFAULT_THEME_ID,
} from '@/features/theme/themes';

const BASE = import.meta.env.BASE_URL || './';

const BASE_SWATCHES = ['#4a1622', '#10162a', '#0e3247', '#173326', '#33193f', '#33251d', '#1f2023', '#5c2d0e',
  '#e9e7e1', '#e7d9c2', '#f1d3d8', '#cfe8d8', '#cfe2f3', '#ded5f2', '#f6ead0', '#d9e4d0'];
const ACCENT_SWATCHES = ['#f97316', '#f5b041', '#ef4444', '#ec4899', '#a855f7', '#6366f1', '#3b82f6', '#06b6d4',
  '#10b981', '#84cc16', '#eab308', '#fafafa'];

// Settings → Themes. Chrome-style theme gallery: Vastra photo themes, solid
// colors (dark and light) and your own colors with a live preview.
export function ThemesPanel() {
  const themeId = useThemeStore((s) => s.themeId);
  const solid = useThemeStore((s) => s.solid);
  const customThemes = useThemeStore((s) => s.customThemes) || [];
  const setTheme = useThemeStore((s) => s.setTheme);
  const previewSolid = useThemeStore((s) => s.previewSolid);
  const saveCustomTheme = useThemeStore((s) => s.saveCustomTheme);
  const removeCustomTheme = useThemeStore((s) => s.removeCustomTheme);
  const homeArt = usePrefsStore((s) => s.homeArt || 'auto');
  const homeLayout = usePrefsStore((s) => s.homeLayout);
  const discoverOn = usePrefsStore((s) => s.discoverEnabled !== false);
  const setPref = usePrefsStore((s) => s.setKey);

  const [base, setBase] = useState(solid?.base || '#4a1622');
  const [accent, setAccent] = useState(solid?.accentHex || '#f5b041');
  const [name, setName] = useState('');
  const [building, setBuilding] = useState(themeId === 'custom');

  const darkSolids = SOLID_THEMES.filter((t) => isDarkColor(hexToRgb(t.base)));
  const lightSolids = SOLID_THEMES.filter((t) => !isDarkColor(hexToRgb(t.base)));

  const editBase = (hex) => { setBase(hex); setBuilding(true); previewSolid(hex, accent); };
  const editAccent = (hex) => { setAccent(hex); setBuilding(true); previewSolid(base, hex); };

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[18px] font-semibold"><Paintbrush className="text-accent" size={20} /> Themes</h2>
            <p className="mt-1 text-[12.5px] text-ink-soft">One click changes everything together — the window frame, sidebar, pages, accent and your Home background.</p>
          </div>
          <button
            type="button"
            onClick={() => setTheme(DEFAULT_THEME_ID)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink"
          >
            <RotateCcw size={12} /> Default
          </button>
        </div>

        <SectionLabel>Signature</SectionLabel>
        <ViceHeroCard active={themeId === 'vice'} onApply={() => setTheme('vice')} />

        <SectionLabel>Vastra</SectionLabel>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {PHOTO_THEMES.map((t) => (
            <ThemeCard key={t.id} name={t.name} desc={t.desc} active={themeId === t.id} onClick={() => setTheme(t.id)}>
              <PhotoPreview theme={t} />
            </ThemeCard>
          ))}
        </div>

        <SectionLabel>Solid · dark</SectionLabel>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {darkSolids.map((t) => (
            <ThemeCard key={t.id} name={t.name} active={themeId === t.id} onClick={() => setTheme(t.id)}>
              <SolidPreview base={t.base} accentHex={t.accentHex} />
            </ThemeCard>
          ))}
        </div>

        <SectionLabel>Solid · light</SectionLabel>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {lightSolids.map((t) => (
            <ThemeCard key={t.id} name={t.name} active={themeId === t.id} onClick={() => setTheme(t.id)}>
              <SolidPreview base={t.base} accentHex={t.accentHex} />
            </ThemeCard>
          ))}
        </div>

        {customThemes.length > 0 && (
          <>
            <SectionLabel>Your themes</SectionLabel>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {customThemes.map((t) => (
                <ThemeCard
                  key={t.id}
                  name={t.name}
                  active={themeId === t.id}
                  onClick={() => setTheme(t.id)}
                  onRemove={() => removeCustomTheme(t.id)}
                >
                  <SolidPreview base={t.base} accentHex={t.accentHex} />
                </ThemeCard>
              ))}
            </div>
          </>
        )}
      </Card>

      {themeId === 'vice' && <ViceCustomizer />}

      {/* Home layout */}
      <Card className="p-6">
        <h3 className="text-[15px] font-semibold">Home layout</h3>
        <p className="mt-0.5 text-[12px] text-ink-soft">How your Home page is arranged.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { id: 'classic', name: 'Classic', desc: 'Greeting, widgets and Discover' },
            { id: 'split', name: 'Split', desc: 'The web on the left, your day on the right' },
            { id: 'minimal', name: 'Minimal', desc: 'Just search and shortcuts' },
          ].map((l) => {
            const active = (homeLayout || 'classic') === l.id;
            return (
              <button key={l.id} type="button" onClick={() => setPref('homeLayout', l.id)} aria-pressed={active}
                className={cn('overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5', active ? 'border-accent shadow-[0_0_0_2px_rgb(var(--accent)/0.35)]' : 'border-border/70 hover:border-border')}>
                <LayoutPreview id={l.id} />
                <div className="px-3 py-2">
                  <div className="flex items-center gap-1 text-[12.5px] font-medium text-ink">{l.name}{active && <Check size={12} className="text-accent" />}</div>
                  <div className="text-[10.5px] text-ink-soft">{l.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
        <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
          <span>
            <span className="block text-[12.5px] font-medium text-ink">Discover stories</span>
            <span className="block text-[10.5px] text-ink-soft">A news feed from sources you choose, below your widgets.</span>
          </span>
          <input type="checkbox" checked={discoverOn} onChange={(e) => setPref('discoverEnabled', e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
        </label>
      </Card>

      {/* Home art */}
      <Card className="p-6">
        <h3 className="text-[15px] font-semibold">Home art</h3>
        <p className="mt-0.5 text-[12px] text-ink-soft">Art at the top of Home, generated in your theme's colors. Shown with solid and custom themes (photo themes have their own picture).</p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {HOME_ART.map((a) => {
            const active = homeArt === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setPref('homeArt', a.id)}
                aria-pressed={active}
                className={cn(
                  'overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5',
                  active ? 'border-accent shadow-[0_0_0_2px_rgb(var(--accent)/0.35)]' : 'border-border/70 hover:border-border',
                )}
              >
                <div className="grid h-[64px] place-items-center bg-app">
                  {a.id === 'off'
                    ? <span className="text-[10.5px] text-ink-soft">No art</span>
                    : <HomeArt art={a.id === 'auto' ? artForTime() : a.id} small className="h-full w-full" />}
                </div>
                <div className="px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[12px] font-medium text-ink">{a.name}{active && <Check size={11} className="text-accent" />}</div>
                  <div className="truncate text-[10px] text-ink-soft">{a.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Builder */}
      <Card className="p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold">Make your own</h3>
            <p className="mt-0.5 text-[12px] text-ink-soft">Pick a main color and an accent. Vastra builds a matching theme — text stays readable automatically.</p>
          </div>
          {!building && (
            <button type="button" onClick={() => { setBuilding(true); previewSolid(base, accent); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-[12px] font-semibold text-accent-fg hover:brightness-105">
              <Plus size={13} /> Start
            </button>
          )}
        </div>

        {building && (
          <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              <ColorRow label="Main color" hint="Window, sidebar and page backgrounds" value={base} onChange={editBase} swatches={BASE_SWATCHES} />
              <ColorRow label="Accent" hint="Buttons, highlights and links" value={accent} onChange={editAccent} swatches={ACCENT_SWATCHES} />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name it (e.g. Maroon Gold)"
                  maxLength={24}
                  className="h-9 min-w-[200px] flex-1 rounded-lg border border-border bg-card px-3 text-[12.5px] outline-none focus:border-accent/60"
                />
                <button
                  type="button"
                  onClick={() => { saveCustomTheme(name.trim() || 'My theme', base, accent); setName(''); setBuilding(false); }}
                  className="h-9 rounded-lg bg-accent px-4 text-[12px] font-semibold text-accent-fg hover:brightness-105"
                >
                  Save theme
                </button>
              </div>
              <p className="text-[11px] text-ink-soft">You're seeing it live across Vastra now. Save it to keep it in Your themes.</p>
            </div>
            <div>
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Preview</div>
              <SolidPreview base={base} accentHex={accent} large />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function SectionLabel({ children }) {
  return <div className="mb-2 mt-5 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{children}</div>;
}

function ThemeCard({ name, desc, active, onClick, onRemove, children }) {
  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={cn(
          'block w-full overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5',
          active ? 'border-accent shadow-[0_0_0_2px_rgb(var(--accent)/0.35)]' : 'border-border/70 hover:border-border',
        )}
      >
        {children}
        <div className="flex items-center gap-1.5 px-2.5 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-medium text-ink">{name}</div>
            {desc && <div className="truncate text-[10px] text-ink-soft">{desc}</div>}
          </div>
          {active && <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"><Check size={11} /></span>}
        </div>
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Delete ${name}`}
          className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-md bg-black/45 text-white opacity-0 transition-opacity hover:bg-rose-600 group-hover:opacity-100"
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}

// Mini browser mock drawn with the generated palette.
function SolidPreview({ base, accentHex, large = false }) {
  const v = useMemo(() => paletteFromBase(base, accentHex).vars, [base, accentHex]);
  const c = (k) => `rgb(${v[k]})`;
  return (
    <div className={cn('flex gap-1.5 p-1.5', large ? 'h-[180px]' : 'h-[84px]')} style={{ background: c('--frame') }}>
      <div className="flex w-[26%] flex-col gap-1 rounded-md p-1" style={{ background: c('--frame') }}>
        <div className="h-1.5 w-3/4 rounded-full" style={{ background: c('--ink-soft'), opacity: 0.5 }} />
        <div className="h-2.5 rounded" style={{ background: c('--card') }} />
        <div className="h-1.5 w-2/3 rounded-full" style={{ background: c('--ink-soft'), opacity: 0.35 }} />
        <div className="h-1.5 w-1/2 rounded-full" style={{ background: c('--ink-soft'), opacity: 0.35 }} />
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <div className="h-2.5 rounded" style={{ background: c('--card') }} />
        <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-md" style={{ background: c('--bg'), border: `1px solid ${c('--border')}` }}>
          <div className={cn('rounded-full', large ? 'h-2 w-24' : 'h-1.5 w-14')} style={{ background: c('--ink') }} />
          <div className={cn('rounded-full', large ? 'h-3 w-32' : 'h-2 w-20')} style={{ background: c('--card'), border: `1px solid ${c('--border')}` }} />
          <div className="flex gap-1">
            <span className={cn('rounded-full', large ? 'h-3 w-10' : 'h-2 w-6')} style={{ background: c('--accent') }} />
            <span className={cn('rounded-full', large ? 'h-3 w-10' : 'h-2 w-6')} style={{ background: c('--muted') }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PhotoPreview({ theme }) {
  if (!theme.preview) {
    return (
      <div className="relative grid h-[84px] grid-cols-2 overflow-hidden">
        <div className="grid place-items-center bg-[#f6efe6] text-[#7a5b3a]"><Sun size={16} /></div>
        <div className="grid place-items-center bg-[#151b2b] text-[#c7cde0]"><Moon size={16} /></div>
        <span className="absolute inset-0 grid place-items-center"><Monitor size={18} className="rounded bg-black/40 p-0.5 text-white" /></span>
      </div>
    );
  }
  return (
    <div className="relative h-[84px] overflow-hidden">
      <img src={`${BASE}${theme.preview}`} alt="" className="h-full w-full object-cover" loading="lazy" />
      {theme.mode === 'clock' && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/45 text-white"><Clock3 size={11} /></span>}
    </div>
  );
}

function ColorRow({ label, hint, value, onChange, swatches }) {
  const [text, setText] = useState(value);
  React.useEffect(() => setText(value), [value]);
  const commitText = (t) => { const ok = hexToRgb(t); if (ok) onChange(t.startsWith('#') ? t : `#${t}`); };
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <div className="text-[12.5px] font-medium text-ink">{label}</div>
        <div className="text-[10.5px] text-ink-soft">{hint}</div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="relative grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-lg border border-border" style={{ background: value }} title="Pick any color">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`${label}: pick any color`} />
        </label>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => commitText(text)}
          onKeyDown={(e) => { if (e.key === 'Enter') commitText(text); }}
          className="h-8 w-[88px] rounded-lg border border-border bg-card px-2 font-mono text-[11.5px] uppercase outline-none focus:border-accent/60"
          aria-label={`${label} hex value`}
        />
        <div className="mx-1 h-6 w-px bg-border" />
        {swatches.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            aria-label={hex}
            className={cn('h-6 w-6 rounded-full border transition-transform hover:scale-110', value.toLowerCase() === hex ? 'border-accent ring-2 ring-accent/40' : 'border-black/10')}
            style={{ background: hex }}
          />
        ))}
      </div>
    </div>
  );
}

function LayoutPreview({ id }) {
  const bar = 'rounded-full bg-ink-soft/40';
  return (
    <div className="flex h-[84px] gap-1.5 bg-app p-2">
      {id === 'split' ? (
        <>
          <div className="flex flex-1 flex-col gap-1">
            <div className={`h-2.5 ${bar}`} />
            <div className="grid flex-1 grid-cols-3 gap-1">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="rounded bg-card" />)}</div>
          </div>
          <div className="flex w-[34%] flex-col gap-1 rounded-md bg-ink p-1.5">
            <div className="h-2 w-2/3 rounded-full bg-app/70" />
            <div className="grid flex-1 grid-cols-3 gap-0.5">{[0, 1, 2].map((i) => <div key={i} className={i === 0 ? 'rounded bg-accent' : 'rounded bg-app/25'} />)}</div>
            <div className="h-3 rounded bg-app/25" />
          </div>
        </>
      ) : id === 'minimal' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5">
          <div className={`h-2 w-1/3 ${bar}`} />
          <div className="h-3 w-2/3 rounded-full bg-card" />
          <div className="flex gap-1">{[0, 1, 2, 3].map((i) => <div key={i} className="h-3 w-3 rounded bg-card" />)}</div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-1">
          <div className={`h-2 w-1/3 ${bar}`} />
          <div className="h-2.5 w-1/2 rounded-full bg-card" />
          <div className="grid w-full flex-1 grid-cols-4 gap-1">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className={i === 0 ? 'col-span-2 rounded bg-card' : 'rounded bg-card'} />)}</div>
        </div>
      )}
    </div>
  );
}

// ---- Vice (signature theme) ---------------------------------------------------

function ViceHeroCard({ active, onApply }) {
  return (
    <button
      type="button"
      onClick={onApply}
      aria-pressed={active}
      className={cn(
        'group relative block h-[168px] w-full overflow-hidden rounded-2xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5',
        active ? 'border-accent shadow-[0_0_0_2px_rgb(var(--accent)/0.35)]' : 'border-border/70 hover:border-border',
      )}
    >
      <ViceBackdrop variant="sunset" fade={false} className="absolute inset-0" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/10 to-transparent" />
      <div className="relative flex h-full flex-col justify-end p-4">
        <div className="vice-script-always text-[44px] leading-none text-white [text-shadow:0_0_14px_rgb(255_46_147/0.9),0_0_2px_#fff]">Vice</div>
        <div className="mt-1 text-[11.5px] font-medium tracking-wide text-white/85">NEON SUNSET · INSPIRED BY VICE CITY</div>
        <div className="mt-0.5 text-[11px] text-white/70">Sunset palette, poster and neon-script fonts, palms on Home. Four moods to choose from.</div>
      </div>
      <span className={cn(
        'absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold',
        active ? 'bg-white text-black' : 'bg-black/45 text-white backdrop-blur group-hover:bg-black/60',
      )}>
        {active ? <><Check size={11} /> On</> : <><Sparkles size={11} /> Apply</>}
      </span>
    </button>
  );
}

function ViceCustomizer() {
  const vice = normalizeVice(useThemeStore((s) => s.vice));
  const setVice = useThemeStore((s) => s.setVice);
  const resetVice = useThemeStore((s) => s.resetVice);
  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold"><Palmtree size={17} className="text-accent" /> Customize Vice</h3>
          <p className="mt-0.5 text-[12px] text-ink-soft">Changes show across Vastra right away.</p>
        </div>
        <button type="button" onClick={resetVice} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">
          <RotateCcw size={12} /> Reset
        </button>
      </div>

      <SectionLabel>Mood</SectionLabel>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries(VICE_VARIANTS).map(([id, v]) => {
          const on = vice.variant === id;
          return (
            <button key={id} type="button" onClick={() => setVice({ variant: id })} aria-pressed={on}
              className={cn('overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5', on ? 'border-accent shadow-[0_0_0_2px_rgb(var(--accent)/0.35)]' : 'border-border/70 hover:border-border')}>
              <ViceBackdrop variant={id} fade={false} className="relative h-[78px]" />
              <div className="flex items-center gap-1.5 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-ink">{v.name}</div>
                  <div className="truncate text-[10px] text-ink-soft">{v.desc}</div>
                </div>
                {on && <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"><Check size={11} /></span>}
              </div>
            </button>
          );
        })}
      </div>

      <SectionLabel>Neon</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {Object.entries(VICE_NEONS).map(([id, n]) => {
          const on = vice.neon === id;
          return (
            <button key={id} type="button" onClick={() => setVice({ neon: id })} aria-pressed={on}
              className={cn('inline-flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-[12px] transition-colors', on ? 'border-accent text-ink' : 'border-border/70 text-ink-soft hover:text-ink')}>
              <span className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(120deg, rgb(${n.a.join(' ')}), rgb(${n.b.join(' ')}))`, boxShadow: `0 0 10px rgb(${n.a.join(' ')} / 0.6)` }} />
              {n.name}
              {on && <Check size={12} className="text-accent" />}
            </button>
          );
        })}
      </div>

      <SectionLabel>Glow</SectionLabel>
      <div className="flex items-center gap-3">
        <input type="range" min={0} max={100} step={5} value={vice.glow}
          onChange={(e) => setVice({ glow: Number(e.target.value) })}
          className="w-full max-w-sm accent-[rgb(var(--accent))]" aria-label="Neon glow strength" />
        <span className="w-10 text-right text-[12px] tabular-nums text-ink-soft">{vice.glow}%</span>
      </div>

      <SectionLabel>Extras</SectionLabel>
      <div className="grid gap-2 sm:grid-cols-2">
        <ViceToggle label="Retro fonts" hint="Poster headings and a neon script for names" checked={vice.fonts} onChange={(v) => setVice({ fonts: v })} />
        <ViceToggle label="Motion" hint="Drifting sun, swaying palms, flickering neon" checked={vice.motion} onChange={(v) => setVice({ motion: v })} />
        <ViceToggle label="Skyline" hint="Art-deco hotels on the horizon" checked={vice.skyline} onChange={(v) => setVice({ skyline: v })} />
        <ViceToggle label="Scanlines" hint="Faint CRT lines over the window" checked={vice.scanlines} onChange={(v) => setVice({ scanlines: v })} />
      </div>
    </Card>
  );
}

function ViceToggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
      <span>
        <span className="block text-[12.5px] font-medium text-ink">{label}</span>
        <span className="block text-[10.5px] text-ink-soft">{hint}</span>
      </span>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
    </label>
  );
}
