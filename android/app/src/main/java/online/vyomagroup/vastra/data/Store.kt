package online.vyomagroup.vastra.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class Visit(val url: String, val title: String, val at: Long)
data class Bookmark(val url: String, val title: String, val at: Long, val folder: String = "")
/** A search shortcut: type "!yt cats" (or "@yt cats", or "cats !yt") to search that site. */
data class SearchEngine(val key: String, val name: String, val template: String, val builtIn: Boolean = false)
/** A site installed on the Home screen as its own app. */
data class WebApp(val id: String, val name: String, val url: String, val color: Int, val at: Long)
data class ClosedTab(val url: String, val title: String, val at: Long)

/** Shortcuts that work out of the box, like DuckDuckGo's !bangs. */
val BUILTIN_SHORTCUTS = listOf(
    SearchEngine("g", "Google", "https://www.google.com/search?q=%s", true),
    SearchEngine("yt", "YouTube", "https://m.youtube.com/results?search_query=%s", true),
    SearchEngine("w", "Wikipedia", "https://en.m.wikipedia.org/wiki/Special:Search?search=%s", true),
    SearchEngine("d", "DuckDuckGo", "https://duckduckgo.com/?q=%s", true),
    SearchEngine("i", "Google Images", "https://www.google.com/search?tbm=isch&q=%s", true),
    SearchEngine("n", "Google News", "https://news.google.com/search?q=%s", true),
    SearchEngine("m", "Google Maps", "https://www.google.com/maps/search/%s", true),
    SearchEngine("a", "Amazon", "https://www.amazon.in/s?k=%s", true),
    SearchEngine("f", "Flipkart", "https://www.flipkart.com/search?q=%s", true),
    SearchEngine("r", "Reddit", "https://www.reddit.com/search/?q=%s", true),
    SearchEngine("gh", "GitHub", "https://github.com/search?q=%s", true),
    SearchEngine("so", "Stack Overflow", "https://stackoverflow.com/search?q=%s", true),
    SearchEngine("x", "X", "https://x.com/search?q=%s", true),
    SearchEngine("tr", "Google Translate", "https://translate.google.com/?sl=auto&text=%s", true),
    SearchEngine("b", "Bing", "https://www.bing.com/search?q=%s", true),
    SearchEngine("bs", "Brave Search", "https://search.brave.com/search?q=%s", true),
)
data class Task(val id: Long, val text: String, val done: Boolean)
data class Workspace(val id: String, val name: String, val color: Long)

/** Same accents as the desktop workspaces, so a workspace is one colour everywhere. */
val WORKSPACE_COLORS = listOf(0xFFE8622A, 0xFF4F7CAC, 0xFF6C9A5B, 0xFF8E6BBF, 0xFFC0504D, 0xFF2F8F8B, 0xFFD49A2A)

/** Search engines offered in Settings. `%s` is replaced by the encoded query. */
enum class Engine(val label: String, val template: String) {
    Google("Google", "https://www.google.com/search?q=%s"),
    DuckDuckGo("DuckDuckGo", "https://duckduckgo.com/?q=%s"),
    Bing("Bing", "https://www.bing.com/search?q=%s"),
    Brave("Brave Search", "https://search.brave.com/search?q=%s"),
    Startpage("Startpage", "https://www.startpage.com/do/search?q=%s"),
}

/**
 * Everything Vastra remembers, kept on the phone only. Plain preferences for
 * ordinary data; the Helix key goes through [Secure], which encrypts with a
 * key held in the Android Keystore (StrongBox where the phone has it).
 */
class Store(context: Context) {
    private val p: SharedPreferences = context.getSharedPreferences("vastra", Context.MODE_PRIVATE)
    private val secure = Secure()

    var name by mutableStateOf(p.getString("name", "") ?: "")
        private set
    var theme by mutableStateOf(p.getString("theme", "system") ?: "system")
        private set
    var engine by mutableStateOf(runCatching { Engine.valueOf(p.getString("engine", "Google")!!) }.getOrDefault(Engine.Google))
        private set
    var strictBlocking by mutableStateOf(p.getBoolean("strict", true))
        private set
    var askedName by mutableStateOf(p.getBoolean("askedName", false))
        private set
    fun markAskedName() { askedName = true; p.edit().putBoolean("askedName", true).apply() }
    var adBlock by mutableStateOf(p.getBoolean("adblock", true))
        private set
    fun updateAdBlock(on: Boolean) { adBlock = on; p.edit().putBoolean("adblock", on).apply() }
    // Appearance & accessibility
    var materialYou by mutableStateOf(p.getBoolean("materialYou", false))
        private set
    fun updateMaterialYou(on: Boolean) { materialYou = on; p.edit().putBoolean("materialYou", on).apply() }
    var leftHanded by mutableStateOf(p.getBoolean("leftHanded", false))
        private set
    fun updateLeftHanded(on: Boolean) { leftHanded = on; p.edit().putBoolean("leftHanded", on).apply() }
    /** Text size for every site, in percent (100 = as designed). */
    var siteTextScale by mutableIntStateOf(p.getInt("siteText", 100))
        private set
    var siteContrast by mutableStateOf(p.getBoolean("siteContrast", false))
        private set
    var zoomAnywhere by mutableStateOf(p.getBoolean("zoomAnywhere", true))
        private set
    fun updateSiteText(scale: Int = siteTextScale, contrast: Boolean = siteContrast, zoom: Boolean = zoomAnywhere) {
        siteTextScale = scale.coerceIn(80, 200); siteContrast = contrast; zoomAnywhere = zoom
        p.edit().putInt("siteText", siteTextScale).putBoolean("siteContrast", contrast).putBoolean("zoomAnywhere", zoom).apply()
    }
    // Media
    var backgroundPlay by mutableStateOf(p.getBoolean("bgPlay", true))
        private set
    fun updateBackgroundPlay(on: Boolean) { backgroundPlay = on; p.edit().putBoolean("bgPlay", on).apply() }
    var pictureInPicture by mutableStateOf(p.getBoolean("pip", true))
        private set
    fun updatePip(on: Boolean) { pictureInPicture = on; p.edit().putBoolean("pip", on).apply() }

