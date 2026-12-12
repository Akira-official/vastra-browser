// Tiny className combiner. No deps.
export const cn = (...parts) =>
  parts.filter(Boolean).flatMap((p) => (typeof p === 'string' ? [p] : Object.entries(p).filter(([, v]) => v).map(([k]) => k))).join(' ');
