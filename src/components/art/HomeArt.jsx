import React, { useMemo } from 'react';
import { cn } from '@/utils/cn';

// Home art — each piece is generated from a real technique rather than
// drawn as clip-art, and painted in the theme's own colors (ink + accent):
//
//  weave      a 2/2 twill: warp and weft threads really interlace, over-under,
//             like the cloth "Vastra" is named after
//  contours   a topographic map: iso-lines traced (marching squares) through
//             a smooth height field
//  halftone   a Swiss-poster dot screen of a sun on the horizon
//  ascii      a brightness field rendered through a character ramp
//  orion      the real constellation: true relative positions, star size by
//             magnitude
//  auto       picks by the time of day

export const HOME_ART = [
  { id: 'auto', name: 'Auto', desc: 'Changes with the time of day' },
  { id: 'weave', name: 'Woven', desc: 'A real twill weave' },
  { id: 'contours', name: 'Contours', desc: 'A topographic map' },
  { id: 'halftone', name: 'Halftone sun', desc: 'Swiss dot screen' },
  { id: 'ascii', name: 'ASCII', desc: 'Sunset in characters' },
  { id: 'orion', name: 'Orion', desc: 'The real night sky' },
  { id: 'off', name: 'Off', desc: 'Just the color' },
];

export function artForTime(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return 'weave';
  if (h >= 11 && h < 16) return 'halftone';
  if (h >= 16 && h < 20) return 'ascii';
  return 'orion';
}

const W = 1200;
const H = 160;

