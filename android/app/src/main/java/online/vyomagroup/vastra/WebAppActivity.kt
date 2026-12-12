package online.vyomagroup.vastra

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import online.vyomagroup.vastra.browser.PagePrompt
import online.vyomagroup.vastra.browser.Prompts
import online.vyomagroup.vastra.browser.VastraGeckoView
import online.vyomagroup.vastra.browser.WebApps
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.ui.IconBtn
import online.vyomagroup.vastra.ui.LoadLine
import online.vyomagroup.vastra.ui.PromptHost
import online.vyomagroup.vastra.ui.V
import online.vyomagroup.vastra.ui.VDialog
import online.vyomagroup.vastra.ui.VIcons
import online.vyomagroup.vastra.ui.VType
import online.vyomagroup.vastra.ui.VastraTheme
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PermissionDelegate
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebResponse

/**
 * A site installed from Vastra ("Install app"). It runs in its own window with its own
 * card in Recents, full-screen like an app. Logins, passwords and blocking are shared
 * with Vastra. Links to other sites show a slim bar so you always know where you are.
 */
class WebAppActivity : ComponentActivity() {
    private val browser get() = (application as VastraApp).browser
    private var session: GeckoSession? = null
    private val prompts = Prompts()
    private lateinit var startUrl: String
    private lateinit var appName: String
    private var scopeHost = ""

    private var url by mutableStateOf("")
    private var title by mutableStateOf("")
    private var canBack by mutableStateOf(false)
    private var pageProgress by mutableIntStateOf(100)
    private var loading by mutableStateOf(false)
    private var color by mutableIntStateOf(0)
    private var pull by mutableFloatStateOf(0f)
    private var scrollY = 0
    private var ask by mutableStateOf<Triple<String, String, (Boolean) -> Unit>?>(null)

