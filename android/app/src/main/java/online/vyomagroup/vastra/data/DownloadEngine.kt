package online.vyomagroup.vastra.data

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.provider.MediaStore
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoWebExecutor
import org.mozilla.geckoview.WebRequest
import org.mozilla.geckoview.WebResponse
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import kotlin.coroutines.resume

enum class DlState { Running, Paused, Waiting, Done, Failed }

/** One download. Progress fields are Compose state, so the Downloads screen updates live. */
class DlTask(
    val id: Long, val url: String, val name: String, val mime: String, val private: Boolean, val at: Long,
    var uri: String?, total: Long, done: Long, state: DlState, var resumable: Boolean,
) {
    var total by mutableLongStateOf(total)
    var done by mutableLongStateOf(done)
    var state by mutableStateOf(state)
    var speed by mutableLongStateOf(0L)
    var error by mutableStateOf<String?>(null)
    val progress get() = if (total > 0) (done.toFloat() / total).coerceIn(0f, 1f) else 0f
    val active get() = state == DlState.Running || state == DlState.Waiting
}

/**
 * Vastra's own downloads.
 *
 * The first bytes come straight from the page's own response (so files behind a sign-in work). Pausing stops the
 * stream; resuming asks again with an HTTP Range, through Gecko's network stack, so the site's cookies still apply.
 * If the connection drops, the download waits and carries on when the phone is back online. Files are written
 * straight into Download/ through MediaStore (hidden until finished), with a progress notification while running.
 */
class DownloadEngine(private val ctx: Context, private val runtime: () -> GeckoRuntime) {
    val tasks = mutableStateListOf<DlTask>()
    /** Called on the main thread when a download finishes or fails, for the in-app toast. */
    var onFinished: ((DlTask) -> Unit)? = null

