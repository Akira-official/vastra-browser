package online.vyomagroup.vastra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.Tab
import kotlin.math.abs
import kotlin.math.roundToInt

private sealed class GridEntry(val key: String) {
    class T(val tab: Tab) : GridEntry("t${tab.id}")
    class G(val id: String, val tabs: List<Tab>) : GridEntry("g$id")
}

@Composable
fun TabSwitcher(browser: Browser, visible: Boolean, onClose: () -> Unit, onNewTab: (private: Boolean) -> Unit, onRecentlyClosed: () -> Unit = {}) {
    var showPrivate by remember { mutableStateOf(browser.current?.private == true) }
    var openGroup by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf<String?>(null) } // null = not searching
    LaunchedEffect(visible) { if (visible) { showPrivate = browser.current?.private == true; openGroup = null; search = null } }
    AnimatedVisibility(
        visible,
        enter = fadeIn(tween(200)) + scaleIn(tween(280, easing = VEase), initialScale = 1.04f),
        exit = fadeOut(tween(180)) + scaleOut(tween(220, easing = VEase), targetScale = 1.04f),
    ) {
        VastraTheme(browser.store.theme, showPrivate) {
            val c = V.c
            val store = browser.store
            val bg by animateColorAsState(c.paper, tween(300), label = "bg")
            val haptic = LocalHapticFeedback.current
            var undo by remember { mutableStateOf<Pair<Tab, Int>?>(null) }
            var editWorkspace by remember { mutableStateOf<String?>(null) } // id, or "new"
            var renameGroup by remember { mutableStateOf<String?>(null) }
            LaunchedEffect(undo) { if (undo != null) { delay(5000); undo = null } }

            val ws = store.workspace
            val pool = browser.tabs.filter { it.private == showPrivate && (showPrivate || it.workspace == ws) }
            // Tabs nobody has opened for two weeks wait quietly at the end instead of crowding the grid.
            val staleBefore = System.currentTimeMillis() - 14L * 86_400_000L
            val inactive = if (!store.inactiveTabs || showPrivate || openGroup != null) emptyList()
                else pool.filter { !it.pinned && it.group == null && it.id != browser.currentId && it.lastUsed < staleBefore }
            var showInactive by remember { mutableStateOf(false) }
            val entries: List<GridEntry> = if (openGroup != null) pool.filter { it.group == openGroup }.map { GridEntry.T(it) } else buildList {
                val seen = HashSet<String>()
                pool.filter { it !in inactive }.forEach { t ->
                    val g = t.group
                    if (g == null) add(GridEntry.T(t))
                    else if (seen.add(g)) add(GridEntry.G(g, pool.filter { it.group == g }))
                }
            }
            LaunchedEffect(openGroup, entries.size) { if (openGroup != null && entries.isEmpty()) openGroup = null }
            val cols = LocalConfiguration.current.screenWidthDp.let { w -> if (w > 1000) 5 else if (w > 800) 4 else if (w > 600) 3 else 2 }

            // drag-to-group state
            val bounds = remember { mutableStateMapOf<String, Rect>() }
            var dragId by remember { mutableStateOf<Long?>(null) }
            var dragOffset by remember { mutableStateOf(Offset.Zero) }
            var hoverKey by remember { mutableStateOf<String?>(null) }
            fun targetUnder(id: Long): String? {
                val me = bounds["t$id"] ?: return null
                val center = me.center + dragOffset
                return bounds.entries.firstOrNull { it.key != "t$id" && it.value.contains(center) }?.key
            }

            Box(Modifier.fillMaxSize().background(bg)) {
                Column(Modifier.fillMaxSize().statusBarsPadding()) {
                    Row(Modifier.fillMaxWidth().padding(start = 22.dp, end = 10.dp, top = 14.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (openGroup != null) {
                            IconBtn(VIcons.Back, "All tabs") { openGroup = null }
                            Text(browser.groups[openGroup] ?: "Group", style = VType.title, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f).press { renameGroup = openGroup })
                            Text("Ungroup", style = VType.label, color = c.ember, modifier = Modifier.press { openGroup?.let { browser.ungroupAll(it) }; openGroup = null }.padding(10.dp))
                        } else if (search != null) {
                            // Search every open tab by title or address
                            val focus = remember { androidx.compose.ui.focus.FocusRequester() }
                            LaunchedEffect(Unit) { focus.requestFocus() }
                            Row(Modifier.weight(1f).height(48.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(VIcons.Search, null, Modifier.size(17.dp), tint = c.ink3)
                                Spacer(Modifier.width(10.dp))
                                Box(Modifier.weight(1f)) {
                                    if (search.isNullOrEmpty()) Text("Search your tabs", style = VType.body, color = c.ink3)
                                    androidx.compose.foundation.text.BasicTextField(search.orEmpty(), { search = it }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                                        textStyle = VType.body.copy(color = c.ink), cursorBrush = androidx.compose.ui.graphics.SolidColor(c.ember))
                                }
                            }
                            Text("Cancel", style = VType.label, color = c.ink2, modifier = Modifier.press { search = null }.padding(12.dp))
                        } else {
                            Text(if (showPrivate) "Private" else "Tabs", style = VType.title, color = c.ink, modifier = Modifier.weight(1f))
                            IconBtn(VIcons.Search, "Search tabs", tint = c.ink2) { search = "" }
                            if (!showPrivate) IconBtn(VIcons.History, "Recently closed", tint = c.ink2) { onRecentlyClosed() }
                            IconBtn(VIcons.Close, "Done") { onClose() }
                        }
                    }
                    if (search != null) {
                        val ql = search.orEmpty().trim().lowercase()
                        val found = browser.tabs.filter { (showPrivate || !it.private) && !(it.private && browser.privateLocked) && (ql.isEmpty() || it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql)) }
                        val closedHits = if (ql.isEmpty() || showPrivate) emptyList() else store.recentlyClosed.filter { it.title.lowercase().contains(ql) || it.url.lowercase().contains(ql) }
                        androidx.compose.foundation.lazy.LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 120.dp)) {
                            if (found.isEmpty() && closedHits.isEmpty()) item {
                                Text(if (ql.isEmpty()) "Type part of a title or address" else "No open tab matches “${search}”", style = VType.body, color = c.ink3, modifier = Modifier.padding(24.dp))
                            }
                            items(found.size) { i ->
                                val t = found[i]
                                Row(Modifier.fillMaxWidth().clickable { browser.select(t); onClose() }.padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    if (t.isHome) Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(c.paper2), contentAlignment = Alignment.Center) { Icon(VIcons.Home, null, Modifier.size(18.dp), tint = c.ink3) }
                                    else SiteIcon(browser, t.url, t.title.ifBlank { t.host }, 38.dp)
                                    Spacer(Modifier.width(14.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(if (t.isHome) "New tab" else t.title.ifBlank { t.url }, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(listOfNotNull(if (t.isHome) null else displayHost(t.url), "private".takeIf { t.private }, store.workspaces.firstOrNull { it.id == t.workspace }?.name?.takeIf { !t.private && store.workspaces.size > 1 },
                                            "current".takeIf { t.id == browser.currentId }).joinToString(" · "), style = VType.small, color = c.ink3, maxLines = 1)
                                    }
                                    IconBtn(VIcons.Close, "Close tab", tint = c.ink3, size = 40.dp) { browser.close(t) }
                                }
                            }
                            if (closedHits.isNotEmpty()) {
                                item { Eyebrow("RECENTLY CLOSED", Modifier.padding(start = 22.dp, top = 16.dp, bottom = 4.dp)) }
                                items(closedHits.size) { i ->
                                    val ct = closedHits[i]
                                    Row(Modifier.fillMaxWidth().clickable { browser.reopen(ct); onClose() }.padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                        SiteIcon(browser, ct.url, ct.title.ifBlank { displayHost(ct.url) }, 38.dp)
                                        Spacer(Modifier.width(14.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(ct.title.ifBlank { ct.url }, style = VType.body, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(displayHost(ct.url) + " · closed " + ago(ct.at), style = VType.small, color = c.ink3, maxLines = 1)
                                        }
                                        Icon(VIcons.Reload, "Reopen", Modifier.padding(end = 12.dp).size(16.dp), tint = c.ember)
                                    }
                                }
                            }
                        }
                    } else {
                    if (openGroup == null) {
                        // Normal / Private toggle
                        Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp).clip(RoundedCornerShape(VShape.pill)).background(c.paper2).padding(4.dp)) {
                            listOf(false, true).forEach { p ->
                                val sel = p == showPrivate
                                Row(
                                    Modifier.clip(RoundedCornerShape(VShape.pill)).background(if (sel) c.card else c.paper2)
                                        .press { if (!sel) { haptic.performHapticFeedback(HapticFeedbackType.SegmentTick); showPrivate = p } }
                                        .padding(horizontal = 16.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(if (p) VIcons.Mask else VIcons.Layers, null, Modifier.size(15.dp), tint = if (sel) c.ember else c.ink3)
                                    Spacer(Modifier.width(7.dp))
                                    Text((if (p) "Private" else "Tabs") + " · " + browser.tabs.count { it.private == p }, style = VType.label, color = if (sel) c.ink else c.ink3)
                                }
                            }
                        }
                        // Workspaces
                        if (!showPrivate) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            store.workspaces.forEach { w ->
                                val sel = w.id == ws
                                val n = browser.tabs.count { !it.private && it.workspace == w.id }
                                Row(
                                    Modifier.height(38.dp).clip(RoundedCornerShape(VShape.pill))
                                        .background(if (sel) Color(w.color).copy(alpha = 0.18f) else c.paper2)
                                        .border(1.5.dp, if (sel) Color(w.color) else Color.Transparent, RoundedCornerShape(VShape.pill))
                                        .press(onLong = { editWorkspace = w.id }) { haptic.performHapticFeedback(HapticFeedbackType.SegmentTick); store.selectWorkspace(w.id) }
                                        .padding(horizontal = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(Modifier.size(9.dp).clip(CircleShape).background(Color(w.color)))
                                    Spacer(Modifier.width(8.dp))
                                    Text("${w.name} · $n", style = VType.label, color = if (sel) c.ink else c.ink2)
                                }
                            }
                            Box(Modifier.size(38.dp).clip(CircleShape).background(c.paper2).press { editWorkspace = "new" }, contentAlignment = Alignment.Center) {
                                Icon(VIcons.Plus, "New workspace", Modifier.size(16.dp), tint = c.ink2)
                            }
                        }
                    }

                    if (showPrivate && browser.privateLocked && pool.isNotEmpty()) {
                        Box(Modifier.weight(1f).fillMaxWidth()) { PrivateLockPanel(browser) }
                    } else if (entries.isEmpty()) {
                        Column(Modifier.weight(1f).fillMaxWidth().padding(40.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(if (showPrivate) VIcons.Mask else VIcons.Layers, null, Modifier.size(40.dp), tint = c.ink3)
                            Spacer(Modifier.height(14.dp))
                            Text(if (showPrivate) "No private tabs" else "Nothing open here", style = VType.section, color = c.ink)
                            Spacer(Modifier.height(6.dp))
                            Text(if (showPrivate) "Private tabs keep no history, cookies or thumbnails." else "Open a tab in this workspace below.", style = VType.body, color = c.ink3, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                        }
                    } else {
                        val gridState = rememberLazyGridState(initialFirstVisibleItemIndex = entries.indexOfFirst { e -> e is GridEntry.T && e.tab.id == browser.currentId }.let { i -> if (i < 4) 0 else i - i % 2 })
                        if (openGroup == null && !showPrivate && pool.size >= 2 && browser.groups.isEmpty()) {
                            Text("Tip: hold a tab and drop it on another to group them", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 2.dp))
                        }
                        LazyVerticalGrid(
                            GridCells.Fixed(cols), Modifier.weight(1f).fadeTop(14.dp), state = gridState,
                            contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 120.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            if (inactive.isNotEmpty()) item(key = "inactive", span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) {
                                InactiveSection(
                                    browser, inactive, expanded = showInactive, onToggle = { showInactive = !showInactive },
                                    onOpen = { t -> browser.select(t); onClose() },
                                    onCloseAll = { inactive.forEach { browser.close(it) }; browser.toast("Closed ${inactive.size} inactive tab${if (inactive.size == 1) "" else "s"}") },
                                )
                            }
                            items(entries, key = { it.key }) { e ->
                                val pos = Modifier.onGloballyPositioned { bounds[e.key] = it.boundsInRoot() }
                                when (e) {
                                    is GridEntry.G -> GroupCard(browser, e.id, e.tabs, hover = hoverKey == e.key, modifier = pos.animateItem()) { openGroup = e.id }
                                    is GridEntry.T -> {
                                        val t = e.tab
                                        val dragging = dragId == t.id
                                        TabCard(
                                            t, selected = t.id == browser.currentId, muted = t.host in store.mutedHosts, hover = hoverKey == e.key,
                                            onOpen = { browser.select(t); onClose() },
                                            onCloseTab = {
                                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                val i = browser.close(t)
                                                undo = t to i
                                            },
                                            modifier = pos.then(if (dragging) Modifier.zIndex(10f).graphicsLayer { translationX = dragOffset.x; translationY = dragOffset.y; scaleX = 1.05f; scaleY = 1.05f; shadowElevation = 24f } else Modifier.animateItem())
                                                .pointerInput(t.id) {
                                                    detectDragGesturesAfterLongPress(
                                                        onDragStart = { haptic.performHapticFeedback(HapticFeedbackType.LongPress); dragId = t.id; dragOffset = Offset.Zero },
                                                        onDragEnd = {
                                                            val target = targetUnder(t.id)
                                                            when {
                                                                target?.startsWith("t") == true -> browser.tabs.firstOrNull { "t${it.id}" == target }?.let { browser.group(t, it); haptic.performHapticFeedback(HapticFeedbackType.Confirm) }
                                                                target?.startsWith("g") == true -> browser.tabs.firstOrNull { it.group == target.drop(1) }?.let { browser.group(t, it); haptic.performHapticFeedback(HapticFeedbackType.Confirm) }
                                                            }
                                                            dragId = null; dragOffset = Offset.Zero; hoverKey = null
                                                        },
                                                        onDragCancel = { dragId = null; dragOffset = Offset.Zero; hoverKey = null },
                                                    ) { ch, d -> ch.consume(); dragOffset += d; hoverKey = targetUnder(t.id) }
                                                },
                                        )
                                    }
                                }
                            }
                        }
                    }
                    }
                }

                // bottom actions
                Row(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (pool.any { !it.pinned } && openGroup == null) GhostButton("Close all", Modifier.background(c.paper, RoundedCornerShape(VShape.pill))) {
                        browser.closeAll(showPrivate, if (showPrivate) null else ws); if (showPrivate) browser.toast = "Private tabs closed and forgotten"
                    }
                    PrimaryButton(if (showPrivate) "New private tab" else "New tab", Modifier.weight(1f), icon = VIcons.Plus) { onNewTab(showPrivate) }
                }

                // undo snackbar
                AnimatedVisibility(undo != null, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 86.dp),
                    enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut()) {
                    Row(
                        Modifier.padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(c.ink).padding(start = 18.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Tab closed", style = VType.label, color = c.paper, modifier = Modifier.weight(1f))
                        Text("Undo", style = VType.label.copy(fontWeight = FontWeight.Bold), color = c.ember,
                            modifier = Modifier.press { undo?.let { (t, i) -> browser.restore(t, i) }; undo = null }.padding(12.dp))
                    }
                }
            }

            editWorkspace?.let { id ->
                val w = store.workspaces.firstOrNull { it.id == id }
                NameDialog(
                    title = if (w == null) "New workspace" else "Workspace", initial = w?.name ?: "",
                    confirm = if (w == null) "Create" else "Save",
                    destructive = if (w != null && store.workspaces.size > 1) "Delete" else null,
                    onDestructive = {
                        w?.let { gone ->
                            val fallback = store.workspaces.first { it.id != gone.id }.id
                            browser.tabs.filter { it.workspace == gone.id }.forEach { browser.moveToWorkspace(it, fallback) }
                            store.removeWorkspace(gone.id)
                        }
                        editWorkspace = null
                    },
                    onDismiss = { editWorkspace = null },
                ) { name -> if (w == null) store.selectWorkspace(store.addWorkspace(name).id) else store.renameWorkspace(w.id, name); editWorkspace = null }
            }
            renameGroup?.let { g ->
                NameDialog("Group name", browser.groups[g] ?: "", "Save", onDismiss = { renameGroup = null }) { browser.renameGroup(g, it); renameGroup = null }
            }
            BackHandler { if (search != null) search = null else if (openGroup != null) openGroup = null else onClose() }
        }
    }
}

