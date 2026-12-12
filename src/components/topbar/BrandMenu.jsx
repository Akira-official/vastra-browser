import React from 'react';
import { AppIcon } from '../ui/AppIcon';

// Just the Vastra mark in the extreme top-left corner — minimal, no brand text
// and no separate hamburger (the menu now lives in the sidebar under Spaces,
// so a second menu button here was redundant / looked like two logos).
export function BrandMenu() {
  return (
    <div className="no-drag flex items-center pl-2 pr-1">
      <AppIcon size={22} className="shrink-0" />
    </div>
  );
}
