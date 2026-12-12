import { createPortal } from 'react-dom';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AppWindow, BadgeHelp, Bookmark, BookOpen, Cast, Check, ChevronLeft,
  ChevronRight, CircleGauge, ClipboardPaste, Clock3, Code2, Cookie,
  Copy, CreditCard, Database, Download, Eraser, ExternalLink, FolderDown,
  FolderHeart, FolderOpen, Gauge, Globe2, HardDrive, History as HistoryIcon,
  Info, KeyRound, Languages, Layers3, List, ListTree, LockKeyhole, LogOut,
  MapPin, Maximize2, MessageSquareWarning, Minus, MonitorCog, PackageOpen,
  Palette, PanelTopOpen, Plus, Printer, Puzzle, QrCode, RotateCcw, Save,
  ScanSearch, Scissors, Search as SearchIcon, Settings as SettingsIcon,
  Share2, ShieldCheck, Tags, TextSelect, Trash2,
  VenetianMask, WandSparkles,
} from 'lucide-react';
import { useUIStore } from '@/store/uiStore';
import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useBookmarksStore } from '@/store/bookmarksStore';
import { useZoomStore } from '@/store/zoomStore';
import { useSessionStore } from '@/store/sessionStore';
import { useHistoryStore } from '@/store/historyStore';
import { useDownloadsStore } from '@/store/downloadsStore';
import { usePrefsStore } from '@/store/prefsStore';
import { openAIPanel, askAboutPage } from '@/features/ai/aiActions';
import { listenToPage } from '@/features/listen/listen';
import { toast } from '@/components/overlays/Toast';
import { cn } from '@/utils/cn';

const MENU_W = 330;
const GOOGLE = {
  passwords: 'https://passwords.google.com/',
  passwordSettings: 'https://passwords.google.com/settings',
};

/**
 * Vastra's browser menu. The first panel stays intentionally familiar to a
 * Chrome user, while deeper controls live in animated drill-in panels so the
 * surface remains readable instead of becoming one very long command list.
 */
