package online.vyomagroup.vastra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.DNS_PROVIDERS
import online.vyomagroup.vastra.data.Engine
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.helix.Helix
import online.vyomagroup.vastra.helix.HelixError
import online.vyomagroup.vastra.helix.PROVIDERS
import online.vyomagroup.vastra.helix.providerOf
import java.text.DateFormat
import java.util.Date

@Composable
private fun ScreenScaffold(title: String, onClose: () -> Unit, action: (@Composable () -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val c = V.c
    Box(Modifier.fillMaxSize().background(c.paper), contentAlignment = Alignment.TopCenter) {
    Column(Modifier.widthIn(max = 840.dp).fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 6.dp, end = 8.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(VIcons.Back, "Back", onClick = onClose)
            Spacer(Modifier.width(4.dp))
            Text(title, style = VType.title, color = c.ink, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            action?.invoke()
        }
        content()
    }
    }
    BackHandler(onBack = onClose)
}

// ---------------------------------------------------------------- library
@Composable
fun LibraryScreen(
    store: Store, reading: online.vyomagroup.vastra.data.ReadingList, startOnHistory: Boolean = false,
    onOpen: (String) -> Unit, onOpenSaved: (online.vyomagroup.vastra.data.SavedArticle) -> Unit,
    onEditBookmark: (String) -> Unit = {}, onSiteActions: (online.vyomagroup.vastra.data.Visit) -> Unit = {}, onExport: () -> Unit = {},
    onClose: () -> Unit,
) {
    val c = V.c
    var tab by remember { mutableStateOf(if (startOnHistory) 1 else 0) }
    var q by remember { mutableStateOf("") }
    var folder by remember { mutableStateOf<String?>(null) } // null = all bookmarks
    var folderEdit by remember { mutableStateOf<String?>(null) } // folder name, or "" for a new one
    var confirmClear by remember { mutableStateOf(false) }
    ScreenScaffold("Library", onClose, action = if (tab == 0 && store.bookmarks.isNotEmpty()) ({ IconBtn(VIcons.Download, "Export bookmarks", tint = c.ink2, onClick = onExport) }) else null) {
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Chip("Bookmarks · ${store.bookmarks.size}", icon = VIcons.Star, selected = tab == 0) { tab = 0 }
            Chip("History", icon = VIcons.History, selected = tab == 1) { tab = 1 }
            Chip("Reading · ${reading.items.size}", icon = VIcons.Bookmark, selected = tab == 2) { tab = 2 }
        }
        Row(
            Modifier.padding(horizontal = 18.dp, vertical = 4.dp).fillMaxWidth().height(48.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(start = 16.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(VIcons.Search, null, Modifier.size(17.dp), tint = c.ink3); Spacer(Modifier.width(10.dp))
            Box(Modifier.weight(1f)) {
                if (q.isEmpty()) Text(when (tab) { 0 -> "Search bookmarks"; 2 -> "Search reading list"; else -> "Search history" }, style = VType.body, color = c.ink3)
                BasicTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember))
            }
            if (q.isNotEmpty()) IconBtn(VIcons.Close, "Clear", tint = c.ink3, size = 40.dp) { q = "" }
        }
        val ql = q.lowercase()
        if (tab == 2) {
            val list = reading.items.filter { ql.isEmpty() || it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql) }
            if (list.isEmpty()) Empty(VIcons.Bookmark, "Nothing saved yet", "Tap ⋯ then Save page on any article. Saved articles open in reader view, even offline.")
            LazyColumn(Modifier.weight(1f)) {
                items(list, key = { it.id }) { a ->
                    Row(Modifier.fillMaxWidth().clickable { onOpenSaved(a) }.padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(VIcons.Reader, null, Modifier.size(18.dp), tint = c.ember) }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(a.title, style = VType.body, color = c.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text("${a.site} · ${a.minutes} min read · offline", style = VType.small, color = c.ink3, maxLines = 1)
                        }
                        IconBtn(VIcons.Close, "Remove", tint = c.ink3, size = 40.dp) { reading.remove(a) }
                    }
                }
            }
        } else if (tab == 0) {
            // Folders, like Chrome: tap to filter, hold to rename or delete.
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("All", selected = folder == null) { folder = null }
                if (store.bookmarks.any { it.folder.isEmpty() } && store.folders.isNotEmpty()) Chip("Unsorted", selected = folder == "") { folder = "" }
                store.folders.forEach { f ->
                    val n = store.bookmarks.count { it.folder == f }
                    Row(
                        Modifier.height(38.dp).clip(RoundedCornerShape(VShape.pill)).background(if (folder == f) c.emberSoft else c.paper2)
                            .border(1.dp, if (folder == f) c.ember.copy(alpha = 0.4f) else androidx.compose.ui.graphics.Color.Transparent, RoundedCornerShape(VShape.pill))
                            .press(onLong = { folderEdit = f }) { folder = f }.padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(VIcons.Folder, null, Modifier.size(15.dp), tint = if (folder == f) c.ember else c.ink3)
                        Spacer(Modifier.width(7.dp))
                        Text("$f · $n", style = VType.label, color = if (folder == f) c.ink else c.ink2)
                    }
                }
                Chip("Folder", icon = VIcons.Plus) { folderEdit = "" }
            }
            val list = store.bookmarks.filter { (folder == null || it.folder == folder) && (ql.isEmpty() || it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql)) }
            if (list.isEmpty()) Empty(VIcons.Star, if (folder.isNullOrEmpty()) "No bookmarks yet" else "This folder is empty", if (folder.isNullOrEmpty()) "Tap ⋯ then Bookmark on any page to keep it here." else "Save a page, tap Edit on the message that pops up, and pick this folder.")
            LazyColumn(Modifier.weight(1f)) {
                items(list, key = { it.url }) { b ->
                    SiteRow(b.title, b.url, sub = if (folder == null && b.folder.isNotEmpty()) "${displayHost(b.url)} · ${b.folder}" else null,
                        trailingIcon = VIcons.Edit, trailingLabel = "Edit bookmark", onLong = { onEditBookmark(b.url) },
                        onClick = { onOpen(b.url) }, onRemove = { onEditBookmark(b.url) })
                }
                if (list.isNotEmpty()) item {
                    Text("Hold or tap ✎ to rename a bookmark or move it to a folder. ⤓ at the top exports them for Chrome or Firefox.", style = VType.small, color = c.ink3,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(24.dp))
                }
            }
        } else {
            val list = store.history.filter { ql.isEmpty() || it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql) }
            if (list.isEmpty()) Empty(VIcons.History, if (ql.isEmpty()) "History is empty" else "Nothing matches", if (ql.isEmpty()) "Pages you visit appear here. Private tabs are never recorded." else "Try a different word or a site's name.")
            LazyColumn(Modifier.weight(1f)) {
                var lastDay = ""
                list.forEach { v ->
                    val day = dayLabel(v.at)
                    if (day != lastDay) { lastDay = day; item(key = "d$day") { Eyebrow(day.uppercase(), Modifier.padding(start = 22.dp, top = 18.dp, bottom = 4.dp), color = c.ember) } }
                    item(key = v.url + v.at) {
                        SiteRow(v.title, v.url, sub = displayHost(v.url) + " · " + java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(Date(v.at)),
                            trailingIcon = VIcons.MoreV, trailingLabel = "More", onLong = { onSiteActions(v) }, onClick = { onOpen(v.url) }, onRemove = { onSiteActions(v) })
                    }
                }
                if (list.isNotEmpty() && ql.isEmpty()) item {
                    Box(Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                        GhostButton("Clear all history", icon = VIcons.Trash) { confirmClear = true }
                    }
                }
            }
        }
    }
    if (confirmClear) VDialog("Clear all history?", "Every page in your history is deleted from this phone. Bookmarks, passwords and open tabs stay.", confirm = "Clear", cancel = "Cancel",
        onConfirm = { store.clearHistory(); confirmClear = false }, onDismiss = { confirmClear = false })
    folderEdit?.let { f ->
        var name by remember(f) { mutableStateOf(f) }
        VDialog(if (f.isEmpty()) "New folder" else "Rename folder", null,
            confirm = if (f.isEmpty()) "Create" else "Save", cancel = "Cancel",
            onConfirm = { if (f.isEmpty()) store.addFolder(name)?.let { folder = it } else { store.renameFolder(f, name); if (folder == f) folder = name.trim() }; folderEdit = null },
            onDismiss = { folderEdit = null }) {
            Column {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
                    BasicTextField(name, { name = it.take(40) }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember))
                }
                if (f.isNotEmpty()) {
                    Text("Delete folder", style = VType.label, color = c.ember, modifier = Modifier.padding(top = 12.dp).press { store.deleteFolder(f); if (folder == f) folder = null; folderEdit = null }.padding(vertical = 6.dp))
                    Text("Its bookmarks stay; they move back to the main list.", style = VType.small, color = c.ink3)
                }
            }
        }
    }
}

