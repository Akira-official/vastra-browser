# Vastra Mobile — Product & Engineering Plan

> **The calm browser, in your pocket.**
> This plan turns the promises on the Android page of the website into a buildable product and
> places it inside one Vastra ecosystem: desktop, phone, website and Helix working as one cloth.

Status: draft v1 · Written 2026-11-01 · Owner: Vyoma Group
Targets: **closed beta Feb 2027**, **open beta Apr 2027**, **Google Play mid-2027**. iPhone follows.

---

## 0. What we already promised in public (non-negotiable)

The Android page is live, so these are commitments, not ideas:

| Promise | What it means for the build |
| --- | --- |
| Free, like the desktop app | No paywall, no "Pro" tier for core browsing or Helix with your own key |
| **No account needed** | Every feature works signed out. Sync uses device pairing, not a login |
| Android 10 and newer | `minSdk 29` |
| Carry on from your PC, end-to-end encrypted | Pair by QR code. Nothing readable is stored on a Vastra server |
| Helix waits for your tap before anything that matters | Approval sheet before submit, buy, send, sign in or delete |
| Bottom-first, one hand, swipe tabs and workspaces | Address bar, tabs and menus at the bottom; gestures are first-class |
| Warm paper new tab with live widgets | Weather, focus timer, tasks, news, arranged by the user |
| True incognito with tracker and ad blocking on by default | Memory-only private tabs; blocking on everywhere |
| No analytics; passwords encrypted with the phone's secure hardware | Android Keystore (StrongBox where present); no telemetry SDKs |

If a later decision conflicts with this table, the table wins or the website changes first.

---

## 1. Product principles

1. **Calm over clever.** One primary action per screen. Motion that explains, never decorates.
2. **The thumb decides the layout.** Anything used more than once a minute lives in the bottom third.
3. **Same cloth, new shape.** It must feel unmistakably Vastra (paper, ink, ember orange, Playfair headings) but it is *rewoven* for touch, not a shrunken desktop.
4. **Helix does, you decide.** Helix can read, open, compare and fill. You tap to commit.
5. **Private by default, not by setting.** Blocking on, no account, no analytics, incognito that truly forgets.
6. **Fast is a feature.** Cold start < 1.2 s on a mid-range phone, new tab < 150 ms, 60 fps scrolling.

---

## 2. Who it's for

| Person | A typical moment | What wins them |
| --- | --- | --- |
| **The desktop Vastra user** | Leaves the desk mid-research and wants the same tabs on the bus | Send-to-phone in one tap, workspaces that match |
| **The busy student / professional** | "Compare these three laptops under ₹70k" between classes | Helix compare cards, reading mode, summaries |
| **The privacy-minded switcher** | Tired of ads, trackers and sign-in walls on Chrome | Blocking by default, no account, real incognito |
| **The regional-language reader** | Reads news in Hindi, Kannada or Tamil | Translate-on-select, read aloud, large text that holds layout |

Design for a ₹12–18k Android phone on 4G first. Flagships get the polish for free.

---

## 3. Information architecture

```
Vastra (Android)
├── Browse                ← the web page, full bleed
│   ├── Bottom bar        address · tabs count · Helix · menu
│   ├── Tab switcher      grid of cards, grouped by workspace
│   └── Page tools        find, reader, translate, desktop site, share, send to PC
├── New tab ("Home")      greeting · search/ask · widgets · continue-from-PC
├── Helix                 chat sheet · tasks running · approvals · history
├── Library               bookmarks · history · downloads · reading list · notes
├── Devices               paired PCs/phones · send/receive tabs · pairing QR
└── Settings              privacy · Helix & AI · appearance · search · passwords · about
```

Five places, never more than two taps deep. The desktop's Workspaces, Notes and Passwords pages fold into **Tab switcher**, **Library** and **Settings** respectively.

---

## 4. The core screens

### 4.1 Bottom bar (the heart of the app)

```
┌──────────────────────────────────────────┐
│                web page                  │
│                                          │
├──────────────────────────────────────────┤
│ 🔒 vyomagroup.online          ⟳          │  ← address pill (tap to edit)
│  ‹    ›     [ 7 ]     ✦ Helix     ⋯      │  ← back · fwd · tabs · Helix · menu
└──────────────────────────────────────────┘
```

