import React, { useMemo, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { HomeSearch } from '@/components/widgets/HomeSearch';
import { QuickLinks } from '@/components/widgets/QuickLinks';
import { useThemeStore, applyTheme } from '@/store/themeStore';
import { useSessionStore } from '@/store/sessionStore';
import { wallpaperSrcFor, liveIsDark } from '@/features/theme/wallpapers';
import { cn } from '@/utils/cn';
import { ViceBackdrop } from '@/components/art/ViceBackdrop';
import { usePrefsStore } from '@/store/prefsStore';
import { DiscoverFeed } from '@/components/discover/DiscoverFeed';
import { GoogleBar } from '@/components/home/GoogleBar';

function greeting() {
  const h = new Date().getHours();
  if (h < 5)  return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good night';
}

// The New Tab page: a greeting, the search box and your shortcuts up top,
// then Discover stories below for when you just want to read. (The full
// dashboard with widgets lives on the Home page.)
export function NewTabPage() {
  const greet = useMemo(() => greeting(), []);
  // Same name as the Home page greeting (first name, or Vastra for guests).
  const profileName = useSessionStore((st) => st.profile?.name);
  const firstName = profileName && profileName !== 'Guest' ? profileName.trim().split(/\s+/)[0] : 'Vastra';
  const discoverOn = usePrefsStore((s) => s.discoverEnabled !== false);
  const wallpaperId = useThemeStore((s) => s.wallpaper);
  const themeMode = useThemeStore((s) => s.mode);
  const [, setHourTick] = useState(0);
  useEffect(() => {
    if (themeMode !== 'clock') return;
    const id = setInterval(() => { setHourTick((t) => t + 1); applyTheme(); }, 60 * 1000);
    return () => clearInterval(id);
  }, [themeMode]);
  const isDark = themeMode === 'dark' || themeMode === 'slate'
    || (themeMode === 'clock' && liveIsDark())
    || (themeMode === 'system' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  // Solid / custom themes have no wallpaper: Home matches the theme color.
  const solidTheme = useThemeStore((s) => !!s.solid?.base);
  // Vice draws its own sunset scene instead of a wallpaper.
  const viceTheme = useThemeStore((s) => s.themeId === 'vice');
  const wallpaperSrc = solidTheme || viceTheme ? null : wallpaperSrcFor(wallpaperId, isDark, themeMode);
  const hasWallpaper = !!wallpaperSrc;

  return (
    <div className={cn('relative min-h-full', viceTheme ? 'vice-home-glow' : hasWallpaper ? 'home-wallpaper' : solidTheme ? 'bg-vastra-aurora' : 'bg-vastra-mesh')}>
      {viceTheme && <ViceBackdrop className="absolute inset-x-0 top-0 h-[420px]" />}
      {hasWallpaper && (
        <>
          <div
            className="wallpaper-layer pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: `url("${wallpaperSrc}")` }}
            aria-hidden="true"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-app/55 via-app/10 to-app/35 dark:from-app/50 dark:via-app/25 dark:to-app/60" aria-hidden="true" />
        </>
      )}

      <GoogleBar className="absolute right-4 top-3 z-30" />

      <div className={cn('relative z-10 mx-auto flex max-w-2xl flex-col items-center px-6', viceTheme ? 'justify-start pt-[292px]' : 'justify-center pt-20', discoverOn ? 'min-h-[62vh] pb-6' : 'min-h-full pb-24')}>
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center"
        >
          <h1 className="text-balance text-4xl tracking-tight md:text-5xl">
            <span className="font-serif-display">{greet}, </span>
            <span className="font-serif-display italic text-accent">{firstName}!</span>
          </h1>
          <p className="mx-auto mt-2 max-w-md text-[12.5px] text-ink-soft">Let's make today productive.</p>
        </motion.div>

        <div className="w-full">
          <HomeSearch />
          <QuickLinks />
        </div>
      </div>

      {discoverOn && (
        <div className="relative z-10 mx-auto max-w-5xl px-6 pb-14">
          <DiscoverFeed />
        </div>
      )}
    </div>
  );
}
