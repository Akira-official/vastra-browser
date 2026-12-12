package online.vyomagroup.vastra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.Tab
import online.vyomagroup.vastra.data.Store
import org.mozilla.geckoview.GeckoView
import kotlin.math.abs
import kotlin.math.roundToInt

/** Which overlay is up. Only one sheet at a time keeps the screen calm. */
class Ui {
    var address by mutableStateOf<String?>(null)
    var tabs by mutableStateOf(false)
    var helix by mutableStateOf(false)
    var helixSeed by mutableStateOf<String?>(null)
    var menu by mutableStateOf(false)
    var find by mutableStateOf(false)
    var tasks by mutableStateOf(false)
    var screen by mutableStateOf<String?>(null) // "library" | "history" | "settings"
    var addressActions by mutableStateOf(false)
    var shield by mutableStateOf(false)
    var speed by mutableStateOf(false)
    var save by mutableStateOf(false)
    var reader by mutableStateOf<ReaderDoc?>(null)
    var whatsNew by mutableStateOf(false)
    var themes by mutableStateOf(false)
    var crash by mutableStateOf<String?>(null)
    var editBookmark by mutableStateOf<String?>(null)
    var recentlyClosed by mutableStateOf(false)
    var siteActions by mutableStateOf<online.vyomagroup.vastra.data.Visit?>(null)
    /** Where Back goes from a screen opened inside Settings (Add-ons, Autofill). */
    var screenBack: String? = null
    /** Horizontal drag on the bar, for the live peek of the neighbouring tab. */
    var peekDx by mutableStateOf(0f)
}

/** Opens reader mode for the current page (asks the page helper for the article). */
fun openReader(browser: Browser, ui: Ui) {
    val t = browser.current ?: return
    browser.readArticle(t) { a ->
        if (a == null || (a.optJSONArray("blocks")?.length() ?: 0) == 0) browser.toast("This page doesn't have an article to read")
        else ui.reader = ReaderDoc(t.url, a, saved = false)
    }
}

/** One row, like Chrome: address · tabs · menu. Back is the system gesture. */
private val RowH = 64.dp

/** The quick, no-bounce spring every surface moves on. Feels instant without snapping. */
fun <T> vSpring() = spring<T>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 700f)

