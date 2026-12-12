import React from 'react';

// Line drawings for the first-run pages. One story across the steps:
// "Vastra" means woven cloth, so loose threads (your scattered tabs, tools
// and accounts) are woven into one calm cloth. Strokes draw themselves via the
// `.vw-draw` class defined in WelcomeFlow's styles.
const INK = '#1A1714';
const ORANGE = '#E8622A';
const SOFT = '#B5AEA6';

function Line({ d, delay = 0, w = 1.6, color = INK, len = 1200, opacity = 1, dash }) {
  if (dash) {
    return <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} strokeDasharray={dash} className="vw-fade" style={{ animationDelay: `${delay}s` }} />;
  }
  return (
    <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}
      className="vw-draw" style={{ '--len': len, animationDelay: `${delay}s` }} />
  );
}

// A woven row: a weft thread passing over and under evenly spaced warp.
function weft(x0, x1, y, approxStep, amp, phase = 0) {
  // Fit a whole number of passes so the row ends exactly at the cloth's edge.
  const n = Math.max(1, Math.round((x1 - x0) / approxStep));
  const step = (x1 - x0) / n;
  let d = `M${x0} ${y}`;
  for (let k = 0; k < n; k++) {
    const x = x0 + (k + 1) * step;
    d += ` Q ${x - step / 2} ${y + ((k + phase) % 2 ? amp : -amp)} ${x} ${y}`;
  }
  return d;
}

function Sun({ cx, cy, r, rays = 9, half = true, delay = 0 }) {
  return (
    <g>
      <Line d={half ? `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}` : `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0`}
        color={ORANGE} w={1.8} delay={delay} len={half ? Math.PI * r + 10 : Math.PI * 2 * r + 10} />
      {[...Array(rays)].map((_, i) => {
        const a = half ? Math.PI + (i / (rays - 1)) * Math.PI : (i / rays) * Math.PI * 2;
        const r1 = r + 12;
        const r2 = r + (i % 2 ? 22 : 30);
        return <Line key={i} d={`M${cx + Math.cos(a) * r1} ${cy + Math.sin(a) * r1} L${cx + Math.cos(a) * r2} ${cy + Math.sin(a) * r2}`} color={ORANGE} w={1.4} delay={delay + 0.5 + i * 0.04} len={30} />;
      })}
    </g>
  );
}

// ── Welcome: many loose threads, one cloth ──────────────────────────────────
export function IntroArt() {
  const cloth = { x0: 236, x1: 404, y0: 196, y1: 352 };
  const rows = [216, 238, 260, 282, 304, 326];
  const starts = [92, 150, 214, 282, 344, 396];
  return (
    <svg viewBox="0 0 440 440" className="w-full max-w-[470px]" role="presentation">
      <Sun cx={320} cy={150} r={40} delay={0.1} />
      <Line d="M226 150 H414" color={ORANGE} w={1} opacity={0.35} delay={0.3} len={200} />
      {/* loose threads drifting in from the left, each finding its row */}
      {rows.map((y, i) => (
        <Line key={`t${i}`} color={i % 2 ? INK : ORANGE} w={i % 3 === 0 ? 1.8 : 1.3} delay={0.2 + i * 0.18} len={420}
          d={`M14 ${starts[i]} C 80 ${starts[i] + (i % 2 ? 46 : -40)}, 150 ${y + (i % 2 ? -54 : 50)}, ${cloth.x0} ${y}`} />
      ))}
      {/* the cloth: warp, woven weft, a stitched V, and a fringe */}
      <Line d={`M${cloth.x0} ${cloth.y0} H${cloth.x1} V${cloth.y1} H${cloth.x0} Z`} w={1.8} delay={0.6} len={700} />
      {[...Array(11)].map((_, i) => (
        <Line key={`w${i}`} d={`M${cloth.x0 + 14 + i * 14} ${cloth.y0 + 6} V${cloth.y1 - 6}`} w={0.9} opacity={0.4} delay={0.9 + i * 0.03} len={160} />
      ))}
      {rows.map((y, i) => (
        <Line key={`r${i}`} d={weft(cloth.x0, cloth.x1, y, 14, 3, i)} color={i % 2 ? INK : ORANGE} w={1.5} delay={1.3 + i * 0.16} len={420} />
      ))}
      <Line d={`M276 222 L320 312 L364 222`} color={ORANGE} w={2.6} delay={2.4} dash="7 6" />
      {[...Array(13)].map((_, i) => (
        <Line key={`f${i}`} d={`M${cloth.x0 + 8 + i * 13} ${cloth.y1 + 4} l${(i % 2 ? 1 : -1) * 2} 14`} w={1} opacity={0.55} delay={2.2 + i * 0.03} len={20} />
      ))}
    </svg>
  );
}

