package online.vyomagroup.vastra.browser

import android.graphics.Bitmap
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebExtensionController

/** An add-on asking for permission to install (or to do more after an update). */
class AddonPrompt(val ext: WebExtension, val lines: List<String>, val kind: String, val answer: (allow: Boolean, privateOk: Boolean) -> Unit)
/** An add-on from Mozilla's "Recommended for Android" list. */
class AmoAddon(val guid: String, val name: String, val summary: String, val icon: String, val xpi: String, val users: Int, val rating: Double, val slug: String)
/** An add-on's own little panel (Dark Reader's switches, uBlock's power button). */
class AddonPopup(val ext: WebExtension, val session: GeckoSession)

/**
 * Firefox add-ons, through GeckoView. Mozilla reviews and signs every add-on on
 * addons.mozilla.org; Vastra shows what each one asks for before it goes in.
 */
class Addons(private val b: Browser) {
    val installed = mutableStateListOf<WebExtension>()
    val actions = mutableStateMapOf<String, WebExtension.Action>()
    val icons = mutableStateMapOf<String, Bitmap>()
    val busy = mutableStateListOf<String>()
    var prompt by mutableStateOf<AddonPrompt?>(null)
        private set
    /** Shows a permission question. A question already on screen is answered "no" first, so its install never hangs. */
    private fun showPrompt(p: AddonPrompt) {
        prompt?.answer?.invoke(false, false)
        prompt = p
    }
    private var popupState by mutableStateOf<AddonPopup?>(null)
    /** Setting a new value (or null) closes the previous panel's page once its sheet has let go of it. */
    var popup: AddonPopup?
        get() = popupState
        set(v) {
            val old = popupState
            popupState = v
            if (old != null && old !== v) android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ runCatching { old.session.close() } }, 600)
        }
    val recommended = mutableStateListOf<AmoAddon>()
    var loading by mutableStateOf(false)
    var loadError by mutableStateOf(false)

    private val c get() = b.runtime.webExtensionController

    fun attach() {
        c.promptDelegate = object : WebExtensionController.PromptDelegate {
            override fun onInstallPromptRequest(extension: WebExtension, permissions: Array<String>, origins: Array<String>, dataCollection: Array<String>): GeckoResult<WebExtension.PermissionPromptResponse> {
                if (extension.id == UBLOCK_ID) return GeckoResult.fromValue(WebExtension.PermissionPromptResponse(true, true, false))
                val r = GeckoResult<WebExtension.PermissionPromptResponse>()
                lateinit var me: AddonPrompt
                me = AddonPrompt(extension, describe(permissions, origins), "install") { ok, priv ->
                    if (prompt === me) prompt = null
                    r.complete(WebExtension.PermissionPromptResponse(ok, priv, false))
                }
                showPrompt(me)
                return r
            }
            override fun onUpdatePrompt(extension: WebExtension, permissions: Array<String>, origins: Array<String>, dataCollection: Array<String>): GeckoResult<AllowOrDeny> {
                if (extension.id == UBLOCK_ID) return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                return ask(extension, permissions, origins, "update")
            }
            override fun onOptionalPrompt(extension: WebExtension, permissions: Array<String>, origins: Array<String>, dataCollection: Array<String>): GeckoResult<AllowOrDeny> =
                ask(extension, permissions, origins, "optional")
        }
        refresh()
    }

    private fun ask(ext: WebExtension, permissions: Array<String>, origins: Array<String>, kind: String): GeckoResult<AllowOrDeny> {
        val r = GeckoResult<AllowOrDeny>()
        lateinit var me: AddonPrompt
        me = AddonPrompt(ext, describe(permissions, origins), kind) { ok, _ -> if (prompt === me) prompt = null; r.complete(if (ok) AllowOrDeny.ALLOW else AllowOrDeny.DENY) }
        showPrompt(me)
        return r
    }

    fun refresh() {
        c.list().accept({ list ->
            val l = list.orEmpty().filter { !it.isBuiltIn }
            installed.clear(); installed.addAll(l.sortedBy { it.metaData.name?.lowercase() })
            l.forEach { wire(it) }
        }, { e -> Log.w("Vastra", "Couldn't list add-ons", e) })
    }

    private fun wire(ext: WebExtension) {
        if (icons[ext.id] == null) ext.metaData.icon?.getBitmap(96)?.accept({ bmp -> if (bmp != null) icons[ext.id] = bmp }, { })
        ext.setActionDelegate(object : WebExtension.ActionDelegate {
            override fun onBrowserAction(extension: WebExtension, session: GeckoSession?, action: WebExtension.Action) {
                if (session != null) return
                actions[extension.id] = action
                action.icon?.getBitmap(96)?.accept({ bmp -> if (bmp != null) icons[extension.id] = bmp }, { })
            }
            override fun onTogglePopup(extension: WebExtension, action: WebExtension.Action): GeckoResult<GeckoSession>? {
                if (popup?.ext?.id == extension.id) { popup = null; return null }
                return openPopup(extension)
            }
            override fun onOpenPopup(extension: WebExtension, action: WebExtension.Action): GeckoResult<GeckoSession>? = openPopup(extension)
        })
        ext.setTabDelegate(object : WebExtension.TabDelegate {
            override fun onNewTab(extension: WebExtension, details: WebExtension.CreateTabDetails): GeckoResult<GeckoSession>? {
                popup = null
                return GeckoResult.fromValue(b.adoptSession(details.url ?: "about:blank", b.current?.private == true && extension.metaData.allowedInPrivateBrowsing, b.current, select = details.active != false))
            }
            override fun onOpenOptionsPage(extension: WebExtension) { openOptions(extension) }
        })
    }

    private fun openPopup(ext: WebExtension): GeckoResult<GeckoSession> {
        val s = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(b.current?.private == true).build())
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? { popup = null; return GeckoResult.fromValue(b.adoptSession(uri, false, b.current)) }
        }
        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onCloseRequest(session: GeckoSession) { if (popup?.session === session) popup = null }
        }
        s.promptDelegate = b.prompts
        // Gecko finds the panel's page by this session's id, so it must already be open.
        s.open(b.runtime)
        popup = AddonPopup(ext, s)
        return GeckoResult.fromValue(s)
    }

    /** The add-on's button, as if tapped in Firefox's toolbar. */
    fun click(ext: WebExtension) {
        val a = actions[ext.id]
        if (a != null) { b.markActive(); a.click() } else if (ext.metaData.optionsPageUrl != null) openOptions(ext) else b.toast("${ext.metaData.name} works by itself on pages. It has no button.")
    }

    fun openOptions(ext: WebExtension) {
        val u = ext.metaData.optionsPageUrl ?: run { b.toast("${ext.metaData.name} has no settings page"); return }
        popup = null
        b.newTab(u, private = false)
    }

    fun install(url: String, name: String) {
        if (url in busy) return
        busy.add(url)
        b.toast("Getting ${name.take(30)}…")
        c.install(url, WebExtensionController.INSTALLATION_METHOD_MANAGER).accept({ ext ->
            busy.remove(url)
            if (ext != null) {
                wire(ext); refresh()
                b.toast("${ext.metaData.name} is added. Find it in the menu.")
            }
        }, { e ->
            busy.remove(url)
            val msg = e?.toString().orEmpty()
            if (!msg.contains("CANCEL", true) && !msg.contains("USER", true)) b.toast("Couldn't add ${name.take(30)}. Check your connection.")
            Log.w("Vastra", "Add-on install failed", e)
        })
    }

    fun setEnabled(ext: WebExtension, on: Boolean) {
        val r = if (on) c.enable(ext, WebExtensionController.EnableSource.USER) else c.disable(ext, WebExtensionController.EnableSource.USER)
        r.accept({ refresh(); if (ext.id == UBLOCK_ID) { b.store.updateAdBlock(on); b.ublock = it } }, { })
    }

    fun setPrivate(ext: WebExtension, on: Boolean) { c.setAllowedInPrivateBrowsing(ext, on).accept({ refresh() }, { }) }

    fun remove(ext: WebExtension) {
        c.uninstall(ext).accept({
            actions.remove(ext.id); icons.remove(ext.id)
            if (ext.id == UBLOCK_ID) { b.store.updateAdBlock(false); b.ublock = null }
            refresh(); b.toast("${ext.metaData.name} removed")
        }, { b.toast("Couldn't remove ${ext.metaData.name}") })
    }

    fun isInstalled(guid: String) = installed.any { it.id == guid }

    /** Mozilla's own "Recommended for Android" list, newest data each time the page opens. */
    suspend fun loadRecommended() {
        if (loading) return
        loading = true; loadError = false
        val list = withContext(Dispatchers.IO) {
            runCatching {
                val text = online.vyomagroup.vastra.data.Http.text("https://addons.mozilla.org/api/v5/addons/search/?app=android&type=extension&promoted=recommended&sort=users&page_size=40&lang=en-US", 12000) ?: return@runCatching null
                val a = JSONObject(text).optJSONArray("results") ?: return@runCatching null
                (0 until a.length()).mapNotNull { i ->
                    val o = a.getJSONObject(i)
                    val xpi = o.optJSONObject("current_version")?.optJSONObject("file")?.optString("url").orEmpty()
                    if (xpi.isBlank()) null else AmoAddon(
                        o.optString("guid"), str(o.opt("name")), str(o.opt("summary")), o.optString("icon_url"), xpi,
                        o.optInt("average_daily_users"), o.optJSONObject("ratings")?.optDouble("average") ?: 0.0, o.optString("slug"),
                    )
                }
            }.getOrNull()
        }
        loading = false
        if (list == null) { loadError = recommended.isEmpty(); return }
        recommended.clear(); recommended.addAll(list)
    }

    private fun str(v: Any?): String = when (v) {
        is String -> v
        is JSONObject -> v.optString("en-US").ifBlank { v.keys().asSequence().firstOrNull()?.let { v.optString(it) } ?: "" }
        else -> ""
    }

    companion object {
        /** Mozilla's permission warnings, in plain words. Harmless ones (storage, alarms…) aren't listed, like in Firefox. */
        fun describe(permissions: Array<String>, origins: Array<String>): List<String> {
            val map = mapOf(
                "bookmarks" to "Read and change bookmarks",
                "browserSettings" to "Read and change browser settings",
                "browsingData" to "Clear recent browsing history, cookies and related data",
                "clipboardRead" to "Get data from the clipboard",
                "clipboardWrite" to "Put data on the clipboard",
                "declarativeNetRequest" to "Block content on any page",
                "declarativeNetRequestFeedback" to "Read your browsing history",
                "downloads" to "Download files and read and change download history",
                "downloads.open" to "Open files downloaded to your phone",
                "find" to "Read the text of all open tabs",
                "geolocation" to "Use your location",
                "history" to "Read and change browsing history",
                "management" to "Monitor add-on use and manage themes",
                "nativeMessaging" to "Exchange messages with apps other than Vastra",
                "notifications" to "Show you notifications",
                "pkcs11" to "Provide cryptographic authentication services",
                "privacy" to "Read and change privacy settings",
                "proxy" to "Control browser proxy settings",
                "sessions" to "Read recently closed tabs",
                "tabs" to "Read your open tabs",
                "tabHide" to "Hide and show tabs",
                "topSites" to "Read your most-visited sites",
                "webNavigation" to "Read what you do while browsing",
            )
            val out = ArrayList<String>()
            val all = origins.any { it == "<all_urls>" || it.startsWith("*://*/") || it.startsWith("http://*/") || it.startsWith("https://*/") } || "<all_urls>" in permissions
            if (all) out.add("Read and change your data on every website")
            else {
                val hosts = origins.mapNotNull { o -> Regex("^[*a-z]+://([^/]+)").find(o)?.groupValues?.get(1)?.removePrefix("*.") }.distinct()
                if (hosts.size in 1..4) hosts.forEach { out.add("Read and change your data on $it") }
                else if (hosts.size > 4) out.add("Read and change your data on ${hosts.size} sites, including ${hosts.take(2).joinToString(" and ")}")
            }
            permissions.mapNotNullTo(out) { map[it] }
            return out.distinct()
        }
    }
}
