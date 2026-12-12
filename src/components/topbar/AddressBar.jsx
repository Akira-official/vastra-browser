import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, ArrowRight, RotateCw, Star, Share2, Download, EllipsisVertical,
  Shield, Lock, X, Bell, VenetianMask, Puzzle, UserRound, PictureInPicture2, Sparkles, Headphones, StickyNote, Code2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTabStore, normalizeUrl } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';
import { Avatar } from '@/components/ui/Avatar';
import { useSessionStore } from '@/store/sessionStore';
import { useNotificationsStore } from '@/store/notificationsStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useDownloadsStore } from '@/store/downloadsStore';
import { useZoomStore } from '@/store/zoomStore';
import { IconButton } from '../ui/IconButton';
import { MoreMenu } from '../overlays/MoreMenu';
import { BookmarkAddedPopover } from '../overlays/BookmarkAddedPopover';
import { toast } from '../overlays/Toast';
import { AskMenu } from '../ai/AIPlacePanel';
import { listenToPage, useListenStore } from '@/features/listen/listen';
import { usePrefsStore } from '@/store/prefsStore';
import { cn } from '@/utils/cn';

export function AddressBar({ inline = false }) {
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const setUrl = useTabStore((s) => s.setUrl);
  const openPage = useTabStore((s) => s.openPage);
  const toggleCmd = useUIStore((s) => s.toggleCommandPalette);
  const toggleNotif = useUIStore((s) => s.toggleNotifications);
  const toggleDownloadsPopup = useUIStore((s) => s.toggleDownloadsPopup);
  const toggleProfile = useUIStore((s) => s.toggleProfile);
  const sessionUser = useSessionStore((s) => s.user);
  const profileAvatar = useSessionStore((s) => s.profile?.avatar || s.user?.avatar || null);
  const profileName = useSessionStore((s) => s.profile?.name || s.user?.name || 'Vastra');
  const profileOpen = useUIStore((s) => s.showProfile);
  const focusAddressBarTick = useUIStore((s) => s.focusAddressBarTick);
  const unread = useNotificationsStore((s) => s.items.filter((n) => n.unread).length);

  // Live bookmark state for the star button.
  const bookmarked = useBookmarksStore((s) => !!(tab && tab.kind === 'web' && s.bookmarks.find((b) => b.url === tab.url)));
  const toggleBookmark = useBookmarksStore((s) => s.toggle);

  // Live download badge count.
  const activeDl = useDownloadsStore((s) => s.items.filter((i) => i.state === 'progressing' || i.state === 'paused').length);

  // Live page-zoom for the active web tab (shows a reset pill when ≠ 100%).
  const zoomPct = useZoomStore((s) => (tab && tab.kind === 'web' ? (s.levels[tab.id] ?? 100) : 100));

  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreRect, setMoreRect] = useState(null);
  const [sharedFlash, setSharedFlash] = useState(false);
  const [bmPopoverOpen, setBmPopoverOpen] = useState(false);
  const [bmAnchorRect, setBmAnchorRect] = useState(null);
  const [bmJustAdded, setBmJustAdded] = useState(null);
  const inputRef = useRef(null);
  const moreBtnRef = useRef(null);
  const starBtnRef = useRef(null);
  const askBtnRef = useRef(null);
  const sidePanel = useUIStore((s) => s.sidePanel);
  const listening = useListenStore((s) => s.active);
  const devMode = usePrefsStore((s) => !!s.devMode);
  const [askRect, setAskRect] = useState(null);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  // The ask menu overlaps the page: freeze it while open.
  useEffect(() => { setNativeOverlay('ask-menu', !!askRect); return () => setNativeOverlay('ask-menu', false); }, [askRect, setNativeOverlay]);

  useEffect(() => {
    if (!tab) { setValue(''); return; }
    if (tab.kind === 'page') setValue('');
    else setValue(tab.url || '');
  }, [tab?.id, tab?.url, tab?.kind]);

  // External focus request (Ctrl+L) — tick changes → focus + select.
  useEffect(() => {
    if (!focusAddressBarTick) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusAddressBarTick]);

  // Seed the zoom pill with the active web tab's current zoom level.
  useEffect(() => {
    if (tab?.kind === 'web' && window.vastra?.zoom?.get) {
      window.vastra.zoom.get(tab.id)
        .then((p) => { if (typeof p === 'number') useZoomStore.getState().set(tab.id, p); })
        .catch(() => {});
    }
  }, [tab?.id, tab?.kind]);

  const submit = (e) => {
    e.preventDefault();
    const u = normalizeUrl(value);
    if (!u || !tab) return;
    // If this tab is already a live web view in main, push the navigation
    // imperatively (the reactive loadUrl effect was removed to kill the
    // navigation loop). If it's an internal page being converted to a web
    // tab, the new-tab reconciliation in App.jsx creates + loads it.
    const wasWeb = tab.kind === 'web';
    setUrl(tab.id, u);
    if (wasWeb && window.vastra) window.vastra.tabs.loadUrl(tab.id, u);
    inputRef.current?.blur();
  };

  const nav = (action) => {
    if (!tab || !window.vastra) return;
    if (action === 'back')    window.vastra.tabs.back(tab.id);
    if (action === 'forward') window.vastra.tabs.forward(tab.id);
    if (action === 'reload')  window.vastra.tabs.reload(tab.id);
  };

  const canBookmark = tab && tab.kind === 'web' && tab.url && !tab.url.startsWith('vastra://');

  // Star toggles the bookmark and pops a Chrome-style editor on add, or
  // a "Bookmark removed" toast on remove. Disabled stars (internal pages)
  // get a gentle hint toast so it's obvious why nothing happened.
  const handleStar = () => {
    if (!tab) return;
    if (!canBookmark) {
      toast.info('Open a web page to bookmark it');
      return;
    }
    const wasBookmarked = bookmarked;
    toggleBookmark({ url: tab.url, title: tab.title, favicon: tab.favicon });
    if (wasBookmarked) {
      toast.success('Bookmark removed');
    } else {
      // Find the just-added entry by URL so the popover can rename / remove it.
      const added = useBookmarksStore.getState().bookmarks.find((b) => b.url === tab.url);
      setBmJustAdded(added || { url: tab.url, title: tab.title, favicon: tab.favicon });
      const r = starBtnRef.current?.getBoundingClientRect();
      if (r) setBmAnchorRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      setBmPopoverOpen(true);
    }
  };

  // Share = copy URL to clipboard + brief checkmark flash on the icon
  // AND a "URL copied" toast so the user sees confirmation no matter where
  // they're looking.
  const handleShare = () => {
    if (!tab || tab.kind !== 'web' || !tab.url) {
      toast.info('Open a web page first to share its URL');
      return;
    }
    const ok = window.vastra?.clipboard?.writeText?.(tab.url)
      ?? navigator.clipboard?.writeText?.(tab.url);
    setSharedFlash(true);
    setTimeout(() => setSharedFlash(false), 1100);
    toast.success('URL copied to clipboard');
    return ok;
  };

  const openMore = () => {
    const r = moreBtnRef.current?.getBoundingClientRect();
    if (r) setMoreRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    setMoreOpen((current) => !current);
  };

  const isSecure = (tab?.url || '').startsWith('https://');
  const isLoading = !!tab?.loading;

  return (
    <div className={cn(
      'v-addressbar relative flex items-center gap-1.5 px-2.5',
      // Inline (side-tabs) mode shares the window's title row, so the gaps
      // between controls stay draggable like Zen / Chrome.
      inline ? 'drag-region h-11 bg-transparent' : 'no-drag h-10 bg-surface'
    )}>
      <div className="no-drag flex items-center gap-0.5">
        <IconButton onClick={() => nav('back')}    label="Back"    disabled={!tab?.canGoBack}>   <ArrowLeft size={15} /></IconButton>
        <IconButton onClick={() => nav('forward')} label="Forward" disabled={!tab?.canGoForward}><ArrowRight size={15} /></IconButton>
        <IconButton onClick={() => nav('reload')}  label="Reload">
          <motion.span
            animate={isLoading ? { rotate: 360 } : { rotate: 0 }}
            transition={isLoading ? { repeat: Infinity, ease: 'linear', duration: 1 } : { duration: 0.4 }}
            className="inline-flex"
          >
            <RotateCw size={14} />
          </motion.span>
        </IconButton>
      </div>

      <form onSubmit={submit} className="no-drag relative mx-1 flex-1">
        <motion.div
          animate={{ scale: focused ? 1.01 : 1 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className={cn(
            'relative flex h-8 items-center gap-2.5 rounded-[10px] border bg-card px-3.5 transition-all',
            focused ? 'border-accent/60 shadow-[0_0_0_3px_rgb(var(--accent)/0.18)]' : 'border-border'
          )}
        >
          <AnimatePresence>
            {isLoading && (
              <motion.span
                key="meter"
                initial={{ width: '0%' }}
                animate={{ width: ['0%', '70%', '85%', '95%'] }}
                exit={{ width: '100%', opacity: 0 }}
                transition={{ duration: 1.6, ease: 'easeOut', times: [0, 0.4, 0.8, 1] }}
                className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-accent"
              />
            )}
          </AnimatePresence>

          {tab?.incognito
            ? <span className="flex items-center gap-1 text-ink-soft"><VenetianMask size={13} /><span className="hidden text-[10px] font-medium sm:inline">Incognito</span></span>
            : tab?.kind === 'web'
              ? (isSecure ? <Lock size={12} className="text-emerald-500" /> : <Shield size={12} className="text-ink-soft" />)
              : <Shield size={12} className="text-accent" />}

          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={(e) => { setFocused(true); e.target.select(); }}
            onBlur={() => setFocused(false)}
            onClick={(e) => { if (tab?.kind === 'page') { e.preventDefault(); toggleCmd(); } }}
            placeholder="Search or type a URL"
            // A placeholder is not an accessible name: it disappears as soon as
            // the user types, leaving screen readers to announce an unlabelled
            // text field for the most important control in the browser.
            aria-label="Address and search bar"
            data-composite-input="true"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck="false"
            enterKeyHint="go"
            className="h-full flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-soft/70"
          />

          <AnimatePresence>
            {value && focused && (
              <motion.button
                type="button" onClick={() => setValue('')}
                initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}
                className="grid h-5 w-5 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink"
                aria-label="Clear address bar"
              ><X size={11} /></motion.button>
            )}
          </AnimatePresence>

          <span className="v-toolbar-hint hidden items-center gap-1 text-[10px] text-ink-soft md:flex">
            <span className="kbd">Ctrl</span><span className="kbd">K</span>
          </span>
        </motion.div>
      </form>

      <div className="no-drag flex items-center gap-0.5">
        {tab?.kind === 'web' && zoomPct !== 100 && (
          <button
            onClick={() => window.vastra?.zoom?.reset(tab.id)}
            title={`Reset zoom (currently ${zoomPct}%)`}
            className="mr-0.5 rounded-full border border-border bg-card px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-ink-soft hover:text-ink"
          >
            {zoomPct}%
          </button>
        )}
        {tab?.kind === 'web' && !tab.incognito && (
          <span ref={askBtnRef}>
            <IconButton
              onClick={() => setAskRect(askRect ? null : askBtnRef.current?.getBoundingClientRect() || null)}
              label="Ask AI about this page"
              active={!!askRect}
            >
              <Sparkles size={15} className="text-accent" />
            </IconButton>
          </span>
        )}
        {askRect && <AskMenu anchor={askRect} onClose={() => setAskRect(null)} />}
        {tab?.kind === 'web' && !tab.incognito && (
          <IconButton onClick={() => listenToPage()} label="Listen to this page (Alt+R)" active={listening}>
            <Headphones size={15} />
          </IconButton>
        )}
        <IconButton onClick={() => useUIStore.getState().toggleSidePanel('notes')} label="Notes beside this page (Alt+N)" active={sidePanel === 'notes'}>
          <StickyNote size={15} />
        </IconButton>
        {devMode && (
          <IconButton onClick={() => useUIStore.getState().toggleSidePanel('dev')} label="Developer tools" active={sidePanel === 'dev'}>
            <Code2 size={15} />
          </IconButton>
        )}
        {tab?.kind === 'web' && tab.audible && (
          <IconButton
            onClick={async () => {
              const result = await window.vastra?.tabs?.pictureInPicture?.(tab.id);
              if (result && !result.ok && result.reason === 'no-video') toast.error('No video on this page to pop out.');
            }}
            label="Picture in picture"
          >
            <PictureInPicture2 size={15} />
          </IconButton>
        )}
        <span ref={starBtnRef}>
          <IconButton onClick={handleStar} label={bookmarked ? 'Remove bookmark' : 'Bookmark page'}>
            <Star size={15} className={cn(bookmarked && 'fill-accent text-accent')} />
          </IconButton>
        </span>
        <IconButton className="hidden xl:inline-flex" onClick={handleShare} label={sharedFlash ? 'URL copied' : 'Copy URL'} disabled={!tab || tab.kind !== 'web'}>
          {sharedFlash
            ? <span className="text-emerald-500"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            : <Share2 size={15} />}
        </IconButton>

        <IconButton onClick={() => openPage('extensions', tab?.workspaceId, 'Extensions')} label="Extensions">
          <Puzzle size={15} />
        </IconButton>

        <IconButton onClick={toggleDownloadsPopup} label="Downloads">
          <span className="relative" data-target="download-icon">
            <Download size={15} />
            {activeDl > 0 && (
              <motion.span
                initial={{ scale: 0 }} animate={{ scale: 1 }}
                className="absolute -right-0.5 -top-0.5 grid h-3 min-w-[12px] place-items-center rounded-full bg-accent px-[3px] text-[8px] font-bold text-accent-fg"
              >{activeDl}</motion.span>
            )}
          </span>
        </IconButton>

        <IconButton className="hidden lg:inline-flex" onClick={toggleNotif} label="Notifications">
          <span className="relative">
            <Bell size={15} />
            {unread > 0 && (
              <motion.span
                initial={{ scale: 0 }} animate={{ scale: 1 }}
                className="absolute -right-0.5 -top-0.5 grid h-3 min-w-[12px] place-items-center rounded-full bg-accent px-[3px] text-[8px] font-bold text-accent-fg"
              >{unread > 9 ? '9+' : unread}</motion.span>
            )}
          </span>
        </IconButton>

        <IconButton onClick={() => toggleProfile('toolbar')} label={sessionUser?.plan?.name ? `Profile · ${sessionUser.plan.name}` : 'Profile'} active={profileOpen} className={profileAvatar || sessionUser?.plan ? 'ml-0.5 rounded-full' : 'ml-0.5 rounded-full border border-border bg-card'}>
          {profileAvatar || sessionUser?.plan
            ? <Avatar name={profileName} src={profileAvatar} size={sessionUser?.plan ? 18 : 22} plan={sessionUser?.plan} />
            : <UserRound size={14} />}
        </IconButton>

        <IconButton ref={moreBtnRef} onClick={openMore} label="Vastra menu" active={moreOpen}>
          <EllipsisVertical size={16} />
        </IconButton>

      </div>
      <BookmarkAddedPopover
        open={bmPopoverOpen}
        bookmark={bmJustAdded}
        anchorRect={bmAnchorRect}
        onClose={() => setBmPopoverOpen(false)}
      />
      <MoreMenu
        open={moreOpen}
        anchorRect={moreRect}
        onClose={() => setMoreOpen(false)}
      />
    </div>
  );
}