@Composable
fun VastraRoot(browser: Browser, onVoice: (onText: (String) -> Unit) -> Unit, onShare: (String, String) -> Unit) {
    val store = browser.store
    val ui = remember { Ui() }
    val tab = browser.current
    val private = tab?.private == true
    browser.onRequestHelix = { text -> ui.helixSeed = text; ui.helix = true }
    // Last tab closed: open a clean one and put the cursor in the address bar.
    browser.onFreshStart = { ui.tabs = false; ui.menu = false; ui.address = "" }

    VastraTheme(store.theme, private) {
        val c = V.c
        val ctx = androidx.compose.ui.platform.LocalContext.current
        val density = LocalDensity.current
        val navInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val statusInset = statusBarHeight()
        val imeOpen = WindowInsets.ime.asPaddingValues().calculateBottomPadding() > 80.dp
        val pageMode = tab != null && !tab.isHome
        // Tablets and wide split screens: tab strip + address bar across the top, always shown, like Chrome on big screens.
        val wide = isWide()
        val topBar = store.barTop || wide
        val stripH = if (wide) 46.dp else 0.dp
        val barTotal = if (topBar) RowH + statusInset + stripH else RowH + navInset
        val visible = !browser.fullscreen && !browser.capturing && !browser.inPip && (wide || !(imeOpen && pageMode && !topBar)) &&
            (wide || !pageMode || browser.barShown > 0.5f || (tab?.loading == true && tab.progress < 25))
        // Bar slides with a transform only (no relayout), so scrolling stays on the fast path.
        val shown by animateFloatAsState(if (visible) 1f else 0f, vSpring(), label = "bar")

        val haptic = LocalHapticFeedback.current
        BackHandler(enabled = ui.screen != null || ui.tabs || ui.menu || ui.find || ui.tasks || browser.fullscreen || tab?.canBack == true || (tab != null && !tab.isHome)) {
            when {
                browser.fullscreen -> tab?.session?.exitFullScreen()
                ui.screen != null -> ui.screen = null
                ui.menu -> ui.menu = false
                ui.tasks -> ui.tasks = false
                ui.tabs -> ui.tabs = false
                ui.find -> { ui.find = false; tab?.session?.finder?.clear() }
                else -> if (!browser.back() && tab != null && !tab.isHome) browser.goHome()
            }
        }

        LaunchedEffect(Unit) {
            browser.updater.check()
            // What's new after an update (fresh installs just remember the version).
            val v = online.vyomagroup.vastra.BuildConfig.VERSION_CODE
            if (store.lastSeenVersion == 0) store.lastSeenVersion = v
            else if (store.lastSeenVersion < v) { store.lastSeenVersion = v; ui.whatsNew = true }
            // A crash last time? Offer the saved report once.
            val f = java.io.File(ctx.filesDir, "last-crash.txt")
            if (f.exists()) { ui.crash = runCatching { f.readText() }.getOrNull(); f.delete() }
        }
        // Back from a provider's key page with a key copied: connect Helix in one tap, from anywhere.
        val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
        val scope = androidx.compose.runtime.rememberCoroutineScope()
        val offeredClips = remember { HashSet<String>() }
        LaunchedEffect(Unit) {
            lifecycle.currentStateFlow.collect { st ->
                if (st != androidx.lifecycle.Lifecycle.State.RESUMED || store.aiKey.isNotBlank() || ui.screen == "settings") return@collect
                delay(500)
                val clip = runCatching {
                    (ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).primaryClip?.getItemAt(0)?.text?.toString()?.trim()
                }.getOrNull().orEmpty()
                val p = online.vyomagroup.vastra.helix.detectProvider(clip) ?: return@collect
                if (!offeredClips.add(clip)) return@collect // offer each copied key once
                browser.toast("Connect Helix with the ${online.vyomagroup.vastra.helix.providerOf(p).label} key you copied?", "Connect" to {
                    scope.launch {
                        val err = browser.connectHelix(p, clip)
                        if (err == null) { browser.toast("Helix is connected. Ask it anything."); ui.helix = true } else browser.toast(err)
                    }
                })
            }
        }
        // Just signed in to Vastra with Google: sign the tabs in too (Google's page, once), like Vastra for PC.
        LaunchedEffect(browser.google.wantsWebSignIn) {
            if (browser.google.wantsWebSignIn) {
                browser.google.wantsWebSignIn = false
                if (!browser.google.webSignedIn) { ui.screen = null; ui.menu = false; browser.signInToGoogleSites() }
            }
        }
        browser.onOpenDownload = { t -> openTask(ctx, browser, t) }
        LaunchedEffect(browser.pendingScreen) { browser.pendingScreen?.let { ui.screen = it; browser.pendingScreen = null } }
        LaunchedEffect(browser.pendingAction) {
            when (browser.pendingAction) {
                "search" -> ui.address = ""
                "helix" -> ui.helix = true
                "research" -> { openHelixInResearch(true); ui.helix = true }
                "scan" -> scanQr(browser)
                "voice" -> onVoice { browser.load(it) }
                "themes" -> ui.themes = true
                "ai" -> AIPlace.show(ctx, browser)
            }
            browser.pendingAction = null
        }

        Box(Modifier.fillMaxSize().background(c.paper)) {
            // ---------------------------------------------------- the page
            // The page always stops above Android's navigation area; only Vastra's own bar row slides over it.
            Box(Modifier.fillMaxSize().then(if (browser.fullscreen) Modifier else Modifier.statusBarsPadding().navigationBarsPadding().padding(top = if (wide) RowH + stripH else 0.dp)).imePadding()) {
                AndroidView(
                    factory = { ctx ->
                        online.vyomagroup.vastra.browser.VastraGeckoView(ctx).also { v ->
                            browser.view = v
                            // Vastra already keeps the page clear of the status bar and draws its own bar over the
                            // gesture area, so pages get no extra "safe area" (no double gap under sites' own bars).
                            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(v) { _, _ -> androidx.core.view.WindowInsetsCompat.CONSUMED }
                            v.atTop = { (browser.current?.scrollY ?: 1) <= 0 }
                            v.scrollPos = { browser.current?.scrollY ?: 0 }
                            // At the end of a page (or on a short one) a swipe up still tucks the bar away, like Chrome,
                            // so nothing at the bottom stays hidden under it; a swipe down brings it back.
                            v.onStuckSwipe = { dir -> browser.barShown = if (dir > 0) 0f else 1f }
                            var armed = false
                            v.onPull = { d ->
                                browser.pull = d
                                val over = d > 96 * ctx.resources.displayMetrics.density
                                if (over != armed) { armed = over; if (over) haptic.performHapticFeedback(HapticFeedbackType.SegmentTick) }
                            }
                            v.onPullEnd = { refresh ->
                                browser.pull = 0f; armed = false
                                if (refresh) { haptic.performHapticFeedback(HapticFeedbackType.Confirm); browser.current?.session?.reload() }
                            }
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                )
                PullIndicator(browser.pull, tab?.loading == true, Modifier.align(Alignment.TopCenter).padding(top = if (topBar && !wide) RowH * shown else 0.dp))
                // Instant start: last page as a picture until Gecko paints the real one.
                val shot = browser.startupShot
                LaunchedEffect(shot) { if (shot != null) { delay(4000); browser.startupShot = null } }
                AnimatedVisibility(shot != null && tab?.isHome == false, enter = fadeIn(tween(0)), exit = fadeOut(tween(220))) {
                    shot?.let { androidx.compose.foundation.Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.FillWidth, alignment = Alignment.TopCenter) }
                }
                TabPeek(browser, ui.peekDx)
                AnimatedVisibility(tab?.isHome == true, enter = fadeIn(tween(160)), exit = fadeOut(tween(120))) {
                  Box(Modifier.fillMaxSize().padding(top = if (topBar && !wide) RowH else 0.dp), contentAlignment = Alignment.TopCenter) {
                  Box(Modifier.widthIn(max = 900.dp)) {
                    HomeScreen(
                        browser, private,
                        HomeActions(
                            search = { ui.address = "" },
                            voice = { onVoice { browser.load(it) } },
                            scan = { scanQr(browser) },
                            open = { browser.load(it) },
                            openInBackground = { u -> browser.newTab(u, select = false, fromLink = true); browser.toast("Opened in a new tab", "Switch" to { browser.tabs.lastOrNull { it.url == u }?.let { t -> browser.select(t) } }) },
                            tasks = { ui.tasks = true },
                            library = { ui.screen = "library" },
                            helix = { if (store.aiKey.isBlank()) { lastSettingsPageHint = "helix"; ui.screen = "settings" } else ui.helix = true },
                            update = { lastSettingsPageHint = "updates"; ui.screen = "settings" },
                            profile = { ui.screen = "settings" },
                            makeDefault = { browser.onMakeDefault?.invoke() },
                            import = { ui.screen = "import" },
                            openMedia = { m -> browser.select(m.tab) },
                            share = { text -> onShare(text, "") },
                        ),
                        bottomInset = if (topBar) 0.dp else RowH,
                    )
                  }
                  }
                }
            }

            // With the bar on top the page slides down under it, so its last strip would show behind Android's
            // navigation buttons. A solid strip keeps that area calm, exactly like the bottom bar does.
            if (topBar && !browser.fullscreen && navInset > 0.dp) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(navInset).background(c.paper))

            // Keep GeckoView showing the current tab.
            LaunchedEffect(tab?.id, tab?.isHome, tab?.session) {
                val v = browser.view ?: return@LaunchedEffect
                val s = tab?.session
                if (tab == null || tab.isHome || s == null) { if (v.session != null) v.releaseSession() }
                else if (v.session !== s) {
                    // Sessions handed to Gecko for pop-ups are opened by Gecko itself; wait for that.
                    var tries = 0
                    while (!s.isOpen && tries++ < 40) delay(25)
                    if (!s.isOpen) return@LaunchedEffect
                    if (v.session != null) v.releaseSession()
                    v.setSession(s)
                }
            }
            // Tell Gecko how much of the page the bar covers, so fixed footers sit above it.
            LaunchedEffect(barTotal, topBar, wide) {
                snapshotFlow { shown to browser.view }.collect { (f, v) ->
                    v ?: return@collect
                    with(density) {
                        val max = RowH.roundToPx() // the navigation area below is never part of the page
                        when {
                            // Tablet: the bars never hide and the page simply sits below them.
                            wide -> { v.translationY = 0f; v.setDynamicToolbarMaxHeight(0); v.setVerticalClipping(0) }
                            // Bar on top: the page slides down under it; its bottom edge is clipped by the same amount.
                            topBar -> { val t = max * f; v.translationY = t; v.setDynamicToolbarMaxHeight(max); v.setVerticalClipping(-t.roundToInt()) }
                            // Bar at the bottom: GeckoView lays fixed page elements out above a fully shown toolbar; the clipping
                            // value moves them down by however much of the bar has slid away (negative = bottom bar).
                            else -> { v.translationY = 0f; v.setDynamicToolbarMaxHeight(max); v.setVerticalClipping(-(max * (1f - f)).roundToInt()) }
                        }
                    }
                }
            }

            // ---------------------------------------------------- bottom bar
            if (tab != null) {
                BottomBar(
                    browser, tab, ui, if (topBar) statusInset else navInset, topBar, wide,
                    Modifier.align(if (topBar) Alignment.TopCenter else Alignment.BottomCenter).graphicsLayer {
                        translationY = (1f - shown) * with(density) { barTotal.toPx() } * (if (topBar) -1f else 1f)
                    },
                )
            }

            FindBar(browser, ui, Modifier.align(Alignment.BottomCenter).padding(bottom = if (topBar) navInset else barTotal * shown))
            // Saved addresses and cards, just above the keyboard.
            AutofillBar(browser, Modifier.align(Alignment.BottomCenter).imePadding().padding(bottom = if (imeOpen) 0.dp else if (topBar) navInset else barTotal * shown),
                onManage = { browser.autofillAsk = null; ui.screen = "autofill" })

            // ---------------------------------------------------- overlays
            TabSwitcher(browser, visible = ui.tabs, onClose = { ui.tabs = false }, onNewTab = { p -> browser.newTab(private = p); ui.tabs = false; ui.address = "" }, onRecentlyClosed = { ui.recentlyClosed = true })
            AddressSheet(
                browser, text = ui.address, onDismiss = { ui.address = null },
                onAskHelix = { q -> ui.address = null; openHelixInResearch(false); ui.helixSeed = q.ifBlank { null }; ui.helix = true },
                onVoice = onVoice,
                onResearch = { q -> ui.address = null; openHelixInResearch(true); ui.helixSeed = q.ifBlank { null }; ui.helix = true },
            )
            HelixSheet(browser, visible = ui.helix, seed = ui.helixSeed, onSeedUsed = { ui.helixSeed = null }, onDismiss = { ui.helix = false }, onSettings = { ui.helix = false; ui.screen = "settings" })
            MenuSheet(browser, ui, visible = ui.menu, onShare = onShare)
            TasksSheet(store, visible = ui.tasks, onDismiss = { ui.tasks = false })
            LinkMenuSheet(browser, onShare)
            PeekCard(browser)
            AIPanel(browser)
            ShareSheet(browser, onShare)
            InstallSheet(browser)
            AutofillSaveSheet(browser)
            RecentlyClosedSheet(browser, ui.recentlyClosed, onDismiss = { ui.recentlyClosed = false }, onOpened = { ui.recentlyClosed = false; ui.tabs = false })
            AddressActionsSheet(browser, ui, onShare)
            PermissionSheet(browser)
            SpeedSheet(browser, visible = ui.speed, onDismiss = { ui.speed = false })
            SaveSheet(browser, visible = ui.save, onDismiss = { ui.save = false })
            ShieldSheet(browser, visible = ui.shield, onDismiss = { ui.shield = false }, onSettings = { ui.shield = false; ui.screen = "settings" })
            val lockedNow = browser.privateLocked && tab?.private == true
            val focus = androidx.compose.ui.platform.LocalFocusManager.current
            val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
            // Nothing private (the address being typed, the keyboard) stays up over the lock.
            LaunchedEffect(lockedNow) { if (lockedNow) { ui.address = null; ui.menu = false; ui.find = false; focus.clearFocus(true); keyboard?.hide() } }
            PrivateLock(browser, active = lockedNow)
            ReaderScreen(browser, ui.reader, onClose = { ui.reader = null }, onOpenUrl = { u -> ui.reader = null; if (browser.current?.url != u) browser.newTab(u) })
            PromptHost(browser)
            val screenIn = slideInHorizontally(vSpring()) { it / 3 } + fadeIn(tween(180))
            val screenOut = slideOutHorizontally(vSpring()) { it / 3 } + fadeOut(tween(140))
            AnimatedVisibility(ui.screen == "library" || ui.screen == "history", enter = screenIn, exit = screenOut) {
                LibraryScreen(store, browser.readingList, startOnHistory = ui.screen == "history", onOpen = { url -> ui.screen = null; browser.load(url) },
                    onOpenSaved = { a -> browser.readingList.open(a)?.let { ui.reader = ReaderDoc(a.url, it, saved = true) } ?: browser.toast("Couldn't open that saved article") },
                    onEditBookmark = { ui.editBookmark = it }, onSiteActions = { ui.siteActions = it }, onExport = { exportBookmarks(ctx, browser) },
                    onClose = { ui.screen = null })
            }
            AnimatedVisibility(ui.screen == "settings", enter = screenIn, exit = screenOut) {
                SettingsScreen(browser, onClose = { ui.screen = null }, onOpen = { url -> ui.screen = null; browser.newTab(url) }, onScreen = { ui.screenBack = "settings"; ui.screen = it })
            }
            AnimatedVisibility(ui.screen == "downloads", enter = screenIn, exit = screenOut) { DownloadsScreen(browser) { ui.screen = null } }
            AnimatedVisibility(ui.screen == "passwords", enter = screenIn, exit = screenOut) { PasswordsScreen(browser) { ui.screen = "settings" } }
            AnimatedVisibility(ui.screen == "permissions", enter = screenIn, exit = screenOut) { SitePermissionsScreen(browser) { ui.screen = "settings" } }
            AnimatedVisibility(ui.screen == "import", enter = screenIn, exit = screenOut) { ImportScreen(browser) { ui.screen = null } }
            AnimatedVisibility(ui.screen == "addons", enter = screenIn, exit = screenOut) { AddonsScreen(browser, onOpen = { u -> ui.screen = null; browser.newTab(u, private = false) }) { ui.screen = ui.screenBack.also { ui.screenBack = null } } }
            AnimatedVisibility(ui.screen == "autofill", enter = screenIn, exit = screenOut) { AutofillScreen(browser, onPasswords = { ui.screen = "passwords" }) { ui.screen = ui.screenBack.also { ui.screenBack = null } } }
            AnimatedVisibility(ui.screen == "changelog", enter = screenIn, exit = screenOut) { ChangelogScreen(onOpen = { u -> ui.screen = null; browser.newTab(u) }) { ui.screen = null } }
            // Above every screen, so they work from the menu and from the Library alike.
            BookmarkEditSheet(browser, ui.editBookmark) { ui.editBookmark = null }
            SiteActionsSheet(browser, ui.siteActions, onDismiss = { ui.siteActions = null }, onOpen = { u -> ui.siteActions = null; ui.screen = null; browser.load(u) })
            AddonPromptSheet(browser)
            AddonPopupSheet(browser)
            ThemesSheet(browser, ui.themes) { ui.themes = false }
            WhatsNewSheet(ui.whatsNew, onDismiss = { ui.whatsNew = false }, onChangelog = { ui.screen = "changelog" })
            CrashSheet(ui.crash) { ui.crash = null }
            Toast(browser)
        }
    }
}

