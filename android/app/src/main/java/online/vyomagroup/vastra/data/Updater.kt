package online.vyomagroup.vastra.data

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import online.vyomagroup.vastra.BuildConfig
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class Release(val code: Int, val name: String, val url: String, val sha256: String, val notes: String, val size: Long)

/** Where an update is. Exactly one at a time, so the UI never shows a half-state. */
enum class UpdateState { Idle, Checking, Available, Downloading, Paused, WaitingForNetwork, Verifying, Ready, Installing, Failed }

/**
 * In-app updates for builds installed from the website (no Play Store needed).
 *
 * - Checks the site's `releases/android/latest.json` when Vastra opens (at most every 30 minutes) and from Settings.
 * - Downloads in resumable chunks (HTTP Range) to a partial file: pause and resume any time, and if the
 *   connection drops it waits and carries on by itself when the phone is back online. On Wi-Fi the download
 *   starts on its own in the background.
 * - Refuses the file unless its SHA-256 matches, then hands it to Android's PackageInstaller. Android also checks
 *   the APK is signed with the same key, so a tampered file can't replace Vastra. Once Vastra has installed itself
 *   once, later updates install without a prompt (Android 12+), so it's one tap: "Restart to update".
 */
class Updater(private val ctx: Context) {
    var state by mutableStateOf(UpdateState.Idle)
        private set
    var available by mutableStateOf<Release?>(null)
        private set
    /** 0..1 while downloading, paused or waiting. */
    var progress by mutableFloatStateOf(0f)
        private set
    var downloaded by mutableLongStateOf(0L)
        private set
    var total by mutableLongStateOf(0L)
        private set
    /** Bytes per second, smoothed. */
    var speed by mutableLongStateOf(0L)
        private set
    /** A short, human message for the current state (errors, "you're up to date"). */
    var status by mutableStateOf<String?>(null)
    val checking get() = state == UpdateState.Checking
    val busy get() = state in setOf(UpdateState.Downloading, UpdateState.Verifying, UpdateState.Installing)

