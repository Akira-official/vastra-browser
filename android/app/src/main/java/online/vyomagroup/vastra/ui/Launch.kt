package online.vyomagroup.vastra.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.data.Importer
import org.json.JSONArray

// ===================================================================== changelog

class Release(val version: String, val date: String, val title: String, val highlights: List<Triple<String, String, String>>)

/** Release notes ship inside the app, so What's new works offline. */
fun releases(ctx: Context): List<Release> = runCatching {
    val a = JSONArray(ctx.assets.open("changelog.json").bufferedReader().use { it.readText() })
    (0 until a.length()).map { i ->
        val o = a.getJSONObject(i)
        val h = o.getJSONArray("highlights")
        Release(o.getString("version"), o.optString("date"), o.optString("title"), (0 until h.length()).map { j -> h.getJSONArray(j).let { Triple(it.getString(0), it.getString(1), it.getString(2)) } })
    }
}.getOrDefault(emptyList())

private fun iconFor(id: String): ImageVector = when (id) {
    "news" -> VIcons.News; "research" -> VIcons.Research; "sparkle" -> VIcons.Sparkle; "shield" -> VIcons.Shield
    "import" -> VIcons.Import; "scan" -> VIcons.Scan; "pdf" -> VIcons.Pdf; "key" -> VIcons.Key; "layers" -> VIcons.Layers; "grid" -> VIcons.Grid; else -> VIcons.Check
}

@Composable
private fun Highlights(r: Release) {
    val c = V.c
    r.highlights.forEach { (icon, title, body) ->
        Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.Top) {
            Box(Modifier.size(38.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(iconFor(icon), null, Modifier.size(18.dp), tint = c.ember) }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = VType.bodyStrong, color = c.ink)
                Text(body, style = VType.small, color = c.ink2)
            }
        }
    }
}