    private val prefs = ctx.getSharedPreferences("vastra.dl", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val jobs = HashMap<Long, Job>()
    private val executor by lazy { GeckoWebExecutor(runtime()) }
    private var netCallback: ConnectivityManager.NetworkCallback? = null

    init {
        load()
        // Anything that was running when Vastra closed is paused now; it resumes when you tap it (or when online).
        tasks.filter { it.state == DlState.Running }.forEach { it.state = if (it.resumable) DlState.Paused else DlState.Failed }
    }

    val running get() = tasks.count { it.active }

    /** Starts a download from the response Gecko handed us. */
    fun start(r: WebResponse, name: String, mime: String, private: Boolean) {
        val len = header(r, "Content-Length")?.toLongOrNull() ?: -1L
        val ranges = header(r, "Accept-Ranges")?.contains("bytes", true) == true
        val t = DlTask(System.currentTimeMillis(), r.uri, name, mime, private, System.currentTimeMillis(), null, len, 0, DlState.Running, ranges && len > 0)
        val uri = createFile(name, mime) ?: run { runCatching { r.body?.close() }; t.state = DlState.Failed; t.error = "Couldn't create the file"; tasks.add(0, t); save(); return }
        t.uri = uri.toString()
        tasks.add(0, t); save()
        val body = r.body ?: run { fail(t, "The site sent no file"); return }
        launch(t) { pump(t, body, append = false) }
    }

    fun pause(t: DlTask) {
        if (!t.active) return
        jobs.remove(t.id)?.cancel()
        t.state = DlState.Paused; t.speed = 0; save(); updateService()
    }

    fun resume(t: DlTask) {
        if (t.state == DlState.Running || t.state == DlState.Done) return
        t.error = null
        launch(t) { refetch(t) }
    }

    fun cancel(t: DlTask) {
        jobs.remove(t.id)?.cancel()
        t.uri?.let { u -> runCatching { ctx.contentResolver.delete(Uri.parse(u), null, null) } }
        tasks.remove(t); save(); updateService()
    }

    /** Removes from the list; [deleteFile] also deletes the downloaded file. */
    fun remove(t: DlTask, deleteFile: Boolean) {
        jobs.remove(t.id)?.cancel()
        if (deleteFile || t.state != DlState.Done) t.uri?.let { u -> runCatching { ctx.contentResolver.delete(Uri.parse(u), null, null) } }
        tasks.remove(t); save(); updateService()
    }

    private fun launch(t: DlTask, block: suspend () -> Unit) {
        jobs.remove(t.id)?.cancel()
        t.state = DlState.Running
        updateService()
        jobs[t.id] = scope.launch {
            try { block() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: IOException) {
                // Connection dropped or offline: keep what we have and wait for the network.
                if (t.resumable) { t.state = DlState.Waiting; t.speed = 0; save(); watchNetwork() } else fail(t, "The connection dropped. Tap Retry.")
            } catch (e: Exception) { fail(t, e.message ?: "Download failed") }
            finally { if (jobs[t.id]?.isActive != true) jobs.remove(t.id); updateService() }
        }
    }

    /** Asks for the rest of the file (Range), through Gecko so the site's cookies are sent. */
    private suspend fun refetch(t: DlTask) {
        val req = WebRequest.Builder(t.url).apply { if (t.done > 0 && t.resumable) header("Range", "bytes=${t.done}-") }.build()
        val res = suspendCancellableCoroutine<WebResponse?> { c ->
            executor.fetch(req, if (t.private) GeckoWebExecutor.FETCH_FLAGS_PRIVATE else GeckoWebExecutor.FETCH_FLAGS_NONE)
                .accept({ c.resume(it) }, { c.resume(null) })
        } ?: throw IOException("offline")
        val body = res.body ?: throw IOException("no body")
        when (res.statusCode) {
            206 -> pump(t, body, append = true)
            in 200..299 -> { t.done = 0; t.total = header(res, "Content-Length")?.toLongOrNull() ?: t.total; pump(t, body, append = false) }
            416 -> { runCatching { body.close() }; finish(t) }
            else -> { runCatching { body.close() }; throw IllegalStateException("The site answered ${res.statusCode}") }
        }
    }

    private suspend fun pump(t: DlTask, input: InputStream, append: Boolean) {
        val uri = Uri.parse(t.uri ?: throw IllegalStateException("No file"))
        withContext(Dispatchers.IO) {
            ctx.contentResolver.openFileDescriptor(uri, "rw")?.use { pfd ->
                FileOutputStream(pfd.fileDescriptor).channel.use { ch ->
                    if (append) ch.position(t.done) else { ch.truncate(0); ch.position(0) }
                    val buf = java.nio.ByteBuffer.allocate(256 * 1024)
                    var done = if (append) t.done else 0L
                    var lastTick = System.currentTimeMillis(); var lastBytes = done
                    input.use { ins ->
                        val arr = buf.array()
                        while (currentCoroutineContext().isActive) {
                            val n = ins.read(arr); if (n < 0) break
                            buf.clear(); buf.limit(n); while (buf.hasRemaining()) ch.write(buf)
                            done += n
                            val now = System.currentTimeMillis()
                            if (now - lastTick >= 400) {
                                val bps = (done - lastBytes) * 1000 / (now - lastTick).coerceAtLeast(1)
                                val d = done
                                withContext(Dispatchers.Main) { t.done = d; t.speed = if (t.speed == 0L) bps else (t.speed * 3 + bps) / 4 }
                                lastTick = now; lastBytes = done
                            }
                        }
                    }
                    withContext(Dispatchers.Main) { t.done = done }
                }
            } ?: throw IllegalStateException("Couldn't open the file")
        }
        if (!currentCoroutineContext().isActive) return
        if (t.total > 0 && t.done < t.total) throw IOException("incomplete")
        finish(t)
    }

    private fun finish(t: DlTask) {
        t.uri?.let { u -> runCatching { ctx.contentResolver.update(Uri.parse(u), ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null) } }
        if (t.total <= 0) t.total = t.done
        t.state = DlState.Done; t.speed = 0; save()
        onFinished?.invoke(t)
    }

    private fun fail(t: DlTask, msg: String) {
        t.state = DlState.Failed; t.error = msg; t.speed = 0; save()
        onFinished?.invoke(t)
    }

    private fun createFile(name: String, mime: String): Uri? = runCatching {
        ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        })
    }.getOrNull()

    private fun header(r: WebResponse, name: String): String? = r.headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value

    private fun watchNetwork() {
        if (netCallback != null) return
        val cm = ctx.getSystemService(ConnectivityManager::class.java) ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                scope.launch {
                    kotlinx.coroutines.delay(800)
                    tasks.filter { it.state == DlState.Waiting }.forEach { resume(it) }
                    if (tasks.none { it.state == DlState.Waiting }) stopWatching()
                }
            }
        }
        netCallback = cb
        runCatching { cm.registerDefaultNetworkCallback(cb) }
    }

    private fun stopWatching() {
        val cb = netCallback ?: return
        netCallback = null
        runCatching { ctx.getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(cb) }
    }

    private fun updateService() {
        if (tasks.any { it.state == DlState.Running }) DownloadService.ensure(ctx) else DownloadService.stop(ctx)
    }

    private fun save() {
        val a = JSONArray()
        tasks.take(200).forEach { t ->
            if (t.private) return@forEach // private downloads aren't listed after Vastra closes
            a.put(JSONObject().put("id", t.id).put("url", t.url).put("name", t.name).put("mime", t.mime).put("at", t.at).put("uri", t.uri ?: "")
                .put("total", t.total).put("done", t.done).put("state", t.state.name).put("res", t.resumable))
        }
        prefs.edit().putString("tasks", a.toString()).apply()
    }

    private fun load() = runCatching {
        val a = JSONArray(prefs.getString("tasks", "[]"))
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            tasks.add(DlTask(o.getLong("id"), o.getString("url"), o.getString("name"), o.optString("mime", "*/*"), false, o.optLong("at"),
                o.optString("uri").ifBlank { null }, o.optLong("total", -1), o.optLong("done"), runCatching { DlState.valueOf(o.getString("state")) }.getOrDefault(DlState.Failed), o.optBoolean("res")))
        }
    }
}

