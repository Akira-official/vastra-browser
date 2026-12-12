import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';
import { liveIsDark } from '@/features/theme/wallpapers';
import { VICE_DEFAULTS, VICE_VARS, normalizeVice, vicePalette, VICE_VARIANTS } from '@/features/theme/vice';
import {
  findTheme, photoThemeForMode, paletteFromBase, THEME_VARS, rgbToHex,
} from '@/features/theme/themes';

const KEY = 'vastra.theme';
const DEFAULTS = {
  mode: 'slate',                 // premium dark default; users can choose light/system
  accent: 'orange',              // preset key
  wallpaper: 'amber-horizons',   // wallpaper id (see features/theme/wallpapers.js)
  density: 'comfortable',        // comfortable | balanced | compact
  cornerRadius: 16,
  roundedCorners: true,          // master switch for rounded UI
  toolbarStyle: 'standard',      // standard | minimal | compact
  animations: true,
  glass: true,
  themeId: null,                 // see features/theme/themes.js (null = from mode)
  solid: null,                   // { base, accentHex } when a solid/custom theme is on
  customThemes: [],              // [{ id, name, kind: 'custom', base, accentHex }]
  vice: VICE_DEFAULTS,           // Vice theme options (features/theme/vice.js)
};
const initial = { ...DEFAULTS, ...safeStorage.read(KEY, {}) };
if (!initial.themeId) initial.themeId = initial.solid ? 'custom' : photoThemeForMode(initial.mode);

export const useThemeStore = create((set, get) => ({
  ...initial,
  setMode: (mode) => {
    // Choosing Light/Dark/Slate/… is choosing that photo theme.
    set({ mode, themeId: photoThemeForMode(mode), solid: null });
    applyTheme(get());
  },
  setAccent: (accent) => {
    // On a solid theme the accent preset replaces the theme's own accent.
    const solid = get().solid ? { ...get().solid, accentHex: null } : null;
    set({ accent, solid });
    applyTheme(get());
  },
  // One click: frame, surfaces, text, accent and Home background together.
  setTheme: (id) => {
    const theme = findTheme(id, get().customThemes);
    if (!theme) return;
    if (theme.kind === 'vice') {
      const vice = normalizeVice(get().vice);
      set({ themeId: theme.id, mode: VICE_VARIANTS[vice.variant].dark ? 'dark' : 'light', solid: null, vice });
    } else if (theme.kind === 'photo') {
      set({ themeId: theme.id, mode: theme.mode, accent: theme.accent, wallpaper: theme.wallpaper, solid: null });
    } else {
      const { dark } = paletteFromBase(theme.base, theme.accentHex);
      set({ themeId: theme.id, mode: dark ? 'dark' : 'light', solid: { base: theme.base, accentHex: theme.accentHex || null } });
    }
    applyTheme(get());
  },
  // Change one Vice option (variant, neon, glow, fonts, motion, …) live.
  setVice: (patch) => {
    const vice = normalizeVice({ ...get().vice, ...(patch || {}) });
    const next = { vice };
    if (get().themeId === 'vice') next.mode = VICE_VARIANTS[vice.variant].dark ? 'dark' : 'light';
    set(next);
    applyTheme(get());
  },
  resetVice: () => get().setVice(VICE_DEFAULTS),
  // Live-edit the current solid colors (custom builder) without saving.
  previewSolid: (base, accentHex) => {
    const { dark } = paletteFromBase(base, accentHex);
    set({ themeId: 'custom', mode: dark ? 'dark' : 'light', solid: { base, accentHex } });
    applyTheme(get());
  },
  saveCustomTheme: (name, base, accentHex) => {
    const id = `custom-${Date.now().toString(36)}`;
    const theme = { id, name: String(name || 'My theme').slice(0, 24), kind: 'custom', base, accentHex };
    set({ customThemes: [theme, ...(get().customThemes || [])].slice(0, 12) });
    get().setTheme(id);
    return theme;
  },
  removeCustomTheme: (id) => {
    set({ customThemes: (get().customThemes || []).filter((t) => t.id !== id) });
    if (get().themeId === id) get().setTheme('vastra-night');
  },
  setWallpaper: (wallpaper) => set({ wallpaper }),
  setDensity: (density) => { set({ density }); applyTheme(get()); },
  setCornerRadius: (cornerRadius) => { set({ cornerRadius }); applyTheme(get()); },
  setToolbarStyle: (toolbarStyle) => { set({ toolbarStyle }); applyTheme(get()); },
  toggleRoundedCorners: () => { set({ roundedCorners: !get().roundedCorners }); applyTheme(get()); },
  toggleAnimations: () => set({ animations: !get().animations }),
  toggleGlass: () => set({ glass: !get().glass }),
  resetAppearance: () => {
    set({
      mode: DEFAULTS.mode, accent: DEFAULTS.accent, wallpaper: DEFAULTS.wallpaper,
      density: DEFAULTS.density, cornerRadius: DEFAULTS.cornerRadius,
      roundedCorners: DEFAULTS.roundedCorners, toolbarStyle: DEFAULTS.toolbarStyle,
      themeId: photoThemeForMode(DEFAULTS.mode), solid: null,
    });
    applyTheme(get());
  },
}));

persistStore(useThemeStore, KEY);