export function MoreMenu({ open, onClose, anchorRect }) {
  const shellRef = useRef(null);
  const panelRef = useRef(null);
  const [panel, setPanel] = useState('main');
  const [direction, setDirection] = useState(1);
  const [windowName, setWindowName] = useState('');

  const toggleFind = useUIStore((s) => s.toggleFindBar);
  const setRoute = useUIStore((s) => s.setSidebarRoute);
  const setProfile = useUIStore((s) => s.setProfile);
  const setTabSearch = useUIStore((s) => s.setTabSearch);
  const openSettingsSection = useUIStore((s) => s.openSettingsSection);
  const openHelpSection = useUIStore((s) => s.openHelpSection);
  const setNativeOverlay = useUIStore((s) => s.setNativeOverlay);
  const showBookmarksBar = useUIStore((s) => s.showBookmarksBar);
  const toggleBookmarksBar = useUIStore((s) => s.toggleBookmarksBar);

  const openPage = useTabStore((s) => s.openPage);
  const openWeb = useTabStore((s) => s.openWeb);
  const openNewTab = useTabStore((s) => s.openNewTab);
  const openIncognito = useTabStore((s) => s.openIncognito);
  const createGroup = useTabStore((s) => s.createGroup);
  const assignGroup = useTabStore((s) => s.assignGroup);
  const toggleGroupCollapsed = useTabStore((s) => s.toggleGroupCollapsed);
  const groups = useTabStore((s) => s.groups);
  const tab = useTabStore((s) => s.tabs.find((t) => t.id === s.activeId));
  const ws = useWorkspaceStore((s) => s.activeId);

  const toggleBookmark = useBookmarksStore((s) => s.toggle);
  const isBookmarked = useBookmarksStore((s) => (tab?.kind === 'web' ? s.bookmarks.some((b) => b.url === tab.url) : false));
  const recent = useHistoryStore((s) => s.recentlyClosed || []);
  const clearHistory = useHistoryStore((s) => s.clear);
  const clearDownloads = useDownloadsStore((s) => s.clearCompleted);
  const profile = useSessionStore((s) => s.profile);
  const user = useSessionStore((s) => s.user);

  const compactMode = usePrefsStore((s) => !!s.compactMode);
  const isWeb = tab?.kind === 'web';
  const httpUrl = isWeb && /^https?:\/\//i.test(tab?.url || '') ? tab.url : '';
  const zoomPct = useZoomStore((s) => (tab ? (s.levels[tab.id] ?? 100) : 100));
  const setZoomPct = useZoomStore((s) => s.set);

  const close = () => onClose?.();
  const openPanel = (next) => { setDirection(1); setPanel(next); };
  const goBack = () => {
    setDirection(-1);
    setPanel((current) => (current === 'nameWindow' ? 'tools' : 'main'));
  };

  useEffect(() => {
    if (!open) return undefined;
    setPanel('main');
    setDirection(1);
    setWindowName('');
    setNativeOverlay('more-menu', true);
    return () => setNativeOverlay('more-menu', false);
  }, [open, setNativeOverlay]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (panel === 'main') close();
      else goBack();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, panel]);

  useEffect(() => {
    if (!open || !isWeb || !tab) return;
    window.vastra?.zoom?.get?.(tab.id)?.then?.((value) => {
      if (typeof value === 'number') setZoomPct(tab.id, value);
    });
  }, [open, isWeb, tab?.id, setZoomPct]);

  useEffect(() => {
    if (!open) return undefined;
    const raf = requestAnimationFrame(() => {
      const target = panel === 'nameWindow'
        ? panelRef.current?.querySelector?.('input')
        : panelRef.current?.querySelector?.('[role="menuitem"]:not(:disabled)');
      target?.focus?.({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, panel]);

  const style = useMemo(() => {
    const viewportH = window.innerHeight;
    // Opened from the sidebar's bottom bar: grow upward from the button,
    // left-aligned with it.
    if (anchorRect?.placement === 'top-start') {
      const left = Math.max(8, Math.min(anchorRect.left, window.innerWidth - MENU_W - 8));
      return {
        bottom: Math.max(8, viewportH - anchorRect.top + 7),
        left,
        width: MENU_W,
        maxHeight: Math.max(280, Math.min(720, anchorRect.top - 16)),
      };
    }
    const maxHeight = Math.max(320, Math.min(720, viewportH - 16));
    const preferredTop = anchorRect ? anchorRect.bottom + 7 : 8;
    const top = Math.max(8, Math.min(preferredTop, viewportH - maxHeight - 8));
    const preferredLeft = anchorRect ? anchorRect.right - MENU_W : window.innerWidth - MENU_W - 12;
    const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - MENU_W - 8));
    return { top, left, width: MENU_W, maxHeight };
  }, [anchorRect, open]);

  if (!open) return null;

  const goPage = (page, title) => {
    setRoute(page);
    openPage(page, ws, title);
    close();
  };
  const goSettings = (section = 'general') => {
    openSettingsSection(section);
    setRoute('settings');
    openPage('settings', ws, 'Settings');
    close();
  };
  const goHelp = (section = 'about') => {
    openHelpSection(section);
    goPage('help', 'Help & About');
  };
  const goWeb = (url, title) => {
    openWeb(url, ws);
    if (title) toast.info(title);
    close();
  };

  const newWindow = async (incognito = false) => {
    const api = window.vastra?.window;
    const native = incognito
      ? (api?.newIncognitoWindow || api?.createIncognitoWindow)
      : (api?.newWindow || api?.createWindow);
    if (typeof native === 'function') {
      await native({ workspaceId: ws });
      close();
      return;
    }
    if (typeof api?.detachTab === 'function') {
      await api.detachTab({
        kind: 'page', page: incognito ? 'incognito' : 'newtab',
        title: incognito ? 'Incognito' : 'New Tab', workspaceId: ws,
        incognito,
      });
      close();
      return;
    }
    if (incognito) openIncognito(ws);
    else openNewTab(ws);
    toast.info(`Opened a new ${incognito ? 'Incognito ' : ''}tab; desktop window controls are unavailable here`);
    close();
  };

  const zoom = (action) => {
    if (!tab || !isWeb) return;
    window.vastra?.zoom?.[action]?.(tab.id);
  };
  const edit = async (action) => {
    const fn = window.vastra?.tabs?.edit || window.vastra?.tabs?.editCommand;
    if (typeof fn !== 'function' || !isWeb) {
      toast.info('This edit command needs an active web page');
      return;
    }
    await fn(tab.id, action);
    close();
  };
  const copyLink = async () => {
    if (!httpUrl) return;
    try {
      if (window.vastra?.clipboard?.writeText) await window.vastra.clipboard.writeText(httpUrl);
      else await navigator.clipboard.writeText(httpUrl);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy this link');
    }
    close();
  };
  const savePage = async () => {
    const fn = window.vastra?.tabs?.savePage || window.vastra?.tabs?.save;
    if (typeof fn !== 'function' || !isWeb) {
      toast.info('Save page is unavailable in this build');
      return;
    }
    const result = await fn(tab.id);
    if (result === true || result?.ok) toast.success('Page saved');
    else if (result?.error) toast.error(result.error);
    close();
  };
  const readerMode = async () => {
    const fn = window.vastra?.tabs?.readerMode || window.vastra?.tabs?.readerView;
    if (typeof fn !== 'function' || !isWeb) {
      toast.info('Reader mode is unavailable for this page');
      return;
    }
    const result = await fn(tab.id);
    if (result?.ok) toast.success(result.active === false ? 'Reader mode closed' : 'Reader mode opened');
    else toast.info(result?.error || 'Reader mode is unavailable for this page');
    close();
  };
  const createSiteShortcut = async (install = false) => {
    const fn = install ? window.vastra?.tabs?.installApp : window.vastra?.tabs?.createShortcut;
    if (typeof fn !== 'function' || !isWeb) {
      toast.info('Website shortcuts are unavailable in this build');
      return;
    }
    const result = await fn(tab.id);
    if (result?.ok) toast.success(install ? `${result.title} installed as a Vastra app` : 'Desktop shortcut created');
    else if (!result?.canceled) toast.error(result?.error || 'Shortcut could not be created');
    close();
  };
  const openDownloadsFolder = async () => {
    const path = await window.vastra?.prefs?.getDownloadsPath?.();
    if (path && window.vastra?.downloads?.openFolder) {
      await window.vastra.downloads.openFolder(path);
      close();
    } else toast.info('Downloads folder is unavailable here');
  };
  const clearNativeData = async (scope, message) => {
    const ok = await window.vastra?.privacy?.clearData?.(scope);
    if (ok === false) toast.error('Could not clear that browsing data');
    else toast.success(message);
  };
  const clearEverything = async () => {
    clearHistory();
    clearDownloads();
    await clearNativeData({ cookies: true, cache: true, storage: true }, 'Browsing data cleared');
    close();
  };
  const createQr = () => {
    if (!httpUrl) return;
    // Explicit user action. QuickChart receives only this URL and renders the
    // QR in a separate tab; nothing is uploaded silently.
    goWeb(`https://quickchart.io/qr?size=420&margin=2&text=${encodeURIComponent(httpUrl)}`, 'QR code opened in a new tab');
  };
  const openLens = async () => {
    const copied = isWeb && await window.vastra?.tabs?.copyVisual?.(tab.id);
    goWeb('https://lens.google.com/', copied
      ? 'Visible tab copied — paste it into Google Lens for OCR or visual search'
      : 'Google Lens opened — choose an image to search');
  };
  const nameWindow = async () => {
    const name = windowName.trim();
    if (!name) return;
    const fn = window.vastra?.window?.setTitle || window.vastra?.window?.nameWindow;
    if (typeof fn === 'function') await fn(name);
    else document.title = `${name} — Vastra`;
    toast.success(`Window named “${name}”`);
    close();
  };
  const showTaskManager = () => goPage('task-manager', 'Task Manager');

  const panels = {
    main: (
      <>
        <Section>
          <Item icon={Plus} label="New tab" hint="Ctrl+T" onClick={() => { openNewTab(ws); close(); }} />
          <Item icon={AppWindow} label="New window" hint="Ctrl+N" onClick={() => newWindow(false)} />
          <Item icon={VenetianMask} label="New Incognito window" hint="Ctrl+Shift+N" onClick={() => newWindow(true)} />
        </Section>
        <Divider />
        <Section>
          <ProfileItem
            profile={profile}
            signedIn={!!user}
            onClick={() => { setProfile(true, 'toolbar'); close(); }}
          />
        </Section>
        <Divider />
        <Section>
          <Item icon={KeyRound} label="Passwords and autofill" submenu onClick={() => openPanel('passwords')} />
          <Item icon={HistoryIcon} label="History" submenu onClick={() => openPanel('history')} />
          <Item icon={Download} label="Downloads" hint="Ctrl+J" submenu onClick={() => openPanel('downloads')} />
          <Item icon={Bookmark} label="Bookmarks and lists" submenu onClick={() => openPanel('bookmarks')} />
          <Item icon={Layers3} label="Tab groups" submenu onClick={() => openPanel('groups')} />
          <Item icon={Puzzle} label="Extensions" submenu onClick={() => openPanel('extensions')} />
          <Item icon={Trash2} label="Delete browsing data…" hint="Ctrl+Shift+Del" submenu onClick={() => openPanel('clearData')} />
        </Section>
        <Divider />
        <Section>
          <ZoomRow
            value={zoomPct}
            disabled={!isWeb}
            onOut={() => zoom('out')}
            onReset={() => zoom('reset')}
            onIn={() => zoom('in')}
            onFullscreen={() => { window.vastra?.window?.toggleFullscreen?.(); close(); }}
          />
          <Item icon={WandSparkles} label="Ask AI (AI Place)" detail="ChatGPT, Gemini, Claude and more beside the page" hint="Alt+A" onClick={() => { close(); openAIPanel(); }} />
          <Item icon={BookOpen} label="Summarise this page with AI" hint="Alt+S" disabled={!isWeb} onClick={() => { close(); askAboutPage('summarize'); }} />
          <Item icon={Layers3} label="Compare AI answers" hint="Alt+C" onClick={() => { close(); useUIStore.getState().openCompare(''); }} />
          <Item icon={BookOpen} label="Listen to this page" hint="Alt+R" disabled={!isWeb} onClick={() => { close(); listenToPage(); }} />
          <Item icon={Tags} label="Notes beside this page" hint="Alt+N" onClick={() => { close(); useUIStore.getState().toggleSidePanel('notes'); }} />
          <Item icon={Code2} label="Code space" onClick={() => goPage('code', 'Code space')} />
          <Item
            icon={PanelTopOpen}
            label="Compact mode"
            detail="Hide the sidebar and toolbar until you touch an edge"
            hint="Ctrl+Alt+C"
            checked={compactMode}
            onClick={() => { usePrefsStore.getState().setKey('compactMode', !compactMode); close(); }}
          />
        </Section>
        <Divider />
        <Section>
          <Item icon={Printer} label="Print…" hint="Ctrl+P" disabled={!isWeb} onClick={() => { window.vastra?.tabs?.print?.(tab.id); close(); }} />
          <Item icon={ScanSearch} label="Search this tab with Google Lens" disabled={!isWeb} onClick={openLens} />
          <Item icon={Languages} label="Translate…" disabled={!httpUrl} onClick={() => goWeb(`https://translate.google.com/translate?sl=auto&tl=en&u=${encodeURIComponent(httpUrl)}`)} />
          <Item icon={Scissors} label="Find and edit" submenu onClick={() => openPanel('edit')} />
          <Item icon={Share2} label="Cast, save and share" submenu onClick={() => openPanel('share')} />
          <Item icon={WandSparkles} label="More tools" submenu onClick={() => openPanel('tools')} />
        </Section>
        <Divider />
        <Section>
          <Item icon={BadgeHelp} label="Help" submenu onClick={() => openPanel('help')} />
          <Item icon={SettingsIcon} label="Settings" onClick={() => goSettings('general')} />
          <Item icon={LogOut} label="Exit" onClick={() => { (window.vastra?.window?.exit || window.vastra?.window?.close)?.(); close(); }} />
        </Section>
      </>
    ),

    passwords: (
      <Subpanel title="Passwords and autofill" subtitle="Protected locally with your Windows account." onBack={goBack}>
        <Section label="Vastra encrypted vault">
          <Item icon={KeyRound} label="Password Manager" detail="Saved passwords and one-click autofill" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={LockKeyhole} label="Passkeys" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={CreditCard} label="Payment methods" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={MapPin} label="Addresses and autofill" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={ShieldCheck} label="Security check" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={FolderDown} label="Import or export passwords" onClick={() => goPage('passwords', 'Passwords & autofill')} />
        </Section>
        <Divider />
        <Section label="Google account">
          <Item icon={Globe2} label="Google Password Manager" external onClick={() => goWeb(GOOGLE.passwords)} />
          <Item icon={SettingsIcon} label="Privacy and security settings" onClick={() => goSettings('privacy')} />
        </Section>
      </Subpanel>
    ),

    history: (
      <Subpanel title="History" subtitle="Continue where you left off." onBack={goBack}>
        <Section>
          <Item icon={HistoryIcon} label="Full browsing history" hint="Ctrl+H" onClick={() => goPage('history', 'History')} />
          <Item icon={PanelTopOpen} label="Open tabs" onClick={() => goPage('tabs', 'Tabs')} />
        </Section>
        {recent.length > 0 && <Divider />}
        {recent.length > 0 && (
          <Section label="Recently closed">
            {recent.slice(0, 4).map((entry) => (
              <Item
                key={entry.id || entry.url}
                icon={Clock3}
                label={entry.title || entry.url}
                detail={safeHost(entry.url)}
                onClick={() => goWeb(entry.url)}
              />
            ))}
          </Section>
        )}
        <Divider />
        <Section>
          <Item icon={RotateCcw} label="Restore last closed tab" hint="Ctrl+Shift+T" disabled={!recent.length} onClick={() => {
            const latest = useHistoryStore.getState().popRecentlyClosed?.() || recent[0];
            if (latest?.url) openWeb(latest.url, ws);
            close();
          }} />
        </Section>
      </Subpanel>
    ),

    downloads: (
      <Subpanel title="Downloads" subtitle="Files and transfer history." onBack={goBack}>
        <Section>
          <Item icon={Download} label="Current downloads" hint="Ctrl+J" onClick={() => goPage('downloads', 'Downloads')} />
          <Item icon={List} label="Download history" onClick={() => goPage('downloads', 'Downloads')} />
          <Item icon={FolderOpen} label="Open Downloads folder" onClick={openDownloadsFolder} />
        </Section>
        <Divider />
        <Section>
          <Item icon={Eraser} label="Clear completed downloads" onClick={() => { clearDownloads(); toast.success('Download history cleared'); close(); }} />
          <Item icon={SettingsIcon} label="Download settings" onClick={() => goSettings('downloads')} />
        </Section>
      </Subpanel>
    ),

    bookmarks: (
      <Subpanel title="Bookmarks and lists" subtitle="Save pages for later." onBack={goBack}>
        <Section>
          <Item icon={Bookmark} label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'} hint="Ctrl+D" disabled={!isWeb} onClick={() => { toggleBookmark({ url: tab.url, title: tab.title, favicon: tab.favicon }); toast.success(isBookmarked ? 'Bookmark removed' : 'Page bookmarked'); close(); }} />
          <Item icon={ListTree} label="Bookmark manager" onClick={() => goPage('bookmarks', 'Bookmarks')} />
          <Item icon={BookOpen} label="Reading list" onClick={() => goPage('bookmarks', 'Bookmarks')} />
          <Item icon={FolderHeart} label="Mobile and saved lists" onClick={() => goPage('bookmarks', 'Bookmarks')} />
        </Section>
        <Divider />
        <Section>
          <Item icon={Check} label="Show bookmarks bar" checked={showBookmarksBar} onClick={() => toggleBookmarksBar()} keepOpen />
          <Item icon={FolderDown} label="Import or export bookmarks" onClick={() => goSettings('sync')} />
        </Section>
      </Subpanel>
    ),

    groups: (
      <Subpanel title="Tab groups" subtitle="Keep projects together." onBack={goBack}>
        <Section>
          <Item icon={Plus} label="Create group from this tab" disabled={!tab} onClick={() => { createGroup(tab.id); toast.success('Tab group created'); close(); }} />
          <Item icon={Layers3} label="Manage groups" onClick={() => goPage('tabs', 'Tabs')} />
        </Section>
        {groups.length > 0 && <Divider />}
        {groups.length > 0 && (
          <Section label="Move active tab to">
            {groups.map((group) => (
              <Item
                key={group.id}
                icon={Tags}
                iconStyle={{ color: group.color }}
                label={group.name}
                checked={tab?.groupId === group.id}
                onClick={() => { assignGroup(tab.id, group.id); toast.success(`Moved to ${group.name}`); close(); }}
              />
            ))}
            <Item icon={Eraser} label="Remove from group" disabled={!tab?.groupId} onClick={() => { assignGroup(tab.id, null); close(); }} />
          </Section>
        )}
        {groups.length > 0 && <Divider />}
        {groups.length > 0 && (
          <Section label="Collapse or expand">
            {groups.map((group) => (
              <Item
                key={`visibility-${group.id}`}
                icon={Layers3}
                iconStyle={{ color: group.color }}
                label={group.name}
                detail={group.collapsed ? 'Collapsed' : 'Expanded'}
                checked={!!group.collapsed}
                onClick={() => { toggleGroupCollapsed(group.id); }}
                keepOpen
              />
            ))}
          </Section>
        )}
        <Divider />
        <Section>
          <Item icon={Palette} label="Rename, color and collapse groups" detail="Manage groups" onClick={() => goPage('tabs', 'Tabs')} />
        </Section>
      </Subpanel>
    ),

    extensions: (
      <Subpanel title="Extensions" subtitle="Add trusted Chromium extensions." onBack={goBack}>
        <Section>
          <Item icon={Puzzle} label="Installed extensions" onClick={() => goPage('extensions', 'Extensions')} />
          <Item icon={SettingsIcon} label="Manage extensions" onClick={() => goPage('extensions', 'Extensions')} />
          <Item icon={Globe2} label="Chrome Web Store" external onClick={() => goWeb('https://chromewebstore.google.com/')} />
        </Section>
        <Divider />
        <Section>
          <Item icon={PackageOpen} label="Load unpacked extension" disabled={!window.vastra?.extensions?.loadUnpacked} onClick={async () => {
            const result = await window.vastra.extensions.loadUnpacked();
            if (result?.ok) toast.success(`${result.extension?.name || 'Extension'} loaded`);
            else if (!result?.canceled) toast.error(result?.error || 'Extension could not be loaded');
            close();
          }} />
          <Item icon={RotateCcw} label="Check for extension updates" disabled={!window.vastra?.extensions?.updateAll} onClick={async () => {
            const result = await window.vastra.extensions.updateAll();
            if (result?.failed) toast.error(`${result.failed} extension updates failed`);
            else toast.success(result?.updated ? `${result.updated} extensions updated` : 'Extensions are up to date');
            close();
          }} />
        </Section>
      </Subpanel>
    ),

    clearData: (
      <Subpanel title="Delete browsing data" subtitle="Choose one category, or clear everything below." onBack={goBack}>
        <Section>
          <Item icon={HistoryIcon} label="Browsing history" onClick={() => { clearHistory(); toast.success('Browsing history cleared'); close(); }} />
          <Item icon={Cookie} label="Cookies and site data" onClick={async () => { await clearNativeData({ cookies: true, storage: true }, 'Cookies and site data cleared'); close(); }} />
          <Item icon={HardDrive} label="Cached images and files" onClick={async () => { await clearNativeData({ cache: true }, 'Cache cleared'); close(); }} />
          <Item icon={Download} label="Download history" onClick={() => { clearDownloads(); toast.success('Download history cleared'); close(); }} />
          <Item icon={Database} label="Site settings and local storage" onClick={async () => { await clearNativeData({ storage: true }, 'Site storage cleared'); close(); }} />
        </Section>
        <Divider />
        <div className="px-3 py-2 text-[10.5px] leading-relaxed text-ink-soft">
          Vastra's OS-encrypted vault and your separate Google account are not erased by clearing browsing data.
        </div>
        <Section>
          <Item icon={KeyRound} label="Manage stored passwords and autofill" onClick={() => goPage('passwords', 'Passwords & autofill')} />
          <Item icon={Globe2} label="Manage Google Password Manager" external onClick={() => goWeb(GOOGLE.passwordSettings)} />
        </Section>
        <Divider />
        <div className="p-2">
          <button
            type="button"
            onClick={clearEverything}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-3 py-2.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-rose-600 active:scale-[0.985]"
          >
            <Trash2 size={14} /> Clear all browsing data now
          </button>
        </div>
      </Subpanel>
    ),

    edit: (
      <Subpanel title="Find and edit" subtitle="Commands apply to the active page." onBack={goBack}>
        <Section>
          <Item icon={SearchIcon} label="Find in page" hint="Ctrl+F" disabled={!isWeb} onClick={() => { toggleFind(); close(); }} />
        </Section>
        <Divider />
        <Section>
          <Item icon={Scissors} label="Cut" hint="Ctrl+X" disabled={!isWeb} onClick={() => edit('cut')} />
          <Item icon={Copy} label="Copy" hint="Ctrl+C" disabled={!isWeb} onClick={() => edit('copy')} />
          <Item icon={ClipboardPaste} label="Paste" hint="Ctrl+V" disabled={!isWeb} onClick={() => edit('paste')} />
          <Item icon={TextSelect} label="Select all" hint="Ctrl+A" disabled={!isWeb} onClick={() => edit('selectAll')} />
        </Section>
      </Subpanel>
    ),

    share: (
      <Subpanel title="Cast, save and share" subtitle="Page actions are always explicit." onBack={goBack}>
        <Section label="Cast">
          <Item
            icon={Cast}
            label="Cast current tab"
            badge={window.vastra?.tabs?.cast ? undefined : 'Unavailable'}
            disabled={!isWeb || !window.vastra?.tabs?.cast}
            onClick={() => { window.vastra.tabs.cast(tab.id, 'tab'); close(); }}
          />
          <Item icon={MonitorCog} label="Cast entire screen" badge="Unavailable" disabled />
          <Item icon={CircleGauge} label="Cast media" badge="Unavailable" disabled />
        </Section>
        <Divider />
        <Section label="Save">
          <Item icon={Save} label="Save page as…" hint="Ctrl+S" disabled={!isWeb} onClick={savePage} />
          <Item icon={AppWindow} label="Install page as app" disabled={!isWeb || !window.vastra?.tabs?.installApp} onClick={() => createSiteShortcut(true)} />
          <Item icon={PanelTopOpen} label="Create shortcut" disabled={!isWeb || !window.vastra?.tabs?.createShortcut} onClick={() => createSiteShortcut(false)} />
        </Section>
        <Divider />
        <Section label="Share">
          <Item icon={Copy} label="Copy link" disabled={!httpUrl} onClick={copyLink} />
          <Item icon={QrCode} label="Create QR code via QuickChart" external disabled={!httpUrl} onClick={createQr} />
        </Section>
      </Subpanel>
    ),

    tools: (
      <Subpanel title="More tools" subtitle="Power tools for this window and page." onBack={goBack}>
        <Section>
          <Item icon={SearchIcon} label="Tab search" hint="Ctrl+Shift+A" onClick={() => { setTabSearch(true); close(); }} />
          <Item icon={Tags} label="Name window" submenu onClick={() => openPanel('nameWindow')} />
          <Item icon={Palette} label="Themes and colors" onClick={() => goSettings('themes')} />
          <Item icon={BookOpen} label="Reading mode" disabled={!isWeb} onClick={readerMode} />
        </Section>
        <Divider />
        <Section>
          <Item icon={Gauge} label="Performance" onClick={() => goSettings('performance')} />
          <Item icon={MonitorCog} label="Task Manager" onClick={showTaskManager} />
          <Item icon={Code2} label="Developer tools" hint="Ctrl+Shift+I" disabled={!isWeb} onClick={() => { window.vastra?.tabs?.toggleDevTools?.(tab.id); close(); }} />
        </Section>
      </Subpanel>
    ),

    nameWindow: (
      <Subpanel title="Name this window" subtitle="Make busy projects easier to recognize." onBack={goBack}>
        <form
          className="p-3"
          onSubmit={(event) => { event.preventDefault(); nameWindow(); }}
        >
          <label className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-soft" htmlFor="vastra-window-name">Window name</label>
          <input
            id="vastra-window-name"
            value={windowName}
            onChange={(event) => setWindowName(event.target.value.slice(0, 80))}
            placeholder="e.g. Research, Finance, Study"
            autoFocus
            className="mt-2 h-10 w-full rounded-xl border border-border bg-card px-3 text-[12.5px] text-ink outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/10"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={goBack} className="rounded-lg px-3 py-2 text-[11.5px] text-ink-soft hover:bg-muted hover:text-ink">Cancel</button>
            <button type="submit" disabled={!windowName.trim()} className="rounded-lg bg-accent px-3 py-2 text-[11.5px] font-semibold text-accent-fg shadow-sm transition hover:brightness-105 disabled:opacity-40">Save name</button>
          </div>
        </form>
      </Subpanel>
    ),

    help: (
      <Subpanel title="Help" subtitle="Learn, troubleshoot, and share feedback." onBack={goBack}>
        <Section>
          <Item icon={Info} label="About Vastra" onClick={() => goHelp('about')} />
          <Item icon={WandSparkles} label="What's new" onClick={() => goHelp('new')} />
          <Item icon={BookOpen} label="Help Center and documentation" onClick={() => goHelp('docs')} />
          <Item icon={MessageSquareWarning} label="Report an issue" hint="Alt+Shift+I" onClick={() => goHelp('report')} />
        </Section>
        <Divider />
        <Section>
          <Item icon={SettingsIcon} label="Troubleshooting and logs" onClick={() => goHelp('troubleshoot')} />
        </Section>
      </Subpanel>
    ),
  };

  // Portal to <body>: menus opened from the sidebar must not be trapped
  // under the page in the sidebar's stacking context.
  return createPortal(
    <>
      <div className="fixed inset-0 z-[90] bg-transparent" onPointerDown={close} aria-hidden="true" />
      <motion.div
        ref={shellRef}
        role="dialog"
        aria-label="Vastra browser menu"
        aria-modal="true"
        initial={{ opacity: 0, scale: 0.965, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.975, y: -4 }}
        transition={{ type: 'spring', stiffness: 470, damping: 34, mass: 0.75 }}
        style={style}
        className="fixed z-[100] overflow-hidden rounded-2xl border border-border/90 bg-elevated shadow-[0_22px_70px_rgba(0,0,0,0.24),0_3px_10px_rgba(0,0,0,0.12)]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="relative overflow-hidden" style={{ maxHeight: style.maxHeight }}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={panel}
              ref={panelRef}
              role="menu"
              aria-label={panel === 'main' ? 'Browser actions' : panel}
              custom={direction}
              variants={panelMotion}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="max-h-[inherit] overflow-y-auto overscroll-contain p-1.5"
              onKeyDown={(event) => handleMenuKeys(event, panelRef, panel === 'main' ? close : goBack)}
            >
              {panels[panel] || panels.main}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </>
  , document.body);
}

const panelMotion = {
  enter: (direction) => ({ opacity: 0, x: direction > 0 ? 20 : -20, scale: 0.99 }),
  center: { opacity: 1, x: 0, scale: 1 },
  exit: (direction) => ({ opacity: 0, x: direction > 0 ? -16 : 16, scale: 0.99 }),
};

function handleMenuKeys(event, panelRef, closeOrBack) {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const items = Array.from(panelRef.current?.querySelectorAll?.('[role="menuitem"]:not(:disabled)') || []);
  if (!items.length) return;
  const index = items.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    let next = 0;
    if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  } else if (event.key === 'ArrowRight' && document.activeElement?.dataset?.submenu === 'true') {
    event.preventDefault();
    document.activeElement.click();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    closeOrBack();
  } else if (event.key === 'Tab') {
    event.preventDefault();
    const delta = event.shiftKey ? -1 : 1;
    items[(index + delta + items.length) % items.length]?.focus();
  }
}

