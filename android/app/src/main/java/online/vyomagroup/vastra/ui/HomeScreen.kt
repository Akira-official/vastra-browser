package online.vyomagroup.vastra.ui

import android.graphics.Bitmap
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.data.Story
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** Everything Home can ask the rest of the app to do. */
class HomeActions(
    val search: () -> Unit,
    val voice: () -> Unit,
    val scan: () -> Unit,
    val open: (String) -> Unit,
    val openInBackground: (String) -> Unit,
    val tasks: () -> Unit,
    val library: () -> Unit,
    val helix: () -> Unit,
    val update: () -> Unit,
    val profile: () -> Unit,
    val makeDefault: () -> Unit,
    val import: () -> Unit,
    val openMedia: (online.vyomagroup.vastra.browser.MediaInfo) -> Unit,
    val share: (String) -> Unit,
)

@Composable
fun HomeScreen(browser: Browser, private: Boolean, a: HomeActions, bottomInset: Dp) {
    val c = V.c
    val store = browser.store
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var siteMenu by remember { mutableStateOf<Pair<String, String>?>(null) }
    var weekly by remember { mutableStateOf(false) }
    val news = browser.news
    val showNews = store.newsOn && !private

    LaunchedEffect(showNews, store.newsTopic) { if (showNews) news.load(store.newsTopic) }

    Box(Modifier.fillMaxSize().background(c.paper)) {
        LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = bottomInset + 20.dp)) {
            // ------------------------------------------------------------ header
            item(key = "header") {
                val vice = if (private) null else viceOn
                Box(Modifier.fillMaxWidth()) {
                    if (vice != null) ViceBackdrop(Modifier.matchParentSize(), vice, fadeTo = c.paper)
                    else WovenThreads(Modifier.matchParentSize(), color = c.ember, spark = private)
                    Column(Modifier.statusBarsPadding().padding(horizontal = 22.dp).padding(top = 14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(SimpleDateFormat("EEEE, d MMMM", Locale.getDefault()).format(Date()).uppercase(), style = if (vice?.fonts == true) viceHeading(VType.eyebrow, 15f) else VType.eyebrow, color = if (vice != null) Vice.variants.getValue(vice.variant).let { v -> if (v.dark) Color.White.copy(alpha = 0.8f) else c.ink2 } else c.ink3)
                            Spacer(Modifier.width(8.dp))
                            BetaTag()
                            Spacer(Modifier.weight(1f))
                            if (!private) Avatar(browser.google, store.name, 40.dp, Modifier.press(onClick = a.profile))
                        }
                        Spacer(Modifier.height(18.dp))
                        if (private) PrivateIntro() else if (vice != null) ViceGreeting(store.name, vice) else Greeting(store.name)
                        Spacer(Modifier.height(if (vice != null) 150.dp else 22.dp))
                        SearchPill(a, private, vice)
                        if (vice != null) Spacer(Modifier.height(18.dp))
                    }
                }
            }

            if (!private) {
                // ------------------------------------------------------- one notice
                item(key = "notice") { Box(Modifier.padding(horizontal = 22.dp).padding(top = 18.dp)) { HomeNotice(browser, a) } }

                // ------------------------------------------------------- shortcuts
                item(key = "sites") {
                    Column(Modifier.padding(horizontal = 14.dp).padding(top = 12.dp)) {
                        Shortcuts(browser, store.topSites(), onOpen = a.open, onLong = { siteMenu = it })
                    }
                }

                // ------------------------------------------------------- today
                item(key = "today") { Box(Modifier.padding(horizontal = 16.dp).padding(top = 12.dp)) { TodayCard(browser, a) } }

                // ------------------------------------------------------- now playing
                browser.media?.let { m -> item(key = "media") { Box(Modifier.padding(horizontal = 22.dp).padding(top = 16.dp)) { NowPlaying(m, a.openMedia) } } }

                // ------------------------------------------------------- your day
                item(key = "day") {
                    Column(Modifier.padding(top = 8.dp)) {
                        SectionHead("Your day")
                        Row(Modifier.padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            FocusTile(store, Modifier.weight(1f))
                            ShieldTile(store, Modifier.weight(1f)) { weekly = true }
                        }
                    }
                }

                // ------------------------------------------------------- news
                if (showNews) {
                    item(key = "newshead") {
                        Column(Modifier.padding(top = 10.dp)) {
                            SectionHead("News", action = if (news.loading) "Updating…" else "Refresh", onAction = { scope.launch { news.load(store.newsTopic, force = true) } })
                            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                news.topics.forEach { t -> TopicChip(t.label, store.newsTopic == t.id) { store.updateNewsTopic(t.id); scope.launch { list.animateScrollToItem(list.layoutInfo.visibleItemsInfo.firstOrNull { it.key == "newshead" }?.index ?: list.firstVisibleItemIndex) } } }
                            }
                            Spacer(Modifier.height(14.dp))
                        }
                    }
                    val stories = news.stories
                    if (stories.isEmpty()) {
                        if (news.failed) item(key = "newsfail") {
                            Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Couldn't load the news", style = VType.bodyStrong, color = c.ink)
                                Text("Check your connection and try again.", style = VType.small, color = c.ink3)
                                Spacer(Modifier.height(10.dp))
                                Chip("Try again", icon = VIcons.Reload) { scope.launch { news.load(store.newsTopic, force = true) } }
                            }
                        } else items(3, key = { "sk$it" }) { i -> StorySkeleton(hero = i == 0) }
                    } else {
                        itemsIndexed(stories, key = { i, s -> "story:$i:${s.url}" }) { i, s ->
                            val hero = (i % 6 == 0) && s.image != null
                            Box(Modifier.animateItem()) {
                                if (hero) HeroStory(browser, s, onOpen = { a.open(s.url) }, onLong = { a.openInBackground(s.url) }, onShare = { a.share(s.url) })
                                else StoryRow(browser, s, onOpen = { a.open(s.url) }, onLong = { a.openInBackground(s.url) })
                            }
                        }
                        item(key = "newsfoot") {
                            Text(
                                "Straight from ${stories.map { it.source }.distinct().take(4).joinToString(", ")}. No account, no tracking. Hold a story to open it in the background.",
                                style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 18.dp),
                            )
                        }
                    }
                } else if (!store.newsOn) item(key = "newsoff") {
                    Text("News is off. Turn it on in Settings → Search & Home.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 22.dp))
                }
            }
        }
    }

    SiteSheet(browser, siteMenu, onDismiss = { siteMenu = null }, onOpen = a.open, onOpenBackground = a.openInBackground)
    WeeklySheet(store, weekly, onDismiss = { weekly = false }, onShare = a.share)
}