// --- Theme application ---
const ACCENT_PRESETS = {
  // fg/fgDark: text color on a solid accent fill. Light accents get dark
  // text so buttons stay readable (WCAG AA) instead of white-on-amber.
  orange:  { light: '249 115 22', dark: '249 115 22',  soft: '254 233 218', softDark: '64 38 18', fg: '255 255 255', fgDark: '255 255 255' },
  rose:    { light: '244 63 94',  dark: '244 63 94',   soft: '255 226 232', softDark: '76 22 36', fg: '255 255 255', fgDark: '255 255 255' },
  amber:   { light: '245 158 11', dark: '245 158 11',  soft: '254 240 200', softDark: '70 50 12', fg: '28 20 4',     fgDark: '28 20 4' },
  emerald: { light: '16 185 129', dark: '52 211 153',  soft: '209 250 229', softDark: '13 60 47', fg: '4 30 22',     fgDark: '4 30 22' },
  sky:     { light: '14 165 233', dark: '56 189 248',  soft: '210 234 250', softDark: '10 40 70', fg: '4 22 36',     fgDark: '4 22 36' },
  violet:  { light: '139 92 246', dark: '167 139 250', soft: '237 233 254', softDark: '47 35 86', fg: '255 255 255', fgDark: '20 12 44' },
  indigo:  { light: '79 70 229',  dark: '129 140 248', soft: '224 231 255', softDark: '29 32 80', fg: '255 255 255', fgDark: '14 16 48' },
  slate:   { light: '71 85 105',  dark: '148 163 184', soft: '226 232 240', softDark: '35 45 65', fg: '255 255 255', fgDark: '12 18 30' },
};

export function applyTheme(state = useThemeStore.getState()) {
  const root = document.documentElement;
  const sys = window.matchMedia('(prefers-color-scheme: dark)').matches;
  // Slate is a dark-family theme with its own cool palette (see .theme-slate).
  // 'clock' is the live 24h theme: dark/light follows the local hour.
  const isDark = state.mode === 'dark' || state.mode === 'slate'
    || (state.mode === 'system' && sys)
    || (state.mode === 'clock' && liveIsDark());
  root.classList.toggle('dark', isDark);
  root.classList.toggle('theme-slate', state.mode === 'slate');

  const preset = ACCENT_PRESETS[state.accent] || ACCENT_PRESETS.orange;
  root.style.setProperty('--accent', isDark ? preset.dark : preset.light);
  root.style.setProperty('--accent-soft', isDark ? preset.softDark : preset.soft);
  root.style.setProperty('--accent-fg', isDark ? preset.fgDark : preset.fg);

  // Rounded corners master switch → drives every `rounded-*` token via --radius.
  const radius = state.roundedCorners === false ? 0 : (state.cornerRadius ?? 16);
  root.style.setProperty('--radius', `${radius}px`);

  // UI density + toolbar style as body-level classes (see globals.css).
  const den = ['comfortable', 'balanced', 'compact'].includes(state.density) ? state.density : 'comfortable';
  root.classList.remove('density-comfortable', 'density-balanced', 'density-compact');
  root.classList.add(`density-${den}`);

  const tb = ['standard', 'minimal', 'compact'].includes(state.toolbarStyle) ? state.toolbarStyle : 'standard';
  root.classList.remove('toolbar-standard', 'toolbar-minimal', 'toolbar-compact');
  root.classList.add(`toolbar-${tb}`);

  // Accessibility prefs (also live-updated by the Accessibility tab) — applied
  // here so a saved scale/contrast survives a restart from first paint.
  root.style.setProperty('--font-scale', String(state.fontScale || 1));
  root.classList.toggle('reduce-motion', !!state.reduceMotion);
  root.classList.toggle('high-contrast', !!state.highContrast);
  root.classList.toggle('always-focus-ring', !!state.alwaysFocusRing);

  // Vice: hand-tuned palette, fonts and effects (see features/theme/vice.js).
  const vice = state.themeId === 'vice' ? normalizeVice(state.vice) : null;
  root.classList.toggle('theme-vice', !!vice);
  root.classList.toggle('vice-fonts', !!vice?.fonts);
  root.classList.toggle('vice-scan', !!vice?.scanlines);
  root.classList.toggle('vice-motion', !!vice?.motion && state.animations !== false && !state.reduceMotion);
  if (vice) {
    const { dark, vars } = vicePalette(vice);
    root.classList.toggle('dark', dark);
    root.classList.remove('theme-slate');
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    root.dataset.frameBase = vars['--frame'];
    root.dataset.theme = 'vice';
    try { window.dispatchEvent(new Event('vastra:theme-applied')); } catch { /* old engines */ }
    return;
  }
  for (const k of VICE_VARS) root.style.removeProperty(k);

  // Solid / custom themes: generate every surface from one base color.
  // Photo themes use the built-in palettes, so clear any inline overrides.
  if (state.solid?.base) {
    const accentHex = state.solid.accentHex
      || rgbToHex((isDark ? preset.dark : preset.light).split(' ').map(Number));
    const { dark, vars } = paletteFromBase(state.solid.base, accentHex);
    root.classList.toggle('dark', dark);
    root.classList.remove('theme-slate');
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    root.dataset.frameBase = vars['--frame'];
    root.dataset.theme = 'solid';
  } else {
    for (const k of THEME_VARS) {
      if (k === '--accent' || k === '--accent-soft' || k === '--accent-fg') continue;
      root.style.removeProperty(k);
    }
    delete root.dataset.frameBase;
    root.dataset.theme = 'photo';
  }
  try { window.dispatchEvent(new Event('vastra:theme-applied')); } catch { /* old engines */ }
}

export const ACCENTS = Object.keys(ACCENT_PRESETS);