    private var filePrompt: PagePrompt.File? = null
    private val files = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val p = filePrompt ?: return@registerForActivityResult
        filePrompt = null
        val uris = ArrayList<Uri>()
        if (r.resultCode == Activity.RESULT_OK) {
            r.data?.clipData?.let { cd -> for (i in 0 until cd.itemCount) uris.add(cd.getItemAt(i).uri) }
            if (uris.isEmpty()) r.data?.data?.let { uris.add(it) }
        }
        Prompts.completeFiles(p, this, uris)
    }
    private var permissionCallback: ((Boolean) -> Unit)? = null
    private val androidPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        permissionCallback?.invoke(r.values.all { it }); permissionCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val data = intent?.data?.toString()
        if (data == null || !data.startsWith("http")) { finish(); return }
        startUrl = data; url = data
        scopeHost = Store.hostOf(data).orEmpty()
        appName = intent.getStringExtra("name") ?: Store.prettyHost(scopeHost)
        color = intent.getIntExtra("color", 0)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        window.isNavigationBarContrastEnforced = false
        describeTask()

        prompts.pickFiles = { p ->
            filePrompt = p
            val i = Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = if (p.mimes.size == 1) p.mimes[0] else "*/*"
                if (p.mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, p.mimes)
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.multiple)
            }
            runCatching { files.launch(Intent.createChooser(i, "Choose a file")) }.onFailure { Prompts.completeFiles(p, this, emptyList()); filePrompt = null }
        }
        prompts.offerLoginSave = { host, _ -> browser.passwords.offerToSave && host !in browser.passwords.neverSave }

        val s = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(false)
            .userAgentMode(GeckoSessionSettings.USER_AGENT_MODE_MOBILE).viewportMode(GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
            .suspendMediaWhenInactive(!browser.store.backgroundPlay).build())
        wire(s)
        s.open(browser.runtime)
        s.loadUri(startUrl)
        session = s

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    prompts.active != null -> prompts.active?.let { it.dismiss(); prompts.clear(it) }
                    canBack -> session?.goBack()
                    else -> moveTaskToBack(true) // like an app: Back at the start leaves it running
                }
            }
        })

        setContent { Root() }
    }

    @Suppress("DEPRECATION")
    private fun describeTask() {
        val icon = runCatching { BitmapFactory.decodeFile(WebApps.iconFile(this, intent.getStringExtra("id") ?: WebApps.idFor(startUrl)).path) }.getOrNull()
        val bar = if (color != 0) color or 0xFF000000.toInt() else 0
        runCatching { setTaskDescription(ActivityManager.TaskDescription(appName, icon, bar)) }
    }

    private fun inScope(u: String): Boolean {
        val h = Store.hostOf(u) ?: return true
        return h == scopeHost || h.endsWith(".$scopeHost") || scopeHost.endsWith(".$h") ||
            online.vyomagroup.vastra.browser.baseDomain(h) == online.vyomagroup.vastra.browser.baseDomain(scopeHost)
    }

    private fun openInVastra(u: String) {
        startActivity(Intent(this, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun wire(s: GeckoSession) {
        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(session: GeckoSession, u: String?, perms: MutableList<PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) { if (u != null && u != "about:blank") url = u }
            override fun onCanGoBack(session: GeckoSession, b: Boolean) { canBack = b }
            override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny>? {
                val scheme = Uri.parse(request.uri).scheme?.lowercase() ?: return null
                if (scheme in setOf("http", "https", "about", "data", "blob", "resource", "moz-extension", "javascript")) return null
                runCatching {
                    val i = if (request.uri.startsWith("intent:")) Intent.parseUri(request.uri, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, Uri.parse(request.uri))
                    i.addCategory(Intent.CATEGORY_BROWSABLE); i.component = null; i.selector = null
                    startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.onFailure { toast("No app on this phone can open that link") }
                return GeckoResult.deny()
            }
            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
                // A link that wants a new window: same site stays here, anything else opens in Vastra.
                if (inScope(uri)) session.loadUri(uri) else openInVastra(uri)
                return null
            }
            override fun onLoadError(session: GeckoSession, uri: String?, error: org.mozilla.geckoview.WebRequestError): GeckoResult<String>? {
                if (error.category == org.mozilla.geckoview.WebRequestError.ERROR_CATEGORY_SECURITY) return null
                if (error.code == org.mozilla.geckoview.WebRequestError.ERROR_HTTPS_ONLY) return null
                return GeckoResult.fromValue(online.vyomagroup.vastra.browser.ErrorPage.dataUri(uri, error.code))
            }
        }
        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, u: String) { loading = true; pageProgress = 5 }
            override fun onPageStop(session: GeckoSession, success: Boolean) { loading = false; pageProgress = 100 }
            override fun onProgressChange(session: GeckoSession, p: Int) { pageProgress = p }
        }
        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, t: String?) { title = t.orEmpty() }
            override fun onWebAppManifest(session: GeckoSession, manifest: org.json.JSONObject) {
                val c = WebApps.parseColor(manifest.optString("theme_color").takeIf { !manifest.isNull("theme_color") })
                if (c != 0 && c != color) { color = c; describeTask() }
            }
            override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
                browser.download(response, false)
                toast("Downloading. Open Vastra to see it.")
            }
            override fun onCloseRequest(session: GeckoSession) { moveTaskToBack(true) }
            override fun onCrash(session: GeckoSession) { recreate() }
            // Android reclaimed the page in the background: start it again instead of showing a blank window.
            override fun onKill(session: GeckoSession) { recreate() }
        }
        s.scrollDelegate = object : GeckoSession.ScrollDelegate {
            override fun onScrollChanged(session: GeckoSession, scrollX: Int, y: Int) { scrollY = y }
        }
        s.promptDelegate = prompts
        s.permissionDelegate = object : PermissionDelegate {
            override fun onContentPermissionRequest(session: GeckoSession, perm: PermissionDelegate.ContentPermission): GeckoResult<Int> {
                val allow = PermissionDelegate.ContentPermission.VALUE_ALLOW
                val deny = PermissionDelegate.ContentPermission.VALUE_DENY
                return when (perm.permission) {
                    PermissionDelegate.PERMISSION_PERSISTENT_STORAGE, PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE -> GeckoResult.fromValue(allow)
                    PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE, PermissionDelegate.PERMISSION_DESKTOP_NOTIFICATION, PermissionDelegate.PERMISSION_TRACKING -> GeckoResult.fromValue(deny)
                    PermissionDelegate.PERMISSION_GEOLOCATION -> askUser("use your location").map { if (it == true) allow else deny }
                    PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> askUser("play protected video and music (DRM)").map { if (it == true) allow else deny }
                    else -> askUser("use a feature of your phone").map { if (it == true) allow else deny }
                }
            }
            override fun onAndroidPermissionsRequest(session: GeckoSession, permissions: Array<String>?, callback: PermissionDelegate.Callback) {
                if (permissions.isNullOrEmpty()) { callback.grant(); return }
                requestPerms(permissions) { ok -> if (ok) callback.grant() else callback.reject() }
            }
            override fun onMediaPermissionRequest(session: GeckoSession, uri: String, video: Array<PermissionDelegate.MediaSource>?, audio: Array<PermissionDelegate.MediaSource>?, callback: PermissionDelegate.MediaCallback) {
                val cam = video?.firstOrNull(); val mic = audio?.firstOrNull()
                if (cam == null && mic == null) { callback.reject(); return }
                val host = Store.hostOf(uri) ?: scopeHost
                val kinds = listOfNotNull(cam?.let { "camera" }, mic?.let { "mic" })
                fun go(ok: Boolean) {
                    if (!ok) { callback.reject(); return }
                    val need = buildList { if (cam != null) add(Manifest.permission.CAMERA); if (mic != null) add(Manifest.permission.RECORD_AUDIO) }.toTypedArray()
                    requestPerms(need) { g -> if (g) callback.grant(cam, mic) else callback.reject() }
                }
                val remembered = kinds.map { browser.sitePerms.decision(host, it) }
                when {
                    remembered.all { it == true } -> go(true)
                    remembered.any { it == false } -> callback.reject()
                    else -> {
                        val what = when { cam != null && mic != null -> "use your camera and microphone"; cam != null -> "use your camera"; else -> "use your microphone" }
                        ask = Triple(host, what) { ok -> kinds.forEach { browser.sitePerms.remember(host, it, ok) }; go(ok) }
                    }
                }
            }
        }
    }

    private fun askUser(what: String): GeckoResult<Boolean> {
        val r = GeckoResult<Boolean>()
        ask = Triple(scopeHost, what) { ok -> r.complete(ok) }
        return r
    }

    private fun requestPerms(perms: Array<String>, cb: (Boolean) -> Unit) {
        val missing = perms.filter { checkSelfPermission(it) != android.content.pm.PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) { cb(true); return }
        permissionCallback = cb
        runCatching { androidPermissions.launch(missing.toTypedArray()) }.onFailure { permissionCallback = null; cb(false) }
    }

    private fun toast(msg: String) = android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_SHORT).show()

    override fun onDestroy() {
        super.onDestroy()
        session?.close(); session = null
    }

    @Composable
    private fun Root() {
        VastraTheme(browser.store.theme, false) {
            val c = V.c
            val bar = if (color != 0) Color(color).copy(alpha = 1f) else c.paper
            val lightBar = bar.luminance() > 0.5f
            LaunchedEffect(lightBar) {
                WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = lightBar; isAppearanceLightNavigationBars = !c.isDark }
            }
            val outside = !inScope(url)
            Column(Modifier.fillMaxSize().background(c.paper)) {
                Box(Modifier.fillMaxWidth().background(bar).statusBarsPadding())
                // Left the app's own site: a slim bar shows where you are, with a way back.
                if (outside) Row(Modifier.fillMaxWidth().height(48.dp).background(c.card).padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconBtn(VIcons.Close, "Back to $appName", tint = c.ink2, size = 44.dp) { session?.loadUri(startUrl) }
                    Column(Modifier.weight(1f)) {
                        Text(title.ifBlank { Store.hostOf(url).orEmpty() }, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(if (url.startsWith("https")) VIcons.Lock else VIcons.Unlock, null, Modifier.size(11.dp), tint = c.ink3)
                            Spacer(Modifier.width(4.dp))
                            Text(Store.hostOf(url).orEmpty(), style = VType.small, color = c.ink3, maxLines = 1)
                        }
                    }
                    IconBtn(VIcons.Open, "Open in Vastra", tint = c.ink2, size = 44.dp) { openInVastra(url) }
                }
                Box(Modifier.fillMaxWidth().height(2.dp)) { LoadLine(pageProgress, loading) }
                Box(Modifier.weight(1f).fillMaxWidth().navigationBarsPadding().imePadding()) {
                    AndroidView(factory = { ctx ->
                        VastraGeckoView(ctx).also { v ->
                            ViewCompat.setOnApplyWindowInsetsListener(v) { _, _ -> WindowInsetsCompat.CONSUMED }
                            v.atTop = { scrollY <= 0 }
                            v.onPull = { d -> pull = d }
                            v.onPullEnd = { refresh -> pull = 0f; if (refresh) session?.reload() }
                            session?.let { v.setSession(it) }
                        }
                    }, modifier = Modifier.fillMaxSize())
                    if (pull > 8f) Box(Modifier.align(Alignment.TopCenter).padding(top = (pull / 6f).coerceAtMost(60f).dp).size(40.dp).background(c.card, androidx.compose.foundation.shape.CircleShape), contentAlignment = Alignment.Center) {
                        Icon(VIcons.Reload, "Pull to refresh", Modifier.size(18.dp), tint = c.ember)
                    }
                }
            }
            PromptHost(browser, prompts)
            ask?.let { (host, what, answer) ->
                VDialog("Allow $host to $what?", null, confirm = "Allow", cancel = "Block",
                    onConfirm = { ask = null; answer(true) }, onDismiss = { ask = null; answer(false) })
            }
        }
    }
}
