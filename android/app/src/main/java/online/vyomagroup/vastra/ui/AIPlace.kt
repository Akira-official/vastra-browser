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
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import online.vyomagroup.vastra.browser.Browser
import org.mozilla.geckoview.GeckoView
import java.net.URLEncoder
import kotlin.math.roundToInt

/**
 * AI Place for Android, like Vastra for PC: your own ChatGPT, Gemini, Claude,
 * Perplexity and Copilot running live in a panel over your page (your logins,
 * no keys). Ask about this page, selection actions and Compare answers use the
 * same prompts as the desktop app.
 */
data class AIProvider(val id: String, val name: String, val home: String, val tint: Long, private val prefill: String?) {
    /** A link that opens this AI with the prompt already in, or null when it can't take one. */
    fun linkFor(prompt: String): String? = prefill?.let { it + URLEncoder.encode(prompt, "UTF-8").replace("+", "%20") }
}

object AIPlace {
    val providers = listOf(
        AIProvider("chatgpt", "ChatGPT", "https://chatgpt.com/", 0xFF10A37F, "https://chatgpt.com/?q="),
        AIProvider("gemini", "Gemini", "https://gemini.google.com/app", 0xFF4285F4, null),
        AIProvider("claude", "Claude", "https://claude.ai/new", 0xFFD97757, "https://claude.ai/new?q="),
        AIProvider("perplexity", "Perplexity", "https://www.perplexity.ai/", 0xFF20808D, "https://www.perplexity.ai/search?q="),
        AIProvider("copilot", "Copilot", "https://copilot.microsoft.com/", 0xFF7B61FF, "https://copilot.microsoft.com/?q="),
    )
    fun byId(id: String?) = providers.firstOrNull { it.id == id } ?: providers.first()

    val pageActions = linkedMapOf(
        "summarize" to ("Summarise" to "Summarise this in short bullet points, then give a one-line takeaway."),
        "explain" to ("Explain simply" to "Explain this simply, as if to a smart 12-year-old. Avoid jargon and keep it short."),
        "keypoints" to ("Key points" to "List the key points, plus any important numbers, dates, names or things I need to do."),
    )
    private val selectionLeads = mapOf(
        "explain" to "Explain this simply and briefly:",
        "reply" to "Write a short, friendly reply to this:",
        "translate" to "Translate this into English (or, if it is already English, into simple English):",
        "summarize" to "Summarise this in a few bullet points:",
    )

    // Links have a practical length limit, so long pages are trimmed.
    private const val MAX_PAGE_CHARS = 3200

    fun pagePrompt(action: String, title: String, url: String, text: String): String {
        val instruction = pageActions[action]?.second ?: pageActions.getValue("summarize").second
        val name = if (title.isNotBlank()) "\"$title\"" else "this page"
        val body = text.replace(Regex("\\s+"), " ").trim()
        if (body.length < 80) return "$instruction\n\nThe page is $name at $url. Please open and read it."
        val cut = body.take(MAX_PAGE_CHARS)
        val more = if (body.length > cut.length) "\n\n(The page continues; this is the first part.)" else ""
        return "$instruction\n\nPage: $name\n$url\n\n\"\"\"\n$cut\n\"\"\"$more"
    }

    fun selectionPrompt(action: String, text: String, title: String?, url: String?): String {
        val lead = selectionLeads[action] ?: selectionLeads.getValue("explain")
        val from = if (!title.isNullOrBlank() || !url.isNullOrBlank()) "\n\n(From ${title.orEmpty()}${if (!url.isNullOrBlank()) " — $url" else ""})" else ""
        return "$lead\n\n\"\"\"\n${text.trim().take(MAX_PAGE_CHARS)}\n\"\"\"$from"
    }

    private fun copy(ctx: Context, text: String) = runCatching {
        (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("prompt", text))
    }.isSuccess

    /** Show an AI in the panel, asking `prompt` if given. */
    fun show(ctx: Context, browser: Browser, provider: AIProvider = byId(browser.store.aiPlaceProvider), prompt: String? = null) {
        browser.store.updateAiPlaceProvider(provider.id)
        val link = prompt?.let { provider.linkFor(it) }
        if (prompt != null && link == null) {
            copy(ctx, prompt)
            browser.toast("Your prompt is copied. Tap ${provider.name}'s chat box and paste.")
        }
        browser.showAI(provider.id, provider.home, link)
    }

    /** Summarise / explain / key points for the page you're on. */
    fun askAboutPage(ctx: Context, browser: Browser, action: String, provider: AIProvider = byId(browser.store.aiPlaceProvider)) {
        val t = browser.current
        if (t == null || t.isHome) { browser.toast("Open a page first, then ask AI about it"); return }
        browser.readPage(t) { title, text -> show(ctx, browser, provider, pagePrompt(action, title, t.url, text)) }
    }

