// Release notes shown inside Vastra (the What's new sheet after an update,
// and Help → What's new). Newest first. The website changelog lists every
// release; this is just what's in the version you're running.
export const RELEASES = [
  {
    version: '1.16',
    title: 'Vice: a neon sunset theme',
    date: 'November 2026',
    items: [
      { tag: 'new', text: 'Vice, Vastra’s first signature theme, inspired by Vice City: a dusk-purple window, a hot-pink to sunset-orange accent, poster headings and a neon script for your name. Settings → Themes → Signature.' },
      { tag: 'new', text: 'Home and New Tab get a sunset over the bay: a striped retro sun, art-deco hotels, shimmering water and swaying palms.' },
      { tag: 'new', text: 'Make it yours: four moods (Sunset, Night Drive, Ocean Drive, Beach Day), four neon colors, glow strength, and switches for retro fonts, motion, skyline and scanlines.' },
    ],
  },
  {
    version: '1.15',
    title: 'Themes, AI Place and a calmer sidebar',
    date: 'November 2026',
    items: [
      { tag: 'new', text: 'Your sidebar apps are yours: hover a tile for the pencil to change, move or remove it, or click a + slot to add any site (up to six).' },
      { tag: 'improved', text: 'Spaces live in one tidy pill at the bottom of the sidebar. Click it to see every space, or scroll over it to switch.' },
      { tag: 'new', text: 'New Tab shows Discover stories under your shortcuts, and you can just start typing: it goes straight into the search box.' },
      { tag: 'fixed', text: 'Voice search works (it uses the speech recognition built into Windows), and searching with an image now shows Google Lens results right away. Paste or drop an image into the search box too.' },
      { tag: 'fixed', text: 'Profile setup follows your light or dark mode.' },
      { tag: 'fixed', text: 'Fullscreen videos now cover the whole screen like Chrome, and Esc brings everything back exactly as it was.' },
      { tag: 'fixed', text: 'Pages with unsaved changes ask “Leave site?” instead of refusing to close, your mouse’s back and forward buttons work, and sites that need a username and password show a sign-in box.' },
      { tag: 'new', text: 'Google apps on Home and New Tab, like Chrome: Gmail, Images and the 9-dot launcher with Your favorites (Account, Drive, Gmail, YouTube, Gemini, Maps and more). Tap the pencil to remove, reorder or add apps, or add your own sites.' },
      { tag: 'new', text: 'Your Google profile picture shows in the toolbar and sidebar, and Google One and Google AI members get Google’s ring and a Pro (or Plus, Ultra) badge, just like Chrome.' },
      { tag: 'new', text: 'Discover on Home: stories from sources you pick (India, Tech, Sports and more, or any RSS feed). Brief me gives a one-minute AI summary; every card can be summarised, saved for later or read aloud. No ads, no tracking.' },
      { tag: 'new', text: 'Home layouts: Classic, Split (your day in a bright panel with events, tasks, weather and what’s playing) and Minimal. Settings → Themes.' },
      { tag: 'new', text: 'New widgets in bento sizes: live cricket and football scores, stocks and crypto watchlist, countdowns, habit streaks, read later, team clocks, Playing now and this week’s calendar.' },
      { tag: 'new', text: 'Notes beside any page (Alt+N): drag text in or press Note on a selection — each quote links back to its page.' },
      { tag: 'new', text: 'Listen (Alt+R): any article read aloud, with speed control.' },
      { tag: 'new', text: 'Developer mode: Code space (HTML/CSS/JS with live preview), vscode.dev for GitHub repos, JSON viewer, colour picker, ruler, full-page screenshots and phone/tablet preview. Ctrl+Shift+P opens every action, like VS Code.' },
      { tag: 'new', text: 'Share a space as a link — tabs and notes travel inside the link, nothing is uploaded. Search tabs now looks inside the pages too.' },
      { tag: 'new', text: 'Themes: Vastra photo themes, solid colors (dark and light) and your own colors. One click changes the frame, sidebar, pages, accent and Home together. Settings → Themes.' },
      { tag: 'new', text: 'AI Place: ChatGPT, Gemini, Claude, Perplexity and Copilot beside any page, with your own accounts. Ask AI in the toolbar or Alt+A.' },
      { tag: 'new', text: 'Ask about this page: Alt+S summarise, Alt+E explain simply, Alt+K key points. Select text for Explain, Reply, Translate or Compare.' },
      { tag: 'new', text: 'Compare AI answers (Alt+C): ask once and see each AI answer side by side.' },
      { tag: 'new', text: 'Split view for up to four tabs, and Glance: Alt+click a link to preview it in a floating window.' },
      { tag: 'new', text: 'Compact mode (Ctrl+Alt+C): the sidebar and toolbar slide in when you touch the edge.' },
      { tag: 'new', text: 'Pinned tabs per space, tab hover previews, and Picture in picture for videos.' },
      { tag: 'new', text: 'Home: a Today card (tasks, recent tabs, continue reading) and a Google card (unread Gmail, today\'s calendar).' },
      { tag: 'improved', text: 'A Zen-style sidebar: pinned apps grid, space switcher at the bottom, and the page in a rounded card.' },
      { tag: 'improved', text: 'Inactive tabs sleep to save memory and wake when you click them.' },
      { tag: 'fixed', text: 'Menus no longer show through the page, tooltips are readable in dark mode, and Escape closes menus again.' },
      { tag: 'fixed', text: 'Built-in pages like Settings no longer open twice, and switching pages no longer flickers.' },
    ],
  },
];

export const CURRENT_RELEASE = RELEASES[0];