    // Privacy extras
    var safeBrowsing by mutableStateOf(p.getBoolean("safeBrowsing", true))
        private set
    var globalPrivacyControl by mutableStateOf(p.getBoolean("gpc", true))
        private set
    /** Secure DNS: "off", "auto" (DNS over HTTPS, falls back if it fails) or "strict" (always DNS over HTTPS). */
    var secureDns by mutableStateOf(p.getString("doh", "off") ?: "off")
        private set
    var dnsProvider by mutableStateOf(p.getString("dohProvider", "cloudflare") ?: "cloudflare")
        private set
    var javaScript by mutableStateOf(p.getBoolean("js", true))
        private set
    var offerTranslate by mutableStateOf(p.getBoolean("offerTranslate", true))
        private set
    fun updatePrivacy(safe: Boolean = safeBrowsing, gpc: Boolean = globalPrivacyControl, doh: String = secureDns, provider: String = dnsProvider, js: Boolean = javaScript, translate: Boolean = offerTranslate) {
        safeBrowsing = safe; globalPrivacyControl = gpc; secureDns = doh; dnsProvider = provider; javaScript = js; offerTranslate = translate
        p.edit().putBoolean("safeBrowsing", safe).putBoolean("gpc", gpc).putString("doh", doh).putString("dohProvider", provider).putBoolean("js", js).putBoolean("offerTranslate", translate).apply()
    }

    // Pages
    /** "off" = sites follow the phone; "native" = sites with a dark theme use it when Vastra is dark; "all" = every page dark. */
    var darkPages by mutableStateOf(p.getString("darkPages", "native") ?: "native")
        private set
    fun updateDarkPages(v: String) { darkPages = v; p.edit().putString("darkPages", v).apply() }
    /** Sites where "all pages dark" is switched off. */
    val darkOffHosts = mutableStateListOf<String>().apply { addAll(p.getStringSet("darkOff", emptySet())!!) }
    fun toggleDarkOff(host: String): Boolean {
        val off = if (host in darkOffHosts) { darkOffHosts.remove(host); false } else { darkOffHosts.add(host); true }
        p.edit().putStringSet("darkOff", darkOffHosts.toSet()).apply(); return off
    }
    var hideCookieBanners by mutableStateOf(p.getBoolean("cookieBanners", true))
        private set
    fun updateHideCookieBanners(on: Boolean) { hideCookieBanners = on; p.edit().putBoolean("cookieBanners", on).apply() }
    var dataSaver by mutableStateOf(p.getBoolean("dataSaver", false))
        private set
    fun updateDataSaver(on: Boolean) { dataSaver = on; p.edit().putBoolean("dataSaver", on).apply() }
    /** Tab sleeping: unload tabs you haven't opened for a while. */
    var tabSleep by mutableStateOf(p.getBoolean("tabSleep", true))
        private set
    var tabSleepMinutes by mutableIntStateOf(p.getInt("tabSleepMin", 30))
        private set
    fun updateTabSleep(on: Boolean = tabSleep, minutes: Int = tabSleepMinutes) { tabSleep = on; tabSleepMinutes = minutes; p.edit().putBoolean("tabSleep", on).putInt("tabSleepMin", minutes).apply() }
    var inactiveTabs by mutableStateOf(p.getBoolean("inactiveTabs", true))
        private set
    fun updateInactiveTabs(on: Boolean) { inactiveTabs = on; p.edit().putBoolean("inactiveTabs", on).apply() }

    // Address bar & layout
    /** The address bar sits at the top instead of the bottom (always at the top on tablets). */
    var barTop by mutableStateOf(p.getBoolean("barTop", false))
        private set
    fun updateBarTop(on: Boolean) { barTop = on; p.edit().putBoolean("barTop", on).apply() }

