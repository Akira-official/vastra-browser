import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/utils/cn';

// A premium-feeling button: gradient surface, subtle inner highlight,
// shimmer sheen on hover for the primary variant, press-bounce on tap.

export const Button = React.forwardRef(function Button(
  { children, variant = 'primary', size = 'md', className, leading, trailing, ...rest },
  ref
) {
  const sizes = {
    sm: 'h-7 px-2.5 text-[11.5px] rounded-lg',
    md: 'h-9 px-3.5 text-[12.5px] rounded-xl',
    lg: 'h-11 px-5 text-[13.5px] rounded-2xl',
  };
  const variants = {
    primary:
      'relative overflow-hidden text-accent-fg shadow-soft ' +
      'bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 ' +
      'hover:shadow-pop',
    soft:
      'bg-accent-soft text-accent hover:bg-accent-soft/80',
    ghost:
      'bg-transparent text-ink-soft hover:bg-muted hover:text-ink',
    outline:
      'border border-border bg-card text-ink hover:bg-muted',
  };
  return (
    <motion.button
      ref={ref}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 380, damping: 22 }}
      className={cn(
        'no-drag inline-flex items-center justify-center gap-1.5 font-medium transition-shadow',
        sizes[size],
        variants[variant],
        className
      )}
      {...rest}
    >
      {variant === 'primary' && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 group-hover:translate-x-full"
        />
      )}
      {leading}
      <span className="relative">{children}</span>
      {trailing}
    </motion.button>
  );
});