/** "Today", "Yesterday", "Monday", then "12 Nov 2026". */
fun dayLabel(at: Long): String {
    val cal = java.util.Calendar.getInstance()
    fun dayNo(t: Long) = java.util.Calendar.getInstance().apply { timeInMillis = t }.let { it.get(java.util.Calendar.YEAR) * 400 + it.get(java.util.Calendar.DAY_OF_YEAR) }
    val diff = dayNo(cal.timeInMillis) - dayNo(at)
    return when {
        diff <= 0 -> "Today"
        diff == 1 -> "Yesterday"
        diff < 7 -> java.text.SimpleDateFormat("EEEE", java.util.Locale.getDefault()).format(Date(at))
        else -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(at))
    }
}

@Composable
private fun SiteRow(title: String, url: String, sub: String? = null, trailingIcon: androidx.compose.ui.graphics.vector.ImageVector = VIcons.Close, trailingLabel: String = "Remove", onLong: (() -> Unit)? = null, onClick: () -> Unit, onRemove: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().combinedClickable(onLongClick = onLong, onClick = onClick).padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Monogram(title.ifBlank { displayHost(url) }, 38.dp)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title.ifBlank { url }, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sub ?: displayHost(url), style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        IconBtn(trailingIcon, trailingLabel, tint = c.ink3, size = 40.dp, onClick = onRemove)
    }
}

