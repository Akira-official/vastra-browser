'use strict';

// The Google account the browser itself is signed in to, Chrome-style.
//
// Signing in happens on Google's own page in a dedicated window that shares
// the normal browsing session, so the cookies Google sets are the ones every
// tab uses: Gmail, YouTube, Docs and "Sign in with Google" on other sites all
// see the same account. The identity shown in Vastra's profile (name, email,
// photo) is read back from that session with the same accounts endpoint
// Chromium uses for its account chooser. No password or token ever passes
// through Vastra.

const LIST_ACCOUNTS_URL = 'https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard';
const SIGN_IN_URL = 'https://accounts.google.com/ServiceLogin?hl=en&continue=https%3A%2F%2Fmyaccount.google.com%2F';
const AVATAR_MAX_BYTES = 256 * 1024;
const CACHE_MS = 5 * 60 * 1000;
const HEADER_H = 64;
const FOOTER_H = 44;
const GOOGLE_COOKIE_DOMAIN = /(^|\.)(google\.[a-z.]+|youtube\.com|googleusercontent\.com|gmail\.com)$/i;

// ListAccounts answers with a JSON array:
//   ["gaia.l.a.r", [["gaia.l.a", 1, "Name", "email@x", "https://photo", 1, 1, 0, null, VALID, "gaiaId", ...], …]]
// The first valid entry is the account that is signed in by default.
function parseListAccounts(text) {
  let data;
  try { data = JSON.parse(String(text || '').replace(/^\)\]\}'\s*/, '')); } catch { return []; }
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  return data[1]
    .filter((row) => Array.isArray(row) && typeof row[3] === 'string' && row[3].includes('@'))
    .map((row) => ({
      name: String(row[2] || '').slice(0, 200),
      email: String(row[3]).slice(0, 320),
      photo: /^https:\/\/[^\s]+$/.test(String(row[4] || '')) ? String(row[4]) : '',
      valid: row[9] !== 0,
      id: String(row[10] || '').replace(/[^\w-]/g, '').slice(0, 64),
    }))
    .filter((a) => a.valid);
}

// Google photo URLs come in two shapes; ask both for a 128px square:
//   https://lh3.googleusercontent.com/a/ACg8oc…=s96-c   (size suffix)
//   https://lh3.googleusercontent.com/-abc/…/s48-c/photo.jpg   (size path segment)
// Appending "=s128-c" to the second shape breaks it (Google then serves the
// grey silhouette), which is why older accounts showed no picture.
function sizedPhotoUrl(photo, px = 128) {
  const raw = String(photo || '');
  if (!raw) return '';
  if (/\/s\d+(-[\w-]+)?\/[^/]+\.(jpe?g|png|webp|gif)$/i.test(raw)) return raw.replace(/\/s\d+(-[\w-]+)?\/([^/]+)$/, `/s${px}-c/$2`);
  return raw.replace(/=[sw]\d+[^/]*$/, '') + `=s${px}-c`;
}

