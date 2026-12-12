import { useTabStore } from '@/store/tabStore';
import { useUIStore } from '@/store/uiStore';
import { usePrefsStore } from '@/store/prefsStore';
import { useThemeStore } from '@/store/themeStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { toast } from '@/components/overlays/Toast';
import { PHOTO_THEMES, SOLID_THEMES, SIGNATURE_THEMES } from '@/features/theme/themes';
import { openAIPanel, askAboutPage } from '@/features/ai/aiActions';
import { listenToPage } from '@/features/listen/listen';
import { AI_PROVIDERS } from '@/features/ai/aiProviders';

// Every action in Vastra, for the VS Code-style command palette
// (Ctrl+Shift+P). { id, label, category, shortcut?, keywords?, run }.
export function getCommands() {
  const tabs = useTabStore.getState();
  const ui = useUIStore.getState();
  const prefs = usePrefsStore.getState();
  const theme = useThemeStore.getState();
  const ws = useWorkspaceStore.getState().activeId;
  const active = tabs.tabs.find((t) => t.id === tabs.activeId);
  const isWeb = active?.kind === 'web';
  const page = (p, title) => () => tabs.openPage(p, ws, title);
  const settings = (section) => () => { ui.openSettingsSection(section); tabs.openPage('settings', ws, 'Settings'); };
  const needWeb = (fn) => () => { if (!isWeb) { toast.info('Open a web page first.'); return; } fn(); };

  const list = [
    // Tabs & windows
    { id: 'tab.new', label: 'New tab', category: 'Tabs', shortcut: 'Ctrl+T', run: () => tabs.openNewTab(ws) },
    { id: 'tab.close', label: 'Close tab', category: 'Tabs', shortcut: 'Ctrl+W', run: () => active && tabs.close(active.id) },
    { id: 'tab.reopen', label: 'Reopen closed tab', category: 'Tabs', shortcut: 'Ctrl+Shift+T', run: () => tabs.reopenLastClosed() },
    { id: 'tab.pin', label: active?.pinned ? 'Unpin tab' : 'Pin tab', category: 'Tabs', run: () => active && tabs.pin(active.id) },
    { id: 'tab.duplicate', label: 'Duplicate tab', category: 'Tabs', run: () => active && (isWeb ? tabs.openWeb(active.url, ws) : tabs.openPage(active.page, ws)) },
    { id: 'tab.sleep', label: 'Put other tabs to sleep', category: 'Tabs', keywords: 'memory', run: () => { tabs.tabs.forEach((t) => t.id !== active?.id && tabs.sleepTab(t.id)); toast.success('Other tabs are asleep'); } },
    { id: 'tab.search', label: 'Search open tabs', category: 'Tabs', shortcut: 'Ctrl+Shift+A', run: () => ui.setTabSearch(true) },
    { id: 'tab.layout', label: 'Switch tabs between top and side', category: 'Tabs', shortcut: 'Ctrl+Shift+E', run: () => prefs.toggleTabsPosition() },
    { id: 'win.new', label: 'New window', category: 'Window', shortcut: 'Ctrl+N', run: () => window.vastra?.window?.newWindow?.() },
    { id: 'win.incognito', label: 'New Incognito window', category: 'Window', shortcut: 'Ctrl+Shift+N', run: () => window.vastra?.window?.newIncognitoWindow?.({ workspaceId: ws }) || tabs.openIncognito(ws) },
    { id: 'win.fullscreen', label: 'Toggle full screen', category: 'Window', shortcut: 'F11', run: () => window.vastra?.window?.toggleFullscreen?.() },
    { id: 'view.compact', label: prefs.compactMode ? 'Turn off compact mode' : 'Turn on compact mode', category: 'View', shortcut: 'Ctrl+Alt+C', run: () => prefs.setKey('compactMode', !prefs.compactMode) },
    { id: 'view.sidebar', label: 'Collapse or expand sidebar', category: 'View', shortcut: 'Ctrl+B', run: () => ui.toggleSidebar() },
    { id: 'view.bookmarks', label: 'Show or hide bookmarks bar', category: 'View', run: () => ui.toggleBookmarksBar() },
    { id: 'view.split.close', label: 'Close split view', category: 'View', run: () => tabs.clearSplit() },
    // Page
    { id: 'page.find', label: 'Find in page', category: 'Page', shortcut: 'Ctrl+F', run: needWeb(() => ui.toggleFindBar()) },
    { id: 'page.reload', label: 'Reload page', category: 'Page', shortcut: 'Ctrl+R', run: needWeb(() => window.vastra?.tabs?.reload?.(active.id)) },
    { id: 'page.reader', label: 'Reading mode', category: 'Page', run: needWeb(() => window.vastra?.tabs?.readerMode?.(active.id)) },
    { id: 'page.listen', label: 'Listen to this page', category: 'Page', shortcut: 'Alt+R', keywords: 'read aloud tts speech', run: () => listenToPage() },
    { id: 'page.pip', label: 'Picture in picture', category: 'Page', keywords: 'video pip', run: needWeb(() => window.vastra?.tabs?.pictureInPicture?.(active.id)) },
    { id: 'page.notes', label: 'Notes beside this page', category: 'Page', shortcut: 'Alt+N', run: () => ui.toggleSidePanel('notes') },
    { id: 'page.print', label: 'Print', category: 'Page', shortcut: 'Ctrl+P', run: needWeb(() => window.vastra?.tabs?.print?.(active.id)) },
    // AI
    { id: 'ai.open', label: 'Open AI Place', category: 'AI', shortcut: 'Alt+A', run: () => openAIPanel() },
    { id: 'ai.summarise', label: 'Summarise this page', category: 'AI', shortcut: 'Alt+S', run: () => askAboutPage('summarize') },
    { id: 'ai.explain', label: 'Explain this page simply', category: 'AI', shortcut: 'Alt+E', run: () => askAboutPage('explain') },
    { id: 'ai.keypoints', label: 'Key points of this page', category: 'AI', shortcut: 'Alt+K', run: () => askAboutPage('keypoints') },
    { id: 'ai.compare', label: 'Compare AI answers', category: 'AI', shortcut: 'Alt+C', run: () => ui.openCompare('') },
    ...AI_PROVIDERS.map((p, i) => ({ id: `ai.p.${p.id}`, label: `Open ${p.name} in AI Place`, category: 'AI', shortcut: `Alt+${i + 1}`, run: () => openAIPanel(p.id) })),
    { id: 'ai.helix', label: 'Open Helix', category: 'AI', run: () => ui.setHelixPanel(true) },
    // Developer
    { id: 'dev.panel', label: 'Developer tools panel', category: 'Developer', run: () => { if (!prefs.devMode) prefs.setKey('devMode', true); ui.toggleSidePanel('dev'); } },
    { id: 'dev.code', label: 'Open Code space', category: 'Developer', keywords: 'html css js editor playground', run: page('code', 'Code space') },
    { id: 'dev.devtools', label: 'Toggle DevTools', category: 'Developer', shortcut: 'Ctrl+Shift+I', run: needWeb(() => window.vastra?.tabs?.toggleDevTools?.(active.id)) },
    { id: 'dev.ruler', label: 'Ruler', category: 'Developer', keywords: 'measure pixels', run: needWeb(() => window.vastra?.tabs?.toggleRuler?.(active.id)) },
    { id: 'dev.screenshot', label: 'Full-page screenshot', category: 'Developer', run: needWeb(async () => { const r = await window.vastra?.tabs?.fullScreenshot?.(active.id); if (r?.ok) toast.success('Saved to Downloads', { action: { label: 'Show', onClick: () => window.vastra?.files?.show?.(r.path) } }); else toast.error(r?.error || 'Screenshot failed'); }) },
    { id: 'dev.mode', label: prefs.devMode ? 'Turn off developer mode' : 'Turn on developer mode', category: 'Developer', run: () => prefs.setKey('devMode', !prefs.devMode) },
    // Pages
    { id: 'go.home', label: 'Go to Home', category: 'Go to', run: page('home', 'Home') },
    { id: 'go.history', label: 'History', category: 'Go to', shortcut: 'Ctrl+H', run: page('history', 'History') },
    { id: 'go.downloads', label: 'Downloads', category: 'Go to', shortcut: 'Ctrl+J', run: page('downloads', 'Downloads') },
    { id: 'go.bookmarks', label: 'Bookmarks', category: 'Go to', shortcut: 'Ctrl+Shift+O', run: page('bookmarks', 'Bookmarks') },
    { id: 'go.notes', label: 'All notes', category: 'Go to', run: page('notes', 'Notes') },
    { id: 'go.extensions', label: 'Extensions', category: 'Go to', run: page('extensions', 'Extensions') },
    { id: 'go.passwords', label: 'Passwords', category: 'Go to', run: page('passwords', 'Passwords') },
    { id: 'go.workspaces', label: 'Spaces', category: 'Go to', run: page('workspaces', 'Workspaces') },
    { id: 'go.settings', label: 'Settings', category: 'Go to', run: settings('general') },
    { id: 'go.themes', label: 'Themes', category: 'Go to', run: settings('themes') },
    { id: 'go.whatsnew', label: "What's new", category: 'Go to', run: () => ui.openWhatsNew() },
    // Home
    ...['classic', 'split', 'minimal'].map((l) => ({ id: `home.${l}`, label: `Home layout: ${l[0].toUpperCase()}${l.slice(1)}`, category: 'Home', run: () => prefs.setKey('homeLayout', l) })),
    { id: 'home.discover', label: prefs.discoverEnabled === false ? 'Show Discover stories on Home' : 'Hide Discover stories on Home', category: 'Home', run: () => prefs.setKey('discoverEnabled', prefs.discoverEnabled === false) },
    // Themes
    ...[...SIGNATURE_THEMES, ...PHOTO_THEMES, ...SOLID_THEMES, ...(theme.customThemes || [])].map((t) => ({ id: `theme.${t.id}`, label: `Theme: ${t.name}`, category: 'Themes', run: () => theme.setTheme(t.id) })),
  ];
  return list;
}

