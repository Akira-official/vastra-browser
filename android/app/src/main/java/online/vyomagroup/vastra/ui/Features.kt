package online.vyomagroup.vastra.ui

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.text.format.Formatter
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.data.Login
import online.vyomagroup.vastra.data.Passwords
import org.json.JSONObject
import org.mozilla.geckoview.GeckoSession.PermissionDelegate
import java.net.URL
import java.util.Locale

// ================================================================ reader

/** Shown article. [url] is where it came from; [saved] if opened from the reading list. */
class ReaderDoc(val url: String, val article: JSONObject, val saved: Boolean)

@Composable
fun ReaderScreen(browser: Browser, doc: ReaderDoc?, onClose: () -> Unit, onOpenUrl: (String) -> Unit) {
    AnimatedVisibility(doc != null, enter = slideInVertically(vSpring()) { it / 5 } + fadeIn(tween(200)), exit = slideOutVertically(tween(200)) { it / 5 } + fadeOut(tween(160))) {
        val d = doc ?: return@AnimatedVisibility
        val store = browser.store
        val dark = when (store.readerTheme) { "paper" -> false; "night" -> true; "sepia" -> false; else -> V.c.isDark }
        val bg = when (store.readerTheme) { "sepia" -> Color(0xFFF4ECD8); else -> if (dark) Color(0xFF14110D) else Color(0xFFFAF8F5) }
        val ink = when (store.readerTheme) { "sepia" -> Color(0xFF3B2F22); else -> if (dark) Color(0xFFE9E3DA) else Color(0xFF1A1714) }
        val ink2 = ink.copy(alpha = 0.62f)
        val c = V.c
        val ctx = LocalContext.current
        val blocks = remember(d) { (0 until (d.article.optJSONArray("blocks")?.length() ?: 0)).map { d.article.getJSONArray("blocks").getJSONObject(it) } }
        var showTools by remember { mutableStateOf(false) }
        val tts = rememberReadAloud(blocks)
        val list = rememberLazyListState()
        LaunchedEffect(tts.index) { if (tts.index >= 0) list.animateScrollToItem(tts.index + 1) }
        val size = store.readerSize

        Box(Modifier.fillMaxSize().background(bg)) {
            LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(start = 24.dp, end = 24.dp, top = 0.dp, bottom = 140.dp)) {
                item {
                    Column(Modifier.statusBarsPadding().padding(top = 64.dp, bottom = 22.dp)) {
                        Text(d.article.optString("site").uppercase(), style = VType.eyebrow, color = c.ember)
                        Spacer(Modifier.height(12.dp))
                        Text(d.article.optString("title"), style = VType.display.copy(fontSize = (size + 11).sp, lineHeight = (size + 18).sp), color = ink)
                        val by = d.article.optString("byline")
                        val mins = (d.article.optInt("length", 0) / 5 / 220).coerceAtLeast(1)
                        Spacer(Modifier.height(10.dp))
                        Text(listOf(by, "$mins min read").filter { it.isNotBlank() }.joinToString(" · "), style = VType.small, color = ink2)
                    }
                }
                itemsIndexed(blocks) { i, b ->
                    val speaking = tts.index == i
                    val hl by animateColorAsState(if (speaking) c.emberSoft else Color.Transparent, label = "hl")
                    val t = b.optString("t"); val x = b.optString("x")
                    val m = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(hl)
                    when (t) {
                        "h" -> Text(x, style = VType.section.copy(fontSize = (size + 4).sp, lineHeight = (size + 10).sp), color = ink, modifier = m.padding(top = 18.dp, bottom = 8.dp))
                        "h4" -> Text(x, style = VType.bodyStrong.copy(fontSize = size.sp), color = ink, modifier = m.padding(top = 12.dp, bottom = 6.dp))
                        "q" -> Row(m.padding(vertical = 10.dp)) {
                            Box(Modifier.width(3.dp).height(((x.length / 40 + 1) * (size + 10)).dp.coerceAtMost(400.dp)).background(c.ember))
                            Spacer(Modifier.width(14.dp))
                            Text(x, style = VType.body.copy(fontFamily = Playfair, fontStyle = FontStyle.Italic, fontSize = (size + 1).sp, lineHeight = (size * 1.55f).sp), color = ink)
                        }
                        "code" -> Text(x, style = VType.mono.copy(fontSize = (size - 4).sp), color = ink, modifier = m.padding(vertical = 8.dp).background(ink.copy(alpha = 0.06f), RoundedCornerShape(10.dp)).padding(12.dp))
                        "li" -> Row(m.padding(vertical = 4.dp)) {
                            Text("•", style = VType.body.copy(fontSize = size.sp), color = c.ember, modifier = Modifier.width(18.dp))
                            Text(x, style = VType.body.copy(fontSize = size.sp, lineHeight = (size * 1.6f).sp), color = ink)
                        }
                        "img" -> NetImage(b.optString("src"), x, ink2, Modifier.padding(vertical = 12.dp))
                        else -> Text(x, style = VType.body.copy(fontSize = size.sp, lineHeight = (size * 1.65f).sp), color = ink, modifier = m.padding(vertical = 8.dp))
                    }
                }
                item {
                    Column(Modifier.padding(top = 30.dp)) {
                        Box(Modifier.fillMaxWidth().height(1.dp).background(ink.copy(alpha = 0.12f)))
                        Spacer(Modifier.height(14.dp))
                        Text("Open the original page", style = VType.label, color = c.ember, modifier = Modifier.press { onOpenUrl(d.url) }.padding(vertical = 8.dp))
                    }
                }
            }

            // status bar scrim, so text never runs under the clock
            Box(Modifier.fillMaxWidth().background(bg).statusBarsPadding())
            // floating top: close
            Row(Modifier.statusBarsPadding().padding(8.dp)) {
                Box(Modifier.size(44.dp).clip(CircleShape).background(bg.copy(alpha = 0.9f)).press(onClick = { tts.stop(); onClose() }), contentAlignment = Alignment.Center) {
                    Icon(VIcons.Close, "Close reader", Modifier.size(20.dp), tint = ink)
                }
            }

            // bottom toolbar
            Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(14.dp)) {
                AnimatedVisibility(showTools) {
                    Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Text size", style = VType.label, color = c.ink2, modifier = Modifier.weight(1f))
                            Box(Modifier.size(40.dp).clip(CircleShape).background(c.paper2).press { store.updateReader(size - 1, store.readerTheme) }, contentAlignment = Alignment.Center) { Text("A", style = VType.label, color = c.ink) }
                            Text("$size", style = VType.label, color = c.ink, modifier = Modifier.padding(horizontal = 14.dp))
                            Box(Modifier.size(40.dp).clip(CircleShape).background(c.paper2).press { store.updateReader(size + 1, store.readerTheme) }, contentAlignment = Alignment.Center) { Text("A", style = VType.section, color = c.ink) }
                        }
                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("auto" to "Auto", "paper" to "Paper", "sepia" to "Sepia", "night" to "Night").forEach { (id, l) ->
                                Chip(l, Modifier.weight(1f), selected = store.readerTheme == id) { store.updateReader(size, id) }
                            }
                        }
                    }
                }
                Row(
                    Modifier.fillMaxWidth().height(58.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.pill)).padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    ReaderAction(if (tts.speaking) VIcons.Stop else VIcons.Play, if (tts.speaking) "Stop" else "Listen", active = tts.speaking) { if (tts.speaking) tts.stop() else tts.play(maxOf(0, list.firstVisibleItemIndex - 1)) }
                    ReaderAction(VIcons.Text, "Aa", active = showTools) { showTools = !showTools }
                    val saved = browser.readingList.contains(d.url)
                    ReaderAction(if (saved) VIcons.BookmarkFill else VIcons.Bookmark, if (saved) "Saved" else "Save", active = saved) {
                        if (!saved) { browser.readingList.save(d.url, d.article); browser.toast("Saved to your reading list. It works offline.") }
                    }
                    ReaderAction(VIcons.Share, "Share") {
                        ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, d.url), "Share"))
                    }
                }
            }
        }
        BackHandler { tts.stop(); onClose() }
    }
}