    private val prefs = ctx.getSharedPreferences("vastra.update", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var job: Job? = null
    private val dir get() = File(ctx.cacheDir, "updates").apply { mkdirs() }
    private fun partFile(r: Release) = File(dir, "vastra-${r.code}.part")
    private fun apkFile(r: Release) = File(dir, "vastra-${r.code}.apk")
    private var netCallback: ConnectivityManager.NetworkCallback? = null

    init {
        // Pick up where we left off: a cached release, a finished download, or a partial one.
        prefs.getString("cached", null)?.let { parse(it) }?.takeIf { it.code > BuildConfig.VERSION_CODE }?.let { r ->
            available = r
            when {
                apkFile(r).exists() -> { state = UpdateState.Ready; progress = 1f }
                partFile(r).exists() -> { downloaded = partFile(r).length(); total = r.size; progress = if (r.size > 0) downloaded.toFloat() / r.size else 0f; state = UpdateState.Paused }
                else -> state = UpdateState.Available
            }
        }
        cleanOld()
    }

    /** Called when Vastra opens or comes back: checks if it's been a while. */
    fun checkIfDue() {
        if (System.currentTimeMillis() - prefs.getLong("checked", 0L) > 30 * 60_000L) scope.launch { check() }
    }

    suspend fun check(force: Boolean = false) {
        if (state == UpdateState.Checking || busy) return
        val before = state
        state = UpdateState.Checking
        if (force) status = null
        try {
            val body = withContext(Dispatchers.IO) { fetch(FEED) }
            val r = parse(body)
            prefs.edit().putLong("checked", System.currentTimeMillis()).putString("cached", body).apply()
            val fresh = r?.takeIf { it.code > BuildConfig.VERSION_CODE }
            if (fresh?.code != available?.code) { job?.cancel(); available = fresh; downloaded = 0; progress = 0f }
            state = when {
                fresh == null -> UpdateState.Idle
                apkFile(fresh).exists() -> UpdateState.Ready
                partFile(fresh).exists() -> UpdateState.Paused
                else -> UpdateState.Available
            }
            if (force && fresh == null) status = "You're on the latest version"
            cleanOld()
            // On Wi-Fi, get it ready in the background so updating is one tap.
            if ((state == UpdateState.Available || (state == UpdateState.Paused && before != UpdateState.Paused)) && onUnmetered()) start()
        } catch (e: Exception) {
            state = if (available != null) (if (apkFile(available!!).exists()) UpdateState.Ready else UpdateState.Available) else UpdateState.Idle
            // No feed published yet means there's nothing newer; only real network failures are worth a message.
            if (force) status = if (e.message?.contains("HTTP 404") == true) "You're on the latest version" else "Couldn't check for updates. Check your connection."
            if (e.message?.contains("HTTP 404") == true) prefs.edit().putLong("checked", System.currentTimeMillis()).apply()
        }
    }

    /** Starts or resumes the download. */
    fun start() {
        val r = available ?: return
        if (busy) return
        if (apkFile(r).exists()) { state = UpdateState.Ready; return }
        status = null
        job = scope.launch { download(r) }
    }

    fun pause() {
        if (state != UpdateState.Downloading && state != UpdateState.WaitingForNetwork) return
        job?.cancel(); job = null
        stopWatchingNetwork()
        state = UpdateState.Paused
    }

    fun cancel() {
        job?.cancel(); job = null
        stopWatchingNetwork()
        available?.let { partFile(it).delete(); apkFile(it).delete() }
        downloaded = 0; progress = 0f; speed = 0
        state = if (available != null) UpdateState.Available else UpdateState.Idle
    }

    /** Downloads if needed, then installs. The one button the UI shows. */
    fun updateNow() {
        val r = available ?: return
        if (apkFile(r).exists()) { install(r); return }
        start()
    }

    private suspend fun download(r: Release) {
        state = UpdateState.Downloading
        val part = partFile(r)
        var lastTick = System.currentTimeMillis(); var lastBytes = part.length()
        try {
            withContext(Dispatchers.IO) {
                var attempt = 0
                while (isActive) {
                    val have = part.length()
                    val c = URL(r.url).openConnection() as HttpURLConnection
                    c.connectTimeout = 15000; c.readTimeout = 30000
                    c.setRequestProperty("Accept-Encoding", "identity")
                    if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
                    try {
                        val code = c.responseCode
                        if (code == 416) break // already complete
                        if (code !in 200..299) throw IOException("Server answered $code")
                        val resumed = code == 206
                        if (!resumed && have > 0) part.delete() // server ignored the range: start over
                        val start = if (resumed) have else 0L
                        val len = c.contentLengthLong
                        total = if (len > 0) start + len else r.size
                        RandomAccessFile(part, "rw").use { out ->
                            out.seek(start)
                            var done = start
                            val buf = ByteArray(256 * 1024) // write in 256 KB chunks
                            c.inputStream.use { input ->
                                while (isActive) {
                                    val n = input.read(buf); if (n < 0) break
                                    out.write(buf, 0, n); done += n
                                    val now = System.currentTimeMillis()
                                    if (now - lastTick >= 400) {
                                        val bps = (done - lastBytes) * 1000 / (now - lastTick).coerceAtLeast(1)
                                        withContext(Dispatchers.Main) {
                                            downloaded = done; speed = if (speed == 0L) bps else (speed * 3 + bps) / 4
                                            progress = if (total > 0) (done.toFloat() / total).coerceIn(0f, 1f) else 0f
                                        }
                                        lastTick = now; lastBytes = done
                                    }
                                }
                            }
                        }
                        break
                    } catch (e: IOException) {
                        if (!isActive) return@withContext
                        attempt++
                        if (attempt >= 3) throw e
                        Thread.sleep(1500L * attempt)
                    } finally { c.disconnect() }
                }
            }
            if (!kotlinx.coroutines.currentCoroutineContext().isActive) return
            downloaded = part.length(); progress = 1f; speed = 0
            state = UpdateState.Verifying
            val ok = withContext(Dispatchers.IO) { r.sha256.isBlank() || sha256(part).equals(r.sha256, ignoreCase = true) }
            if (!ok) { part.delete(); downloaded = 0; progress = 0f; fail("The download didn't match its checksum, so it wasn't installed. Try again."); return }
            part.renameTo(apkFile(r))
            state = UpdateState.Ready
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: IOException) {
            // Offline or the connection dropped: keep what we have and resume when the phone is back online.
            downloaded = part.length(); speed = 0
            state = UpdateState.WaitingForNetwork
            watchNetwork()
        } catch (e: Exception) {
            fail(e.message ?: "Update failed")
        }
    }

    /** Set while Android's "Install unknown apps" page is open, so coming back carries on with the install. */
    private var resumeInstall = false

    /** Called when Vastra comes back to the front. */
    fun onResume() {
        if (!resumeInstall || !ctx.packageManager.canRequestPackageInstalls()) return
        resumeInstall = false
        available?.takeIf { apkFile(it).exists() }?.let { install(it) }
    }

    private fun install(r: Release) {
        if (!ctx.packageManager.canRequestPackageInstalls()) {
            resumeInstall = true
            status = "Allow Vastra to install updates. It carries on by itself when you come back."
            ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        state = UpdateState.Installing
        status = null
        prefs.edit().putString("installing", r.name).apply()
        scope.launch {
            try {
                withContext(Dispatchers.IO) { installApk(apkFile(r)) }
            } catch (e: Exception) { fail(e.message ?: "Couldn't install the update") }
        }
    }

    /** From [UpdateReceiver]: Android finished (or refused) the install. Success restarts Vastra on the new version. */
    fun onInstallResult(status: Int, message: String?) {
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> state = UpdateState.Ready // Android shows its confirm screen
            PackageInstaller.STATUS_SUCCESS -> {}
            else -> {
                prefs.edit().remove("installing").apply() // nothing was installed, so no "updated" note later
                fail(if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "Update cancelled" else message?.let { "Couldn't install: $it" } ?: "Couldn't install the update")
            }
        }
    }

    private fun fail(msg: String) {
        status = msg
        state = if (available?.let { apkFile(it).exists() } == true) UpdateState.Ready else UpdateState.Failed
    }

    private fun watchNetwork() {
        if (netCallback != null) return
        val cm = ctx.getSystemService(ConnectivityManager::class.java) ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch { if (state == UpdateState.WaitingForNetwork) { stopWatchingNetwork(); start() } }
            }
        }
        netCallback = cb
        runCatching { cm.registerDefaultNetworkCallback(cb) }
    }

    private fun stopWatchingNetwork() {
        val cb = netCallback ?: return
        netCallback = null
        runCatching { ctx.getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(cb) }
    }

    private fun onUnmetered(): Boolean = runCatching {
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }.getOrDefault(false)

    /** Old versions' files are never needed again. */
    private fun cleanOld() {
        val keep = available?.code
        dir.listFiles()?.forEach { f -> if (keep == null || !f.name.contains("-$keep.")) f.delete() }
    }

    private fun sha256(f: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { ins -> val b = ByteArray(256 * 1024); while (true) { val n = ins.read(b); if (n < 0) break; md.update(b, 0, n) } }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun installApk(apk: File) {
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(ctx.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = pi.createSession(params)
        pi.openSession(id).use { s ->
            s.openWrite("vastra.apk", 0, apk.length()).use { o -> apk.inputStream().use { it.copyTo(o) }; s.fsync(o) }
            val intent = Intent(ctx, UpdateReceiver::class.java).setPackage(ctx.packageName)
            val pending = PendingIntent.getBroadcast(ctx, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
            s.commit(pending.intentSender)
        }
    }

    private fun fetch(url: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 10000; c.readTimeout = 10000
        c.setRequestProperty("Cache-Control", "no-cache")
        try {
            if (c.responseCode !in 200..299) throw IllegalStateException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally { c.disconnect() }
    }

    private fun parse(s: String): Release? = runCatching {
        val o = JSONObject(s)
        val url = o.getString("url")
        require(url.startsWith("https://"))
        Release(o.getInt("versionCode"), o.optString("versionName"), url, o.optString("sha256"), o.optString("notes"), o.optLong("size"))
    }.getOrNull()

    companion object {
        const val FEED = "https://vastra.vyomagroup.online/releases/android/latest.json"
        /** Shown everywhere the version is: this release line is a beta. */
        const val CHANNEL = "Beta"
        val versionLabel get() = "${BuildConfig.VERSION_NAME} $CHANNEL"
    }
}

/** Receives PackageInstaller's answer; shows Android's confirm screen when it asks for one. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION")
            val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)
            confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let { context.startActivity(it) }
        }
        runCatching {
            (context.applicationContext as online.vyomagroup.vastra.VastraApp).browser.updater
                .onInstallResult(status, intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE))
        }
    }
}

/**
 * Android closes an app while it replaces it and doesn't let it reopen itself from the background,
 * so after Vastra's own update this posts "Vastra is updated · Tap to open".
 */
class UpdatedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val prefs = context.getSharedPreferences("vastra.update", Context.MODE_PRIVATE)
        val flagged = prefs.getString("installing", null)
        prefs.edit().remove("installing").apply()
        // Vastra installed this itself (not a USB or store install): Android records Vastra as the installer.
        val selfInstalled = Build.VERSION.SDK_INT >= 30 && runCatching {
            context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName == context.packageName
        }.getOrDefault(false)
        if (flagged == null && !selfInstalled) return
        val version = online.vyomagroup.vastra.BuildConfig.VERSION_NAME
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) return
        val nm = context.getSystemService(android.app.NotificationManager::class.java) ?: return
        val ch = "vastra.updated"
        if (nm.getNotificationChannel(ch) == null) nm.createNotificationChannel(android.app.NotificationChannel(ch, "Updates", android.app.NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(context, 7, Intent(context, online.vyomagroup.vastra.MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = android.app.Notification.Builder(context, ch)
            .setSmallIcon(online.vyomagroup.vastra.R.drawable.ic_note_update)
            .setContentTitle("Vastra is updated to $version")
            .setContentText("Tap to open. Your tabs are right where you left them.")
            .setContentIntent(open).setAutoCancel(true)
            .build()
        runCatching { nm.notify(7, n) }
    }
}
