package online.vyomagroup.vastra.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.ui.text.withStyle
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.fetchImage
import online.vyomagroup.vastra.browser.PagePrompt
import online.vyomagroup.vastra.data.Store
import org.mozilla.geckoview.GeckoSession
import kotlin.math.roundToInt

/** Bottom sheet with Vastra's 28dp shoulders, a scrim, and drag-down to dismiss. */
@Composable
fun VSheet(visible: Boolean, onDismiss: () -> Unit, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val c = V.c
    AnimatedVisibility(visible, enter = fadeIn(tween(200)), exit = fadeOut(tween(200))) {
        Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = if (c.isDark) 0.6f else 0.32f)).clickable(remember { MutableInteractionSource() }, null, onClick = onDismiss))
    }
    AnimatedVisibility(
        visible, modifier = Modifier.fillMaxSize(),
        enter = slideInVertically(vSpring()) { it },
        exit = slideOutVertically(tween(200, easing = VEase)) { it },
    ) {
        var drag by remember { mutableFloatStateOf(0f) }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
            Column(
                modifier.widthIn(max = 680.dp).fillMaxWidth()
                    .offset { IntOffset(0, drag.roundToInt().coerceAtLeast(0)) }
                    .clip(RoundedCornerShape(topStart = VShape.sheet, topEnd = VShape.sheet))
                    .background(c.card)
                    .clickable(remember { MutableInteractionSource() }, null) {}
                    .navigationBarsPadding(),
            ) {
                Box(Modifier.fillMaxWidth().pointerInput(Unit) {
                    detectVerticalDragGestures(onDragEnd = { if (drag > 120) onDismiss(); drag = 0f }, onDragCancel = { drag = 0f }) { ch, d -> ch.consume(); drag += d }
                }) { SheetHandle() }
                content()
            }
        }
    }
    if (visible) BackHandler(onBack = onDismiss)
}