// ===================================================================== header pieces

@Composable
private fun Greeting(name: String) {
    val c = V.c
    val h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
    val part = when (h) { in 5..11 -> "morning"; in 12..16 -> "afternoon"; in 17..21 -> "evening"; else -> "night" }
    Text(buildAnnotatedString {
        append("Good ")
        withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = c.ember)) { append(part) }
        if (name.isNotBlank()) append(",\n${name.trim().split(" ").first()}") else append(".")
    }, style = VType.display, color = c.ink)
}

/** Vice: "GOOD" in Bebas, the time of day in glowing neon script. */
@Composable
private fun ViceGreeting(name: String, o: ViceOpts) {
    val c = V.c
    val v = Vice.variants.getValue(o.variant)
    val (na, nb, _) = Vice.neonColors(o)
    val h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
    val part = when (h) { in 5..11 -> "morning"; in 12..16 -> "afternoon"; in 17..21 -> "evening"; else -> "night" }
    val ink = if (v.dark) Color.White else c.ink
    val big = if (o.fonts) VType.display.copy(fontFamily = Vice.Display, fontWeight = FontWeight.Normal, fontSize = 52.sp, lineHeight = 50.sp, letterSpacing = 1.5.sp) else VType.display
    Text("GOOD", style = big, color = ink)
    Text(
        part,
        style = (if (o.fonts) VType.display.copy(fontFamily = Vice.Script, fontWeight = FontWeight.Normal, fontSize = 50.sp, lineHeight = 54.sp) else VType.display.copy(fontStyle = FontStyle.Italic))
            .copy(brush = Brush.horizontalGradient(listOf(na, nb)), shadow = if (o.glow > 0) androidx.compose.ui.graphics.Shadow(na.copy(alpha = 0.9f), blurRadius = 6f + o.glow * 0.3f) else null),
        modifier = Modifier.padding(start = 4.dp).offset(y = (-10).dp),
    )
    if (name.isNotBlank()) Text(name.trim().split(" ").first().uppercase(), style = big.copy(fontSize = if (o.fonts) 34.sp else 28.sp, lineHeight = 36.sp), color = ink.copy(alpha = 0.92f), modifier = Modifier.offset(y = (-12).dp))
}

@Composable
private fun PrivateIntro() {
    val c = V.c
    Box(Modifier.size(52.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) {
        Icon(VIcons.Mask, null, Modifier.size(26.dp), tint = c.ember)
    }
    Spacer(Modifier.height(18.dp))
    Text(buildAnnotatedString {
        append("You're browsing\n")
        withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = c.ember)) { append("privately") }
    }, style = VType.display, color = c.ink)
    Spacer(Modifier.height(10.dp))
    Text(
        "Nothing from these tabs is saved: no history, no cookies, no thumbnails. Close the last private tab and it's all gone. Trackers stay blocked.",
        style = VType.body, color = c.ink2,
    )
}