@Composable
private fun Empty(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, body: String) {
    val c = V.c
    Column(Modifier.fillMaxWidth().padding(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(56.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(24.dp), tint = c.ember) }
        Spacer(Modifier.height(14.dp))
        Text(title, style = VType.section, color = c.ink)
        Spacer(Modifier.height(6.dp))
        Text(body, style = VType.body, color = c.ink3, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

// --------------------------------------------------------------- settings
/** Remembers which settings page you were on when you stepped into Passwords etc. */
private var lastSettingsPage: String? = null
/** Set before opening Settings to land on a specific page (e.g. "helix" from Home). */
var lastSettingsPageHint: String? = null

@Composable
fun SettingsScreen(browser: Browser, onClose: () -> Unit, onOpen: (String) -> Unit, onScreen: (String) -> Unit = {}) {
    val c = V.c
    val store = browser.store
    var page by remember { mutableStateOf(lastSettingsPageHint ?: lastSettingsPage).also { lastSettingsPageHint = null } }
    val ctxS = androidx.compose.ui.platform.LocalContext.current
    fun go(to: String?) { page = to; lastSettingsPage = to }
    fun sub(screen: String) { lastSettingsPage = page; onScreen(screen) }
    val titles = mapOf(
        "appearance" to "Appearance", "privacy" to "Privacy & security", "helix" to "Helix & AI",
        "media" to "Media & gestures", "updates" to "Updates", "about" to "About", "search" to "Search & Home",
        "safety" to "Safety check", "clear" to "Clear browsing data", "site" to "Site settings", "dns" to "Secure DNS", "licences" to "Open-source licences",
    )
    ScreenScaffold(titles[page] ?: "Settings", onClose = { if (page != null) go(null) else { lastSettingsPage = null; onClose() } }) {
        androidx.compose.animation.AnimatedContent(
            page, Modifier.weight(1f),
            transitionSpec = {
                val fwd = targetState != null
                (androidx.compose.animation.slideInHorizontally(vSpring()) { if (fwd) it / 4 else -it / 4 } + androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(180))) togetherWith
                    (androidx.compose.animation.slideOutHorizontally(vSpring()) { if (fwd) -it / 4 else it / 4 } + androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(120)))
            },
            label = "settings",
        ) { pg ->
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(bottom = 40.dp)) {
                when (pg) {
                    null -> {
                        Spacer(Modifier.height(8.dp))
                        AccountCard(browser, onDone = { lastSettingsPage = null; onClose() })
                        Field("Your name", store.name, "Shown in the greeting. Optional.") { store.updateName(it) }
                        Spacer(Modifier.height(10.dp))
                        val issues = safetyIssues(browser)
                        Row(
                            Modifier.padding(horizontal = 18.dp).padding(bottom = 12.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card))
                                .background(if (issues.isEmpty()) c.card else c.emberSoft).border(1.dp, c.line, RoundedCornerShape(VShape.card))
                                .clickable { go("safety") }.padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(Modifier.size(38.dp).clip(CircleShape).background(if (issues.isEmpty()) c.emberSoft else c.card), contentAlignment = Alignment.Center) {
                                Icon(if (issues.isEmpty()) VIcons.Check else VIcons.Shield, null, Modifier.size(19.dp), tint = c.ember)
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text("Safety check", style = VType.body, color = c.ink)
                                Text(if (issues.isEmpty()) "Everything looks good" else "${issues.size} thing${if (issues.size == 1) "" else "s"} to look at", style = VType.small, color = if (issues.isEmpty()) c.ink3 else c.ember)
                            }
                            Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ink3)
                        }
                        Column(Modifier.padding(horizontal = 18.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card))) {
                            val themeName = VastraThemes.find(store.themeId, store.customThemeBase, store.customThemeAccent)?.name ?: when (store.theme) { "light" -> "Paper"; "dark" -> "Night loom"; else -> "System" }
                            CategoryRow(VIcons.Palette, "Appearance", listOfNotNull(themeName, "wallpaper colour".takeIf { store.materialYou }, "left-handed".takeIf { store.leftHanded }, "text ${store.siteTextScale}%".takeIf { store.siteTextScale != 100 }).joinToString(" · ")) { go("appearance") }
                            CategoryRow(VIcons.Search, "Search & Home", listOfNotNull(store.engine.label, "suggestions".takeIf { store.searchSuggestions }, "news".takeIf { store.newsOn }).joinToString(" · ")) { go("search") }
                            CategoryRow(VIcons.Key, "Passwords & autofill", listOf(browser.passwords.logins.size to "password", browser.autofill.addresses.size to "address", browser.autofill.cards.size to "card").joinToString(" · ") { (n, w) -> "$n " + if (n == 1) w else if (w == "address") "addresses" else w + "s" }) { sub("autofill") }
                            CategoryRow(VIcons.Layers, "Add-ons", if (browser.addons.installed.isEmpty()) "Dark Reader, SponsorBlock, Bitwarden…" else browser.addons.installed.mapNotNull { it.metaData.name }.take(3).joinToString(" · ")) { sub("addons") }
                            CategoryRow(VIcons.Shield, "Privacy & security", listOfNotNull("Ads blocked".takeIf { store.adBlock }, "strict tracking".takeIf { store.strictBlocking }, "HTTPS-only".takeIf { store.httpsOnly }).joinToString(" · ").ifBlank { "Standard protection" }) { go("privacy") }
                            CategoryRow(null, "Helix & AI", if (store.aiKey.isBlank()) "Not set up yet" else "${online.vyomagroup.vastra.helix.providerOf(store.aiProvider).label} · ${store.aiModel}", helix = true) { go("helix") }
                            CategoryRow(VIcons.Play, "Media & gestures", listOfNotNull("background play".takeIf { store.backgroundPlay }, "picture-in-picture".takeIf { store.pictureInPicture }, "shake to reopen".takeIf { store.shakeToReopen }).joinToString(" · ").replaceFirstChar { it.uppercase() }.ifBlank { "Playback and swipes" }) { go("media") }
                            CategoryRow(VIcons.Download, "Downloads", if (browser.downloads.running > 0) "${browser.downloads.running} downloading" else "${browser.downloads.tasks.size} files") { sub("downloads") }
                            CategoryRow(VIcons.Import, "Import from Chrome", "Passwords and bookmarks") { sub("import") }
                            CategoryRow(VIcons.Reload, "Updates", if (browser.updater.available != null) "Version ${browser.updater.available?.name} is available" else "You're on ${online.vyomagroup.vastra.data.Updater.versionLabel}", badge = browser.updater.available != null) { go("updates") }
                            CategoryRow(VIcons.Info, "About", "Vastra ${online.vyomagroup.vastra.data.Updater.versionLabel} · no analytics", last = true) { go("about") }
                        }
                    }
                    "appearance" -> {
                        Section("Theme") {
                            val current = VastraThemes.find(store.themeId, store.customThemeBase, store.customThemeAccent)
                            ListRow(VIcons.Palette, "Themes", current?.name ?: "Vastra") { browser.pendingAction = "themes" }
                            if (current?.base == null) Segmented(listOf("system" to "System", "light" to "Paper", "dark" to "Night loom"), store.theme) {
                                VastraThemes.apply(browser, VastraThemes.vastra.first { t -> t.mode == it })
                            }
                            if (android.os.Build.VERSION.SDK_INT >= 31) ToggleRow("Use wallpaper colour", "The accent follows your wallpaper. Paper and ink stay Vastra.", store.materialYou) {
                                store.updateMaterialYou(it); ThemePrefs.materialYou = it
                            }
                            ToggleRow("Left-handed mode", "Puts the menu, tabs and Helix under your left thumb.", store.leftHanded) { store.updateLeftHanded(it) }
                        }
                        Section("Address bar") {
                            val wideNow = isWide()
                            Segmented(listOf("bottom" to "Bottom", "top" to "Top"), if (store.barTop || wideNow) "top" else "bottom") { if (!wideNow) store.updateBarTop(it == "top") }
                            Text(if (wideNow) "On a big screen the address bar and a tab strip always sit at the top." else if (store.barTop) "At the top, like Chrome's default. Swipe it down to see all your tabs." else "At the bottom, right under your thumb. Swipe it up to see all your tabs.",
                                style = VType.small, color = V.c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
                        }
                        Section("Dark mode for websites") {
                            Segmented(listOf("off" to "Off", "native" to "Site's own", "all" to "All sites"), store.darkPages) { store.updateDarkPages(it); browser.applyPageFeatures() }
                            Text(
                                when (store.darkPages) {
                                    "off" -> "Websites follow your phone's setting."
                                    "native" -> "Sites that have a dark theme use it whenever Vastra is dark."
                                    else -> "Every page is dark, even sites without a dark theme. Photos and videos keep their colours. Turn it off for one site from the menu."
                                },
                                style = VType.small, color = V.c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp),
                            )
                        }
                        Section("Text on sites") { SiteTextControls(browser) }
                    }
                    "search" -> {
                        SearchEnginesSettings(browser)
                        Section("Address bar") {
                            ToggleRow("Search suggestions", "Suggestions from ${store.engine.label} as you type. Never in private tabs.", store.searchSuggestions) { store.updateSearchSuggestions(it) }
                        }
                        Section("Languages") {
                            ToggleRow("Offer to translate pages", "When a page isn't in your language, a translate button appears in the address bar. Translation runs on this phone.", store.offerTranslate) {
                                store.updatePrivacy(translate = it); browser.applyPrivacy()
                            }
                        }
                        Section("Data and tabs") {
                            ToggleRow("Data saver on mobile data", "Videos don't autoplay or preload until you press play. Wi-Fi is never affected.", store.dataSaver) {
                                store.updateDataSaver(it); browser.applyPageFeatures()
                            }
                            ToggleRow("Inactive tabs", "Tabs you haven't opened for two weeks move to a quiet section at the end of your tabs.", store.inactiveTabs) { store.updateInactiveTabs(it) }
                            ToggleRow("Sleep idle tabs", "Tabs you haven't opened for ${store.tabSleepMinutes} minutes unload to save memory and battery, and reload when you open them.", store.tabSleep) { store.updateTabSleep(on = it) }
                        }
                        Section("Home") {
                            ToggleRow("News on Home", "Top stories with pictures, fetched straight from publishers like BBC and The Hindu. No account, no tracking.", store.newsOn) { store.updateNews(it) }
                            if (store.hiddenSites.isNotEmpty()) ListRow(VIcons.Reload, "Bring back removed shortcuts", "${store.hiddenSites.size} hidden") {
                                store.restoreSites(); browser.toast("Shortcuts restored")
                            }
                        }
                        Section("Site apps") { SiteAppsSection(browser) }
                    }
                    "privacy" -> {
                        Section("Blocking") {
                            ToggleRow("Block ads", if (browser.ublock != null) "uBlock Origin, the open-source ad blocker, keeps pages clean on every site." else "Uses uBlock Origin. It installs from Mozilla the first time you're online.", store.adBlock) { browser.setAdBlock(it) }
                            ToggleRow("Strict tracking protection", "Blocks trackers, cryptominers, fingerprinters and social trackers on every site.", store.strictBlocking) { browser.setStrict(it) }
                            ToggleRow("Hide cookie pop-ups", "Declines non-essential cookies where a site lets you, and hides the banner where it doesn't. Never accepts for you.", store.hideCookieBanners) {
                                store.updateHideCookieBanners(it); browser.applyPageFeatures()
                            }
                            ToggleRow("HTTPS-only mode", if (store.httpsOnly) "Every site loads securely. You're warned before any page that can't." else "Only private tabs insist on HTTPS.", store.httpsOnly) { browser.setHttpsOnly(it) }
                            ToggleRow("Safe Browsing", "Warns you before dangerous sites and downloads (malware, phishing).", store.safeBrowsing) { store.updatePrivacy(safe = it); browser.applyPrivacy() }
                            ToggleRow("Tell sites not to sell or share my data", "Sends Global Privacy Control, a legally recognised opt-out in many places.", store.globalPrivacyControl) { store.updatePrivacy(gpc = it); browser.applyPrivacy() }
                            ListRow(VIcons.Globe, "Secure DNS", when (store.secureDns) { "auto" -> "On · " + (DNS_PROVIDERS.firstOrNull { it.first == store.dnsProvider }?.second ?: ""); "strict" -> "Strict · " + (DNS_PROVIDERS.firstOrNull { it.first == store.dnsProvider }?.second ?: ""); else -> "Off · your network's DNS" }) { go("dns") }
                            Text("%,d trackers blocked since you installed Vastra.".format(store.blockedTotal), style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
                        }
                        Section("Your data") {
                            ListRow(VIcons.Key, "Passwords", "${browser.passwords.logins.size} saved · fingerprint protected") { sub("passwords") }
                            ListRow(VIcons.Home, "Addresses and cards", "${browser.autofill.addresses.size} addresses · ${browser.autofill.cards.size} cards") { sub("autofill") }
                            ListRow(VIcons.Shield, "Site settings", "JavaScript, camera, microphone, location") { go("site") }
                            ToggleRow("Lock private tabs", "Ask for your fingerprint, face or screen lock when you come back to private tabs.", store.lockPrivate) { store.updateLockPrivate(it) }
                        }
                        Section("Clear data") {
                            ToggleRow("Clear when Vastra closes", "Also from the menu with Quit and clear data. Private tabs are always forgotten.", store.clearOnExit) { store.updateClearOnExit(on = it) }
                            if (store.clearOnExit) {
                                CheckRow("Browsing history", store.clearHistoryOnExit) { store.updateClearOnExit(history = it) }
                                CheckRow("Cookies and site data (signs you out of sites)", store.clearCookiesOnExit) { store.updateClearOnExit(cookies = it) }
                                CheckRow("Open tabs", store.clearTabsOnExit) { store.updateClearOnExit(tabs = it) }
                            }
                            ListRow(VIcons.Trash, "Clear browsing data", "Choose history, cookies, cache and more") { go("clear") }
                        }
                    }
                    "helix" -> HelixSettings(browser, onOpen)
                    "media" -> {
                        Section("Media") {
                            ToggleRow("Background play", "Music, podcasts and videos keep playing with the screen off, with controls in the notification.", store.backgroundPlay) {
                                store.updateBackgroundPlay(it); browser.toast("Applies to tabs you open from now on")
                            }
                            ToggleRow("Picture-in-picture", "A fullscreen video keeps playing in a small window when you leave Vastra.", store.pictureInPicture) { store.updatePip(it) }
                        }
                        Section("Gestures") {
                            ToggleRow("Shake to reopen a closed tab", "Give the phone a quick shake to bring back the tab you just closed.", store.shakeToReopen) { store.updateShake(it) }
                            listOf(
                                "Swipe the bar sideways" to "Switch tabs",
                                "Swipe the bar up" to "See all tabs",
                                "Double-tap the tab button" to "Back to your last tab",
                                "Pull down at the top of a page" to "Refresh",
                                "Hold the address" to "Copy, paste and go, share",
                                "Hold the Helix logo" to "Summarise this page",
                                "Hold a tab card, drop it on another" to "Make a group",
                            ).forEach { (g, what) ->
                                Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 8.dp)) {
                                    Text(g, style = VType.label, color = c.ink, modifier = Modifier.weight(1f))
                                    Text(what, style = VType.small, color = c.ink3)
                                }
                            }
                        }
                    }
                    "updates" -> UpdateSection(browser)
                    "safety" -> SafetyCheckPage(browser, go = { go(it) })
                    "clear" -> ClearDataPage(browser) { go("privacy") }
                    "site" -> {
                        Section("Content") {
                            ToggleRow("JavaScript", "Most sites need it. Turning it off makes pages simpler and some stop working.", store.javaScript) { store.updatePrivacy(js = it); browser.applyPrivacy() }
                            ToggleRow("Data saver on mobile data", "No video autoplay or preload on mobile data.", store.dataSaver) { store.updateDataSaver(it); browser.applyPageFeatures() }
                            ToggleRow("Hide cookie pop-ups", "Declines where it can, hides where it can't. Never accepts.", store.hideCookieBanners) { store.updateHideCookieBanners(it); browser.applyPageFeatures() }
                        }
                        if (store.desktopHosts.isNotEmpty()) Section("Always desktop site") {
                            store.desktopHosts.toList().forEach { h ->
                                ListRow(VIcons.Desktop, h, "Opens as the desktop version", trailing = { IconBtn(VIcons.Close, "Use mobile site", tint = c.ink3, size = 40.dp) { store.setDesktop(h, false) } }) {}
                            }
                        }
                        Section("Permissions") {
                            ListRow(VIcons.Shield, "Camera, microphone, location…", "Review or reset what each site may use") { sub("permissions") }
                            Text("Sites ask before using your camera, microphone, location or notifications. Sound plays only after you tap play.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
                        }
                    }
                    "dns" -> {
                        Section("Secure DNS") {
                            Text("Encrypts the lookups that turn web addresses into servers, so your network can't see or change which sites you visit.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
                            Segmented(listOf("off" to "Off", "auto" to "On", "strict" to "Strict"), store.secureDns) { store.updatePrivacy(doh = it); browser.applyPrivacy() }
                            Text(when (store.secureDns) { "auto" -> "Uses secure DNS, and your network's DNS if it fails."; "strict" -> "Always secure DNS. Sites won't load if it's unavailable."; else -> "Uses your network's DNS." },
                                style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
                        }
                        if (store.secureDns != "off") Section("Provider") {
                            Column { DNS_PROVIDERS.forEach { (id, label, _) -> RadioRow(label, store.dnsProvider == id) { store.updatePrivacy(provider = id); browser.applyPrivacy() } } }
                        }
                    }
                    "licences" -> LicencesPage()
                    "about" -> Section("Vastra") {
                        ListRow(VIcons.Info, "Vastra for Android", "Version ${online.vyomagroup.vastra.data.Updater.versionLabel}") {}
                        ListRow(VIcons.Globe, "Engine", "Mozilla GeckoView ${org.mozilla.geckoview.BuildConfig.MOZ_APP_VERSION}") {}
                        ListRow(VIcons.Shield, "No account, no analytics", "Everything stays on this phone. Your Helix key and passwords are encrypted by its secure hardware.") {}
                        ListRow(VIcons.Gift, "What's new", "Changelog for every version") { sub("changelog") }
                        ListRow(VIcons.Reload, "Run setup again", "Profile, look, search, privacy, Helix and default browser") { store.replaySetup() }
                        ListRow(VIcons.Shield, "Privacy policy", "What Vastra keeps (only on this phone) and what it never collects") { onOpen("https://vastra.vyomagroup.online/privacy.html") }
                        ListRow(VIcons.Text, "Terms of use", null) { onOpen("https://vastra.vyomagroup.online/terms.html") }
                        ListRow(VIcons.Layers, "Open-source licences", "GeckoView, uBlock Origin, Readability and more") { go("licences") }
                        ListRow(VIcons.Send, "Send feedback", "Tell us what to fix or add") {
                            runCatching { ctxS.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(android.content.Intent.EXTRA_SUBJECT, "Vastra ${online.vyomagroup.vastra.data.Updater.versionLabel} feedback")
                                .putExtra(android.content.Intent.EXTRA_TEXT, "\n\n—\nVastra ${online.vyomagroup.vastra.data.Updater.versionLabel} · Android ${android.os.Build.VERSION.RELEASE} · ${android.os.Build.MODEL}"), "Send feedback")) }
                        }
                        ListRow(VIcons.Share, "Share Vastra", "Send the download link to a friend") {
                            runCatching { ctxS.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(android.content.Intent.EXTRA_TEXT, "Try Vastra, a calm, private browser with a built-in AI assistant: https://vastra.vyomagroup.online/android.html"), "Share Vastra")) }
                        }
                        ListRow(VIcons.Open, "vastra.vyomagroup.online", "Desktop app, changelog and privacy policy") { onOpen("https://vastra.vyomagroup.online") }
                    }
                }
            }
        }
    }
}

