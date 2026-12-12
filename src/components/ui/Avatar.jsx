import React from 'react';
import { cn } from '@/utils/cn';

// Badge text for a paid Google plan (see google-web-account.cjs).
export const PLAN_BADGE = { one: 'One', plus: 'Plus', pro: 'Pro', ultra: 'Ultra' };

// Renders a photo if `src` is provided, otherwise a gradient tile with the
// user's initials. With a paid Google `plan` it gets Google's gradient ring
// (like Chrome and Google's own apps); `badge` adds the "Pro" pill under it.
export function Avatar({ name = 'Vastra', src, size = 28, className, plan, badge = false }) {
  const face = src ? (
    <img
      src={src}
      alt={name}
      className={cn('inline-block rounded-full object-cover', !plan && 'shadow-soft', className)}
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold text-white',
        'bg-gradient-to-br from-accent to-accent/70',
        !plan && 'shadow-soft',
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)) }}
    >
      {(name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'}
    </div>
  );
  if (!plan?.tier) return face;

  const ring = Math.max(1.5, Math.round(size / 14));
  const gap = Math.max(1, Math.round(size / 20));
  const label = PLAN_BADGE[plan.tier] || 'One';
  return (
    <span
      className="relative inline-flex shrink-0 flex-col items-center"
      title={plan.name ? `${plan.name}${plan.storage ? ` · ${plan.storage}` : ''}` : undefined}
    >
      <span
        className={cn('inline-grid place-items-center rounded-full', plan.tier === 'ultra' ? 'v-plan-ring-ultra' : 'v-plan-ring')}
        style={{ padding: ring }}
      >
        <span className="inline-grid place-items-center rounded-full bg-elevated" style={{ padding: gap }}>
          {face}
        </span>
      </span>
      {badge && (
        <span
          className="-mt-2 rounded-full border border-border bg-elevated px-1.5 text-[9.5px] font-semibold leading-[15px] text-ink shadow-sm"
          aria-label={`${plan.name || label} member`}
        >
          {label}
        </span>
      )}
    </span>
  );
}
