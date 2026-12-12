package online.vyomagroup.vastra

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.speech.RecognizerIntent
import android.view.MenuItem
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.PagePrompt
import online.vyomagroup.vastra.browser.Prompts
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.ui.VastraRoot
import org.mozilla.geckoview.BasicSelectionActionDelegate

const val ACTION_NEW_TAB = "online.vyomagroup.vastra.NEW_TAB"
const val ACTION_PRIVATE_TAB = "online.vyomagroup.vastra.PRIVATE_TAB"
const val ACTION_HELIX = "online.vyomagroup.vastra.HELIX"
const val ACTION_SEARCH = "online.vyomagroup.vastra.SEARCH"
const val ACTION_VOICE = "online.vyomagroup.vastra.VOICE"
const val ACTION_RESEARCH = "online.vyomagroup.vastra.RESEARCH"
const val ACTION_SCAN = "online.vyomagroup.vastra.SCAN"
const val ACTION_DOWNLOADS = "online.vyomagroup.vastra.DOWNLOADS"

class VastraApp : android.app.Application() {
    /** Created on first use from the activity, so Gecko's child processes never build a runtime. */
    val browser: Browser by lazy { Browser(this, Store(this)) }

    override fun onCreate() {
        super.onCreate()
        // Crashes are written on this phone only; next launch offers to send the report. Nothing is uploaded on its own.
        if (android.os.Build.VERSION.SDK_INT >= 28 && getProcessName() != packageName) return
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            runCatching {
                val sw = java.io.StringWriter(); e.printStackTrace(java.io.PrintWriter(sw))
                java.io.File(filesDir, "last-crash.txt").writeText(
                    "Vastra ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})\n" +
                        "Android ${android.os.Build.VERSION.RELEASE} (API ${android.os.Build.VERSION.SDK_INT}) · ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}\n" +
                        "Thread: ${t.name}\nTime: ${java.util.Date()}\n\n" + sw.toString().take(20000)
                )
            }
            previous?.uncaughtException(t, e)
        }
    }
}

class MainActivity : ComponentActivity() {
    private val browser get() = (application as VastraApp).browser
    private var voiceCallback: ((String) -> Unit)? = null
    private var filePrompt: PagePrompt.File? = null

