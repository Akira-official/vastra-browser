// Vice — Vastra's signature neon-sunset theme, inspired by Vice City.
//
// Unlike the solid themes (which generate every surface from one color), Vice
// uses hand-tuned palettes: a dusk-purple frame, a hot-pink → sunset-orange
// accent gradient, ocean teal highlights, a display + script font pair and
// its own Home backdrop (sun, ocean, skyline and palms, drawn in SVG).
//
// The look is customisable: four variants (time of day), the neon color,
// glow strength, retro fonts, motion, the skyline and scanlines.

import { onColor } from './themes';

export const VICE_THEME_ID = 'vice';

export const VICE_DEFAULTS = {
  variant: 'sunset',   // sunset | night | ocean | beach
  neon: 'pink',        // pink | teal | orange | violet
  glow: 60,            // 0–100
  fonts: true,         // Bebas Neue headings + Yellowtail script accents
  motion: true,        // drifting sun, swaying palms, shimmering water
  skyline: true,       // art-deco hotels on the horizon
  scanlines: false,    // faint CRT lines over the window chrome
};

// Surfaces per variant. Values are RGB triplets.
export const VICE_VARIANTS = {
  sunset: {
    name: 'Sunset', desc: 'Dusk over the bay', dark: true,
    frame: [22, 10, 38], bg: [30, 14, 50], surface: [36, 18, 58], card: [45, 22, 70],
    elevated: [56, 28, 86], muted: [40, 20, 64], border: [86, 46, 116],
    subtle: [178, 152, 202], ink: [255, 242, 249], inkSoft: [216, 190, 224],
    sky: ['#1b0a33', '#5b1a6e', '#c2286f', '#ff7a45', '#ffc46b'],
    sea: ['#3a1450', '#14082a'], sun: ['#ffe27a', '#ff8a3d', '#ff2e93'],
    city: '#1a0a2c', palm: '#0d0418', stars: true,
  },
  night: {
    name: 'Night Drive', desc: 'Neon after midnight', dark: true,
    frame: [10, 7, 20], bg: [14, 10, 28], surface: [18, 13, 35], card: [25, 18, 46],
    elevated: [33, 23, 58], muted: [21, 15, 40], border: [58, 40, 96],
    subtle: [152, 142, 192], ink: [242, 240, 255], inkSoft: [192, 184, 222],
    sky: ['#05030d', '#120a2e', '#2a0f4a', '#6b1466', '#b0177a'],
    sea: ['#1a0b33', '#06030f'], sun: ['#ff9bd8', '#ff2abe', '#8c52ff'],
    city: '#0b0618', palm: '#030108', stars: true,
  },
  ocean: {
    name: 'Ocean Drive', desc: 'Teal water, pink light', dark: true,
    frame: [6, 26, 38], bg: [9, 34, 49], surface: [11, 40, 57], card: [14, 49, 68],
    elevated: [18, 59, 81], muted: [12, 44, 61], border: [32, 88, 110],
    subtle: [142, 192, 202], ink: [237, 252, 252], inkSoft: [182, 222, 224],
    sky: ['#06243a', '#0d4a63', '#1f8a93', '#ff8fb6', '#ffd0a1'],
    sea: ['#0b5363', '#04202e'], sun: ['#fff1b8', '#ffb07a', '#ff5ca8'],
    city: '#062030', palm: '#02121b', stars: false,
  },
  beach: {
    name: 'Beach Day', desc: 'Pastel sun, bright and light', dark: false,
    frame: [255, 224, 212], bg: [255, 240, 233], surface: [255, 246, 241], card: [255, 252, 250],
    elevated: [255, 255, 255], muted: [255, 231, 221], border: [238, 194, 184],
    subtle: [138, 88, 118], ink: [46, 16, 56], inkSoft: [108, 58, 98],
    sky: ['#7fd6e6', '#b7e8ee', '#ffd9cf', '#ffb3b8', '#ffc98f'],
    sea: ['#33b5bd', '#16808f'], sun: ['#fff6c4', '#ffc15e', '#ff6f91'],
    city: '#e48aa6', palm: '#3b1640', stars: false,
  },
};

// Neon accent: `a` is the main neon, `b` the second stop of its gradient.
export const VICE_NEONS = {
  pink:   { name: 'Hot pink',  a: [255, 46, 147], b: [255, 140, 66] },
  teal:   { name: 'Ocean',     a: [34, 225, 214], b: [64, 150, 255] },
  orange: { name: 'Sunset',    a: [255, 138, 61], b: [255, 52, 120] },
  violet: { name: 'Violet',    a: [170, 92, 255], b: [255, 46, 170] },
};
// Ocean teal is always the third color (links in the backdrop, scrollbars).
const TEAL = [34, 225, 214];

const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
const str = (rgb) => rgb.join(' ');

export function normalizeVice(opts) {
  const o = { ...VICE_DEFAULTS, ...(opts || {}) };
  if (!VICE_VARIANTS[o.variant]) o.variant = VICE_DEFAULTS.variant;
  if (!VICE_NEONS[o.neon]) o.neon = VICE_DEFAULTS.neon;
  o.glow = Math.max(0, Math.min(100, Number(o.glow) || 0));
  return o;
}

// CSS variables for the chosen options.
export function vicePalette(opts) {
  const o = normalizeVice(opts);
  const v = VICE_VARIANTS[o.variant];
  const n = VICE_NEONS[o.neon];
  // On the light variant, deepen the neon so text and buttons stay readable.
  const a = v.dark ? n.a : mix(n.a, [40, 0, 40], 0.22);
  const b = v.dark ? n.b : mix(n.b, [40, 0, 40], 0.18);
  const c = v.dark ? TEAL : [0, 150, 150];
  return {
    dark: v.dark,
    vars: {
      '--frame': str(v.frame), '--bg': str(v.bg), '--surface': str(v.surface), '--card': str(v.card),
      '--elevated': str(v.elevated), '--muted': str(v.muted), '--border': str(v.border),
      '--subtle': str(v.subtle), '--ink': str(v.ink), '--ink-soft': str(v.inkSoft),
      '--accent': str(a), '--accent-soft': str(mix(v.card, a, v.dark ? 0.26 : 0.16)),
      '--accent-fg': str(onColor(mix(a, b, 0.35))),
      '--vice-a': str(a), '--vice-b': str(b), '--vice-c': str(c),
      '--vice-glow': String((o.glow / 100).toFixed(2)),
    },
  };
}

export const VICE_VARS = ['--vice-a', '--vice-b', '--vice-c', '--vice-glow'];
