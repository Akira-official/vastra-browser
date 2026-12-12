// One header and one footer for every page of the Vastra website.
// Each page marks where they go:
//   <!-- site:header --> … <!-- /site:header -->
//   <!-- site:footer --> … <!-- /site:footer -->
// Run after editing the nav: `node scripts/site-chrome.mjs`. Pages without
// markers yet get their existing <header class="nav"> / <footer> replaced.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'public_html');

const i = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  layers: i('<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>'),
  spark: i('<path d="M12 3c.5 4.6 2.6 7.6 8.5 9-5.9 1.4-8 4.4-8.5 9-.5-4.6-2.6-7.6-8.5-9 5.9-1.4 8-4.4 8.5-9Z"/>'),
  palette: i('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1 .1-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'),
  keyboard: i('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>'),
  windows: i('<path d="M3 5.5 10 4.5v7H3zM11 4.3 21 3v8.5H11zM3 12.5h7v7l-7-1zM11 12.5h10V21l-10-1.4z"/>'),
  linux: i('<path d="M12 3c-2 0-3.3 1.7-3.3 4.2 0 1.5-.6 2.4-1.5 3.7C6 12.6 4.8 14.2 4.8 16.4c0 2.7 3.2 4.6 7.2 4.6s7.2-1.9 7.2-4.6c0-2.2-1.2-3.8-2.4-5.5-.9-1.3-1.5-2.2-1.5-3.7C15.3 4.7 14 3 12 3Z"/><path d="M10.3 8.5h.01M13.7 8.5h.01M10.5 11c.9.6 2.1.6 3 0"/>'),
  apple: i('<path d="M16 12.6c0-2.2 1.8-3.2 1.9-3.3-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8s-1.8-.8-3-.8C6.9 7.6 5.5 8.5 4.7 9.9c-1.5 2.7-.4 6.6 1.1 8.8.7 1.1 1.6 2.3 2.8 2.2 1.1 0 1.5-.7 2.9-.7s1.7.7 2.9.7c1.2 0 2-1.1 2.7-2.2.8-1.2 1.2-2.4 1.2-2.5 0 0-2.3-.9-2.3-3.6Z"/><path d="M13.9 6c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.6.6-1.1 1.7-.9 2.7.9.1 2-.5 2.6-1.3Z"/>'),
  phone: i('<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/>'),
  notes: i('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>'),
  book: i('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>'),
  shield: i('<path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6Z"/><path d="m9 12 2 2 4-4"/>'),
  scale: i('<path d="M12 3v18M5 21h14M6 7h12M6 7l-3 7a3 3 0 0 0 6 0Zm12 0-3 7a3 3 0 0 0 6 0Z"/>'),
  heart: i('<path d="M12 20s-7-4.4-9-8.6C1.5 8.2 3.6 5 6.8 5c2 0 3.4 1.2 4.2 2.4C11.8 6.2 13.2 5 15.2 5c3.2 0 5.3 3.2 3.8 6.4C19 15.6 12 20 12 20Z"/>'),
  chev: i('<path d="m6 9 6 6 6-6"/>'),
  down: i('<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14"/>'),
};

const MENUS = [
  { id: 'product', label: 'Product', items: [
    ['features.html', ICON.layers, 'Features', 'Workspaces, widgets, true incognito'],
    ['index.html#helix', ICON.spark, 'Helix', 'The assistant that does the clicking'],
    ['index.html#themes', ICON.palette, 'Themes', 'Warm light, soft dark, your accent'],
    ['shortcuts.html', ICON.keyboard, 'Keyboard shortcuts', 'Every hotkey, searchable'],
  ] },
  { id: 'download', label: 'Download', items: [
    ['download.html#windows', ICON.windows, 'Windows', 'Windows 10 and 11, 64-bit'],
    ['download.html#linux', ICON.linux, 'Linux', 'AppImage and .deb'],
    ['download.html#mac', ICON.apple, 'macOS', 'Apple silicon and Intel', 'SOON'],
    ['android.html', ICON.phone, 'Android', 'Free beta · Android 10+', 'BETA'],
    ['changelog.html', ICON.notes, 'Release notes', 'What changed in every version'],
  ] },
  { id: 'resources', label: 'Resources', items: [
    ['architecture.html', ICON.book, 'Architecture', 'How Vastra is built and secured'],
    ['privacy.html', ICON.shield, 'Privacy policy', 'What stays on your devices'],
    ['terms.html', ICON.scale, 'Terms of use', 'The fine print, kept plain'],
    ['https://vyomagroup.online', ICON.heart, 'Vyoma Group', 'The people behind Vastra'],
  ] },
];
const ACTIVE = {
  'features.html': 'product', 'shortcuts.html': 'product', 'download.html': 'download',
  'changelog.html': 'download', 'android.html': 'download', 'architecture.html': 'resources', 'privacy.html': 'resources', 'terms.html': 'resources',
};