@Composable
private fun SearchPill(a: HomeActions, private: Boolean, vice: ViceOpts? = null) {
    val c = V.c
    val neon = vice?.let { Vice.neonColors(it) }
    Row(
        Modifier.fillMaxWidth().height(58.dp)
            .then(if (neon != null && vice!!.glow > 0) Modifier.shadow((vice.glow / 6f).dp, RoundedCornerShape(VShape.pill), ambientColor = neon.first, spotColor = neon.first) else Modifier)
            .clip(RoundedCornerShape(VShape.pill)).background(c.card)
            .then(if (neon != null) Modifier.border(1.5.dp, Brush.horizontalGradient(listOf(neon.first, neon.second)), RoundedCornerShape(VShape.pill)) else Modifier.border(1.dp, c.line, RoundedCornerShape(VShape.pill)))
            .press(onClick = a.search).padding(start = 20.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(VIcons.Search, null, Modifier.size(20.dp), tint = c.ink3)
        Spacer(Modifier.width(12.dp))
        Text(if (private) "Search privately" else "Search or type a web address", style = VType.body, color = c.ink3, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconBtn(VIcons.Mic, "Voice search", tint = c.ink2, size = 44.dp, onClick = a.voice)
        IconBtn(VIcons.Scan, "Scan a QR code", tint = c.ink2, size = 44.dp, onClick = a.scan)
    }
}

@Composable
private fun SectionHead(title: String, action: String? = null, onAction: () -> Unit = {}) {
    val c = V.c
    Row(Modifier.fillMaxWidth().padding(start = 22.dp, end = 12.dp, top = 14.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = viceHeading(VType.section.copy(fontSize = 19.sp), 24f), color = c.ink, modifier = Modifier.weight(1f))
        if (action != null) Text(action, style = VType.label, color = c.ember, modifier = Modifier.press(onClick = onAction).padding(10.dp))
    }
}

// ===================================================================== the one notice

/** Shows at most one card, the most useful first; each can be dismissed for good. */
@Composable
private fun HomeNotice(browser: Browser, a: HomeActions) {
    val store = browser.store
    val ctx = LocalContext.current
    val rel = browser.updater.available
    val daysIn = (System.currentTimeMillis() - store.firstSeenAt) / 86_400_000L
    val isDefault = remember(store.launches) { isDefaultBrowser(ctx) }
    when {
        rel != null -> UpdateCard(browser.updater, compact = true)
        store.name.isBlank() && !store.askedName -> WelcomeCard(store)
        browser.google.signedIn && !browser.google.webSignedIn && "googleweb" !in store.dismissedCards ->
            Notice(VIcons.User, "Finish signing in to Google", "Sign in once on Google's page and Gmail, YouTube and Sign in with Google work in every tab.", { browser.signInToGoogleSites() }, onClose = { store.dismissCard("googleweb") })
        !isDefault && "default" !in store.dismissedCards && (store.launches >= 3 || daysIn >= 1) ->
            Notice(VIcons.Globe, "Open every link in Vastra", "Make Vastra your default browser. Links from WhatsApp, Gmail and other apps open here, with trackers blocked.", a.makeDefault, onClose = { store.dismissCard("default") })
        "import" !in store.dismissedCards && store.bookmarks.size < 3 && browser.passwords.logins.isEmpty() ->
            Notice(VIcons.Import, "Bring your stuff from Chrome", "Import your saved passwords and bookmarks in a minute.", a.import, onClose = { store.dismissCard("import") })
        store.aiKey.isBlank() && "helix" !in store.dismissedCards ->
            Notice(null, "Meet Helix, your research assistant", "Summarise pages, compare tabs and research anything with sources. Connect your own AI key.", a.helix, helix = true, onClose = { store.dismissCard("helix") })
    }
}

@Composable
private fun Notice(icon: androidx.compose.ui.graphics.vector.ImageVector?, title: String, body: String, onClick: () -> Unit, helix: Boolean = false, onClose: (() -> Unit)? = null) {
    val c = V.c
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.emberSoft)
            .press(onClick = onClick).padding(start = 16.dp, end = 6.dp, top = 14.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(c.card), contentAlignment = Alignment.Center) {
            if (helix) HelixMark(size = 22.dp) else if (icon != null) Icon(icon, null, Modifier.size(20.dp), tint = c.ember)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.bodyStrong, color = c.ink)
            Text(body, style = VType.small, color = c.ink2)
        }
        if (onClose != null) IconBtn(VIcons.Close, "Not now", tint = c.ink3, size = 38.dp, onClick = onClose)
        else Icon(VIcons.ChevronRight, null, Modifier.padding(end = 8.dp).size(18.dp), tint = c.ink3)
    }
}