- **Collapses on scroll down, returns on scroll up** or on a tap near the bottom edge. Collapsed state is a 28 dp strip showing the domain.
- **Swipe left/right on the address pill** → previous/next tab (with a peek of the neighbour card).
- **Swipe up on the address pill** → tab switcher. **Long-press** → paste & go / copy link / share.
- **Helix button** glows ember when a task is running; badge when an approval is waiting.
- Optional **top-bar mode** in Settings for people who want it — the desktop's Top/Side tab switch, translated.

### 4.2 Address entry

Full-screen sheet rising from the bottom; keyboard opens instantly; the field sits *above* the keyboard (thumb-reachable).

- Suggestions ordered: open tabs → bookmarks → history → search → **"Ask Helix: …"** as the last row (mirrors desktop Ctrl+K).
- Quick chips above the keyboard: `/` `.com` `.in` `www.` and a mic button.
- Clipboard link chip ("Go to copied link") appears for 60 s after copying a URL.

### 4.3 Tab switcher

- **Grid of live thumbnails** (2 columns portrait, 3–4 landscape/tablet).
- **Workspace rail at the top**: pill chips (Personal · Work · Study · + New), each with its accent colour. Swipe horizontally across the whole grid to change workspace.
- **Swipe a card sideways to close**, undo snackbar for 5 s. Drag to reorder; drag onto another card to make a group.
- Header actions: *Close all in workspace*, *Incognito* toggle (switches the whole switcher to a dark ink grid), *Search tabs*.
- **"From your PC" strip** at the very top when a paired desktop has open tabs: horizontally scrolling mini-cards.

### 4.4 New tab ("Home")

Warm `--paper` background, Playfair greeting, as on the Android page mock-up.

```
 Good evening, Aarav
 Saturday, 31 October

 ┌ Search or ask Helix ──────────── 🎙 ┐

 [ Bengaluru 24° ]  [ Focus 25:00 ]
 [ Tasks · 3 left ]  [ News · 5 new ]

 Continue from Vyoma-PC
 ▢ Pixel 10 review   ▢ Flight to Goa   ▢ +3

 Top sites  ◯ ◯ ◯ ◯ ◯ ◯ ◯ ◯
```

- Widgets are **cards on a 2-column grid**; long-press enters edit mode (drag, resize 1×1 / 2×1, remove, add).
- Everything above renders from local state → shows instantly, then refreshes.
- Name is optional; without it, greeting is just "Good evening".

### 4.5 Helix sheet

A bottom sheet with three detents: **peek** (one line: running task or prompt), **half** (chat), **full** (chat + sources + history).

- Quick action chips above the input: **Summarise page · Compare tabs · Translate · Explain · Research**.
- **Select text on any page** → floating mini toolbar: Explain · Summarise · Translate · Ask (same actions as desktop 1.14).
- **Compare** produces a swipeable card stack per item, then a verdict card and a table that scrolls horizontally.
- **Research** shows numbered citations; tapping a number opens the source in a new background tab.
- **Watch Helix work**: while acting on a page, the page edge glows ember, the target element gets a soft outline, and a persistent **Stop** pill floats above the bottom bar. Exactly the desktop language.
- **Approval sheet** before any consequential step:

```
 Helix wants to:  Submit the booking form
 ─────────────────────────────────────────
 Restaurant  Toit, Indiranagar
 When        Fri 8:00 pm · 2 people
 Shares      Your name and phone number
 ─────────────────────────────────────────
 [ Not now ]                [ Approve ]
```

  Approve needs a deliberate tap (no swipe-to-approve); biometric confirmation for payments and passwords.

### 4.6 Devices (Vastra Link)

- **Pair**: desktop shows a QR in *Settings → Devices*; phone scans it. Done in under 10 s. Also works the other way.
- After pairing: *Send this tab* in the share sheet and page menu; incoming tabs arrive as a quiet notification ("Pixel 10 review from Vyoma-PC — Open").
- See the other device's open tabs (opt-in per device), not its history.
- Unpair from either side; keys are wiped on both.

### 4.7 Settings