@Composable
private fun ReaderAction(icon: ImageVector, label: String, active: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.clip(RoundedCornerShape(VShape.pill)).background(if (active) c.emberSoft else Color.Transparent).press(onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(18.dp), tint = if (active) c.ember else c.ink)
        Spacer(Modifier.width(6.dp))
        Text(label, style = VType.label, color = if (active) c.ember else c.ink, maxLines = 1, softWrap = false)
    }
}

/** Loads an article image once, off the main thread. */
@Composable
private fun NetImage(src: String, caption: String, captionColor: Color, modifier: Modifier) {
    var img by remember(src) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(src) {
        img = withContext(Dispatchers.IO) {
            runCatching {
                val c = URL(src).openConnection(); c.connectTimeout = 8000; c.readTimeout = 10000
                val bytes = c.getInputStream().use { it.readBytes() }
                if (bytes.size > 6_000_000) null else {
                    val o = BitmapFactory.Options().apply { inSampleSize = 1 }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)?.let { b ->
                        val w = 1080.coerceAtMost(b.width); android.graphics.Bitmap.createScaledBitmap(b, w, b.height * w / b.width.coerceAtLeast(1), true).asImageBitmap()
                    }
                }
            }.getOrNull()
        }
    }
    Column(modifier.fillMaxWidth()) {
        img?.let { Image(it, caption, Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)), contentScale = ContentScale.FillWidth) }
        if (caption.isNotBlank() && img != null) Text(caption, style = VType.small, color = captionColor, modifier = Modifier.padding(top = 6.dp))
    }
}