/** First run: one friendly question, then it gets out of the way for good. */
@Composable
private fun WelcomeCard(store: Store) {
    val c = V.c
    var name by remember { mutableStateOf("") }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(18.dp)) {
        Text("Welcome to Vastra", style = VType.section, color = c.ink)
        Spacer(Modifier.height(4.dp))
        Text("What should we call you? It stays on this phone.", style = VType.small, color = c.ink3)
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f).height(48.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                if (name.isEmpty()) Text("Your name", style = VType.body, color = c.ink3)
                androidx.compose.foundation.text.BasicTextField(
                    name, { name = it.take(30) }, Modifier.fillMaxWidth(), singleLine = true,
                    textStyle = VType.body.copy(color = c.ink), cursorBrush = androidx.compose.ui.graphics.SolidColor(c.ember),
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(capitalization = androidx.compose.ui.text.input.KeyboardCapitalization.Words, imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { store.updateName(name); store.markAskedName() }),
                )
            }
            Spacer(Modifier.width(8.dp))
            Text(if (name.isBlank()) "Skip" else "Save", style = VType.label, color = c.ember,
                modifier = Modifier.press { if (name.isNotBlank()) store.updateName(name); store.markAskedName() }.padding(12.dp))
        }
    }
}

// ===================================================================== shortcuts

@Composable
private fun Shortcuts(browser: Browser, sites: List<Pair<String, String>>, onOpen: (String) -> Unit, onLong: (Pair<String, String>) -> Unit) {
    val c = V.c
    sites.chunked(4).forEach { row ->
        Row(Modifier.fillMaxWidth().padding(bottom = 6.dp)) {
            row.forEach { site ->
                val (label, url) = site
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).press(onLong = { onLong(site) }) { onOpen(url) }.padding(vertical = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box {
                        SiteIcon(browser, url, label, 54.dp)
                        if (browser.store.isPinned(url)) Box(Modifier.align(Alignment.TopEnd).size(16.dp).clip(CircleShape).background(c.ember), contentAlignment = Alignment.Center) {
                            Icon(VIcons.Pushpin, null, Modifier.size(9.dp), tint = c.onEmber)
                        }
                    }
                    Spacer(Modifier.height(7.dp))
                    Text(label, style = VType.small, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 4.dp))
                }
            }
            repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

/** The site's own icon on a soft tile, or its monogram while loading or if it has none. */
@Composable
fun SiteIcon(browser: Browser, url: String, label: String, size: Dp) {
    val c = V.c
    val host = remember(url) { online.vyomagroup.vastra.data.Store.hostOf(url) ?: url }
    val bmp by produceState<Bitmap?>(browser.images.cached("f:$host"), host) { if (value == null) value = browser.images.icon(host) }
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.3f)).background(c.card).border(1.dp, c.line, RoundedCornerShape(size * 0.3f)), contentAlignment = Alignment.Center) {
        val b = bmp
        if (b != null && b.width >= 24) Image(b.asImageBitmap(), null, Modifier.size(size * 0.62f).clip(RoundedCornerShape(size * 0.14f)), contentScale = ContentScale.Fit)
        else Monogram(label, size * 0.78f)
    }
}

@Composable
private fun SiteSheet(browser: Browser, site: Pair<String, String>?, onDismiss: () -> Unit, onOpen: (String) -> Unit, onOpenBackground: (String) -> Unit) {
    val c = V.c
    VSheet(site != null, onDismiss) {
        val (label, url) = site ?: return@VSheet
        val store = browser.store
        Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            SiteIcon(browser, url, label, 44.dp)
            Spacer(Modifier.width(14.dp))
            Column {
                Text(label, style = VType.section, color = c.ink)
                Text(displayHost(url), style = VType.small, color = c.ink3)
            }
        }
        Spacer(Modifier.height(6.dp))
        ListRow(VIcons.Open, "Open", null) { onOpen(url); onDismiss() }
        ListRow(VIcons.Layers, "Open in new tab", null) { onOpenBackground(url); onDismiss() }
        if (store.isPinned(url)) ListRow(VIcons.Pushpin, "Unpin", "Let your most visited sites decide") { store.unpinSite(url); onDismiss() }
        else ListRow(VIcons.Pushpin, "Pin to Home", "Always keep it here, first in line") { store.pinSite(label, url); onDismiss() }
        ListRow(VIcons.Close, "Remove from Home", "It won't come back unless you pin it") { store.hideSite(url); browser.toast("Removed from Home"); onDismiss() }
        Spacer(Modifier.height(12.dp))
    }
}

// ===================================================================== today

/** Pages that look like something you read: articles, docs, posts; not searches, inboxes or home pages. */
private val NOT_READING = Regex(
    "(^|\\.)(chatgpt\\.com|claude\\.ai|perplexity\\.ai|copilot\\.microsoft\\.com|gemini\\.google\\.com|google\\.[a-z.]+|bing\\.com|duckduckgo\\.com|" +
        "mail\\.google\\.com|accounts\\.google\\.com|web\\.whatsapp\\.com|discord\\.com|instagram\\.com|youtube\\.com|localhost)$",
    RegexOption.IGNORE_CASE,
)
private val NOT_READING_PATH = Regex("/(search|results|login|signin|account|settings)\\b", RegexOption.IGNORE_CASE)