@Composable
private fun CategoryRow(icon: androidx.compose.ui.graphics.vector.ImageVector?, title: String, summary: String, helix: Boolean = false, badge: Boolean = false, last: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(c.paper2), contentAlignment = Alignment.Center) {
            if (helix) HelixMark(size = 20.dp) else if (icon != null) Icon(icon, null, Modifier.size(19.dp), tint = c.ink2)
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.body, color = c.ink)
            Text(summary, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (badge) Box(Modifier.padding(end = 8.dp).size(8.dp).clip(CircleShape).background(c.ember))
        Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ink3)
    }
    if (!last) Box(Modifier.padding(start = 68.dp).fillMaxWidth().height(1.dp).background(c.line))
}

private fun appVersion(@Suppress("UNUSED_PARAMETER") b: Browser): String = online.vyomagroup.vastra.BuildConfig.VERSION_NAME

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun HelixSettings(browser: Browser, onOpen: (String) -> Unit) {
    val c = V.c
    val store = browser.store
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    var provider by remember { mutableStateOf(store.aiProvider) }
    var base by remember { mutableStateOf(store.aiBaseUrl) }
    var model by remember { mutableStateOf(store.aiModel) }
    var key by remember { mutableStateOf(store.aiKey) }
    var showKey by remember { mutableStateOf(false) }
    var models by remember { mutableStateOf<List<String>>(emptyList()) }
    var allModels by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf<Pair<String, String>?>(null) } // provider to key, found on the clipboard
    val p = providerOf(provider)
    val connected = store.aiKey.isNotBlank()

    fun connect() {
        if (busy) return
        if (key.isBlank()) { status = false to "Paste your key first."; return }
        busy = true; status = null
        scope.launch {
            try {
                models = Helix.models(provider, base, key)
                if (model.isBlank() || (models.isNotEmpty() && model !in models)) model = online.vyomagroup.vastra.helix.pickModel(provider, models)
                store.setAi(provider, base, model, key)
                status = true to "Connected. Helix is ready on every page."
                browser.toast("Helix is connected")
            } catch (e: HelixError) { status = false to (e.message ?: "Couldn't connect") } catch (e: Exception) { status = false to (e.message ?: "Couldn't connect") }
            busy = false
        }
    }

    // Coming back from the provider's key page with a key copied? Offer it straight away.
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    androidx.compose.runtime.LaunchedEffect(Unit) {
        owner.lifecycle.currentStateFlow.collect { st ->
            if (st == androidx.lifecycle.Lifecycle.State.RESUMED) {
                kotlinx.coroutines.delay(250)
                val clip = runCatching {
                    (ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).primaryClip?.getItemAt(0)?.text?.toString()?.trim()
                }.getOrNull().orEmpty()
                val found = online.vyomagroup.vastra.helix.detectProvider(clip)
                copied = if (found != null && clip != key && clip != store.aiKey) found to clip else null
            }
        }
    }

    Spacer(Modifier.height(10.dp))
    // One glance tells you whether Helix works.
    Row(
        Modifier.padding(horizontal = 18.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(if (connected) c.emberSoft else c.card)
            .border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        HelixMark(size = 36.dp)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(if (connected) "Helix is connected" else "Connect Helix in a minute", style = VType.bodyStrong, color = c.ink)
            Text(
                if (connected) "${providerOf(store.aiProvider).label} · ${store.aiModel}" else "Get a key, copy it, come back. Vastra does the rest.",
                style = VType.small, color = c.ink2, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
    }

    androidx.compose.animation.AnimatedVisibility(copied != null) {
        val cp = copied
        if (cp != null) Row(
            Modifier.padding(start = 18.dp, end = 18.dp, top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.ember).padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(VIcons.Key, null, Modifier.size(18.dp), tint = c.onEmber)
            Spacer(Modifier.width(10.dp))
            Text("Use the ${providerOf(cp.first).label} key you copied?", style = VType.label, color = c.onEmber, modifier = Modifier.weight(1f))
            Text("Use it", style = VType.label.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Bold), color = c.onEmber, modifier = Modifier.press {
                if (provider != cp.first) { provider = cp.first; base = ""; model = providerOf(cp.first).defaultModel; models = emptyList() }
                key = cp.second; copied = null; connect()
            }.padding(10.dp))
        }
    }

    Section("1 · Choose a provider") {
        androidx.compose.foundation.layout.FlowRow(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            PROVIDERS.forEach { pr ->
                Chip(pr.label, selected = provider == pr.id) {
                    if (provider != pr.id) { provider = pr.id; base = ""; model = pr.defaultModel; models = emptyList(); status = null }
                }
            }
        }
        Text(p.note + if (provider == "gemini") ". Plenty for everyday use." else ".", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 2.dp))
    }

    Section("2 · Get your key") {
        if (p.keyUrl.isNotBlank()) {
            Row(
                Modifier.padding(horizontal = 18.dp, vertical = 6.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(16.dp))
                    .press { onOpen(p.keyUrl) }.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Open ${p.label} and create a key", style = VType.body, color = c.ink)
                    Text("Copy it, then come back here. Vastra notices the key and offers to use it.", style = VType.small, color = c.ink3)
                }
                Spacer(Modifier.width(10.dp))
                Icon(VIcons.Open, null, Modifier.size(18.dp), tint = c.ember)
            }
        }
        if (provider == "custom" || base.isNotBlank()) Field("Base URL", base, "Any OpenAI-compatible endpoint, e.g. https://api.example.com/v1", keyboard = KeyboardType.Uri) { base = it }
        Field("API key", key, "Encrypted by this phone's secure hardware. Only ever sent to ${p.label}.", password = !showKey, keyboard = KeyboardType.Password,
            trailing = { Text(if (showKey) "Hide" else "Show", style = VType.small, color = c.ember, modifier = Modifier.press { showKey = !showKey }.padding(8.dp)) }) {
            key = it
            online.vyomagroup.vastra.helix.detectProvider(it)?.let { d -> if (d != provider && provider != "custom") { provider = d; model = providerOf(d).defaultModel; models = emptyList() } }
        }
    }

    Section("3 · Connect") {
        status?.let { (ok, msg) ->
            Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (ok) VIcons.Check else VIcons.Info, null, Modifier.size(16.dp), tint = if (ok) c.ember else c.ink2)
                Spacer(Modifier.width(8.dp))
                Text(msg, style = VType.label, color = if (ok) c.ink else c.ink2)
            }
        }
        Box(Modifier.padding(horizontal = 18.dp, vertical = 8.dp)) {
            PrimaryButton(if (busy) "Connecting…" else if (connected && key == store.aiKey) "Test connection" else "Connect", Modifier.fillMaxWidth(), icon = VIcons.Check) { connect() }
        }
    }

    Section("Model") {
        Field("Model", model, if (models.isEmpty()) "Picked for you when you connect. Change it any time." else "${models.size} models on your account") {
            model = it; if (store.aiKey.isNotBlank()) store.setAi(provider, base, it, key)
        }
        if (models.isNotEmpty()) {
            androidx.compose.foundation.layout.FlowRow(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                (if (allModels) models else models.take(8)).forEach { m -> Chip(m, selected = m == model) { model = m; store.setAi(provider, base, m, key) } }
                if (!allModels && models.size > 8) Chip("All ${models.size}") { allModels = true }
            }
        }
        Text("Helix reads a page only when you ask, and sends it straight to your provider. Vastra never sees it.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 12.dp))
    }
}