    // Search shortcuts and your own search engines
    val customEngines = mutableStateListOf<SearchEngine>().also { l ->
        runCatching { JSONArray(p.getString("engines", "[]")) }.getOrNull()?.let { a ->
            for (i in 0 until a.length()) a.getJSONObject(i).let { o -> l.add(SearchEngine(o.optString("k"), o.optString("n"), o.optString("t"))) }
        }
    }
    /** Key of a custom engine used as the default search, or null for the built-in choice. */
    var defaultCustom by mutableStateOf(p.getString("defaultCustom", null))
        private set
    val shortcuts: List<SearchEngine> get() = customEngines + BUILTIN_SHORTCUTS.filter { b -> customEngines.none { it.key == b.key } }
    val searchName: String get() = customEngines.firstOrNull { it.key == defaultCustom }?.name ?: engine.label
    private fun saveEngines() {
        p.edit().putString("engines", JSONArray().also { a -> customEngines.forEach { a.put(JSONObject().put("k", it.key).put("n", it.name).put("t", it.template)) } }.toString())
            .putString("defaultCustom", defaultCustom).apply()
    }
    fun addEngine(name: String, key: String, template: String) {
        val k = key.trim().trimStart('!', '@').lowercase()
        customEngines.removeAll { it.key == k }
        customEngines.add(0, SearchEngine(k, name.trim(), template.trim())); saveEngines()
    }
    fun removeEngine(key: String) { customEngines.removeAll { it.key == key }; if (defaultCustom == key) defaultCustom = null; saveEngines() }
    fun useCustomDefault(key: String?) { defaultCustom = key; saveEngines() }
    /** "!yt cats", "@yt cats" or "cats !yt": which shortcut, and the words to search for. */
    fun matchShortcut(input: String): Pair<SearchEngine, String>? {
        val s = input.trim()
        val first = Regex("^[!@]([\\w.-]+)(?:\\s+(.*))?$").find(s)
        val last = Regex("^(.*\\S)\\s+!([\\w.-]+)$").find(s)
        val (key, q) = when {
            first != null -> first.groupValues[1] to first.groupValues[2]
            last != null -> last.groupValues[2] to last.groupValues[1]
            else -> return null
        }
        val e = shortcuts.firstOrNull { it.key.equals(key, true) } ?: return null
        return e to q.trim()
    }
    /** The search address for typed words: shortcuts first, then your default engine. */
    fun searchUrl(input: String): String {
        val enc = { q: String -> java.net.URLEncoder.encode(q, "UTF-8") }
        matchShortcut(input)?.let { (e, q) ->
            return if (q.isBlank()) (runCatching { val u = android.net.Uri.parse(e.template.replace("%s", "")); "${u.scheme}://${u.host}" }.getOrNull() ?: e.template) else e.template.replace("%s", enc(q))
        }
        val t = customEngines.firstOrNull { it.key == defaultCustom }?.template ?: engine.template
        return t.replace("%s", enc(input.trim()))
    }

    // Sites that always open as their desktop version
    val desktopHosts = mutableStateListOf<String>().apply { addAll(p.getStringSet("desktopHosts", emptySet())!!) }
    fun setDesktop(host: String, on: Boolean) {
        if (host.isBlank()) return
        if (on && host !in desktopHosts) desktopHosts.add(host) else if (!on) desktopHosts.remove(host)
        p.edit().putStringSet("desktopHosts", desktopHosts.toSet()).apply()
    }