// ── Setting up: a warp-weighted loom, woven from the top, one row per task ──
export function SetupArt({ done, total }) {
  const warpX = [...Array(12)].map((_, i) => 112 + i * 20);
  const rowY = (r) => 98 + r * 30;
  return (
    <svg viewBox="0 0 440 440" className="w-full max-w-[460px]" role="presentation">
      {/* uprights and the top beam */}
      <Line d="M96 34 L84 414" w={2.2} delay={0} len={400} />
      <Line d="M344 34 L356 414" w={2.2} delay={0.1} len={400} />
      <Line d="M70 62 H370" w={2.6} delay={0.2} len={320} />
      <Line d="M70 62 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0 M370 62 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0" w={1.4} delay={0.4} len={80} />
      {/* warp threads hanging to their loom weights */}
      {warpX.map((x, i) => (
        <g key={x}>
          <Line d={`M${x} 66 V${334 + (i % 2) * 10}`} w={0.9} opacity={0.5} delay={0.4 + i * 0.03} len={290} />
          <Line d={`M${x} ${342 + (i % 2) * 10} m-6 0 a6 7 0 1 0 12 0 a6 7 0 1 0 -12 0`} w={1.2} opacity={0.75} delay={0.8 + i * 0.03} len={50} />
        </g>
      ))}
      {/* woven rows, top down: each one is a finished setup task */}
      {[...Array(total)].map((_, r) => (r < done ? (
        <Line key={r} d={weft(104, 336, rowY(r), 20, 5, r)} color={r % 2 ? INK : ORANGE} w={2} len={420} />
      ) : r === done ? (
        <g key={r} className="vw-pulse">
          <Line d={`M104 ${rowY(r)} H336`} color={ORANGE} w={1.4} dash="2 7" />
          <Line d={`M336 ${rowY(r)} l22 -8 m-22 8 l22 8`} color={SOFT} w={1.2} dash="1 0" />
        </g>
      ) : null))}
    </svg>
  );
}

// ── Bring your stuff: knotted bundles carried in on a thread ────────────────
export function ImportArt() {
  const bundles = [
    { y: 60, icon: 'M66 84 v18 l6 -5 l6 5 v-18 Z' },                                   // bookmark
    { y: 160, icon: 'M72 192 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M72 186 v6 l4 3' },  // history
    { y: 260, icon: 'M72 282 l3 6 l7 1 l-5 5 l1 7 l-6 -3 l-6 3 l1 -7 l-5 -5 l7 -1 Z' },  // top sites
  ];
  return (
    <svg viewBox="0 0 440 360" className="w-full max-w-[460px]" role="presentation">
      {bundles.map(({ y, icon }, i) => (
        <g key={y}>
          {/* a cloth bundle tied at the top */}
          <Line d={`M40 ${y + 20} q0 -10 10 -10 h44 q10 0 10 10 v42 q0 10 -10 10 h-44 q-10 0 -10 -10 Z`} w={1.6} delay={i * 0.15} len={260} />
          <Line d={`M60 ${y + 10} q12 -16 24 0 M66 ${y + 10} l-6 -10 M78 ${y + 10} l6 -10`} color={ORANGE} w={1.4} delay={0.3 + i * 0.15} len={90} />
          <Line d={icon} w={1.4} delay={0.5 + i * 0.15} len={120} />
          {/* the thread carrying it home */}
          <Line d={`M104 ${y + 42} C 170 ${y + 42}, 210 182, 290 182`} color={ORANGE} w={1.5} delay={0.8 + i * 0.2} len={260} />
        </g>
      ))}
      {/* Vastra, waiting with a V stitched on its cloth */}
      <Line d="M300 112 h104 q10 0 10 10 v120 q0 10 -10 10 h-104 q-10 0 -10 -10 v-120 q0 -10 10 -10 Z" w={1.8} delay={0.3} len={560} />
      <Line d="M290 138 h124" w={1} opacity={0.5} delay={0.5} len={130} />
      {[0, 1, 2].map((k) => <Line key={k} d={`M${304 + k * 9} 125 m-2.5 0 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0`} w={1} opacity={0.6} delay={0.6} len={20} />)}
      <Line d="M330 162 L352 214 L374 162" color={ORANGE} w={2.4} delay={1.4} dash="6 5" />
    </svg>
  );
}

// ── Ready: the finished cloth hangs in the sun ──────────────────────────────
export function ReadyArt() {
  const top = 236;
  return (
    <svg viewBox="0 0 440 440" className="w-full max-w-[460px]" role="presentation">
      <Sun cx={220} cy={118} r={56} rays={16} half={false} delay={0} />
      {/* the line it hangs from, with two pegs */}
      <Line d={`M20 ${top - 18} C 140 ${top - 4}, 300 ${top - 4}, 420 ${top - 18}`} w={1.3} opacity={0.7} delay={0.3} len={420} />
      <Line d={`M120 ${top - 12} v16 M320 ${top - 12} v16`} color={ORANGE} w={2.4} delay={0.6} len={40} />
      {/* the cloth */}
      <Line d={`M104 ${top} H336 V${top + 130} H104 Z`} w={1.8} delay={0.5} len={740} />
      {[...Array(5)].map((_, r) => (
        <Line key={r} d={weft(104, 336, top + 20 + r * 22, 16, 3.5, r)} color={r % 2 ? INK : ORANGE} w={1.5} delay={0.8 + r * 0.15} len={420} />
      ))}
      <Line d={`M188 ${top + 22} L220 ${top + 98} L252 ${top + 22}`} color={ORANGE} w={2.6} delay={1.7} dash="7 6" />
      {[...Array(18)].map((_, i) => (
        <Line key={i} d={`M${110 + i * 13} ${top + 134} l${(i % 2 ? 1 : -1) * 2} ${14 + (i % 3) * 3}`} w={1} opacity={0.55} delay={1.5 + i * 0.02} len={24} />
      ))}
    </svg>
  );
}