// ------------------------------------------------------------------ address
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun AddressSheet(browser: Browser, text: String?, onDismiss: () -> Unit, onAskHelix: (String) -> Unit, onVoice: ((String) -> Unit) -> Unit, onResearch: (String) -> Unit = onAskHelix) {
    val c = V.c
    val visible = text != null
    AnimatedVisibility(visible, enter = fadeIn(tween(160)) + slideInVertically(tween(260, easing = VEase)) { it / 5 }, exit = fadeOut(tween(160))) {
        val store = browser.store
        var value by remember { mutableStateOf(TextFieldValue(text.orEmpty(), TextRange(0, text.orEmpty().length))) }
        val focus = remember { FocusRequester() }
        val ctx = LocalContext.current
        val kb = LocalSoftwareKeyboardController.current
        val private = browser.current?.private == true
        val clip = remember { (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.text?.toString()?.trim()?.takeIf { it.startsWith("http") && it.length < 2000 } }
        LaunchedEffect(Unit) { delay(60); focus.requestFocus(); kb?.show() }
        fun go(s: String) { if (s.isNotBlank()) { browser.load(s); onDismiss() } }

        val q = value.text.trim()
        val suggestions = remember(q) { suggest(browser, q) }
        // Live suggestions from the search engine (never in private tabs, and only if allowed).
        var remote by remember { mutableStateOf<List<String>>(emptyList()) }
        val allowRemote = store.searchSuggestions && !private
        LaunchedEffect(q, allowRemote) {
            if (!allowRemote || q.isEmpty() || q.startsWith("http") || q.startsWith("!") || q.startsWith("@") || (q.contains('.') && !q.contains(' '))) { remote = emptyList(); return@LaunchedEffect }
            delay(110)
            remote = online.vyomagroup.vastra.data.Suggest.fetch(store.engine, q)
        }

        Column(Modifier.fillMaxSize().background(c.paper).statusBarsPadding().imePadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Cancel", style = VType.label, color = c.ink2, modifier = Modifier.press(onClick = onDismiss).padding(12.dp))
                Spacer(Modifier.weight(1f))
                if (private) Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(VIcons.Mask, null, Modifier.size(16.dp), tint = c.ember); Spacer(Modifier.width(6.dp))
                    Text("Private", style = VType.label, color = c.ember); Spacer(Modifier.width(12.dp))
                }
            }
            if (q.isEmpty()) {
                // ---------------------------------------------------- before you type
                Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                    Box(Modifier.fillMaxWidth()) {
                        WovenThreads(Modifier.matchParentSize(), color = c.ember, spark = false)
                        Column(Modifier.padding(start = 22.dp, end = 22.dp, top = 6.dp, bottom = 18.dp)) {
                            Text((if (private) "PRIVATE · " else "") + "SEARCH · ${store.searchName.uppercase()}", style = VType.eyebrow, color = c.ink3)
                            Spacer(Modifier.height(8.dp))
                            Text(androidx.compose.ui.text.buildAnnotatedString {
                                if (private) { append("Search "); withStyle(androidx.compose.ui.text.SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic, color = c.ember)) { append("privately") } }
                                else { append("What are you "); withStyle(androidx.compose.ui.text.SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic, color = c.ember)) { append("looking for?") } }
                            }, style = VType.display.copy(fontSize = 30.sp, lineHeight = 36.sp), color = c.ink)
                        }
                    }
                    // Quick actions
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        QuickTile(VIcons.Research, "Research", Modifier.weight(1f), accent = true) { onResearch("") }
                        QuickTile(VIcons.Sparkle, "Ask Helix", Modifier.weight(1f)) { onAskHelix("") }
                        QuickTile(VIcons.Scan, "Scan QR", Modifier.weight(1f)) { onDismiss(); scanQr(browser) }
                        QuickTile(VIcons.Mic, "Voice", Modifier.weight(1f)) { onVoice { go(it) } }
                    }
                    // Search shortcuts: tap one, then type (e.g. "!yt lo-fi")
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        store.shortcuts.take(9).forEach { e ->
                            Row(
                                Modifier.height(34.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.pill))
                                    .press { value = TextFieldValue("!${e.key} ", TextRange(e.key.length + 2)) }.padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("!" + e.key, style = VType.label.copy(fontSize = 12.sp, fontFamily = Mono), color = c.ember)
                                Spacer(Modifier.width(6.dp))
                                Text(e.name, style = VType.label.copy(fontSize = 12.sp), color = c.ink2, maxLines = 1)
                            }
                        }
                    }
                    if (clip != null) {
                        Row(
                            Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(c.emberSoft)
                                .press { go(clip) }.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(Modifier.size(36.dp).clip(CircleShape).background(c.card), contentAlignment = Alignment.Center) { Icon(VIcons.Link, null, Modifier.size(17.dp), tint = c.ember) }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text("Link you copied", style = VType.label, color = c.ink)
                                Text(clip, style = VType.small, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ink3)
                        }
                    }
                    if (!private) {
                        val searches = remember { recentSearches(browser) }
                        if (searches.isNotEmpty()) {
                            Text("RECENT SEARCHES", style = VType.eyebrow, color = c.ink3, modifier = Modifier.padding(start = 22.dp, top = 22.dp, bottom = 10.dp))
                            androidx.compose.foundation.layout.FlowRow(
                                Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                searches.forEach { s ->
                                    Row(
                                        Modifier.height(38.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.pill))
                                            .press { go(s) }.padding(horizontal = 14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(VIcons.History, null, Modifier.size(14.dp), tint = c.ink3)
                                        Spacer(Modifier.width(7.dp))
                                        Text(s, style = VType.label.copy(fontSize = 13.sp), color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 220.dp))
                                    }
                                }
                            }
                        }
                        if (suggestions.isNotEmpty()) {
                            Text("RECENTLY VISITED", style = VType.eyebrow, color = c.ink3, modifier = Modifier.padding(start = 22.dp, top = 22.dp, bottom = 4.dp))
                            suggestions.take(5).forEach { s -> SuggestionRow(browser, s) { go(s.url) } }
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                }
            } else {
                // ---------------------------------------------------- while typing: best match right above your thumb
                // A shortcut search ("!w Taj Mahal") already has its own clear row below; no echo of the raw text up here.
                val isShortcut = store.matchShortcut(q) != null || ((q.startsWith("!") || q.startsWith("@")) && !q.contains(' '))
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), reverseLayout = true) {
                    if (!isShortcut) suggestions.firstOrNull()?.let { s -> item { SuggestionRow(browser, s, strong = true) { go(s.url) } } }
                    items(remote.filter { r -> suggestions.none { it.title.equals(r, true) } }) { r ->
                        SuggestionRow(browser, Suggestion(VIcons.Search, r, "Search ${store.searchName}", r), typed = q, onFill = { value = TextFieldValue("$r ", TextRange(r.length + 1)) }) { go(r) }
                    }
                    items(suggestions.drop(1)) { s -> SuggestionRow(browser, s) { go(s.url) } }
                }
                // Shortcut search: "!yt cats" says exactly where it will go
                val shortcut = remember(q) { store.matchShortcut(q) }
                val typingKey = (q.startsWith("!") || q.startsWith("@")) && !q.contains(' ')
                if (typingKey) {
                    val k = q.drop(1).lowercase()
                    val matches = store.shortcuts.filter { it.key.startsWith(k) || it.name.lowercase().startsWith(k) }
                    if (matches.isNotEmpty()) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        matches.forEach { e -> Chip("!${e.key}  ${e.name}") { value = TextFieldValue("!${e.key} ", TextRange(e.key.length + 2)) } }
                    }
                }
                if (shortcut != null) Row(
                    Modifier.padding(horizontal = 14.dp, vertical = 4.dp).fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(c.emberSoft)
                        .border(1.dp, c.ember.copy(alpha = 0.3f), RoundedCornerShape(18.dp)).press { go(q) }.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SiteIcon(browser, shortcut.first.template, shortcut.first.name, 32.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(if (shortcut.second.isBlank()) "Open ${shortcut.first.name}" else "Search ${shortcut.first.name}", style = VType.label, color = c.ink)
                        if (shortcut.second.isNotBlank()) Text("“${shortcut.second}”", style = VType.small, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ember)
                }
                // Helix, always one tap away while you type
                if (shortcut == null && !typingKey) Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ActionPill(VIcons.Research, "Research “${q.take(22)}”", Modifier.weight(1f), accent = true) { onResearch(q) }
                    ActionPill(VIcons.Sparkle, "Ask Helix", Modifier) { onAskHelix(q) }
                }
                // Address helpers only when you're typing an address
                if (!typingKey && !q.contains(' ') && (q.contains('.') || q.length <= 12)) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("www.", ".com", ".in", "/", ".org").forEach { s ->
                        Chip(s) {
                            val t = value.text; val sel = value.selection
                            val nt = t.substring(0, sel.start) + s + t.substring(sel.end)
                            value = TextFieldValue(nt, TextRange(sel.start + s.length))
                        }
                    }
                }
            }
            Row(
                Modifier.padding(horizontal = 14.dp).padding(top = 6.dp, bottom = 12.dp).fillMaxWidth().height(56.dp)
                    .clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.5.dp, c.ember.copy(alpha = 0.6f), RoundedCornerShape(VShape.pill)),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Spacer(Modifier.width(18.dp))
                Icon(VIcons.Search, null, Modifier.size(18.dp), tint = c.ink3)
                Spacer(Modifier.width(10.dp))
                Box(Modifier.weight(1f)) {
                    if (value.text.isEmpty()) Text("Search or type a web address", style = VType.body, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    BasicTextField(
                        value, { value = it }, Modifier.fillMaxWidth().focusRequester(focus),
                        textStyle = VType.body.copy(color = c.ink), singleLine = true, cursorBrush = SolidColor(c.ember),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
                        keyboardActions = KeyboardActions(onGo = { go(value.text) }),
                    )
                }
                if (value.text.isNotEmpty()) IconBtn(VIcons.Close, "Clear", tint = c.ink3, size = 44.dp) { value = TextFieldValue("") }
                Spacer(Modifier.width(4.dp))
            }
        }
    }
    if (visible) BackHandler(onBack = onDismiss)
}