@Composable
internal fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Spacer(Modifier.height(18.dp))
    Eyebrow(title, Modifier.padding(horizontal = 22.dp, vertical = 6.dp), color = V.c.ember)
    Column(content = content)
}

@Composable
internal fun Field(label: String, value: String, hint: String = "", password: Boolean = false, keyboard: KeyboardType = KeyboardType.Text, trailing: (@Composable () -> Unit)? = null, onChange: (String) -> Unit) {
    val c = V.c
    var v by remember(value) { mutableStateOf(value) }
    Column(Modifier.padding(horizontal = 18.dp, vertical = 6.dp)) {
        Text(label, style = VType.label, color = c.ink2, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
        Row(
            Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(16.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(16.dp)).padding(start = 16.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicTextField(
                v, { v = it; onChange(it) }, Modifier.weight(1f), singleLine = true,
                textStyle = (if (password || keyboard == KeyboardType.Uri) VType.mono else VType.body).copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(keyboardType = keyboard, autoCorrectEnabled = false),
            )
            trailing?.invoke()
        }
        if (hint.isNotBlank()) Text(hint, style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp, top = 5.dp))
    }
}

@Composable
internal fun Segmented(options: List<Pair<String, String>>, selected: String, onPick: (String) -> Unit) {
    val c = V.c
    Row(Modifier.padding(horizontal = 18.dp, vertical = 6.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(4.dp)) {
        options.forEach { (id, label) ->
            val sel = id == selected
            Box(
                Modifier.weight(1f).height(42.dp).clip(RoundedCornerShape(VShape.pill)).background(if (sel) c.card else c.paper2).press { onPick(id) },
                contentAlignment = Alignment.Center,
            ) { Text(label, style = VType.label, color = if (sel) c.ink else c.ink3) }
        }
    }
}

@Composable
internal fun RadioRow(label: String, selected: Boolean, onClick: () -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 22.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = VType.body, color = c.ink, modifier = Modifier.weight(1f))
        Box(Modifier.size(22.dp).clip(CircleShape).border(2.dp, if (selected) c.ember else c.line, CircleShape), contentAlignment = Alignment.Center) {
            if (selected) Box(Modifier.size(11.dp).clip(CircleShape).background(c.ember))
        }
    }
}