Grouped like desktop, flattened for touch: **Privacy & blocking · Helix & AI · Appearance · Search engine · Passwords & autofill · Devices · Downloads · Accessibility · About & updates**.

- **Helix & AI** mirrors desktop 1.14: one-tap presets (Gemini, OpenAI, Claude, OpenRouter, Groq), plus "Use my PC's Helix" when paired, so a local Ollama on the desktop can serve the phone over the encrypted link.
- Keys live in Keystore-encrypted storage, never in plain prefs, never in backups.

---

## 5. Interaction & motion

| Gesture | Where | Result |
| --- | --- | --- |
| Swipe ← / → on address pill | Browse | Previous / next tab |
| Swipe ↑ on address pill | Browse | Tab switcher |
| Swipe ↓ from top of page | Browse | Pull to refresh (ember spinner) |
| Edge swipe from left/right | Browse | Back / forward (system predictive back) |
| Swipe card sideways | Tab switcher | Close tab (undo) |
| Horizontal swipe on grid | Tab switcher | Change workspace |
| Long-press link | Page | Open in background · in incognito · send to PC · ask Helix about it |
| Long-press Helix button | Anywhere | Voice prompt |

Motion rules:

- **Durations**: 120 ms (micro), 220 ms (sheets), 320 ms (screen). Easing: the desktop's `--ease` curve, re-expressed as a Compose spring with no overshoot on content and a slight one on the Helix glow.
- **Shared-element transitions** between tab card ↔ page and widget ↔ its full view.
- Honour *Remove animations*: every transition falls back to a 90 ms fade.
- **Haptics**: light tick on tab switch, medium on close, a confirm pattern only on Approve.

---

## 6. Visual design system — "Paper & Ember" for touch

One token source drives desktop CSS, the website and Android (see §9.3).

| Token | Light | Dark ("Night loom") |
| --- | --- | --- |
| `paper` (background) | `#FAF8F5` | `#14110D` |
| `paper-2` (sunken) | `#F3EDE4` | `#1E1A15` |
| `card` | `#FDFCFA` | `#231E18` |
| `ink` (text) | `#1A1714` | `#F0ECE6` |
| `ink-2` (secondary) | `#4A4540` | `#B5AEA6` |
| `line` | `#E4DED6` | `#2E2822` |
| `ember` (accent) | `#E8622A` | `#F2A65A` (saffron reads better on dark) |
| `ember-soft` | `rgba(232,98,42,.09)` | `rgba(242,166,90,.12)` |

- **Type**: Playfair Display for greetings and section titles only; DM Sans for everything else; JetBrains Mono for URLs in the editor. Scale 12 / 14 / 16 / 20 / 28 / 34 sp; body 16 sp minimum. Support 200 % font scale without clipping.
- **Shape**: 18 dp card radius (matches `--r`), 28 dp sheet top corners, pill buttons.
- **Material You**: offer "Use wallpaper colours" as an option that replaces only `ember`; paper and ink stay Vastra.
- **Workspace accents** reuse the desktop palette so a workspace is the same colour everywhere.
- **Contrast**: all text ≥ 4.5:1, icons ≥ 3:1, checked in both themes in CI (screenshot tests).
- **Touch targets** ≥ 48 dp; no two targets closer than 8 dp.

---

## 7. Accessibility & inclusion (launch blockers, not polish)

- Full TalkBack support: every control labelled, logical focus order, custom actions on tab cards (Close, Move to workspace).
- Font scale to 200 %, display size max, and bold text all keep the bottom bar usable.
- Helix answers can be **read aloud**; voice input for prompts and address bar.
- **Translate page** and translate-on-select with Indian languages first-class (Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati).
- Reduced-motion and high-contrast themes.
- Left-handed mode: mirrors the Helix and tabs buttons.

---

## 8. Engineering architecture