    /** Selected text: explain, translate, reply, summarise. */
    fun askSelection(ctx: Context, browser: Browser, action: String, text: String) {
        if (text.isBlank()) return
        val t = browser.current
        show(ctx, browser, prompt = selectionPrompt(action, text, t?.title, t?.url))
    }

    /** Ask several AIs the same thing; their answers open side by side as a "Compare" tab group. */
    fun compare(ctx: Context, browser: Browser, prompt: String, ids: List<String>) {
        val list = ids.mapNotNull { id -> providers.firstOrNull { it.id == id } }.take(4)
        if (prompt.isBlank() || list.size < 2) { browser.toast("Pick at least two AIs to compare"); return }
        browser.store.updateCompareProviders(list.map { it.id })
        browser.aiPanel = false
        if (list.any { it.linkFor(prompt) == null }) copy(ctx, prompt)
        val after = browser.current
        val opened = list.map { p -> browser.newTab(p.linkFor(prompt) ?: p.home, private = false, select = false, after = after) }
        val group = "compare-" + System.currentTimeMillis().toString(36)
        opened.forEach { it.group = group }
        browser.renameGroup(group, "Compare")
        browser.persist()
        browser.select(opened.first())
        browser.toast("Asked ${list.joinToString(", ") { it.name }}. Swipe the bar to see each answer.")
    }
}

