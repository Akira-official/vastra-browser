package online.vyomagroup.vastra.browser

import kotlinx.coroutines.launch
import android.Manifest
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Environment
import android.util.Log
import android.webkit.URLUtil
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import online.vyomagroup.vastra.data.Passwords
import online.vyomagroup.vastra.data.ReadingList
import online.vyomagroup.vastra.data.SitePermissions
import online.vyomagroup.vastra.data.Store
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PermissionDelegate
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.StorageController
import org.mozilla.geckoview.TranslationsController
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebExtensionController
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

const val HOME = "vastra:home"
const val UBLOCK_ID = "uBlock0@raymondhill.net"
const val UBLOCK_URL = "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi"

/** One tab. Compose reads its fields directly; Gecko delegates write them. */
class Tab(val id: Long, val private: Boolean, initialUrl: String, initialTitle: String = "", var workspace: String = "personal") {
    var url by mutableStateOf(initialUrl)
    var title by mutableStateOf(initialTitle)
    var progress by mutableIntStateOf(100)
    var loading by mutableStateOf(false)
    var secure by mutableStateOf(initialUrl.startsWith("https"))
    var canBack by mutableStateOf(false)
    var canForward by mutableStateOf(false)
    var thumb by mutableStateOf<Bitmap?>(null)
    var desktop by mutableStateOf(false)
    var blocked by mutableIntStateOf(0)
    var session by mutableStateOf<GeckoSession?>(null)
    var pinned by mutableStateOf(false)
    var group by mutableStateOf<String?>(null)
    /** The page looks like an article, so the reader button shows. */
    var readerable by mutableStateOf(false)
    /** The page has a video or audio element (from the page script); Gecko's media session only covers audible media. */
    var hasMedia by mutableStateOf(false)
    /** Page language when it differs from yours and can be translated. */
    var offerTranslate by mutableStateOf<String?>(null)
    var translatedTo by mutableStateOf<String?>(null)
    var translating by mutableStateOf(false)
    var painted by mutableStateOf(false)
    /** A media session is active on this page (video or audio). */
    var mediaActive by mutableStateOf(false)
    var speed by mutableStateOf(1f)
    /** What was blocked on this page: host to category label. */
    val blockedItems = mutableStateListOf<Pair<String, String>>()
    /** Gecko's per-site tracking-protection permission for this page (ALLOW = protection off here). */
    var trackingPerm by mutableStateOf<PermissionDelegate.ContentPermission?>(null)
    val protectionOff get() = trackingPerm?.value == PermissionDelegate.ContentPermission.VALUE_ALLOW
    /** Live channel to the Helix content script on the current page, if connected. */
    var port: WebExtension.Port? = null
    /** The tab this one was opened from; Back on a fresh link tab returns there, like Chrome. */
    var parentId: Long = -1L
    /** When this tab was last looked at; tabs untouched for two weeks move to "Inactive". */
    var lastUsed: Long = System.currentTimeMillis()
    /** Opened by Vastra to sign the browser in to Google; closes itself once that's done. */
    var googleSignIn = false
    /** Opened by another app (a link in WhatsApp, Gmail…). Back with no history closes it and returns there. */
    var fromApp = false
    var scrollY = 0
    /** Unloaded to save memory (tab sleeping); its page reloads when you open it. */
    var asleep by mutableStateOf(false)
    /** The site's web app manifest (name, icons, colours), when it has one: "Install app" uses it. */
    var manifest by mutableStateOf<JSONObject?>(null)
    val isHome get() = url == HOME
    val host get() = Store.hostOf(url).orEmpty()
}

data class LinkMenu(val tab: Tab, val link: String?, val image: String?, val text: String?)

/** One AI in AI Place, running in its own session so the chat and login stay put. */
class AISession(val session: GeckoSession, startUrl: String) {
    var url by mutableStateOf(startUrl)
    var progress by mutableIntStateOf(5)
}

/** Peek: a link opened in a floating card over the page (long-press → Peek). */
class Peek(val session: GeckoSession, val private: Boolean, val from: Tab?, startUrl: String) {
    var url by mutableStateOf(startUrl)
    var title by mutableStateOf("")
    var progress by mutableIntStateOf(5)
}

/** What's playing right now, for the notification, lock screen and menu. */
class MediaInfo(val tab: Tab, val session: org.mozilla.geckoview.MediaSession) {
    var title by mutableStateOf<String?>(null)
    var artist by mutableStateOf<String?>(null)
    var artwork by mutableStateOf<Bitmap?>(null)
    var playing by mutableStateOf(false)
    val host get() = tab.host
}

/** A form field for addresses or cards has focus: saved ones show above the keyboard. */
class AutofillAsk(val tab: Tab, val group: String, val host: String)
/** You just sent a form with a new address or card: offer to save it. */
class AutofillSave(val tab: Tab, val address: online.vyomagroup.vastra.data.Address?, val card: online.vyomagroup.vastra.data.Card?)

/** A site asking for something, waiting for the user's answer in a sheet. */
class PermissionAsk(val host: String, val what: String, val icon: String, val answer: (allow: Boolean) -> Unit)

class Browser(private val app: Context, val store: Store) {
    val runtime: GeckoRuntime
    val tabs = mutableStateListOf<Tab>()
    var currentId by mutableStateOf(-1L)
    var previousId = -1L
    var fullscreen by mutableStateOf(false)
    var linkMenu by mutableStateOf<LinkMenu?>(null)
    var toast by mutableStateOf<String?>(null)
    /** Optional button on the toast, e.g. "Switch" after opening a link in the background. */
    var toastAction by mutableStateOf<Pair<String, () -> Unit>?>(null)
    /** Pull-to-refresh distance in px while the user drags down at the top of a page. */
    var pull by mutableFloatStateOf(0f)
    /** True while a landscape video is fullscreen, so the activity can rotate. */
    var landscapeVideo by mutableStateOf(false)
    /** Called when the last tab closes: a fresh tab opens and the address bar waits for you. */
    var onFreshStart: (() -> Unit)? = null
    val canReopen get() = store.recentlyClosed.isNotEmpty()
    /** Fraction of the scroll-collapsible bar that is visible, driven by page scrolling. */
    var barShown by mutableFloatStateOf(1f)
    var permissionAsk by mutableStateOf<PermissionAsk?>(null)
    /** Last page as a picture, shown while Gecko starts so launch feels instant. */
    var startupShot by mutableStateOf<Bitmap?>(null)
    /** From shortcuts, the widget or the tile: "search", "voice" or "helix". */
    var pendingAction by mutableStateOf<String?>(null)
    /** Private tabs wait behind a fingerprint after you leave the app. */
    var privateLocked by mutableStateOf(false)
    /** Set by the activity: closes Vastra (used by "Quit and clear"). */
    var onQuit: (() -> Unit)? = null
    /** Sends Vastra to the background, back to the app that opened a link. */
    var onLeave: (() -> Unit)? = null
    var media by mutableStateOf<MediaInfo?>(null)
    /** Called when playback starts/stops so the activity can run the media service. */
    var onMediaChanged: (() -> Unit)? = null
    var inPip by mutableStateOf(false)
    /** True while taking a full-page screenshot: the bar steps aside. */
    var capturing by mutableStateOf(false)

    val prompts = Prompts()
    val updater = online.vyomagroup.vastra.data.Updater(app)
    val google = online.vyomagroup.vastra.data.GoogleAccount(app, store)
    val passwords = Passwords(app)
    val sitePerms = SitePermissions(app)
    val downloads = online.vyomagroup.vastra.data.DownloadEngine(app) { runtime }
    val readingList = ReadingList(app)
    val chats = online.vyomagroup.vastra.helix.Chats(app)
    internal val webExecutor by lazy { org.mozilla.geckoview.GeckoWebExecutor(runtime) }
    val autofill = online.vyomagroup.vastra.data.Autofill(app)
    var autofillAsk by mutableStateOf<AutofillAsk?>(null)
    var autofillSave by mutableStateOf<AutofillSave?>(null)
    val addons = Addons(this)
    /** A picture waiting to go with the next Helix question ("Ask Helix about this image"). */
    var helixImage: String? = null
    /** Which tab a share sheet / install sheet is about. */
    var shareTab by mutableStateOf<Tab?>(null)
    var installTab by mutableStateOf<Tab?>(null)
    private var googleCheckAt = 0L
    val news = online.vyomagroup.vastra.data.News(app)
    val images = online.vyomagroup.vastra.data.Images(app)
    /** Set by the activity: opens Google's QR scanner and hands back what it read. */
    var onScanQr: (((String) -> Unit) -> Unit)? = null
    /** Set by the activity: asks Android to make Vastra the default browser. */
    var onMakeDefault: (() -> Unit)? = null
    /** Set by the activity: opens the system file picker for an import. */
    /** Asks the UI to open a screen (e.g. "changelog") from places that can't reach the UI state. */
    var pendingScreen by mutableStateOf<String?>(null)
    var onPickFile: ((mimes: Array<String>, (android.net.Uri?) -> Unit) -> Unit)? = null

