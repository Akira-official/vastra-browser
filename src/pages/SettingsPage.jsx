import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sliders, Palette, Lock, Search, Download, Power, Tag, Eye, Zap, RefreshCw, Wrench, Info,
  Github, Globe, Heart, Check, Sparkles, ShieldCheck, ArrowUpRight, Settings as SettingsIcon, X as XIcon,
  Trash2, Cookie, Fingerprint, MousePointerClick, Camera, Mic, MapPin, Bell as BellIcon,
  ShieldAlert, Database, AlertTriangle, ShieldHalf, ArrowRight, Plus as PlusIcon, Clock, Bot, Paintbrush,
} from 'lucide-react';
import { ThemesPanel } from '@/components/themes/ThemesPanel';
import { PageHeader, PageShell } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { AppIcon } from '@/components/ui/AppIcon';
import { Favicon } from '@/components/ui/Favicon';
import { Illustration } from '@/components/ui/Illustration';
import { useThemeStore, ACCENTS } from '@/store/themeStore';
import { useSearchStore, SEARCH_ENGINES } from '@/store/searchStore';
import { useDefaultBrowser } from '@/hooks/useDefaultBrowser';
import { usePrivacyStore } from '@/store/privacyStore';
import { useHistoryStore } from '@/store/historyStore';
import { useDownloadsStore } from '@/store/downloadsStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { usePrefsStore } from '@/store/prefsStore';
import { AI_PROVIDERS } from '@/features/ai/aiProviders';
import { useTabStore } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';
import { useVpnStore } from '@/store/vpnStore';
import { useUsageStore } from '@/store/usageStore';
import { useSessionStore } from '@/store/sessionStore';
import { WALLPAPERS } from '@/features/theme/wallpapers';
import { FolderOpen, FileText, FileImage, Archive, Plus as PlusSm, Trash2 as TrashSm } from 'lucide-react';
import { toast } from '@/components/overlays/Toast';
import { HelixConnectionForm } from '@/components/helix/HelixConnectionForm';
import { cn } from '@/utils/cn';

const CATS = [
  { id: 'general',       label: 'General',         icon: Sliders },
  { id: 'themes',        label: 'Themes',          icon: Paintbrush },
  { id: 'appearance',    label: 'Appearance',      icon: Palette },
  { id: 'privacy',       label: 'Privacy & Security', icon: Lock },
  { id: 'vpn',           label: 'VPN',             icon: ShieldHalf },
  { id: 'search',        label: 'Search Engine',   icon: Search },
  { id: 'downloads',     label: 'Downloads',       icon: Download },
  { id: 'agent',         label: 'Helix & AI',      icon: Bot },
  { id: 'startup',       label: 'Startup',         icon: Power },
  { id: 'tabs',          label: 'Tabs',            icon: Tag },
  { id: 'accessibility', label: 'Accessibility',   icon: Eye },
  { id: 'performance',   label: 'Performance',     icon: Zap },
  { id: 'sync',          label: 'Accounts & Backup', icon: RefreshCw },
  { id: 'advanced',      label: 'Advanced',        icon: Wrench },
  { id: 'about',         label: 'About Vastra',    icon: Info },
];

const ACCENT_HEX = {
  orange: '#F97316', rose: '#F43F5E', amber: '#F59E0B', emerald: '#10B981',
  sky: '#0EA5E9', violet: '#8B5CF6', indigo: '#4F46E5', slate: '#475569',
};

const THEMES = [
  { id: 'light',  label: 'Light',    preview: 'bg-gradient-to-br from-orange-50 via-amber-50 to-rose-100' },
  { id: 'clock',  label: 'Use time', preview: 'bg-gradient-to-b from-amber-200 via-sky-300 to-indigo-900', icon: Clock },
  { id: 'dark',   label: 'Dark',     preview: 'bg-gradient-to-br from-slate-800 to-slate-900' },
  { id: 'slate',  label: 'Slate',    preview: 'bg-gradient-to-b from-[#48556b] via-[#232b39] to-[#0f131b]' },
  { id: 'system', label: 'System',   preview: 'bg-gradient-to-r from-orange-100 to-slate-700' },
];