    // Recently closed tabs (survive a restart, like Chrome's list)
    val recentlyClosed = mutableStateListOf<ClosedTab>().apply { addAll(readArr("closed") { ClosedTab(it.optString("u"), it.optString("t"), it.optLong("a")) }) }
    fun addClosed(url: String, title: String) {
        recentlyClosed.removeAll { it.url == url }
        recentlyClosed.add(0, ClosedTab(url, title, System.currentTimeMillis()))
        while (recentlyClosed.size > 25) recentlyClosed.removeAt(recentlyClosed.lastIndex)
        saveClosed()
    }
    fun removeClosed(c: ClosedTab) { recentlyClosed.remove(c); saveClosed() }
    fun clearClosed() { recentlyClosed.clear(); saveClosed() }
    private fun saveClosed() {
        val a = JSONArray(); recentlyClosed.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("a", it.at)) }
        p.edit().putString("closed", a.toString()).apply()
    }

    // Sites installed as apps
    val webApps = mutableStateListOf<WebApp>().apply { addAll(readArr("webapps") { WebApp(it.optString("i"), it.optString("n"), it.optString("u"), it.optInt("c"), it.optLong("a")) }) }
    fun addWebApp(a: WebApp) { webApps.removeAll { it.id == a.id }; webApps.add(0, a); saveWebApps() }
    fun removeWebApp(id: String) { webApps.removeAll { it.id == id }; saveWebApps() }
    private fun saveWebApps() {
        val a = JSONArray(); webApps.forEach { a.put(JSONObject().put("i", it.id).put("n", it.name).put("u", it.url).put("c", it.color).put("a", it.at)) }
        p.edit().putString("webapps", a.toString()).apply()
    }

    // Bookmark folders
    val folders = mutableStateListOf<String>().also { l -> runCatching { JSONArray(p.getString("folders", "[]")) }.getOrNull()?.let { a -> for (i in 0 until a.length()) l.add(a.getString(i)) } }
    private fun saveFolders() { p.edit().putString("folders", JSONArray(folders.toList()).toString()).apply() }
    fun addFolder(name: String): String? {
        val n = name.trim().take(40); if (n.isEmpty()) return null
        if (n !in folders) { folders.add(n); saveFolders() }
        return n
    }
    fun renameFolder(old: String, name: String) {
        val n = name.trim().take(40); val i = folders.indexOf(old); if (i < 0 || n.isEmpty() || n in folders) return
        folders[i] = n; saveFolders()
        bookmarks.indices.forEach { j -> if (bookmarks[j].folder == old) bookmarks[j] = bookmarks[j].copy(folder = n) }
        saveBookmarks()
    }
    /** Deletes the folder; its bookmarks move back to the main list (nothing is lost). */
    fun deleteFolder(name: String) {
        folders.remove(name); saveFolders()
        bookmarks.indices.forEach { j -> if (bookmarks[j].folder == name) bookmarks[j] = bookmarks[j].copy(folder = "") }
        saveBookmarks()
    }
    fun editBookmark(url: String, title: String, folder: String) {
        val i = bookmarks.indexOfFirst { it.url == url }; if (i < 0) return
        bookmarks[i] = bookmarks[i].copy(title = title.trim().ifBlank { bookmarks[i].title }, folder = folder); saveBookmarks()
        lastFolder = folder
    }
    /** Bookmarks as a standard bookmarks file that Chrome, Firefox and Edge can import. */
    fun bookmarksHtml(): String {
        fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
        val sb = StringBuilder("<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n")
        fun item(b: Bookmark, pad: String) { sb.append(pad).append("<DT><A HREF=\"").append(esc(b.url)).append("\" ADD_DATE=\"").append(b.at / 1000).append("\">").append(esc(b.title)).append("</A>\n") }
        sb.append("    <DT><H3>Vastra</H3>\n    <DL><p>\n")
        folders.forEach { f ->
            sb.append("        <DT><H3>").append(esc(f)).append("</H3>\n        <DL><p>\n")
            bookmarks.filter { it.folder == f }.forEach { item(it, "            ") }
            sb.append("        </DL><p>\n")
        }
        bookmarks.filter { it.folder.isEmpty() || it.folder !in folders }.forEach { item(it, "        ") }
        sb.append("    </DL><p>\n</DL><p>\n")
        return sb.toString()
    }

    // Search & Home
    var searchSuggestions by mutableStateOf(p.getBoolean("suggest", true))
        private set
    fun updateSearchSuggestions(on: Boolean) { searchSuggestions = on; p.edit().putBoolean("suggest", on).apply() }
    var newsOn by mutableStateOf(p.getBoolean("news", true))
        private set
    fun updateNews(on: Boolean) { newsOn = on; p.edit().putBoolean("news", on).apply() }
    var newsTopic by mutableStateOf(p.getString("news.topic", "top") ?: "top")
        private set
    fun updateNewsTopic(t: String) { newsTopic = t; p.edit().putString("news.topic", t).apply() }
    /** Shortcuts the user pinned to Home (label to url), shown first. */
    val pinnedSites = androidx.compose.runtime.mutableStateListOf<Pair<String, String>>().also { l ->
        runCatching { JSONArray(p.getString("pins", "[]")) }.getOrNull()?.let { a -> for (i in 0 until a.length()) a.getJSONObject(i).let { o -> l.add(o.optString("t") to o.optString("u")) } }
    }
    /** Hosts the user removed from Home's shortcuts. */
    val hiddenSites = androidx.compose.runtime.mutableStateListOf<String>().also { l ->
        runCatching { JSONArray(p.getString("hiddenSites", "[]")) }.getOrNull()?.let { a -> for (i in 0 until a.length()) l.add(a.getString(i)) }
    }
    private fun savePins() {
        p.edit().putString("pins", JSONArray().also { a -> pinnedSites.forEach { (t, u) -> a.put(JSONObject().put("t", t).put("u", u)) } }.toString())
            .putString("hiddenSites", JSONArray(hiddenSites.toList()).toString()).apply()
    }
    fun pinSite(title: String, url: String) {
        val h = hostOf(url) ?: return
        pinnedSites.removeAll { hostOf(it.second) == h }; pinnedSites.add(0, title to url); hiddenSites.remove(h); savePins()
    }
    fun unpinSite(url: String) { val h = hostOf(url); pinnedSites.removeAll { hostOf(it.second) == h }; savePins() }
    fun hideSite(url: String) { val h = hostOf(url) ?: return; unpinSite(url); if (h !in hiddenSites) hiddenSites.add(h); savePins() }
    fun isPinned(url: String) = pinnedSites.any { hostOf(it.second) == hostOf(url) }
    fun restoreSites() { hiddenSites.clear(); savePins() }

    // Launch bookkeeping: what's new, gentle one-time cards
    val firstSeenAt: Long = p.getLong("firstSeen", 0L).let { if (it == 0L) System.currentTimeMillis().also { now -> p.edit().putLong("firstSeen", now).apply() } else it }
    var launches by mutableIntStateOf(p.getInt("launches", 0))
        private set
    fun countLaunch() { launches++; p.edit().putInt("launches", launches).apply() }
    var lastSeenVersion: Int
        get() = p.getInt("seenVersion", 0)
        set(v) { p.edit().putInt("seenVersion", v).apply() }
    var dismissedCards by mutableStateOf(p.getStringSet("cards", emptySet())!!.toSet())
        private set
    fun dismissCard(id: String) { dismissedCards = dismissedCards + id; p.edit().putStringSet("cards", dismissedCards).apply() }

    // Weekly stats: day -> [trackers, adTrackers, social+fingerprint+crypto, cookies]
    private var statsJson = runCatching { JSONObject(p.getString("stats", "{}")!!) }.getOrDefault(JSONObject())
    var statsVersion by mutableIntStateOf(0)
        private set
    fun recordBlock(kind: Int) {
        val d = today()
        val a = statsJson.optJSONArray(d) ?: JSONArray().apply { repeat(4) { put(0) } }.also { statsJson.put(d, it) }
        a.put(0, a.optInt(0) + 1)
        if (kind in 1..3) a.put(kind, a.optInt(kind) + 1)
        // keep two weeks
        val keep = (0 until 14).map { daysAgo(it) }.toSet()
        statsJson.keys().asSequence().toList().filter { it !in keep }.forEach { statsJson.remove(it) }
        statsVersion++
        if (statsVersion % 10 == 0) flushStats()
    }
    fun flushStats() { p.edit().putString("stats", statsJson.toString()).apply() }
    /** Last 7 days, oldest first: (day label, [total, ads, sneaky, cookies]). */
    fun week(): List<Pair<String, IntArray>> = (6 downTo 0).map { i ->
        val d = daysAgo(i)
        val a = statsJson.optJSONArray(d)
        val label = java.text.SimpleDateFormat("EEE", java.util.Locale.getDefault()).format(java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).parse(d)!!)
        label to IntArray(4) { a?.optInt(it) ?: 0 }
    }

    var httpsOnly by mutableStateOf(p.getBoolean("httpsOnly", true))
        private set
    fun updateHttpsOnly(on: Boolean) { httpsOnly = on; p.edit().putBoolean("httpsOnly", on).apply() }
    var lockPrivate by mutableStateOf(p.getBoolean("lockPrivate", true))
        private set
    fun updateLockPrivate(on: Boolean) { lockPrivate = on; p.edit().putBoolean("lockPrivate", on).apply() }
    var clearOnExit by mutableStateOf(p.getBoolean("clearOnExit", false))
        private set
    var clearHistoryOnExit by mutableStateOf(p.getBoolean("clear.history", true))
        private set
    var clearCookiesOnExit by mutableStateOf(p.getBoolean("clear.cookies", true))
        private set
    var clearTabsOnExit by mutableStateOf(p.getBoolean("clear.tabs", false))
        private set
    fun updateClearOnExit(on: Boolean = clearOnExit, history: Boolean = clearHistoryOnExit, cookies: Boolean = clearCookiesOnExit, tabs: Boolean = clearTabsOnExit) {
        clearOnExit = on; clearHistoryOnExit = history; clearCookiesOnExit = cookies; clearTabsOnExit = tabs
        p.edit().putBoolean("clearOnExit", on).putBoolean("clear.history", history).putBoolean("clear.cookies", cookies).putBoolean("clear.tabs", tabs).apply()
    }

    var shakeToReopen by mutableStateOf(p.getBoolean("shake", false))
        private set
    fun updateShake(on: Boolean) { shakeToReopen = on; p.edit().putBoolean("shake", on).apply() }
    var readerSize by mutableIntStateOf(p.getInt("reader.size", 19))
        private set
    var readerTheme by mutableStateOf(p.getString("reader.theme", "auto") ?: "auto")
        private set
    fun updateReader(size: Int, theme: String) { readerSize = size.coerceIn(14, 30); readerTheme = theme; p.edit().putInt("reader.size", readerSize).putString("reader.theme", theme).apply() }

    // Sites whose sound is muted
    val mutedHosts = mutableStateListOf<String>().apply { addAll(p.getStringSet("muted", emptySet())!!) }
    fun toggleMuted(host: String): Boolean {
        val on = host !in mutedHosts
        if (on) mutedHosts.add(host) else mutedHosts.remove(host)
        p.edit().putStringSet("muted", mutedHosts.toSet()).apply()
        return on
    }

    // Workspaces
    val workspaces = mutableStateListOf<Workspace>().apply {
        val a = runCatching { JSONArray(p.getString("workspaces", null) ?: "[]") }.getOrDefault(JSONArray())
        for (i in 0 until a.length()) a.getJSONObject(i).let { add(Workspace(it.getString("i"), it.getString("n"), it.getLong("c"))) }
        if (isEmpty()) addAll(listOf(
            Workspace("personal", "Personal", WORKSPACE_COLORS[0]),
            Workspace("work", "Work", WORKSPACE_COLORS[1]),
            Workspace("study", "Study", WORKSPACE_COLORS[2]),
        ))
    }
    var workspace by mutableStateOf(p.getString("workspace", "personal") ?: "personal")
        private set
    fun selectWorkspace(id: String) { workspace = id; p.edit().putString("workspace", id).apply() }
    fun addWorkspace(name: String): Workspace {
        val w = Workspace("w" + System.currentTimeMillis(), name.trim().ifBlank { "Space" }, WORKSPACE_COLORS[workspaces.size % WORKSPACE_COLORS.size])
        workspaces.add(w); saveWorkspaces(); return w
    }
    fun renameWorkspace(id: String, name: String) {
        val i = workspaces.indexOfFirst { it.id == id }; if (i >= 0 && name.isNotBlank()) { workspaces[i] = workspaces[i].copy(name = name.trim()); saveWorkspaces() }
    }
    fun removeWorkspace(id: String) {
        if (workspaces.size <= 1) return
        workspaces.removeAll { it.id == id }; saveWorkspaces()
        if (workspace == id) selectWorkspace(workspaces.first().id)
    }
    private fun saveWorkspaces() {
        val a = JSONArray(); workspaces.forEach { a.put(JSONObject().put("i", it.id).put("n", it.name).put("c", it.color)) }
        p.edit().putString("workspaces", a.toString()).apply()
    }

    // Tab groups: id -> name
    fun saveGroups(groups: Map<String, String>) { p.edit().putString("groups", JSONObject(groups as Map<*, *>).toString()).apply() }
    fun readGroups(): Map<String, String> = runCatching {
        val o = JSONObject(p.getString("groups", "{}")!!); o.keys().asSequence().associateWith { o.getString(it) }
    }.getOrDefault(emptyMap())

    /** Richer tab records: url, title, workspace, pinned, group. */
    fun saveTabRecords(a: JSONArray, selected: Int) { p.edit().putString("tabs2", a.toString()).putInt("tabs.sel", selected).apply() }
    fun readTabRecords(): JSONArray? = p.getString("tabs2", null)?.let { runCatching { JSONArray(it) }.getOrNull() }

    var setupDone by mutableStateOf(p.getBoolean("setupDone", false))
        private set
    fun markSetupDone() { setupDone = true; askedName = true; p.edit().putBoolean("setupDone", true).putBoolean("askedName", true).apply() }
    fun replaySetup() { setupDone = false; p.edit().putBoolean("setupDone", false).apply() }

    // Helix & AI
    var aiProvider by mutableStateOf(p.getString("ai.provider", "gemini") ?: "gemini")
        private set
    var aiBaseUrl by mutableStateOf(p.getString("ai.base", "") ?: "")
        private set
    var aiModel by mutableStateOf(p.getString("ai.model", "gemini-3.5-flash-lite") ?: "gemini-3.5-flash-lite")
        private set
    var aiKey by mutableStateOf(secure.read(p.getString("ai.key", null)) ?: "")
        private set

    // Focus timer
    var focusMinutes by mutableIntStateOf(p.getInt("focus.min", 25))
        private set
    var focusEndsAt by mutableLongStateOf(p.getLong("focus.ends", 0L))
        private set
    var focusRemainingMs by mutableLongStateOf(p.getLong("focus.left", 0L))
        private set

    var blockedToday by mutableIntStateOf(if (p.getString("blocked.day", "") == today()) p.getInt("blocked.n", 0) else 0)
        private set
    var blockedTotal by mutableIntStateOf(p.getInt("blocked.total", 0))
        private set

    val history = mutableStateListOf<Visit>().apply { addAll(readVisits()) }
    val bookmarks = mutableStateListOf<Bookmark>().apply { addAll(readBookmarks()) }
    val tasks = mutableStateListOf<Task>().apply { addAll(readTasks()) }

    fun updateName(v: String) { name = v.trim(); p.edit().putString("name", name).apply() }
    fun updateTheme(v: String) { theme = v; p.edit().putString("theme", v).apply() }
    /** Themes sheet: "vastra", "vastra-paper", "vastra-night", a "solid-…" id, or "custom". */
    var themeId by mutableStateOf(p.getString("themeId", null) ?: when (p.getString("theme", "system")) { "light" -> "vastra-paper"; "dark" -> "vastra-night"; else -> "vastra" })
        private set
    var customThemeBase by mutableStateOf(p.getString("theme.customBase", null))
        private set
    var customThemeAccent by mutableStateOf(p.getString("theme.customAccent", null))
        private set
    var customThemeHue: Float
        get() = p.getFloat("theme.customHue", 210f)
        set(v) { p.edit().putFloat("theme.customHue", v).apply() }
    /** Vice theme options as JSON (mood, neon, glow, fonts, motion, skyline). */
    var viceJson by mutableStateOf(p.getString("theme.vice", null))
        private set
    fun updateVice(json: String) { viceJson = json; p.edit().putString("theme.vice", json).apply() }
    /** AI Place: the AI you used last, and the set you compare. */
    var aiPlaceProvider by mutableStateOf(p.getString("ai.place", "chatgpt") ?: "chatgpt")
        private set
    var aiPlaceFirstRun by mutableStateOf(!p.contains("ai.place"))
        private set
    fun updateAiPlaceProvider(id: String) { aiPlaceProvider = id; aiPlaceFirstRun = false; p.edit().putString("ai.place", id).apply() }
    var compareProviders by mutableStateOf((p.getString("ai.compare", "chatgpt,gemini") ?: "chatgpt,gemini").split(',').filter { it.isNotBlank() })
        private set
    fun updateCompareProviders(ids: List<String>) { compareProviders = ids; p.edit().putString("ai.compare", ids.joinToString(",")).apply() }
    fun updateThemeId(id: String, customBase: String?, customAccent: String?) {
        themeId = id; customThemeBase = customBase; customThemeAccent = customAccent
        p.edit().putString("themeId", id).putString("theme.customBase", customBase).putString("theme.customAccent", customAccent).apply()
    }
    fun updateEngine(v: Engine) { engine = v; p.edit().putString("engine", v.name).apply() }
    fun setStrict(v: Boolean) { strictBlocking = v; p.edit().putBoolean("strict", v).apply() }

    fun setAi(provider: String, baseUrl: String, model: String, key: String) {
        aiProvider = provider; aiBaseUrl = baseUrl.trim(); aiModel = model.trim(); aiKey = key.trim()
        p.edit().putString("ai.provider", provider).putString("ai.base", aiBaseUrl)
            .putString("ai.model", aiModel).putString("ai.key", secure.write(aiKey)).apply()
    }

    fun setFocus(minutes: Int, endsAt: Long, remainingMs: Long) {
        focusMinutes = minutes; focusEndsAt = endsAt; focusRemainingMs = remainingMs
        p.edit().putInt("focus.min", minutes).putLong("focus.ends", endsAt).putLong("focus.left", remainingMs).apply()
    }

    fun countBlocked(n: Int = 1) {
        val d = today()
        if (p.getString("blocked.day", "") != d) blockedToday = 0
        blockedToday += n; blockedTotal += n
        p.edit().putString("blocked.day", d).putInt("blocked.n", blockedToday).putInt("blocked.total", blockedTotal).apply()
    }

    // History ---------------------------------------------------------------
    fun recordVisit(url: String, title: String) {
        if (!url.startsWith("http")) return
        val i = history.indexOfFirst { it.url == url }
        if (i >= 0) history.removeAt(i)
        history.add(0, Visit(url, title.ifBlank { url }, System.currentTimeMillis()))
        while (history.size > 1500) history.removeAt(history.lastIndex)
        saveVisits()
    }
    fun updateTitle(url: String, title: String) {
        val i = history.indexOfFirst { it.url == url }
        if (i >= 0 && title.isNotBlank() && history[i].title != title) { history[i] = history[i].copy(title = title); saveVisits() }
    }
    fun removeVisit(v: Visit) { history.remove(v); saveVisits() }
    fun clearHistory() { history.clear(); saveVisits() }
    /** Removes every visit to a site (en.m.wikipedia.org and wikipedia.org count as one). Returns how many. */
    fun removeSiteHistory(host: String): Int {
        val key = siteKey("https://$host")
        val n = history.count { siteKey(it.url) == key }
        history.removeAll { siteKey(it.url) == key }
        saveVisits(); return n
    }
    fun visitsFor(host: String): Int { val key = siteKey("https://$host"); return history.count { siteKey(it.url) == key } }

    // Bookmarks -------------------------------------------------------------
    fun isBookmarked(url: String?) = url != null && bookmarks.any { it.url == url }
    fun toggleBookmark(url: String, title: String): Boolean {
        val i = bookmarks.indexOfFirst { it.url == url }
        val added = if (i >= 0) { bookmarks.removeAt(i); false } else { bookmarks.add(0, Bookmark(url, title.ifBlank { url }, System.currentTimeMillis(), lastFolder.takeIf { it in folders } ?: "")); true }
        saveBookmarks(); return added
    }
    fun removeBookmark(b: Bookmark) { bookmarks.remove(b); saveBookmarks() }
    /** The folder you last saved into; new bookmarks go there too, like Chrome. */
    var lastFolder: String
        get() = p.getString("lastFolder", "") ?: ""
        set(v) { p.edit().putString("lastFolder", v).apply() }
    /** Adds imported bookmarks after the user's own, skipping ones already saved. Returns how many were new. */
    fun importBookmarks(items: List<Pair<String, String>>): Int {
        val have = bookmarks.map { it.url }.toHashSet()
        val now = System.currentTimeMillis()
        val fresh = items.filter { (u, _) -> u.startsWith("http") && have.add(u) }.mapIndexed { i, (u, t) -> Bookmark(u, t.ifBlank { u }, now - i) }
        bookmarks.addAll(fresh); saveBookmarks()
        return fresh.size
    }

    // Tasks -----------------------------------------------------------------
    fun addTask(text: String) { if (text.isBlank()) return; tasks.add(Task(System.nanoTime(), text.trim(), false)); saveTasks() }
    fun toggleTask(t: Task) { val i = tasks.indexOf(t); if (i >= 0) { tasks[i] = t.copy(done = !t.done); saveTasks() } }
    fun removeTask(t: Task) { tasks.remove(t); saveTasks() }

    // Open tabs (normal tabs only; private tabs are never written down) -----
    fun saveTabs(urls: List<Pair<String, String>>, selected: Int) {
        val a = JSONArray()
        urls.forEach { (u, t) -> a.put(JSONObject().put("u", u).put("t", t)) }
        p.edit().putString("tabs", a.toString()).putInt("tabs.sel", selected).apply()
    }
    fun readTabs(): Pair<List<Pair<String, String>>, Int> {
        val a = runCatching { JSONArray(p.getString("tabs", "[]")) }.getOrDefault(JSONArray())
        val l = (0 until a.length()).map { a.getJSONObject(it).let { o -> o.optString("u") to o.optString("t") } }
        return l to p.getInt("tabs.sel", 0)
    }

    /** Most-visited hosts for the home screen, padded with calm defaults. */
    fun topSites(): List<Pair<String, String>> {
        val counts = LinkedHashMap<String, Pair<String, Int>>()
        history.forEach { v ->
            val host = hostOf(v.url) ?: return@forEach
            val c = counts[host]
            counts[host] = (c?.first ?: v.url) to ((c?.second ?: 0) + 1)
        }
        val fromHistory = counts.entries.filter { it.value.second >= 2 }
            .sortedByDescending { it.value.second }.map { prettyHost(it.key) to "https://${Uri(it.value.first)}" }
        val defaults = listOf(
            "Google" to "https://www.google.com", "YouTube" to "https://m.youtube.com",
            "Wikipedia" to "https://en.m.wikipedia.org", "GitHub" to "https://github.com",
            "Vastra" to "https://vastra.vyomagroup.online", "News" to "https://news.google.com",
            "Maps" to "https://maps.google.com", "Reddit" to "https://www.reddit.com",
        )
        // One tile per site: en.m.wikipedia.org and wikipedia.org are the same place.
        val out = mutableListOf<Pair<String, String>>()
        for (e in pinnedSites.toList() + (fromHistory + defaults).filter { hostOf(it.second) !in hiddenSites }) {
            if (out.size >= 8) break
            if (out.none { siteKey(it.second) == siteKey(e.second) || it.first.equals(e.first, true) }) out.add(e)
        }
        return out
    }

    fun siteKey(url: String): String {
        var h = (runCatching { android.net.Uri.parse(url).host }.getOrNull() ?: url).lowercase()
        // en.m.wikipedia.org, m.youtube.com and www.reddit.com are the same sites as their plain hosts
        listOf("www.", "m.", "mobile.", "en.m.", "en.").forEach { if (h.startsWith(it)) h = h.removePrefix(it) }
        return h
    }

    private fun Uri(url: String): String = runCatching { android.net.Uri.parse(url).host ?: "" }.getOrDefault("")

    private fun saveVisits() {
        val a = JSONArray(); history.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("a", it.at)) }
        p.edit().putString("history", a.toString()).apply()
    }
    private fun readVisits(): List<Visit> = readArr("history") { Visit(it.optString("u"), it.optString("t"), it.optLong("a")) }
    private fun saveBookmarks() {
        val a = JSONArray(); bookmarks.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("a", it.at).put("f", it.folder)) }
        p.edit().putString("bookmarks", a.toString()).apply()
    }
    private fun readBookmarks(): List<Bookmark> = readArr("bookmarks") { Bookmark(it.optString("u"), it.optString("t"), it.optLong("a"), it.optString("f")) }
    private fun saveTasks() {
        val a = JSONArray(); tasks.forEach { a.put(JSONObject().put("i", it.id).put("t", it.text).put("d", it.done)) }
        p.edit().putString("tasks", a.toString()).apply()
    }
    private fun readTasks(): List<Task> = readArr("tasks") { Task(it.optLong("i"), it.optString("t"), it.optBoolean("d")) }
    private fun <T> readArr(key: String, f: (JSONObject) -> T): List<T> {
        val a = runCatching { JSONArray(p.getString(key, "[]")) }.getOrDefault(JSONArray())
        return (0 until a.length()).mapNotNull { runCatching { f(a.getJSONObject(it)) }.getOrNull() }
    }

    companion object {
        fun today(): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())
        fun daysAgo(n: Int): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date(System.currentTimeMillis() - n * 86_400_000L))
        fun hostOf(url: String?): String? = runCatching {
            android.net.Uri.parse(url).host?.removePrefix("www.")?.removePrefix("m.")?.removePrefix("en.m.")
        }.getOrNull()
        fun prettyHost(host: String): String {
            val parts = host.split('.')
            val base = if (parts.size >= 2) parts[parts.size - 2] else parts.first()
            val known = mapOf("github" to "GitHub", "youtube" to "YouTube", "linkedin" to "LinkedIn", "chatgpt" to "ChatGPT", "stackoverflow" to "Stack Overflow", "whatsapp" to "WhatsApp")
            return known[base] ?: base.replaceFirstChar { it.uppercase() }
        }
    }
}

/** AES-GCM with a non-exportable Keystore key. Values never leave the phone readable. */
class Secure {
    private val alias = "vastra.helix"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        fun gen(strongBox: Boolean): SecretKey {
            val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .apply { if (strongBox) setIsStrongBoxBacked(true) }
                .build()
            g.init(spec); return g.generateKey()
        }
        return runCatching { gen(true) }.getOrElse { gen(false) }
    }

    fun write(plain: String): String? {
        if (plain.isEmpty()) return null
        return runCatching {
            val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key())
            val iv = Base64.encodeToString(c.iv, Base64.NO_WRAP)
            val ct = Base64.encodeToString(c.doFinal(plain.toByteArray()), Base64.NO_WRAP)
            "$iv:$ct"
        }.getOrNull()
    }

    fun read(stored: String?): String? {
        if (stored.isNullOrEmpty()) return null
        return runCatching {
            val (iv, ct) = stored.split(":", limit = 2)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
            String(c.doFinal(Base64.decode(ct, Base64.NO_WRAP)))
        }.getOrNull()
    }
}