function Subpanel({ title, subtitle, onBack, children }) {
  return (
    <div>
      <div className="sticky -top-1.5 z-10 flex items-start gap-2 border-b border-border/70 bg-elevated/95 px-1.5 pb-2.5 pt-2 backdrop-blur-xl">
        <button
          type="button"
          role="menuitem"
          onClick={onBack}
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-soft transition hover:bg-muted hover:text-ink active:scale-95"
          aria-label="Back to browser menu"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="min-w-0 pt-0.5">
          <div className="text-[13px] font-semibold text-ink">{title}</div>
          {subtitle && <div className="mt-0.5 text-[10.5px] leading-snug text-ink-soft">{subtitle}</div>}
        </div>
      </div>
      <div className="pt-1">{children}</div>
    </div>
  );
}

function Section({ children, label }) {
  return (
    <div className="py-1">
      {label && <div className="px-2.5 pb-1 pt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft/75">{label}</div>}
      {children}
    </div>
  );
}

function Divider() {
  return <div className="mx-1.5 h-px bg-border/75" role="separator" />;
}

function Item({
  icon: Icon, label, detail, hint, badge, checked, submenu, external,
  iconStyle, onClick, disabled = false, keepOpen = false,
}) {
  return (
    <button
      type="button"
      role="menuitem"
      data-submenu={submenu ? 'true' : undefined}
      aria-haspopup={submenu ? 'menu' : undefined}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
        if (keepOpen) event.currentTarget.focus();
      }}
      className={cn(
        'group relative flex min-h-8 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[12px] text-ink-soft outline-none transition duration-150',
        'hover:bg-muted/80 hover:text-ink focus-visible:bg-muted/80 focus-visible:text-ink focus-visible:outline-none active:scale-[0.992]',
        disabled && 'cursor-default opacity-55 hover:bg-transparent hover:text-ink-soft active:scale-100',
      )}
    >
      <span className="grid h-5 w-5 shrink-0 place-items-center text-ink-soft transition-colors group-hover:text-ink group-focus-visible:text-ink">
        <Icon size={14.5} strokeWidth={1.8} style={iconStyle} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate leading-[1.15rem]">{label}</span>
        {detail && <span className="block truncate text-[9.5px] leading-3.5 text-ink-soft/70">{detail}</span>}
      </span>
      {checked && <Check size={13} className="shrink-0 text-accent" strokeWidth={2.4} />}
      {badge && <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[8.5px] font-medium text-ink-soft">{badge}</span>}
      {hint && <span className="shrink-0 text-[9.5px] tabular-nums text-ink-soft/65">{hint}</span>}
      {external && <ExternalLink size={11} className="shrink-0 text-ink-soft/55" />}
      {submenu && <ChevronRight size={13} className="shrink-0 text-ink-soft/65 transition-transform group-hover:translate-x-0.5" />}
    </button>
  );
}