    /** Tests a key, picks a model from the account's list and saves it. Returns null on success, or what went wrong. */
    suspend fun connectHelix(provider: String, key: String): String? = try {
        val models = online.vyomagroup.vastra.helix.Helix.models(provider, "", key)
        store.setAi(provider, "", online.vyomagroup.vastra.helix.pickModel(provider, models), key)
        null
    } catch (e: Exception) { e.message ?: "Couldn't connect" }
    /** Tab groups: id -> name. */
    val groups = mutableStateMapOf<String, String>()

    var view: GeckoView? = null
    var helixExt: WebExtension? = null
    var ublock by mutableStateOf<WebExtension?>(null)
    var onRequestHelix: ((String) -> Unit)? = null
    /** Set by the activity: asks Android for runtime permissions (camera, mic, location). */
    var requestAndroidPermissions: ((Array<String>, (Boolean) -> Unit) -> Unit)? = null

    private val ids = AtomicLong(1)
    private val pending = HashMap<Long, (JSONObject) -> Unit>()
    private val msgIds = AtomicLong(1)
    private val snapFile = File(app.filesDir, "last-page.jpg")

    val current: Tab? get() = tabs.firstOrNull { it.id == currentId }

    init {
        val cb = ContentBlocking.Settings.Builder()
            .antiTracking(if (store.strictBlocking) ContentBlocking.AntiTracking.STRICT else ContentBlocking.AntiTracking.DEFAULT)
            .enhancedTrackingProtectionLevel(if (store.strictBlocking) ContentBlocking.EtpLevel.STRICT else ContentBlocking.EtpLevel.DEFAULT)
            .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
            .safeBrowsing(ContentBlocking.SafeBrowsing.DEFAULT)
            .build()
        val settings = GeckoRuntimeSettings.Builder()
            .contentBlocking(cb)
            .consoleOutput(false)
            .aboutConfigEnabled(false)
            .loginAutofillEnabled(true)
            .allowInsecureConnections(if (store.httpsOnly) GeckoRuntimeSettings.HTTPS_ONLY else GeckoRuntimeSettings.HTTPS_ONLY_PRIVATE)
            .translationsOfferPopup(true)
            .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_SYSTEM)
            .build()
        runtime = GeckoRuntime.create(app, settings)
        applySiteText()
        applyPrivacy()
        runtime.autocompleteStorageDelegate = passwords

        prompts.offerLoginSave = { host, private -> !private && passwords.offerToSave && host !in passwords.neverSave }

        runtime.webExtensionController.ensureBuiltIn("resource://android/assets/helix/", "helix@vastra.online")
            .accept({ ext ->
                helixExt = ext
                tabs.forEach { t -> t.session?.let { attachHelix(t, it) } }
            }, { e -> Log.w("Vastra", "Helix page reader unavailable", e) })

        // Add-ons: uBlock Origin installs quietly (it's the "Block ads" switch); every other add-on asks first.
        addons.attach()
        syncAdBlock()
        applyPageFeatures()
        refreshGoogleWebAccount(force = true)