// Paid Google plan (Google One / Google AI Plus, Pro, Ultra), read from the
// user's own Google One settings page in the browsing session, the same data
// that page shows them. A plan counts only when the account's total storage
// matches that plan's storage (free accounts have 15 GB), so an upgrade offer
// is never mistaken for a membership.
const FREE_QUOTA_BYTES = 17 * 1024 ** 3;
function tierFromName(name) {
  const n = String(name || '');
  if (/ultra/i.test(n)) return 'ultra';
  if (/\bpro\b/i.test(n)) return 'pro';
  if (/plus/i.test(n)) return 'plus';
  if (/premium|google one|basic|standard|lite|\bone\b/i.test(n)) return 'one';
  return null;
}
function parseMembership(html) {
  const text = String(html || '');
  // Settings: [["5 TB",5497558138880],["77.71 GB",83445399302],"1","Your storage is 1% full",3]
  const quota = /\[\["([^"\\]{1,20})",(\d{9,16})\],\["[^"\\]{1,20}",\d{1,16}\],"\d+","[^"\\]{0,80}"/.exec(text);
  const total = quota ? Number(quota[2]) : 0;
  if (!total || total <= FREE_QUOTA_BYTES) return null;
  // Plan cards: [["5497558138880","5 TB"],null,null,null,"Google AI Pro", …
  const re = /\[\["(\d{9,16})","([^"\\]{1,20})"\],null,null,null,"([^"\\]{2,60})"/g;
  let name = '';
  let m;
  while ((m = re.exec(text))) {
    if (Number(m[1]) === total && tierFromName(m[3])) { name = m[3]; break; }
  }
  const tier = tierFromName(name) || 'one';
  return { tier, name: name || 'Google One', storage: quota[1] };
}

// ListAccounts still lists the legacy "no photo" placeholder (a grey
// silhouette) for accounts that never uploaded a picture, while Google's own
// apps show a generated letter avatar. That current picture is on the Google
// One page next to the account id.
const LEGACY_DEFAULT_PHOTO = /\/AAAAAAAAAAI\/AAAAAAAAAAA\//;
function parseCurrentPhoto(html, gaiaId) {
  const text = String(html || '').replace(/\\\//g, '/').replace(/\\u003d/gi, '=').replace(/\\x3d/gi, '=');
  const id = String(gaiaId || '').replace(/\D/g, '');
  const near = id ? new RegExp(`['"]${id}['"],\\s*['"](https://lh3\\.googleusercontent\\.com/a/[\\w-]{20,200})`).exec(text) : null;
  return near ? `${near[1]}=s96-c` : '';
}

function isSignedInLanding(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && url.hostname === 'myaccount.google.com';
  } catch { return false; }
}

function createGoogleWebAccount({ getSession, BrowserWindow, WebContentsView, nativeTheme, log = () => {}, preloadPath, iconPath, brandIcon, isRejectedUrl = () => false, now = () => Date.now() }) {
  let cache = null; // { at, account }
  let planCache = null; // { at, email, plan, photo }
  const PLAN_CACHE_MS = 6 * 60 * 60 * 1000;
  let signInWindow = null;

  async function avatarDataUrl(ses, photo) {
    if (!photo) return '';
    try {
      // Ask for a 128px image; Google photo URLs accept a size suffix.
      const sized = sizedPhotoUrl(photo, 128);
      const res = await ses.fetch(sized);
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !/^image\/(png|jpe?g|webp|gif)/.test(type)) return '';
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > AVATAR_MAX_BYTES) return '';
      return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
    } catch { return ''; }
  }

  // From the user's Google One settings page: { plan, photo }. plan is
  // { tier: 'one'|'plus'|'pro'|'ultra', name, storage } or null; photo is the
  // account's current picture URL (or ''). Cached for a few hours: plans
  // rarely change and the page is large.
  async function googleOne(ses, email, gaiaId, force) {
    const known = planCache?.email === email ? planCache : null;
    if (!force && known && now() - known.at < PLAN_CACHE_MS) return known;
    try {
      const res = await ses.fetch('https://one.google.com/u/0/settings?hl=en', { headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
      if (!res.ok) return known || { plan: null, photo: '' };
      const html = await res.text();
      planCache = { at: now(), email, plan: parseMembership(html), photo: parseCurrentPhoto(html, gaiaId) };
      return planCache;
    } catch {
      return known || { plan: null, photo: '' };
    }
  }

  // The signed-in account, or null. Cached briefly; `force` re-reads.
  async function account({ force = false } = {}) {
    if (!force && cache && now() - cache.at < CACHE_MS) return cache.account;
    const ses = getSession();
    if (!ses?.fetch) return null;
    let result = null;
    try {
      // Google answers ListAccounts only as an empty form POST (no Origin),
      // exactly as Chromium sends it; a GET gets 400 Bad Request.
      const res = await ses.fetch(LIST_ACCOUNTS_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: '' });
      if (res.ok) {
        const first = parseListAccounts(await res.text())[0];
        if (first) {
          const one = await googleOne(ses, first.email, first.id, force);
          const photo = (!first.photo || LEGACY_DEFAULT_PHOTO.test(first.photo)) && one.photo ? one.photo : (first.photo || one.photo);
          const reuse = cache?.account?.email === first.email && cache.account.photoUrl === photo && cache.account.picture;
          result = {
            name: first.name || first.email.split('@')[0],
            email: first.email,
            picture: reuse || await avatarDataUrl(ses, photo),
            photoUrl: photo,
            sub: first.id ? `gaia:${first.id}` : `email:${first.email}`,
            plan: one.plan,
          };
        }
      }
    } catch (err) {
      log('[GoogleWeb] account lookup failed', err?.message || err);
      // Offline: keep whatever we knew rather than signing the user out.
      return cache?.account || null;
    }
    cache = { at: now(), account: result };
    return result;
  }

  // Branded chrome around Google's page: Vastra header with the live, secure
  // address, Google's page in its own WebContentsView, and a reassurance
  // footer. The chrome is Vastra's own static page; Google's page is never
  // scripted.
  function chromeHtml({ brandIcon, dark }) {
    const c = dark
      ? { bg: '#14110D', card: '#1E1A15', ink: '#F0ECE6', soft: '#B5AEA6', line: '#2E2820', chip: '#221D17' }
      : { bg: '#FAF8F5', card: '#FFFFFF', ink: '#1A1714', soft: '#6B6560', line: '#E4DED6', chip: '#F3EDE4' };
    return `<!doctype html><html><head><meta charset="utf-8"><title>Sign in to Vastra</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
*{box-sizing:border-box;margin:0}html,body{height:100%}
body{font:13px/1.4 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;color:${c.ink};background:${c.bg};-webkit-user-select:none;user-select:none;overflow:hidden}
header{height:${HEADER_H}px;display:flex;align-items:center;gap:12px;padding:0 18px;border-bottom:1px solid ${c.line};
  background:radial-gradient(120% 140% at 0% 0%,rgba(232,98,42,.16),transparent 55%),${c.bg}}
header img{width:36px;height:36px;border-radius:10px;box-shadow:0 6px 16px -6px rgba(232,98,42,.7)}
.t{flex:1;min-width:0}.t b{display:block;font:600 15px/1.2 Georgia,"Playfair Display",serif;letter-spacing:-.01em}
.t span{color:${c.soft};font-size:12px}
.addr{display:flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;background:${c.chip};border:1px solid ${c.line};
  font:600 11.5px ui-monospace,Consolas,monospace;color:${c.soft};max-width:210px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.addr svg{flex:none;color:#23805A}
.bar{position:absolute;left:0;top:${HEADER_H - 2}px;height:2px;width:0;background:linear-gradient(90deg,#E8622A,#F2A65A);transition:width .4s,opacity .4s}
footer{position:absolute;left:0;right:0;bottom:0;height:${FOOTER_H}px;display:flex;align-items:center;gap:10px;padding:0 18px;
  border-top:1px solid ${c.line};background:${c.bg};color:${c.soft};font-size:11.5px}
footer svg{flex:none;color:#E8622A}
#hint{display:none;color:${c.ink}}#hint b{color:#E8622A}
</style></head><body>
<header><img src="${brandIcon}" alt=""><div class="t"><b>Sign in to Vastra</b><span>with your Google Account</span></div>
<div class="addr" id="addr"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg><span id="host">accounts.google.com</span></div></header>
<div class="bar" id="bar"></div>
<footer><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6Z"/><path d="m9 12 2 2 4-4" stroke-linecap="round"/></svg>
<span id="msg">Google signs you in on its own page. Vastra never sees your password.</span>
<span id="hint">No prompt on your phone? Open the Google or Gmail app, or choose <b>Try another way</b> for a code.</span></footer>
<script>
window.setState=(s)=>{if(s.host)document.getElementById('host').textContent=s.host;
const b=document.getElementById('bar');if('loading' in s){b.style.opacity=s.loading?1:0;b.style.width=s.loading?'70%':'100%';}
if(s.hint){document.getElementById('msg').style.display='none';document.getElementById('hint').style.display='inline';}
if(s.hint===false){document.getElementById('msg').style.display='inline';document.getElementById('hint').style.display='none';}};
</script></body></html>`;
  }

  // Opens Google's sign-in page in a Vastra-branded window. Resolves once
  // Google lands on the account page (signed in), or when the user closes it.
  function signIn({ parent } = {}) {
    if (signInWindow && !signInWindow.isDestroyed()) {
      signInWindow.focus();
      return Promise.resolve({ ok: false, error: 'Sign-in is already open.' });
    }
    return new Promise((resolve) => {
      const dark = !!nativeTheme?.shouldUseDarkColors;
      const win = new BrowserWindow({
        width: 520,
        height: 760,
        minWidth: 420,
        minHeight: 600,
        parent: parent && !parent.isDestroyed() ? parent : undefined,
        title: 'Sign in to Vastra',
        icon: iconPath || undefined,
        autoHideMenuBar: true,
        show: false,
        backgroundColor: dark ? '#14110D' : '#FAF8F5',
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
      });
      signInWindow = win;
      win.setMenuBarVisibility(false);
      win.on('page-title-updated', (e) => e.preventDefault());

      // Google's page lives in its own view on the shared browsing session.
      const view = new WebContentsView({
        webPreferences: {
          session: getSession(),
          preload: preloadPath || undefined,
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
        },
      });
      try { view.setBackgroundColor(dark ? '#202124' : '#FFFFFF'); } catch {}
      win.contentView.addChildView(view);
      const layout = () => {
        if (win.isDestroyed()) return;
        const [w, h] = win.getContentSize();
        view.setBounds({ x: 0, y: HEADER_H, width: w, height: Math.max(0, h - HEADER_H - FOOTER_H) });
      };
      win.on('resize', layout);
      layout();

      const chrome = win.webContents;
      const setChrome = (state) => {
        if (chrome.isDestroyed()) return;
        chrome.executeJavaScript(`window.setState && window.setState(${JSON.stringify(state)})`).catch(() => {});
      };
      chrome.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(chromeHtml({ brandIcon: (typeof brandIcon === 'function' ? brandIcon() : brandIcon) || '', dark }))}`)
        .then(() => { if (!win.isDestroyed()) win.show(); })
        .catch(() => { if (!win.isDestroyed()) win.show(); });

      let settled = false;
      let hintTimer = null;
      const finish = async (outcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(hintTimer);
        if (outcome.ok) outcome.account = await account({ force: true });
        try { view.webContents.close(); } catch {}
        if (!win.isDestroyed()) win.destroy();
        signInWindow = null;
        resolve(outcome.ok && !outcome.account ? { ok: false, error: 'Signed in, but the account could not be read. Try again in a moment.' } : outcome);
      };

      const wc = view.webContents;
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      wc.on('did-start-loading', () => setChrome({ loading: true }));
      wc.on('did-stop-loading', () => setChrome({ loading: false }));
      const onNav = (url) => {
        try { setChrome({ host: new URL(url).hostname }); } catch {}
        // On Google's "check your phone" step, offer help if nothing happens.
        clearTimeout(hintTimer);
        setChrome({ hint: false });
        if (/\/challenge\//.test(url)) hintTimer = setTimeout(() => setChrome({ hint: true }), 25_000);
        if (isSignedInLanding(url)) finish({ ok: true });
        else if (isRejectedUrl(url)) finish({ ok: false, error: 'Google declined sign-in in this window. You can still sign in from any tab.' });
      };
      wc.on('did-navigate', (_e, url) => onNav(url));
      wc.on('did-navigate-in-page', (_e, url) => onNav(url));
      wc.on('did-redirect-navigation', (e) => onNav(e.url));
      win.on('closed', () => finish({ ok: false, canceled: true }));
      wc.loadURL(SIGN_IN_URL).catch((err) => {
        log('[GoogleWeb] sign-in page failed to load', err?.message || err);
        finish({ ok: false, error: 'Google’s sign-in page could not be reached. Check your connection.' });
      });
    });
  }

  // Signs the browser out of Google everywhere by removing Google's cookies
  // from the shared session — the same effect as Chrome's "Sign out".
  async function signOut() {
    const ses = getSession();
    cache = { at: now(), account: null };
    if (!ses?.cookies) return { ok: false };
    let removed = 0;
    for (const c of await ses.cookies.get({})) {
      const domain = String(c.domain || '').replace(/^\./, '');
      if (!GOOGLE_COOKIE_DOMAIN.test(domain)) continue;
      const url = `http${c.secure ? 's' : ''}://${domain}${c.path || '/'}`;
      try { await ses.cookies.remove(url, c.name); removed++; } catch { /* already gone */ }
    }
    try { await ses.cookies.flushStore(); } catch {}
    return { ok: true, removed };
  }

  function invalidate() { cache = null; planCache = null; }

  return { account, signIn, signOut, invalidate };
}

module.exports = { createGoogleWebAccount, parseListAccounts, parseMembership, parseCurrentPhoto, sizedPhotoUrl, isSignedInLanding, SIGN_IN_URL, LIST_ACCOUNTS_URL };