function header(file) {
  const menus = MENUS.map((m) => `
        <li class="has-menu">
          <button type="button" aria-expanded="false" aria-haspopup="true"${ACTIVE[file] === m.id ? ' aria-current="page"' : ''}>${m.label} ${ICON.chev}</button>
          <ul class="menu" role="list">${m.items.map(([href, icon, title, sub, soon]) => `
            <li><a href="${href}"${href.startsWith('http') ? ' rel="noopener"' : ''}><span class="mi">${icon}</span><span><b>${title}${soon ? `<span class="soon">${soon}</span>` : ''}</b><span>${sub}</span></span></a></li>`).join('')}
          </ul>
        </li>`).join('');
  return `<!-- site:header -->
<header class="nav" id="nav">
  <div class="wrap nav-inner">
    <a class="brand" href="index.html" aria-label="Vastra home"><img src="assets/vastra-icon.png" alt="" width="32" height="32"> Vastra</a>
    <nav aria-label="Main">
      <ul class="nav-links" id="navLinks">${menus}
      </ul>
    </nav>
    <div class="nav-right">
      <a class="btn btn-primary nav-cta" href="download.html">${ICON.down} Download</a>
      <button class="nav-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false" aria-controls="navLinks"><span></span><span></span><span></span></button>
    </div>
  </div>
</header>
<!-- /site:header -->`;
}

const FOOTER = `<!-- site:footer -->
<footer>
  <div class="wrap">
    <div class="foot">
      <div>
        <a class="brand" href="index.html"><img src="assets/vastra-icon.png" alt="" width="32" height="32"> Vastra</a>
        <p style="margin:12px 0 0;max-width:34ch">A calm, productivity-first browser. Browse beyond.</p>
      </div>
      <nav aria-label="Footer" class="foot-cols">
        <div><b>Product</b><a href="features.html">Features</a><a href="index.html#helix">Helix</a><a href="shortcuts.html">Shortcuts</a></div>
        <div><b>Download</b><a href="download.html#windows">Windows</a><a href="download.html#linux">Linux</a><a href="android.html">Android <span class="soon">BETA</span></a><a href="changelog.html">Changelog</a></div>
        <div><b>Resources</b><a href="architecture.html">Architecture</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></div>
      </nav>
    </div>
    <div class="foot-base">
      <span>© 2026 Vyoma Group. Vastra is free and local-first.</span>
      <span>Made with care by <a href="https://vyomagroup.online">Vyoma Group</a></span>
    </div>
  </div>
</footer>
<!-- /site:footer -->`;

const between = (s, tag, block) => {
  const re = new RegExp(`<!-- site:${tag} -->[\\s\\S]*?<!-- /site:${tag} -->`);
  return re.test(s) ? s.replace(re, block) : null;
};

let changed = 0;
for (const file of fs.readdirSync(root).filter((f) => f.endsWith('.html'))) {
  const p = path.join(root, file);
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = between(s, 'header', header(file)) ?? s.replace(/<header class="nav"[\s\S]*?<\/header>/, header(file));
  s = between(s, 'footer', FOOTER) ?? s.replace(/<footer[\s\S]*?<\/footer>/, FOOTER);
  // Every page loads the shared nav script once.
  if (!s.includes('assets/site.js')) s = s.replace('</body>', '<script src="assets/site.js" defer></script>\n</body>');
  if (s !== before) { fs.writeFileSync(p, s); changed++; }
}
console.log(`site chrome applied to ${changed} page(s)`);