private fun looksLikeReading(url: String, title: String): Boolean = runCatching {
    val u = android.net.Uri.parse(url)
    if (u.scheme != "https" && u.scheme != "http") return false
    if (NOT_READING.containsMatchIn(u.host.orEmpty())) return false
    val path = u.path.orEmpty()
    if (NOT_READING_PATH.containsMatchIn(path)) return false
    path.split('/').count { it.isNotBlank() } >= 1 && title.length >= 18 && !title.startsWith("http")
}.getOrDefault(false)

private class Reading(val url: String, val title: String, val saved: Boolean)

/** Today: your open tasks, the tabs you were just in, and pages to pick back up. Same card as on PC. */
@Composable
private fun TodayCard(browser: Browser, a: HomeActions) {
    val c = V.c
    val store = browser.store
    val open = store.tasks.filter { !it.done }
    val done = store.tasks.size - open.size
    val current = browser.current
    val tabs = browser.tabs.filter { !it.private && !it.isHome && it !== current && it.url.startsWith("http") }
        .sortedByDescending { it.lastUsed }.take(3)
    val reading = remember(store.history.size, store.history.firstOrNull()?.url, browser.readingList.items.size, browser.tabs.size) {
        val openUrls = browser.tabs.map { it.url }.toSet()
        val out = ArrayList<Reading>()
        browser.readingList.items.filter { it.url !in openUrls }.take(2).forEach { out.add(Reading(it.url, it.title, true)) }
        val weekAgo = System.currentTimeMillis() - 7 * 86_400_000L
        for (v in store.history) {
            if (out.size >= 3 || v.at < weekAgo) break
            if (v.url in openUrls || out.any { it.url == v.url } || !looksLikeReading(v.url, v.title)) continue
            out.add(Reading(v.url, v.title, false))
        }
        out
    }
    val neon = viceOn?.let { Vice.neonColors(it) }
    val shape = RoundedCornerShape(22.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape).background(c.card)
            .then(
                if (neon != null) Modifier.border(1.dp, Brush.linearGradient(listOf(neon.first.copy(alpha = 0.75f), neon.second.copy(alpha = 0.5f))), shape)
                else Modifier.border(1.dp, c.line, shape),
            )
            .padding(vertical = 16.dp),
    ) {
        Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.Bottom) {
            Text("Today", style = viceHeading(VType.section.copy(fontSize = 22.sp), 28f), color = c.ink, modifier = Modifier.weight(1f))
            Text(
                (if (open.isEmpty()) "All clear" else "${open.size} to do") + (if (done > 0) " · $done done" else ""),
                style = VType.small, color = if (open.isEmpty()) c.ember else c.ink3,
            )
        }

        // ---- tasks: tap one to tick it off
        TodayHead(VIcons.Check, "Tasks", action = "All", onAction = a.tasks)
        open.take(3).forEach { t ->
            Row(Modifier.fillMaxWidth().press { store.toggleTask(t) }.padding(horizontal = 18.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(20.dp).clip(RoundedCornerShape(6.dp)).border(1.5.dp, c.ink3, RoundedCornerShape(6.dp)))
                Spacer(Modifier.width(12.dp))
                Text(t.text, style = VType.body.copy(fontSize = 15.sp), color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            }
        }
        if (open.size > 3) Text("+ ${open.size - 3} more", style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 50.dp, bottom = 4.dp))
        var input by remember { mutableStateOf("") }
        val focus = androidx.compose.ui.platform.LocalFocusManager.current
        val add = { if (input.isNotBlank()) { store.addTask(input); input = "" } }
        Row(
            Modifier.padding(horizontal = 14.dp).padding(top = 4.dp).fillMaxWidth().height(44.dp).clip(RoundedCornerShape(12.dp)).background(c.paper2)
                .padding(start = 12.dp, end = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f)) {
                if (input.isEmpty()) Text("Add a task", style = VType.body.copy(fontSize = 15.sp), color = c.ink3)
                androidx.compose.foundation.text.BasicTextField(
                    input, { input = it.take(200) }, Modifier.fillMaxWidth(), singleLine = true,
                    textStyle = VType.body.copy(fontSize = 15.sp, color = c.ink), cursorBrush = androidx.compose.ui.graphics.SolidColor(c.ember),
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
                        capitalization = androidx.compose.ui.text.input.KeyboardCapitalization.Sentences,
                        imeAction = androidx.compose.ui.text.input.ImeAction.Done,
                    ),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { add(); focus.clearFocus() }),
                )
            }
            if (input.isNotBlank()) Box(Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(c.ember).press { add() }, contentAlignment = Alignment.Center) {
                Icon(VIcons.Plus, "Add task", Modifier.size(18.dp), tint = c.onEmber)
            }
        }

        // ---- the tabs you were just in
        if (tabs.isNotEmpty()) {
            TodayHead(VIcons.History, "Jump back in")
            tabs.forEach { t ->
                TodayRow(browser, t.url, t.title.ifBlank { t.host }, t.host + if (t.asleep) " · asleep" else "") { browser.select(t) }
            }
        }

        // ---- pages to pick back up
        TodayHead(VIcons.Reader, "Continue reading", action = "History", onAction = a.library)
        if (reading.isEmpty()) Text("Articles you read this week will wait here.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp))
        reading.forEach { r ->
            TodayRow(browser, r.url, r.title, if (r.saved) "Saved · reads offline" else displayHost(r.url), accentSub = r.saved) { a.open(r.url) }
        }
    }
}

