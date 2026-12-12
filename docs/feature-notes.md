# Vastra — Browse Beyond

A calm, beautiful, productivity-first desktop browser.
Built with Electron, React, Vite, Tailwind, Framer Motion, and Zustand.

## v1.6.0 — Clean Helix answers, shared context, and account reliability

- Helix replies render safe Markdown with proper headings, bold text, lists, links, tables, and code; raw planner/tool chatter is kept out of the answer.
- A collapsible plain-language activity summary, copy, read-aloud, and voice typing make the assistant easier to use.
- Users explicitly choose up to 10 pages Helix may read. Unshared page content and tab metadata are excluded from model context.
- Normal workspaces share one durable browser profile, preserving existing Personal-workspace logins and making supported website sessions available throughout Vastra. Incognito remains isolated.
- Google sign-in starts inside Vastra when supported and gives an accurate system-browser fallback only when Google rejects an embedded OAuth flow.
- The encrypted local password manager now offers a user-approved save prompt after login, plus strong password generation and strength guidance.

> **MVP v0.1** — focuses on the experience: tabs, workspaces, dashboard, command palette, themes.
> Real web browsing is wired through Electron's `WebContentsView` (no iframes).

---

## Quick start

```bash
npm install
npm run dev
```

That spins up Vite on `:5173` and launches Electron as soon as Vite is ready.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite + Electron together, with hot reload for the renderer |
| `npm run dev:vite` | Vite only — opens at <http://localhost:5173> (useful to design in a browser tab) |
| `npm run build` | Builds the renderer to `dist/` |
| `npm start` | Runs Electron against a built `dist/` |
| `npm run package` | Builds a standalone `Vastra-win32-x64/` folder under `dist-app/` — double-click `Vastra.exe` to run, no install needed |
| `npm run dist:win` | Runs the full release checks, then generates a Windows installer and unpacked executable under `dist-installer/`. It reuses the installed Electron runtime to avoid Windows archive-lock failures. |
| `npm run dist:mac` / `npm run dist:linux` | Same for macOS (`.dmg`) and Linux (`.AppImage`, `.deb`) — must run on the matching OS. |

### Functional MVP — what's wired and what's deferred

Vastra is no longer a prototype. Every page reads from real state, every
button does something, the app starts clean with no seed data.

**Shipped this pass:**
- **No more mock data.** `bookmarks`, `history`, `downloads`, `notifications`, `recentlyClosed`, and `hostStats` all start empty; pages render polished empty states.
- **Real Electron download manager** (`session.defaultSession.on('will-download')`): live progress at ~5 fps, smoothed bytes/sec, pause / resume / cancel, open file / open folder via `shell.openPath` / `shell.showItemInFolder`. State persists across launches.
- **Bookmark current tab** from the URL bar star button — fills when bookmarked, toggles back, count and folders update live.
- **Closed-tab stack** — every closed web tab is captured. `Ctrl+Shift+T` restores in the same workspace it was closed from.
- **History** — recorded automatically from every web tab's `did-stop-loading`; grouped by day; per-host visit counters drive Top Sites; clear-all wipes both lists.
- **Top-right download popover** — anchored to the URL bar download icon, animated progress bars, "Open downloads page →" footer.
- **Find in page** (`Ctrl+F`) — `webContents.findInPage` with prev/next, match counter, Esc to close.
- **Zoom** (`Ctrl+/-/0`) — `setZoomLevel` on the active web tab.
- **Sidebar collapse** (`Ctrl+B`), **fullscreen** (`F11`).
- **Guest session store** with `guestId`, future-shaped `user` slot, and `lastSeen` — so syncing Google accounts later just populates `.user`.

**Central shortcut engine** ([src/shortcuts/index.jsx](src/shortcuts/index.jsx))

A single `ShortcutsProvider` owns one window-level `keydown` listener. Modifier-prefixed combos fire even while typing; bare keys defer to inputs. Adding a new shortcut is one line in `useShortcutMap()`. Every combo from the spec is wired:

| Shortcut | Action |
| --- | --- |
| `Ctrl+T` | New tab |
| `Ctrl+W` | Close tab |
| `Ctrl+Shift+T` | Reopen closed tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+1` … `Ctrl+8` | Jump to tab N |
| `Alt+Left` / `Alt+Right` | Back / Forward |
| `Ctrl+L` | Focus URL bar |
| `Ctrl+R` / `F5` | Reload |
| `Ctrl+K` | Command palette |
| `Ctrl+F` | Find in page |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `Ctrl+H` | History page |
| `Ctrl+J` | Downloads page |
| `Ctrl+D` | Bookmark active tab (toggle) |
| `Ctrl+B` | Toggle sidebar |
| `F11` | Toggle fullscreen |
| `Esc` | Close any open overlay |

**Honestly deferred to Phase 2** (architecture is ready, UI mock-up is not):
- **Zen-style split view** — needs a parallel `WebContentsView` arrangement with a draggable divider and per-pane navigation state. The `TabManager` is structured so this drops in.
- **Drag tabs between workspaces** — needs a DnD library (`react-dnd` or `@dnd-kit`). The data model (`tab.workspaceId`) already supports it.
- **Private/incognito window** — needs a separate session partition (`session.fromPartition('private:1')`).
- **Inline bookmark/workspace renaming** — data layer (`edit`, `updateWorkspace`) exists; the inline editor UI is the missing piece.
- **Ctrl+Shift+D bookmark all tabs** — store has `add`; one-line loop, just no UI button yet.

These are flagged `// TODO Phase 2` in code where relevant.

### Production-safe Electron config

Why packaged builds fail silently and how Vastra avoids it:

| Problem | Vastra's fix |
| --- | --- |
| Vite emits `<script type="module" crossorigin src="./assets/…">`. `file://` blocks ES-module + crossorigin scripts in packaged Electron → blank window. | A **privileged `app://` scheme** is registered before `app.whenReady()` (`protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard, secure, supportFetchAPI, corsEnabled, stream } }])`). The renderer is loaded via `app://./index.html`, and `protocol.handle('app', …)` resolves every URL to a file under `dist/`. |
| `BrowserWindow({ show: false })` waiting on `ready-to-show` that never fires when something stalls. | Show on `dom-ready` instead, plus a 1.2 s force-show fallback timer. |
| Empty cream window during JS parse on cold start. | A tiny inline `<style>` in `index.html` paints the mesh-gradient background before the bundle runs. |
| Google Fonts `@import` blocking first paint. | Moved to a `<link rel="stylesheet" media="print" onload="this.media='all'">` non-blocking pattern in `index.html`. |
| Errors invisible because Windows GUI exes have no console. | All boot, lifecycle, and renderer `console-message` (warn/error) events go to `%APPDATA%/vastra-browser/vastra-main.log`. `did-fail-load` and `render-process-gone` open devtools and show a dialog with the log path. |
| `__dirname` / preload / icon / index paths drift between dev, ASAR-packed prod, and unpacked. | Every resolver (`resolveDistRoot`, `resolvePreload`, `resolveIcon`) walks a candidate list and verifies with `fs.existsSync` before returning. |
| Double-clicking the exe spawning ghost processes. | `app.requestSingleInstanceLock()` — the second launch focuses the existing window. |
| Renderer crash being silent. | `render-process-gone` and `preload-error` handlers log + surface a dialog. |
| Network requests being CORS-blocked on `file://`. | The `app://` scheme is marked `corsEnabled: true`. |

The log at `%APPDATA%\vastra-browser\vastra-main.log` is the first place to look if anything goes wrong; every interesting event (paths resolved, window show, did-finish-load, errors) lands there with timestamps.

### App icon

The official Vastra mark lives at the project root as [`app_icon.png`](app_icon.png) (1024×1024).
On build, it flows everywhere through one pipeline:

1. `build/icon.png` is a copy of the source PNG (you can re-copy with `Copy-Item app_icon.png build/icon.png` after editing).
2. `node build/make-ico.cjs` rewrites `build/icon.ico` as a **multi-resolution** ICO (16/24/32/48/64/128/256) using `png-to-ico` — that's what `Vastra.exe`, taskbar, and shortcuts pick up.
3. `electron/icon.{png,ico}` is duplicated next to the main process so it ships inside `app.asar` and the BrowserWindow can set its window icon at runtime.
4. `public/app-icon.png` is what the renderer (`AppIcon` component) loads — same file, but served by Vite under `/app-icon.png`. Used by the workspace header, default-browser banner, splash, and About page.