@Composable
internal fun ToggleRow(title: String, sub: String, on: Boolean, onChange: (Boolean) -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().clickable { onChange(!on) }.padding(horizontal = 22.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.body, color = c.ink)
            Text(sub, style = VType.small, color = c.ink3)
        }
        Spacer(Modifier.width(14.dp))
        val knob by androidx.compose.animation.core.animateDpAsState(if (on) 22.dp else 2.dp, androidx.compose.animation.core.tween(200, easing = VEase), label = "k")
        Box(Modifier.size(48.dp, 28.dp).clip(RoundedCornerShape(VShape.pill)).background(if (on) c.ember else c.line)) {
            Box(Modifier.padding(start = knob, top = 2.dp).size(24.dp).clip(CircleShape).background(androidx.compose.ui.graphics.Color.White))
        }
    }
}

@Composable
private fun UpdateSection(browser: Browser) {
    val c = V.c
    val u = browser.updater
    val scope = rememberCoroutineScope()
    Spacer(Modifier.height(10.dp))
    // Version card
    Row(
        Modifier.padding(horizontal = 18.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card)
            .border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(online.vyomagroup.vastra.R.mipmap.ic_launcher_bg), null, Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Vastra ${online.vyomagroup.vastra.BuildConfig.VERSION_NAME}", style = VType.bodyStrong, color = c.ink)
                Spacer(Modifier.width(8.dp))
                BetaTag()
            }
            Text(if (u.available == null) "Up to date as of your last check" else "A newer version is ready for you", style = VType.small, color = c.ink3)
        }
    }
    if (u.available != null) Box(Modifier.padding(horizontal = 18.dp, vertical = 12.dp)) { UpdateCard(u) }
    Section("Updates") {
        ListRow(VIcons.Reload, if (u.checking) "Checking…" else "Check now", (if (u.available == null) u.status else null) ?: "Vastra also checks by itself whenever you open it") {
            scope.launch { u.check(force = true) }
        }
        ListRow(VIcons.Gift, "What's new", "Every release's highlights") { lastSettingsPageHint = null; browser.toast("Opening the changelog"); browser.pendingScreen = "changelog" }
        Text(
            "Updates download in small pieces, pause and resume any time, and carry on by themselves when you're back online. On Wi-Fi they get ready in the background. Each file is checked before it's installed.",
            style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 10.dp),
        )
    }
}