### 8.1 The engine decision

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| **Android System WebView** | Tiny APK, fast to build | Google blocks OAuth in WebViews (`disallowed_useragent` — the same wall in TOBEFIXED #2), no extensions, weak control over storage and private mode | ❌ Not a real browser |
| **GeckoView** (Mozilla) | Real browser engine; Google sign-in works; built-in Enhanced Tracking Protection; private browsing; WebExtensions API usable for Helix content scripts and blocking; MPL-2.0 | Bigger APK (~60 MB); some sites tuned for Chromium | ✅ **v1 engine** |
| **Chromium fork** | Same engine as desktop Electron; best site compatibility | Huge build infra, months of setup, security patch treadmill every 4 weeks | ⏳ Re-evaluate after 1.0 |

**Decision: GeckoView for v1**, behind an `Engine` interface (load, navigate, evaluate, find, print, session state) so a Chromium backend can be swapped in later without touching UI.

### 8.2 Stack

- **Kotlin + Jetpack Compose**, Material 3 foundation with Vastra tokens.
- **Architecture**: single-activity, unidirectional data flow (ViewModel + `StateFlow`), modules:

```
:app                  composition root, navigation
:core:design          tokens, components (BottomBar, Sheet, TabCard, WidgetCard)
:core:engine          Engine interface + GeckoView implementation
:core:data            Room DB (tabs, history, bookmarks, workspaces, notes), DataStore prefs
:core:crypto          Keystore wrapper, libsodium bindings
:feature:browse       page host, bottom bar, page tools
:feature:tabs         switcher, workspaces, groups
:feature:home         new tab + widgets
:feature:helix        chat, actions, agent runner, approvals
:feature:link         pairing, send/receive, remote tabs
:feature:library      bookmarks, history, downloads, reading list, notes
:feature:settings
```

- **Blocking**: GeckoView ETP (strict) + a bundled filter list engine (EasyList/EasyPrivacy + an India-focused list) updated from our own CDN, signed.
- **Passwords & autofill**: Room + SQLCipher, key in Keystore/StrongBox, biometric unlock; registers as an Android Autofill service so it also works in other apps (opt-in).
- **Downloads**: system DownloadManager with our own progress UI; scoped storage.
- **Updates**: Google Play in-app updates; F-Droid-style direct APK on vastra.vyomagroup.online with signature check for users without Play.

### 8.3 Helix on the phone

Three ways to run, chosen automatically and shown to the user:

1. **Your key, direct** — same providers and presets as desktop (`helixDirect.js` logic ported to Kotlin; model fallback chain included, e.g. fast model for quick answers, retry on another model on error).
2. **Your PC's Helix** — when paired, requests go over Vastra Link to the desktop, which can use local Ollama/LM Studio. Nothing leaves your devices.
3. **On-device (later)** — Gemini Nano via AICore on supported phones for summarise/translate offline.

Page actions use a bundled **WebExtension** (content script) for read-DOM, highlight, click, type, scroll — the same tool schema as the desktop agent and the Agent API, so prompts and tests are shared. Conversation trimming (the 1.14 "conversation too large" fix) is part of the shared core from day one.

### 8.4 Vastra Link — accountless, end-to-end encrypted sync

- **Pairing**: QR contains a one-time X25519 public key + short code. Devices derive a shared key (Noise `XX` handshake pattern via libsodium). User confirms a 4-emoji fingerprint on both screens.
- **Transport**: same Wi-Fi → direct (mDNS discovery). Elsewhere → a **stateless relay** (WebSocket, forwards ciphertext only, holds nothing at rest, messages expire in ≤ 24 h if the peer is offline). Run it on our own hosting; open-source its code so "nothing stored" is checkable.
- **What syncs (v1)**: send-a-tab, open tabs list, bookmarks, workspaces (names/colours). **Later**: history (opt-in), passwords (opt-in, separate confirmation), Helix chats.
- **Conflict model**: per-record last-writer-wins with Lamport clocks; bookmarks as a CRDT tree.
- **Desktop side**: a new `link` module in Electron main + a Devices page in Settings. This is the single biggest desktop change the mobile app needs.

### 8.5 Performance budgets (enforced in CI with Macrobenchmark)

| Metric | Budget (mid-range, e.g. Galaxy A15) |
| --- | --- |
| Cold start to usable new tab | ≤ 1.2 s |
| Warm start | ≤ 400 ms |
| Tab switch (cached) | ≤ 100 ms |
| Jank on tab switcher scroll | < 1 % frames > 16 ms |
| Memory with 10 tabs | ≤ 450 MB, background tabs discarded with snapshot restore |
| APK download size | ≤ 75 MB (App Bundle, per-ABI splits) |

### 8.6 Privacy & security

- No analytics or crash SDKs with network access. Crash reports are **opt-in per crash**, shown to the user before sending.
- Incognito: separate GeckoView session with `usePrivateMode`, `FLAG_SECURE` on its screens, no thumbnails written to disk, cleared on last private tab close.
- Safe Browsing via GeckoView's built-in protection.
- Security review + external pen test before open beta; publish a short security whitepaper next to `architecture.html`.

### 8.7 Quality

- Unit tests (JUnit), UI tests (Compose testing), screenshot tests (Paparazzi) for both themes and 3 font scales, Macrobenchmark perf tests.
- **Shared contract tests** with desktop for the Helix tool schema and the Link protocol (one JSON fixture set, run in `npm test` and Gradle).
- Device lab: 1 low-end (Android 10, 3 GB), 1 mid-range, 1 Pixel, 1 tablet/foldable.

---

## 9. The Vastra ecosystem

```
                ┌───────────────────────────┐
                │  vastra.vyomagroup.online │  download · changelog · docs · Link relay
                └─────────────┬─────────────┘
                              │ updates / releases
   ┌──────────────────┐   Vastra Link (E2E)   ┌──────────────────┐
   │ Vastra Desktop   │◄─────────────────────►│ Vastra Android   │
   │ Win · Linux · Mac│   tabs · bookmarks    │ (iOS next)       │
   └───────┬──────────┘   Helix relay         └───────┬──────────┘
           │                                          │
   ┌───────▼──────────┐                      ┌────────▼─────────┐
   │ Agent API + MCP  │◄── Claude Code,      │ Helix core       │
   │ (local, opt-in)  │    Cursor, Desktop   │ (shared schema)  │
   └───────┬──────────┘                      └──────────────────┘
           │
   ┌───────▼──────────┐
   │ HELIX companion  │  Python computer-use helper on the PC
   └──────────────────┘
```

### 9.1 Ecosystem principles

1. **Your devices are the cloud.** Pairing, not accounts. A Vastra account may exist one day only as an *optional* convenience, never a requirement.
2. **One Helix brain, many hands.** Same tools, prompts, approval rules and provider presets on every platform.
3. **One look.** Same tokens, icons and voice everywhere.
4. **Open edges.** Agent API, MCP bridge and the Link relay are documented and testable by outsiders.

### 9.2 Cross-device moments to nail

| Moment | Experience |
| --- | --- |
| Leave the desk | Phone shows "Continue from Vyoma-PC" with the last 3 tabs on the new tab page |
| Found it on the phone | Share sheet → *Send to Vyoma-PC*; it opens on the PC when you sit down |
| Helix on the go, power at home | Phone asks, the PC's local model answers over Link |
| Copy here, paste there | Opt-in universal clipboard for links and short text, E2E encrypted |
| Approve from your pocket | A long Helix task on the PC asks for approval on the phone (notification with Approve / Not now) |
| Lost phone | Unpair it from the desktop; its keys stop working immediately |

### 9.3 Shared pieces to extract (desktop repo work)

| Package | Contents | Used by |
| --- | --- | --- |
| `vastra-tokens` | Colours, type, radii, motion as JSON → CSS vars / Compose theme / site CSS | Desktop, Android, website |
| `helix-spec` | Tool schema, system prompts, provider presets, model fallback rules, approval policy, fixtures | Desktop, Android, Agent API, MCP bridge |
| `vastra-link` | Protocol spec, test vectors, relay server | Desktop, Android, relay |
| `vastra-icons` | Line-art icon set as SVG → Android vector drawables | All |

### 9.4 Later on the map

- **iPhone/iPad** (must use WKWebView by App Store rules; reuse Compose-designed flows and the Link + Helix specs).
- **macOS** desktop build (already marked "soon" on the site).
- **Vastra Lite** web extension for people who can't switch browsers yet — Helix + Link in Chrome/Edge.
- **Wear OS** tile: Focus timer and Helix approvals.

---

## 10. Roadmap

Aligned with the public roadmap (Design ✅ → Engine & sync → Early beta early 2027 → Google Play 2027).

### Phase 1 — Foundation (Nov–Dec 2026)
- Extract `vastra-tokens` and `helix-spec` from the desktop repo.
- Android project skeleton, design system components, GeckoView engine module.
- Browse + bottom bar + address entry + tab switcher (single workspace).
- Spec and test vectors for Vastra Link; relay prototype.
- **Exit:** daily-driveable internal build for browsing.

### Phase 2 — Make it Vastra (Jan 2027)
- Workspaces, new tab widgets, library, incognito, blocking, passwords.
- Desktop: Devices page + Link module; send-a-tab both ways.
- Helix: chat, summarise, translate, select-text toolbar with your own key.
- **Exit:** closed beta build, all promises in §0 working.

### Phase 3 — Closed beta (Feb–Mar 2027)
- 50–100 testers, mostly existing desktop users (invite from the desktop app's notification centre).
- Helix page actions + approval sheet, compare, research with sources.
- "Use my PC's Helix" over Link.
- Accessibility audit, perf budgets green, security review.
- **Exit:** crash-free sessions ≥ 99.5 %, no P0/P1 bugs open.

### Phase 4 — Open beta (Apr–May 2027)
- Play Store open testing + direct APK on the site; android.html switches from "Coming soon" to "Join the beta".
- Remote tabs, synced bookmarks, Indian-language translate polish, tablet/foldable layouts.
- External pen test.

### Phase 5 — 1.0 on Google Play (mid-2027)
- Store listing, screenshots in the Paper & Ember style, a 30 s phone cut of the existing trailer (the trailer itself stays as it is).
- Changelog entry, site download page updated, desktop prompt: "Get Vastra on your phone" with the pairing QR.

---

## 11. Success measures

| Measure | Target at 1.0 |
| --- | --- |
| Crash-free users | ≥ 99.5 % |
| Play rating | ≥ 4.5 |
| Desktop users who pair a phone within 30 days | ≥ 25 % |
| Weekly users who run a Helix action | ≥ 40 % |
| Cold start (mid-range) | ≤ 1.2 s |
| Accessibility audit | 0 blocking issues |

Measured **without analytics**: Play Console vitals, voluntary in-app surveys, beta feedback form, and relay connection counts (no content, no identifiers).

---

## 12. Risks

| Risk | Mitigation |
| --- | --- |
| GeckoView site-compat gaps on Indian banking/UPI sites | Compat test list of top 100 Indian sites in CI; "Open in another app" fallback; keep the `Engine` interface so Chromium is an option |
| Relay abuse or cost | Rate limits per pairing ID, ciphertext size caps, stateless design keeps cost tiny |
| BYO-AI keys are confusing for new users | Free Gemini setup walk-through in onboarding; "Use my PC's Helix" when paired |
| Small team, two platforms | Shared specs, contract tests, ship fewer features done well; iOS waits for Android 1.0 |
| Model provider changes break presets (already seen in 1.14) | Fetch model lists on connect instead of hard-coding; fallback chain |

---

## 13. Open decisions

1. GeckoView now vs. Chromium later — confirm the v1 choice above.
2. Relay hosting: Hostinger VPS vs. a small serverless host.
3. Whether to ship history sync in 1.0 or after.
4. App name in the store: "Vastra" vs. "Vastra Browser".
5. Minimum model for on-device Helix (Gemini Nano availability by device).

---

## 14. First two weeks — concrete tasks

- [ ] Create `vastra-android` repo; Gradle modules per §8.2; CI with lint, unit, screenshot tests.
- [ ] Generate Compose theme from `vastra-tokens.json`; build BottomBar, Sheet, TabCard, WidgetCard.
- [ ] GeckoView engine module: load, navigate, progress, back/forward, session restore.
- [ ] Bottom bar with collapse-on-scroll and swipe-to-switch-tab.
- [ ] Tab switcher grid with close-swipe and undo.
- [ ] Draft `vastra-link` protocol doc + test vectors; desktop spike that shows a pairing QR.
- [ ] Port provider presets + model fallback from desktop into `helix-spec` JSON, with the 1.14 fixes included.