@Composable
private fun BottomBar(browser: Browser, tab: Tab, ui: Ui, inset: Dp, top: Boolean, wide: Boolean, modifier: Modifier) {
    val c = V.c
    val haptic = LocalHapticFeedback.current
    var dragX by remember { mutableFloatStateOf(0f) }
    val pillShift by animateFloatAsState(dragX, vSpring(), label = "shift")
    val isFile = tab.url.startsWith("content:") || tab.url.startsWith("file:")
    val host = remember(tab.url, tab.title) { if (isFile) tab.title.ifBlank { "File" } else displayHost(tab.url) }
    Column(modifier.fillMaxWidth().background(c.card)) {
        if (top) {
            Spacer(Modifier.height(inset))
            if (wide) TabStrip(browser, onNewTab = { browser.newTab(); ui.address = "" }, onAllTabs = { browser.captureThumb(); ui.tabs = true })
        }
    Column(
        Modifier.fillMaxWidth()
            .pointerInput(tab.id, top) {
                var total = androidx.compose.ui.geometry.Offset.Zero
                detectDragGestures(
                    onDragStart = { total = androidx.compose.ui.geometry.Offset.Zero },
                    onDragEnd = {
                        ui.peekDx = 0f
                        when {
                            // Swipe away from the edge the bar sits on: all tabs.
                            (if (top) total.y > 50 else total.y < -50) && abs(total.y) > abs(total.x) -> { browser.captureThumb(); ui.tabs = true }
                            abs(total.x) > 80 && abs(total.x) > abs(total.y) -> {
                                haptic.performHapticFeedback(HapticFeedbackType.SegmentTick)
                                browser.cycle(if (total.x < 0) 1 else -1)
                            }
                        }
                        dragX = 0f
                    },
                    onDragCancel = { dragX = 0f; ui.peekDx = 0f },
                ) { change, amount ->
                    change.consume(); total += amount; dragX = (total.x * 0.3f).coerceIn(-48f, 48f)
                    ui.peekDx = if (abs(total.x) > abs(total.y)) total.x else 0f
                }
            },
    ) {
        // hairline + load progress along the edge that meets the page
        if (!top) Box(Modifier.fillMaxWidth().height(2.dp)) {
            Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
            LoadLine(tab.progress, tab.loading)
        }
        // Left-handed mode mirrors the row: menu and tabs on the left, under the thumb.
        androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalLayoutDirection provides if (browser.store.leftHanded) androidx.compose.ui.unit.LayoutDirection.Rtl else androidx.compose.ui.unit.LayoutDirection.Ltr) {
        Row(Modifier.fillMaxWidth().height(RowH - 2.dp).padding(start = 12.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            // address pill: always reads left to right, even when left-handed mode mirrors the buttons around it
            androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalLayoutDirection provides androidx.compose.ui.unit.LayoutDirection.Ltr) {
            Row(
                Modifier.weight(1f).height(46.dp)
                    .offset { IntOffset(pillShift.roundToInt(), 0) }
                    .clip(RoundedCornerShape(VShape.pill)).background(c.paper2)
                    .press(onLong = { if (tab.isHome) ui.address = "" else ui.addressActions = true }) { ui.address = if (tab.isHome) "" else tab.url },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (tab.isHome) {
                    Spacer(Modifier.width(14.dp))
                    Icon(VIcons.Search, null, Modifier.size(16.dp), tint = c.ink3)
                    Spacer(Modifier.width(10.dp))
                } else {
                    // Tap the shield / lock to see what was blocked and switch protection per site.
                    Box(Modifier.padding(start = 4.dp).size(40.dp).clip(RoundedCornerShape(VShape.pill)).press { ui.shield = true }, contentAlignment = Alignment.Center) {
                        when {
                            tab.protectionOff -> Icon(VIcons.ShieldOff, "Protection off for this site", Modifier.size(17.dp), tint = c.ink3)
                            tab.blocked > 0 -> Icon(VIcons.Shield, "${tab.blocked} trackers blocked", Modifier.size(17.dp), tint = c.ember)
                            tab.private -> Icon(VIcons.Mask, "Private", Modifier.size(16.dp), tint = c.ember)
                            isFile -> Icon(if (tab.url.contains(".pdf", true) || tab.title.endsWith(".pdf", true)) VIcons.Pdf else VIcons.Folder, "File on this phone", Modifier.size(17.dp), tint = c.ink3)
                            tab.secure -> Icon(VIcons.Lock, "Secure connection", Modifier.size(16.dp), tint = c.ink3)
                            else -> Icon(VIcons.Unlock, "Not secure", Modifier.size(16.dp), tint = c.ink3)
                        }
                    }
                    Spacer(Modifier.width(2.dp))
                }
                Text(
                    if (tab.isHome) (if (tab.private) "Search privately" else "Search or type URL") else host,
                    style = VType.url, color = if (tab.isHome) c.ink3 else c.ink,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                // Helix lives inside the address bar, like a search assistant should.
                if (!tab.isHome) TranslatePill(browser, tab)
                if (!tab.isHome && tab.readerable) Box(Modifier.size(38.dp).clip(RoundedCornerShape(VShape.pill)).press { openReader(browser, ui) }, contentAlignment = Alignment.Center) {
                    Icon(VIcons.Reader, "Reader view", Modifier.size(19.dp), tint = c.ink2)
                }
                // Ask AI, like the desktop's toolbar pill: tap for AI Place (ChatGPT, Gemini, Claude…), hold for Helix.
                val aiCtx = androidx.compose.ui.platform.LocalContext.current
                AskAIPill(onClick = { AIPlace.show(aiCtx, browser) }, onLong = { ui.helix = true })
                Spacer(Modifier.width(2.dp))
            }
            }
            Spacer(Modifier.width(4.dp))
            TabsButton(browser.siblings(tab).size, tab.private,
                onLong = { browser.newTab(); haptic.performHapticFeedback(HapticFeedbackType.Confirm); ui.address = "" },
                onDouble = { if (browser.selectPrevious()) haptic.performHapticFeedback(HapticFeedbackType.SegmentTick) }) { browser.captureThumb(); ui.tabs = true }
            IconBtn(VIcons.MoreV, "Menu") { ui.menu = true }
        }
        }
        if (top) Box(Modifier.fillMaxWidth().height(2.dp)) {
            Box(Modifier.fillMaxWidth().height(1.dp).align(Alignment.BottomCenter).background(c.line))
            LoadLine(tab.progress, tab.loading)
        }
    }
        if (!top) Spacer(Modifier.height(inset))
    }
}