@Composable
private fun AccountCard(browser: Browser, onDone: () -> Unit = {}) {
    val c = V.c
    val g = browser.google
    val activity = androidx.compose.ui.platform.LocalContext.current as android.app.Activity
    val scope = rememberCoroutineScope()
    val p = g.profile
    Column(Modifier.padding(horizontal = 18.dp, vertical = 6.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Avatar(g, p?.name ?: browser.store.name, 48.dp)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(p?.name?.ifBlank { null } ?: browser.store.name.ifBlank { "Not signed in" }, style = VType.bodyStrong, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(p?.email ?: "Sign in to bring your Google name and photo", style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Spacer(Modifier.height(14.dp))
        // Like Vastra for PC: you sign in once on Google's own page; the profile then follows that account.
        if (p == null) GoogleButton(busy = g.busy, modifier = Modifier.fillMaxWidth()) { browser.signInToGoogleSites(); onDone() }
        else GhostButton("Sign out", Modifier.fillMaxWidth()) {
            scope.launch {
                g.signOut(activity)
                browser.signOutOfGoogleSites { browser.toast("Signed out of Google in Vastra") }
            }
        }
        g.error?.let { Spacer(Modifier.height(8.dp)); Text(it, style = VType.small, color = c.ember) }
        // The browser's own Google session: what makes Gmail, YouTube and "Sign in with Google" just work.
        if (p != null || g.webSignedIn) {
            Spacer(Modifier.height(12.dp))
            Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(34.dp).clip(CircleShape).background(if (g.webSignedIn) c.emberSoft else c.paper2), contentAlignment = Alignment.Center) {
                    Icon(if (g.webSignedIn) VIcons.Check else VIcons.Globe, null, Modifier.size(17.dp), tint = if (g.webSignedIn) c.ember else c.ink2)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(if (g.webSignedIn) "Signed in on Google sites" else "Sign in on Google sites", style = VType.label, color = c.ink)
                    Text(
                        if (g.webSignedIn) "Gmail, YouTube and Sign in with Google work in every tab" else "One sign-in for Gmail, YouTube and Sign in with Google everywhere",
                        style = VType.small, color = c.ink3,
                    )
                }
                if (!g.webSignedIn) Text("Sign in", style = VType.label, color = c.ember, modifier = Modifier.press { browser.signInToGoogleSites(); onDone() }.padding(10.dp))
                else Text("Switch", style = VType.label, color = c.ember, modifier = Modifier.press {
                    browser.newTab("https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmyaccount.google.com%2F", private = false).googleSignIn = true; onDone()
                }.padding(10.dp))
            }
        }
    }
}

@Composable
private fun CheckRow(label: String, on: Boolean, onChange: (Boolean) -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().clickable { onChange(!on) }.padding(horizontal = 22.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(22.dp).clip(RoundedCornerShape(7.dp)).then(if (on) Modifier.background(c.ember) else Modifier.border(1.8.dp, c.ink3, RoundedCornerShape(7.dp))),
            contentAlignment = Alignment.Center,
        ) { if (on) Icon(VIcons.Check, null, Modifier.size(14.dp), tint = c.onEmber) }
        Spacer(Modifier.width(14.dp))
        Text(label, style = VType.body, color = c.ink)
    }
}

@Composable
private fun SiteTextControls(browser: Browser) {
    val c = V.c
    val store = browser.store
    var scale by remember { mutableStateOf(store.siteTextScale.toFloat()) }
    Column(Modifier.padding(horizontal = 22.dp, vertical = 6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Text size", style = VType.body, color = c.ink, modifier = Modifier.weight(1f))
            Text("${scale.toInt()}%", style = VType.label, color = c.ember)
        }
        androidx.compose.material3.Slider(
            value = scale, onValueChange = { scale = (it / 10f).toInt() * 10f },
            onValueChangeFinished = { store.updateSiteText(scale = scale.toInt()); browser.applySiteText() },
            valueRange = 80f..200f, steps = 11,
            colors = androidx.compose.material3.SliderDefaults.colors(thumbColor = c.ember, activeTrackColor = c.ember, inactiveTrackColor = c.line, activeTickColor = c.onEmber.copy(alpha = 0.4f), inactiveTickColor = c.ink3.copy(alpha = 0.3f)),
        )
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
            Text("The quick brown fox reads the news on Vastra.", style = VType.body.copy(fontSize = (16 * scale / 100f).sp, lineHeight = (23 * scale / 100f).sp), color = c.ink)
        }
    }
    ToggleRow("Higher contrast", "Firmer text and underlined links on every site.", store.siteContrast) { store.updateSiteText(contrast = it); browser.applySiteText() }
    ToggleRow("Zoom on any site", "Pinch to zoom even where a site tries to block it.", store.zoomAnywhere) { store.updateSiteText(zoom = it); browser.applySiteText() }
}