/** Android's text-to-speech, reading one paragraph after another and following along. */
class ReadAloud { var index by mutableIntStateOf(-1); var speaking by mutableStateOf(false); var play: (Int) -> Unit = {}; var stop: () -> Unit = {} }

@Composable
private fun rememberReadAloud(blocks: List<JSONObject>): ReadAloud {
    val ctx = LocalContext.current
    val ra = remember { ReadAloud() }
    DisposableEffect(blocks) {
        var ready = false
        var pendingStart = -1
        lateinit var tts: TextToSpeech
        fun speakFrom(start: Int) {
            tts.stop()
            ra.speaking = true
            blocks.forEachIndexed { i, b ->
                if (i >= start && b.optString("t") != "img" && b.optString("x").isNotBlank())
                    tts.speak(b.optString("x"), TextToSpeech.QUEUE_ADD, null, "b$i")
            }
        }
        tts = TextToSpeech(ctx) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (ready) {
                tts.language = Locale.getDefault()
                tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(id: String?) { ra.index = id?.removePrefix("b")?.toIntOrNull() ?: -1 }
                    override fun onDone(id: String?) {
                        val i = id?.removePrefix("b")?.toIntOrNull() ?: return
                        if (blocks.indices.none { it > i && blocks[it].optString("t") != "img" }) { ra.speaking = false; ra.index = -1 }
                    }
                    @Deprecated("Deprecated in Java") override fun onError(id: String?) { ra.speaking = false }
                })
                if (pendingStart >= 0) speakFrom(pendingStart)
            }
        }
        ra.play = { start -> if (ready) speakFrom(start) else pendingStart = start }
        ra.stop = { runCatching { tts.stop() }; ra.speaking = false; ra.index = -1 }
        onDispose { runCatching { tts.stop(); tts.shutdown() } }
    }
    return ra
}

// ========================================================= permission ask

