package online.vyomagroup.vastra.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.helix.Helix
import online.vyomagroup.vastra.helix.HelixError
import online.vyomagroup.vastra.helix.Msg
import online.vyomagroup.vastra.helix.Research
import online.vyomagroup.vastra.helix.Source
import online.vyomagroup.vastra.helix.providerOf
import online.vyomagroup.vastra.helix.splitFollowUps
import java.util.Locale
import kotlin.coroutines.resume

/** The open conversation survives closing the sheet; saved chats live in [Browser.chats]. */
private val conversation = mutableStateListOf<Msg>()
private var chatId = System.currentTimeMillis()
private var researchMode by mutableStateOf(false)
/** Opens Helix straight into research (launcher shortcut). */
fun openHelixInResearch(on: Boolean) { researchMode = on }

@Composable
fun HelixSheet(browser: Browser, visible: Boolean, seed: String?, onSeedUsed: () -> Unit, onDismiss: () -> Unit, onSettings: () -> Unit) {
    val c = V.c
    val store = browser.store
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var input by remember { mutableStateOf("") }
    var step by remember { mutableStateOf<String?>(null) } // what Helix is doing right now; null = idle
    var job by remember { mutableStateOf<Job?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var showHistory by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val tab = browser.current
    val onPage = tab != null && !tab.isHome
    val private = tab?.private == true
    val thinking = step != null
    // Open tabs Helix can read side by side.
    val readable = browser.tabs.filter { !it.isHome && it.port != null && it.private == private }

    fun newChat() { job?.cancel(); conversation.clear(); chatId = System.currentTimeMillis(); error = null; showHistory = false }
    fun persist() { if (!private) browser.chats.save(chatId, conversation.toList(), researchMode) }

    suspend fun pageText(t: online.vyomagroup.vastra.browser.Tab, limit: Int): String {
        val (title, body) = withTimeoutOrNull(6000) {
            suspendCancellableCoroutine { cont -> browser.readPage(t) { ti, b -> if (cont.isActive) cont.resume(ti to b) } }
        } ?: (t.title to "")
        return buildString {
            append("Title: ").append(title.ifBlank { t.title }).append("\nURL: ").append(t.url)
            if (body.isNotBlank()) append("\n\n").append(body.take(limit)) else append("\n\n(The page text couldn't be read; answer from the title and URL, and say so.)")
        }
    }

    fun send(text: String, chip: String? = null, usePage: Boolean = onPage && !researchMode, compare: Boolean = false) {
        val q = text.trim(); if (q.isEmpty() || thinking) return
        if (store.aiKey.isBlank()) { onSettings(); return }
        error = null; showHistory = false
        val picture = browser.helixImage.also { browser.helixImage = null }
        conversation.add(Msg("user", q, chip ?: picture?.let { "Image" }, image = picture))
        input = ""
        val research = researchMode && !compare
        step = if (research) "Searching the web" else if (compare) "Reading your tabs" else if (usePage) "Reading the page" else "Thinking"
        job = scope.launch {
            try {
                var sources: List<Source> = emptyList()
                val answer = when {
                    research -> {
                        val found = Research.search(q)
                        if (found.isEmpty()) throw HelixError("Couldn't search the web right now. Check your connection and try again.")
                        step = "Reading ${found.size} sources"
                        sources = Research.read(found)
                        step = "Writing your answer"
                        val history = conversation.dropLast(1) + Msg("user", Research.prompt(q, sources))
                        Helix.ask(store.aiProvider, store.aiBaseUrl, store.aiModel, store.aiKey, history, null, Research.SYSTEM)
                    }
                    compare -> {
                        val pages = readable.take(4).mapIndexed { i, t -> "=== Tab ${i + 1} ===\n" + pageText(t, 5000) }.joinToString("\n\n")
                        step = "Comparing"
                        Helix.ask(store.aiProvider, store.aiBaseUrl, store.aiModel, store.aiKey, conversation.toList(), "These open tabs, side by side:\n\n$pages")
                    }
                    else -> {
                        val page = if (usePage && tab != null && picture == null) pageText(tab, 12000) else null
                        step = "Thinking"
                        Helix.ask(store.aiProvider, store.aiBaseUrl, store.aiModel, store.aiKey, conversation.toList(), page)
                    }
                }
                val (body, ups) = splitFollowUps(answer)
                conversation.add(Msg("helix", body.ifBlank { "I didn't get an answer back. Try again?" }, sources = sources, followUps = ups))
                persist()
            } catch (e: HelixError) { error = e.message } catch (e: kotlinx.coroutines.CancellationException) { error = "Stopped." } catch (e: Exception) { error = "Something went wrong: ${e.message}" }
            step = null
        }
    }

    LaunchedEffect(visible, seed) {
        if (visible && seed != null) { onSeedUsed(); if (store.aiKey.isNotBlank()) send(seed) else input = seed }
    }
    LaunchedEffect(conversation.size, thinking) { if (conversation.isNotEmpty() && !showHistory) listState.animateScrollToItem(conversation.size) }

    VSheet(visible, onDismiss, Modifier.heightIn(max = 760.dp).imePadding()) {
        // ---------------------------------------------------------------- header
        Row(Modifier.padding(start = 22.dp, end = 8.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            HelixMark(size = 34.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(if (showHistory) "Your chats" else "Helix", style = VType.section, color = c.ink)
                Text(
                    when {
                        store.aiKey.isBlank() -> "Not set up yet"
                        showHistory -> "Saved only on this phone"
                        else -> providerOf(store.aiProvider).label + " · " + store.aiModel
                    },
                    style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            if (store.aiKey.isNotBlank()) {
                if (browser.chats.list.isNotEmpty() || showHistory) IconBtn(if (showHistory) VIcons.Close else VIcons.History, if (showHistory) "Close chats" else "Your chats", tint = c.ink2, size = 42.dp) { showHistory = !showHistory }
                if (conversation.isNotEmpty() && !showHistory) IconBtn(VIcons.Plus, "New chat", tint = c.ink2, size = 42.dp) { newChat() }
            }
        }

        if (store.aiKey.isBlank()) {
            SetupCard(onSettings, onGetKey = { browser.newTab(providerOf(store.aiProvider).keyUrl.ifBlank { providerOf("gemini").keyUrl }); onDismiss() })
            return@VSheet
        }

        if (showHistory) {
            ChatList(browser, onOpen = { chat ->
                conversation.clear(); conversation.addAll(chat.msgs); chatId = chat.id; researchMode = chat.research; showHistory = false; error = null
            })
            return@VSheet
        }

        // ------------------------------------------------------------ mode
        ModeSwitch(researchMode, onPage) { researchMode = it }

        // -------------------------------------------------------- messages
        LazyColumn(Modifier.weight(1f, fill = false).fillMaxWidth(), state = listState) {
            if (conversation.isEmpty()) item {
                EmptyState(
                    research = researchMode, onPage = onPage, tabsToCompare = readable.size,
                    onPick = { text, chip, compare -> send(text, chip, compare = compare) },
                    onDraft = { input = it },
                    tasks = store.tasks.filter { !it.done }.joinToString("; ") { it.text },
                )
            }
            itemsIndexed(conversation) { i, m ->
                Bubble(
                    m, last = i == conversation.lastIndex,
                    onCopy = { copy(ctx, m.text); browser.toast("Copied") },
                    onSource = { s -> browser.newTab(s.url); onDismiss() },
                    onFollowUp = { q -> send(q) },
                    onShare = {
                        val src = if (m.sources.isEmpty()) "" else "\n\nSources:\n" + m.sources.joinToString("\n") { "[${it.n}] ${it.url}" }
                        ctx.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, m.text + src), "Share answer"))
                    },
                )
            }
            if (thinking) item {
                Row(Modifier.padding(horizontal = 24.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Breathing(Modifier)
                    Spacer(Modifier.width(12.dp))
                    AnimatedContent(step, transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(150)) }, label = "step") { s ->
                        Text((s ?: "") + "…", style = VType.label, color = c.ink2)
                    }
                }
            }
            error?.let { e -> item {
                Row(Modifier.padding(horizontal = 18.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.emberSoft).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(e, style = VType.label, color = c.ink, modifier = Modifier.weight(1f))
                    if (e.contains("Settings")) Text("Open", style = VType.label, color = c.ember, modifier = Modifier.press(onClick = onSettings).padding(6.dp))
                    else if (e != "Stopped.") Text("Retry", style = VType.label, color = c.ember, modifier = Modifier.press {
                        val last = conversation.lastOrNull { it.role == "user" } ?: return@press
                        conversation.removeAt(conversation.lastIndexOf(last)); send(last.text, last.chip)
                    }.padding(6.dp))
                }
            } }
        }

        // ------------------------------------------------------------ quick actions on a page
        if (conversation.isNotEmpty() && onPage && !researchMode && !thinking) {
            val lang = Locale.getDefault().displayLanguage
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Summarise", icon = VIcons.Text) { send(SUMMARY, "Summarise page") }
                Chip("Key facts", icon = VIcons.Check) { send("List the key facts, numbers and dates on this page.", "Key facts") }
                if (readable.size >= 2) Chip("Compare tabs", icon = VIcons.Compare) { send(COMPARE, "Compare my open tabs", compare = true) }
                Chip("Translate", icon = VIcons.Translate) { send("Translate the main content of this page into ${if (lang == "English") "Hindi" else lang}. Keep it faithful and readable.", "Translate") }
            }
        }

        // ------------------------------------------------------------ input
        Row(
            Modifier.padding(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 12.dp).fillMaxWidth().heightIn(min = 56.dp)
                .clip(RoundedCornerShape(28.dp)).background(c.paper2)
                .border(1.dp, if (researchMode) c.ember.copy(alpha = 0.45f) else c.line, RoundedCornerShape(28.dp))
                .padding(start = 18.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f).padding(vertical = 10.dp)) {
                if (input.isEmpty()) Text(
                    when { researchMode -> "Research anything…"; onPage -> "Ask about this page…"; else -> "Ask Helix…" },
                    style = VType.body, color = c.ink3,
                )
                BasicTextField(input, { input = it }, Modifier.fillMaxWidth().heightIn(max = 140.dp), textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { send(input) }))
            }
            Box(
                Modifier.size(44.dp).clip(CircleShape).background(if (thinking || input.isNotBlank()) c.ember else c.line)
                    .press { if (thinking) job?.cancel() else send(input) },
                contentAlignment = Alignment.Center,
            ) { Icon(if (thinking) VIcons.Stop else if (researchMode) VIcons.Research else VIcons.Send, if (thinking) "Stop" else "Send", Modifier.size(18.dp), tint = c.onEmber) }
        }
    }
}