@Composable
private fun QuickTile(icon: ImageVector, label: String, modifier: Modifier, accent: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Column(
        modifier.clip(RoundedCornerShape(18.dp)).background(if (accent) c.emberSoft else c.card).border(1.dp, if (accent) c.ember.copy(alpha = 0.3f) else c.line, RoundedCornerShape(18.dp))
            .press(onClick = onClick).padding(vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(icon, null, Modifier.size(21.dp), tint = if (accent) c.ember else c.ink2)
        Spacer(Modifier.height(7.dp))
        Text(label, style = VType.small.copy(fontSize = 12.sp), color = c.ink, maxLines = 1)
    }
}

@Composable
private fun ActionPill(icon: ImageVector, label: String, modifier: Modifier, accent: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Row(
        modifier.height(40.dp).clip(RoundedCornerShape(VShape.pill)).background(if (accent) c.emberSoft else c.card).border(1.dp, if (accent) c.ember.copy(alpha = 0.3f) else c.line, RoundedCornerShape(VShape.pill))
            .press(onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, Modifier.size(16.dp), tint = c.ember)
        Spacer(Modifier.width(8.dp))
        Text(label, style = VType.label.copy(fontSize = 13.sp), color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private data class Suggestion(val icon: ImageVector, val title: String, val sub: String, val url: String, val site: Boolean = false)

/** The searches you typed, read back from your history (Google, DuckDuckGo, Bing, Brave, Startpage). */
private fun recentSearches(browser: Browser): List<String> = browser.store.history.asSequence().mapNotNull { v ->
    val u = runCatching { android.net.Uri.parse(v.url) }.getOrNull() ?: return@mapNotNull null
    val h = u.host.orEmpty()
    val isSearch = (h.contains("google.") && u.path.orEmpty().startsWith("/search")) || h.contains("duckduckgo.com") ||
        (h.contains("bing.com") && u.path.orEmpty().startsWith("/search")) || h.contains("search.brave.com") || h.contains("startpage.com")
    if (!isSearch) null else runCatching { u.getQueryParameter("q") }.getOrNull()?.trim()?.takeIf { it.isNotEmpty() && it.length < 80 }
}.distinctBy { it.lowercase() }.take(8).toList()

private fun suggest(browser: Browser, q: String): List<Suggestion> {
    val out = ArrayList<Suggestion>()
    val ql = q.lowercase()
    val skip = { u: String -> u.contains("accounts.google.") || u.startsWith("content:") || u.contains("google.com/search") || u.contains("duckduckgo.com/?") || u.contains("bing.com/search") }
    if (q.isEmpty()) {
        browser.store.history.filter { it.title.isNotBlank() && !skip(it.url) && !it.title.startsWith("http") }.distinctBy { displayHost(it.url) }.take(6)
            .forEach { out.add(Suggestion(VIcons.History, it.title, displayHost(it.url), it.url, site = true)) }
        return out
    }
    browser.tabs.filter { !it.isHome && (it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql)) && it.id != browser.currentId }
        .take(2).forEach { out.add(Suggestion(VIcons.Layers, it.title.ifBlank { it.url }, "Switch to tab · ${displayHost(it.url)}", it.url, site = true)) }
    browser.store.bookmarks.filter { it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql) }
        .take(3).forEach { out.add(Suggestion(VIcons.Star, it.title, "Bookmark · " + displayHost(it.url), it.url, site = true)) }
    browser.store.history.filter { (it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql)) && !skip(it.url) && out.none { o -> o.url == it.url } }
        .take(4).forEach { out.add(Suggestion(VIcons.History, it.title.ifBlank { displayHost(it.url) }, displayHost(it.url), it.url, site = true)) }
    val target = browser.toUrl(q)
    val isSearch = target.contains(q.replace(" ", "+")) || target.contains(java.net.URLEncoder.encode(q, "UTF-8"))
    out.add(0, if (isSearch && !q.contains('.')) Suggestion(VIcons.Search, q, "Search ${browser.store.engine.label}", q) else Suggestion(VIcons.Globe, q, target, q, site = true))
    return out
}

@Composable
private fun SuggestionRow(browser: Browser, s: Suggestion, strong: Boolean = false, typed: String? = null, onFill: (() -> Unit)? = null, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(start = 20.dp, end = if (onFill != null) 6.dp else 20.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        if (s.site) SiteIcon(browser, s.url, s.title, 38.dp)
        else Box(Modifier.size(38.dp).clip(CircleShape).background(c.paper2), contentAlignment = Alignment.Center) { Icon(s.icon, null, Modifier.size(18.dp), tint = c.ink2) }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            // Like Chrome: what you typed stays plain, the suggested completion is bold.
            val title = if (typed != null && s.title.startsWith(typed, ignoreCase = true) && s.title.length > typed.length) androidx.compose.ui.text.buildAnnotatedString {
                append(s.title.substring(0, typed.length))
                withStyle(androidx.compose.ui.text.SpanStyle(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)) { append(s.title.substring(typed.length)) }
            } else androidx.compose.ui.text.AnnotatedString(s.title)
            Text(title, style = if (strong) VType.bodyStrong else VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(s.sub, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        // Chrome's "fill in" arrow: put the suggestion in the box to keep typing.
        if (onFill != null) Box(Modifier.size(44.dp).clip(CircleShape).clickable(onClick = onFill), contentAlignment = Alignment.Center) {
            Icon(VIcons.FillIn, "Fill in", Modifier.size(18.dp), tint = c.ink3)
        }
    }
}

// --------------------------------------------------------------------- menu
@Composable
fun MenuSheet(browser: Browser, ui: Ui, visible: Boolean, onShare: (String, String) -> Unit) {
    val c = V.c
    val tab = browser.current
    val ctx = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    VSheet(visible, { ui.menu = false }, Modifier.heightIn(max = 760.dp)) {
      Column(Modifier.verticalScroll(rememberScrollState())) {
        val page = tab != null && !tab.isHome
        val bookmarked = browser.store.isBookmarked(tab?.url)
        fun close() { ui.menu = false }
        // Quick row, like Chrome: forward, bookmark, share, reload
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 2.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            QuickAction(VIcons.Forward, "Forward", enabled = tab?.canForward == true) { browser.forward(); close() }
            QuickAction(if (bookmarked) VIcons.StarFill else VIcons.Star, if (bookmarked) "Saved" else "Bookmark", enabled = page, accent = bookmarked) {
                tab?.let { t ->
                    close()
                    if (browser.store.toggleBookmark(t.url, t.title)) {
                        val f = browser.store.bookmarks.firstOrNull { it.url == t.url }?.folder.orEmpty()
                        browser.toast(if (f.isBlank()) "Saved to bookmarks" else "Saved to $f", "Edit" to { ui.editBookmark = t.url })
                    } else browser.toast("Removed from bookmarks")
                }
            }
            QuickAction(VIcons.Share, "Share", enabled = page) { tab?.let { browser.shareTab = it }; close() }
            QuickAction(if (tab?.loading == true) VIcons.Close else VIcons.Reload, if (tab?.loading == true) "Stop" else "Reload", enabled = page) { browser.reload(); close() }
        }
        Box(Modifier.fillMaxWidth().padding(vertical = 4.dp).height(1.dp).background(c.line))
        if (browser.addons.installed.any { it.metaData.enabled }) {
            MenuHeader("Add-ons")
            AddonMenuRow(browser, onMore = { ui.screen = "addons" }, close = ::close)
        }
        MenuRow(VIcons.Sparkle, "AI Place", sub = if (page) "Summarise, explain or ask about this page" else "ChatGPT, Gemini, Claude and more") { close(); AIPlace.show(ctx, browser) }
        if (page) MenuHeader("This page")
        if (page) MenuRow(VIcons.Find, "Find in page") { close(); ui.find = true }
        if (page && tab?.readerable == true) MenuRow(VIcons.Reader, "Reader view") { close(); openReader(browser, ui) }
        if (page && tab?.offerTranslate != null) MenuRow(VIcons.Translate, if (tab.translatedTo != null) "Show original" else "Translate page") {
            close(); if (tab.translatedTo != null) browser.showOriginal(tab) else browser.translate(tab)
        }
        if (page) MenuRow(VIcons.Desktop, "Desktop site", sub = if (tab?.desktop == true) "Always for ${tab.host}" else null, trailing = { Toggle(tab?.desktop == true) }) {
            browser.toggleDesktop(); close()
            tab?.let { t -> browser.toast(if (t.desktop) "${t.host} will always open as the desktop site" else "${t.host} is back to the mobile site") }
        }
        if (page && (tab?.mediaActive == true || tab?.hasMedia == true)) MenuRow(VIcons.Play, "Playback speed", trailing = { Text("${fmtSpeed(tab.speed)}×", style = VType.label, color = c.ember) }) { close(); ui.speed = true }
        if (page && tab != null) MenuRow(VIcons.Bookmark, "Save page", trailing = { Text("Offline · PDF · Image", style = VType.small, color = c.ink3) }) { close(); ui.save = true }
        if (page && tab != null && browser.store.darkPages == "all") {
            val darkHere = tab.host !in browser.store.darkOffHosts
            MenuRow(VIcons.Moon, "Dark page", trailing = { Switchy(darkHere) }) {
                browser.store.toggleDarkOff(tab.host); browser.applyPageFeatures()
                browser.toast(if (darkHere) "Dark mode off for ${tab.host}" else "Dark mode on for ${tab.host}"); close()
            }
        }
        if (page && tab != null && tab.url.startsWith("http")) MenuRow(VIcons.Grid, if (tab.manifest != null) "Install app" else "Add to Home screen",
            sub = if (tab.manifest != null) "Its own icon and window, like a real app" else "An icon on your phone's Home screen") { close(); browser.installTab = tab }
        if (page && tab != null && !browser.store.isPinned(tab.url)) MenuRow(VIcons.Pushpin, "Add to Vastra shortcuts") {
            browser.store.pinSite(tab.title.split(" - ", " | ", " · ").lastOrNull()?.trim()?.takeIf { it.length in 2..20 } ?: online.vyomagroup.vastra.data.Store.prettyHost(tab.host), "https://${tab.host}")
            browser.toast("Added to your Home shortcuts"); close()
        }
        if (tab != null && !tab.isHome) MenuRow(if (tab.host in browser.store.mutedHosts) VIcons.Sound else VIcons.Mute, if (tab.host in browser.store.mutedHosts) "Unmute this site" else "Mute this site") {
            val on = browser.toggleMute(tab); close(); browser.toast(if (on) "${tab.host} is muted" else "${tab.host} can play sound")
        }
        MenuHeader("Tabs")
        MenuRow(VIcons.Plus, "New tab") { browser.newTab(private = false); close(); ui.address = "" }
        MenuRow(VIcons.Mask, "New private tab") { browser.newTab(private = true); close(); ui.address = "" }
        if (browser.canReopen) MenuRow(VIcons.History, "Recently closed", trailing = { Text("${browser.store.recentlyClosed.size}", style = VType.small, color = c.ink3) }) { close(); ui.recentlyClosed = true }
        if (tab != null && !tab.isHome) MenuRow(VIcons.Pushpin, if (tab.pinned) "Unpin tab" else "Pin tab") { browser.togglePin(tab); close() }
        if (tab?.private == true) MenuRow(VIcons.Close, "Close all private tabs") { browser.closeAll(true); close(); browser.toast = "Private tabs closed and forgotten" }
        MenuHeader("Vastra")
        MenuRow(VIcons.History, "History") { close(); ui.screen = "history" }
        MenuRow(VIcons.Star, "Bookmarks") { close(); ui.screen = "library" }
        MenuRow(VIcons.Download, "Downloads", badge = false, trailing = {
            val running = browser.downloads.running
            if (running > 0) Text("$running", style = VType.small.copy(fontWeight = FontWeight.SemiBold), color = c.ember)
        }) { close(); ui.screen = "downloads" }
        MenuRow(VIcons.Layers, "Add-ons", trailing = { if (browser.addons.installed.isNotEmpty()) Text("${browser.addons.installed.size}", style = VType.small, color = c.ink3) }) { close(); ui.screen = "addons" }
        MenuRow(VIcons.Palette, "Themes", sub = VastraThemes.find(browser.store.themeId, browser.store.customThemeBase, browser.store.customThemeAccent)?.name) { close(); ui.themes = true }
        MenuRow(VIcons.Settings, "Settings", badge = browser.updater.available != null) { close(); ui.screen = "settings" }
        if (browser.store.clearOnExit) MenuRow(VIcons.Trash, "Quit and clear data") { close(); browser.quitAndClear() }
        Spacer(Modifier.height(10.dp))
      }
    }
}

@Composable
private fun QuickAction(icon: ImageVector, label: String, enabled: Boolean = true, accent: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Column(Modifier.width(76.dp).padding(vertical = 6.dp).press(enabled, onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(48.dp).clip(CircleShape).background(c.paper2), contentAlignment = Alignment.Center) {
            Icon(icon, label, Modifier.size(21.dp), tint = when { !enabled -> c.ink3.copy(alpha = 0.4f); accent -> c.ember; else -> c.ink })
        }
        Spacer(Modifier.height(5.dp))
        Text(label, style = VType.small, color = if (enabled) c.ink2 else c.ink3.copy(alpha = 0.5f), maxLines = 1)
    }
}

@Composable
private fun MenuRow(icon: ImageVector?, label: String, helix: Boolean = false, badge: Boolean = false, sub: String? = null, trailing: (@Composable () -> Unit)? = null, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(onClick = onClick).padding(horizontal = 24.dp, vertical = if (sub != null) 6.dp else 0.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
            if (helix) HelixMark(size = 20.dp) else if (icon != null) Icon(icon, null, Modifier.size(21.dp), tint = c.ink2)
        }
        Spacer(Modifier.width(20.dp))
        Column(Modifier.weight(1f)) {
            Text(label, style = VType.body, color = c.ink)
            if (sub != null) Text(sub, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (badge) Text("Update", style = VType.small.copy(fontWeight = FontWeight.SemiBold), color = c.onEmber,
            modifier = Modifier.clip(RoundedCornerShape(VShape.pill)).background(c.ember).padding(horizontal = 9.dp, vertical = 3.dp))
        trailing?.invoke()
    }
}

@Composable
fun Toggle(on: Boolean) {
    val c = V.c
    val knob by androidx.compose.animation.core.animateDpAsState(if (on) 20.dp else 2.dp, vSpring(), label = "k")
    Box(Modifier.size(44.dp, 26.dp).clip(RoundedCornerShape(VShape.pill)).background(if (on) c.ember else c.line)) {
        Box(Modifier.padding(start = knob, top = 2.dp).size(22.dp).clip(CircleShape).background(androidx.compose.ui.graphics.Color.White))
    }
}

// ---------------------------------------------------------------- find bar
@Composable
fun FindBar(browser: Browser, ui: Ui, modifier: Modifier) {
    val c = V.c
    val session = browser.current?.session
    AnimatedVisibility(ui.find && session != null, modifier, enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut()) {
        var q by remember { mutableStateOf("") }
        var result by remember { mutableStateOf("") }
        val focus = remember { FocusRequester() }
        LaunchedEffect(Unit) { delay(80); runCatching { focus.requestFocus() } }
        fun find(backwards: Boolean = false, fresh: Boolean = false) {
            val f = session?.finder ?: return
            f.displayFlags = GeckoSession.FINDER_DISPLAY_HIGHLIGHT_ALL or GeckoSession.FINDER_DISPLAY_DIM_PAGE
            if (q.isEmpty()) { f.clear(); result = ""; return }
            f.find(if (fresh) q else null, if (backwards) GeckoSession.FINDER_FIND_BACKWARDS else 0).accept { r ->
                result = if (r == null || !r.found) "No matches" else "${r.current} of ${r.total}"
            }
        }
        Row(
            Modifier.padding(12.dp).fillMaxWidth().height(56.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card)
                .border(1.dp, c.line, RoundedCornerShape(VShape.pill)).imePadding(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Spacer(Modifier.width(18.dp))
            Box(Modifier.weight(1f)) {
                if (q.isEmpty()) Text("Find in page", style = VType.body, color = c.ink3)
                BasicTextField(q, { q = it; find(fresh = true) }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                    textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { find() }))
            }
            Text(result, style = VType.small, color = c.ink3)
            IconBtn(VIcons.ChevronDown, "Previous", Modifier.rotate(180f), size = 42.dp) { find(backwards = true) }
            IconBtn(VIcons.ChevronDown, "Next", size = 42.dp) { find() }
            IconBtn(VIcons.Close, "Close find", size = 42.dp) { ui.find = false; session?.finder?.clear() }
        }
    }
}


// ------------------------------------------------------------------- tasks
@Composable
fun TasksSheet(store: Store, visible: Boolean, onDismiss: () -> Unit) {
    val c = V.c
    VSheet(visible, onDismiss, Modifier.heightIn(max = 620.dp).imePadding()) {
        var text by remember { mutableStateOf("") }
        Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Tasks", style = VType.title, color = c.ink, modifier = Modifier.weight(1f))
            Text("${store.tasks.count { !it.done }} left", style = VType.label, color = c.ink3)
        }
        LazyColumn(Modifier.weight(1f, fill = false)) {
            items(store.tasks, key = { it.id }) { t ->
                Row(Modifier.fillMaxWidth().clickable { store.toggleTask(t) }.padding(horizontal = 22.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(22.dp).clip(CircleShape).then(if (t.done) Modifier.background(c.ember) else Modifier.border(1.8.dp, c.ink3, CircleShape)),
                        contentAlignment = Alignment.Center,
                    ) { if (t.done) Icon(VIcons.Check, null, Modifier.size(14.dp), tint = c.onEmber) }
                    Spacer(Modifier.width(14.dp))
                    Text(t.text, style = VType.body.copy(textDecoration = if (t.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null), color = if (t.done) c.ink3 else c.ink, modifier = Modifier.weight(1f))
                    IconBtn(VIcons.Close, "Remove", tint = c.ink3, size = 36.dp) { store.removeTask(t) }
                }
            }
        }
        Row(
            Modifier.padding(16.dp).fillMaxWidth().height(54.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Spacer(Modifier.width(18.dp))
            Box(Modifier.weight(1f)) {
                if (text.isEmpty()) Text("Add a task", style = VType.body, color = c.ink3)
                BasicTextField(text, { text = it }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { store.addTask(text); text = "" }))
            }
            IconBtn(VIcons.Plus, "Add", tint = c.ember) { store.addTask(text); text = "" }
        }
    }
}

// -------------------------------------------------------------- link menu
@Composable
fun LinkMenuSheet(browser: Browser, onShare: (String, String) -> Unit) {
    val c = V.c
    val m = browser.linkMenu
    val ctx = LocalContext.current
    // Lives as long as the screen, so image work carries on after the sheet closes.
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    VSheet(m != null, { browser.linkMenu = null }) {
        val url = m?.link ?: m?.image ?: ""
        Text(url, style = VType.small, color = c.ink3, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        if (m?.link != null) {
            ListRow(VIcons.Eye, "Peek", "Preview it in a floating card") { val l = m.link; val from = m.tab; browser.linkMenu = null; browser.openPeek(l, from) }
            ListRow(VIcons.Layers, "Open in new tab") {
                val nt = browser.newTab(m.link, private = m.tab.private, select = false, after = m.tab, fromLink = true)
                browser.linkMenu = null
                browser.toast("Opened in new tab", "Switch" to { browser.select(nt) })
            }
            ListRow(VIcons.Mask, "Open in private tab") { browser.newTab(m.link, private = true); browser.linkMenu = null }
            ListRow(null, "Ask Helix about this link", helix = true) { val l = m.link; browser.linkMenu = null; browser.onRequestHelix?.invoke("What's at this link, and is it worth opening? $l") }
        }
        if (m?.image != null) {
            val img = m.image
            val priv = m.tab.private
            fun withImage(work: (ByteArray, String) -> Unit) {
                browser.linkMenu = null
                scope.launch {
                    val got = browser.fetchImage(img, priv)
                    if (got == null) browser.toast("Couldn't get that image") else work(got.first, got.second)
                }
            }
            if (m.link != null) Box(Modifier.fillMaxWidth().padding(vertical = 4.dp).height(1.dp).background(c.line))
            // Image tools, most useful first
            Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                RoundAction(VIcons.Search, "Search image", accent = true) {
                    browser.linkMenu = null
                    if (img.startsWith("http")) browser.newTab(online.vyomagroup.vastra.browser.ImageTools.lensUrl(img), private = priv, after = m.tab, fromLink = true)
                    else browser.toast("This image can't be searched")
                }
                RoundAction(VIcons.Sparkle, "Ask Helix") {
                    if (browser.store.aiKey.isBlank()) { browser.linkMenu = null; browser.toast("Connect Helix in Settings first", "Set up" to { lastSettingsPageHint = "helix"; browser.pendingScreen = "settings" }); return@RoundAction }
                    withImage { bytes, _ ->
                        val b64 = online.vyomagroup.vastra.browser.ImageTools.forHelix(bytes)
                        if (b64 == null) browser.toast("Helix can't read that image")
                        else { browser.helixImage = b64; openHelixInResearch(false); browser.onRequestHelix?.invoke("What's in this image? Describe it briefly, then tell me anything useful about it.") }
                    }
                }
                RoundAction(VIcons.Copy, "Copy image") { withImage { b, mime -> runCatching { online.vyomagroup.vastra.browser.ImageTools.copy(ctx, b, mime) }.onSuccess { if (android.os.Build.VERSION.SDK_INT < 33) browser.toast("Image copied") }.onFailure { browser.toast("Couldn't copy that image") } } }
                RoundAction(VIcons.Download, "Save image") {
                    withImage { b, mime ->
                        val uri = online.vyomagroup.vastra.browser.ImageTools.save(ctx, b, mime, m.text?.takeIf { it.isNotBlank() }
                            ?: android.net.Uri.parse(img).lastPathSegment?.substringBeforeLast('.')?.replace('_', ' ')?.takeIf { img.startsWith("http") && it.length in 3..80 }
                            ?: ("Image from " + m.tab.host))
                        if (uri == null) browser.toast("Couldn't save that image") else browser.toast("Saved to Pictures/Vastra", "Open" to { openUri(ctx, browser, uri, mime) })
                    }
                }
            }
            ListRow(VIcons.Share, "Share image") { withImage { b, mime -> runCatching { online.vyomagroup.vastra.browser.ImageTools.share(ctx, b, mime) } } }
            ListRow(VIcons.Open, "Open image in new tab") { browser.newTab(img, private = priv, after = m.tab, fromLink = true); browser.linkMenu = null }
        }
        ListRow(VIcons.Copy, if (m?.link == null && m?.image != null) "Copy image address" else "Copy link") {
            (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", url))
            browser.linkMenu = null
        }
        if (m?.link != null) ListRow(VIcons.Share, "Share link") { onShare(url, m.text ?: ""); browser.linkMenu = null }
        Spacer(Modifier.height(12.dp))
    }
}

// --------------------------------------------------------------- prompts
@Composable
fun PromptHost(browser: Browser, prompts: online.vyomagroup.vastra.browser.Prompts = browser.prompts) {
    val c = V.c
    val p = prompts.active ?: return
    fun done() { prompts.clear(p) }
    when (p) {
        is PagePrompt.Choice -> VSheet(true, { p.dismiss(); done() }, Modifier.heightIn(max = 560.dp)) {
            val picked = remember { mutableStateListOf<org.mozilla.geckoview.GeckoSession.PromptDelegate.ChoicePrompt.Choice>().apply { addAll(flatten(p.p.choices).filter { it.selected }) } }
            p.p.title?.takeIf { it.isNotBlank() }?.let { Text(it, style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp)) }
            LazyColumn(Modifier.weight(1f, fill = false)) {
                items(flatten(p.p.choices)) { ch ->
                    if (ch.separator) Box(Modifier.fillMaxWidth().padding(vertical = 4.dp).height(1.dp).background(c.line))
                    else Row(
                        Modifier.fillMaxWidth().clickable(enabled = !ch.disabled) {
                            if (p.multiple) { if (picked.contains(ch)) picked.remove(ch) else picked.add(ch) }
                            else { p.pick(ch); done() }
                        }.padding(horizontal = 22.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(ch.label, style = VType.body, color = if (ch.disabled) c.ink3 else c.ink, modifier = Modifier.weight(1f))
                        if ((p.multiple && picked.contains(ch)) || (!p.multiple && ch.selected)) Icon(VIcons.Check, null, Modifier.size(18.dp), tint = c.ember)
                    }
                }
            }
            if (p.multiple) Row(Modifier.padding(16.dp)) { PrimaryButton("Done", Modifier.fillMaxWidth()) { p.pickMany(picked.toList()); done() } }
            Spacer(Modifier.height(8.dp))
        }
        is PagePrompt.Alert -> VDialog(p.p.title, p.p.message, confirm = "OK", onConfirm = { p.dismiss(); done() }, onDismiss = { p.dismiss(); done() })
        is PagePrompt.Confirm -> VDialog(p.p.title, p.p.message, confirm = "OK", cancel = "Cancel", onConfirm = { p.answer(true); done() }, onDismiss = { p.answer(false); done() })
        is PagePrompt.Text -> {
            var v by remember(p) { mutableStateOf(p.p.defaultValue.orEmpty()) }
            VDialog(p.p.title, p.p.message, confirm = "OK", cancel = "Cancel", onConfirm = { p.answer(v); done() }, onDismiss = { p.dismiss(); done() }) {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
                    BasicTextField(v, { v = it }, Modifier.fillMaxWidth(), textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember))
                }
            }
        }
        is PagePrompt.DateTime -> {
            var v by remember(p) { mutableStateOf(p.p.defaultValue.orEmpty()) }
            val hint = when (p.p.type) {
                GeckoSession.PromptDelegate.DateTimePrompt.Type.DATE -> "YYYY-MM-DD"
                GeckoSession.PromptDelegate.DateTimePrompt.Type.TIME -> "HH:MM"
                GeckoSession.PromptDelegate.DateTimePrompt.Type.MONTH -> "YYYY-MM"
                GeckoSession.PromptDelegate.DateTimePrompt.Type.WEEK -> "YYYY-Www"
                else -> "YYYY-MM-DDTHH:MM"
            }
            VDialog(p.p.title ?: "Choose", "Format: $hint", confirm = "Set", cancel = "Cancel", onConfirm = { p.answer(v); done() }, onDismiss = { p.dismiss(); done() }) {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
                    BasicTextField(v, { v = it }, Modifier.fillMaxWidth(), textStyle = VType.mono.copy(color = c.ink), cursorBrush = SolidColor(c.ember), singleLine = true)
                }
            }
        }
        is PagePrompt.File -> {}
        is PagePrompt.LoginSave -> LoginSaveSheet(browser, p) { done() }
        is PagePrompt.LoginSelect -> LoginSelectSheet(p) { done() }
    }
}

private fun flatten(cs: Array<GeckoSession.PromptDelegate.ChoicePrompt.Choice>): List<GeckoSession.PromptDelegate.ChoicePrompt.Choice> =
    cs.flatMap { if (it.items != null) flatten(it.items!!) else listOf(it) }

@Composable
fun VDialog(title: String?, message: String?, confirm: String, cancel: String? = null, onConfirm: () -> Unit, onDismiss: () -> Unit, body: (@Composable () -> Unit)? = null) {
    val c = V.c
    Dialog(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.sheet)).background(c.card).padding(24.dp)) {
            if (!title.isNullOrBlank()) { Text(title, style = VType.section, color = c.ink); Spacer(Modifier.height(10.dp)) }
            if (!message.isNullOrBlank()) { Text(message, style = VType.body, color = c.ink2); Spacer(Modifier.height(16.dp)) }
            body?.let { it(); Spacer(Modifier.height(18.dp)) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (cancel != null) GhostButton(cancel, Modifier.weight(1f), onClick = onDismiss)
                PrimaryButton(confirm, Modifier.weight(1f), onClick = onConfirm)
            }
        }
    }
}