        groups.putAll(store.readGroups())
        // "Clear data on exit": a cold start means Vastra was closed, so wipe before restoring anything.
        if (store.clearOnExit) clearForExit(fromColdStart = true)
        restoreTabs()
        current?.let { t ->
            if (!t.isHome && snapFile.exists()) startupShot = runCatching { BitmapFactory.decodeFile(snapFile.path) }.getOrNull()
            ensureSession(t)
        }
        downloads.onFinished = { t ->
            if (t.state == online.vyomagroup.vastra.data.DlState.Done) toast("Downloaded ${t.name.take(30)}", "Open" to { onOpenDownload?.invoke(t) })
            else toast("Download failed: ${t.name.take(30)}")
        }
    }

    private fun restoreTabs() {
        val recs = store.readTabRecords()
        var sel = 0
        if (recs != null) {
            for (i in 0 until recs.length()) {
                val o = recs.getJSONObject(i)
                tabs.add(Tab(ids.getAndIncrement(), false, o.optString("u", HOME), o.optString("t"), o.optString("w", "personal")).also {
                    it.pinned = o.optBoolean("p"); it.group = o.optString("g").ifEmpty { null }
                    it.lastUsed = o.optLong("l", System.currentTimeMillis())
                })
            }
            sel = store.readTabs().second
        } else {
            val (saved, s) = store.readTabs()
            saved.forEach { (u, t) -> tabs.add(Tab(ids.getAndIncrement(), false, u, t, store.workspace)) }
            sel = s
        }
        if (tabs.isEmpty()) tabs.add(Tab(ids.getAndIncrement(), false, HOME, workspace = store.workspace))
        currentId = tabs[sel.coerceIn(0, tabs.lastIndex)].id
        current?.let { store.selectWorkspace(it.workspace) }
    }

    fun setStrict(on: Boolean) {
        store.setStrict(on)
        runtime.settings.contentBlocking.setEnhancedTrackingProtectionLevel(if (on) ContentBlocking.EtpLevel.STRICT else ContentBlocking.EtpLevel.DEFAULT)
        runtime.settings.contentBlocking.setAntiTracking(if (on) ContentBlocking.AntiTracking.STRICT else ContentBlocking.AntiTracking.DEFAULT)
    }

    // ------------------------------------------------------------ ad block
    /** Installs uBlock Origin from Mozilla on first use, and keeps it on or off to match the setting. */
    fun syncAdBlock() {
        val c = runtime.webExtensionController
        c.list().accept({ list ->
            val ub = list?.firstOrNull { it.id == UBLOCK_ID }
            when {
                ub == null && store.adBlock -> c.install(UBLOCK_URL).accept({ ext ->
                    ublock = ext
                    ext?.let { c.setAllowedInPrivateBrowsing(it, true); addons.refresh() }
                }, { e -> Log.w("Vastra", "uBlock Origin install failed", e) })
                ub != null && store.adBlock && !ub.metaData.enabled -> c.enable(ub, WebExtensionController.EnableSource.USER).accept({ ublock = it }, {})
                ub != null && !store.adBlock && ub.metaData.enabled -> c.disable(ub, WebExtensionController.EnableSource.USER).accept({ ublock = it }, {})
                else -> ublock = ub
            }
        }, { })
    }

    fun setAdBlock(on: Boolean) { store.updateAdBlock(on); syncAdBlock() }

    // ------------------------------------------------------- site shield
    /** HTTPS-only everywhere, or (off) just in private tabs. */
    fun setHttpsOnly(on: Boolean) {
        store.updateHttpsOnly(on)
        runtime.settings.setAllowInsecureConnections(if (on) GeckoRuntimeSettings.HTTPS_ONLY else GeckoRuntimeSettings.HTTPS_ONLY_PRIVATE)
    }

    /** Turns tracking protection off (or back on) for this tab's site, then reloads it. */
    fun setSiteProtection(t: Tab, on: Boolean) {
        val perm = t.trackingPerm ?: run { toast("Load the page first, then try again"); return }
        val value = if (on) PermissionDelegate.ContentPermission.VALUE_DENY else PermissionDelegate.ContentPermission.VALUE_ALLOW
        if (t.private) runtime.storageController.setPrivateBrowsingPermanentPermission(perm, value)
        else runtime.storageController.setPermission(perm, value)
        t.session?.reload()
        toast(if (on) "Protection is back on for ${t.host}" else "Protection is off for ${t.host}")
    }

    // ---------------------------------------------- text size & contrast
    // ------------------------------------------------------- privacy extras
    fun applyPrivacy() {
        val s = runtime.settings
        runCatching { s.contentBlocking.setSafeBrowsing(if (store.safeBrowsing) ContentBlocking.SafeBrowsing.DEFAULT else ContentBlocking.SafeBrowsing.NONE) }
        runCatching { s.setGlobalPrivacyControl(store.globalPrivacyControl) }
        runCatching { s.setJavaScriptEnabled(store.javaScript) }
        runCatching { s.setTranslationsOfferPopup(store.offerTranslate) }
        runCatching {
            val uri = DNS_PROVIDERS.firstOrNull { it.first == store.dnsProvider }?.third ?: DNS_PROVIDERS.first().third
            when (store.secureDns) {
                "auto" -> { s.setTrustedRecursiveResolverUri(uri); s.setTrustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_FIRST) }
                "strict" -> { s.setTrustedRecursiveResolverUri(uri); s.setTrustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_ONLY) }
                else -> s.setTrustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_OFF)
            }
        }
    }

    /** Clears exactly what was picked on the Clear browsing data screen. */
    fun clearBrowsingData(history: Boolean, cookies: Boolean, cache: Boolean, downloadsList: Boolean, tabs: Boolean, chats: Boolean) {
        if (history) store.clearHistory()
        var flags = 0L
        if (cookies) flags = flags or StorageController.ClearFlags.COOKIES or StorageController.ClearFlags.SITE_DATA or StorageController.ClearFlags.AUTH_SESSIONS or StorageController.ClearFlags.DOM_STORAGES or StorageController.ClearFlags.PERMISSIONS
        if (cache) flags = flags or StorageController.ClearFlags.ALL_CACHES
        if (flags != 0L) runtime.storageController.clearData(flags)
        if (cookies) google.setWeb(false)
        if (downloadsList) downloads.tasks.filter { it.state == online.vyomagroup.vastra.data.DlState.Done || it.state == online.vyomagroup.vastra.data.DlState.Failed }.forEach { downloads.remove(it, deleteFile = false) }
        if (chats) this.chats.clear()
        if (tabs) closeAll(false, null)
        toast("Cleared")
    }

    // ------------------------------------------------------------ autofill
    private fun sendAutofill(port: WebExtension.Port) {
        runCatching { port.postMessage(JSONObject().put("type", "af-on").put("address", autofill.addressesOn).put("card", autofill.cardsOn)) }
    }
    /** After the Autofill settings change. */
    fun applyAutofill() { tabs.forEach { t -> t.port?.let { sendAutofill(it) } } }

    /** Fills a saved address or card into the form that has focus. */
    fun fillForm(t: Tab, data: JSONObject, id: String) {
        val port = t.port ?: run { toast("Reload the page, then try again"); return }
        runCatching { port.postMessage(JSONObject().put("type", "af-fill").put("data", data)) }
        autofill.markUsed(id)
        autofillAsk = null
    }

    private fun offerAutofillSave(t: Tab, o: JSONObject) {
        if (t.private) return
        val data = o.optJSONObject("data") ?: return
        when (o.optString("group")) {
            "address" -> if (autofill.addressesOn) autofill.newAddressFrom(data)?.let { autofillSave = AutofillSave(t, it, null) }
            "card" -> if (autofill.cardsOn) autofill.newCardFrom(data)?.let { autofillSave = AutofillSave(t, null, it) }
        }
    }

    // ------------------------------------------------------ forget a site
    /** Like Firefox's "Forget about this site": its cookies, storage, cache, permissions and history go. Bookmarks and passwords stay. */
    fun forgetSite(host: String) {
        val base = baseDomain(host)
        val flags = StorageController.ClearFlags.COOKIES or StorageController.ClearFlags.SITE_DATA or StorageController.ClearFlags.DOM_STORAGES or
            StorageController.ClearFlags.AUTH_SESSIONS or StorageController.ClearFlags.PERMISSIONS or StorageController.ClearFlags.ALL_CACHES
        runCatching { runtime.storageController.clearDataFromBaseDomain(base, flags) }
        val n = store.removeSiteHistory(host)
        sitePerms.media.filter { it.first == base || it.first.endsWith(".$base") }.forEach { sitePerms.forget(it.first, it.second) }
        store.setDesktop(host, false)
        if (base.endsWith("google.com") || base.endsWith("youtube.com")) google.setWeb(false)
        tabs.filter { it.host == base || it.host.endsWith(".$base") }.forEach { it.session?.reload() }
        toast("Forgot $base" + if (n > 0) " and $n page${if (n == 1) "" else "s"} of history" else "")
    }

    // ------------------------------------------------------- page features
    /** Is Vastra showing its dark look right now? */
    fun vastraIsDark(): Boolean = when (store.theme) {
        "dark" -> true; "light" -> false
        else -> (app.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
    }
    fun onMeteredNetwork(): Boolean = runCatching { app.getSystemService(android.net.ConnectivityManager::class.java).isActiveNetworkMetered }.getOrDefault(false)
    private val dataSaverNow get() = store.dataSaver && onMeteredNetwork()

    /** Dark pages, cookie pop-ups and data saver, for one page. */
    private fun sendPageFeatures(t: Tab, port: WebExtension.Port) {
        val dark = store.darkPages == "all" && t.host !in store.darkOffHosts
        runCatching { port.postMessage(JSONObject().put("type", "dark").put("on", dark)) }
        runCatching { port.postMessage(JSONObject().put("type", "cookies").put("on", store.hideCookieBanners)) }
        runCatching { port.postMessage(JSONObject().put("type", "saver").put("on", dataSaverNow)) }
    }

    /** Re-applies page features everywhere after a setting changes. */
    fun applyPageFeatures() {
        // Sites that have their own dark theme pick it from this.
        runCatching {
            runtime.settings.preferredColorScheme = when {
                store.darkPages == "all" -> GeckoRuntimeSettings.COLOR_SCHEME_DARK
                store.darkPages == "native" && store.theme == "dark" -> GeckoRuntimeSettings.COLOR_SCHEME_DARK
                store.darkPages == "native" && store.theme == "light" -> GeckoRuntimeSettings.COLOR_SCHEME_LIGHT
                else -> GeckoRuntimeSettings.COLOR_SCHEME_SYSTEM
            }
        }
        tabs.forEach { t -> t.port?.let { sendPageFeatures(t, it) } }
    }

    fun applySiteText() {
        val s = runtime.settings
        val custom = store.siteTextScale != 100
        s.setAutomaticFontSizeAdjustment(!custom)
        if (custom) s.setFontSizeFactor(store.siteTextScale / 100f)
        s.setForceUserScalableEnabled(store.zoomAnywhere)
        tabs.forEach { t -> runCatching { t.port?.postMessage(JSONObject().put("type", "contrast").put("on", store.siteContrast)) } }
    }

    // ------------------------------------------------------- media
    fun setSpeed(t: Tab, rate: Float) {
        t.speed = rate
        runCatching { t.port?.postMessage(JSONObject().put("type", "speed").put("rate", rate.toDouble())) }
    }

    // --------------------------------------------------- PDF & screenshots
    /** Saves the whole page as a PDF in Downloads/Vastra. */
    fun savePdf(t: Tab, onDone: (Uri?) -> Unit) {
        val s = t.session ?: return onDone(null)
        s.saveAsPdf().accept({ input ->
            if (input == null) { onDone(null); return@accept }
            Thread {
                val uri = online.vyomagroup.vastra.Saver.savePdf(app, online.vyomagroup.vastra.Saver.safeName(t.title.ifBlank { t.host }), input)
                android.os.Handler(android.os.Looper.getMainLooper()).post { onDone(uri) }
            }.start()
        }, { onDone(null) })
    }

    /**
     * Full-page screenshot: scroll the page a screen at a time, capture each
     * screen, hide sticky headers after the first one, and stitch it together.
     */
    suspend fun fullPageShot(t: Tab): Uri? {
        val v = view ?: return null
        fun askAsync(type: String, extra: JSONObject.() -> Unit = {}) = kotlinx.coroutines.CompletableDeferred<JSONObject?>().also { d ->
            val port = t.port ?: run { d.complete(null); return@also }
            val id = msgIds.getAndIncrement()
            pending[id] = { o -> d.complete(o) }
            runCatching { port.postMessage(JSONObject().put("type", type).put("id", id).apply(extra)) }.onFailure { pending.remove(id); d.complete(null) }
        }
        suspend fun capture(): Bitmap? = kotlinx.coroutines.suspendCancellableCoroutine { c ->
            runCatching { v.capturePixels().accept({ c.resume(it) {} }, { c.resume(null) {} }) }.onFailure { c.resume(null) {} }
        }
        val m = askAsync("shot-metrics").await() ?: return null
        val startY = m.optDouble("y"); val viewH = m.optDouble("vh"); val viewW = m.optDouble("vw", 0.0); val total = m.optDouble("h")
        capturing = true
        try {
            kotlinx.coroutines.delay(350)
            val slices = ArrayList<Pair<Bitmap, Int>>()
            val outW = 720
            var y = 0.0
            var i = 0
            while (y < total && i < 12) {
                val r = askAsync("shot-scroll") { put("y", y) }.await() ?: break
                val actual = r.optDouble("y", y)
                kotlinx.coroutines.delay(280)
                val b = capture() ?: break
                val s = Bitmap.createScaledBitmap(b, outW, (b.height * outW / b.width.coerceAtLeast(1)), true)
                // Scale from the width: the captured surface can be taller than the page's viewport
                // (it runs under the bar), so its height would overstate the scale and repeat strips.
                val pxPerCss = if (viewW > 0) outW / viewW else s.height / viewH
                slices.add(s to (actual * pxPerCss).toInt())
                if (i == 0) askAsync("shot-fixed") { put("hide", true) }.await()
                if (actual + viewH >= total - 1) break
                y = actual + viewH
                i++
            }
            if (slices.isEmpty()) return null
            val pxPerCss = if (viewW > 0) outW / viewW else slices[0].first.height / viewH
            val height = slices.maxOf { it.second + it.first.height }.coerceAtMost((total * pxPerCss).toInt().coerceAtLeast(1))
            val img = online.vyomagroup.vastra.Saver.stitch(slices, outW, height)
            return online.vyomagroup.vastra.Saver.saveImage(app, online.vyomagroup.vastra.Saver.safeName(t.title.ifBlank { t.host }) + " (full page)", img)
        } finally {
            askAsync("shot-fixed") { put("hide", false) }.await()
            askAsync("shot-scroll") { put("y", startY) }.await()
            capturing = false
        }
    }

    // --------------------------------------------------- clear on exit
    /** Wipes what the user chose in Settings → Clear data on exit. Private tabs always go. */
    fun clearForExit(fromColdStart: Boolean = false) {
        if (store.clearHistoryOnExit) store.clearHistory()
        if (store.clearCookiesOnExit) { runtime.storageController.clearData(StorageController.ClearFlags.ALL); google.setWeb(false) }
        else runtime.storageController.clearData(StorageController.ClearFlags.ALL_CACHES)
        if (store.clearTabsOnExit) {
            store.saveTabRecords(JSONArray(), 0); store.saveTabs(emptyList(), 0)
            if (!fromColdStart) {
                tabs.toList().forEach { t -> t.session?.close(); t.session = null }
                tabs.clear()
                val h = Tab(ids.getAndIncrement(), false, HOME, workspace = store.workspace)
                tabs.add(h); currentId = h.id
            }
        }
        if (!fromColdStart) tabs.filter { it.private }.forEach { close(it) }
        java.io.File(app.filesDir, "last-page.jpg").delete()
    }

    fun quitAndClear() { clearForExit(); onQuit?.invoke() }

    // ---------------------------------------------------------------- tabs
    fun newTab(url: String = HOME, private: Boolean = current?.private == true, select: Boolean = true, after: Tab? = current, fromLink: Boolean = false): Tab {
        val t = Tab(ids.getAndIncrement(), private, url, workspace = after?.workspace ?: store.workspace)
        if (fromLink && after != null) { t.parentId = after.id; t.group = after.group }
        val i = after?.let { tabs.indexOf(it) } ?: -1
        if (i >= 0) tabs.add(i + 1, t) else tabs.add(t)
        if (url != HOME) { ensureSession(t) }
        if (select) select(t)
        persist()
        return t
    }

    fun select(t: Tab) {
        if (t.id == currentId) return
        current?.session?.let { runCatching { runtime.webExtensionController.setTabActive(it, false) } }
        captureThumb()
        previousId = currentId
        currentId = t.id
        t.lastUsed = System.currentTimeMillis()
        barShown = 1f
        autofillAsk = null
        if (!t.private && t.workspace != store.workspace) store.selectWorkspace(t.workspace)
        if (!t.isHome) ensureSession(t)
        markActive(t)
        persist()
        sleepIdleTabs()
    }

    /** Add-ons act on "the active tab" (their buttons, panels and tabs API), so Gecko must know which one it is. */
    fun markActive(t: Tab? = current) {
        val s = t?.session ?: return
        if (t.id == currentId) runCatching { runtime.webExtensionController.setTabActive(s, true) }
    }

    /** Double-tap on the tab button: jump back to the tab you were just on. */
    fun selectPrevious(): Boolean {
        val p = tabs.firstOrNull { it.id == previousId } ?: return false
        select(p); return true
    }

    fun close(t: Tab): Int {
        val i = tabs.indexOf(t)
        if (i < 0) return -1
        tabs.removeAt(i)
        if (!t.isHome && !t.private && t.url.startsWith("http")) store.addClosed(t.url, t.title)
        if (autofillAsk?.tab === t) autofillAsk = null
        t.session?.let { if (view?.session == it) view?.releaseSession(); it.close() }
        t.session = null; t.port = null
        if (t.id == currentId) {
            val parent = tabs.firstOrNull { it.id == t.parentId }
            val sameKind = tabs.filter { it.private == t.private && (t.private || it.workspace == t.workspace) }
            val next = parent ?: sameKind.getOrNull((sameKind.indexOfFirst { tabs.indexOf(it) >= i }).takeIf { it >= 0 } ?: sameKind.lastIndex)
            currentId = (next ?: tabs.lastOrNull { !it.private } ?: tabs.lastOrNull())?.id ?: -1
            if (tabs.none { !it.private } && !t.private) freshStart()
            else if (tabs.isEmpty()) freshStart()
            current?.let { if (!it.isHome) ensureSession(it) }
        }
        cleanGroups()
        persist()
        return i
    }

    /** Re-opens a closed tab at its old place (the undo in the tab switcher). */
    fun restore(t: Tab, index: Int) {
        store.recentlyClosed.firstOrNull { it.url == t.url }?.let { store.removeClosed(it) }
        val nt = Tab(ids.getAndIncrement(), t.private, t.url, t.title, t.workspace).also { it.thumb = t.thumb; it.group = t.group; it.pinned = t.pinned }
        tabs.add(index.coerceIn(0, tabs.size), nt)
        if (nt.group != null && nt.group !in groups) groups[nt.group!!] = "Group"
        persist()
    }

    /** Close every tab of a kind. Pinned tabs stay, like pins should. */
    fun closeAll(private: Boolean, workspace: String? = null) {
        tabs.filter { it.private == private && !it.pinned && (workspace == null || private || it.workspace == workspace) }.forEach { close(it) }
        if (private) runtime.storageController.clearData(StorageController.ClearFlags.ALL_CACHES)
        if (tabs.none { !it.private }) freshStart()
        else if (current?.private != false) currentId = tabs.last { !it.private }.id
        persist()
    }

    /** Nothing left open: start a clean tab and let the UI put the cursor in the address bar. */
    private fun freshStart() {
        val h = Tab(ids.getAndIncrement(), false, HOME, workspace = store.workspace)
        tabs.add(h); currentId = h.id
        onFreshStart?.invoke()
    }

    fun reopenClosed(): Boolean {
        val c = store.recentlyClosed.firstOrNull() ?: return false
        reopen(c); return true
    }

    /** Opens a tab from "Recently closed" and takes it off the list. */
    fun reopen(c: online.vyomagroup.vastra.data.ClosedTab) {
        store.removeClosed(c)
        newTab(c.url, private = false).title = c.title
    }

    fun toast(msg: String, action: Pair<String, () -> Unit>? = null) { toast = msg; toastAction = action }

    /** Tabs that belong together with [t] for swiping: same privacy, same workspace. */
    fun siblings(t: Tab): List<Tab> = tabs.filter { it.private == t.private && (t.private || it.workspace == t.workspace) }

    fun neighbour(dir: Int): Tab? {
        val c = current ?: return null
        val list = siblings(c)
        return list.getOrNull(list.indexOf(c) + dir)
    }

    fun cycle(dir: Int) { neighbour(dir)?.let { select(it) } }

    fun togglePin(t: Tab) {
        t.pinned = !t.pinned
        // pinned tabs gather at the front
        tabs.remove(t)
        val at = if (t.pinned) tabs.indexOfFirst { !it.pinned }.let { if (it < 0) tabs.size else it } else tabs.indexOfLast { it.pinned } + 1
        tabs.add(at.coerceIn(0, tabs.size), t)
        persist()
    }

    fun moveToWorkspace(t: Tab, ws: String) { t.workspace = ws; t.group = null; cleanGroups(); persist() }

    // -------------------------------------------------------------- groups
    /** Drop [dragged] onto [target]: they share a group (target's, or a new one). */
    fun group(dragged: Tab, target: Tab) {
        if (dragged.id == target.id) return
        val g = target.group ?: ("g" + System.currentTimeMillis()).also { groups[it] = suggestGroupName(target, dragged); target.group = it }
        dragged.group = g
        dragged.workspace = target.workspace
        // keep group members next to each other
        tabs.remove(dragged)
        tabs.add((tabs.indexOfLast { it.group == g } + 1).coerceIn(0, tabs.size), dragged)
        cleanGroups(); persist()
    }

    fun ungroup(t: Tab) { t.group = null; cleanGroups(); persist() }
    fun ungroupAll(g: String) { tabs.filter { it.group == g }.forEach { it.group = null }; cleanGroups(); persist() }
    fun renameGroup(g: String, name: String) { if (name.isNotBlank()) { groups[g] = name.trim(); persist() } }

    private fun suggestGroupName(a: Tab, b: Tab): String {
        // A site's own name ("The Verge"), not its host ("Theverge"); a blank new tab adds nothing.
        fun name(t: Tab): String? {
            if (t.isHome) return null
            val parts = t.title.split(" - ", " | ", " · ", " — ", " – ").map { it.trim() }.filter { it.isNotEmpty() }
            val site = parts.lastOrNull()?.takeIf { parts.size > 1 && it.length <= 24 } ?: parts.firstOrNull()?.takeIf { it.length <= 24 }
            return site ?: Store.prettyHost(t.host)
        }
        val na = name(a); val nb = name(b)
        return when {
            na == null && nb == null -> "New group"
            na == null || nb == null || na == nb -> na ?: nb!!
            else -> "$na & $nb"
        }
    }

    private fun cleanGroups() {
        // a group of one isn't a group
        val counts = tabs.mapNotNull { it.group }.groupingBy { it }.eachCount()
        tabs.forEach { if (it.group != null && (counts[it.group] ?: 0) < 2) it.group = null }
        groups.keys.toList().forEach { k -> if (tabs.none { it.group == k }) groups.remove(k) }
    }

    fun persist() {
        val normal = tabs.filter { !it.private }
        val a = JSONArray()
        normal.forEach { a.put(JSONObject().put("u", it.url).put("t", it.title).put("w", it.workspace).put("p", it.pinned).put("g", it.group ?: "").put("l", it.lastUsed)) }
        val sel = normal.indexOfFirst { it.id == currentId }.coerceAtLeast(0)
        store.saveTabRecords(a, sel)
        store.saveTabs(normal.map { it.url to it.title }, sel)
        store.saveGroups(groups.toMap())
    }

    fun captureThumb(onDone: ((Bitmap) -> Unit)? = null) {
        val t = current ?: return
        val v = view ?: return
        if (t.isHome || v.session != t.session) return
        runCatching {
            v.capturePixels().accept({ bmp ->
                if (bmp != null) {
                    onDone?.invoke(bmp)
                    val w = 360; val h = (bmp.height * w / bmp.width.coerceAtLeast(1)).coerceAtLeast(1)
                    t.thumb = Bitmap.createScaledBitmap(bmp, w, h, true)
                }
            }, { })
        }
    }

    /** Saves the current page as a picture for the next cold start. */
    fun saveSnapshot() {
        val t = current
        if (t == null || t.isHome || t.private) { snapFile.delete(); return }
        captureThumb { bmp ->
            Thread {
                runCatching {
                    val w = 720.coerceAtMost(bmp.width); val h = bmp.height * w / bmp.width.coerceAtLeast(1)
                    val s = Bitmap.createScaledBitmap(bmp, w, h, true)
                    snapFile.outputStream().use { s.compress(Bitmap.CompressFormat.JPEG, 82, it) }
                }
            }.start()
        }
    }

    // ---------------------------------------------------------- navigation
    fun load(input: String, tab: Tab? = current) {
        val url = toUrl(input)
        val t = tab ?: newTab(url)
        t.url = url
        t.title = ""
        val s = t.session
        // Going to a site you keep on "Desktop site" (or leaving one): switch before the page loads.
        val want = Store.hostOf(url).orEmpty() in store.desktopHosts
        if (s != null && want != t.desktop) {
            t.desktop = want
            s.settings.userAgentMode = if (want) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
            s.settings.viewportMode = if (want) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        }
        if (s == null) ensureSession(t) else s.loadUri(url)
    }

    fun goHome(t: Tab? = current) { t ?: return; captureThumb(); t.url = HOME; t.title = ""; persist() }
    fun back(): Boolean {
        val t = current ?: return false
        if (t.canBack) { t.session?.goBack(); return true }
        // A link opened in a new tab: Back closes it and returns to where you were.
        if (t.parentId >= 0 && tabs.any { it.id == t.parentId }) { close(t); return true }
        // Opened from another app: close it and go back there, like Chrome.
        if (t.fromApp) {
            val prev = tabs.lastOrNull { it.id != t.id && it.private == t.private && it.workspace == t.workspace }
            if (prev != null) { close(t); onLeave?.invoke(); return true }
            t.fromApp = false; goHome(t); onLeave?.invoke(); return true
        }
        return false
    }
    fun forward() { current?.session?.goForward() }
    fun reload() { val t = current ?: return; if (t.loading) t.session?.stop() else t.session?.reload() }

    fun toggleDesktop() {
        val t = current ?: return
        val s = t.session ?: return
        t.desktop = !t.desktop
        store.setDesktop(t.host, t.desktop)
        s.settings.userAgentMode = if (t.desktop) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
        s.settings.viewportMode = if (t.desktop) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        s.reload()
    }

    fun toUrl(input: String): String {
        val s = input.trim()
        if (s.isEmpty()) return HOME
        if (store.matchShortcut(s) != null) return store.searchUrl(s)
        if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("about:") || s.startsWith("view-source:")) return s
        val looksLikeHost = !s.contains(' ') && (Regex("^[\\w-]+(\\.[\\w-]+)+(:\\d+)?(/.*)?$").matches(s) || s.startsWith("localhost"))
        if (looksLikeHost) return "https://$s"
        return store.searchUrl(s)
    }

    /**
     * My Account only opens for a signed-in browser (otherwise Google redirects to its sign-in page),
     * so landing there means the tabs share a Google session; the Logout page ends it.
     */
    private fun watchGoogleSession(t: Tab, url: String) {
        val host = Store.hostOf(url) ?: return
        when {
            host == "myaccount.google.com" -> {
                refreshGoogleWebAccount(force = true)
                if (t.googleSignIn) {
                    t.googleSignIn = false
                    android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                        if (tabs.contains(t)) close(t)
                        toast("Signed in to Google in Vastra. Gmail, YouTube and Sign in with Google now just work.")
                    }, 700)
                }
            }
            host == "accounts.google.com" && url.contains("/Logout", ignoreCase = true) -> { google.setWeb(false); refreshGoogleWebAccount(force = true) }
            host.endsWith("google.com") || host.endsWith("youtube.com") -> refreshGoogleWebAccount()
        }
    }


    /**
     * Asks Google which account Vastra's tabs are signed in to (the same ListAccounts call Chromium makes),
     * using the browser's own cookies. Keeps "Signed in on Google sites" and the profile honest.
     */
    fun refreshGoogleWebAccount(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - googleCheckAt < 20_000) return
        googleCheckAt = now
        val req = org.mozilla.geckoview.WebRequest.Builder("https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard")
            .method("POST").header("Content-Type", "application/x-www-form-urlencoded").body("").build()
        runCatching {
            webExecutor.fetch(req).accept({ res ->
                val stream = res?.body ?: return@accept
                kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                    val text = runCatching { stream.use { it.readBytes().toString(Charsets.UTF_8) } }.getOrNull() ?: return@launch
                    android.util.Log.w("VastraGoogle", "ListAccounts ${res.statusCode}")
                    val acc = runCatching {
                        val a = org.json.JSONArray(text.removePrefix(")]}'").trim())
                        val rows = a.getJSONArray(1)
                        (0 until rows.length()).map { rows.getJSONArray(it) }
                            .firstOrNull { r -> r.optString(3).contains('@') && r.opt(9) != 0 }
                            ?.let { r -> Triple(r.optString(2), r.optString(3), r.optString(4).takeIf { it.startsWith("https://") }.orEmpty()) }
                    }.getOrNull()
                    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
                        if (acc != null) google.applyWebAccount(acc.first, acc.second, acc.third)
                        else if (res.statusCode in 200..299) google.setWeb(false)
                    }
                }
            }, { e -> android.util.Log.w("VastraGoogle", "ListAccounts failed", e) })
        }.onFailure { android.util.Log.w("VastraGoogle", "ListAccounts threw", it) }
    }

    /** Signs Vastra's tabs out of Google (like the Sign out link on Google's own pages). */
    fun signOutOfGoogleSites(onDone: () -> Unit = {}) {
        google.setWeb(false)
        runCatching {
            webExecutor.fetch(org.mozilla.geckoview.WebRequest.Builder("https://accounts.google.com/Logout?hl=en").build())
                .accept({ refreshGoogleWebAccount(force = true); onDone() }, { onDone() })
        }.onFailure { onDone() }
    }

    /** Opens Google's sign-in page in a tab that closes itself when you're in. */
    fun signInToGoogleSites() {
        val t = newTab(google.webSignInUrl(), private = false)
        t.googleSignIn = true
        toast("Sign in once on Google's page. After that, every Google site and Sign in with Google works.")
    }

    fun clearData() {
        google.setWeb(false)
        store.clearHistory()
        runtime.storageController.clearData(StorageController.ClearFlags.ALL)
        toast = "Browsing data cleared"
    }

    // ----------------------------------------------------------- translate
    val userLang: String get() = Locale.getDefault().language.ifBlank { "en" }

    fun translate(t: Tab, to: String = userLang) {
        val s = t.session ?: return
        val from = t.offerTranslate ?: return
        t.translating = true
        s.sessionTranslation?.translate(from, to, TranslationsController.SessionTranslation.TranslationOptions.Builder().downloadModel(true).build())
            ?.accept({ t.translating = false; t.translatedTo = to }, { e ->
                t.translating = false
                toast("Translation isn't available for this page", "Use Google" to {
                    newTab("https://translate.google.com/translate?sl=auto&tl=$to&u=" + URLEncoder.encode(t.url, "UTF-8"), after = t, fromLink = true)
                })
            })
    }

    fun showOriginal(t: Tab) {
        t.session?.sessionTranslation?.restoreOriginalPage()?.accept({ t.translatedTo = null }, { })
    }

    // ---------------------------------------------------- page helper (JS)
    private fun ask(t: Tab, type: String, onResult: (JSONObject?) -> Unit) {
        val port = t.port ?: run { onResult(null); return }
        val id = msgIds.getAndIncrement()
        pending[id] = { o -> onResult(o) }
        runCatching { port.postMessage(JSONObject().put("type", type).put("id", id)) }.onFailure { pending.remove(id); onResult(null) }
    }

    /** Asks the content script on the page for its readable text. */
    fun readPage(t: Tab, onResult: (title: String, text: String) -> Unit) =
        ask(t, "extract") { o -> onResult(o?.optString("title", t.title) ?: t.title, o?.optString("text", "") ?: "") }

    /** Reader mode: a clean article from Mozilla Readability, or null if the page isn't one. */
    fun readArticle(t: Tab, onResult: (JSONObject?) -> Unit) = ask(t, "reader") { o -> onResult(o?.optJSONObject("article")) }

    fun toggleMute(t: Tab): Boolean {
        val on = store.toggleMuted(t.host)
        tabs.filter { it.host == t.host }.forEach { tab -> runCatching { tab.port?.postMessage(JSONObject().put("type", "mute").put("on", on)) } }
        return on
    }

    private fun attachHelix(t: Tab, s: GeckoSession) {
        val ext = helixExt ?: return
        s.webExtensionController.setMessageDelegate(ext, object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                t.port = port
                if (t.host in store.mutedHosts) runCatching { port.postMessage(JSONObject().put("type", "mute").put("on", true)) }
                if (store.siteContrast) runCatching { port.postMessage(JSONObject().put("type", "contrast").put("on", true)) }
                sendPageFeatures(t, port)
                sendAutofill(port)
                if (t.speed != 1f) runCatching { port.postMessage(JSONObject().put("type", "speed").put("rate", t.speed.toDouble())) }
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onPortMessage(message: Any, port: WebExtension.Port) {
                        val o = message as? JSONObject ?: return
                        if (o.optString("type") == "readerable") { t.readerable = o.optBoolean("ok"); return }
                        if (o.optString("type") == "media") { t.hasMedia = o.optBoolean("ok"); return }
                        when (o.optString("type")) {
                            "af-focus" -> { if (t.id == currentId) autofillAsk = AutofillAsk(t, o.optString("group"), o.optString("host")); return }
                            "af-blur" -> { if (autofillAsk?.tab === t) autofillAsk = null; return }
                            "af-save" -> { offerAutofillSave(t, o); return }
                            "af-filled" -> { if (o.optInt("n") == 0) toast("Couldn't find fields to fill on this page"); return }
                        }
                        val cb = pending.remove(o.optLong("id")) ?: return
                        cb(o)
                    }
                    override fun onDisconnect(port: WebExtension.Port) { if (t.port === port) t.port = null }
                })
            }
        }, "vastra")
    }

    // ------------------------------------------------------------ AI Place panel
    /** AI Place panel open (the live AI beside your page), and which AI it shows. */
    var aiPanel by mutableStateOf(false)
    var aiShown by mutableStateOf(store.aiPlaceProvider)
    val aiSessions = mutableStateMapOf<String, AISession>()

    /** Show an AI in the panel; with `url`, load it (a prompt link) even if it's already open. */
    fun showAI(id: String, home: String, url: String? = null) {
        val existing = aiSessions[id]
        if (existing == null) {
            val s = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(false).suspendMediaWhenInactive(true).build())
            val a = AISession(s, url ?: home)
            s.navigationDelegate = object : GeckoSession.NavigationDelegate {
                override fun onLocationChange(session: GeckoSession, u: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                    if (!u.isNullOrBlank() && u != "about:blank") a.url = u
                }
                // Links out of the AI (sources, citations) open as normal tabs.
                override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
                    aiPanel = false
                    newTab(uri, private = false)
                    return null
                }
            }
            s.progressDelegate = object : GeckoSession.ProgressDelegate {
                override fun onProgressChange(session: GeckoSession, progress: Int) { a.progress = progress }
            }
            s.open(runtime)
            s.loadUri(a.url)
            aiSessions[id] = a
        } else if (url != null) existing.session.loadUri(url)
        aiShown = id
        aiPanel = true
    }

    /** The AI in the panel → a normal tab (same page). */
    fun aiToTab() {
        val a = aiSessions[aiShown] ?: return
        aiPanel = false
        newTab(a.url, private = false)
    }

    // ------------------------------------------------------------ peek
    var peek by mutableStateOf<Peek?>(null)

    fun openPeek(url: String, from: Tab?) {
        closePeek()
        val private = from?.private == true
        val s = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(private).suspendMediaWhenInactive(true).build())
        val p = Peek(s, private, from, url)
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(session: GeckoSession, u: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                if (!u.isNullOrBlank() && u != "about:blank") p.url = u
            }
        }
        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, t: String?) { p.title = t.orEmpty() }
        }
        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onProgressChange(session: GeckoSession, progress: Int) { p.progress = progress }
        }
        s.open(runtime)
        s.loadUri(url)
        peek = p
    }

    fun closePeek() {
        val p = peek ?: return
        peek = null
        runCatching { p.session.close() }
    }

    /** Peek → a real tab next to the page it came from. */
    fun expandPeek() {
        val p = peek ?: return
        closePeek()
        newTab(p.url, private = p.private, after = p.from, fromLink = p.from != null)
    }

    // ------------------------------------------------------------ tab sleeping
    /**
     * Tabs you haven't looked at for a while give their memory back: the page
     * unloads (thumbnail, title and place in your tabs stay) and reloads when
     * you open it. Never the tab you're on, a pinned tab, or one playing media.
     * `force` (Android is short on memory) sleeps every background tab.
     */
    fun sleepIdleTabs(force: Boolean = false) {
        if (!store.tabSleep && !force) return
        val now = System.currentTimeMillis()
        val idleMs = store.tabSleepMinutes * 60_000L
        tabs.forEach { t ->
            val s = t.session ?: return@forEach
            if (t.id == currentId || t.isHome || t.mediaActive || t.googleSignIn) return@forEach
            if (!force && (t.pinned || now - t.lastUsed < idleMs)) return@forEach
            runCatching { runtime.webExtensionController.setTabActive(s, false) }
            runCatching { s.close() }
            t.session = null
            t.port = null
            t.loading = false
            t.asleep = true
        }
    }

    // ------------------------------------------------------------ sessions
    fun ensureSession(t: Tab): GeckoSession {
        t.session?.let { return it }
        t.asleep = false
        // Sites you switched to "Desktop site" open that way every time.
        t.desktop = !t.isHome && t.host in store.desktopHosts
        val s = GeckoSession(
            GeckoSessionSettings.Builder()
                .usePrivateMode(t.private)
                .userAgentMode(if (t.desktop) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE)
                .viewportMode(if (t.desktop) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
                .suspendMediaWhenInactive(!store.backgroundPlay)
                .build()
        )
        wire(t, s)
        s.open(runtime)
        t.session = s
        attachHelix(t, s)
        if (!t.isHome) s.loadUri(t.url)
        markActive(t)
        return s
    }

    /**
     * A tab whose session Gecko opens itself (a page's pop-up window, a tab an add-on creates).
     * Returns the unopened session to hand back to Gecko.
     */
    fun adoptSession(uri: String, private: Boolean, after: Tab?, select: Boolean = true): GeckoSession {
        val nt = Tab(ids.getAndIncrement(), private, uri, workspace = after?.workspace ?: store.workspace)
        if (after != null) { nt.parentId = after.id; nt.group = after.group }
        val i = after?.let { tabs.indexOf(it) } ?: -1
        tabs.add(if (i >= 0) i + 1 else tabs.size, nt)
        val ns = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(private).suspendMediaWhenInactive(!store.backgroundPlay).build())
        wire(nt, ns)
        nt.session = ns
        attachHelix(nt, ns)
        if (select) select(nt)
        persist()
        return ns
    }

    private fun wire(t: Tab, s: GeckoSession) {
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(session: GeckoSession, url: String?, perms: MutableList<PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                if (url != null && url != "about:blank") { t.url = url; t.secure = url.startsWith("https"); persist() }
                if (url != null && !t.private) watchGoogleSession(t, url)
                t.trackingPerm = perms.firstOrNull { it.permission == PermissionDelegate.PERMISSION_TRACKING }
            }
            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) { t.canBack = canGoBack }
            override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) { t.canForward = canGoForward }
            override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny>? {
                val uri = request.uri
                val scheme = Uri.parse(uri).scheme?.lowercase() ?: return null
                // Moving to a site with a different remembered desktop/mobile choice: switch, then load it that way.
                if ((scheme == "http" || scheme == "https") && !request.isRedirect && request.target == GeckoSession.NavigationDelegate.TARGET_WINDOW_CURRENT) {
                    val h = Store.hostOf(uri).orEmpty()
                    val want = h in store.desktopHosts
                    if (want != t.desktop && h != t.host) {
                        t.desktop = want
                        session.settings.userAgentMode = if (want) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
                        session.settings.viewportMode = if (want) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
                        session.loadUri(uri)
                        return GeckoResult.deny()
                    }
                }
                if (scheme in setOf("http", "https", "about", "data", "blob", "file", "resource", "moz-extension", "javascript")) return null
                // Files Vastra was asked to open (PDFs from WhatsApp, Gmail…) load here; a web page can't reach phone files.
                if (scheme == "content" && request.isDirectNavigation) return null
                openExternal(uri)
                return GeckoResult.deny()
            }
            override fun onLoadError(session: GeckoSession, uri: String?, error: org.mozilla.geckoview.WebRequestError): GeckoResult<String>? {
                // Security problems and HTTPS-only warnings use Gecko's own pages: they carry the
                // "go back" / "continue anyway" controls that must stay exactly as Gecko built them.
                if (error.category == org.mozilla.geckoview.WebRequestError.ERROR_CATEGORY_SECURITY) return null
                if (error.code == org.mozilla.geckoview.WebRequestError.ERROR_HTTPS_ONLY) return null
                return GeckoResult.fromValue(ErrorPage.dataUri(uri, error.code))
            }
            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? =
                GeckoResult.fromValue(adoptSession(uri, t.private, t))
        }
        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                t.scrollY = 0; t.loading = true; t.progress = 5; t.blocked = 0; barShown = 1f
                t.readerable = false; t.hasMedia = false; t.offerTranslate = null; t.translatedTo = null; t.manifest = null
                if (autofillAsk?.tab === t) autofillAsk = null
                t.blockedItems.clear()
                t.speed = 1f
            }
            override fun onPageStop(session: GeckoSession, success: Boolean) {
                t.loading = false; t.progress = 100
                if (!t.private && success) store.recordVisit(t.url, t.title)
            }
            override fun onProgressChange(session: GeckoSession, progress: Int) { t.progress = progress }
            override fun onSecurityChange(session: GeckoSession, securityInfo: GeckoSession.ProgressDelegate.SecurityInformation) { t.secure = securityInfo.isSecure }
        }
        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, title: String?) {
                t.title = title.orEmpty()
                if (!t.private) store.updateTitle(t.url, t.title)
                persist()
            }
            override fun onFirstContentfulPaint(session: GeckoSession) {
                t.painted = true
                if (t.id == currentId) startupShot = null
            }
            override fun onWebAppManifest(session: GeckoSession, manifest: JSONObject) { t.manifest = manifest }
            override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) { fullscreen = fullScreen; if (!fullScreen) landscapeVideo = false }
            override fun onContextMenu(session: GeckoSession, screenX: Int, screenY: Int, element: GeckoSession.ContentDelegate.ContextElement) {
                if (element.linkUri == null && element.srcUri == null) return
                linkMenu = LinkMenu(t, element.linkUri, if (element.type == GeckoSession.ContentDelegate.ContextElement.TYPE_IMAGE) element.srcUri else null, element.title ?: element.altText)
            }
            override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
                download(response)
                // Like Chrome: a tab that only led to a download doesn't stay blank.
                if (!t.canBack) android.os.Handler(android.os.Looper.getMainLooper()).post { goHome(t); if (t.fromApp) { t.fromApp = false } }
            }
            override fun onCloseRequest(session: GeckoSession) { close(t) }
            override fun onCrash(session: GeckoSession) { t.session = null; t.port = null; toast = "That page stopped working. Reloading…"; if (t.id == currentId) ensureSession(t) }
            override fun onKill(session: GeckoSession) { t.session = null; t.port = null; if (t.id == currentId) ensureSession(t) }
        }
        var lastY = 0
        s.scrollDelegate = object : GeckoSession.ScrollDelegate {
            override fun onScrollChanged(session: GeckoSession, scrollX: Int, scrollY: Int) {
                val dy = scrollY - lastY
                lastY = scrollY
                t.scrollY = scrollY
                // Only the user's own scrolling (or its fling) hides the bar, not a page jumping on load.
                val byUser = android.os.SystemClock.uptimeMillis() - VastraGeckoView.lastTouch < 2500
                if (scrollY <= 8) barShown = 1f
                else if (dy > 6 && byUser) barShown = 0f
                else if (dy < -10) barShown = 1f
            }
        }
        s.contentBlockingDelegate = object : ContentBlocking.Delegate {
            override fun onContentBlocked(session: GeckoSession, event: ContentBlocking.BlockEvent) {
                if (!event.isBlocking) return
                t.blocked += 1
                store.countBlocked()
                val host = Store.hostOf(event.uri) ?: return
                val cat = blockCategory(event)
                store.recordBlock(when (cat) { "Ad tracker" -> 1; "Social tracker", "Fingerprinter", "Cryptominer" -> 2; "Cross-site cookie" -> 3; else -> 0 })
                if (t.blockedItems.size < 200 && t.blockedItems.none { it.first == host }) t.blockedItems.add(host to cat)
            }
        }
        s.promptDelegate = prompts
        s.mediaSessionDelegate = object : org.mozilla.geckoview.MediaSession.Delegate {
            override fun onFullscreen(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession, enabled: Boolean, meta: org.mozilla.geckoview.MediaSession.ElementMetadata?) {
                landscapeVideo = enabled && meta != null && meta.width > meta.height
            }
            override fun onActivated(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession) {
                t.mediaActive = true
                if (media?.session !== mediaSession) media = MediaInfo(t, mediaSession).also { it.title = t.title }
            }
            override fun onDeactivated(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession) {
                t.mediaActive = false
                if (media?.session === mediaSession) { media = null; onMediaChanged?.invoke() }
            }
            override fun onMetadata(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession, meta: org.mozilla.geckoview.MediaSession.Metadata) {
                val m = media?.takeIf { it.session === mediaSession } ?: return
                m.title = meta.title?.ifBlank { null } ?: t.title
                m.artist = meta.artist
                meta.artwork?.getBitmap(256)?.accept({ m.artwork = it; onMediaChanged?.invoke() }, { })
                onMediaChanged?.invoke()
            }
            override fun onPlay(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession) {
                val m = media?.takeIf { it.session === mediaSession } ?: MediaInfo(t, mediaSession).also { it.title = t.title; media = it }
                m.playing = true; onMediaChanged?.invoke()
            }
            override fun onPause(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession) {
                media?.takeIf { it.session === mediaSession }?.let { it.playing = false; onMediaChanged?.invoke() }
            }
            override fun onStop(session: GeckoSession, mediaSession: org.mozilla.geckoview.MediaSession) {
                media?.takeIf { it.session === mediaSession }?.let { it.playing = false; onMediaChanged?.invoke() }
            }
        }
        s.translationsSessionDelegate = object : TranslationsController.SessionTranslation.Delegate {
            override fun onTranslationStateChange(session: GeckoSession, state: TranslationsController.SessionTranslation.TranslationState?) {
                val d = state?.detectedLanguages
                val doc = d?.docLangTag
                t.offerTranslate = if (doc != null && d.isDocLangTagSupported == true && !doc.startsWith(userLang)) doc else null
                t.translatedTo = state?.requestedTranslationPair?.toLanguage
            }
        }
        s.permissionDelegate = permissions(t)
    }

    // --------------------------------------------------------- permissions
    private fun permissions(t: Tab) = object : PermissionDelegate {
        override fun onContentPermissionRequest(session: GeckoSession, perm: PermissionDelegate.ContentPermission): GeckoResult<Int> {
            val host = Store.hostOf(perm.uri) ?: t.host
            val allow = PermissionDelegate.ContentPermission.VALUE_ALLOW
            val deny = PermissionDelegate.ContentPermission.VALUE_DENY
            return when (perm.permission) {
                PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE -> GeckoResult.fromValue(if (dataSaverNow) deny else allow) // data saver: no autoplay on mobile data
                PermissionDelegate.PERMISSION_PERSISTENT_STORAGE -> GeckoResult.fromValue(allow)
                PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE -> GeckoResult.fromValue(deny) // sound starts only when you tap play
                PermissionDelegate.PERMISSION_DESKTOP_NOTIFICATION -> GeckoResult.fromValue(deny) // no site notifications yet
                PermissionDelegate.PERMISSION_TRACKING -> GeckoResult.fromValue(deny)
                PermissionDelegate.PERMISSION_GEOLOCATION -> askUser(host, "use your location", "location")
                PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> askUser(host, "play protected video and music (DRM)", "drm")
                PermissionDelegate.PERMISSION_STORAGE_ACCESS -> askUser(host, "use its cookies inside ${Store.hostOf(perm.thirdPartyOrigin) ?: "another site"}", "cookie")
                PermissionDelegate.PERMISSION_LOCAL_DEVICE_ACCESS, PermissionDelegate.PERMISSION_LOCAL_NETWORK_ACCESS -> askUser(host, "connect to devices on your network", "network")
                else -> askUser(host, "use a feature of your phone", "other")
            }
        }

        private fun askUser(host: String, what: String, icon: String): GeckoResult<Int> {
            val r = GeckoResult<Int>()
            permissionAsk = PermissionAsk(host, what, icon) { ok ->
                permissionAsk = null
                r.complete(if (ok) PermissionDelegate.ContentPermission.VALUE_ALLOW else PermissionDelegate.ContentPermission.VALUE_DENY)
            }
            return r
        }

        override fun onAndroidPermissionsRequest(session: GeckoSession, permissions: Array<String>?, callback: PermissionDelegate.Callback) {
            val req = requestAndroidPermissions
            if (permissions.isNullOrEmpty()) { callback.grant(); return }
            if (req == null) { callback.reject(); return }
            req(permissions) { ok -> if (ok) callback.grant() else callback.reject() }
        }

        override fun onMediaPermissionRequest(session: GeckoSession, uri: String, video: Array<PermissionDelegate.MediaSource>?, audio: Array<PermissionDelegate.MediaSource>?, callback: PermissionDelegate.MediaCallback) {
            val host = Store.hostOf(uri) ?: t.host
            val cam = video?.firstOrNull { it.source == PermissionDelegate.MediaSource.SOURCE_CAMERA } ?: video?.firstOrNull()
            val mic = audio?.firstOrNull { it.source == PermissionDelegate.MediaSource.SOURCE_MICROPHONE } ?: audio?.firstOrNull()
            val kinds = listOfNotNull(cam?.let { "camera" }, mic?.let { "mic" })
            if (kinds.isEmpty()) { callback.reject(); return }
            val remembered = kinds.map { sitePerms.decision(host, it) }
            fun go(ok: Boolean) {
                if (!ok) { callback.reject(); return }
                val need = buildList { if (cam != null) add(Manifest.permission.CAMERA); if (mic != null) add(Manifest.permission.RECORD_AUDIO) }.toTypedArray()
                val req = requestAndroidPermissions
                if (req == null) callback.grant(cam, mic)
                else req(need) { granted -> if (granted) callback.grant(cam, mic) else callback.reject() }
            }
            when {
                remembered.all { it == true } -> go(true)
                remembered.any { it == false } -> callback.reject()
                else -> {
                    val what = when { cam != null && mic != null -> "use your camera and microphone"; cam != null -> "use your camera"; else -> "use your microphone" }
                    permissionAsk = PermissionAsk(host, what, if (cam != null) "camera" else "mic") { ok ->
                        permissionAsk = null
                        if (!t.private) kinds.forEach { sitePerms.remember(host, it, ok) }
                        go(ok)
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------ external
    private fun openExternal(uri: String) {
        val intent = runCatching {
            if (uri.startsWith("intent:")) Intent.parseUri(uri, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, Uri.parse(uri))
        }.getOrNull() ?: return
        intent.addCategory(Intent.CATEGORY_BROWSABLE)
        intent.component = null
        intent.selector = null
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { app.startActivity(intent) } catch (_: ActivityNotFoundException) {
            val fallback = intent.getStringExtra("browser_fallback_url")
            if (fallback != null && fallback.startsWith("http")) load(fallback) else toast = "No app on this phone can open that link"
        }
    }

    /** Set by the UI: opens a finished download (PDFs and pages open right here). */
    var onOpenDownload: ((online.vyomagroup.vastra.data.DlTask) -> Unit)? = null
    /** Set by the activity: asks for Android's notification permission (for the download progress notification). */
    var onNeedNotifications: (() -> Unit)? = null

    fun download(r: WebResponse, private: Boolean = current?.private == true) {
        val uri = r.uri
        if (!uri.startsWith("http") && !uri.startsWith("blob:") && !uri.startsWith("data:")) { runCatching { r.body?.close() }; toast = "That download can't be saved"; return }
        val disp = r.headers.entries.firstOrNull { it.key.equals("Content-Disposition", true) }?.value
        val type = r.headers.entries.firstOrNull { it.key.equals("Content-Type", true) }?.value?.substringBefore(';')?.trim()
        val name = URLUtil.guessFileName(uri, disp, type)
        val mime = type?.takeIf { it.isNotBlank() && it != "application/octet-stream" }
            ?: android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
        // An add-on file (from addons.mozilla.org or anywhere): offer to install it instead of saving it.
        if (mime == "application/x-xpinstall" || name.endsWith(".xpi", true)) { runCatching { r.body?.close() }; addons.install(uri, name.removeSuffix(".xpi").replace('_', ' ')); return }
        // Don't fetch the same file twice (e.g. a restored tab re-opening a download link).
        val recent = downloads.tasks.firstOrNull { it.url == uri && (it.active || it.state == online.vyomagroup.vastra.data.DlState.Paused || System.currentTimeMillis() - it.at < 10 * 60_000L) }
        if (recent != null) { runCatching { r.body?.close() }; toast("Already in your downloads", "View" to { pendingScreen = "downloads" }); return }
        downloads.start(r, name, mime, private)
        onNeedNotifications?.invoke()
        toast("Downloading ${name.take(30)}", "View" to { pendingScreen = "downloads" })
    }
}

/** Human label for what a blocked request was. */
fun blockCategory(e: ContentBlocking.BlockEvent): String {
    val a = e.antiTrackingCategory
    return when {
        a and ContentBlocking.AntiTracking.CRYPTOMINING != 0 -> "Cryptominer"
        a and ContentBlocking.AntiTracking.FINGERPRINTING != 0 -> "Fingerprinter"
        a and ContentBlocking.AntiTracking.SOCIAL != 0 -> "Social tracker"
        a and ContentBlocking.AntiTracking.AD != 0 -> "Ad tracker"
        a and ContentBlocking.AntiTracking.ANALYTIC != 0 -> "Analytics"
        a and ContentBlocking.AntiTracking.CONTENT != 0 -> "Tracking content"
        e.cookieBehaviorCategory != 0 -> "Cross-site cookie"
        e.safeBrowsingCategory != 0 -> "Harmful site"
        else -> "Tracker"
    }
}

/** Secure DNS providers: id, name, DNS-over-HTTPS address. */
val DNS_PROVIDERS = listOf(
    Triple("cloudflare", "Cloudflare (1.1.1.1)", "https://mozilla.cloudflare-dns.com/dns-query"),
    Triple("google", "Google Public DNS", "https://dns.google/dns-query"),
    Triple("quad9", "Quad9 (blocks malware)", "https://dns.quad9.net/dns-query"),
    Triple("adguard", "AdGuard (blocks ads)", "https://dns.adguard-dns.com/dns-query"),
)

/** "news.bbc.co.uk" -> "bbc.co.uk", "m.youtube.com" -> "youtube.com": the site a cookie belongs to. */
fun baseDomain(host: String): String {
    val parts = host.lowercase().trim('.').split('.')
    if (parts.size <= 2) return parts.joinToString(".")
    val sld = parts[parts.size - 2]
    val twoPart = parts.last().length == 2 && sld in setOf("co", "com", "org", "net", "gov", "ac", "edu", "nic", "res", "gen", "firm", "ind")
    return parts.takeLast(if (twoPart) 3 else 2).joinToString(".")
}