/** The "✦ AI" pill in the address bar: tap for AI Place, hold for Helix. */
@Composable
fun AskAIPill(onClick: () -> Unit, onLong: () -> Unit) {
    val c = V.c
    Row(
        Modifier.padding(horizontal = 2.dp).height(34.dp).clip(RoundedCornerShape(VShape.pill)).background(c.emberSoft)
            .press(onLong = onLong, onClick = onClick).padding(horizontal = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(VIcons.Sparkle, null, Modifier.size(15.dp), tint = c.ember)
        Spacer(Modifier.width(5.dp))
        Text("AI", style = VType.label, color = c.ember)
    }
}

/** AI Place: the AI you pick, live in a tall panel over the page. */
@Composable
fun AIPanel(browser: Browser) {
    val c = V.c
    val ctx = LocalContext.current
    val store = browser.store
    val visible = browser.aiPanel
    var askMenu by remember { mutableStateOf(false) }
    var comparing by remember { mutableStateOf(false) }
    var picks by remember { mutableStateOf(store.compareProviders.toSet()) }
    var input by remember { mutableStateOf("") }
    val close = { browser.aiPanel = false; askMenu = false; comparing = false }

    AnimatedVisibility(visible, enter = fadeIn(tween(180)), exit = fadeOut(tween(180))) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = if (c.isDark) 0.55f else 0.3f)).clickable(remember { MutableInteractionSource() }, null) { close() })
    }
    AnimatedVisibility(
        visible, modifier = Modifier.fillMaxSize(),
        enter = slideInVertically(vSpring()) { it }, exit = slideOutVertically(tween(200, easing = VEase)) { it },
    ) {
        val provider = AIPlace.byId(browser.aiShown)
        val session = browser.aiSessions[provider.id]
        val onPage = browser.current?.let { !it.isHome } == true
        var drag by remember { mutableFloatStateOf(0f) }
        Box(Modifier.fillMaxSize().statusBarsPadding().padding(top = 28.dp), contentAlignment = Alignment.BottomCenter) {
            Column(
                Modifier.widthIn(max = 720.dp).fillMaxWidth().fillMaxHeight()
                    .offset { IntOffset(0, drag.roundToInt().coerceAtLeast(0)) }
                    .clip(RoundedCornerShape(topStart = VShape.sheet, topEnd = VShape.sheet)).background(c.card)
                    .clickable(remember { MutableInteractionSource() }, null) {}
                    .navigationBarsPadding().imePadding(),
            ) {
                // ---- header: drag down to close
                Column(Modifier.fillMaxWidth().pointerInput(Unit) {
                    detectVerticalDragGestures(onDragEnd = { if (drag > 160) close(); drag = 0f }, onDragCancel = { drag = 0f }) { ch, d -> ch.consume(); drag += d }
                }) {
                    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
                        Box(Modifier.width(36.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(c.line))
                    }
                    // Title line: AI Place · Ask · open as tab · close
                    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 4.dp, top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(VIcons.Sparkle, null, Modifier.size(16.dp), tint = c.ember)
                        Spacer(Modifier.width(6.dp))
                        Text("AI Place", style = VType.bodyStrong, color = c.ink, modifier = Modifier.weight(1f))
                        // "Ask" menu: page actions + compare, like the desktop.
                        Row(
                            Modifier.height(34.dp).clip(RoundedCornerShape(VShape.pill)).background(if (askMenu) c.ember else c.emberSoft)
                                .press { askMenu = !askMenu }.padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(VIcons.Sparkle, null, Modifier.size(14.dp), tint = if (askMenu) c.onEmber else c.ember)
                            Spacer(Modifier.width(4.dp))
                            Text("Ask", style = VType.label, color = if (askMenu) c.onEmber else c.ember)
                            Icon(VIcons.ChevronDown, null, Modifier.padding(start = 2.dp).size(14.dp), tint = if (askMenu) c.onEmber else c.ember)
                        }
                        IconBtn(VIcons.Open, "Open as tab", tint = c.ink2, size = 40.dp) { browser.aiToTab() }
                        IconBtn(VIcons.Close, "Close AI Place", tint = c.ink2, size = 40.dp) { close() }
                    }
                    // Provider switcher, like the desktop panel's row of AIs.
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically,
                    ) {
                        AIPlace.providers.forEach { p ->
                            val on = if (comparing) p.id in picks else p.id == provider.id
                            Row(
                                Modifier.height(38.dp).clip(RoundedCornerShape(VShape.pill))
                                    .background(if (on) Color(p.tint).copy(alpha = if (c.isDark) 0.24f else 0.13f) else c.paper2)
                                    .press {
                                        if (comparing) picks = if (p.id in picks) picks - p.id else if (picks.size < 4) picks + p.id else picks
                                        else AIPlace.show(ctx, browser, p)
                                    }
                                    .padding(start = 5.dp, end = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                SiteIcon(browser, p.home, p.name, 28.dp)
                                Spacer(Modifier.width(6.dp))
                                Text(p.name, style = VType.label, color = if (on) c.ink else c.ink2)
                                if (on && comparing) { Spacer(Modifier.width(4.dp)); Icon(VIcons.Check, null, Modifier.size(13.dp), tint = Color(p.tint)) }
                            }
                        }
                    }
                    Box(Modifier.fillMaxWidth().height(2.dp).background(c.line)) {
                        val pr = session?.progress ?: 0
                        if (pr in 1..99) Box(Modifier.fillMaxHeight().fillMaxWidth(pr / 100f).background(c.ember))
                    }
                }

                // ---- Ask menu
                AnimatedVisibility(askMenu) {
                    Column(Modifier.fillMaxWidth().background(c.paper2).padding(vertical = 10.dp)) {
                        if (onPage && !comparing) {
                            Text("ASK ABOUT THIS PAGE", style = VType.eyebrow, color = c.ink3, modifier = Modifier.padding(start = 16.dp, bottom = 6.dp))
                            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                AIPlace.pageActions.forEach { (k, v) -> Chip(v.first, icon = VIcons.Sparkle) { askMenu = false; AIPlace.askAboutPage(ctx, browser, k, provider) } }
                            }
                            Spacer(Modifier.height(10.dp))
                        }
                        Row(Modifier.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Chip(if (comparing) "Comparing ${picks.size} · tap AIs above" else "Compare answers", icon = VIcons.Compare, selected = comparing) {
                                comparing = !comparing
                                if (comparing && picks.size < 2) picks = setOf(provider.id, AIPlace.providers.first { it.id != provider.id }.id)
                            }
                        }
                        if (comparing) {
                            Row(
                                Modifier.padding(horizontal = 14.dp).padding(top = 10.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(20.dp))
                                    .padding(start = 14.dp, end = 5.dp, top = 5.dp, bottom = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(Modifier.weight(1f).padding(vertical = 8.dp)) {
                                    if (input.isEmpty()) Text("Ask them all the same thing…", style = VType.body, color = c.ink3)
                                    BasicTextField(input, { input = it }, Modifier.fillMaxWidth().heightIn(max = 110.dp), textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember))
                                }
                                Box(
                                    Modifier.size(38.dp).clip(CircleShape).background(if (input.isBlank()) c.line else c.ember)
                                        .press(enabled = input.isNotBlank()) { val q = input.trim(); input = ""; askMenu = false; comparing = false; AIPlace.compare(ctx, browser, q, picks.toList()) },
                                    contentAlignment = Alignment.Center,
                                ) { Icon(VIcons.Send, null, Modifier.size(17.dp), tint = if (input.isBlank()) c.ink3 else c.onEmber) }
                            }
                        }
                    }
                }

                // ---- the live AI
                Box(Modifier.fillMaxWidth().weight(1f)) {
                    if (session != null) key(provider.id) {
                        AndroidView(
                            factory = { cx ->
                                GeckoView(cx).apply {
                                    // Texture-backed so it composes above the page underneath.
                                    runCatching { setViewBackend(GeckoView.BACKEND_TEXTURE_VIEW) }
                                    setSession(session.session)
                                }
                            },
                            onRelease = { v -> runCatching { v.releaseSession() } },
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
                if (store.aiPlaceFirstRun) Text(
                    "Sign in to each AI once; Vastra keeps you signed in. Hold the AI button for Helix.",
                    style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                )
            }
        }
        BackHandler { if (askMenu) askMenu = false else close() }
    }
}