/** What the safety check looks at, and how to fix each in one tap. */
private data class SafetyItem(val title: String, val fix: String, val action: () -> Unit)

private fun safetyIssues(browser: Browser): List<SafetyItem> {
    val s = browser.store
    val out = ArrayList<SafetyItem>()
    if (browser.updater.available != null) out.add(SafetyItem("An update is available", "Update") { browser.updater.updateNow() })
    if (!s.httpsOnly) out.add(SafetyItem("HTTPS-only mode is off", "Turn on") { browser.setHttpsOnly(true) })
    if (!s.adBlock) out.add(SafetyItem("Ad blocking is off", "Turn on") { browser.setAdBlock(true) })
    if (!s.strictBlocking) out.add(SafetyItem("Strict tracking protection is off", "Turn on") { browser.setStrict(true) })
    if (!s.safeBrowsing) out.add(SafetyItem("Safe Browsing is off", "Turn on") { s.updatePrivacy(safe = true); browser.applyPrivacy() })
    if (!s.lockPrivate) out.add(SafetyItem("Private tabs aren't locked", "Lock them") { s.updateLockPrivate(true) })
    return out
}

@Composable
private fun SafetyCheckPage(browser: Browser, go: (String) -> Unit) {
    val c = V.c
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val issues = safetyIssues(browser)
    val good = listOfNotNull(
        "Ads and trackers blocked".takeIf { browser.store.adBlock && browser.store.strictBlocking },
        "Every site loads securely (HTTPS-only)".takeIf { browser.store.httpsOnly },
        "Safe Browsing warns about dangerous sites".takeIf { browser.store.safeBrowsing },
        "Private tabs lock behind your fingerprint".takeIf { browser.store.lockPrivate },
        "Vastra is up to date".takeIf { browser.updater.available == null },
        "Passwords encrypted by this phone's secure chip",
        "Vastra is your default browser".takeIf { isDefaultBrowser(ctx) },
    )
    Spacer(Modifier.height(10.dp))
    Column(Modifier.padding(horizontal = 18.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(if (issues.isEmpty()) c.emberSoft else c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card)).padding(18.dp)) {
        Text(if (issues.isEmpty()) "You're well protected" else "${issues.size} thing${if (issues.size == 1) "" else "s"} to look at", style = VType.title.copy(fontSize = 24.sp), color = c.ink)
        Spacer(Modifier.height(4.dp))
        Text(if (issues.isEmpty()) "Vastra's protections are all on." else "Each one is a single tap to fix.", style = VType.small, color = c.ink2)
    }
    if (issues.isNotEmpty()) Section("To fix") {
        issues.forEach { it2 ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(VIcons.Info, null, Modifier.size(18.dp), tint = c.ember)
                Spacer(Modifier.width(12.dp))
                Text(it2.title, style = VType.body, color = c.ink, modifier = Modifier.weight(1f))
                Text(it2.fix, style = VType.label, color = c.ember, modifier = Modifier.press(onClick = it2.action).padding(10.dp))
            }
        }
    }
    Section("All good") {
        good.forEach { g ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(VIcons.Check, null, Modifier.size(17.dp), tint = c.ember)
                Spacer(Modifier.width(12.dp))
                Text(g, style = VType.body, color = c.ink2)
            }
        }
        if (!isDefaultBrowser(ctx)) ListRow(VIcons.Globe, "Make Vastra your default browser", "Links from other apps open here, with trackers blocked") { browser.onMakeDefault?.invoke() }
    }
}

@Composable
private fun ClearDataPage(browser: Browser, onDone: () -> Unit) {
    val c = V.c
    var history by remember { mutableStateOf(true) }
    var cookies by remember { mutableStateOf(false) }
    var cache by remember { mutableStateOf(true) }
    var downloads by remember { mutableStateOf(false) }
    var tabs by remember { mutableStateOf(false) }
    var chats by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    Section("Choose what to clear") {
        CheckRow("Browsing history (${browser.store.history.size} pages)", history) { history = it }
        CheckRow("Cookies and site data (signs you out of most sites)", cookies) { cookies = it }
        CheckRow("Cached images and files", cache) { cache = it }
        CheckRow("Downloads list (the files stay)", downloads) { downloads = it }
        CheckRow("Open tabs", tabs) { tabs = it }
        CheckRow("Helix chats", chats) { chats = it }
    }
    Text("Passwords, bookmarks and settings are never cleared here.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 8.dp))
    Box(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
        PrimaryButton(if (confirm) "Tap again to clear" else "Clear data", Modifier.fillMaxWidth(), icon = VIcons.Trash) {
            if (!(history || cookies || cache || downloads || tabs || chats)) return@PrimaryButton
            if (!confirm) { confirm = true; return@PrimaryButton }
            browser.clearBrowsingData(history, cookies, cache, downloads, tabs, chats); onDone()
        }
    }
}

@Composable
private fun LicencesPage() {
    val c = V.c
    val items = listOf(
        Triple("Mozilla GeckoView", "Mozilla Public License 2.0", "The browser engine that renders every page"),
        Triple("uBlock Origin", "GNU GPL v3", "Ad and tracker blocking, installed from Mozilla Add-ons"),
        Triple("Mozilla Readability", "Apache License 2.0", "Reader mode"),
        Triple("Firefox Translations", "Mozilla Public License 2.0", "On-device page translation"),
        Triple("Android Jetpack & Compose", "Apache License 2.0", "The app's interface"),
        Triple("Kotlin & kotlinx.coroutines", "Apache License 2.0", "Language and concurrency"),
        Triple("Google Play services code scanner", "Google APIs Terms", "QR scanning"),
        Triple("Credential Manager & Google ID", "Apache License 2.0", "Sign in with Google"),
        Triple("DM Sans, Playfair Display, JetBrains Mono", "SIL Open Font License 1.1", "Typefaces"),
        Triple("News", "Publishers' public RSS feeds", "BBC, The Guardian, The Hindu, NDTV, Times of India, The Verge, Gadgets 360"),
    )
    Section("Built with") {
        items.forEach { (name, lic, what) ->
            Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 9.dp)) {
                Text(name, style = VType.body, color = c.ink)
                Text("$lic · $what", style = VType.small, color = c.ink3)
            }
        }
    }
    Text("Thank you to everyone who builds these in the open.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 14.dp))
}
