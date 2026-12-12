import React, { useMemo } from 'react';
import { useThemeStore } from '@/store/themeStore';
import { VICE_VARIANTS, normalizeVice } from '@/features/theme/vice';
import { cn } from '@/utils/cn';

// Home backdrop for the Vice theme: a striped retro sun sinking into the bay,
// art-deco hotels on the horizon, the sun's reflection shimmering on the water
// and palm silhouettes on both sides. Everything is generated here in SVG
// (no image files) and painted in the chosen variant's colors.
//
// The scene is very wide and scaled by height, so the horizon sits at the same
// height on any window width. Palms are separate SVGs pinned to each edge.

const W = 4000;
const H = 900;
const CX = W / 2;
const HORIZON = 610;
export const VICE_HORIZON = HORIZON / H; // horizon as a fraction of the height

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

const f = (n) => Math.round(n * 10) / 10;

// A palm: tapering curved trunk plus drooping fronds, as SVG path strings.
function palm({ x, y, height, lean, fronds = 9, size = 1, seed = 1 }) {
  const r = rng(seed);
  const tx = x + lean;
  const ty = y - height;
  const cx = x + lean * 0.15;
  const cy = y - height * 0.55;
  const w0 = 16 * size;
  const w1 = 6 * size;
  const trunk = `M${f(x - w0)} ${y} Q${f(cx - (w0 + w1) / 2)} ${f(cy)} ${f(tx - w1)} ${f(ty)} `
    + `L${f(tx + w1)} ${f(ty)} Q${f(cx + (w0 + w1) / 2)} ${f(cy)} ${f(x + w0)} ${y} Z`;
  const rings = [];
  for (let i = 1; i < 14; i += 1) {
    const t = i / 14;
    const px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * tx;
    const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * ty;
    const hw = w0 + (w1 - w0) * t;
    rings.push(`M${f(px - hw)} ${f(py)} q${f(hw)} ${f(-3 * size)} ${f(hw * 2)} 0`);
  }
  const leaves = [];
  for (let i = 0; i < fronds; i += 1) {
    const ang = (-170 + (160 / (fronds - 1)) * i + (r() - 0.5) * 14) * (Math.PI / 180);
    const len = (150 + r() * 70) * size;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const droop = (0.35 + r() * 0.3) * len * (1 - Math.abs(dy) * 0.4);
    const tipX = tx + dx * len;
    const tipY = ty + dy * len * 0.55 + droop;
    const mx = tx + dx * len * 0.5;
    const my = ty + dy * len * 0.5 - len * 0.18;
    const px = -dy;
    const py = dx;
    const wl = 26 * size;
    leaves.push(`M${f(tx)} ${f(ty)} Q${f(mx + px * wl)} ${f(my + py * wl)} ${f(tipX)} ${f(tipY)} `
      + `Q${f(mx - px * wl * 0.35)} ${f(my - py * wl * 0.35 + 10 * size)} ${f(tx)} ${f(ty)} Z`);
    // Leaflets hanging off the frond, so it reads as a palm leaf.
    for (let k = 1; k < 7; k += 1) {
      const t = k / 7;
      const lx = (1 - t) * (1 - t) * tx + 2 * (1 - t) * t * mx + t * t * tipX;
      const ly = (1 - t) * (1 - t) * ty + 2 * (1 - t) * t * my + t * t * tipY;
      const cut = (18 - k * 1.6) * size;
      leaves.push(`M${f(lx)} ${f(ly)} l${f(px * -cut * 0.4 + dx * cut * 0.6)} ${f(cut)} l${f(4 * size)} ${f(-cut * 0.2)} Z`);
    }
  }
  return { trunk, rings: rings.join(' '), leaves: leaves.join(' '), crown: { x: f(tx), y: f(ty) } };
}

// Art-deco hotel skyline along the horizon, tallest near the sun.
function skyline(seed) {
  const r = rng(seed);
  const blocks = [];
  let x = CX - 1500;
  while (x < CX + 1500) {
    const w = 38 + r() * 70;
    const h = 24 + r() * 100 * Math.max(0.15, 1 - Math.abs(x - CX) / 1300);
    blocks.push({ x, w, h, step: r() > 0.55, spire: r() > 0.8, neon: r() > 0.7 });
    x += w + r() * 10;
  }
  return blocks;
}