@Composable
private fun TodayHead(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, action: String? = null, onAction: () -> Unit = {}) {
    val c = V.c
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 8.dp, top = 14.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(15.dp), tint = c.ember)
        Spacer(Modifier.width(8.dp))
        Text(title.uppercase(), style = VType.eyebrow, color = c.ink3, modifier = Modifier.weight(1f))
        if (action != null) Text(action, style = VType.label, color = c.ember, modifier = Modifier.press(onClick = onAction).padding(horizontal = 10.dp, vertical = 4.dp))
    }
}

@Composable
private fun TodayRow(browser: Browser, url: String, title: String, sub: String, accentSub: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().press(onClick = onClick).padding(horizontal = 18.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        SiteIcon(browser, url, displayHost(url), 32.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub, style = VType.small, color = if (accentSub) c.ember else c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ===================================================================== your day

@Composable
private fun DayTile(modifier: Modifier, onClick: (() -> Unit)? = null, onLong: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val c = V.c
    Box(
        modifier.height(112.dp).clip(RoundedCornerShape(20.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(20.dp))
            .then(if (onClick != null || onLong != null) Modifier.press(onLong = onLong) { onClick?.invoke() } else Modifier).padding(14.dp),
    ) { content() }
}

@Composable
private fun FocusTile(store: Store, modifier: Modifier) {
    val c = V.c
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val running = store.focusEndsAt > now
    LaunchedEffect(store.focusEndsAt) { while (store.focusEndsAt > System.currentTimeMillis()) { now = System.currentTimeMillis(); delay(500) }; now = System.currentTimeMillis() }
    val total = store.focusMinutes * 60_000L
    val left = when { running -> store.focusEndsAt - now; store.focusRemainingMs > 0 -> store.focusRemainingMs; else -> total }
    val frac by animateFloatAsState((left.toFloat() / total).coerceIn(0f, 1f), tween(500), label = "f")
    DayTile(modifier,
        onClick = {
            if (running) store.setFocus(store.focusMinutes, 0L, store.focusEndsAt - System.currentTimeMillis())
            else store.setFocus(store.focusMinutes, System.currentTimeMillis() + left, 0L)
        },
        onLong = { store.setFocus(when (store.focusMinutes) { 25 -> 50; 50 -> 15; else -> 25 }, 0L, 0L) },
    ) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Focus", style = VType.small, color = c.ink3, modifier = Modifier.weight(1f))
                Canvas(Modifier.size(20.dp)) {
                    val sw = 2.5.dp.toPx()
                    drawArc(c.line, 0f, 360f, false, Offset(sw / 2, sw / 2), Size(size.width - sw, size.height - sw), style = Stroke(sw))
                    drawArc(c.ember, -90f, 360f * frac, false, Offset(sw / 2, sw / 2), Size(size.width - sw, size.height - sw), style = Stroke(sw, cap = StrokeCap.Round))
                }
            }
            Spacer(Modifier.weight(1f))
            Text("%d:%02d".format((left / 60000).toInt(), ((left / 1000) % 60).toInt()), style = VType.title.copy(fontSize = 24.sp), color = c.ink, maxLines = 1)
            Text(if (running) "Tap to pause" else if (store.focusRemainingMs > 0) "Paused" else "Tap to start", style = VType.small.copy(fontSize = 11.sp), color = c.ink3, maxLines = 1)
        }
    }
}

@Composable
private fun ShieldTile(store: Store, modifier: Modifier, onClick: () -> Unit) {
    val c = V.c
    @Suppress("UNUSED_VARIABLE") val v = store.statsVersion
    val week = remember(store.statsVersion / 5) { store.week() }
    val total = week.sumOf { it.second[0] }
    val max = (week.maxOfOrNull { it.second[0] } ?: 0).coerceAtLeast(1)
    DayTile(modifier, onClick = onClick) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Blocked", style = VType.small, color = c.ink3, modifier = Modifier.weight(1f))
                Icon(VIcons.Shield, null, Modifier.size(15.dp), tint = c.ember)
            }
            Spacer(Modifier.weight(1f))
            Text(compact(total), style = VType.title.copy(fontSize = 24.sp), color = c.ink, maxLines = 1)
            Row(Modifier.height(12.dp).padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.Bottom) {
                week.forEachIndexed { i, (_, d) ->
                    Box(Modifier.width(5.dp).fillMaxHeight((d[0].toFloat() / max).coerceIn(0.15f, 1f)).clip(RoundedCornerShape(2.dp)).background(if (i == week.lastIndex) c.ember else c.ember.copy(alpha = 0.35f)))
                }
            }
        }
    }
}

