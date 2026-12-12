import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Pencil, Plus, RotateCcw, Check, Paintbrush } from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { HomeSearch } from '@/components/widgets/HomeSearch';
import { QuickLinks } from '@/components/widgets/QuickLinks';
import { HomeArt } from '@/components/art/HomeArt';
import { DiscoverFeed } from '@/components/discover/DiscoverFeed';
import { GoogleBar } from '@/components/home/GoogleBar';
import { MyDayPanel } from '@/components/home/MyDayPanel';
import { WidgetGrid } from '@/widgets/WidgetGrid';
import { WidgetPicker } from '@/widgets/WidgetPicker';
import { useWidgetsStore } from '@/store/widgetsStore';
import { useSessionStore } from '@/store/sessionStore';
import { useThemeStore, applyTheme } from '@/store/themeStore';
import { wallpaperSrcFor, liveIsDark } from '@/features/theme/wallpapers';
import { cn } from '@/utils/cn';
import { ViceBackdrop } from '@/components/art/ViceBackdrop';

function greeting() {
  const h = new Date().getHours();
  if (h < 5)  return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Good night';
}

export function HomePage() {
  const greet = useMemo(() => greeting(), []);
  // Greet the signed-in person by first name; guests get the brand.
  const profileName = useSessionStore((st) => st.profile?.name);
  const firstName = profileName && profileName !== 'Guest' ? profileName.trim().split(/\s+/)[0] : 'Vastra';
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const reset = useWidgetsStore((s) => s.reset);
  const wallpaperId = useThemeStore((s) => s.wallpaper);
  const themeMode = useThemeStore((s) => s.mode);
  // Re-render hourly so the live 24h theme advances to the next image without
  // a restart. Cheap: one state bump per hour, only while in 'clock' mode.
  const [, setHourTick] = useState(0);
  useEffect(() => {
    if (themeMode !== 'clock') return;
    const id = setInterval(() => { setHourTick((t) => t + 1); applyTheme(); }, 60 * 1000);
    return () => clearInterval(id);
  }, [themeMode]);
  // Effective dark = explicit dark / slate, live-clock at night, or system pref.
  const isDark = themeMode === 'dark' || themeMode === 'slate'
    || (themeMode === 'clock' && liveIsDark())
    || (themeMode === 'system' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  // Light → Amber · Dark → Nebula · Slate → Slate · Clock → hourly (auto).
  // Solid / custom themes have no wallpaper: Home matches the theme color.
  const solidTheme = useThemeStore((s) => !!s.solid?.base);
  // Vice draws its own sunset scene instead of a wallpaper.
  const viceTheme = useThemeStore((s) => s.themeId === 'vice');
  const homeArt = usePrefsStore((s) => s.homeArt || 'auto');
  const wallpaperSrc = solidTheme || viceTheme ? null : wallpaperSrcFor(wallpaperId, isDark, themeMode);
  const hasWallpaper = !!wallpaperSrc;
  const showArt = !hasWallpaper && !viceTheme && homeArt !== 'off';
  const homeLayout = usePrefsStore((s) => s.homeLayout || 'classic');
  const discoverOn = usePrefsStore((s) => s.discoverEnabled !== false);

  return (
    <div className={cn('relative min-h-full', viceTheme ? 'vice-home-glow' : hasWallpaper ? 'home-wallpaper' : solidTheme ? 'bg-vastra-aurora' : 'bg-vastra-mesh')}>
      {viceTheme && <ViceBackdrop className="absolute inset-x-0 top-0 h-[420px]" />}
      {/* Wallpaper layer — covers the whole home surface, centered, with a
          readability scrim so the greeting and cards stay legible. */}
      {hasWallpaper && (
        <>
          <div
            className="wallpaper-layer pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: `url("${wallpaperSrc}")` }}
            aria-hidden="true"
          />
          {/* top: lighten for the dark greeting text · bottom: gentle fade */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-app/55 via-app/10 to-app/35 dark:from-app/50 dark:via-app/25 dark:to-app/60" aria-hidden="true" />
        </>
      )}

      {/* Theme-colored line art behind the greeting (themes without a photo). */}
      {showArt && (
        <HomeArt art={homeArt} className="absolute inset-x-0 top-3 h-[150px] w-full opacity-80" />
      )}

      {/* Chrome-style Gmail · Images · Google apps · avatar, top right. */}
      <GoogleBar className="absolute right-4 top-3 z-30" />

      {/* Customize / Edit chrome — anchored to the bottom-right corner so it
          never crowds the greeting. Stays pinned while the page scrolls. */}
      <div className="fixed bottom-5 right-5 z-30 flex items-center gap-1.5">
        <AnimatePresence mode="popLayout">
          {editing ? (
            <>
              <motion.button
                key="add"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
                onClick={() => setPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-[12px] font-medium text-accent-fg shadow-pop hover:brightness-110">
                <Plus size={13} /> Add widget
              </motion.button>
              <motion.button
                key="reset"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
                onClick={() => { if (confirm('Reset widget layout to defaults?')) reset(); }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-elevated px-3.5 py-2 text-[12px] font-medium text-ink-soft shadow-pop hover:bg-muted hover:text-ink">
                <RotateCcw size={13} /> Reset
              </motion.button>
              <motion.button
                key="done"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-3.5 py-2 text-[12px] font-medium text-white shadow-pop hover:brightness-110">
                <Check size={13} /> Done
              </motion.button>
            </>
          ) : (
            <>
            <motion.button
              key="themes"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              whileHover={{ y: -1 }}
              onClick={() => {
                useUIStore.getState().openSettingsSection('themes');
                useTabStore.getState().openPage('settings', useWorkspaceStore.getState().activeId, 'Settings');
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-elevated px-3.5 py-2 text-[12px] font-medium text-ink-soft shadow-pop hover:text-ink">
              <Paintbrush size={13} className="text-accent" /> Themes
            </motion.button>
            <motion.button
              key="customize"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
              whileHover={{ y: -1 }}
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-elevated px-3.5 py-2 text-[12px] font-medium text-ink-soft shadow-pop hover:text-ink">
              <Sparkles size={13} className="text-accent" /> Customize
            </motion.button>
            </>
          )}
        </AnimatePresence>
      </div>

      {(() => {
        const greeting = (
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
        );
        const widgets = (
          <>
            <div className="mt-10"><WidgetGrid editing={editing} /></div>
            {editing && (
              <button onClick={() => setPickerOpen(true)}
                className="mx-auto mt-6 flex items-center gap-2 rounded-2xl border-2 border-dashed border-border bg-app/40 px-6 py-3 text-[12px] text-ink-soft hover:border-accent/40 hover:bg-app/60 hover:text-ink">
                <Plus size={12} /> Add another widget
              </button>
            )}
          </>
        );
        const top = viceTheme ? 'pt-[292px]' : showArt ? 'pt-[150px]' : 'pt-12';

        if (homeLayout === 'split') {
          // Split: the web on the left, your day in a bright panel on the right.
          return (
            <div className={cn('relative z-10 mx-auto grid max-w-[1320px] gap-6 px-6 pb-12 lg:grid-cols-[minmax(0,1fr)_360px]', top)}>
              <div className="min-w-0">
                <HomeSearch />
                <QuickLinks />
                {widgets}
                {discoverOn && <DiscoverFeed />}
              </div>
              <div className="order-first lg:order-none"><MyDayPanel greet={greet} firstName={firstName} /></div>
            </div>
          );
        }
        if (homeLayout === 'minimal') {
          return (
            <div className={cn('relative z-10 mx-auto flex min-h-[70vh] max-w-3xl flex-col justify-center px-6 pb-12', top)}>
              {greeting}
              <HomeSearch />
              <QuickLinks />
            </div>
          );
        }
        return (
          <div className={cn('relative z-10 mx-auto max-w-5xl px-6 pb-12', top)}>
            {greeting}
            <HomeSearch />
            <QuickLinks />
            {widgets}
            {discoverOn && <DiscoverFeed />}
          </div>
        );
      })()}

      <WidgetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </div>
  );
}