const PW = 760;

function Palms({ v, side }) {
  const palms = useMemo(() => [
    palm({ x: 90, y: H + 20, height: 600, lean: 140, fronds: 10, size: 1.2, seed: side === 'left' ? 7 : 5 }),
    palm({ x: 300, y: H + 40, height: 420, lean: 70, fronds: 9, size: 0.82, seed: side === 'left' ? 11 : 3 }),
  ], [side]);
  return (
    <svg
      viewBox={`0 0 ${PW} ${H}`}
      preserveAspectRatio="xMinYMax meet"
      className={cn('absolute bottom-0 h-full', side === 'left' ? 'left-0' : 'right-0 -scale-x-100')}
      style={{ aspectRatio: `${PW} / ${H}` }}
    >
      {palms.map((p, i) => (
        <g key={i} fill={v.palm}>
          <path d={p.trunk} />
          <path d={p.rings} stroke={v.sky[1]} strokeOpacity="0.25" strokeWidth="1.2" fill="none" />
          <g className="vice-sway" style={{ transformOrigin: `${p.crown.x}px ${p.crown.y}px`, animationDelay: `${i * 0.9 + (side === 'left' ? 0 : 2.1)}s` }}>
            <path d={p.leaves} />
            <circle cx={p.crown.x} cy={p.crown.y} r={10 * (i ? 0.8 : 1.2)} />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function ViceBackdrop({ className, variant: variantProp, palms = true, fade = true }) {
  const stored = useThemeStore((s) => s.vice);
  const opts = normalizeVice(variantProp ? { ...stored, variant: variantProp } : stored);
  const v = VICE_VARIANTS[opts.variant];
  const id = `vb${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const city = useMemo(() => skyline(42), []);
  const stars = useMemo(() => {
    const r = rng(9);
    return Array.from({ length: 170 }, () => ({ x: r() * W, y: r() * 360, s: 0.6 + r() * 1.7, d: r() * 4 }));
  }, []);

  const sunCy = HORIZON - 50;
  const sunR = 250;
  // Retro sun cuts: thin near the top, thicker toward the horizon.
  const cuts = Array.from({ length: 7 }, (_, i) => ({ y: sunCy - 150 + i * 30, h: 4 + i * 3 }));
  const glow = opts.glow / 100;

  return (
    <div aria-hidden="true" className={cn('vice-backdrop pointer-events-none select-none overflow-hidden', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
            {v.sky.map((c, i) => <stop key={c + i} offset={`${(i / (v.sky.length - 1)) * 100}%`} stopColor={c} />)}
          </linearGradient>
          <linearGradient id={`${id}-sun`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={v.sun[0]} />
            <stop offset="55%" stopColor={v.sun[1]} />
            <stop offset="100%" stopColor={v.sun[2]} />
          </linearGradient>
          <radialGradient id={`${id}-halo`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={v.sun[1]} stopOpacity={0.55 * (0.4 + glow)} />
            <stop offset="45%" stopColor={v.sun[2]} stopOpacity={0.22 * (0.4 + glow)} />
            <stop offset="100%" stopColor={v.sun[2]} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-sea`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={v.sea[0]} />
            <stop offset="100%" stopColor={v.sea[1]} />
          </linearGradient>
          <mask id={`${id}-cuts`}>
            <rect x="0" y="0" width={W} height={H} fill="white" />
            {cuts.map((c) => <rect key={c.y} x={CX - sunR} y={c.y} width={sunR * 2} height={c.h} fill="black" />)}
          </mask>
          <clipPath id={`${id}-above`}><rect x="0" y="0" width={W} height={HORIZON} /></clipPath>
        </defs>

        {/* Sky */}
        <rect x="0" y="0" width={W} height={HORIZON + 2} fill={`url(#${id}-sky)`} />
        {v.stars && stars.map((st, i) => (
          <circle key={i} cx={f(st.x)} cy={f(st.y)} r={f(st.s)} fill="#fff" className="vice-twinkle" style={{ animationDelay: `${f(st.d)}s`, opacity: 0.3 + (st.s / 2.3) * 0.5 }} />
        ))}

        {/* Sun and its halo, clipped at the horizon */}
        <circle cx={CX} cy={sunCy} r={sunR * 2.6} fill={`url(#${id}-halo)`} className="vice-pulse" />
        <g clipPath={`url(#${id}-above)`}>
          <g className="vice-sun">
            <circle cx={CX} cy={sunCy} r={sunR} fill={`url(#${id}-sun)`} mask={`url(#${id}-cuts)`} />
          </g>
        </g>

        {/* Skyline */}
        {opts.skyline && city.map((b, i) => {
          const top = HORIZON - b.h;
          const d = b.step
            ? `M${f(b.x)} ${HORIZON} V${f(top + 14)} H${f(b.x + b.w * 0.15)} V${f(top + 6)} H${f(b.x + b.w * 0.3)} V${f(top)} H${f(b.x + b.w * 0.7)} V${f(top + 6)} H${f(b.x + b.w * 0.85)} V${f(top + 14)} H${f(b.x + b.w)} V${HORIZON} Z`
            : `M${f(b.x)} ${HORIZON} V${f(top)} H${f(b.x + b.w)} V${HORIZON} Z`;
          const rows = Math.floor((b.h - 20) / 14);
          const colsN = Math.floor((b.w - 6) / 12);
          const lit = [];
          for (let r = 0; r < rows; r += 1) {
            for (let c = 0; c < colsN; c += 1) {
              if (((r * 7 + c * 3 + i) % 5) === 0) lit.push(<rect key={`${r}-${c}`} x={f(b.x + 5 + c * 12)} y={f(top + 22 + r * 14)} width="4" height="5" />);
            }
          }
          return (
            <g key={i}>
              <path d={d} fill={v.city} />
              {b.spire && <rect x={f(b.x + b.w / 2 - 1.5)} y={f(top - 26)} width="3" height="26" fill={v.city} />}
              <g fill={v.sun[0]} opacity={v.dark ? 0.5 : 0.35}>{lit}</g>
              {b.neon && (
                <path d={`M${f(b.x + 4)} ${f(top + 16)} H${f(b.x + b.w - 4)}`} style={{ stroke: i % 2 ? 'rgb(var(--vice-c))' : 'rgb(var(--vice-a))', animationDelay: `${(i % 5) * 0.7}s` }} strokeWidth="2.4" strokeLinecap="round" className="vice-neon" />
              )}
            </g>
          );
        })}

        {/* Sea, the sun's broken reflection and gentle swell lines */}
        <rect x="0" y={HORIZON} width={W} height={H - HORIZON} fill={`url(#${id}-sea)`} />
        <rect x="0" y={HORIZON} width={W} height="2" fill={v.sun[1]} opacity="0.55" />
        <g className="vice-shimmer">
          {Array.from({ length: 14 }).map((_, i) => {
            const y = HORIZON + 10 + i * i * 1.2 + i * 7;
            const half = (sunR * 0.95) * (1 - i / 20) + Math.sin(i * 1.7) * 22;
            return <rect key={i} x={f(CX - half)} y={f(y)} width={f(half * 2)} height={f(2 + i * 0.4)} rx="2" fill={i % 3 ? v.sun[1] : v.sun[2]} opacity={f(0.75 - i * 0.045)} style={{ animationDelay: `${(i % 4) * 0.4}s` }} />;
          })}
        </g>
        {Array.from({ length: 6 }).map((_, i) => {
          const y = HORIZON + 46 + i * 42;
          return <path key={i} d={`M0 ${y} Q1000 ${y - 7} 2000 ${y} T4000 ${y}`} style={{ stroke: 'rgb(var(--vice-c))' }} strokeOpacity={0.12 + i * 0.02} strokeWidth="1.5" fill="none" />;
        })}
      </svg>
      {palms && <Palms v={v} side="left" />}
      {palms && <Palms v={v} side="right" />}
      {fade && <div className="vice-backdrop-fade absolute inset-0" />}
    </div>
  );
}