private fun compact(n: Int) = when { n >= 1_000_000 -> "%.1fM".format(n / 1e6); n >= 10_000 -> "${n / 1000}k"; n >= 1000 -> "%.1fk".format(n / 1000f); else -> "$n" }

/** The week in full, with something worth sharing. */
@Composable
private fun WeeklySheet(store: Store, visible: Boolean, onDismiss: () -> Unit, onShare: (String) -> Unit) {
    val c = V.c
    VSheet(visible, onDismiss) {
        val week = store.week()
        val total = week.sumOf { it.second[0] }
        val ads = week.sumOf { it.second[1] }; val sneaky = week.sumOf { it.second[2] }; val cookies = week.sumOf { it.second[3] }
        val max = (week.maxOfOrNull { it.second[0] } ?: 0).coerceAtLeast(1)
        val mb = total * 30 / 1024f
        Column(Modifier.padding(horizontal = 22.dp)) {
            Text("This week", style = VType.eyebrow, color = c.ember)
            Spacer(Modifier.height(6.dp))
            Text("%,d trackers stopped".format(total), style = VType.title.copy(fontSize = 28.sp), color = c.ink)
            Text(if (total == 0) "Your shield report fills in as you browse." else "Before they could load or follow you. About ${if (mb < 1) "%.1f".format(mb) else mb.toInt().toString()} MB of data saved.", style = VType.small, color = c.ink3)
            Spacer(Modifier.height(18.dp))
            Row(Modifier.fillMaxWidth().height(110.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
                week.forEachIndexed { i, (day, d) ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.width(26.dp).height((86 * (d[0].toFloat() / max).coerceIn(0.05f, 1f)).dp).clip(RoundedCornerShape(8.dp)).background(if (i == week.lastIndex) c.ember else c.ember.copy(alpha = 0.3f)))
                        Spacer(Modifier.height(6.dp))
                        Text(day.take(2), style = VType.small.copy(fontSize = 11.sp), color = c.ink3)
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            listOf("Ad trackers" to ads, "Social and fingerprinting" to sneaky, "Cross-site cookies" to cookies).forEach { (l, n) ->
                Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                    Text(l, style = VType.label, color = c.ink2, modifier = Modifier.weight(1f))
                    Text("%,d".format(n), style = VType.label, color = c.ink)
                }
            }
            Spacer(Modifier.height(14.dp))
            PrimaryButton("Share my week", Modifier.fillMaxWidth(), icon = VIcons.Share) {
                onShare("Vastra blocked %,d trackers for me this week, about %s MB of data I didn't have to load. Calm, private browsing: https://vastra.vyomagroup.online/android.html".format(total, if (mb < 1) "%.1f".format(mb) else mb.toInt().toString()))
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

// ===================================================================== news

@Composable
private fun TopicChip(label: String, selected: Boolean, onClick: () -> Unit) {
    val c = V.c
    Box(
        Modifier.height(36.dp).clip(RoundedCornerShape(VShape.pill)).background(if (selected) c.ink else c.card)
            .border(1.dp, if (selected) c.ink else c.line, RoundedCornerShape(VShape.pill)).press(onClick = onClick).padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) { Text(label, style = VType.label.copy(fontSize = 13.sp), color = if (selected) c.paper else c.ink2, maxLines = 1) }
}

@Composable
private fun RemoteImage(browser: Browser, url: String, modifier: Modifier, maxW: Int = 900) {
    val c = V.c
    val bmp by produceState<Bitmap?>(browser.images.cached("i:$url"), url) { if (value == null) value = browser.images.image(url, maxW) }
    val alpha by animateFloatAsState(if (bmp != null) 1f else 0f, tween(260), label = "img")
    Box(modifier.background(c.paper2)) {
        bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize().then(Modifier), contentScale = ContentScale.Crop, alpha = alpha) }
    }
}

@Composable
private fun StoryMeta(s: Story, light: Boolean = false) {
    val c = V.c
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(s.source, style = VType.small.copy(fontWeight = FontWeight.SemiBold), color = if (light) Color.White else c.ink2, maxLines = 1)
        if (s.at > 0) Text("  ·  " + ago(s.at), style = VType.small, color = if (light) Color.White.copy(alpha = 0.8f) else c.ink3, maxLines = 1)
    }
}

@Composable
private fun HeroStory(browser: Browser, s: Story, onOpen: () -> Unit, onLong: () -> Unit, onShare: () -> Unit) {
    val c = V.c
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(22.dp)).press(onLong = onLong, onClick = onOpen)) {
        RemoteImage(browser, s.image!!, Modifier.fillMaxWidth().aspectRatio(16f / 9f))
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 6.dp)) {
            StoryMeta(s)
            Spacer(Modifier.height(6.dp))
            Text(s.title, style = VType.section.copy(fontSize = 20.sp, lineHeight = 26.sp), color = c.ink, maxLines = 4, overflow = TextOverflow.Ellipsis)
            if (s.summary.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(s.summary, style = VType.small, color = c.ink3, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            IconBtn(VIcons.Share, "Share story", tint = c.ink3, size = 40.dp, onClick = onShare)
        }
    }
}

