# Vastra for Android

Kotlin + Jetpack Compose on Mozilla GeckoView, following [the Android plan](../docs/android-plan.md). Ships as **1.0.0**.

## Build and install (Windows)

```bash
# needs JDK 21
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

- Release builds are R8-optimised and signed with `keystore/vastra-release.jks` (password in `keystore.properties`). **Back both up.** Every future update must be signed with this key.
- `./gradlew assembleDebug` builds a separate test app, `online.vyomagroup.vastra.dev`.
- `-Pabi=x86_64` builds for the emulator; phones use arm64.
- Needs Android SDK platform 37.2 (GeckoView 160 requires it).

## Shipping an update

```bash
python android/scripts/publish-release.py "What changed"
```

Before building, add the version's highlights to `app/src/main/assets/changelog.json` (What's new reads it) and bump `versionCode`/`versionName`. The script writes `Vastra-<version>.apk`, a copy named `Vastra.apk` (the website's download buttons always point there) and `latest.json`. Upload the two APKs first, check their SHA-256 against `latest.json`, then upload `latest.json` (it's served with no-cache) and add the release to `public_html/changelog.html`. The app checks the feed when it opens (at most every 30 minutes) and from Settings → Updates.

Never lose `keystore/vastra-release.jks` or its password: Android only accepts updates signed with the same key, so without it every tester would have to uninstall and reinstall.

### What testers see on an update (tested on a real phone, 1.0.0 → 1.0.1 → 1.0.2)

1. Vastra finds the update, downloads it in the background (by itself on Wi-Fi), verifies it and shows **Restart to update**.
2. **First update only:** Android's *Install unknown apps* page for Vastra. The tester switches on **Allow from this source**; from 1.0.2 the install carries on by itself when they come back.
3. Android's **Do you want to update this app?** From 1.0.3 Vastra declares `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, so updates *from* 1.0.3 onward skip this (Android 12+, Vastra must be the installer of record, which it is after its first self-update).
4. **Google Play Protect** may say *App scan recommended* or scan it automatically. This is Google's malware check: Vastra cannot and must not skip it. See below.
5. Android closes Vastra while replacing it. With notifications allowed, **Vastra is updated · Tap to open** brings it back; tabs are restored and *What's new* opens once.

### Making Play Protect recognise Vastra

Play Protect warns about apps it hasn't seen from a known developer. The warning goes away once Google can tie Vastra to you; this needs your Google account, so it's a step only the account owner can take:

- **Register as the developer of `online.vyomagroup.vastra`** in the Android Developer Console / Play Console, with the release signing certificate (SHA-256 `22:AB:F1:2A:57:52:76:07:8B:97:DE:E9:5F:09:97:BF:7D:0A:ED:E9:45:D5:A9:F5:9D:B9:6D:4B:85:58:79:80`). This is also what Google's developer verification for apps installed outside Play asks for.
- **Or publish on Google Play** (an internal or closed testing track is enough to start). Keep using your own signing key for the Play upload, or sideloaded installs and Play installs won't be able to update each other.
- If Play Protect ever *blocks* Vastra outright, use Google's Play Protect appeal form for developers.

Until then, testers tap **Scan app** (recommended) or **More details → Install without scanning**; the website's setup guide shows both.

## Turning on Sign in with Google

**Done (13 Nov 2026):** Google Cloud project `vastra-android` (published, External, scopes openid/email/profile) has Android clients for the release and debug apps and a Web client whose ID is set in `gradle.properties`. The steps below are for reference or a new project.

The code is in place; it needs a Google Cloud OAuth client, like the desktop app. One-time setup in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), in the same project as the desktop client if you like:

1. **OAuth consent screen**: app name *Vastra*, scopes `openid`, `email`, `profile` only.
2. **Create credentials → OAuth client ID → Android**, package `online.vyomagroup.vastra`, SHA-1 of the release key:
   `23:3E:CE:04:F6:2B:92:53:52:7C:94:BD:55:13:09:37:8B:A7:8D:B3`
