import React from 'react';
import { cn } from '@/utils/cn';
import { Tooltip } from './Tooltip';

export const IconButton = React.forwardRef(function IconButton(
  { children, label, side = 'bottom', className, active, variant = 'ghost', size = 'md', ...rest },
  ref
) {
  const sizes = {
    sm: 'h-7 w-7 rounded-md',
    md: 'h-8 w-8 rounded-lg',
    lg: 'h-9 w-9 rounded-xl',
  };
  const variants = {
    ghost: 'hover:bg-muted text-ink-soft hover:text-ink',
    soft:  'bg-muted/60 text-ink-soft hover:bg-muted hover:text-ink',
    solid: 'bg-accent text-accent-fg hover:brightness-110',
  };
  const btn = (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={cn(
        'no-drag inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-1 focus-visible:ring-offset-surface',
        sizes[size],
        variants[variant],
        active && 'bg-muted text-ink',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
  return label ? (
    <Tooltip label={label} side={side}>
      {btn}
    </Tooltip>
  ) : btn;
});