// ------------------------------------------------- address bar long-press
@Composable
fun AddressActionsSheet(browser: Browser, ui: Ui, onShare: (String, String) -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val tab = browser.current
    VSheet(ui.addressActions, { ui.addressActions = false }) {
        val url = tab?.url.orEmpty()
        Text(url, style = VType.small.copy(fontFamily = Mono), color = c.ink3, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = remember(ui.addressActions) { cm.primaryClip?.getItemAt(0)?.coerceToText(ctx)?.toString()?.trim()?.takeIf { it.isNotEmpty() && it.length < 2000 } }
        ListRow(VIcons.Copy, "Copy link") { cm.setPrimaryClip(ClipData.newPlainText("link", url)); ui.addressActions = false; browser.toast("Link copied") }
        if (clip != null) ListRow(VIcons.Globe, "Paste and go", clip) { ui.addressActions = false; browser.load(clip) }
        ListRow(VIcons.Qr, "Share or show QR code") { ui.addressActions = false; tab?.let { browser.shareTab = it } }
        ListRow(VIcons.Search, "Edit address") { ui.addressActions = false; ui.address = url }
        Spacer(Modifier.height(12.dp))
    }
}

fun fmtSpeed(r: Float): String = if (r % 1f == 0f) r.toInt().toString() else r.toString().trimEnd('0')

fun openUri(ctx: Context, b: Browser, uri: android.net.Uri, mime: String) {
    if (mime == "application/pdf" || mime == "text/html" || mime == "text/plain") { b.newTab(uri.toString(), private = false); return }
    runCatching {
        ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(uri, mime)
            .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION or android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }.onFailure { b.toast("No app on this phone can open that file") }
}

@Composable
fun SpeedSheet(browser: Browser, visible: Boolean, onDismiss: () -> Unit) {
    val c = V.c
    val tab = browser.current
    VSheet(visible && tab != null, onDismiss) {
        val t = tab ?: return@VSheet
        Text("Playback speed", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        Text("For every video and audio on ${t.host}. Resets when you leave the page.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp))
        Spacer(Modifier.height(16.dp))
        // Two even rows of four, so every speed is visible at once.
        listOf(listOf(0.5f, 0.75f, 1f, 1.25f), listOf(1.5f, 1.75f, 2f, 3f)).forEach { row ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { r -> Chip("${fmtSpeed(r)}×", Modifier.weight(1f), selected = t.speed == r) { browser.setSpeed(t, r) } }
            }
        }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun MenuHeader(text: String) {
    Eyebrow(text, Modifier.padding(start = 24.dp, top = 14.dp, bottom = 4.dp), color = V.c.ember)
}

/** One place for keeping a page: read later (offline), PDF, or a full-page image. */
@Composable
fun SaveSheet(browser: Browser, visible: Boolean, onDismiss: () -> Unit) {
    val c = V.c
    val tab = browser.current
    val ctx = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    VSheet(visible && tab != null && !tab.isHome, onDismiss) {
        val t = tab ?: return@VSheet
        Text("Save this page", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        Text(t.title.ifBlank { t.host }, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 22.dp))
        Spacer(Modifier.height(10.dp))
        val inList = browser.readingList.contains(t.url)
        ListRow(VIcons.Bookmark, if (inList) "In your reading list" else "Read later", "Clean article, readable offline") {
            onDismiss()
            if (!inList) browser.readArticle(t) { a ->
                if (a == null) browser.toast("This page doesn't have an article to save")
                else { browser.readingList.save(t.url, a); browser.toast("Saved for later. It works offline.") }
            }
        }
        ListRow(VIcons.Text, "PDF", "The whole page, in Downloads/Vastra") {
            onDismiss(); browser.toast("Saving PDF…")
            browser.savePdf(t) { uri ->
                if (uri == null) browser.toast("Couldn't save this page as a PDF")
                else browser.toast("PDF saved", "Open" to { openUri(ctx, browser, uri, "application/pdf") })
            }
        }
        ListRow(VIcons.Camera, "Full-page image", "A screenshot of the entire page, in Pictures/Vastra") {
            onDismiss(); browser.toast("Capturing the whole page…")
            scope.launch {
                val uri = browser.fullPageShot(t)
                if (uri == null) browser.toast("Couldn't capture this page")
                else browser.toast("Image saved", "Open" to { openUri(ctx, browser, uri, "image/jpeg") })
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

/** The small on/off switch used in menu rows. */
@Composable
private fun Switchy(on: Boolean) {
    val c = V.c
    Box(Modifier.size(40.dp, 24.dp).clip(RoundedCornerShape(VShape.pill)).background(if (on) c.ember else c.line)) {
        Box(Modifier.padding(start = if (on) 18.dp else 2.dp, top = 2.dp).size(20.dp).clip(CircleShape).background(androidx.compose.ui.graphics.Color.White))
    }
}
