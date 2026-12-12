import React from 'react';
import { cn } from '@/utils/cn';

export function Card({ children, className, hover = false, ...rest }) {
  return (
    <div
      className={cn(
        'v-card shadow-soft',
        hover && 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