If you swap the source PNG, run:

```bash
cp app_icon.png build/icon.png && cp app_icon.png electron/icon.png && cp app_icon.png public/app-icon.png && node build/make-ico.cjs
```

### Default browser flow (Win11-aware)

Three things have to happen for any app to take over the OS default browser on Windows 11:

1. **The app must appear in the Default Apps picker.** This requires a *Capabilities* registry tree (`Software\<App>\Capabilities` + `Software\RegisteredApplications\<App>`). Without those keys, the picker silently omits the app — this is the #1 reason third-party Electron browsers seem to vanish from the "Web browser" list. Vastra writes the full tree at every launch (under `HKCU`, no admin required), pointing at the actual `Vastra.exe` path:

   ```
   HKCU\Software\RegisteredApplications\Vastra            = Software\Vastra\Capabilities
   HKCU\Software\Vastra\Capabilities\URLAssociations      = http / https / mailto → VastraHTML
   HKCU\Software\Vastra\Capabilities\FileAssociations     = .html .htm .shtml .mhtml .pdf .svg .webp → VastraHTML
   HKCU\Software\Classes\VastraHTML\shell\open\command    = "<exe>" "%1"
   HKCU\Software\Classes\VastraHTML\DefaultIcon           = "<exe>",0
   ```

2. **The user must pick Vastra in `ms-settings:defaultapps`.** Win11 won't let any app flip the user choice silently. Vastra's *Set as default* button (in the first-run banner and Settings → General → Default Browser) calls a single IPC that:
   - retries `setAsDefaultProtocolClient` for `http`/`https`/`mailto`/`ftp` (in case we're already chosen),
   - if the silent path didn't work, calls `shell.openExternal('ms-settings:defaultapps')`,
   - flips the UI into a *"Waiting for you to pick Vastra in Settings — we'll detect it as soon as you return"* state.

3. **The app must detect the OS default accurately.** Electron's `app.isDefaultProtocolClient('http')` returns true as soon as you've *registered* (it checks `HKCU\Software\Classes\http\shell\open\command`), which doesn't mean you're the *user-chosen* default. Vastra instead reads the real source of truth — `HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\<scheme>\UserChoice\ProgId` — via `reg query`, then compares the ProgId against Vastra's own (`VastraHTML`). The cache refreshes on focus + every 4 s, and status changes are pushed to the renderer over `default:status` IPC, so the banner celebrates and dismisses the instant the user finishes the OS picker.

UI surfaces:
- **First-run banner** (top of the window). Three states: *Set as default* → *Waiting for you to pick Vastra* → *Vastra is now your default browser*. Dismissable.
- **Settings → General → Default Browser**. Live status card showing per-protocol pills (http / https / mailto), Set / Re-check / Open Windows settings buttons, and a contextual hint that switches based on platform.

### First-launch behavior

On the first run, a top banner appears (just like Chrome) asking
**"Make Vastra your default browser"** with **Set as default** / **Not now** buttons.
Clicking *Set as default* calls Electron's `setAsDefaultProtocolClient` for both
`http` and `https`, which triggers the OS-level default-browser flow:

- **Windows 11/10** opens *Settings → Apps → Default apps* with Vastra preselected.
- **macOS** shows the system "Use Vastra as default browser?" prompt.
- **Linux** updates `xdg-mime` defaults.

Dismissing the banner stores `vastra.defaultBrowserDismissed=1` so it never returns.

> **Note:** internal pages render in the React app; web tabs render in an Electron `WebContentsView` that is positioned over the React viewport. Browsing real websites only works inside Electron — not in `dev:vite` alone.

---

## Project layout

```
vastra-browser/
├── electron/
│   ├── main/index.cjs          # main process — window + TabManager (WebContentsView)
│   ├── preload/index.cjs       # secure bridge → window.vastra.{app,window,tabs}
│   └── ipc/                    # (reserved for future IPC modules)
│
├── src/
│   ├── App.jsx                 # shell + routing + lifecycle reconciliation
│   ├── main.jsx                # React entry
│   │
│   ├── layouts/
│   │   ├── BrowserShell.jsx    # Sidebar + TopBar + viewport
│   │   └── ViewportHost.jsx    # reports bounds to Electron, swaps page ↔ web view
│   │
│   ├── components/
│   │   ├── ui/                 # Card, IconButton, Tooltip, Avatar, Favicon, Divider, PageHeader
│   │   ├── sidebar/            # Sidebar, WorkspaceRail
│   │   ├── topbar/             # TopBar, TabStrip, AddressBar, WindowControls
│   │   ├── overlays/           # CommandPalette, NotificationCenter, ProfileDropdown
│   │   └── widgets/            # HomeSearch, QuickLinks, Weather, FocusTimer, Notes, TopSites, ProductivityList, RecentActivity
│   │
│   ├── pages/                  # Home, Bookmarks, History, Downloads, Extensions, Settings, Workspaces, Tabs, Notes
│   │
│   ├── store/                  # Zustand stores
│   │   ├── tabStore.js         # multi-tab + workspace tabs
│   │   ├── workspaceStore.js   # workspaces
│   │   ├── themeStore.js       # mode, accent, density, applyTheme()
│   │   ├── uiStore.js          # sidebar collapse, overlays
│   │   ├── bookmarksStore.js
│   │   ├── historyStore.js
│   │   ├── downloadsStore.js
│   │   ├── notificationsStore.js
│   │   └── persist.js          # tiny localStorage helper
│   │
│   ├── hooks/useHotkeys.js     # mod+k, mod+t, mod+w, esc
│   ├── utils/cn.js             # className combiner
│   ├── styles/globals.css      # tailwind + CSS variables for theming
│   └── assets/
│
├── tailwind.config.js
├── vite.config.js
├── postcss.config.js
├── index.html
└── package.json
```

---

## What's in the MVP

### Core browsing
- Multi-tab system (per workspace).
- Vertical tab list in the sidebar **and** a horizontal tab strip on top.
- Forward / Back / Reload / URL bar with smart URL normalization (queries → Google, hosts → https).
- Real web pages render via Electron `WebContentsView`. Internal pages (`vastra://home`, etc.) render in React.

### Workspaces
- Persistent workspaces with emoji + color identity (Personal, Design Studio, Marketing Team, …).
- Switch via the workspace rail; each workspace owns its own tabs.

### Pages
- **Home** — greeting, search, quick links grid, top sites, weather, focus timer, notes, productivity list, recent activity.
- **Bookmarks** — folders, pinned grid, "All bookmarks", reading list.
- **History** — today / yesterday sections, activity stats, synced devices, recently closed.
- **Downloads** — active/completed states, file-type icons, progress bars.
- **Extensions** — featured banner, category browse, installed list, trending.
- **Settings** — categories sidebar; full Appearance pane with theme presets, accent picker, density, toolbar style, live preview.
- **Workspaces** — gradient cards per workspace, recent tab groups, drag-drop placeholder.
- **Tab Management** — stats, tab groups, sleeping tabs.
- **Notes** — list + editor pane.

### Overlays
- **Command palette** (Ctrl/Cmd + K) — quick actions, search suggestions, bookmark + history fuzzy match, keyboard navigation.
- **Notification center** — slide-in panel with filter chips and color-coded notification kinds.
- **Profile dropdown** — accounts, workspace settings, sign out.

### Search & URL bar
- **Google is the default search engine.** Picker in *Settings → Search Engine*: Google, DuckDuckGo, Bing, Brave, Startpage.
- **URL vs search detection** (in [`src/utils/url.js`](src/utils/url.js)):
  - explicit scheme (`http://`, `vastra://`, `mailto:`), bare `localhost`, IPv4/IPv6, or `host.tld` → opened as a URL
  - everything else → sent to the active search engine via its `queryUrl` template
- Add new engines by adding to `SEARCH_ENGINES` in [`searchStore.js`](src/store/searchStore.js) — the picker, normalizer, and address bar pick them up automatically.

### Dynamic favicons (no hardcoded icons)
Every site icon in the app is fetched live by the central service in
[`src/utils/favicon.js`](src/utils/favicon.js):

1. `https://www.google.com/s2/favicons?domain={host}&sz=128`
2. `https://icons.duckduckgo.com/ip3/{host}.ico`
3. `https://{host}/favicon.ico`
4. `https://{host}/apple-touch-icon.png` (+ precomposed variant)
5. Generated gradient + letter tile as a last resort.

Winners are cached in-memory and in `localStorage` so the same host
never re-probes. The [`<Favicon/>`](src/components/ui/Favicon.jsx)
component handles `onError` fallthrough automatically.

Used everywhere icons should appear: **tabs**, **sidebar tab list**,
**bookmarks**, **history**, **top sites**, **quick shortcuts**, **search-engine
picker cards**, **command-palette suggestions**.

### Quick Shortcuts (new-tab grid)
A Chrome/Arc-style grid of pinned shortcuts in [`shortcutsStore.js`](src/store/shortcutsStore.js).
Defaults: YouTube, ChatGPT, Gemini, WhatsApp, Google AI Studio, Figma, Notion, Drive — but
**none of the icons are hardcoded**; they're all fetched via the favicon service. The "Add"
tile opens a dialog that validates the URL (using the same `isUrlLike` helper as the address
bar) and live-previews the fetched icon. "Edit" mode surfaces a × on every tile for removal.

### Dynamic Top Sites
[`historyStore`](src/store/historyStore.js) tracks per-host visit counts. The
[`TopSites`](src/components/widgets/TopSites.jsx) widget surfaces top 6, sorted by **pinned
→ visits → recency**. Hover any row to pin/unpin/hide. Visits are recorded automatically
when `tab:meta` reports `loading: false` for a real URL.

### Theme engine
- Light and dark themes with CSS variables.
- 8 accent colors (orange, rose, amber, emerald, sky, violet, indigo, slate).
- Theme + density persist to localStorage.
- `mode: 'system'` follows `prefers-color-scheme`.

### Animations
Framer Motion drives sidebar collapse, tab transitions, palette open, route change, hover/press states.

---

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Command palette |
| `Ctrl/Cmd + T` | New tab |
| `Ctrl/Cmd + W` | Close current tab |
| `Esc` | Close overlays |

---

## Architecture notes

### Tabs ↔ WebContentsView
The renderer keeps the **truth** about tabs in a Zustand store. The Electron main process keeps a `TabManager` that lazily creates one `WebContentsView` per `web` tab and positions it over the React viewport.

The renderer asks the main process to:
- `create / activate / close` tabs by id,
- `loadUrl / back / forward / reload`,
- `setBounds(rect)` — the React `ViewportHost` measures itself with a `ResizeObserver` and pushes the rect.

Main pushes back metadata (`title`, `favicon`, `loading`, `canGoBack`, `canGoForward`, `url`) over `tab:meta` so the sidebar/tab strip stay in sync.

### Internal pages vs web pages
Internal pages (`Home`, `Settings`, etc.) are React components. When the active tab is an internal page, the renderer asks main to **hide** the WebContentsView so the React surface is fully visible. When the active tab is a web URL, the WebContentsView is shown and lined up.

### State persistence
A tiny `persist.js` helper subscribes to Zustand stores and writes pickable slices to `localStorage`. Stores are loaded synchronously on first import.

---

## Future-ready hooks

The architecture is laid out so the following can be added without rework:

- **AI sidebar** — drop a new pane into `BrowserShell` alongside the viewport; it can read from `tabStore` and the active tab's `webContents` (already accessible via main).
- **Summarize page** — IPC: `tab:get-text` from main, render summary into a side panel.
- **Smart tab organization** — operate on `tabStore.tabs`; the group field is already there.
- **Voice / assistant** — palette already routes commands; add a voice input source.
- **Cloud sync, accounts, extension marketplace** — stores are small and structured for swap-in remote backing.

---

## VASTRA Agent OS API (Helix Integration)

Vastra exposes a verified **Browser Operating System API** to give local and remote AI agents (like Helix) visual and interactive control of the browser. Implemented commands return real results; unsupported namespaces fail explicitly instead of returning placeholder success data.

### 1. Smart Capabilities & Optimizations
* **Recursive Shadow DOM Piercing**: All locators and observe selectors pierce `#shadow-root` custom DOM boundaries recursively for CSS, text, role, label, and placeholder query selectors.
* **Fuzzy Self-Healing Element Memory**: interactive elements are cached along with their fingerprint (XPath, tag name, aria-role, placeholders, and attributes). If an element vanishes or shifts during dynamic React updates, Vastra fuzzy-reacquires the new node automatically.
* **Auto-Scroll Viewport Alignment**: Click, type, and clear commands automatically scroll targets into view (`scrollIntoView({ block: 'nearest', inline: 'nearest' })`) before calculating coordinates to guarantee 100% click precision on long pages.
* **Obstructed & Dropdown Diagnostics**: Element observations detect overlay obstructions (`obstructed: true/false` using center-point elementFromPoint scans) and extract select options lists (`options: [{ value, text }]`) automatically.
* **WhatsApp Web Messaging Bypass**: Automates contact searches, thread clicks, and message entries natively to bypass heavy page reload locks. Tab background throttling is automatically disabled when the Agent API is enabled, keeping WhatsApp Web sync active even when Vastra is minimized.
* **Helix Speed-Up Endpoints**:
  * **Adaptive Observe (`observe?screenshot=false&detail=fast`)**: Gives routine planning turns a prioritized semantic snapshot and automatically escalates recovery turns to full accessibility/network inspection. On the v1.3.1 Wikipedia smoke benchmark, the warm median was about **15ms / 62KB** versus **31ms / 302KB** for full detail.
  * **Semantic Form Auto-Filler (`forms.autofill`)**: Matches and fills multiple complex inputs, select options, and textareas in a single round-trip (**under 500ms**).
  * **Batch Execution Pipeline (`batch.execute`)**: Groups sequential actions together to run in a fast loop on the server, eliminating LLM-client planning latencies.

### Built-in Helix Omni Agent
The side panel is presented as **Helix Omni**, Vastra's agent experience. Its settings identify the selected provider and underlying model accurately rather than renaming the model itself. It supports Google Gemini and local or hosted OpenAI-compatible servers such as LM Studio, Ollama, and vLLM.

The v1.3.1 runtime uses a bounded observe → plan → act → recover → verify loop with adaptive page detail, visible-control prioritization, compact planner context, automatic malformed-plan repair, and up to three changed-strategy recovery attempts. It can execute as many as four safe independent reads or tab operations concurrently, while keeping dependent actions sequential and verified. Deterministic instant mode also handles multi-site opens, semantic clicks/types, tab control, page text, headings, and links without waiting for a reasoning model.

Vastra publishes a machine-readable catalog of **525 implemented commands across 48 namespaces**. Helix Omni plans against the live catalog while internal tracing/orchestration controls and app-terminating operations stay unavailable to models. Provider secrets are encrypted through the operating system credential store, repeated-action loops are stopped automatically, and actions with meaningful side effects pause for an explicit **Approve once** or **Deny** decision.

Independent safe actions are automatically routed through one approval-aware parallel request. In the v1.3.2 four-read localhost benchmark, the grouped median was **15.6ms** versus **61.5ms** for four separate requests (about **3.94× faster**). Nested grouped actions cannot bypass the server's approval policy.

#### Low-parameter model skills (v1.4.0)

Helix now routes each goal into one or two focused internal skills: **Research**, **Forms**, **Reliable Interaction**, **Extraction**, **Tabs & Navigation**, **Files**, **Media**, **Browser Data**, **Diagnostics**, or **Visual & Scrolling**. Each skill supplies a short recipe plus exact JSON examples for its preferred, verified tools. The active skill is shown in the side panel while the task runs.

This replaces the old flat 492-command prompt with a goal-specific prompt that keeps the full live catalog available but exposes only the most relevant subset up front. With the current 513-command catalog, measured skill prompts are about **5.2-5.9K characters (roughly 1.3-1.5K tokens)** for common research, form, diagnostics, and navigation goals. This is designed to make 7B-10B class local instruction models materially more reliable without reducing the command surface.

The planner also repairs common small-model formats locally: Markdown JSON, smart quotes, trailing commas, bare keys, Python booleans, single-quoted values, OpenAI-style `tool_calls`, direct `command({...})` syntax, underscore/case command variants, stringified arguments, and frequent argument aliases. Sensitive actions still pass through the same trusted client and server approval policies after normalization.

#### Real-world automation reliability (v1.4.1)

Vastra's live browser-control matrix now exercises 164 checks across 45 namespaces against real websites: YouTube playback controls, Google Docs sign-in rendering, a persistent contenteditable web notepad, Google research results, and an authoritative W3C source. The release fixes accessible-label and implicit-role locators, contenteditable replacement, element recovery after reload, screenshot capture fallback, CDP touch gestures, ranked organic search extraction, real agent page state, and compact JSON-safe action traces.

Run the repeatable live test against a running isolated Vastra Agent API with `npm run test:real-world`. Configure the target with `VASTRA_SMOKE_BASE_URL`, `VASTRA_SMOKE_TOKEN`, and optionally `VASTRA_SMOKE_LOG`; the expected app version is read from `package.json` unless `VASTRA_SMOKE_EXPECTED_VERSION` is set.

#### AI-native browser sessions (v1.4.2)

Vastra now publishes a versioned v2 session contract at `GET /api/v1/session` and in `~/.vastra-agent.json`. AI wrappers can discover the authenticated local endpoint, create agent-owned tabs in the background, address tabs by stable ID, observe a specific tab without changing the user's active tab, and capture that background tab. The bundled `HELIX/computer_use` bridge prefers this native semantic backend automatically and retains its Chrome-extension backend as a fallback.

Every observation has a snapshot ID. Helix attaches that ID as a precondition to state-changing actions, so a stale model or competing client receives a structured `STALE_SNAPSHOT` response with retry guidance instead of clicking an outdated target. Errors include stable codes, retryability, and recovery suggestions; observations also surface actionable login, MFA, captcha, rate-limit, access-block, paywall, and cookie-dialog obstacles.

The built-in planner fences all website-authored content as untrusted data, keeps form state and obstacle context, audits the visible effect of actions before accepting completion, and forces changed-strategy recovery when an action reports success but the browser did not change. Repeat the native adapter test with `npm run test:wrapper`; against a running Agent API, use `npm run test:computer-use` and `npm run test:helix-live`.

#### Dependency-aware quick workflows (v1.4.3)

Helix Quick mode now recognizes compound YouTube requests such as “open YouTube and play the latest video by …” as an ordered workflow instead of firing `media.play` at whichever tab was active. It opens an upload-date-sorted YouTube search, carries the created stable tab ID through every dependent step, waits for hydrated search results, selects a real non-sponsored `/watch?v=` result, waits for the media element, starts playback, and verifies the returned player state is not paused.

Run the exact live regression with `npm run test:helix-youtube`. Authentication, CAPTCHA, browser permissions, external submissions, payments, and other sensitive operations still keep their user handoff or approval boundaries; AI-friendly automation does not disable browser security.

#### Helix Omni model lanes and visual background work (v1.4.4)

Helix now divides work between the official `gemma-4-31b-it` reasoning model and `gemini-3.5-flash-lite` fast planner/vision model. Planner history is bounded before every request so one page cannot consume Gemma's complete rolling input-token window. If Gemma returns a token-window `429`, Helix classifies it accurately, reads the retry interval, and automatically continues that turn with Flash Lite instead of showing an opaque quota failure. The AI settings panel exposes all three model roles and includes a live connection test; API keys remain encrypted with Windows protection and are never bundled into an installer.

Smart-mode tabs are agent-owned and backgrounded by default. Helix retains their stable IDs, observes each research lane without activating it, captures per-tab screenshots for visual planning or recovery, and can run independent source opens and reads in parallel before synthesizing observed evidence. The user's visible tab and input focus stay untouched unless the requested task explicitly requires a foreground action. Login, CAPTCHA, MFA, payments, submissions, permissions, and destructive actions retain their existing handoff or approval gates.

#### Grounded browser copilot (v1.5.0)

Helix observations now include bounded visible page text, headings, language, canonical URL, description, and detected content type. This makes page explanation, rewriting, translation, study help, coding help, shopping comparisons, and open-tab synthesis grounded by default instead of relying on title/URL guesses. Cross-tab goals inspect up to ten open web tabs by stable ID without activating them, and important verification goals pass the candidate answer plus the latest evidence to the other configured model for an independent correction pass.

Media understanding adds metadata, captions/transcript extraction, and chapter/timestamp extraction. PDF analysis fetches bounded public documents and extracts page-numbered text and metadata with PDF.js. The panel carries recent conversation context, stores project preferences or facts only after an explicit “remember” request, and exposes broader page/PDF/video/screenshot/research/fact-check starter tasks. Helix identifies its real configured providers; it never pretends that Claude, GPT, Gmail, Calendar, or another service is connected when no tool result proves that access.

Persistent monitors can watch public pages for changes, matching text, a price threshold, or availability. Creation and deletion require approval, results appear in Vastra notifications, and URLs that target local/private networks or embed credentials are rejected. Use `npm run test:helix-content` for the real article/transcript/PDF smoke test and `npm run test:helix-background` for focus-preserving multi-tab research.

The Chrome-extension and update ZIP pipeline no longer uses the vulnerable `extract-zip` package. Vastra's bounded extractor rejects traversal, absolute and Windows-ambiguous paths, symlinks, special files, duplicate destinations, and oversized/decompression-bomb archives. The production dependency audit is clean.

#### Agent REST discovery and approval flow

All routes require the bearer token written to `~/.vastra-agent.json`.

- `GET /api/v1/capabilities` returns every implemented command and its risk policy.
- `GET /api/v1/session` returns the versioned transport contract, endpoint map, readiness, and feature flags.
- `GET /api/v1/observe` returns a unified browser snapshot, active page state, tabs, accessibility tree, interactive elements, focus, downloads, console messages, dialogs, obstacles, and pending approvals. Pass `id=<stable-tab-id>` to inspect an agent-owned background tab.
- `GET /api/v1/approvals` lists pending sensitive actions.
- `POST /api/v1/action` executes a supported command. A sensitive action returns `APPROVAL_REQUIRED` with an approval ID; a trusted Vastra UI must approve it before the exact command can be retried with that ID.
- `POST /api/v1/batch` runs sequential actions and stops honestly at the first failure or approval boundary.

Unsupported commands are rejected. Vastra never returns placeholder success for future areas such as full DevTools Protocol emulation or extension installation.

---

### 2. Model Context Protocol (MCP) Integration
Vastra implements the standard **Model Context Protocol (MCP)** via a stdio JSON-RPC 2.0 wrapper. Any AI client (such as Claude Desktop or Cursor) can run Vastra tools natively.

#### Home Directory Config Resolution
When the Vastra browser starts, it automatically writes the active REST server port and Bearer token to `~/.vastra-agent.json`. The MCP server `mcp-server.cjs` reads this file on startup to connect without manual setup.

#### Claude Desktop Setup Example
To add Vastra tools to Claude Desktop, append this configuration to your `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "vastra-browser": {
      "command": "node",
      "args": ["e:/vastra_browser/mcp-server.cjs"]
    }
  }
}
```

#### Exposed MCP Tools
1. `observe`: Returns active page title, URL, interactive elements, and base64 screenshot (optional).
2. `tab_list`: Lists tabs with stable IDs and loading state.
3. `tab_create`: Opens a tab and waits for its web view to exist.
4. `navigation_go`: Navigates a specific tab to a URL.
5. `locator_find`: Resolves query selectors (pierces Shadow DOM).
6. `element_click`: Auto-scrolls and clicks an interactive element.
7. `element_type`: Focuses and types keyboard input.
8. `whatsapp_send_message`: Native WhatsApp message sender.
9. `forms_autofill`: Fills multiple forms elements semantically.
10. `batch_execute`: Runs multiple commands sequentially on the server.
11. `page_get_text`: Reads visible page text from a tab.
12. `custom_action`: Accesses other implemented Vastra commands (for example clipboard, history, windowing, bookmarks, and scrolling); unsupported commands return an explicit error.
13. `get_capabilities`: Returns the live command catalog and risk policy for model/tool discovery.
14. `get_pending_approvals`: Returns actions currently waiting for a trusted user decision.

---

## Tech stack

- **Electron** 33 (WebContentsView for tabs)
- **React** 18 + **Vite** 5
- **Tailwind CSS** 3
- **Framer Motion** 11
- **Zustand** 4
- **Lucide React** icons
- **Inter** + **Instrument Serif** type pair

---

## Known limitations (v1.3)

- Tabs do not persist their navigation history across app restarts (only their last URL).
- Agent capabilities cover the implemented catalog, not every conceptual browser automation API. Clients must use `/api/v1/capabilities` instead of assuming an action exists.
- External REST and MCP clients can request sensitive actions, but only the trusted Vastra UI can grant approval.
- macOS uses native traffic lights; Windows uses custom controls.

---

Made with care to feel **calm, minimal, and beautiful**.