@Composable
private fun TabsButton(count: Int, private: Boolean, onLong: () -> Unit, onDouble: () -> Unit, onClick: () -> Unit) {
    val c = V.c
    val haptic = LocalHapticFeedback.current
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(VShape.pill)).combinedClickable(
        onLongClick = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); onLong() },
        onDoubleClick = onDouble, onClick = onClick,
    ), contentAlignment = Alignment.Center) {
        Box(
            Modifier.size(23.dp).clip(RoundedCornerShape(6.dp)).border(1.9.dp, if (private) c.ember else c.ink, RoundedCornerShape(6.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Text(if (count > 99) ":D" else "$count", style = VType.small.copy(fontWeight = FontWeight.Bold, fontSize = 11.sp), color = if (private) c.ember else c.ink)
        }
    }
}

@Composable
private fun Toast(browser: Browser) {
    val c = V.c
    val msg = browser.toast
    val action = browser.toastAction
    LaunchedEffect(msg) { if (msg != null) { delay(if (action != null) 6500 else 2600); browser.toast = null; browser.toastAction = null } }
    Box(Modifier.fillMaxSize().padding(bottom = 96.dp), contentAlignment = Alignment.BottomCenter) {
        AnimatedVisibility(msg != null, enter = fadeIn(tween(160)) + slideInVertically(vSpring()) { it / 2 }, exit = fadeOut(tween(200))) {
            Row(
                Modifier.padding(horizontal = 16.dp).clip(RoundedCornerShape(VShape.pill)).background(c.ink)
                    .padding(start = 20.dp, end = if (action != null) 6.dp else 20.dp, top = 4.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(msg ?: "", style = VType.label, color = c.paper, modifier = Modifier.padding(vertical = 8.dp))
                if (action != null) {
                    Spacer(Modifier.width(10.dp))
                    Text(action.first, style = VType.label.copy(fontWeight = FontWeight.Bold), color = c.ember,
                        modifier = Modifier.clip(RoundedCornerShape(VShape.pill)).press { action.second(); browser.toast = null; browser.toastAction = null }.padding(horizontal = 12.dp, vertical = 8.dp))
                }
            }
        }
    }
}

fun displayHost(url: String): String = Store.hostOf(url) ?: url

@Composable
fun statusBarHeight(): Dp = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()

/** Ember ring that follows your finger down; it fills as you near the refresh point. */
@Composable
private fun PullIndicator(pull: Float, loading: Boolean, modifier: Modifier) {
    val c = V.c
    val density = LocalDensity.current
    val threshold = with(density) { 96.dp.toPx() }
    val p = (pull / threshold).coerceIn(0f, 1.4f)
    val shownP by animateFloatAsState(p, vSpring(), label = "pull")
    if (shownP < 0.02f) return
    Box(
        modifier.padding(top = 12.dp).graphicsLayer {
            translationY = shownP.coerceAtMost(1.2f) * with(density) { 56.dp.toPx() }
            alpha = shownP.coerceAtMost(1f)
            rotationZ = shownP * 270f
            scaleX = 0.6f + 0.4f * shownP.coerceAtMost(1f); scaleY = scaleX
        }.size(44.dp).clip(RoundedCornerShape(VShape.pill)).background(if (p >= 1f) c.ember else c.card)
            .border(1.dp, c.line, RoundedCornerShape(VShape.pill)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(VIcons.Reload, "Pull to refresh", Modifier.size(20.dp), tint = if (p >= 1f) c.onEmber else c.ember)
    }
}

/**
 * While you drag the bar sideways, the next tab slides in from that edge, so you
 * see where you're going before you let go. Uses the tab's last thumbnail.
 */
@Composable
private fun TabPeek(browser: Browser, dx: Float) {
    val c = V.c
    val dir = if (dx < 0) 1 else -1
    val next = if (dx == 0f) null else browser.neighbour(dir)
    val shownDx by animateFloatAsState(if (next == null) 0f else dx, vSpring(), label = "peek")
    if (abs(shownDx) < 2f) return
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = constraints.maxWidth.toFloat()
        val target = next ?: return@BoxWithConstraints
        val p = (abs(shownDx) / (w * 0.6f)).coerceIn(0f, 1f)
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.25f * p)))
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                translationX = (if (dir > 0) w else -w) + shownDx * 1.4f
                shadowElevation = 30f
            }.background(c.paper),
        ) {
            val th = target.thumb
            if (th != null && !target.isHome) androidx.compose.foundation.Image(th.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.FillWidth, alignment = Alignment.TopCenter)
            else Column(Modifier.fillMaxSize(), verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                Monogram(if (target.isHome) "V" else target.title.ifBlank { displayHost(target.url) }, 64.dp)
                Spacer(Modifier.height(12.dp))
                Text(if (target.isHome) "New tab" else target.title.ifBlank { displayHost(target.url) }, style = VType.section, color = c.ink, maxLines = 1)
            }
        }
    }
}

/** Scan a QR code with Google's scanner; links open, anything else is searched. */
fun scanQr(browser: Browser) {
    val scan = browser.onScanQr ?: run { browser.toast("QR scanning needs Google Play services"); return }
    scan { text ->
        val t = text.trim()
        if (t.isEmpty()) return@scan
        when {
            t.startsWith("http://") || t.startsWith("https://") -> browser.load(t)
            t.startsWith("WIFI:") -> browser.toast("That's a Wi-Fi code. Open your camera app to join the network.")
            else -> browser.load(t)
        }
    }
}