/** Keeps downloads going with Vastra in the background, with a quiet progress notification. */
class DownloadService : Service() {
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            val e = runCatching { (application as online.vyomagroup.vastra.VastraApp).browser.downloads }.getOrNull()
            if (e == null || e.tasks.none { it.state == DlState.Running }) { stopSelf(); return }
            getSystemService(NotificationManager::class.java).notify(ID, build(e))
            handler.postDelayed(this, 1000)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val e = runCatching { (application as online.vyomagroup.vastra.VastraApp).browser.downloads }.getOrNull() ?: run { stopSelf(); return START_NOT_STICKY }
        val n = build(e)
        runCatching {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(ID, n)
        }.onFailure { stopSelf(); return START_NOT_STICKY }
        handler.removeCallbacks(tick); handler.post(tick)
        return START_NOT_STICKY
    }

    override fun onDestroy() { handler.removeCallbacks(tick); super.onDestroy() }

    private fun build(e: DownloadEngine): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CH) == null) nm.createNotificationChannel(NotificationChannel(CH, "Downloads", NotificationManager.IMPORTANCE_LOW))
        val running = e.tasks.filter { it.state == DlState.Running }
        val total = running.sumOf { it.total.coerceAtLeast(0) }; val done = running.sumOf { it.done }
        val pct = if (total > 0) (done * 100 / total).toInt() else 0
        val open = PendingIntent.getActivity(this, 0, Intent(this, online.vyomagroup.vastra.MainActivity::class.java).setAction(online.vyomagroup.vastra.ACTION_DOWNLOADS), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return Notification.Builder(this, CH)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(if (running.size == 1) running[0].name else "Downloading ${running.size} files")
            .setContentText(if (total > 0) "$pct%" else "Downloading…")
            .setProgress(100, pct, total <= 0)
            .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open)
            .build()
    }

    companion object {
        private const val ID = 78
        private const val CH = "downloads"
        fun ensure(ctx: Context) { runCatching { ctx.startForegroundService(Intent(ctx, DownloadService::class.java)) } }
        fun stop(ctx: Context) { runCatching { ctx.stopService(Intent(ctx, DownloadService::class.java)) } }
    }
}