export function SettingsPage() {
  const requestedSection = useUIStore((s) => s.settingsSection);
  const consumeSection = useUIStore((s) => s.consumeSettingsSection);
  const [cat, setCat] = useState(requestedSection || 'appearance');

  // If something asked to open a specific section (e.g. the profile menu's
  // "Account" → Sync & Backup), jump there once and clear the request.
  useEffect(() => {
    if (requestedSection) {
      setCat(requestedSection);
      consumeSection();
    }
  }, [requestedSection]);

  return (
    <PageShell>
      <PageHeader
        title="Settings"
        subtitle="Customize Vastra to make it your own."
        right={
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input placeholder="Search settings" className="h-8 w-56 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] outline-none placeholder:text-ink-soft focus:border-accent/60" />
          </div>
        }
      />

      <div className="grid grid-cols-12 gap-6">
        <aside className="col-span-12 md:col-span-3">
          <ul className="space-y-0.5">
            {CATS.map((c) => {
              const active = cat === c.id;
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setCat(c.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors',
                      active ? 'bg-card shadow-soft text-ink' : 'text-ink-soft hover:bg-muted/60 hover:text-ink'
                    )}
                  >
                    <c.icon size={14} className={active ? 'text-accent' : 'text-ink-soft'} />
                    <span>{c.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="col-span-12 md:col-span-9">
          <AnimatePresence mode="wait">
            <motion.div
              key={cat}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
            >
              {cat === 'themes'        ? <ThemesPanel />
                : cat === 'appearance'    ? <AppearanceTab />
                : cat === 'search'        ? <SearchTab />
                : cat === 'general'       ? <GeneralTab />
                : cat === 'privacy'       ? <PrivacyTab />
                : cat === 'vpn'           ? <VpnTab />
                : cat === 'downloads'     ? <DownloadsTab />
                : cat === 'agent'         ? <AgentTab />
                : cat === 'startup'       ? <StartupTab />
                : cat === 'tabs'          ? <TabsTab />
                : cat === 'accessibility' ? <AccessibilityTab />
                : cat === 'performance'   ? <PerformanceTab />
                : cat === 'sync'          ? <SyncTab />
                : cat === 'advanced'      ? <AdvancedTab />
                : cat === 'about'         ? <AboutTab />
                : <GenericTab title={CATS.find((c) => c.id === cat)?.label} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </PageShell>
  );
}

function AppearanceTab() {
  const mode = useThemeStore((s) => s.mode);
  const accent = useThemeStore((s) => s.accent);
  const setMode = useThemeStore((s) => s.setMode);
  const setAccent = useThemeStore((s) => s.setAccent);
  const wallpaperId = useThemeStore((s) => s.wallpaper);
  const setWallpaper = useThemeStore((s) => s.setWallpaper);
  const toolbarStyle = useThemeStore((s) => s.toolbarStyle);
  const setToolbarStyle = useThemeStore((s) => s.setToolbarStyle);
  const density = useThemeStore((s) => s.density);
  const setDensity = useThemeStore((s) => s.setDensity);
  const roundedCorners = useThemeStore((s) => s.roundedCorners);
  const compactMode = usePrefsStore((s) => s.compactMode);
  const spaceTint = usePrefsStore((s) => s.spaceTint);
  const toggleRounded = useThemeStore((s) => s.toggleRoundedCorners);
  const resetAppearance = useThemeStore((s) => s.resetAppearance);

  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useUIStore((s) => s.setSidebarCollapsed);
  const showBookmarksBar = useUIStore((s) => s.showBookmarksBar);
  const toggleBookmarksBar = useUIStore((s) => s.toggleBookmarksBar);

  // Reset only on explicit confirmation — never silently.
  const confirmReset = () => {
    if (window.confirm('Reset appearance to defaults?\n\nThis restores the theme, accent, wallpaper, toolbar style and density. Your bookmarks, history and tabs are not affected.')) {
      resetAppearance();
      toast.success('Appearance reset to defaults');
    }
  };

  const solid = useThemeStore((s) => s.solid);
  const theme = { mode, accent, setMode, setAccent, solid };
  return (
    <div className="grid grid-cols-12 gap-6">
      <div className="col-span-12 md:col-span-8 space-y-5">
        <div>
          <h2 className="text-[18px] font-semibold">Appearance</h2>
          <p className="text-[12px] text-ink-soft">Customize how Vastra looks and feels.</p>
        </div>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Theme</div>
            <button type="button" onClick={() => useUIStore.getState().openSettingsSection('themes')} className="text-[11px] font-medium text-accent hover:underline">
              Solid colors, your own colors and more →
            </button>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {THEMES.map((t) => {
              const active = !theme.solid && theme.mode === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => theme.setMode(t.id)}
                  className={cn('group flex flex-col items-center gap-1.5')}
                >
                  <div className={cn('relative grid h-16 w-full place-items-center overflow-hidden rounded-xl border transition-all', t.preview,
                    active ? 'border-accent shadow-[0_0_0_3px_rgb(var(--accent)/0.2)]' : 'border-border hover:border-accent/40'
                  )}>
                    {Icon && <Icon size={18} className="text-white/90 drop-shadow" />}
                  </div>
                  <span className="text-[11px] text-ink-soft">{t.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Accent Color</div>
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map((a) => (
              <button
                key={a}
                onClick={() => theme.setAccent(a)}
                className={cn(
                  'grid h-8 w-8 place-items-center rounded-full ring-offset-2 transition-all',
                  theme.accent === a ? 'ring-2 ring-offset-card' : 'hover:scale-110'
                )}
                style={{ background: ACCENT_HEX[a], ringColor: ACCENT_HEX[a] }}
              >
                {theme.accent === a && <span className="h-2.5 w-2.5 rounded-full bg-white" />}
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Home Wallpaper</div>
          <div className="grid grid-cols-4 gap-2">
            {WALLPAPERS.map((w) => {
              const active = wallpaperId === w.id;
              return (
                <button
                  key={w.id}
                  onClick={() => setWallpaper(w.id)}
                  className="group flex flex-col items-center gap-1.5"
                >
                  <div className={cn('relative h-16 w-full overflow-hidden rounded-xl border transition-all',
                    active ? 'border-accent shadow-[0_0_0_3px_rgb(var(--accent)/0.2)]' : 'border-border hover:border-accent/40')}>
                    {w.src
                      ? <img src={w.src} alt="" className="h-full w-full object-cover" />
                      : <div className="bg-vastra-mesh h-full w-full" />}
                    {active && (
                      <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-accent text-accent-fg">
                        <Check size={10} />
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-ink-soft">{w.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Toolbar Style</div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'standard', label: 'Standard', desc: 'Default' },
              { id: 'minimal',  label: 'Minimal',  desc: 'Less is more' },
              { id: 'compact',  label: 'Compact',  desc: 'Densest' },
            ].map((opt) => {
              const active = (toolbarStyle || 'standard') === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => setToolbarStyle(opt.id)}
                  className={cn(
                    'rounded-xl border p-3 text-left text-[12px] transition-colors',
                    active ? 'border-accent bg-accent-soft' : 'border-border hover:bg-muted/60'
                  )}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div className="text-[10.5px] text-ink-soft">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-1">
          <SettingsToggle label="Show bookmarks bar" desc="A strip of your bookmarks under the toolbar."
            checked={showBookmarksBar} onToggle={toggleBookmarksBar} />
          <SettingsToggle label="Show sidebar" desc="The left navigation rail."
            checked={!sidebarCollapsed} onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
          <SettingsToggle label="Use rounded corners" desc="Soft, rounded UI edges."
            checked={roundedCorners !== false} onToggle={toggleRounded} />
          <SettingsToggle label="Compact mode" desc="Hide the sidebar and toolbar; touch the left or top edge to bring them back (Ctrl+Alt+C)."
            checked={!!compactMode} onToggle={() => usePrefsStore.getState().setKey('compactMode', !compactMode)} />
          <SettingsToggle label="Tint the window with the space color" desc="Each space colors the window frame, so you always know where you are."
            checked={spaceTint !== false} onToggle={() => usePrefsStore.getState().setKey('spaceTint', spaceTint === false)} />
          <div className="flex items-center justify-between gap-3 py-2.5">
            <div>
              <div className="text-[12.5px] font-medium">Layout density</div>
              <div className="text-[10.5px] text-ink-soft">Adjust the overall density of the UI</div>
            </div>
            <select
              value={density || 'comfortable'}
              onChange={(e) => setDensity(e.target.value)}
              className="rounded-md border border-border bg-card px-2 py-1 text-[12px]"
            >
              <option value="comfortable">Comfortable</option>
              <option value="balanced">Balanced</option>
              <option value="compact">Compact</option>
            </select>
          </div>
        </section>
      </div>

      {/* Live preview */}
      <aside className="col-span-12 md:col-span-4">
        <div className="rounded-2xl border border-border/70 bg-card p-3 shadow-soft">
          <div className="mb-2 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">
            <span>Live Preview</span>
            <button onClick={confirmReset} className="text-[10px] text-accent hover:underline">Reset to default</button>
          </div>
          <div className="overflow-hidden rounded-xl bg-vastra-mesh">
            <div className="px-3 py-2 text-center">
              <div className="font-serif-display text-lg">
                Good morning, <span className="italic text-accent">Vastra!</span>
              </div>
              <div className="mt-2 inline-flex h-6 w-3/4 items-center gap-2 rounded-full border border-border bg-card px-2 text-[10px] text-ink-soft">
                <span className="h-2 w-2 rounded-full bg-accent" /> Search the web
              </div>
              <div className="mt-3 grid grid-cols-6 gap-1.5 px-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="grid h-7 place-items-center rounded-lg bg-card text-[10px] text-ink-soft">●</div>
                ))}
              </div>
              <div className="mx-2 mt-3 grid grid-cols-2 gap-1.5">
                <div className="h-14 rounded-xl bg-card" />
                <div className="h-14 rounded-xl bg-card" />
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2">
            <button onClick={confirmReset} className="v-pill text-[11.5px]">Reset</button>
            <button onClick={() => toast.success('Appearance saved')} className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11.5px] font-medium text-accent-fg shadow-soft hover:brightness-110">
              Save Changes
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function PrivacyTab() {
  const p = usePrivacyStore();
  const score = usePrivacyStore((s) => s.score());

  // Clear-browsing-data wiring
  const clearHistory   = useHistoryStore((s) => s.clear);
  const clearDownloads = useDownloadsStore((s) => s.clearCompleted);
  const removeBookmark = useBookmarksStore((s) => s.remove);
  const allBookmarks   = useBookmarksStore((s) => s.bookmarks);

  const [scope, setScope] = useState({ history: true, downloads: true, cookies: false, cache: false, bookmarks: false });
  const [clearedFlash, setClearedFlash] = useState(false);

  const handleClear = () => {
    if (scope.history)   clearHistory();
    if (scope.downloads) clearDownloads();
    if (scope.bookmarks) allBookmarks.forEach((b) => removeBookmark(b.id));
    // Cookies & cached files live in the Electron session — clear them for
    // real in the main process.
    if (scope.cookies || scope.cache) {
      window.vastra?.privacy?.clearData?.({ cookies: scope.cookies, cache: scope.cache, storage: scope.cookies });
    }
    setClearedFlash(true);
    setTimeout(() => setClearedFlash(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[18px] font-semibold">Privacy & Security</h2>
        <p className="text-[12px] text-ink-soft">How Vastra protects you while you browse.</p>
      </div>

      {/* Privacy score hero */}
      <Card className="relative overflow-hidden p-5">
        <Illustration name="grid" className="pointer-events-none absolute right-0 top-0 h-48 w-48 opacity-25" />
        <div className="relative grid grid-cols-12 gap-4">
          <div className="col-span-12 md:col-span-4">
            <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Privacy Score</div>
            <ScoreRing value={score} />
            <div className="mt-2 text-[11.5px] text-ink-soft">
              {score >= 85 ? 'Excellent — every protection enabled.'
                : score >= 60 ? 'Good — a couple of toggles off.'
                : 'Heads up — turn on more protections below.'}
            </div>
          </div>
          <div className="col-span-12 md:col-span-8 grid grid-cols-3 gap-2">
            <Stat icon={ShieldCheck} label="Trackers blocked" value={p.trackersBlocked} tone="emerald" />
            <Stat icon={MousePointerClick} label="Ads blocked" value={p.adsBlocked} tone="amber" />
            <Stat icon={Lock}        label="HTTPS upgrades"  value={p.httpsUpgrades} tone="violet" />
          </div>
        </div>
      </Card>

      {/* Core toggles */}
      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Protection</div>
        <div className="divide-y divide-border/60">
          <Row icon={ShieldCheck}   label="Block trackers"      desc="Block known analytics & tracking scripts across sites."
               checked={p.blockTrackers}        onToggle={() => p.toggle('blockTrackers')} />
          <Row icon={MousePointerClick} label="Block ads"       desc="Block known ad networks. Some sites may break."
               checked={p.blockAds}             onToggle={() => p.toggle('blockAds')} />
          <Row icon={Lock}          label="HTTPS-only mode"     desc="Upgrade page loads from http:// to https://."
               checked={p.httpsOnly}            onToggle={() => p.toggle('httpsOnly')} />
          <Row icon={ShieldAlert}   label="Send Do Not Track"   desc="Sends the DNT + Global Privacy Control signals."
               checked={p.doNotTrack}           onToggle={() => p.toggle('doNotTrack')} />
        </div>
      </Card>

      {/* Site permissions */}
      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Site Permissions</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <PermRow icon={Camera}   label="Camera"       value={p.cameraDefault}        onChange={(v) => p.setPerm('cameraDefault', v)} />
          <PermRow icon={Mic}      label="Microphone"   value={p.micDefault}           onChange={(v) => p.setPerm('micDefault', v)} />
          <PermRow icon={MapPin}   label="Location"     value={p.locationDefault}      onChange={(v) => p.setPerm('locationDefault', v)} />
          <PermRow icon={BellIcon} label="Notifications" value={p.notificationsDefault} onChange={(v) => p.setPerm('notificationsDefault', v)} />
        </div>
      </Card>

      <UserAgentSettings />

      {/* Clear browsing data */}
      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Clear browsing data</div>
          {clearedFlash && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600">
              <Check size={11} /> Cleared
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <ScopeChip label="History"      icon={Database}    on={scope.history}   onClick={() => setScope({ ...scope, history: !scope.history })} />
          <ScopeChip label="Downloads"    icon={Download}    on={scope.downloads} onClick={() => setScope({ ...scope, downloads: !scope.downloads })} />
          <ScopeChip label="Cookies"      icon={Cookie}      on={scope.cookies}   onClick={() => setScope({ ...scope, cookies: !scope.cookies })} />
          <ScopeChip label="Cached files" icon={RefreshCw}   on={scope.cache}     onClick={() => setScope({ ...scope, cache: !scope.cache })} />
          <ScopeChip label="Bookmarks"    icon={ShieldAlert} on={scope.bookmarks} onClick={() => setScope({ ...scope, bookmarks: !scope.bookmarks })}
                     danger />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-ink-soft">
          <div className="flex items-center gap-1.5">
            <AlertTriangle size={12} className="text-amber-500" />
            <span>This can't be undone.</span>
          </div>
          <button
            onClick={handleClear}
            disabled={!scope.history && !scope.downloads && !scope.bookmarks && !scope.cookies && !scope.cache}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1.5 text-[12px] font-medium text-white shadow-soft hover:brightness-110 disabled:opacity-50"
          >
            <Trash2 size={12} /> Clear selected
          </button>
        </div>
      </Card>

      <Card className="p-4 text-[11.5px] text-ink-soft">
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider">Why this matters</div>
        <p>
          Vastra defaults to the strictest reasonable privacy posture. Toggle anything off
          temporarily if a site breaks — counters above track what we've blocked so far.
        </p>
      </Card>
    </div>
  );
}

// ---------- VPN tab -------------------------------------------------------
function VpnTab() {
  const v = useVpnStore();
  const [serverConfigured, setServerConfigured] = useState(false);
  const [newRule, setNewRule] = useState('');
  const [showRules, setShowRules] = useState(false);

  // Ask main whether a real VPN server endpoint exists. Until one does, the
  // free VPN is "coming soon" — we never show a fake connected state.
  useEffect(() => {
    let off = false;
    window.vastra?.vpn?.status?.().then((s) => { if (!off) setServerConfigured(!!s?.serverConfigured); }).catch(() => {});
    return () => { off = true; };
  }, []);

  // Push config to the real proxy engine whenever it changes.
  useEffect(() => {
    window.vastra?.vpn?.apply?.({
      enabled: v.enabled,
      connectOnStart: v.connectOnStart,
      bypassSearch: v.bypassSearch,
      bypassIntranet: v.bypassIntranet,
      bypassRules: v.bypassRules,
    }).then((r) => { if (r && typeof r.serverConfigured === 'boolean') setServerConfigured(r.serverConfigured); }).catch(() => {});
  }, [v.enabled, v.connectOnStart, v.bypassSearch, v.bypassIntranet, v.bypassRules]);

  const canEnable = serverConfigured;        // only allow ON when a server exists
  const connected = v.enabled && serverConfigured;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[18px] font-semibold">VPN</h2>
        <p className="text-[12px] text-ink-soft">Browse through an encrypted tunnel to keep third parties from tracking you.</p>
      </div>

      {/* Master card */}
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className={cn('grid h-9 w-9 place-items-center rounded-xl',
              connected ? 'bg-emerald-500/15 text-emerald-500' : 'bg-muted text-ink-soft')}>
              <ShieldHalf size={16} />
            </span>
            <div>
              <div className="text-[13px] font-semibold">Enable VPN</div>
              <div className="text-[11px] text-ink-soft">Browse with VPN to prevent third parties from tracking you.</div>
              <div className="mt-1 text-[11px]">
                {connected
                  ? <span className="font-medium text-emerald-500">Connected · your traffic is routed securely</span>
                  : serverConfigured
                    ? <span className="text-ink-soft">Off</span>
                    : <span className="font-medium text-accent">Free VPN — coming soon</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => v.enabled ? v.setKey('enabled', false) : (canEnable && v.setKey('enabled', true))}
              disabled={!canEnable}
              title={canEnable ? undefined : 'The free VPN server is coming soon'}
              className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50',
                v.enabled ? 'bg-accent' : 'bg-muted')}
              aria-pressed={v.enabled}
            >
              <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-soft transition-all',
                v.enabled ? 'left-[18px]' : 'left-0.5')} />
            </button>
          </div>
        </div>

        {/* Sub-options (Chrome/Opera-style) — always visible so users see the
            full feature set; disabled until the VPN can actually be enabled. */}
        <div className={cn('mt-3 divide-y divide-border/60 border-t border-border/60 pt-1', !canEnable && 'opacity-60')}>
          <SettingsToggle
            label="Connect to VPN when starting browser"
            checked={v.connectOnStart} disabled={!canEnable}
            onToggle={() => v.toggle('connectOnStart')}
          />
          <SettingsToggle
            label="Enable default search engine by bypassing VPN"
            checked={v.bypassSearch} disabled={!canEnable}
            onToggle={() => v.toggle('bypassSearch')}
          />
          <SettingsToggle
            label="Enable intranet sites by bypassing VPN"
            checked={v.bypassIntranet} disabled={!canEnable}
            onToggle={() => v.toggle('bypassIntranet')}
          />
          <button
            onClick={() => setShowRules((s) => !s)}
            className="flex w-full items-center justify-between gap-3 py-2.5 text-left"
          >
            <span className="text-[12.5px] font-medium">Manage additional VPN bypass rules</span>
            <ArrowRight size={14} className={cn('text-ink-soft transition-transform', showRules && 'rotate-90')} />
          </button>
        </div>

        {showRules && (
          <div className="mt-1 rounded-xl border border-border/60 bg-app/40 p-3">
            <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Bypass these hosts</div>
            {(v.bypassRules || []).length === 0 ? (
              <p className="text-[11.5px] text-ink-soft">No custom rules. Add a host below to route it outside the VPN.</p>
            ) : (
              <ul className="space-y-1.5">
                {(v.bypassRules || []).map((h, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-lg border border-border/60 bg-card px-2 py-1.5 text-[12px]">
                    <Globe size={12} className="text-ink-soft" />
                    <span className="flex-1 truncate">{h}</span>
                    <button onClick={() => v.removeBypassRule(i)} className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
                      <TrashSm size={11} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(e) => { e.preventDefault(); v.addBypassRule(newRule); setNewRule(''); }} className="mt-2 flex items-center gap-2">
              <input value={newRule} onChange={(e) => setNewRule(e.target.value)}
                placeholder="example.com"
                className="h-8 flex-1 rounded-lg border border-border bg-card px-3 text-[12px] outline-none focus:border-accent/60" />
              <button className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11.5px] font-medium text-accent-fg shadow-soft">
                <PlusIcon size={11} /> Add
              </button>
            </form>
          </div>
        )}
      </Card>

      {/* Info strip */}
      <Card className="p-4 text-[11.5px] text-ink-soft">
        <div className="flex items-start gap-2">
          <Info size={13} className="mt-0.5 shrink-0 text-accent" />
          <span>VPN connects via servers around the world, so connection speed and some webpages or services might be affected. Vastra picks the best server automatically — no country selection needed.</span>
        </div>
      </Card>

      {/* Paid tier teaser */}
      <Card className="relative overflow-hidden p-5">
        <div className="bg-vastra-mesh pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent"><ShieldHalf size={18} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold">Vastra VPN Pro <span className="ml-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">Coming soon</span></div>
            <div className="text-[11.5px] text-ink-soft">Faster dedicated servers, more locations, and no speed limits. A premium VPN tier is on the way.</div>
          </div>
          <button disabled className="shrink-0 cursor-not-allowed rounded-full border border-border bg-card px-3 py-1.5 text-[11.5px] font-medium text-ink-soft">
            Notify me
          </button>
        </div>
      </Card>
    </div>
  );
}

function ScoreRing({ value }) {
  const r = 32, c = 2 * Math.PI * r;
  const dash = (value / 100) * c;
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-20 w-20 place-items-center">
        <svg viewBox="0 0 80 80" width="80" height="80">
          <circle cx="40" cy="40" r={r} stroke="rgb(var(--border))" strokeWidth="6" fill="none" />
          <circle cx="40" cy="40" r={r} stroke="rgb(var(--accent))" strokeWidth="6" fill="none"
            strokeDasharray={`${dash} ${c - dash}`}
            transform="rotate(-90 40 40)" strokeLinecap="round" />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <div className="text-center leading-tight">
            <div className="font-serif-display text-2xl">{value}</div>
            <div className="text-[9.5px] uppercase tracking-wider text-ink-soft">score</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  const tones = {
    emerald: 'text-emerald-500 bg-emerald-500/10',
    amber:   'text-amber-500 bg-amber-500/10',
    violet:  'text-violet-500 bg-violet-500/10',
  };
  return (
    <div className="rounded-xl border border-border/60 bg-app/40 p-3">
      <div className={cn('mb-1 grid h-7 w-7 place-items-center rounded-lg', tones[tone] || tones.emerald)}>
        <Icon size={14} />
      </div>
      <div className="font-serif-display text-xl">{Number(value).toLocaleString()}</div>
      <div className="text-[10.5px] text-ink-soft">{label}</div>
    </div>
  );
}

function Row({ icon: Icon, label, desc, checked, onToggle }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className={cn('grid h-8 w-8 place-items-center rounded-lg',
        checked ? 'bg-accent-soft text-accent' : 'bg-muted text-ink-soft')}>
        <Icon size={14} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium">{label}</div>
        <div className="truncate text-[10.5px] text-ink-soft">{desc}</div>
      </div>
      <button
        onClick={onToggle}
        className={cn('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-muted')}
        aria-pressed={checked}
      >
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-soft transition-all',
          checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </div>
  );
}

function PermRow({ icon: Icon, label, value, onChange }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-ink-soft"><Icon size={14} /></span>
      <div className="min-w-0 flex-1 text-[12.5px] font-medium">{label}</div>
      <div className="flex items-center gap-1 rounded-full border border-border bg-app/60 p-0.5 text-[11px]">
        {['allow','ask','block'].map((v) => (
          <button key={v} onClick={() => onChange(v)}
            className={cn('rounded-full px-2 py-0.5 capitalize',
              value === v
                ? (v === 'allow' ? 'bg-emerald-500/15 text-emerald-600'
                  : v === 'block' ? 'bg-rose-500/15 text-rose-500'
                  : 'bg-accent-soft text-accent')
                : 'text-ink-soft hover:text-ink')}>{v}</button>
        ))}
      </div>
    </div>
  );
}

function ScopeChip({ label, icon: Icon, on, onClick, hint, disabled, danger }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      className={cn(
        'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[12px] transition-colors disabled:opacity-50',
        on ? (danger ? 'border-rose-500/40 bg-rose-500/10 text-rose-500' : 'border-accent/50 bg-accent-soft text-ink')
            : 'border-border bg-card text-ink-soft hover:bg-muted/60 hover:text-ink'
      )}
    >
      <Icon size={13} />
      <span className="flex-1 truncate">{label}</span>
      {hint && <span className="rounded-full bg-card/80 px-1.5 py-0.5 text-[9.5px] text-ink-soft">{hint}</span>}
      {on && !hint && <Check size={12} />}
    </button>
  );
}

function GeneralTab() {
  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">General</h2>
      <DefaultBrowserCard />
      <UsedTimeCard />
      <StartupCard />
    </div>
  );
}

// Total active time spent in Vastra. Counts up automatically; only the manual
// Reset (with confirmation) ever zeroes it.
function UsedTimeCard() {
  const totalMs = useUsageStore((s) => s.totalMs);
  const since   = useUsageStore((s) => s.since);
  const reset   = useUsageStore((s) => s.reset);

  // Re-render every second so the live value ticks while you watch it.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const fmt = (ms) => {
    const s = Math.floor((ms || 0) / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${sec}s`;
    return `${sec}s`;
  };
  const sinceLabel = since ? new Date(since).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

  const handleReset = () => {
    if (window.confirm('Reset your used time?\n\nThis sets the total time back to zero and starts counting again from now. This cannot be undone.')) {
      reset();
      toast.success('Used time reset');
    }
  };

  return (
    <Card className="p-5">
      <div className="mb-3 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Used time</div>
      <div className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Clock size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-serif-display text-3xl leading-none tabular-nums">{fmt(totalMs)}</div>
          <div className="mt-1 text-[11.5px] text-ink-soft">Total time you've spent in Vastra · since {sinceLabel}</div>
        </div>
        <button
          onClick={handleReset}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink"
        >
          <RefreshCw size={12} /> Reset
        </button>
      </div>
    </Card>
  );
}

function DefaultBrowserCard() {
  const { status, isDefault, busy, awaitingReturn, setAsDefault, openSettings, refresh } = useDefaultBrowser();

  return (
    <Card className="relative overflow-hidden p-5">
      <div className="bg-vastra-mesh pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative">
        <div className="mb-3 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Default Browser</div>

        <div className="flex items-start gap-4">
          <div className="drop-shadow-[0_8px_22px_rgba(249,115,22,0.25)]">
            <AppIcon size={56} />
          </div>
          <div className="min-w-0 flex-1">
            {isDefault ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
                    <Check size={12} />
                  </span>
                  <span className="text-[14px] font-semibold">Vastra is your default browser</span>
                </div>
                <p className="mt-1 max-w-md text-[12px] text-ink-soft">
                  All <span className="kbd">http</span> & <span className="kbd">https</span> links open in calm space.
                </p>
              </>
            ) : (
              <>
                <div className="text-[14px] font-semibold">Set Vastra as your default browser</div>
                <p className="mt-1 max-w-md text-[12px] text-ink-soft">
                  {status.platform === 'win32'
                    ? <>Windows 11 routes every web link through your chosen default app. We'll open the system settings so you can pick Vastra under <span className="kbd">Web browser</span>.</>
                    : <>Let Vastra handle <span className="kbd">http</span>, <span className="kbd">https</span> and <span className="kbd">mailto</span> links across your system.</>}
                </p>
                {awaitingReturn && (
                  <div className="mt-2 rounded-lg border border-accent/40 bg-accent-soft/60 px-3 py-1.5 text-[11.5px] text-accent">
                    Waiting for you to pick Vastra in Settings — we'll detect it as soon as you return.
                  </div>
                )}
              </>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {!isDefault && (
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={setAsDefault}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/85 px-3.5 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft disabled:opacity-70"
                >
                  {busy
                    ? <><span className="h-3 w-3 animate-spin rounded-full border-2 border-white/70 border-t-transparent" /> Opening…</>
                    : <><ShieldCheck size={13} /> Set as default <ArrowUpRight size={12} /></>}
                </motion.button>
              )}
              {!isDefault && status.platform === 'win32' && (
                <button
                  onClick={openSettings}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-muted"
                >
                  <SettingsIcon size={12} /> Open Windows settings
                </button>
              )}
              <button
                onClick={refresh}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink"
              >
                <RefreshCw size={12} /> Re-check
              </button>
            </div>
          </div>
        </div>

        {/* Protocol status grid */}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <ProtocolPill label="http"   ok={status.isHttp}   />
          <ProtocolPill label="https"  ok={status.isHttps}  />
          <ProtocolPill label="mailto" ok={status.isMailto} />
        </div>
      </div>
    </Card>
  );
}

function ProtocolPill({ label, ok }) {
  return (
    <div className={cn(
      'flex items-center gap-2 rounded-xl border px-3 py-2',
      ok ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-border bg-card'
    )}>
      <span className={cn(
        'grid h-5 w-5 place-items-center rounded-full text-white',
        ok ? 'bg-emerald-500' : 'bg-muted text-ink-soft'
      )}>
        {ok ? <Check size={11} /> : <XIcon size={11} />}
      </span>
      <span className="text-[11.5px] font-medium">{label}</span>
      <span className="ml-auto text-[10.5px] text-ink-soft">{ok ? 'handled by Vastra' : 'not handled'}</span>
    </div>
  );
}

function StartupCard() {
  const onLaunch = usePrefsStore((s) => s.onLaunch);
  const setKey   = usePrefsStore((s) => s.setKey);
  return (
    <Card className="p-5">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">On Startup</div>
      <div className="space-y-1">
        <RadioLine label="Open the Home page"              checked={onLaunch === 'home'}    onClick={() => setKey('onLaunch', 'home')} />
        <RadioLine label="Open the New Tab page"           checked={onLaunch === 'newtab'}  onClick={() => setKey('onLaunch', 'newtab')} />
        <RadioLine label="Continue where you left off"     checked={onLaunch === 'restore'} onClick={() => setKey('onLaunch', 'restore')} />
        <RadioLine label="Open a specific set of pages"    checked={onLaunch === 'urls'}    onClick={() => setKey('onLaunch', 'urls')} />
      </div>
      <p className="mt-2 text-[10.5px] text-ink-soft">Manage the page list under the <span className="font-medium text-ink">Startup</span> section.</p>
    </Card>
  );
}

function RadioLine({ label, checked, onClick }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 py-1.5 text-left text-[12.5px]">
      <span className={cn(
        'grid h-4 w-4 shrink-0 place-items-center rounded-full border',
        checked ? 'border-accent bg-accent text-accent-fg' : 'border-border'
      )}>
        {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </span>
      {label}
    </button>
  );
}

function SearchTab() {
  const engineId  = useSearchStore((s) => s.engineId);
  const setEngine = useSearchStore((s) => s.setEngine);
  const list = Object.values(SEARCH_ENGINES);
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[18px] font-semibold">Search Engine</h2>
        <p className="text-[12px] text-ink-soft">Where text typed in the URL bar gets sent.</p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {list.map((e) => {
          const active = e.id === engineId;
          const locked = !!e.locked;
          return (
            <button
              key={e.id}
              onClick={() => !locked && setEngine(e.id)}
              disabled={locked}
              title={locked ? 'Coming in v0.2' : undefined}
              className={cn(
                'relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-all',
                active
                  ? 'border-accent/60 ring-2 ring-accent/30 shadow-soft bg-card'
                  : locked
                    ? 'border-border bg-card/70 cursor-not-allowed'
                    : 'border-border bg-card hover:bg-muted/60 hover:-translate-y-0.5 hover:shadow-soft'
              )}
            >
              <span className={cn('grid h-10 w-10 place-items-center rounded-xl bg-muted', locked && 'opacity-60')}>
                <Favicon url={`https://${e.host}`} size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-[13px] font-semibold', locked && 'text-ink-soft')}>{e.name}</span>
                <span className="block truncate text-[10.5px] text-ink-soft">{e.host}</span>
              </span>
              {locked ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-app/70 px-2 py-0.5 text-[10px] font-medium text-ink-soft">
                  <Lock size={9} /> Soon
                </span>
              ) : active ? (
                <Check size={14} className="text-accent" />
              ) : null}
            </button>
          );
        })}
      </div>

      <Card className="p-4 text-[11.5px] text-ink-soft">
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider">How detection works</div>
        <p>
          When you type in the URL bar: anything that looks like a domain or has an explicit
          scheme (e.g. <span className="kbd">https://</span>) is opened directly. Everything else
          is sent to <span className="font-medium text-ink">{(SEARCH_ENGINES[engineId] || SEARCH_ENGINES.google).name}</span>.
        </p>
      </Card>
    </div>
  );
}

// ---------- Downloads tab -------------------------------------------------
function DownloadsTab() {
  const p = usePrefsStore();
  const [osDefault, setOsDefault] = useState(null);

  useEffect(() => {
    if (window.vastra?.prefs?.getDownloadsPath) {
      window.vastra.prefs.getDownloadsPath().then(setOsDefault).catch(() => {});
    }
  }, []);

  const choose = async () => {
    if (!window.vastra?.prefs?.pickDownloadsPath) return;
    const next = await window.vastra.prefs.pickDownloadsPath();
    if (next) p.setKey('downloadPath', next);
  };
  const resetPath = () => p.setKey('downloadPath', null);

  const current = p.downloadPath || osDefault || '(OS default)';

  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Downloads</h2>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Save Location</div>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent"><FolderOpen size={16} /></span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium" title={current}>{current}</div>
            <div className="text-[10.5px] text-ink-soft">
              {p.downloadPath ? 'Custom folder' : 'Using your OS Downloads folder'}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button onClick={choose} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-[11.5px] font-medium text-accent-fg shadow-soft hover:brightness-110">
              <FolderOpen size={11} /> Change…
            </button>
            {p.downloadPath && (
              <button onClick={resetPath} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">
                <RefreshCw size={11} /> Reset
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Behavior</div>
        <SettingsToggle
          label="Show notifications when downloads finish"
          desc="A quick toast each time a download completes."
          checked={p.showNotifications}
          onToggle={() => p.toggle('showNotifications')}
        />
        <SettingsToggle
          label="Ask where to save each file"
          desc="Show a Save dialog for every download instead of using the folder above."
          checked={p.askBeforeSave}
          onToggle={() => p.toggle('askBeforeSave')}
        />
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Auto-open after download</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <AutoOpenPill icon={FileText}  label="PDFs"           on={!!p.autoOpen?.pdf}     onClick={() => p.setAutoOpen('pdf',     !p.autoOpen?.pdf)} />
          <AutoOpenPill icon={FileImage} label="Images"         on={!!p.autoOpen?.image}   onClick={() => p.setAutoOpen('image',   !p.autoOpen?.image)} />
          <AutoOpenPill icon={Archive}   label="Archives (.zip)"on={!!p.autoOpen?.archive} onClick={() => p.setAutoOpen('archive', !p.autoOpen?.archive)} />
        </div>
      </Card>
    </div>
  );
}

function AutoOpenPill({ icon: Icon, label, on, onClick }) {
  return (
    <button onClick={onClick}
      className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[12px] transition-colors',
        on ? 'border-accent/50 bg-accent-soft text-ink' : 'border-border bg-card text-ink-soft hover:bg-muted/60 hover:text-ink'
      )}>
      <Icon size={13} />
      <span className="flex-1 truncate">{label}</span>
      {on && <Check size={12} />}
    </button>
  );
}

// ---------- Startup tab ---------------------------------------------------
function StartupTab() {
  const p = usePrefsStore();
  const [launchAtLogin, setLaunchAtLogin] = useState(p.launchAtLogin);
  const [newUrl, setNewUrl] = useState('');

  useEffect(() => {
    window.vastra?.prefs?.getLaunchAtLogin?.()?.then((v) => { setLaunchAtLogin(!!v); p.setKey('launchAtLogin', !!v); }).catch(() => {});
  }, []);

  const toggleLaunchAtLogin = async () => {
    const next = !launchAtLogin;
    if (window.vastra?.prefs?.setLaunchAtLogin) {
      const v = await window.vastra.prefs.setLaunchAtLogin(next);
      setLaunchAtLogin(!!v); p.setKey('launchAtLogin', !!v);
    } else {
      setLaunchAtLogin(next); p.setKey('launchAtLogin', next);
    }
  };

  const addUrl = () => {
    const u = newUrl.trim();
    if (!u) return;
    p.addStartupUrl(u);
    setNewUrl('');
  };

  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Startup</h2>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">On Launch</div>
        <Radio
          label="Open the Home page"
          desc="Land on the Home dashboard with your widgets. Recommended."
          checked={p.onLaunch === 'home'}
          onClick={() => p.setKey('onLaunch', 'home')}
        />
        <Radio
          label="Open the New Tab page"
          desc="A minimal new-tab page with just search and shortcuts."
          checked={p.onLaunch === 'newtab'}
          onClick={() => p.setKey('onLaunch', 'newtab')}
        />
        <Radio
          label="Continue where you left off"
          desc="Restore tabs from your last session."
          checked={p.onLaunch === 'restore'}
          onClick={() => p.setKey('onLaunch', 'restore')}
        />
        <Radio
          label="Open a specific set of pages"
          desc="Define a list of URLs to open at every launch."
          checked={p.onLaunch === 'urls'}
          onClick={() => p.setKey('onLaunch', 'urls')}
        />
      </Card>

      {p.onLaunch === 'urls' && (
        <Card className="p-4">
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Pages to open</div>
          <ul className="space-y-1.5">
            {(p.startupUrls || []).map((u, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg border border-border/60 bg-app/60 px-2 py-1.5 text-[12px]">
                <Globe size={12} className="text-ink-soft" />
                <input
                  value={u} onChange={(e) => p.updateStartupUrl(i, e.target.value)}
                  className="flex-1 bg-transparent outline-none"
                />
                <button onClick={() => p.removeStartupUrl(i)} className="grid h-6 w-6 place-items-center rounded-md text-ink-soft hover:bg-muted hover:text-ink">
                  <TrashSm size={11} />
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={(e) => { e.preventDefault(); addUrl(); }} className="mt-2 flex items-center gap-2">
            <input value={newUrl} onChange={(e) => setNewUrl(e.target.value)}
              placeholder="example.com"
              className="h-8 flex-1 rounded-lg border border-border bg-card px-3 text-[12px] outline-none focus:border-accent/60" />
            <button className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11.5px] font-medium text-accent-fg shadow-soft">
              <PlusSm size={11} /> Add
            </button>
          </form>
        </Card>
      )}

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">System</div>
        <SettingsToggle
          label="Launch Vastra at login"
          desc="Open Vastra automatically when you sign in."
          checked={launchAtLogin}
          onToggle={toggleLaunchAtLogin}
        />
      </Card>
    </div>
  );
}

function Radio({ label, desc, checked, onClick }) {
  return (
    <button onClick={onClick} className="flex w-full items-start gap-3 py-2 text-left">
      <span className={cn('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border',
        checked ? 'border-accent bg-accent' : 'border-border')}>
        {checked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium">{label}</span>
        <span className="block text-[10.5px] text-ink-soft">{desc}</span>
      </span>
    </button>
  );
}

// ---------- Tabs tab ------------------------------------------------------
function TabsTab() {
  const p = usePrefsStore();
  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Tabs</h2>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Position</div>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: 'top',  label: 'Top',  desc: 'Tabs on top like Chrome · full-width pages, no sidebar' },
            { id: 'side', label: 'Side', desc: 'Vertical tabs in a sidebar · bookmarks above them' },
          ].map((opt) => (
            <button key={opt.id} onClick={() => p.setKey('tabsPosition', opt.id)}
              className={cn('rounded-xl border p-3 text-left transition-colors',
                p.tabsPosition === opt.id ? 'border-accent/50 bg-accent-soft' : 'border-border hover:bg-muted/60'
              )}>
              <div className="text-[12.5px] font-semibold">{opt.label}</div>
              <div className="text-[10.5px] text-ink-soft">{opt.desc}</div>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[10.5px] text-ink-soft">Switch any time with Ctrl+Shift+E or the layout button in the top bar.</p>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Behavior</div>
        <SettingsToggle label="Show favicons in tabs" desc="Site icons next to titles." checked={p.showFavicons} onToggle={() => p.toggle('showFavicons')} />
        <SettingsToggle label="Mute new tabs by default" desc="New web tabs open muted (applies to tabs opened after this)." checked={p.muteByDefault} onToggle={() => p.toggle('muteByDefault')} />
        <SettingsToggle label="Glance link previews" desc="Alt+click a link to preview it in a floating window. Links to other sites from pinned tabs open there too." checked={p.glanceEnabled !== false} onToggle={() => p.toggle('glanceEnabled')} />
        <div className="flex items-center justify-between gap-3 py-2.5">
          <div>
            <div className="text-[12.5px] font-medium">Put inactive tabs to sleep</div>
            <div className="text-[10.5px] text-ink-soft">Frees memory from tabs you haven't opened in a while. They reload when you click them. Tabs playing sound never sleep.</div>
          </div>
          <select
            value={String(p.tabSleepMinutes ?? 30)}
            onChange={(e) => p.setKey('tabSleepMinutes', Number(e.target.value))}
            className="rounded-md border border-border bg-card px-2 py-1 text-[12px]"
            aria-label="Put inactive tabs to sleep after"
          >
            <option value="0">Never</option>
            <option value="15">After 15 minutes</option>
            <option value="30">After 30 minutes</option>
            <option value="60">After 1 hour</option>
            <option value="180">After 3 hours</option>
          </select>
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Close button</div>
        <div className="grid grid-cols-3 gap-2 text-[12px]">
          {[
            { id: 'always', label: 'Always visible' },
            { id: 'hover',  label: 'Visible on hover' },
            { id: 'active', label: 'Only on active tab' },
          ].map((opt) => (
            <button key={opt.id} onClick={() => p.setKey('closeButton', opt.id)}
              className={cn('rounded-xl border p-3 text-left',
                p.closeButton === opt.id ? 'border-accent/50 bg-accent-soft text-ink' : 'border-border bg-card text-ink-soft hover:bg-muted/60 hover:text-ink'
              )}>
              <div className="font-medium">{opt.label}</div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------- Accessibility tab --------------------------------------------
function AccessibilityTab() {
  const t = useThemeStore();
  const accFont   = useThemeStore((s) => s.fontScale || 1);
  const setFont   = (v) => useThemeStore.setState({ fontScale: v });
  const accMotion = useThemeStore((s) => s.reduceMotion || false);
  const setMotion = (v) => useThemeStore.setState({ reduceMotion: v });
  const highContrast = useThemeStore((s) => s.highContrast || false);
  const setContrast  = (v) => useThemeStore.setState({ highContrast: v });
  const focusRing    = useThemeStore((s) => s.alwaysFocusRing || false);

  useEffect(() => {
    // Compose with layout density via the --font-scale multiplier (see
    // globals.css) so the two settings never override each other.
    document.documentElement.style.setProperty('--font-scale', String(accFont || 1));
    document.documentElement.classList.toggle('reduce-motion', !!accMotion);
    document.documentElement.classList.toggle('high-contrast', !!highContrast);
    document.documentElement.classList.toggle('always-focus-ring', !!focusRing);
  }, [accFont, accMotion, highContrast, focusRing]);

  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Accessibility</h2>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Text size</div>
        <input type="range" min={0.85} max={1.4} step={0.05}
          value={accFont} onChange={(e) => setFont(+e.target.value)}
          className="w-full accent-[color:rgb(var(--accent))]" />
        <div className="mt-1 flex items-center justify-between text-[10.5px] text-ink-soft">
          <span>Smaller</span><span>{Math.round((accFont || 1) * 100)}%</span><span>Larger</span>
        </div>
        <button onClick={() => setFont(1)} className="mt-2 text-[11px] text-ink-soft hover:text-ink">Reset</button>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Motion & contrast</div>
        <SettingsToggle label="Reduce motion"   desc="Disable animated transitions and parallax effects." checked={accMotion}    onToggle={() => setMotion(!accMotion)} />
        <SettingsToggle label="High contrast"   desc="Stronger borders and text for low-vision support." checked={highContrast} onToggle={() => setContrast(!highContrast)} />
        <SettingsToggle label="Keyboard focus ring always visible" desc="Useful when navigating by Tab only." checked={!!t.alwaysFocusRing} onToggle={() => useThemeStore.setState({ alwaysFocusRing: !t.alwaysFocusRing })} />
      </Card>

      <Card className="p-4 text-[11.5px] text-ink-soft">
        Vastra also honors your OS-level accessibility settings: <span className="font-medium text-ink">Reduce Motion</span> in Windows/macOS will dim animations automatically.
      </Card>
    </div>
  );
}

// ---------- Performance tab ----------------------------------------------
function PerformanceTab() {
  const p = usePrefsStore();
  const tabs = useTabStore((s) => s.tabs);
  const stats = [
    { l: 'Open tabs',      v: tabs.length },
    { l: 'Web tabs',       v: tabs.filter((t) => t.kind === 'web').length },
    { l: 'Internal tabs',  v: tabs.filter((t) => t.kind === 'page').length },
  ];
  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Performance</h2>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">At a glance</div>
        <div className="grid grid-cols-3 gap-2">
          {stats.map((s) => (
            <div key={s.l} className="rounded-xl border border-border/60 bg-app/40 p-3">
              <div className="font-serif-display text-2xl">{s.v}</div>
              <div className="text-[10.5px] text-ink-soft">{s.l}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Behavior</div>
        <SettingsToggle label="Hardware acceleration" desc="Use the GPU for compositing. Recommended." checked={p.hardwareAccel !== false} onToggle={() => p.setKey('hardwareAccel', !(p.hardwareAccel !== false))} />
        <SettingsToggle label="Smooth scrolling"      desc="Gentle scroll inertia on pages." checked={p.smoothScroll !== false} onToggle={() => p.setKey('smoothScroll', !(p.smoothScroll !== false))} />
        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-ink-soft">
          <RefreshCw size={11} className="text-amber-500" />
          <span>Restart Vastra to apply these.</span>
        </div>
      </Card>
    </div>
  );
}

// ---------- Sync & Backup tab --------------------------------------------
function SyncTab() {
  const [imported, setImported] = useState(0);
  const google = useSessionStore((s) => s.googleConnection);
  const checkGoogle = useSessionStore((s) => s.checkGoogleConnection);
  const openWeb = useTabStore((s) => s.openWeb);

  useEffect(() => { checkGoogle(); }, [checkGoogle]);

  const openGoogle = () => {
    const active = useTabStore.getState().active();
    openWeb(google.connected ? 'https://myaccount.google.com/' : 'https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmyaccount.google.com%2F', active?.workspaceId || 'personal');
  };

  const collectState = () => ({
    version: 1, ts: new Date().toISOString(),
    bookmarks:    JSON.parse(localStorage.getItem('vastra.bookmarks.v2') || 'null'),
    history:      JSON.parse(localStorage.getItem('vastra.history.v3')   || 'null'),
    downloads:    JSON.parse(localStorage.getItem('vastra.downloads.v2') || 'null'),
    shortcuts:    JSON.parse(localStorage.getItem('vastra.shortcuts.v1') || 'null'),
    workspaces:   JSON.parse(localStorage.getItem('vastra.workspaces.v2')|| 'null'),
    widgets:      JSON.parse(localStorage.getItem('vastra.widgets.v1')   || 'null'),
    theme:        JSON.parse(localStorage.getItem('vastra.theme')         || 'null'),
    prefs:        JSON.parse(localStorage.getItem('vastra.prefs.v1')     || 'null'),
    session:      JSON.parse(localStorage.getItem('vastra.session.v2')   || 'null'),
    search:       JSON.parse(localStorage.getItem('vastra.search.v1')    || 'null'),
  });

  const exportData = () => {
    try {
      const blob = new Blob([JSON.stringify(collectState(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `vastra-export-${new Date().toISOString().slice(0,10)}.json`; a.click();
      URL.revokeObjectURL(url);
    } catch {}
  };

  const importData = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const data = JSON.parse(fr.result);
        const map = {
          bookmarks: 'vastra.bookmarks.v2', history: 'vastra.history.v3', downloads: 'vastra.downloads.v2',
          shortcuts: 'vastra.shortcuts.v1', workspaces: 'vastra.workspaces.v2', widgets: 'vastra.widgets.v1',
          theme: 'vastra.theme', prefs: 'vastra.prefs.v1', session: 'vastra.session.v2', search: 'vastra.search.v1',
        };
        let n = 0;
        for (const [k, key] of Object.entries(map)) {
          if (data[k] != null) { localStorage.setItem(key, JSON.stringify(data[k])); n++; }
        }
        setImported(n);
        setTimeout(() => location.reload(), 600);
      } catch {}
    };
    fr.readAsText(f);
  };

  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Accounts & Backup</h2>

      <Card className="relative overflow-hidden p-5">
        <div className="bg-vastra-mesh pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative">
          <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-accent">
            <span className={cn('h-1.5 w-1.5 rounded-full', google.checking ? 'animate-pulse bg-amber-400' : google.connected ? 'bg-emerald-500' : 'bg-ink-soft/50')} />
            {google.checking ? 'Checking Google session' : google.connected ? 'Google websites connected' : 'Google websites'}
          </div>
          <h3 className="font-serif-display text-2xl tracking-tight">
            {google.connected ? 'An existing Google website session is available.' : 'Google sign-in opens securely.'}
          </h3>
          <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-ink-soft">
            {google.connected
              ? 'Regular Vastra tabs and windows share the same persistent Chromium profile, so supported Google sites can reuse your session.'
              : 'Google blocks account authentication inside embedded Chromium surfaces. Vastra opens Google’s protected sign-in page in your default browser instead of showing a rejected-page error.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={openGoogle} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[11.5px] font-semibold text-accent-fg shadow-soft hover:brightness-110">
              {google.connected ? 'Manage Google Account' : 'Open secure Google sign-in'} <ArrowUpRight size={12} />
            </button>
            <button onClick={checkGoogle} className="v-pill py-1.5 text-[11px]"><RefreshCw size={11} className={google.checking ? 'animate-spin' : ''} /> Check status</button>
          </div>
          <div className="mt-3 flex max-w-xl items-start gap-2 rounded-xl border border-border/70 bg-card/65 p-2.5 text-[10.5px] leading-relaxed text-ink-soft">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-accent" />
            Default-browser sign-in does not transfer cookies into Vastra. Vastra settings and profile data remain local; this is not Chrome Sync. Incognito always uses a separate memory-only session.
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Local backup</div>
        <p className="text-[12px] text-ink-soft">Save everything to a single JSON file you control.</p>
        <div className="mt-3 flex items-center gap-2">
          <button onClick={exportData} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-medium text-accent-fg shadow-soft hover:brightness-110">
            Export to .json
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[12px] font-medium text-ink-soft hover:bg-muted hover:text-ink cursor-pointer">
            Import from file
            <input onChange={importData} type="file" accept="application/json" className="hidden" />
          </label>
          {imported > 0 && <span className="text-[11px] text-emerald-600">Imported {imported} sections — reloading…</span>}
        </div>
      </Card>
    </div>
  );
}

// ---------- Advanced tab --------------------------------------------------
function DeveloperModeCard() {
  const devMode = usePrefsStore((s) => !!s.devMode);
  return (
    <Card className="p-4">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Developer mode</div>
      <SettingsToggle
        label="Developer tools"
        desc="Adds a </> button to the toolbar: Code space (HTML/CSS/JS with live preview), open GitHub repos in vscode.dev, JSON viewer, colour picker, ruler, full-page screenshots and phone/tablet preview."
        checked={devMode}
        onToggle={() => usePrefsStore.getState().setKey('devMode', !devMode)}
      />
      <p className="mt-1 text-[10.5px] text-ink-soft">Tip: Ctrl+Shift+P opens every Vastra action, like VS Code's command palette.</p>
    </Card>
  );
}

function AdvancedTab() {
  const [confirming, setConfirming] = useState(false);

  const wipe = () => {
    try {
      Object.keys(localStorage).forEach((k) => { if (k.startsWith('vastra.')) localStorage.removeItem(k); });
      Object.keys(localStorage).forEach((k) => { if (k.startsWith('vastra.w.')) localStorage.removeItem(k); });
    } catch {}
    setTimeout(() => location.reload(), 300);
  };

  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">Advanced</h2>

      <DeveloperModeCard />

      <Card className="p-4">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Diagnostics</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px]">
          <Diag label="Renderer"   value={navigator.userAgent.includes('Electron') ? 'Electron' : 'Web'} />
          <Diag label="Cores"      value={navigator.hardwareConcurrency || '—'} />
          <Diag label="Language"   value={navigator.language || '—'} />
        </div>
        <p className="mt-2 text-[10.5px] text-ink-soft">Open More tools → Task Manager for live process CPU and memory diagnostics.</p>
      </Card>

      <Card className="p-4 border border-rose-500/30">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-rose-500">Danger zone</div>
        {confirming ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
            <div className="text-[12.5px] font-medium">Erase all Vastra data?</div>
            <div className="text-[10.5px] text-ink-soft">Bookmarks, history, widgets, workspaces, profile — gone. The app will reload.</div>
            <div className="mt-2 flex items-center gap-2">
              <button onClick={() => setConfirming(false)} className="rounded-full px-3 py-1 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
              <button onClick={wipe} className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-3 py-1 text-[11.5px] font-medium text-white hover:brightness-110">
                Yes, erase
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setConfirming(true)} className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1.5 text-[12px] font-medium text-white hover:brightness-110">
            Reset Vastra to factory defaults
          </button>
        )}
      </Card>
    </div>
  );
}

function Diag({ label, value }) {
  return (
    <div className="rounded-lg border border-border/60 bg-app/60 p-2">
      <div className="text-[9.5px] uppercase tracking-wider text-ink-soft">{label}</div>
      <div className="truncate text-[12px] font-medium">{value}</div>
    </div>
  );
}

function SettingsToggle({ label, desc, checked, onToggle, disabled }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium">{label}</div>
        {desc && <div className="text-[10.5px] text-ink-soft">{desc}</div>}
      </div>
      <button
        onClick={onToggle}
        disabled={disabled}
        className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50',
          checked ? 'bg-accent' : 'bg-muted')}
        aria-pressed={checked}
      >
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-soft transition-all',
          checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </div>
  );
}

function GenericTab({ title }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[18px] font-semibold">{title}</h2>
        <p className="text-[12px] text-ink-soft">Coming soon. Adjust {title?.toLowerCase()} preferences here.</p>
      </div>
      <Card className="p-6 text-center text-[12px] text-ink-soft">
        This panel is part of the MVP shell. More controls land in v0.2.
      </Card>
    </div>
  );
}

function AboutTab() {
  const [appInfo, setAppInfo] = useState(null);
  useEffect(() => { window.vastra?.app?.getInfo?.().then(setAppInfo).catch(() => {}); }, []);
  const VERSION = appInfo?.version || '0.2.0';
  return (
    <div className="space-y-5">
      <h2 className="text-[18px] font-semibold">About Vastra</h2>

      <Card className="relative overflow-hidden p-6">
        <div className="bg-vastra-mesh pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative flex items-center gap-5">
          <div className="drop-shadow-[0_12px_30px_rgba(249,115,22,0.30)]">
            <AppIcon size={96} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-serif-display text-3xl tracking-tight">Vastra</div>
            <div className="mt-0.5 text-[11px] uppercase tracking-[0.18em] text-ink-soft">Browse Beyond</div>
            <p className="mt-3 max-w-md text-[12.5px] leading-relaxed text-ink-soft">
              A calm, beautiful, productivity-first browser. Built for focus, designed for joy.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
              <span className="rounded-full border border-border bg-card px-2 py-0.5 font-medium">v{VERSION}</span>
              <span className="rounded-full border border-border bg-card px-2 py-0.5">Electron {appInfo?.electron || '33'}</span>
              <span className="rounded-full border border-border bg-card px-2 py-0.5">Chromium {appInfo?.chromium || '—'}</span>
              <span className="rounded-full border border-border bg-card px-2 py-0.5">React 18</span>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <a className="v-pill justify-center text-[12px]" href="https://vastra.vyomagroup.online" target="_blank" rel="noreferrer">
          <Globe size={13} /> Website
        </a>
        <a className="v-pill justify-center text-[12px]" href="mailto:hello@vastra.app?subject=Vastra%20feedback" target="_blank" rel="noreferrer">
          <Heart size={13} /> Send feedback
        </a>
      </div>

      <Card className="p-4 text-[11.5px] text-ink-soft">
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider">Credits</div>
        <p>
          Crafted with care. Inter & Instrument Serif typography. Lucide icons. Framer Motion.
          Made for everyone who wants a quieter web.
        </p>
      </Card>
    </div>
  );
}

function Toggle({ label, defaultOn = false }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button onClick={() => setOn(!on)} className="flex w-full items-center justify-between gap-3 rounded-lg p-1 text-left">
      <span className="text-[12.5px]">{label}</span>
      <span className={cn('relative h-5 w-9 rounded-full transition-colors', on ? 'bg-accent' : 'bg-muted')}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-soft transition-all', on ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
  );
}

// ---------- Helix & AI tab ---------------------------------------------------
function AgentTab() {
  return (
    <div className="space-y-5">
      <AIPlaceCard />
      <HelixModelCard />
      <HelixOnPageCard />
      <BringYourOwnAgentCard />
      <AgentApiCard />
    </div>
  );
}

function AIPlaceCard() {
  const p = usePrefsStore();
  const enabled = p.aiProviders || AI_PROVIDERS.map((x) => x.id);
  const toggleProvider = (id) => {
    const next = enabled.includes(id) ? enabled.filter((x) => x !== id) : [...enabled, id];
    if (!next.length) return;
    p.setKey('aiProviders', AI_PROVIDERS.map((x) => x.id).filter((x) => next.includes(x)));
    if (!next.includes(p.aiProvider)) p.setKey('aiProvider', next[0]);
  };
  return (
    <Card className="p-6">
      <h2 className="flex items-center gap-2 text-[18px] font-semibold"><Sparkles className="text-accent" size={20} /> AI Place</h2>
      <p className="mb-4 mt-1 text-[12.5px] text-ink-soft">
        Use the AI you already have — ChatGPT, Gemini, Claude, Perplexity or Copilot — in a panel beside any page, with your own account. No API keys, no extra cost. Open it with Ask AI in the toolbar or Alt+A.
      </p>
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Show in the panel</div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {AI_PROVIDERS.map((x) => {
          const on = enabled.includes(x.id);
          return (
            <button key={x.id} type="button" onClick={() => toggleProvider(x.id)} aria-pressed={on}
              className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors', on ? 'border-accent/60 bg-accent-soft text-ink' : 'border-border text-ink-soft hover:bg-muted')}>
              <Favicon url={x.url} src={x.icon} size={13} /> {x.name} {on && <Check size={12} className="text-accent" />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3 py-2.5">
        <div>
          <div className="text-[12.5px] font-medium">Default AI</div>
          <div className="text-[10.5px] text-ink-soft">Used for Summarise, Explain and selected text.</div>
        </div>
        <select value={p.aiProvider || 'chatgpt'} onChange={(e) => p.setKey('aiProvider', e.target.value)} className="rounded-md border border-border bg-card px-2 py-1 text-[12px]" aria-label="Default AI">
          {AI_PROVIDERS.filter((x) => enabled.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <div className="flex items-center justify-between gap-3 py-2.5">
        <div>
          <div className="text-[12.5px] font-medium">Selected text goes to</div>
          <div className="text-[10.5px] text-ink-soft">Where Explain / Summarise / Reply on a selection are answered.</div>
        </div>
        <select value={p.aiSelectionTarget || 'aiplace'} onChange={(e) => p.setKey('aiSelectionTarget', e.target.value)} className="rounded-md border border-border bg-card px-2 py-1 text-[12px]" aria-label="Selected text goes to">
          <option value="aiplace">AI Place (your default AI)</option>
          <option value="helix">Helix (uses your Helix model)</option>
        </select>
      </div>
      <SettingsToggle label="Send automatically" desc="Press Enter for you after putting the prompt in the chat box. Turn off to review it first."
        checked={p.aiAutoSend !== false} onToggle={() => p.setKey('aiAutoSend', p.aiAutoSend === false)} />
      <div className="mt-3 rounded-lg bg-muted/50 p-3 text-[11px] leading-relaxed text-ink-soft">
        <b className="text-ink">Shortcuts:</b> Alt+A open or close · Alt+S summarise page · Alt+E explain simply · Alt+K key points · Alt+C compare answers · Alt+1–6 switch AI
      </div>
    </Card>
  );
}

function HelixModelCard() {
  const [config, setConfig] = useState(null);
  useEffect(() => {
    let alive = true;
    window.vastra?.agent?.getAiConfig?.().then((value) => { if (alive && value) setConfig(value); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return (
    <Card className="p-6">
      <h2 className="flex items-center gap-2 text-[18px] font-semibold"><Bot className="text-accent" size={20} /> Helix model</h2>
      <p className="mb-4 mt-1 text-[12.5px] text-ink-soft">
        Bring your own AI. Use a cloud model with your key, or run one locally on this PC with Ollama or LM Studio. Helix uses it to explain, summarise, compare, research and carry out tasks in Vastra.
      </p>
      {config ? <HelixConnectionForm config={config} onSaved={setConfig} />
        : <div className="text-[12px] text-ink-soft">Model settings are available in the Vastra desktop app.</div>}
    </Card>
  );
}

function HelixOnPageCard() {
  const p = usePrefsStore();
  return (
    <Card className="p-4">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Helix on web pages</div>
      <SettingsToggle
        label="Selection toolbar"
        desc="Select text on any page to Explain, Summarise, Reply or Translate it in one click. Also in the right-click menu."
        checked={p.helixSelectionToolbar !== false}
        onToggle={() => p.setKey('helixSelectionToolbar', p.helixSelectionToolbar === false)}
      />
      <SettingsToggle
        label="Show AI actions live"
        desc="While Helix or a connected agent works on a page, highlight what it touches and show a Stop button."
        checked={p.helixLiveOverlay !== false}
        onToggle={() => p.setKey('helixLiveOverlay', p.helixLiveOverlay === false)}
      />
    </Card>
  );
}

function CopyBlock({ text, pre = false }) {
  return (
    <div className="relative">
      {pre
        ? <pre className="max-h-48 overflow-auto rounded-lg border border-border/80 bg-app/75 p-2.5 pr-16 font-mono text-[11px] select-all">{text}</pre>
        : <div className="rounded-lg border border-border/80 bg-app/75 p-2.5 pr-16 font-mono text-[11px] break-all select-all">{text}</div>}
      <button
        type="button"
        onClick={() => { navigator.clipboard.writeText(text); toast.success('Copied'); }}
        className="absolute right-2 top-2 rounded-md border border-border bg-elevated px-2 py-1 text-[10.5px] font-medium hover:bg-muted"
      >Copy</button>
    </div>
  );
}

// Lets Claude Code, Claude Desktop, Cursor or any MCP client drive Vastra.
// The bridge talks to the local Agent API, so turning that on is step one.
function BringYourOwnAgentCard() {
  const enabled = usePrefsStore((s) => s.agentApiEnabled);
  const setKey = usePrefsStore((s) => s.setKey);
  const [mcp, setMcp] = useState(null);
  const [loading, setLoading] = useState(false);

  const prepare = async () => {
    setLoading(true);
    try {
      if (!enabled) setKey('agentApiEnabled', true);
      const info = await window.vastra?.helix?.getMcpInfo?.();
      if (!info) throw new Error('Available in the Vastra desktop app.');
      if (info.error) throw new Error(info.error);
      setMcp(info);
    } catch (error) {
      toast.error(error.message || 'Could not prepare the MCP connection.');
    } finally {
      setLoading(false);
    }
  };

  const script = mcp?.scriptPath || '';
  const desktopJson = script ? JSON.stringify({ mcpServers: { vastra: { command: 'node', args: [script] } } }, null, 2) : '';
  const Step = ({ n, title, children }) => (
    <li className="flex gap-3">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent/15 text-[10.5px] font-bold text-accent">{n}</span>
      <div className="min-w-0 flex-1"><div className="font-medium">{title}</div>{children}</div>
    </li>
  );

  return (
    <Card className="p-6">
      <h2 className="text-[16px] font-semibold">Connect your own AI agent</h2>
      <p className="mt-1 text-[12.5px] text-ink-soft">
        Give an AI agent on your PC (Claude Code, Claude Desktop, Cursor, Codex or your own script) real control of Vastra: open and read tabs, search, click, type, fill forms, take screenshots and research in background tabs. It all stays on this machine, risky actions still ask you first, and you see the agent working live on the page.
      </p>
      <ol className="mt-4 space-y-3 text-[12px]">
        <Step n={1} title="Turn on the local Agent API">
          <div className="text-[11px] text-ink-soft">{enabled ? 'On. Vastra only listens on this PC.' : 'Off. The button below turns it on.'}</div>
        </Step>
        <Step n={2} title="Add Vastra to your agent (needs Node.js)">
          {!mcp ? (
            <button type="button" onClick={prepare} disabled={loading}
              className="mt-2 rounded-lg bg-accent px-4 py-2 text-[12.5px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-60">
              {loading ? 'Preparing…' : 'Set up the MCP connection'}
            </button>
          ) : (
            <div className="mt-2 space-y-3">
              <div>
                <div className="mb-1 text-[11px] text-ink-soft">Claude Code: run this once in a terminal</div>
                <CopyBlock text={`claude mcp add vastra -- node "${script}"`} />
              </div>
              <div>
                <div className="mb-1 text-[11px] text-ink-soft">Claude Desktop, Cursor and other MCP clients: add this to their MCP config</div>
                <CopyBlock text={desktopJson} pre />
              </div>
            </div>
          )}
        </Step>
        <Step n={3} title="Ask your agent to use Vastra">
          <div className="text-[11px] text-ink-soft">For example: “Use Vastra to compare the top three 4K monitors under ₹30,000 and open the best one.”</div>
        </Step>
      </ol>
    </Card>
  );
}

function AgentApiCard() {
  const enabled = usePrefsStore((s) => s.agentApiEnabled);
  const port = usePrefsStore((s) => s.agentApiPort);
  const token = usePrefsStore((s) => s.agentApiToken);
  const setKey = usePrefsStore((s) => s.setKey);
  const [showToken, setShowToken] = useState(false);

  const handleToggle = () => {
    setKey('agentApiEnabled', !enabled);
  };

  const handlePortChange = (e) => {
    const p = Math.max(1024, Math.min(65535, Number(e.target.value) || 9090));
    setKey('agentApiPort', p);
  };

  const handleRegenerateToken = () => {
    const nextToken = crypto.randomUUID();
    setKey('agentApiToken', nextToken);
    toast.success('Successfully generated new API token.');
  };

  const handleCopyToken = () => {
    navigator.clipboard.writeText(token);
    toast.success('Copied API token to clipboard.');
  };

  const sampleObserveCurl = `curl -H "X-Vastra-Token: ${token}" http://localhost:${port}/api/v1/observe`;
  const sampleActionCurl = `curl -X POST -H "Content-Type: application/json" -H "X-Vastra-Token: ${token}" -d '{"command":"tab.list"}' http://localhost:${port}/api/v1/action`;

  return (
    <Card className="p-6">
      <div className="space-y-6">
        <div>
          <h2 className="text-[16px] font-semibold">Agent API (advanced)</h2>
          <p className="text-[12.5px] text-ink-soft mt-1">
            The local REST endpoint behind the MCP connection. Use it directly from scripts and automation tools.
          </p>
        </div>

        <div className="flex items-center justify-between p-4 rounded-xl bg-app/50 border border-border">
          <div>
            <div className="text-[13px] font-medium">Enable Agent API</div>
            <div className="text-[11.5px] text-ink-soft mt-0.5">
              Allows external AI tools and automation scripts to control your browser.
            </div>
          </div>
          <button
            onClick={handleToggle}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
              enabled ? "bg-accent" : "bg-border"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
                enabled ? "translate-x-5" : "translate-x-0"
              )}
            />
          </button>
        </div>

        {enabled && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12.5px] font-medium text-ink-soft mb-1.5">
                  Server Port
                </label>
                <input
                  type="number"
                  min="1024"
                  max="65535"
                  value={port}
                  onChange={handlePortChange}
                  className="w-full bg-app/40 border border-border rounded-lg px-3 py-2 text-[13px] focus:outline-none focus:border-accent"
                />
                <p className="text-[11px] text-ink-soft mt-1">
                  Local REST endpoints will host on http://localhost:port
                </p>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-ink-soft mb-1.5">
                  Local Address
                </label>
                <div className="w-full bg-app/20 border border-border/80 rounded-lg px-3 py-2 text-[13px] text-ink-soft select-all">
                  http://127.0.0.1:{port}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[12.5px] font-medium text-ink-soft">
                Security Token
              </label>
              <div className="flex gap-2">
                <div className="flex-1 bg-app/40 border border-border rounded-lg px-3 py-2 text-[13px] font-mono flex items-center justify-between font-medium">
                  <span>
                    {showToken ? token : '••••••••••••••••••••••••••••••••••••'}
                  </span>
                  <button
                    onClick={() => setShowToken(!showToken)}
                    className="text-ink-soft hover:text-ink text-[11px]"
                  >
                    {showToken ? 'Hide' : 'Show'}
                  </button>
                </div>
                <button
                  onClick={handleCopyToken}
                  className="bg-accent text-accent-fg px-4 py-2 rounded-lg text-[12.5px] font-medium hover:brightness-110 shadow-pop"
                >
                  Copy
                </button>
                <button
                  onClick={handleRegenerateToken}
                  className="border border-border bg-elevated text-ink px-3 py-2 rounded-lg text-[12.5px] hover:bg-muted font-medium"
                >
                  Regenerate
                </button>
              </div>
              <p className="text-[11px] text-ink-soft">
                Mandatory auth token required in the header: <code className="font-mono">X-Vastra-Token</code>.
              </p>
            </div>

            <div className="space-y-3 p-4 rounded-xl bg-app/30 border border-border">
              <div className="text-[13px] font-semibold">Verification & Integration</div>
              <div className="text-[11.5px] text-ink-soft">
                Test your connection instantly using these standard shell commands:
              </div>

              <div className="space-y-2 mt-2">
                <div className="space-y-1">
                  <div className="text-[11px] text-ink-soft font-medium">1. Query Browser Observation State</div>
                  <div className="relative group bg-app/75 p-2.5 rounded-lg border border-border/80 font-mono text-[11px] break-all select-all">
                    {sampleObserveCurl}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] text-ink-soft font-medium">2. Execute Tab Listing Command</div>
                  <div className="relative group bg-app/75 p-2.5 rounded-lg border border-border/80 font-mono text-[11px] break-all select-all">
                    {sampleActionCurl}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </div>
    </Card>
  );
}

function UserAgentSettings() {
  const customUserAgents = usePrivacyStore((s) => s.customUserAgents || {});
  const setCustomUserAgents = usePrivacyStore((s) => s.setCustomUserAgents);
  
  const [site, setSite] = useState('');
  const [uaVal, setUaVal] = useState('');
  const [preset, setPreset] = useState('custom');

  const presets = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    android: 'Mozilla/5.0 (Android; Mobile; rv:109.0) Gecko/115.0 Firefox/115.0',
    ipad: 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  };

  const handleAdd = () => {
    const s = site.trim().toLowerCase();
    const val = preset === 'custom' ? uaVal.trim() : presets[preset];
    if (!s || !val) return;
    
    const next = { ...customUserAgents, [s]: val };
    setCustomUserAgents(next);
    setSite('');
    setUaVal('');
    setPreset('custom');
  };

  const handleDelete = (key) => {
    const next = { ...customUserAgents };
    delete next[key];
    setCustomUserAgents(next);
  };

  return (
    <Card className="p-4 mt-4">
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">Custom User-Agent Overrides</div>
      <p className="text-[11px] text-ink-soft mb-4">Set per-site User-Agent headers. Useful to bypass desktop restrictions or request mobile layouts.</p>
      
      {Object.keys(customUserAgents).length > 0 && (
        <div className="space-y-2 mb-4 max-h-[200px] overflow-y-auto">
          {Object.entries(customUserAgents).map(([key, val]) => (
            <div key={key} className="flex items-center justify-between text-xs border border-border/40 bg-muted/30 p-2 rounded-lg">
              <div className="min-w-0 flex-1 pr-3">
                <span className="font-bold text-accent">{key}</span>
                <p className="text-[10px] text-ink-soft truncate mt-0.5">{val}</p>
              </div>
              <button type="button" onClick={() => handleDelete(key)} className="text-ink-soft hover:text-rose-500 transition-colors p-1"><Trash2 size={12} /></button>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 items-end">
        <div>
          <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider mb-1.5">Site Domain</label>
          <input
            type="text"
            placeholder="e.g. youtube.com"
            value={site}
            onChange={(e) => setSite(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider mb-1.5">User-Agent Preset</label>
          <select
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              if (e.target.value !== 'custom') setUaVal(presets[e.target.value]);
            }}
            className="w-full text-xs p-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <option value="custom">Custom String</option>
            <option value="iphone">iPhone Mobile Safari</option>
            <option value="android">Android Mobile Firefox</option>
            <option value="ipad">iPad Tablet Safari</option>
          </select>
        </div>
        {preset === 'custom' ? (
          <div>
            <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider mb-1.5">Custom UA Value</label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="User-Agent string..."
                value={uaVal}
                onChange={(e) => setUaVal(e.target.value)}
                className="flex-1 text-xs p-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-1 focus:ring-accent"
              />
              <button onClick={handleAdd} className="rounded-lg bg-accent text-accent-fg px-3 font-semibold text-xs hover:brightness-110 shrink-0">+</button>
            </div>
          </div>
        ) : (
          <div>
            <button onClick={handleAdd} className="w-full rounded-lg bg-accent text-accent-fg py-2 font-semibold text-xs hover:brightness-110">Add Override</button>
          </div>
        )}
      </div>
    </Card>
  );
}