@Composable
fun PermissionSheet(browser: Browser) {
    val c = V.c
    val ask = browser.permissionAsk
    VSheet(ask != null, { ask?.answer?.invoke(false) }) {
        val a = ask ?: return@VSheet
        Column(Modifier.padding(horizontal = 22.dp, vertical = 8.dp)) {
            Box(Modifier.size(52.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) {
                Icon(when (a.icon) { "camera" -> VIcons.Camera; "mic" -> VIcons.Mic; "location" -> VIcons.Pin; "drm" -> VIcons.Play; else -> VIcons.Shield }, null, Modifier.size(24.dp), tint = c.ember)
            }
            Spacer(Modifier.height(14.dp))
            Text("Allow ${a.host} to ${a.what}?", style = VType.section, color = c.ink)
            Spacer(Modifier.height(6.dp))
            Text("You can change this any time in Settings → Site permissions.", style = VType.small, color = c.ink3)
            Spacer(Modifier.height(20.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton("Block", Modifier.weight(1f)) { a.answer(false) }
                PrimaryButton("Allow", Modifier.weight(1f)) { a.answer(true) }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

// =============================================================== downloads

@Composable
fun DownloadsScreen(browser: Browser, onClose: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val d = browser.downloads
    SubScreen("Downloads", onClose) {
        if (d.tasks.isEmpty()) EmptyNote(VIcons.Download, "No downloads yet", "Files you download show up here. Pause and resume any time; if the internet drops, they carry on by themselves.")
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
            itemsIndexed(d.tasks, key = { _, t -> t.id }) { _, t -> DownloadRow(browser, t) }
        }
    }
}

private fun fileIcon(mime: String, name: String): ImageVector = when {
    mime == "application/pdf" || name.endsWith(".pdf", true) -> VIcons.Pdf
    mime.startsWith("image/") -> VIcons.Camera
    mime.startsWith("video/") || mime.startsWith("audio/") -> VIcons.Play
    mime.startsWith("text/") || mime.contains("html") -> VIcons.Text
    else -> VIcons.Folder
}

@Composable
private fun DownloadRow(browser: Browser, t: online.vyomagroup.vastra.data.DlTask) {
    val c = V.c
    val ctx = LocalContext.current
    val d = browser.downloads
    val done = t.state == online.vyomagroup.vastra.data.DlState.Done
    val pct by animateFloatAsState(t.progress, tween(300), label = "dl")
    Column(Modifier.fillMaxWidth().clickable(enabled = done) { openTask(ctx, browser, t) }.padding(horizontal = 20.dp, vertical = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(13.dp)).background(if (done) c.emberSoft else c.paper2), contentAlignment = Alignment.Center) {
                Icon(fileIcon(t.mime, t.name), null, Modifier.size(20.dp), tint = if (t.state == online.vyomagroup.vastra.data.DlState.Failed) c.ink3 else c.ember)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(t.name, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val size = if (t.total > 0) Formatter.formatShortFileSize(ctx, t.total) else ""
                val sofar = Formatter.formatShortFileSize(ctx, t.done)
                Text(
                    when (t.state) {
                        online.vyomagroup.vastra.data.DlState.Running -> (if (t.total > 0) "$sofar of $size" else sofar) + if (t.speed > 0) " · ${Formatter.formatShortFileSize(ctx, t.speed)}/s" else ""
                        online.vyomagroup.vastra.data.DlState.Paused -> "Paused · " + (if (t.total > 0) "$sofar of $size" else sofar)
                        online.vyomagroup.vastra.data.DlState.Waiting -> "Waiting for internet · resumes by itself"
                        online.vyomagroup.vastra.data.DlState.Failed -> t.error ?: "Failed"
                        online.vyomagroup.vastra.data.DlState.Done -> listOf(size, displayHost(t.url), ago(t.at)).filter { it.isNotBlank() }.joinToString(" · ")
                    },
                    style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            when (t.state) {
                online.vyomagroup.vastra.data.DlState.Running, online.vyomagroup.vastra.data.DlState.Waiting -> {
                    IconBtn(VIcons.Pause, "Pause", tint = c.ink2, size = 40.dp) { d.pause(t) }
                    IconBtn(VIcons.Close, "Cancel", tint = c.ink3, size = 40.dp) { d.cancel(t) }
                }
                online.vyomagroup.vastra.data.DlState.Paused -> {
                    IconBtn(VIcons.Play, "Resume", tint = c.ember, size = 40.dp) { d.resume(t) }
                    IconBtn(VIcons.Close, "Cancel", tint = c.ink3, size = 40.dp) { d.cancel(t) }
                }
                online.vyomagroup.vastra.data.DlState.Failed -> {
                    IconBtn(VIcons.Reload, "Retry", tint = c.ember, size = 40.dp) { d.resume(t) }
                    IconBtn(VIcons.Trash, "Remove", tint = c.ink3, size = 40.dp) { d.remove(t, deleteFile = true) }
                }
                online.vyomagroup.vastra.data.DlState.Done -> {
                    IconBtn(VIcons.Share, "Share", tint = c.ink2, size = 40.dp) { shareTask(ctx, t) }
                    IconBtn(VIcons.Trash, "Delete", tint = c.ink3, size = 40.dp) { d.remove(t, deleteFile = true); browser.toast("Deleted ${t.name.take(30)}") }
                }
            }
        }
        if (!done && t.state != online.vyomagroup.vastra.data.DlState.Failed) {
            Spacer(Modifier.height(10.dp))
            Box(Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(VShape.pill)).background(c.line)) {
                if (t.total > 0) Box(Modifier.fillMaxWidth(pct.coerceIn(0.02f, 1f)).height(5.dp).clip(RoundedCornerShape(VShape.pill)).background(if (t.state == online.vyomagroup.vastra.data.DlState.Running) c.ember else c.ink3))
            }
        }
    }
}

/** PDFs and web pages open right in Vastra; anything else in the app Android picks. */
fun openTask(ctx: Context, b: Browser, t: online.vyomagroup.vastra.data.DlTask) {
    val uri = t.uri?.let { android.net.Uri.parse(it) } ?: run { b.toast("That file is no longer there"); return }
    openUri(ctx, b, uri, t.mime)
}

private fun shareTask(ctx: Context, t: online.vyomagroup.vastra.data.DlTask) {
    val uri = t.uri?.let { android.net.Uri.parse(it) } ?: return
    ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(t.mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share"))
}

// =============================================================== passwords

@Composable
fun PasswordsScreen(browser: Browser, onClose: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val activity = ctx as Activity
    val pw = browser.passwords
    var unlocked by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val revealed = remember { mutableStateMapOf<String, Boolean>() }
    fun unlock() = Passwords.unlock(activity, "Saved passwords") { ok, msg -> unlocked = ok; message = msg }
    LaunchedEffect(Unit) { unlock() }
    SubScreen("Passwords", onClose) {
        Row(Modifier.fillMaxWidth().clickable { pw.updateOffer(!pw.offerToSave) }.padding(horizontal = 22.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Offer to save passwords", style = VType.body, color = c.ink)
                Text("Encrypted by this phone's secure chip. Never sent anywhere.", style = VType.small, color = c.ink3)
            }
            Toggle(pw.offerToSave)
        }
        if (!unlocked) {
            Column(Modifier.fillMaxWidth().padding(36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(64.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(VIcons.Lock, null, Modifier.size(28.dp), tint = c.ember) }
                Spacer(Modifier.height(14.dp))
                Text("${pw.logins.size} saved", style = VType.section, color = c.ink)
                Spacer(Modifier.height(6.dp))
                Text(message ?: "Unlock with your fingerprint, face or screen lock to see them.", style = VType.body, color = c.ink3, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                Spacer(Modifier.height(18.dp))
                PrimaryButton("Unlock", icon = VIcons.Key) { unlock() }
            }
            return@SubScreen
        }
        if (pw.logins.isEmpty()) EmptyNote(VIcons.Key, "No saved passwords", "When you sign in to a site, Vastra offers to remember it.")
        LazyColumn(Modifier.weight(1f)) {
            itemsIndexed(pw.logins.sortedBy { it.host }, key = { _, it -> it.guid }) { _, l -> LoginRow(l, revealed[l.guid] == true, onReveal = { revealed[l.guid] = !(revealed[l.guid] ?: false) },
                onCopy = {
                    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("password", l.password).apply {
                        description.extras = android.os.PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
                    })
                    browser.toast("Password copied")
                }, onDelete = { pw.delete(l); browser.toast("Password deleted") }) }
            if (pw.neverSave.isNotEmpty()) item {
                Eyebrow("Never saved for", Modifier.padding(start = 22.dp, top = 22.dp, bottom = 6.dp))
            }
            itemsIndexed(pw.neverSave.toList(), key = { _, h -> "never-$h" }) { _, h ->
                ListRow(VIcons.Globe, h, trailing = { Text("Remove", style = VType.label, color = c.ember, modifier = Modifier.press { pw.allowAgain(h) }.padding(8.dp)) }) {}
            }
        }
    }
}

@Composable
private fun LoginRow(l: Login, shown: Boolean, onReveal: () -> Unit, onCopy: () -> Unit, onDelete: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 6.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Monogram(l.host, 38.dp)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(l.host, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(l.username.ifBlank { "(no username)" }, style = VType.small, color = c.ink3, maxLines = 1)
            Text(if (shown) l.password else "•".repeat(l.password.length.coerceIn(6, 14)), style = VType.mono.copy(fontSize = 13.sp), color = c.ink2, maxLines = 1)
        }
        IconBtn(if (shown) VIcons.EyeOff else VIcons.Eye, if (shown) "Hide" else "Show", tint = c.ink2, size = 40.dp, onClick = onReveal)
        IconBtn(VIcons.Copy, "Copy password", tint = c.ink2, size = 40.dp, onClick = onCopy)
        IconBtn(VIcons.Trash, "Delete", tint = c.ink3, size = 40.dp, onClick = onDelete)
    }
}

// ======================================================== site permissions

@Composable
fun SitePermissionsScreen(browser: Browser, onClose: () -> Unit) {
    val c = V.c
    var content by remember { mutableStateOf<List<PermissionDelegate.ContentPermission>>(emptyList()) }
    var tick by remember { mutableIntStateOf(0) }
    LaunchedEffect(tick) {
        browser.runtime.storageController.allPermissions.accept({ l -> content = l.orEmpty().filter { it.permission in setOf(PermissionDelegate.PERMISSION_GEOLOCATION, PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS, PermissionDelegate.PERMISSION_STORAGE_ACCESS, PermissionDelegate.PERMISSION_LOCAL_NETWORK_ACCESS, PermissionDelegate.PERMISSION_LOCAL_DEVICE_ACCESS) && !it.privateMode } }, {})
    }
    SubScreen("Site permissions", onClose) {
        Text("Sites ask before using your camera, microphone or location. Here's what you've decided.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        val rows = content.map { Triple(online.vyomagroup.vastra.data.Store.hostOf(it.uri) ?: it.uri, permName(it.permission), it.value == PermissionDelegate.ContentPermission.VALUE_ALLOW) to it } +
            browser.sitePerms.media.map { Triple(it.first, if (it.second == "camera") "Camera" else "Microphone", it.third) to null }
        if (rows.isEmpty()) EmptyNote(VIcons.Shield, "Nothing decided yet", "When a site asks for something, your answer appears here.")
        LazyColumn(Modifier.weight(1f)) {
            itemsIndexed(rows.sortedBy { it.first.first }) { _, (row, perm) ->
                val (host, what, allowed) = row
                Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 10.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Monogram(host, 36.dp)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(host, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("$what · ${if (allowed) "Allowed" else "Blocked"}", style = VType.small, color = if (allowed) c.ember else c.ink3)
                    }
                    Text("Reset", style = VType.label, color = c.ink2, modifier = Modifier.press {
                        if (perm != null) browser.runtime.storageController.setPermission(perm, PermissionDelegate.ContentPermission.VALUE_PROMPT)
                        else browser.sitePerms.forget(host, if (what == "Camera") "camera" else "mic")
                        tick++
                    }.padding(10.dp))
                }
            }
        }
    }
}

private fun permName(p: Int) = when (p) {
    PermissionDelegate.PERMISSION_GEOLOCATION -> "Location"
    PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> "Protected media"
    PermissionDelegate.PERMISSION_STORAGE_ACCESS -> "Cross-site cookies"
    else -> "Local network"
}

// ================================================================ shared

@Composable
fun SubScreen(title: String, onClose: () -> Unit, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    val c = V.c
    Box(Modifier.fillMaxSize().background(c.paper), contentAlignment = Alignment.TopCenter) {
    Column(Modifier.widthIn(max = 840.dp).fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 6.dp, end = 16.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(VIcons.Back, "Back", onClick = onClose)
            Spacer(Modifier.width(4.dp))
            Text(title, style = VType.title, color = c.ink)
        }
        content()
    }
    }
    BackHandler(onBack = onClose)
}

@Composable
fun EmptyNote(icon: ImageVector, title: String, body: String) {
    val c = V.c
    Column(Modifier.fillMaxWidth().padding(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(56.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(24.dp), tint = c.ember) }
        Spacer(Modifier.height(14.dp))
        Text(title, style = VType.section, color = c.ink)
        Spacer(Modifier.height(6.dp))
        Text(body, style = VType.body, color = c.ink3, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

// ========================================================== login prompts

@Composable
fun LoginSaveSheet(browser: Browser, p: online.vyomagroup.vastra.browser.PagePrompt.LoginSave, done: () -> Unit) {
    val c = V.c
    VSheet(true, { p.dismiss(); done() }) {
        Column(Modifier.padding(horizontal = 22.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(48.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(VIcons.Key, null, Modifier.size(22.dp), tint = c.ember) }
                Spacer(Modifier.width(14.dp))
                Column {
                    Text(if (p.update) "Update password?" else "Save password?", style = VType.section, color = c.ink)
                    Text("${p.username.ifBlank { "Your login" }} · ${p.host}", style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Spacer(Modifier.height(10.dp))
            Text("Encrypted on this phone and filled in next time. Only you can see it, after a fingerprint check.", style = VType.small, color = c.ink2)
            Spacer(Modifier.height(18.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton("Never", Modifier.weight(1f)) { browser.passwords.never(p.host); p.dismiss(); done() }
                GhostButton("Not now", Modifier.weight(1f)) { p.dismiss(); done() }
                PrimaryButton(if (p.update) "Update" else "Save", Modifier.weight(1f)) { p.save(); done(); browser.toast("Password saved") }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

@Composable
fun LoginSelectSheet(p: online.vyomagroup.vastra.browser.PagePrompt.LoginSelect, done: () -> Unit) {
    val c = V.c
    VSheet(true, { p.dismiss(); done() }) {
        Text("Sign in as", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        p.p.options.forEachIndexed { i, o ->
            ListRow(VIcons.User, o.value.username.orEmpty().ifBlank { "(no username)" }, online.vyomagroup.vastra.data.Store.hostOf(o.value.origin)) { p.pick(i); done() }
        }
        Spacer(Modifier.height(12.dp))
    }
}

/** Little "Translate" pill inside the address bar when a page isn't in your language. */
@Composable
fun TranslatePill(browser: Browser, tab: online.vyomagroup.vastra.browser.Tab) {
    val c = V.c
    tab.offerTranslate ?: return
    val translated = tab.translatedTo != null
    // Icon only, so the address keeps its room; filled when the page is translated.
    Box(
        Modifier.size(34.dp).clip(CircleShape).background(if (translated) c.ember else Color.Transparent)
            .press { if (translated) browser.showOriginal(tab) else browser.translate(tab) },
        contentAlignment = Alignment.Center,
    ) {
        if (tab.translating) Breathing(Modifier.size(16.dp))
        else Icon(VIcons.Translate, if (translated) "Show original" else "Translate page", Modifier.size(18.dp), tint = if (translated) c.onEmber else c.ember)
    }
}

// ============================================================ site shield

@Composable
fun ShieldSheet(browser: Browser, visible: Boolean, onDismiss: () -> Unit, onSettings: () -> Unit) {
    val c = V.c
    val tab = browser.current
    var showList by remember { mutableStateOf(false) }
    var forgetHost by remember { mutableStateOf<String?>(null) }
    forgetHost?.let { h -> ForgetSiteDialog(browser, h, onDismiss = { forgetHost = null }, onDone = onDismiss) }
    VSheet(visible && tab != null && !tab.isHome, onDismiss, Modifier.heightIn(max = 720.dp)) {
        val t = tab ?: return@VSheet
        val on = !t.protectionOff
        androidx.compose.foundation.lazy.LazyColumn(Modifier.fillMaxWidth()) {
            item {
                Column(Modifier.padding(horizontal = 22.dp, vertical = 6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(52.dp).clip(CircleShape).background(if (on) c.emberSoft else c.paper2), contentAlignment = Alignment.Center) {
                            Icon(if (on) VIcons.Shield else VIcons.ShieldOff, null, Modifier.size(24.dp), tint = if (on) c.ember else c.ink3)
                        }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(t.host, style = VType.section, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                (if (t.secure) "Secure connection" else "Not secure") + if (t.private) " · Private" else "",
                                style = VType.small, color = if (t.secure) c.ink3 else c.ember,
                            )
                        }
                    }
                    Spacer(Modifier.height(16.dp))
                    if (on) {
                        Text(if (t.blocked == 0) "Nothing to block here so far" else "${t.blocked} blocked on this page",
                            style = VType.title.copy(fontSize = 24.sp), color = c.ink)
                        Spacer(Modifier.height(4.dp))
                        Text("Trackers are stopped before they load, so pages are lighter and nobody follows you between sites.", style = VType.small, color = c.ink3)
                    } else {
                        Text("Protection is off here", style = VType.title.copy(fontSize = 24.sp), color = c.ink)
                        Spacer(Modifier.height(4.dp))
                        Text("Trackers on ${t.host} can load. Use this only for a site that doesn't work with protection on.", style = VType.small, color = c.ink3)
                    }
                }
            }
            if (on && t.blockedItems.isNotEmpty()) {
                item {
                    val counts = t.blockedItems.groupingBy { it.second }.eachCount().entries.sortedByDescending { it.value }
                    Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(vertical = 6.dp)) {
                        counts.forEach { (cat, n) ->
                            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(c.ember))
                                Spacer(Modifier.width(12.dp))
                                Text(cat + if (n == 1) "" else "s", style = VType.body, color = c.ink, modifier = Modifier.weight(1f))
                                Text("$n", style = VType.bodyStrong, color = c.ink)
                            }
                        }
                    }
                    Text(if (showList) "Hide the list" else "See what was blocked", style = VType.label, color = c.ember,
                        modifier = Modifier.padding(horizontal = 22.dp).press { showList = !showList }.padding(vertical = 8.dp))
                }
                if (showList) itemsIndexed(t.blockedItems.toList()) { _, (host, cat) ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(host, style = VType.mono.copy(fontSize = 13.sp), color = c.ink2, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(cat, style = VType.small, color = c.ink3)
                    }
                }
            }
            item {
                Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card))
                            .clickable { browser.setSiteProtection(t, !on) }.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Tracking protection for this site", style = VType.bodyStrong, color = c.ink)
                            Text(if (on) "On · Turn off if the site breaks" else "Off · Tap to turn back on", style = VType.small, color = c.ink3)
                        }
                        Spacer(Modifier.width(12.dp))
                        Toggle(on)
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        (if (browser.store.adBlock) "Ads are also blocked by uBlock Origin. " else "") + (if (browser.store.httpsOnly) "HTTPS-only mode is on." else ""),
                        style = VType.small, color = c.ink3,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Privacy settings", style = VType.label, color = c.ember, modifier = Modifier.press(onClick = onSettings).padding(vertical = 10.dp))
                        Spacer(Modifier.weight(1f))
                        if (!t.private) Text("Forget this site", style = VType.label, color = c.ink2, modifier = Modifier.press { forgetHost = t.host }.padding(vertical = 10.dp, horizontal = 4.dp))
                    }
                }
            }
        }
    }
}

// ======================================================= private tab lock

/** Covers private tabs until the user proves it's them. */
@Composable
fun PrivateLock(browser: Browser, active: Boolean) {
    AnimatedVisibility(active, enter = fadeIn(tween(0)), exit = fadeOut(tween(220))) {
        VastraTheme(browser.store.theme, private = true) {
            Box(Modifier.fillMaxSize().background(V.c.paper).clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null) {}) {
                PrivateLockPanel(browser, autoPrompt = true)
            }
        }
    }
}

@Composable
fun PrivateLockPanel(browser: Browser, autoPrompt: Boolean = false) {
    val c = V.c
    val activity = LocalContext.current as Activity
    var message by remember { mutableStateOf<String?>(null) }
    fun unlock() = Passwords.unlock(activity, "Private tabs") { ok, msg ->
        if (ok) browser.privateLocked = false
        else if (msg != null && msg.contains("screen lock")) { browser.privateLocked = false; browser.toast("Set a screen lock to protect private tabs") }
        else message = msg
    }
    // Locking happens while Vastra is in the background; wait until it's on screen again, or Android cancels the prompt.
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    LaunchedEffect(autoPrompt) {
        if (autoPrompt) {
            owner.lifecycle.currentStateFlow.first { it.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED) }
            delay(300); unlock()
        }
    }
    Column(Modifier.fillMaxSize().padding(36.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(72.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(VIcons.Mask, null, Modifier.size(32.dp), tint = c.ember) }
        Spacer(Modifier.height(18.dp))
        Text("Private tabs are locked", style = VType.title.copy(fontSize = 26.sp), color = c.ink)
        Spacer(Modifier.height(8.dp))
        Text(message ?: "Unlock with your fingerprint, face or screen lock.", style = VType.body, color = c.ink3, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        PrimaryButton("Unlock", icon = VIcons.Lock) { unlock() }
        Spacer(Modifier.height(6.dp))
        Text("Go to normal tabs", style = VType.label, color = c.ink2, modifier = Modifier.press {
            browser.tabs.lastOrNull { !it.private }?.let { browser.select(it) } ?: browser.newTab(private = false)
        }.padding(14.dp))
    }
}