@Composable
private fun NameDialog(title: String, initial: String, confirm: String, destructive: String? = null, onDestructive: () -> Unit = {}, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    val c = V.c
    var v by remember { mutableStateOf(initial) }
    VDialog(title, null, confirm = confirm, cancel = destructive ?: "Cancel", onConfirm = { onConfirm(v) }, onDismiss = { if (destructive != null) onDestructive() else onDismiss() }) {
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
            if (v.isEmpty()) Text("Name", style = VType.body, color = c.ink3)
            BasicTextField(v, { v = it.take(24) }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember))
        }
    }
}

@Composable
private fun GroupCard(browser: Browser, id: String, tabs: List<Tab>, hover: Boolean, modifier: Modifier, onOpen: () -> Unit) {
    val c = V.c
    val shape = RoundedCornerShape(VShape.card)
    val border by animateDpAsState(if (hover) 2.5.dp else 1.dp, label = "b")
    Column(modifier.clip(shape).background(c.card).border(border, if (hover) c.ember else c.line, shape).press(onClick = onOpen)) {
        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(VIcons.Folder, null, Modifier.size(16.dp), tint = c.ember)
            Spacer(Modifier.width(8.dp))
            Text(browser.groups[id] ?: "Group", style = VType.small.copy(fontWeight = FontWeight.SemiBold), color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text("${tabs.size}", style = VType.small, color = c.ink3)
        }
        Column(Modifier.fillMaxWidth().aspectRatio(0.78f).padding(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            tabs.take(4).chunked(2).forEach { row ->
                Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    row.forEach { t -> MiniThumb(t, Modifier.weight(1f).fillMaxSize()) }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun MiniThumb(t: Tab, modifier: Modifier) {
    val c = V.c
    Box(modifier.clip(RoundedCornerShape(9.dp)).background(c.paper2), contentAlignment = Alignment.Center) {
        val th = t.thumb
        if (th != null && !t.isHome) Image(th.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter)
        else Monogram(if (t.isHome) "V" else t.title.ifBlank { displayHost(t.url) }, 26.dp)
    }
}

@Composable
private fun TabCard(t: Tab, selected: Boolean, muted: Boolean, hover: Boolean, onOpen: () -> Unit, onCloseTab: () -> Unit, modifier: Modifier) {
    val c = V.c
    val scope = rememberCoroutineScope()
    val x = remember { Animatable(0f) }
    val border by animateDpAsState(if (selected || hover) 2.dp else 1.dp, label = "b")
    val shape = RoundedCornerShape(VShape.card)
    Column(
        modifier
            .offset { IntOffset(x.value.roundToInt(), 0) }
            .alpha(1f - (abs(x.value) / 600f).coerceIn(0f, 0.7f))
            .clip(shape)
            .background(if (hover) c.emberSoft else c.card)
            .border(border, if (selected || hover) c.ember else c.line, shape)
            .pointerInput(t.id) {
                // Swipe sideways to close, but only if the swipe starts before a long press:
                // holding first means the user wants to drag the tab onto another to group them.
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val start = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
                        awaitHorizontalTouchSlopOrCancellation(down.id) { ch, over -> ch.consume(); scope.launch { x.snapTo(x.value + over) } }
                    } ?: return@awaitEachGesture
                    val ok = horizontalDrag(start.id) { ch ->
                        val d = ch.position.x - ch.previousPosition.x
                        ch.consume(); scope.launch { x.snapTo(x.value + d) }
                    }
                    scope.launch {
                        if (ok && abs(x.value) > size.width * 0.35f) { x.animateTo(if (x.value > 0) size.width * 1.4f else -size.width * 1.4f, tween(160)); onCloseTab() }
                        else x.animateTo(0f, tween(200, easing = VEase))
                    }
                }
            }
            .press(onClick = onOpen),
    ) {
        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 4.dp, top = 6.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Monogram(if (t.isHome) "V" else t.title.ifBlank { displayHost(t.url) }, 22.dp)
            Spacer(Modifier.width(8.dp))
            Text(
                if (t.isHome) "New tab" else t.title.ifBlank { displayHost(t.url) },
                style = VType.small.copy(fontWeight = FontWeight.Medium), color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
            )
            if (muted) Icon(VIcons.Mute, "Muted", Modifier.size(14.dp), tint = c.ink3)
            if (t.asleep) Text("Asleep", style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp).clip(RoundedCornerShape(6.dp)).background(c.paper2).padding(horizontal = 5.dp, vertical = 1.dp))
            if (t.pinned) Icon(VIcons.Pushpin, "Pinned", Modifier.padding(start = 4.dp).size(14.dp), tint = c.ember)
            IconBtn(VIcons.Close, "Close tab", tint = c.ink3, size = 34.dp) { onCloseTab() }
        }
        Box(Modifier.fillMaxWidth().aspectRatio(0.78f).padding(start = 6.dp, end = 6.dp, bottom = 6.dp).clip(RoundedCornerShape(13.dp)).background(c.paper2)) {
            val thumb = t.thumb
            if (thumb != null && !t.isHome) {
                Image(thumb.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter)
            } else {
                Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    if (t.isHome) {
                        WovenThreads(Modifier.fillMaxWidth().height(60.dp))
                        Text("Home", style = VType.section, color = c.ink2)
                    } else {
                        Monogram(t.title.ifBlank { displayHost(t.url) }, 46.dp)
                        Spacer(Modifier.height(10.dp))
                        Text(displayHost(t.url), style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (t.loading) Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(8.dp).clip(CircleShape).background(c.ember))
        }
    }
}

/** Tabs untouched for two weeks: one tidy, collapsible list, with a way to clear them all. */
@Composable
private fun InactiveSection(browser: Browser, tabs: List<Tab>, expanded: Boolean, onToggle: () -> Unit, onOpen: (Tab) -> Unit, onCloseAll: () -> Unit) {
    val c = V.c
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card))) {
        Row(Modifier.fillMaxWidth().press(onClick = onToggle).padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(VIcons.Timer, null, Modifier.size(18.dp), tint = c.ink3)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("Inactive · ${tabs.size}", style = VType.label, color = c.ink)
                Text("Not opened for two weeks", style = VType.small, color = c.ink3)
            }
            Text("Close all", style = VType.label, color = c.ember, modifier = Modifier.press(onClick = onCloseAll).padding(10.dp))
            Icon(VIcons.ChevronDown, if (expanded) "Hide" else "Show", Modifier.size(18.dp).graphicsLayer { rotationZ = if (expanded) 180f else 0f }, tint = c.ink3)
        }
        androidx.compose.animation.AnimatedVisibility(expanded) {
            Column(Modifier.padding(bottom = 6.dp)) {
                tabs.forEach { t ->
                    Row(Modifier.fillMaxWidth().press { onOpen(t) }.padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Monogram(t.title.ifBlank { displayHost(t.url) }, 26.dp)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(t.title.ifBlank { displayHost(t.url) }, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(displayHost(t.url) + " · " + ago(t.lastUsed), style = VType.small, color = c.ink3, maxLines = 1)
                        }
                        IconBtn(VIcons.Close, "Close tab", tint = c.ink3, size = 38.dp) { browser.close(t) }
                    }
                }
            }
        }
    }
}
