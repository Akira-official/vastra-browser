// Vastra themes (Chrome-style). A theme sets the whole look in one click:
// window frame, page surfaces, text colors, accent and the Home background.
//
//  • Photo themes keep Vastra's built-in light/dark palettes and wallpapers.
//  • Solid themes generate a full palette from one base color, so the frame,
//    sidebar, cards and Home all match (no night wallpaper on a maroon theme).
//  • Custom themes are solid themes with the user's own colors.

// ---- color helpers ---------------------------------------------------------
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
export function luminance([r, g, b]) {
  const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const ratio = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
// Dark if white text reads better on it than black text does.
export const isDarkColor = (rgb) => ratio(WHITE, rgb) >= ratio(BLACK, rgb);
const str = (rgb) => rgb.join(' ');

// Text color on top of a solid fill: dark text on light fills.
const NEAR_BLACK = [24, 20, 16];
export const onColor = (rgb) => (ratio(NEAR_BLACK, rgb) > ratio(WHITE, rgb) ? NEAR_BLACK : WHITE);

// Full palette (CSS variable values) from one base color.
export function paletteFromBase(baseHex, accentHex) {
  const picked = hexToRgb(baseHex) || [18, 26, 43];
  const dark = isDarkColor(picked);
  // Mid-tone colors are nudged just far enough (darker for dark themes,
  // lighter for light ones) that all text on them stays readable.
  let base = picked;
  for (let i = 0; i < 24; i += 1) {
    if (dark ? luminance(base) <= 0.06 : luminance(base) >= 0.5) break;
    base = mix(base, dark ? BLACK : WHITE, 0.1);
  }
  const accent = hexToRgb(accentHex) || (dark ? [245, 158, 11] : [234, 88, 12]);
  const p = dark ? {
    frame: base,
    bg: mix(base, WHITE, 0.05),
    surface: mix(base, WHITE, 0.08),
    card: mix(base, WHITE, 0.11),
    elevated: mix(base, WHITE, 0.15),
    muted: mix(base, WHITE, 0.09),
    border: mix(base, WHITE, 0.2),
    subtle: mix(WHITE, base, 0.42),
    ink: mix(WHITE, base, 0.06),
    inkSoft: mix(WHITE, base, 0.32),
    accentSoft: mix(base, accent, 0.28),
  } : {
    frame: base,
    bg: mix(base, WHITE, 0.55),
    surface: mix(base, WHITE, 0.7),
    card: mix(base, WHITE, 0.86),
    elevated: mix(base, WHITE, 0.93),
    muted: mix(base, WHITE, 0.4),
    border: mix(mix(base, BLACK, 0.18), WHITE, 0.25),
    subtle: mix(BLACK, base, 0.5),
    ink: mix(BLACK, base, 0.12),
    inkSoft: mix(BLACK, base, 0.42),
    accentSoft: mix(mix(base, WHITE, 0.7), accent, 0.18),
  };
  return {
    dark,
    vars: {
      '--frame': str(p.frame), '--bg': str(p.bg), '--surface': str(p.surface), '--card': str(p.card),
      '--elevated': str(p.elevated), '--muted': str(p.muted), '--border': str(p.border), '--subtle': str(p.subtle),
      '--ink': str(p.ink), '--ink-soft': str(p.inkSoft),
      '--accent': str(accent), '--accent-soft': str(p.accentSoft), '--accent-fg': str(onColor(accent)),
    },
  };
}

export const THEME_VARS = [
  '--frame', '--bg', '--surface', '--card', '--elevated', '--muted', '--border', '--subtle',
  '--ink', '--ink-soft', '--accent', '--accent-soft', '--accent-fg',
];

// ---- presets -----------------------------------------------------------------
// Photo themes map onto Vastra's existing modes + wallpapers.
export const PHOTO_THEMES = [
  { id: 'vastra-night',  name: 'Vastra Night',  kind: 'photo', mode: 'slate',  accent: 'orange', wallpaper: 'amber-horizons', preview: 'wallpapers/slate.png', desc: 'Cool mountains at night' },
  { id: 'vastra-dawn',   name: 'Vastra Dawn',   kind: 'photo', mode: 'light',  accent: 'orange', wallpaper: 'amber-horizons', preview: 'wallpapers/amber-horizons.png', desc: 'Warm sunrise, light' },
  { id: 'nebula',        name: 'Nebula Dusk',   kind: 'photo', mode: 'dark',   accent: 'violet', wallpaper: 'amber-horizons', preview: 'wallpapers/nebula-dusk.png', desc: 'Deep blue, dark' },
  { id: 'live-day',      name: 'Live Day',      kind: 'photo', mode: 'clock',  accent: 'orange', wallpaper: 'amber-horizons', preview: 'wallpapers/24h/h17.png', desc: 'Follows the time of day' },
  { id: 'system',        name: 'Match Windows', kind: 'photo', mode: 'system', accent: 'orange', wallpaper: 'amber-horizons', preview: null, desc: 'Light or dark, like your PC' },
];

export const SOLID_THEMES = [
  // Dark
  { id: 'solid-maroon',   name: 'Maroon',   kind: 'solid', base: '#4a1622', accentHex: '#f5b041' },
  { id: 'solid-midnight', name: 'Midnight', kind: 'solid', base: '#10162a', accentHex: '#8b9cff' },
  { id: 'solid-ocean',    name: 'Ocean',    kind: 'solid', base: '#0e3247', accentHex: '#38d0c8' },
  { id: 'solid-forest',   name: 'Forest',   kind: 'solid', base: '#173326', accentHex: '#8fd36b' },
  { id: 'solid-plum',     name: 'Plum',     kind: 'solid', base: '#33193f', accentHex: '#f08ad0' },
  { id: 'solid-mocha',    name: 'Mocha',    kind: 'solid', base: '#33251d', accentHex: '#e8a86a' },
  { id: 'solid-graphite', name: 'Graphite', kind: 'solid', base: '#1f2023', accentHex: '#f97316' },
  { id: 'solid-black',    name: 'Black',    kind: 'solid', base: '#0a0a0b', accentHex: '#fafafa' },
  // Light
  { id: 'solid-paper',    name: 'Paper',    kind: 'solid', base: '#e9e7e1', accentHex: '#ea580c' },
  { id: 'solid-sand',     name: 'Sand',     kind: 'solid', base: '#e7d9c2', accentHex: '#b45309' },
  { id: 'solid-blush',    name: 'Blush',    kind: 'solid', base: '#f1d3d8', accentHex: '#be123c' },
  { id: 'solid-mint',     name: 'Mint',     kind: 'solid', base: '#cfe8d8', accentHex: '#047857' },
  { id: 'solid-sky',      name: 'Sky',      kind: 'solid', base: '#cfe2f3', accentHex: '#1d4ed8' },
  { id: 'solid-lavender', name: 'Lavender', kind: 'solid', base: '#ded5f2', accentHex: '#6d28d9' },
];

// Signature themes have hand-tuned palettes, fonts and their own Home backdrop
// (see features/theme/vice.js).
export const SIGNATURE_THEMES = [
  { id: 'vice', name: 'Vice', kind: 'vice', desc: 'Neon sunset, inspired by Vice City' },
];

export const DEFAULT_THEME_ID = 'vastra-night';

export function findTheme(id, customThemes = []) {
  return SIGNATURE_THEMES.find((t) => t.id === id)
    || PHOTO_THEMES.find((t) => t.id === id)
    || SOLID_THEMES.find((t) => t.id === id)
    || (customThemes || []).find((t) => t.id === id)
    || null;
}

// Which photo theme a plain mode choice (Settings → Theme row) corresponds to.
export function photoThemeForMode(mode) {
  return PHOTO_THEMES.find((t) => t.mode === mode)?.id || DEFAULT_THEME_ID;
}
