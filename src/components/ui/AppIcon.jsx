import React from 'react';
import { cn } from '@/utils/cn';

// Single source of truth for the Vastra app icon in the renderer.
// Lives at /app-icon.png (copied from build/icon.png at package time).

const SRC = `${import.meta.env.BASE_URL || './'}app-icon.png`;

export function AppIcon({ size = 28, rounded = true, className, style, alt = 'Vastra' }) {
  return (
    <img
      src={SRC}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
      className={cn('select-none', rounded && 'rounded-[22%]', className)}
      style={{ width: size, height: size, ...style }}
    />
  );
}

export const APP_ICON_SRC = SRC;
