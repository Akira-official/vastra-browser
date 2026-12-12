// Wallpaper registry for the home screen. Each asset lives in /public.
//
// The default "photo" wallpaper auto-switches by theme: a warm sunset
// (Amber Horizons) in light mode, and a cool Nebula Dusk in dark mode.
// `none` falls back to the warm CSS gradient mesh.

const BASE = import.meta.env.BASE_URL || './';

const AMBER  = `${BASE}wallpapers/amber-horizons.png`;
const NEBULA = `${BASE}wallpapers/nebula-dusk.png`;
const SLATE  = `${BASE}wallpapers/slate.png`;

// --- Live 24h theme -------------------------------------------------------
// 24 hourly wallpapers of the same valley scene across a full day cycle
// (h0 = midnight … h7 = 7am sunrise … h23 = 11pm). The "Use time" theme picks
// the image matching the computer's LOCAL hour automatically — no region or
// time selection needed; it reads `new Date()` which is already the user's
// local clock/timezone.
const liveSrc = (h) => `${BASE}wallpapers/24h/h${((h % 24) + 24) % 24}.png`;

export function liveWallpaperSrc(date = new Date()) {
  return liveSrc(date.getHours());
}
// Daytime → light UI chrome, evening/night → dark UI chrome. Tuned to the
// imagery: dusk image starts ~7pm, full dark by ~8pm; sunrise ~6–7am.
export function liveIsDark(date = new Date()) {
  const h = date.getHours();
  return h >= 19 || h < 6;
}

export const WALLPAPERS = [
  { id: 'none',           name: 'Gradient', src: null,   srcDark: null },
  // amber-horizons is the "photo" option; in dark mode it shows Nebula Dusk.
  { id: 'amber-horizons', name: 'Photo',    src: AMBER,  srcDark: NEBULA },
];

export const WALLPAPERS_BY_ID = Object.fromEntries(WALLPAPERS.map((w) => [w.id, w]));

export function getWallpaper(id) {
  return WALLPAPERS_BY_ID[id] || WALLPAPERS_BY_ID['amber-horizons'] || WALLPAPERS[0];
}

// Resolve the right image src for the current theme. Light → src, dark → srcDark.
// The Slate theme has its own cinematic mountain wallpaper; the live "clock"
// theme picks the hourly image for the current local time. Picking "Gradient"
// in any of these still falls back to the CSS mesh.
export function wallpaperSrcFor(id, isDark, mode) {
  if (mode === 'clock') return id === 'none' ? null : liveWallpaperSrc();
  if (mode === 'slate') return id === 'none' ? null : SLATE;
  const w = getWallpaper(id);
  if (!w) return null;
  return (isDark ? (w.srcDark || w.src) : w.src) || null;
}