private const val SUMMARY = "Summarise this page in 5 short bullet points, then one line on why it matters."
private const val COMPARE = "Compare these tabs side by side: what each offers, the key differences, and which suits which kind of person. End with a one-line recommendation."

@Composable
private fun ModeSwitch(research: Boolean, onPage: Boolean, onChange: (Boolean) -> Unit) {
    val c = V.c
    Row(Modifier.padding(horizontal = 18.dp, vertical = 4.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(3.dp)) {
        listOf(false to (if (onPage) "Ask this page" else "Ask"), true to "Research").forEach { (r, label) ->
            val sel = research == r
            Row(
                Modifier.clip(RoundedCornerShape(VShape.pill)).background(if (sel) c.card else c.paper2).press { onChange(r) }.padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(if (r) VIcons.Research else VIcons.Sparkle, null, Modifier.size(15.dp), tint = if (sel) c.ember else c.ink3)
                Spacer(Modifier.width(6.dp))
                Text(label, style = VType.label.copy(fontSize = 13.sp), color = if (sel) c.ink else c.ink3)
            }
        }
    }
}

@Composable
private fun EmptyState(research: Boolean, onPage: Boolean, tabsToCompare: Int, tasks: String, onPick: (String, String?, Boolean) -> Unit, onDraft: (String) -> Unit) {
    val c = V.c
    Column(Modifier.padding(horizontal = 22.dp, vertical = 12.dp)) {
        Text(
            when { research -> "What should I look into?"; onPage -> "What would you like to know\nabout this page?"; else -> "What's on your mind?" },
            style = VType.title.copy(fontSize = 24.sp), color = c.ink,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            if (research) "Helix searches the web, reads the best pages and writes one answer with sources you can check."
            else "Helix reads the page only when you ask, and sends it straight to your own AI provider.",
            style = VType.small, color = c.ink3,
        )
        Spacer(Modifier.height(14.dp))
        val ideas: List<Triple<ImageVector, String, () -> Unit>> = when {
            research -> listOf(
                Triple(VIcons.Compare, "Compare the best phones under ₹30,000") { onPick("Compare the best phones under ₹30,000 right now: camera, battery, software updates and value.", null, false) },
                Triple(VIcons.Globe, "Plan 3 days in Jaipur on a budget") { onPick("Plan 3 days in Jaipur on a budget: where to stay, what to see each day, and rough costs.", null, false) },
                Triple(VIcons.Bulb, "What changed in AI this week?") { onPick("What were the most important AI announcements this week, and why do they matter?", null, false) },
                Triple(VIcons.Edit, "Write your own question") { onDraft("") },
            )
            onPage -> listOfNotNull(
                Triple(VIcons.Text, "Summarise this page") { onPick(SUMMARY, "Summarise page", false) },
                Triple(VIcons.Check, "Key facts and numbers") { onPick("List the key facts, numbers and dates on this page.", "Key facts", false) },
                Triple(VIcons.Bulb, "Explain it simply") { onPick("Explain what this page is about as if I'm new to the topic.", "Explain simply", false) },
                if (tabsToCompare >= 2) Triple(VIcons.Compare, "Compare my $tabsToCompare open tabs") { onPick(COMPARE, "Compare my open tabs", true) }
                else Triple(VIcons.Translate, "Translate this page") { onPick("Translate the main content of this page into ${Locale.getDefault().displayLanguage.let { if (it == "English") "Hindi" else it }}.", "Translate", false) },
            )
            else -> listOf(
                Triple(VIcons.Tasks, "Plan my day") { onPick("Help me plan my day." + if (tasks.isNotBlank()) " My open tasks: $tasks." else "", "Plan my day", false) },
                Triple(VIcons.Bulb, "Explain something") { onDraft("Explain ") },
                Triple(VIcons.Edit, "Write a message for me") { onDraft("Write a short, polite message that ") },
                Triple(VIcons.Translate, "Translate a phrase") { onDraft("Translate into Hindi: ") },
            )
        }
        ideas.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEach { (icon, label, go) ->
                    Column(
                        Modifier.weight(1f).heightIn(min = 92.dp).clip(RoundedCornerShape(18.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(18.dp))
                            .press(onClick = go).padding(14.dp),
                    ) {
                        Icon(icon, null, Modifier.size(20.dp), tint = c.ember)
                        Spacer(Modifier.height(10.dp))
                        Text(label, style = VType.label, color = c.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun Bubble(m: Msg, last: Boolean, onCopy: () -> Unit, onSource: (Source) -> Unit, onFollowUp: (String) -> Unit, onShare: () -> Unit) {
    val c = V.c
    if (m.role == "user") {
        Box(Modifier.fillMaxWidth().padding(start = 60.dp, end = 16.dp, top = 6.dp, bottom = 6.dp), contentAlignment = Alignment.CenterEnd) {
            Column(Modifier.clip(RoundedCornerShape(20.dp, 20.dp, 6.dp, 20.dp)).background(c.ember).padding(horizontal = 16.dp, vertical = 11.dp)) {
                Text(m.chip ?: m.text, style = VType.body, color = c.onEmber)
            }
        }
        return
    }
    Column(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 8.dp).animateContentSize()) {
        if (m.sources.isNotEmpty()) {
            Text("Sources", style = VType.eyebrow, color = c.ink3, modifier = Modifier.padding(start = 22.dp, bottom = 8.dp))
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                m.sources.forEach { s -> SourceCard(s) { onSource(s) } }
            }
            Spacer(Modifier.height(12.dp))
        }
        Column(Modifier.padding(start = 20.dp, end = 24.dp)) {
            Markdown(m.text)
            Row(Modifier.padding(top = 6.dp)) {
                SmallAction(VIcons.Copy, "Copy", onCopy)
                SmallAction(VIcons.Share, "Share", onShare)
            }
        }
        if (last && m.followUps.isNotEmpty()) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp)) {
                m.followUps.forEach { q ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(14.dp)).border(1.dp, c.line, RoundedCornerShape(14.dp))
                            .press { onFollowUp(q) }.padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(VIcons.ChevronRight, null, Modifier.size(14.dp), tint = c.ember)
                        Spacer(Modifier.width(8.dp))
                        Text(q, style = VType.label, color = c.ink, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun SourceCard(s: Source, onClick: () -> Unit) {
    val c = V.c
    Column(
        Modifier.width(168.dp).heightIn(min = 84.dp).clip(RoundedCornerShape(14.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(14.dp))
            .press(onClick = onClick).padding(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(18.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) {
                Text("${s.n}", style = VType.small.copy(fontSize = 10.sp, fontWeight = FontWeight.Bold), color = c.ember)
            }
            Spacer(Modifier.width(6.dp))
            Text(s.host, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.height(6.dp))
        Text(s.title, style = VType.small.copy(fontWeight = FontWeight.Medium), color = c.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SmallAction(icon: ImageVector, label: String, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.clip(RoundedCornerShape(VShape.pill)).press(onClick = onClick).padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(14.dp), tint = c.ink3); Spacer(Modifier.width(5.dp))
        Text(label, style = VType.small, color = c.ink3)
    }
}

@Composable
private fun ChatList(browser: Browser, onOpen: (online.vyomagroup.vastra.helix.Chat) -> Unit) {
    val c = V.c
    val chats = browser.chats.list
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 560.dp)) {
        items(chats, key = { it.id }) { chat ->
            Row(Modifier.fillMaxWidth().press { onOpen(chat) }.padding(start = 22.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(36.dp).clip(CircleShape).background(c.paper2), contentAlignment = Alignment.Center) {
                    Icon(if (chat.research) VIcons.Research else VIcons.Sparkle, null, Modifier.size(17.dp), tint = c.ember)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(chat.title, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(ago(chat.at) + " · " + "${chat.msgs.count { it.role == "user" }} questions", style = VType.small, color = c.ink3)
                }
                IconBtn(VIcons.Trash, "Delete chat", tint = c.ink3, size = 40.dp) { browser.chats.delete(chat.id) }
            }
        }
        if (chats.isNotEmpty()) item {
            Text("Delete all chats", style = VType.label, color = c.ink2, modifier = Modifier.padding(horizontal = 22.dp, vertical = 14.dp).press { browser.chats.clear() }.padding(4.dp))
        }
    }
}

fun ago(t: Long): String {
    val m = (System.currentTimeMillis() - t) / 60000
    return when {
        m < 1 -> "Just now"; m < 60 -> "${m}m ago"; m < 60 * 24 -> "${m / 60}h ago"; m < 60 * 24 * 7 -> "${m / 60 / 24}d ago"
        else -> java.text.SimpleDateFormat("d MMM", Locale.getDefault()).format(java.util.Date(t))
    }
}

@Composable
private fun SetupCard(onSettings: () -> Unit, onGetKey: () -> Unit) {
    val c = V.c
    Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(20.dp)) {
            Text("Bring your own AI", style = VType.title.copy(fontSize = 24.sp), color = c.ink)
            Spacer(Modifier.height(8.dp))
            Text(
                "Helix runs on your own key, so your questions go straight from this phone to the provider you choose. No Vastra account, no middleman. Gemini's free tier is plenty for everyday use.",
                style = VType.body, color = c.ink2,
            )
            Spacer(Modifier.height(16.dp))
            listOf("Tap Get a key and create one", "Copy it and come back", "Vastra spots it and connects for you").forEachIndexed { i, s ->
                Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(24.dp).clip(CircleShape).border(1.5.dp, c.ember, CircleShape), contentAlignment = Alignment.Center) {
                        Text("${i + 1}", style = VType.small, color = c.ember)
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(s, style = VType.label, color = c.ink)
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GhostButton("Set up", Modifier.weight(1f), icon = VIcons.Key, onClick = onSettings)
            PrimaryButton("Get a key", Modifier.weight(1f), icon = VIcons.Open, onClick = onGetKey)
        }
        Spacer(Modifier.height(16.dp))
    }
}

private fun copy(ctx: Context, text: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Helix", text))
}