3. Optional, for the debug app: another **Android** client, package `online.vyomagroup.vastra.dev`, debug SHA-1:
   `8B:84:E6:C9:E2:AC:67:89:EB:03:66:24:39:75:90:24:96:EC:8F:AA`
4. **Create credentials → OAuth client ID → Web application** (no redirect URIs needed). Copy its client ID.
5. Put it in `android/gradle.properties`:
   `vastra.googleWebClientId=1234567890-abc.apps.googleusercontent.com`
6. Rebuild. Until this is set, the button explains that sign-in isn't set up yet.

Sign-in is identity only (name, email, photo), stays on the phone, and is optional. Signing in to Gmail/YouTube inside tabs is separate and already works, because GeckoView is a full browser engine.

## What's in 1.0.0

- **First-run setup**: welcome, Sign in with Google (optional) and name, look, search engine, privacy, Helix key (any provider, picked up from the clipboard), default browser. Every step skippable. Settings → About → Run setup again.
- **Bar**: one row with address, tabs and menu, with Helix inside the address bar. Slides away while scrolling. Swipe sideways to switch tabs, up for the switcher; hold for address actions; hold Helix to summarise the page.
- **Smart tabs**: closing the last tab opens a fresh one with the keyboard ready; Back on a link-opened tab returns to its parent; reopen closed tabs; "Switch" toast for background tabs.
- **Pull to refresh**, friendly offline/error pages, landscape fullscreen video, 120 Hz.
- **Home**: greeting, search with voice and QR, one smart notice at a time (update, welcome, default browser, Chrome import, Helix), shortcuts with each site's own icon (hold to pin or remove; menu → Add to Home), Jump back in, Your day (Focus, Tasks, trackers blocked with a shareable weekly report), now playing, and a **news feed** with pictures and topics from publishers' own RSS feeds (BBC, The Guardian, The Hindu, NDTV, Times of India, The Verge, Gadgets 360; Indian publishers first in India). Settings → Search & Home turns news off.
- **Privacy**: strict tracking protection, private tabs that forget everything (screenshots blocked), Keystore-encrypted Helix key, no analytics.
- **Helix**: bring your own key (Gemini, OpenAI, Claude via its own API, OpenRouter, Groq, custom). Copy a key anywhere and Vastra recognises the provider, tests it, picks a model and connects. Ask this page, summarise, key facts, translate, **compare open tabs**, "Ask Helix" on selected text, suggested follow-ups, share answers, and chat history kept on the phone (never for private tabs).
- **Research mode**: Helix searches DuckDuckGo, reads the top pages in parallel and writes one answer with numbered, tappable sources. Launcher shortcut "Research".
- **In-app updates** from the website, checksum-verified, installed with Android's own installer.
- Library, find in page, desktop site, downloads, share, page dialogs and file uploads.
- **Address bar**: live suggestions from your search engine (fill-in arrow; off in private tabs), Link you copied, open tabs, bookmarks and history, Ask Helix, QR scanner (Google Play services' scanner, no camera permission).
- **Opens everything**: PDFs (Gecko's built-in viewer), HTML and text files from WhatsApp, Gmail, Files and Downloads. Links from other apps: Back returns to that app.
- **Import from Chrome**: passwords from Google Password Manager's CSV export (into the encrypted vault, with an offer to delete the plain-text file) and bookmarks from Chrome's HTML export. Settings → Import from Chrome.
- **Launch basics**: What's new after each update and Settings → About → What's new (notes in `assets/changelog.json`), crash reports saved on the phone and sent only if you choose, privacy policy and terms links, gentle default-browser prompts (Home card after a few days; at most twice when links arrive from other apps), and permission denials that point to Android settings.
- **Launcher shortcuts**: New tab, Private tab, Research, Scan QR, Ask Helix.
- **Google across the web** (like Vastra for PC): after "Continue with Google", Vastra opens Google's own sign-in page once (account pre-filled) so its tabs share one Google session: Gmail, YouTube and "Sign in with Google" on other sites just work. The tab closes itself when done; Settings shows "Signed in on Google sites" with sign in/out, and Home reminds you once if it's unfinished. No password passes through Vastra.
- **Dark mode for websites**: Off, Site's own (sites with a dark theme use it when Vastra is dark), or All sites (pages inverted, photos and video kept natural; menu → Dark page turns it off per site).
- **Hide cookie pop-ups** (on by default): declines non-essential cookies on common consent tools (OneTrust, Cookiebot, Didomi, Quantcast, Usercentrics, Google Funding Choices and more) and hides other cookie banners. Never accepts.
- **Data saver on mobile data**: no video autoplay or preload on metered networks.
- **Google account follows the web** (like PC): Vastra asks Google which account its tabs are signed in to (ListAccounts, through Gecko's own cookies) and the profile, photo and greeting follow it. Sign out signs the tabs out too; Switch opens Google's account chooser.
- **Bottom bar and sites' own bars**: pages always end above Android's navigation area; fixed bottom bars (YouTube, Instagram…) sit right on top of Vastra's bar and drop to the bottom when it slides away.
- **Search screen**: woven header, Research / Ask Helix / Scan QR / Voice, Link you copied, recent searches, recently visited with site icons; while typing, Chrome-style bold completions with a fill-in arrow and Research / Ask Helix pinned above the box.
- **Updates (Beta channel)**: checked whenever Vastra opens (every 30 min at most); resumable chunked download (HTTP Range) with pause, resume, cancel, auto-resume when back online and background pre-download on Wi-Fi; SHA-256 verified; "Restart to update" installs without a prompt once Vastra installed itself (Android 12+). Version shows as "1.0.0 Beta".
- **Downloads**: Vastra's own engine. First bytes come from the page's signed-in response; pause/resume re-asks with Range through Gecko (cookies kept); waits offline and resumes when connected; progress notification keeps it going in the background; saved to Download/. Duplicate guard stops a restored tab from re-downloading.
- **Settings**: Safety check with one-tap fixes, Clear browsing data (pick history, cookies, cache, downloads list, tabs, Helix chats), Site settings (JavaScript), Safe Browsing, Global Privacy Control, Secure DNS (Cloudflare, Google, Quad9, AdGuard; On or Strict), translate offer, open-source licences, send feedback, share Vastra.
- **Inactive tabs**: tabs untouched for two weeks collect in a collapsible Inactive section with Close all.
- **Reader mode** (Mozilla Readability): Playfair/DM Sans, text size, Auto/Paper/Sepia/Night, read aloud with follow-along highlight. Book icon appears in the address bar on articles.
- **Reading list**: "Save for later" keeps the article on the phone; opens offline in reader view (Library → Reading).
- **Passwords**: Gecko login autofill backed by a Keystore-encrypted vault; Save/Update/Never sheet; Settings → Passwords behind fingerprint/face/screen lock.
- **Downloads screen** with live progress, open, share, cancel/delete, and a "Downloaded · Open" toast.
- **Site permissions**: camera, mic, location, DRM and more ask in a sheet; Android permissions requested when needed; Settings → Site permissions to review and reset.
- **Ad blocking**: uBlock Origin installed from Mozilla's add-on site on first run (Settings → Block ads).
- **Translate**: Firefox's on-device translation; a language pill appears in the address bar when a page isn't in your language, with a Google Translate fallback.
- **Workspaces** (chips in the tab switcher, each with its own colour), **tab groups** (hold a tab, drop it on another), **pinned tabs**, **per-site mute**.
- **Gestures**: live peek of the next tab while swiping the bar, double-tap the tab button for your last tab, optional shake to reopen.
- **Instant start**: the last page shows as a picture until Gecko paints.
- **Home-screen search widget** and **Quick Settings "Private tab" tile**.
- **Site shield panel**: tap the shield or lock in the address bar for the page's blocked count by type, the list of blocked domains, and a per-site tracking-protection switch (stored as Gecko's tracking permission).
- **HTTPS-only mode** (on by default; off = private tabs only). Insecure pages get Gecko's own warning with its "continue" option.
- **Lock private tabs**: leaving the app locks them behind fingerprint/face/screen lock (on by default).
- **Wallpaper colour** (Android 12+): the accent follows your wallpaper; paper and ink stay Vastra.
- **Left-handed mode**: the bar mirrors so the menu, tabs and Helix sit under the left thumb.
- **Text on sites**: text size 80–200% for every site (with live preview), higher contrast, zoom on any site.
- **Weekly stats card** on Home: trackers stopped per day, by type, with an estimated data saving (~30 KB per block).
- **Background play** with a media notification and lock-screen controls (foreground media service; pages keep reporting "visible").
- **Picture-in-picture** for fullscreen video when you leave the app.
- **Playback speed** (0.5×–3×) for every video/audio on a page, from the menu; **now-playing card** on Home.
- **Save page as PDF** (Downloads/Vastra) and **full-page screenshot** (scroll-and-stitch, Pictures/Vastra).
- Menu grouped into **This page · Tabs · Vastra**.
- **Clear data on exit**: history, cookies and site data, and open tabs (each optional). Runs when Vastra is closed, on the next cold start, or from the menu's "Quit and clear data".
- **Add-ons** (Settings → Add-ons, or ⋮ → Add-ons): Mozilla's "Recommended for Android" list from the AMO API, install with a plain-English permission sheet, on/off, private tabs, settings page, remove. Add-on buttons sit in the menu and open their panels in a sheet. `.xpi` links anywhere offer to install. uBlock Origin stays the "Block ads" switch (`browser/Addons.kt`).
- **Install site as app** (⋮ → Install app / Add to Home screen): uses the site's web app manifest (name, maskable icon, theme colour) or its touch icon; pins an adaptive launcher shortcut that opens `WebAppActivity`, a full-screen window with its own Recents card. Leaving the site shows a slim bar with "back to app" and "open in Vastra" (`browser/Tools.kt`, `WebAppActivity.kt`).
- **Autofill for addresses and cards**: the page script spots checkout fields, Vastra shows saved entries above the keyboard, fills on tap and offers to save new ones after you send a form. Encrypted with the Keystore like passwords; the CVV is never stored. Top-level page forms only (card fields inside a payment iframe aren't reachable) (`data/Autofill.kt`, `assets/helix/content.js`).
- **Image tools** on long-press: search the image (Google Lens), Ask Helix about it (vision on Gemini, Claude and OpenAI-compatible models), copy, save to Pictures/Vastra, share.
- **Share sheet with a QR code** (zxing): copy link, share or save a QR card, or any app.
- **Search shortcuts**: `!yt cats`, `@w Taj Mahal`, `headphones !a`; 16 built in, add your own engine with `%s`, or make it the default.
- **Address bar at the top or bottom** (Settings → Appearance). Top mode slides the page down under the bar with matching GeckoView clipping.
- **Tablet and split-screen layout** (window ≥ 720 dp): tab strip plus address bar across the top, sheets and screens centred, up to 5 tab columns.
- **Tab search** and **Recently closed** (kept across restarts) in the tab switcher and menu.
- **History by day** (Today, Yesterday, weekday) with search; hold an entry to delete the page, delete everything from that site, or **Forget this site** (cookies, storage, cache, permissions and history; also in the shield sheet).
- **Bookmark folders** (hold a folder to rename or delete), "Edit" after saving a bookmark, and **export** as a standard bookmarks file to Downloads/Vastra.
- **Desktop site remembered per site**; listed in Site settings.

## Not yet

Vastra Link (pairing with the PC), Helix page actions and approvals.