function ProfileItem({ profile, signedIn, onClick }) {
  const name = profile?.name || 'Guest';
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="group flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 text-left text-ink outline-none transition hover:border-border/70 hover:bg-muted/70 focus-visible:border-accent/30 focus-visible:bg-muted/70"
    >
      <span className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-[rgb(var(--accent))]/75 text-[11px] font-semibold text-accent-fg shadow-sm">
        {profile?.avatar ? <img src={profile.avatar} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
        <span className={cn('absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-elevated', signedIn ? 'bg-emerald-500' : 'bg-amber-400')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold">{name}</span>
        <span className="block truncate text-[9.5px] text-ink-soft">{signedIn ? (profile?.email || 'Signed in') : 'Sign in and manage your profile'}</span>
      </span>
      <span className={cn('rounded-full px-2 py-0.5 text-[8.5px] font-semibold', signedIn ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400' : 'bg-accent-soft text-accent')}>{signedIn ? 'Synced' : 'Guest'}</span>
      <ChevronRight size={13} className="text-ink-soft transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

function ZoomRow({ value, disabled, onOut, onReset, onIn, onFullscreen }) {
  return (
    <div className="flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 py-1" role="group" aria-label="Zoom controls">
      <span className="flex min-w-0 flex-1 items-center gap-2.5 text-[12px] text-ink-soft">
        <SearchIcon size={14.5} className="shrink-0" /> Zoom
      </span>
      <MiniButton icon={Minus} label="Zoom out" onClick={onOut} disabled={disabled} />
      <button
        type="button"
        role="menuitem"
        onClick={onReset}
        disabled={disabled}
        className="h-7 min-w-[48px] rounded-lg px-1.5 text-center text-[10.5px] font-semibold tabular-nums text-ink transition hover:bg-muted focus-visible:bg-muted disabled:opacity-40"
        title="Reset zoom"
      >
        {value}%
      </button>
      <MiniButton icon={Plus} label="Zoom in" onClick={onIn} disabled={disabled} />
      <div className="mx-0.5 h-5 w-px bg-border" />
      <MiniButton icon={Maximize2} label="Toggle full screen" onClick={onFullscreen} />
    </div>
  );
}

function MiniButton({ icon: Icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid h-7 w-7 place-items-center rounded-lg text-ink-soft transition hover:bg-muted hover:text-ink focus-visible:bg-muted focus-visible:text-ink disabled:opacity-40"
    >
      <Icon size={13} />
    </button>
  );
}

function safeHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return url || ''; }
}