/** Shown once after an update. */
@Composable
fun WhatsNewSheet(visible: Boolean, onDismiss: () -> Unit, onChangelog: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val r = remember { releases(ctx).firstOrNull { it.version == online.vyomagroup.vastra.BuildConfig.VERSION_NAME } ?: releases(ctx).firstOrNull() }
    VSheet(visible && r != null, onDismiss, Modifier.heightIn(max = 720.dp)) {
        val rel = r ?: return@VSheet
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 22.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(VIcons.Gift, null, Modifier.size(18.dp), tint = c.ember); Spacer(Modifier.width(8.dp))
                Text("What's new · ${rel.version}", style = VType.eyebrow, color = c.ember)
            }
            Spacer(Modifier.height(8.dp))
            Text(rel.title, style = VType.title.copy(fontSize = 28.sp), color = c.ink)
            Spacer(Modifier.height(10.dp))
            Highlights(rel)
            Spacer(Modifier.height(14.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton("Full changelog", Modifier.weight(1f)) { onDismiss(); onChangelog() }
                PrimaryButton("Got it", Modifier.weight(1f)) { onDismiss() }
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
fun ChangelogScreen(onOpen: (String) -> Unit, onClose: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val list = remember { releases(ctx) }
    SubScreen("Changelog", onClose) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 22.dp).padding(bottom = 40.dp)) {
            list.forEach { r ->
                Spacer(Modifier.height(18.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(r.version, style = VType.section, color = c.ink)
                    Spacer(Modifier.width(10.dp))
                    if (r.version == online.vyomagroup.vastra.BuildConfig.VERSION_NAME) Box(Modifier.clip(RoundedCornerShape(VShape.pill)).background(c.emberSoft).padding(horizontal = 10.dp, vertical = 3.dp)) {
                        Text("Installed", style = VType.small, color = c.ember)
                    }
                }
                Text(r.title, style = VType.label, color = c.ink2)
                Spacer(Modifier.height(6.dp))
                Highlights(r)
            }
            Spacer(Modifier.height(18.dp))
            Text("Every release, desktop and Android: vastra.vyomagroup.online/changelog", style = VType.label, color = c.ember, modifier = Modifier.press { onOpen("https://vastra.vyomagroup.online/changelog.html") }.padding(vertical = 8.dp))
        }
    }
}

// ===================================================================== crash report

/** After a crash: the saved report, and the user's choice whether to send it. Nothing leaves on its own. */
@Composable
fun CrashSheet(report: String?, onDismiss: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    VSheet(report != null, onDismiss) {
        val r = report ?: return@VSheet
        Column(Modifier.padding(horizontal = 22.dp)) {
            Box(Modifier.size(48.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(VIcons.Bug, null, Modifier.size(22.dp), tint = c.ember) }
            Spacer(Modifier.height(12.dp))
            Text("Vastra closed unexpectedly", style = VType.title.copy(fontSize = 24.sp), color = c.ink)
            Spacer(Modifier.height(6.dp))
            Text(
                "Sorry about that. A short report was saved on this phone. Sending it helps us fix it fast. It has the error and your phone model, nothing about what you browsed.",
                style = VType.body, color = c.ink2,
            )
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton("Don't send", Modifier.weight(1f)) { onDismiss() }
                PrimaryButton("Send report", Modifier.weight(1f), icon = VIcons.Send) {
                    runCatching {
                        ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_SUBJECT, "Vastra crash report").putExtra(Intent.EXTRA_TEXT, r), "Send the report"))
                    }
                    onDismiss()
                }
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

// ===================================================================== import from Chrome

@Composable
fun ImportScreen(browser: Browser, onClose: () -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var pwResult by remember { mutableStateOf<String?>(null) }
    var pwFile by remember { mutableStateOf<android.net.Uri?>(null) }
    var bmResult by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun pick(onUri: (android.net.Uri) -> Unit) {
        val p = browser.onPickFile ?: return
        p(arrayOf("*/*")) { uri -> if (uri != null) onUri(uri) }
    }

    SubScreen("Import from Chrome", onClose) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 40.dp)) {
            Text(
                "Android keeps each app's data private, so Vastra can't read Chrome directly. Export from Chrome once, choose the file here, and you're done. It works with exports from Firefox, Edge, Brave and Samsung Internet too.",
                style = VType.body, color = c.ink2, modifier = Modifier.padding(horizontal = 22.dp, vertical = 10.dp),
            )

            ImportCard(
                icon = VIcons.Key, title = "Passwords",
                steps = listOf(
                    "In Chrome, open ⋮ → Settings → Google Password Manager.",
                    "Tap Settings, then Export passwords, and confirm with your screen lock.",
                    "Save the file, come back here and choose it.",
                ),
                button = if (busy) "Importing…" else "Choose the .csv file",
                result = pwResult,
                onPick = {
                    pick { uri ->
                        busy = true
                        scope.launch {
                            pwResult = try {
                                val items = Importer.passwords(ctx, uri)
                                val n = browser.passwords.importAll(items)
                                pwFile = uri
                                if (items.isEmpty()) "No passwords were found in that file." else "Imported $n new password${if (n == 1) "" else "s"}${if (items.size > n) " (${items.size - n} you already had)" else ""}. They fill in automatically when you sign in."
                            } catch (e: Exception) { e.message ?: "Couldn't read that file." }
                            busy = false
                        }
                    }
                },
            ) {
                val f = pwFile
                if (f != null) {
                    Spacer(Modifier.height(10.dp))
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.emberSoft).padding(start = 14.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("The exported file has your passwords in plain text. Delete it now?", style = VType.small, color = c.ink, modifier = Modifier.weight(1f))
                        Text("Delete", style = VType.label, color = c.ember, modifier = Modifier.press {
                            val ok = Importer.deleteExport(ctx, f); pwFile = null
                            browser.toast(if (ok) "Exported file deleted" else "Couldn't delete it here. Delete it in your Files app.")
                        }.padding(10.dp))
                    }
                }
            }

            ImportCard(
                icon = VIcons.Star, title = "Bookmarks",
                steps = listOf(
                    "Chrome on phones can't export bookmarks, so use a computer: open chrome://bookmarks.",
                    "Click ⋮ → Export bookmarks and send the .html file to this phone.",
                    "Choose it here. Folders are flattened into your Vastra bookmarks.",
                ),
                button = "Choose the .html file",
                result = bmResult,
                onPick = {
                    pick { uri ->
                        scope.launch {
                            bmResult = try {
                                val items = Importer.bookmarks(ctx, uri)
                                val n = browser.store.importBookmarks(items)
                                if (items.isEmpty()) "No bookmarks were found in that file." else "Imported $n bookmark${if (n == 1) "" else "s"}. Find them in Library."
                            } catch (e: Exception) { e.message ?: "Couldn't read that file." }
                        }
                    }
                },
            )

            Text(
                "Files are read once on this phone and never uploaded. Passwords go straight into Vastra's encrypted vault.",
                style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 14.dp),
            )
        }
    }
}

@Composable
private fun ImportCard(icon: ImageVector, title: String, steps: List<String>, button: String, result: String?, onPick: () -> Unit, extra: @Composable () -> Unit = {}) {
    val c = V.c
    Column(
        Modifier.padding(horizontal = 18.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card)
            .border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(18.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(19.dp), tint = c.ember) }
            Spacer(Modifier.width(12.dp))
            Text(title, style = VType.section, color = c.ink)
        }
        Spacer(Modifier.height(12.dp))
        steps.forEachIndexed { i, s ->
            Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.Top) {
                Box(Modifier.size(22.dp).clip(CircleShape).border(1.5.dp, c.ember, CircleShape), contentAlignment = Alignment.Center) { Text("${i + 1}", style = VType.small.copy(fontSize = 11.sp), color = c.ember) }
                Spacer(Modifier.width(10.dp))
                Text(s, style = VType.label, color = c.ink2, modifier = Modifier.weight(1f))
            }
        }
        Spacer(Modifier.height(14.dp))
        PrimaryButton(button, Modifier.fillMaxWidth(), icon = VIcons.Import, onClick = onPick)
        if (result != null) {
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.Top) {
                Icon(VIcons.Check, null, Modifier.size(16.dp), tint = c.ember)
                Spacer(Modifier.width(8.dp))
                Text(result, style = VType.label, color = c.ink)
            }
        }
        extra()
    }
}