@Composable
private fun StoryRow(browser: Browser, s: Story, onOpen: () -> Unit, onLong: () -> Unit) {
    val c = V.c
    Column {
        Row(Modifier.fillMaxWidth().press(onLong = onLong, onClick = onOpen).padding(horizontal = 22.dp, vertical = 14.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                StoryMeta(s)
                Spacer(Modifier.height(5.dp))
                Text(s.title, style = VType.bodyStrong.copy(lineHeight = 22.sp), color = c.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            if (s.image != null) {
                Spacer(Modifier.width(14.dp))
                RemoteImage(browser, s.image, Modifier.size(92.dp, 76.dp).clip(RoundedCornerShape(14.dp)), maxW = 360)
            }
        }
        Box(Modifier.padding(horizontal = 22.dp).fillMaxWidth().height(1.dp).background(c.line))
    }
}

@Composable
private fun StorySkeleton(hero: Boolean) {
    val c = V.c
    val t = rememberInfiniteTransition(label = "sk")
    val a by t.animateFloat(0.45f, 0.9f, infiniteRepeatable(tween(800), RepeatMode.Reverse), label = "a")
    val block = c.paper2.copy(alpha = a)
    if (hero) Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(c.card)) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).background(block))
        Column(Modifier.padding(16.dp)) {
            Box(Modifier.width(90.dp).height(10.dp).clip(RoundedCornerShape(5.dp)).background(block)); Spacer(Modifier.height(10.dp))
            Box(Modifier.fillMaxWidth().height(16.dp).clip(RoundedCornerShape(6.dp)).background(block)); Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth(0.7f).height(16.dp).clip(RoundedCornerShape(6.dp)).background(block))
        }
    } else Row(Modifier.padding(horizontal = 22.dp, vertical = 14.dp)) {
        Column(Modifier.weight(1f)) {
            Box(Modifier.width(80.dp).height(10.dp).clip(RoundedCornerShape(5.dp)).background(block)); Spacer(Modifier.height(10.dp))
            Box(Modifier.fillMaxWidth().height(14.dp).clip(RoundedCornerShape(6.dp)).background(block)); Spacer(Modifier.height(6.dp))
            Box(Modifier.fillMaxWidth(0.6f).height(14.dp).clip(RoundedCornerShape(6.dp)).background(block))
        }
        Spacer(Modifier.width(14.dp))
        Box(Modifier.size(92.dp, 76.dp).clip(RoundedCornerShape(14.dp)).background(block))
    }
}

// ===================================================================== now playing

@Composable
private fun NowPlaying(m: online.vyomagroup.vastra.browser.MediaInfo, onOpen: (online.vyomagroup.vastra.browser.MediaInfo) -> Unit) {
    val c = V.c
    Card(Modifier.fillMaxWidth(), onClick = { onOpen(m) }) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)).background(c.paper2), contentAlignment = Alignment.Center) {
                val art = m.artwork
                if (art != null) Image(art.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                else Icon(VIcons.Sound, null, Modifier.size(22.dp), tint = c.ember)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Eyebrow(if (m.playing) "Now playing" else "Paused")
                Text(m.title ?: m.host, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(m.artist?.ifBlank { null } ?: m.host, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Box(Modifier.size(44.dp).clip(CircleShape).background(c.ember).press { if (m.playing) m.session.pause() else m.session.play() }, contentAlignment = Alignment.Center) {
                Icon(if (m.playing) VIcons.Stop else VIcons.Play, if (m.playing) "Pause" else "Play", Modifier.size(18.dp), tint = c.onEmber)
            }
        }
    }
}

/** Whether Vastra is the phone's default browser. */
fun isDefaultBrowser(ctx: android.content.Context): Boolean = runCatching {
    if (android.os.Build.VERSION.SDK_INT >= 29) {
        val rm = ctx.getSystemService(android.app.role.RoleManager::class.java)
        if (rm != null && rm.isRoleAvailable(android.app.role.RoleManager.ROLE_BROWSER)) return rm.isRoleHeld(android.app.role.RoleManager.ROLE_BROWSER)
    }
    val i = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://example.com"))
    ctx.packageManager.resolveActivity(i, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName == ctx.packageName
}.getOrDefault(false)