    private val voice = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val text = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        if (r.resultCode == Activity.RESULT_OK && !text.isNullOrBlank()) voiceCallback?.invoke(text)
        voiceCallback = null
    }

    // Coming back from the default-browser prompt: bump the launch count so Home re-checks the default status.
    private val browserRole = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { browser.store.countLaunch() }

    private var pickCallback: ((Uri?) -> Unit)? = null
    private val openDoc = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> pickCallback?.invoke(uri); pickCallback = null }

    private var permissionCallback: ((Boolean) -> Unit)? = null
    private val androidPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        permissionCallback?.invoke(r.values.all { it })
        permissionCallback = null
    }

    // Shake to reopen a closed tab (off unless turned on in Settings).
    private var shakeListener: android.hardware.SensorEventListener? = null
    private fun startShake() {
        if (!browser.store.shakeToReopen || shakeListener != null) return
        val sm = getSystemService(android.hardware.SensorManager::class.java) ?: return
        val acc = sm.getDefaultSensor(android.hardware.Sensor.TYPE_LINEAR_ACCELERATION) ?: sm.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER) ?: return
        var last = 0L
        var hits = 0
        var firstHit = 0L
        shakeListener = object : android.hardware.SensorEventListener {
            override fun onSensorChanged(e: android.hardware.SensorEvent) {
                val g = if (e.sensor.type == android.hardware.Sensor.TYPE_ACCELEROMETER) 9.81f else 0f
                val a = kotlin.math.sqrt(e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2]) - g
                val now = System.currentTimeMillis()
                if (a > 14f) {
                    if (now - firstHit > 700) { hits = 0; firstHit = now }
                    hits++
                    if (hits >= 3 && now - last > 1500) {
                        last = now; hits = 0
                        if (browser.reopenClosed()) {
                            window.decorView.performHapticFeedback(android.view.HapticFeedbackConstants.CONFIRM)
                            browser.toast("Reopened your last closed tab")
                        }
                    }
                }
            }
            override fun onAccuracyChanged(s: android.hardware.Sensor?, a: Int) {}
        }
        sm.registerListener(shakeListener, acc, android.hardware.SensorManager.SENSOR_DELAY_UI)
    }
    private fun stopShake() {
        shakeListener?.let { getSystemService(android.hardware.SensorManager::class.java)?.unregisterListener(it) }
        shakeListener = null
    }

    // "Downloaded · Open" when a file finishes.
    private fun publishShortcuts() = runCatching {
        val sm = getSystemService(android.content.pm.ShortcutManager::class.java) ?: return@runCatching
        fun sc(id: String, label: String, icon: Int, action: String) = android.content.pm.ShortcutInfo.Builder(this, id)
            .setShortLabel(label).setIcon(android.graphics.drawable.Icon.createWithResource(this, icon))
            .setIntent(Intent(this, MainActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)).build()
        sm.dynamicShortcuts = listOf(
            sc("new", "New tab", R.drawable.ic_sc_new, ACTION_NEW_TAB),
            sc("private", "Private tab", R.drawable.ic_sc_private, ACTION_PRIVATE_TAB),
            sc("research", "Research", R.drawable.ic_sc_research, ACTION_RESEARCH),
            sc("scan", "Scan QR", R.drawable.ic_sc_scan, ACTION_SCAN),
            sc("helix", "Ask Helix", R.drawable.ic_sc_helix, ACTION_HELIX),
        ).take(sm.maxShortcutCountPerActivity.coerceAtLeast(4))
    }

    private fun isDefaultBrowser(): Boolean = runCatching {
        getSystemService(android.app.role.RoleManager::class.java).isRoleHeld(android.app.role.RoleManager.ROLE_BROWSER)
    }.getOrDefault(false)

    private fun requestDefaultBrowser() {
        runCatching {
            val rm = getSystemService(android.app.role.RoleManager::class.java)
            if (rm.isRoleAvailable(android.app.role.RoleManager.ROLE_BROWSER)) browserRole.launch(rm.createRequestRoleIntent(android.app.role.RoleManager.ROLE_BROWSER))
            else startActivity(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
        }.onFailure { runCatching { startActivity(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) } }
    }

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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        window.isNavigationBarContrastEnforced = false
        preferHighestRefreshRate()

        val b = browser
        b.prompts.pickFiles = { p ->
            filePrompt = p
            val i = Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = if (p.mimes.size == 1) p.mimes[0] else "*/*"
                if (p.mimes.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, p.mimes)
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.multiple)
            }
            runCatching { files.launch(Intent.createChooser(i, "Choose a file")) }.onFailure { Prompts.completeFiles(p, this, emptyList()); filePrompt = null }
        }
        b.requestAndroidPermissions = { perms, cb ->
            val missing = perms.filter { checkSelfPermission(it) != android.content.pm.PackageManager.PERMISSION_GRANTED }
            if (missing.isEmpty()) cb(true) else {
                permissionCallback = { ok ->
                    cb(ok)
                    if (!ok && missing.none { shouldShowRequestPermissionRationale(it) }) b.toast("Vastra needs this permission. You can allow it in Android settings.", "Settings" to {
                        runCatching { startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))) }
                    })
                }
                runCatching { androidPermissions.launch(missing.toTypedArray()) }.onFailure { cb(false) }
            }
        }
        b.onNeedNotifications = {
            if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED && !b.store.dismissedCards.contains("notifAsked")) {
                b.store.dismissCard("notifAsked")
                runCatching { androidPermissions.launch(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS)) }
            }
        }
        publishShortcuts()
        b.onQuit = { finishAndRemoveTask() }
        b.onLeave = { moveTaskToBack(true) }
        if (savedInstanceState == null) b.store.countLaunch()
        b.onMakeDefault = ::requestDefaultBrowser
        b.onPickFile = { mimes, cb -> pickCallback = cb; runCatching { openDoc.launch(mimes) }.onFailure { pickCallback = null; cb(null) } }
        b.onScanQr = { cb ->
            val opts = com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(com.google.mlkit.vision.barcode.common.Barcode.FORMAT_QR_CODE, com.google.mlkit.vision.barcode.common.Barcode.FORMAT_AZTEC)
                .enableAutoZoom().build()
            runCatching {
                com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(this, opts).startScan()
                    .addOnSuccessListener { code -> cb(code.rawValue.orEmpty()) }
                    .addOnFailureListener { b.toast("Couldn't open the QR scanner") }
            }.onFailure { b.toast("QR scanning needs Google Play services") }
        }
        online.vyomagroup.vastra.ui.ThemePrefs.materialYou = b.store.materialYou
        online.vyomagroup.vastra.ui.VastraThemes.restore(b)
        b.onMediaChanged = {
            val m = b.media
            if (m != null && b.store.backgroundPlay) MediaService.update(this) else if (m == null) MediaService.stop(this)
        }
        handleIntent(intent)

        setContent {
            LaunchedEffect(b.store.shakeToReopen) { if (b.store.shakeToReopen) startShake() else stopShake() }
            val tab = b.current
            val dark = isSystemInDarkTheme()
            val darkUi = tab?.private == true || b.store.theme == "dark" || (b.store.theme == "system" && dark)
            LaunchedEffect(darkUi) {
                WindowCompat.getInsetsController(window, window.decorView).apply {
                    isAppearanceLightStatusBars = !darkUi
                    isAppearanceLightNavigationBars = !darkUi
                }
            }
            // Private tabs can't be screenshotted or shown in Recents.
            LaunchedEffect(tab?.private) {
                if (tab?.private == true) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
            // Landscape videos turn the phone sideways in fullscreen, and back again after.
            LaunchedEffect(b.landscapeVideo, b.fullscreen) {
                requestedOrientation = if (b.fullscreen && b.landscapeVideo) android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                else android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
            // Picture-in-picture: a fullscreen video slips into a floating window when you leave.
            LaunchedEffect(b.fullscreen, b.landscapeVideo, b.store.pictureInPicture) {
                if (android.os.Build.VERSION.SDK_INT >= 31) runCatching { setPictureInPictureParams(pipParams(auto = b.fullscreen && b.store.pictureInPicture)) }
            }
            LaunchedEffect(b.fullscreen) {
                val c = WindowCompat.getInsetsController(window, window.decorView)
                if (b.fullscreen) {
                    c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    c.hide(WindowInsetsCompat.Type.systemBars())
                } else c.show(WindowInsetsCompat.Type.systemBars())
            }
            LaunchedEffect(tab?.session) {
                tab?.session?.selectionActionDelegate = HelixSelection(this@MainActivity, onAI = { action, text ->
                    online.vyomagroup.vastra.ui.AIPlace.askSelection(this@MainActivity, b, action, text)
                }) { text ->
                    b.onRequestHelix?.invoke("Explain this, in the context of the page: \"${text.take(2000)}\"")
                }
            }
            if (!b.store.setupDone) {
                online.vyomagroup.vastra.ui.SetupFlow(
                    b,
                    isDefaultBrowser = ::isDefaultBrowser,
                    onMakeDefault = ::requestDefaultBrowser,
                    onDone = { url ->
                        b.store.markSetupDone()
                        if (url != null) b.newTab(url, private = false)
                    },
                )
                return@setContent
            }
            VastraRoot(
                b,
                onVoice = { cb ->
                    voiceCallback = cb
                    val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH)
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Search or ask")
                    }
                    runCatching { voice.launch(i) }.onFailure { b.toast = "Voice input isn't available on this phone" }
                },
                onShare = { url, title ->
                    val s = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, url); putExtra(Intent.EXTRA_SUBJECT, title) }
                    startActivity(Intent.createChooser(s, "Share"))
                },
            )
        }
    }

    /**
     * Many phones keep apps at 60 Hz unless they ask. Ask for the panel's fastest
     * mode at the current resolution (90/120/144 Hz) so scrolling and every
     * sheet move at the screen's full rate.
     */
    private fun preferHighestRefreshRate() {
        runCatching {
            @Suppress("DEPRECATION")
            val d = if (android.os.Build.VERSION.SDK_INT >= 30) display else windowManager.defaultDisplay
            d ?: return
            val cur = d.mode
            val best = d.supportedModes
                .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
                .maxByOrNull { it.refreshRate } ?: return
            window.attributes = window.attributes.apply {
                preferredDisplayModeId = best.modeId
                preferredRefreshRate = best.refreshRate
            }
        }
    }

    /** Android is short on memory: background tabs sleep first, before Android kills Vastra. */
    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) runCatching { browser.sleepIdleTabs(force = true) }
    }

    override fun onResume() {
        super.onResume()
        preferHighestRefreshRate()
        runCatching { browser.sleepIdleTabs() }
        startShake()
        browser.refreshGoogleWebAccount()
        browser.updater.checkIfDue()
        browser.updater.onResume()
    }

    private fun pipParams(auto: Boolean): android.app.PictureInPictureParams {
        val ratio = if (browser.landscapeVideo) android.util.Rational(16, 9) else android.util.Rational(9, 16)
        return android.app.PictureInPictureParams.Builder().setAspectRatio(ratio).apply {
            if (android.os.Build.VERSION.SDK_INT >= 31) { setAutoEnterEnabled(auto); setSeamlessResizeEnabled(true) }
        }.build()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val b = browser
        if (android.os.Build.VERSION.SDK_INT < 31 && b.fullscreen && b.store.pictureInPicture && b.media?.playing == true) {
            runCatching { enterPictureInPictureMode(pipParams(auto = false)) }
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        browser.inPip = isInPictureInPictureMode
    }

    override fun onStop() {
        super.onStop()
        // Leaving the app locks private tabs until a fingerprint check.
        if (browser.store.lockPrivate && browser.tabs.any { it.private } && !browser.inPip) browser.privateLocked = true
        browser.store.flushStats()
    }

    override fun onDestroy() {
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onPause() {
        super.onPause()
        stopShake()
        if (isFinishing && browser.store.clearOnExit) browser.clearForExit()
        browser.saveSnapshot()
        browser.persist()
    }

    private fun handleIntent(i: Intent?) {
        i ?: return
        val b = browser
        when (i.action) {
            Intent.ACTION_VIEW -> i.data?.let { uri ->
                // Files from WhatsApp, Gmail, Files…: Gecko reads content:// directly; PDFs open in its built-in viewer.
                if (uri.scheme == "content" || uri.scheme == "file") runCatching { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                val name = if (uri.scheme == "content") runCatching {
                    contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
                }.getOrNull() else uri.lastPathSegment
                b.newTab(uri.toString(), private = false).also { it.fromApp = true; if (!name.isNullOrBlank()) it.title = name }
                val nudges = listOf("deflink1", "deflink2").count { it in b.store.dismissedCards }
                if (!isDefaultBrowser() && nudges < 2 && b.store.launches > 2) {
                    b.store.dismissCard(if (nudges == 0) "deflink1" else "deflink2")
                    b.toast("Open every link in Vastra?", "Make default" to { requestDefaultBrowser() })
                }
            }
            Intent.ACTION_SEND -> i.getStringExtra(Intent.EXTRA_TEXT)?.let { text ->
                val url = Regex("https?://\\S+").find(text)?.value
                if (url != null) b.newTab(url, private = false) else { val t = b.newTab(private = false); b.load(text, t) }
            }
            Intent.ACTION_WEB_SEARCH -> i.getStringExtra("query")?.let { q -> val t = b.newTab(private = false); b.load(q, t) }
            ACTION_NEW_TAB -> { b.newTab(private = false); b.pendingAction = "search" }
            ACTION_PRIVATE_TAB -> { b.newTab(private = true); b.pendingAction = "search" }
            ACTION_HELIX -> b.pendingAction = "helix"
            ACTION_RESEARCH -> b.pendingAction = "research"
            ACTION_SCAN -> b.pendingAction = "scan"
            ACTION_DOWNLOADS -> b.pendingScreen = "downloads"
            ACTION_SEARCH -> { if (b.current?.isHome != true) b.newTab(private = false); b.pendingAction = "search" }
            ACTION_VOICE -> { if (b.current?.isHome != true) b.newTab(private = false); b.pendingAction = "voice" }
        }
    }
}

/** Android's text-selection toolbar, plus "Ask Helix". */
class HelixSelection(activity: Activity, private val onAI: (action: String, text: String) -> Unit = { _, _ -> }, private val onAsk: (String) -> Unit) : BasicSelectionActionDelegate(activity) {
    private val ask = "online.vyomagroup.vastra.ASK_HELIX"
    /** AI Place actions on selected text, answered by your chosen AI (ChatGPT, Gemini…). */
    private val ai = linkedMapOf(
        "online.vyomagroup.vastra.AI_EXPLAIN" to ("explain" to "Explain"),
        "online.vyomagroup.vastra.AI_TRANSLATE" to ("translate" to "Translate"),
        "online.vyomagroup.vastra.AI_REPLY" to ("reply" to "Reply"),
    )
    override fun getAllActions(): Array<String> = super.getAllActions() + ai.keys + ask
    override fun isActionAvailable(id: String): Boolean =
        if (id == ask || id in ai) !mSelection?.text.isNullOrBlank() else super.isActionAvailable(id)
    override fun prepareAction(id: String, item: MenuItem) {
        when {
            id == ask -> item.title = "Ask Helix"
            id in ai -> item.title = ai.getValue(id).second
            else -> super.prepareAction(id, item)
        }
    }
    override fun performAction(id: String, item: MenuItem): Boolean {
        if (id in ai) {
            val text = mSelection?.text.orEmpty()
            clearSelection()
            onAI(ai.getValue(id).first, text)
            return true
        }
        if (id == ask) {
            val text = mSelection?.text.orEmpty()
            clearSelection()
            onAsk(text)
            return true
        }
        return super.performAction(id, item)
    }
}