// Small deterministic PRNG so the art is the same every time.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function HomeArt({ art = 'auto', className, small = false }) {
  const id = art === 'auto' ? artForTime() : art;
  if (id === 'off') return null;
  const Piece = { weave: Weave, contours: Contours, halftone: Halftone, ascii: Ascii, orion: Orion }[id] || Weave;
  return (
    <div
      aria-hidden="true"
      className={cn('vastra-art pointer-events-none select-none', small && 'art-static', className)}
      style={small ? undefined : {
        WebkitMaskImage: 'radial-gradient(ellipse 46% 85% at 50% 45%, black 45%, transparent 100%)',
        maskImage: 'radial-gradient(ellipse 46% 85% at 50% 45%, black 45%, transparent 100%)',
      }}
    >
      <Piece small={small} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Woven: 2/2 twill. Cell (c, r) shows the warp on top when (c + r) % 4 < 2,
// which produces the diagonal twill line. Each visible float is drawn as a
// rounded segment with a gap, so you see threads crossing over and under.
function Weave() {
  const cell = 9;
  const cols = Math.ceil(W / cell);
  const rows = Math.ceil(H / cell);
  const { warp, weft } = useMemo(() => {
    const wp = [];
    const wf = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = c * cell;
        const y = r * cell;
        if ((c + r) % 4 < 2) wp.push(`M${x + cell / 2} ${y + 1.2}V${y + cell - 1.2}`);
        else wf.push(`M${x + 1.2} ${y + cell / 2}H${x + cell - 1.2}`);
      }
    }
    return { warp: wp.join(''), weft: wf.join('') };
  }, [cols, rows]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="xMidYMid slice" fill="none" strokeLinecap="round">
      <path d={weft} className="text-accent" stroke="currentColor" strokeWidth="5.4" opacity="0.34" />
      <path d={warp} className="text-ink-soft" stroke="currentColor" strokeWidth="5.4" opacity="0.2" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Contours: marching squares over a sum of soft hills.
function Contours() {
  const paths = useMemo(() => {
    // A main peak in the middle, two shoulders and small knolls, so the
    // iso-lines nest like a real summit on a survey map.
    const rand = rng(11);
    const hills = [
      { x: W * 0.5, y: H * 0.62, r: 260, h: 1.25 },
      { x: W * 0.36, y: H * 0.7, r: 170, h: 0.55 },
      { x: W * 0.66, y: H * 0.55, r: 190, h: 0.65 },
      ...Array.from({ length: 6 }, () => ({ x: W * (0.2 + rand() * 0.6), y: H * (0.2 + rand() * 0.8), r: 50 + rand() * 70, h: 0.12 + rand() * 0.18 })),
    ];
    const height = (x, y) => hills.reduce((sum, k) => sum + k.h * Math.exp(-(((x - k.x) ** 2) + ((y - k.y) ** 2) * 3) / (k.r * k.r)), 0);
    const step = 8;
    const cols = Math.ceil(W / step) + 1;
    const rows = Math.ceil(H / step) + 1;
    const grid = [];
    for (let j = 0; j < rows; j += 1) {
      grid.push([]);
      for (let i = 0; i < cols; i += 1) grid[j].push(height(i * step, j * step));
    }
    const levels = Array.from({ length: 24 }, (_, k) => 0.08 + k * 0.075);
    const lerp = (a, b, v) => (v - a) / (b - a || 1e-6);
    return levels.map((lv, li) => {
      let d = '';
      for (let j = 0; j < rows - 1; j += 1) {
        for (let i = 0; i < cols - 1; i += 1) {
          const a = grid[j][i]; const b = grid[j][i + 1]; const c = grid[j + 1][i + 1]; const e = grid[j + 1][i];
          const x = i * step; const y = j * step;
          const pts = [];
          if ((a < lv) !== (b < lv)) pts.push([x + lerp(a, b, lv) * step, y]);
          if ((b < lv) !== (c < lv)) pts.push([x + step, y + lerp(b, c, lv) * step]);
          if ((e < lv) !== (c < lv)) pts.push([x + lerp(e, c, lv) * step, y + step]);
          if ((a < lv) !== (e < lv)) pts.push([x, y + lerp(a, e, lv) * step]);
          for (let p = 0; p + 1 < pts.length; p += 2) {
            d += `M${pts[p][0].toFixed(1)} ${pts[p][1].toFixed(1)}L${pts[p + 1][0].toFixed(1)} ${pts[p + 1][1].toFixed(1)}`;
          }
        }
      }
      return { d, index: li };
    });
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="xMidYMid slice" fill="none" strokeLinecap="round">
      {paths.map(({ d, index }) => (
        <path
          key={index}
          d={d}
          className={index % 5 === 4 ? 'text-accent' : 'text-ink-soft'}
          stroke="currentColor"
          strokeWidth={index % 5 === 4 ? 1.4 : 0.9}
          opacity={index % 5 === 4 ? 0.75 : 0.4}
        />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Halftone: dot size encodes a sun disc + glow above a horizon, and a
// dimmer reflected band below it.
function Halftone() {
  const { sun, sky } = useMemo(() => {
    const gap = 10;
    const cx = W / 2;
    const cy = 92;
    const s = [];
    const k = [];
    for (let y = gap / 2; y < H; y += gap) {
      for (let x = gap / 2; x < W; x += gap) {
        const dx = (x - cx) / 300;
        const dy = (y - cy) / 120;
        let v;
        let inSun = false;
        if (y < cy) {
          const d = Math.hypot((x - cx) / 62, (y - cy) / 62);
          if (d < 1) { v = 1 - 0.55 * d ** 3; inSun = true; } else v = Math.max(0, 0.62 - Math.hypot(dx, dy) * 0.95);
        } else {
          // Reflection: horizontal streaks that fade with depth.
          const depth = (y - cy) / 68;
          const width = 0.42 - depth * 0.18;
          v = Math.max(0, (1 - Math.abs(dx) / Math.max(0.05, width)) * (1 - depth * 0.7));
          inSun = v > 0.25;
        }
        const r = Math.sqrt(Math.max(0, Math.min(1, v))) * (gap * 0.46);
        if (r < 0.35) continue;
        (inSun ? s : k).push(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`);
      }
    }
    return { sun: s.join(''), sky: k.join('') };
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <path d={sky} className="text-ink-soft" fill="currentColor" opacity="0.45" />
      <path d={sun} className="text-accent" fill="currentColor" opacity="0.9" />
      <line x1="0" y1="92" x2={W} y2="92" className="text-accent" stroke="currentColor" strokeWidth="1" opacity="0.35" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// ASCII: a sunset brightness field mapped through a character ramp. The
// brightest cells (the sun) take the accent color.
const RAMP = ' .:-=+*o%#@';
function Ascii({ small }) {
  // Character cells are ~1.9x taller than wide, so x distances are divided by
  // 1.9 to keep the sun round. Sun sits on the horizon; the sea below holds
  // a reflection that narrows and fades with depth.
  const rows = useMemo(() => {
    const cols = 104;
    const lines = 12;
    const horizon = 7;
    const cx = cols / 2;
    const R = 5.2;
    const rand = rng(3);
    const out = [];
    for (let r = 0; r < lines; r += 1) {
      const row = [];
      for (let c = 0; c < cols; c += 1) {
        let ch = ' ';
        let hot = false;
        let dim = 0.55;
        if (r < horizon) {
          const dist = Math.hypot((c - cx) / 1.9, r - horizon + 0.4);
          if (dist < R) {
            const v = 1 - (dist / R) ** 4 * 0.45;
            ch = RAMP[Math.round(v * (RAMP.length - 1))];
            hot = true;
          } else {
            const glow = Math.max(0, 0.42 - (dist - R) * 0.055);
            if (glow > 0.04) ch = RAMP[Math.max(1, Math.round(glow * (RAMP.length - 1)))];
            else if (rand() < 0.02) { ch = rand() < 0.3 ? '*' : '.'; dim = 0.7; }
          }
        } else if (r === horizon) {
          ch = Math.abs(c - cx) < R * 1.9 ? '=' : '_';
          hot = Math.abs(c - cx) < R * 1.9;
        } else {
          const depth = (r - horizon) / (lines - horizon);
          const half = R * 1.9 * (1 - depth * 0.55);
          const wave = Math.sin(c * 0.7 + r * 2.1);
          if (Math.abs(c - cx) < half && wave > -0.3) {
            ch = wave > 0.4 ? '=' : '-';
            hot = depth < 0.6;
            dim = 0.85 - depth * 0.5;
          } else {
            ch = wave > 0.75 ? '~' : ' ';
            dim = 0.45 - depth * 0.2;
          }
        }
        row.push({ ch, hot, dim });
      }
      out.push(row);
    }
    return out;
  }, []);
  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden">
      <pre className={cn('font-mono leading-[1.1]', small ? 'text-[3px]' : 'text-[10px] md:text-[11.5px]')}>
        {rows.map((row, r) => (
          <div key={r}>
            {row.map((cell, c) => (
              <span key={c} className={cell.hot ? 'text-accent' : 'text-ink-soft'} style={{ opacity: cell.hot ? Math.max(0.55, cell.dim + 0.2) : cell.dim }}>{cell.ch}</span>
            ))}
          </div>
        ))}
      </pre>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Orion, from real coordinates (right ascension in hours, declination in
// degrees) and apparent magnitudes. RA grows to the left on a sky chart.
const ORION = {
  Betelgeuse: [5.919, 7.41, 0.5],
  Bellatrix: [5.419, 6.35, 1.64],
  Meissa: [5.585, 9.93, 3.39],
  Mintaka: [5.533, -0.3, 2.23],
  Alnilam: [5.603, -1.2, 1.69],
  Alnitak: [5.679, -1.94, 1.77],
  Saiph: [5.796, -9.67, 2.09],
  Rigel: [5.242, -8.2, 0.13],
};
const ORION_LINES = [
  ['Meissa', 'Betelgeuse'], ['Meissa', 'Bellatrix'], ['Betelgeuse', 'Alnitak'], ['Bellatrix', 'Mintaka'],
  ['Mintaka', 'Alnilam'], ['Alnilam', 'Alnitak'], ['Alnitak', 'Saiph'], ['Mintaka', 'Rigel'],
];
function Orion() {
  const { stars, field } = useMemo(() => {
    const cx = W / 2;
    const cy = H / 2 - 4;
    const scaleX = 240; // px per hour of RA (at this declination)
    const scaleY = 5.4; // px per degree
    const pos = {};
    for (const [name, [ra, dec, mag]] of Object.entries(ORION)) {
      pos[name] = { x: cx - (ra - 5.6) * scaleX, y: cy - dec * scaleY, r: Math.max(1.4, 4.2 - mag * 1.05), name };
    }
    const rand = rng(42);
    const bg = Array.from({ length: 110 }, () => ({ x: rand() * W, y: rand() * H, r: 0.5 + rand() * 1.1, o: 0.25 + rand() * 0.5, t: rand() * 3 }));
    return { stars: pos, field: bg };
  }, []);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <g className="text-ink-soft" fill="currentColor">
        {field.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o} className="art-twinkle" style={{ animationDelay: `${s.t}s` }} />)}
      </g>
      <g className="text-ink-soft" stroke="currentColor" strokeWidth="0.8" opacity="0.45">
        {ORION_LINES.map(([a, b]) => <line key={a + b} x1={stars[a].x} y1={stars[a].y} x2={stars[b].x} y2={stars[b].y} />)}
      </g>
      <g className="text-accent" fill="currentColor">
        {Object.values(stars).map((s) => (
          <g key={s.name}>
            <circle cx={s.x} cy={s.y} r={s.r * 2.6} opacity="0.12" />
            <circle cx={s.x} cy={s.y} r={s.r} />
          </g>
        ))}
      </g>
      <text x={stars.Rigel.x + 10} y={stars.Rigel.y + 4} className="text-ink-soft" fill="currentColor" opacity="0.55" style={{ font: '500 9px ui-monospace, monospace', letterSpacing: '0.18em' }}>ORION</text>
    </svg>
  );
}