// VS Code-style fuzzy match: every query character must appear in order;
// matches at word starts and consecutive runs score higher.
export function fuzzyScore(query, text) {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const t = text.toLowerCase();
  if (!q) return 1;
  const isStart = (i) => i === 0 || /[\s:/>-]/.test(t[i - 1]);
  let ti = 0; let score = 0; let prev = -2;
  for (const ch of q) {
    // Prefer the next occurrence that starts a word (VS Code style), else
    // the nearest one.
    let found = -1;
    for (let i = ti; i < t.length; i += 1) {
      if (t[i] === ch && isStart(i)) { found = i; break; }
    }
    const near = t.indexOf(ch, ti);
    if (near === -1) return 0;
    if (found === -1 || (near === prev + 1)) found = near;
    score += 1 + (isStart(found) ? 6 : 0) + (found === prev + 1 ? 3 : 0) - Math.min(4, (found - ti) * 0.05);
    prev = found;
    ti = found + 1;
  }
  if (t.startsWith(query.toLowerCase())) score += 12;
  if (t.includes(query.toLowerCase())) score += 6;
  return score;
}

export function searchCommands(query, commands = getCommands()) {
  const q = query.trim();
  if (!q) return commands;
  return commands
    .map((c) => ({ c, s: Math.max(fuzzyScore(q, c.label), fuzzyScore(q, `${c.category} ${c.label} ${c.keywords || ''}`) * 0.8) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
}
