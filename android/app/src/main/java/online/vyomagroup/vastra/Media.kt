package online.vyomagroup.vastra

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.provider.MediaStore
import online.vyomagroup.vastra.browser.Browser
import java.io.InputStream

/**
 * Keeps a page's audio or video playing with the screen off or Vastra in the
 * background, and puts play/pause/skip in the notification and on the lock
 * screen. Driven by GeckoView's media session for the playing tab.
 */
class MediaService : Service() {
    private var session: MediaSession? = null
    private val browser get() = (application as VastraApp).browser

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Playing media", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Controls for audio and video playing in Vastra"; setShowBadge(false)
        })
        session = MediaSession(this, "Vastra").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { browser.media?.session?.play() }
                override fun onPause() { browser.media?.session?.pause() }
                override fun onStop() { browser.media?.session?.pause(); stopSelf() }
                override fun onSkipToNext() { browser.media?.session?.nextTrack() }
                override fun onSkipToPrevious() { browser.media?.session?.previousTrack() }
                override fun onSeekTo(pos: Long) { browser.media?.session?.seekTo(pos / 1000.0, true) }
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACT_PLAY -> browser.media?.session?.play()
            ACT_PAUSE -> browser.media?.session?.pause()
            ACT_NEXT -> browser.media?.session?.nextTrack()
            ACT_PREV -> browser.media?.session?.previousTrack()
            ACT_STOP -> { browser.media?.session?.pause(); stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); return START_NOT_STICKY }
        }
        val n = build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        else startForeground(NOTE_ID, n)
        return START_NOT_STICKY
    }

    private fun pi(action: String, code: Int) = PendingIntent.getService(this, code, Intent(this, MediaService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun build(): Notification {
        val m = browser.media
        val playing = m?.playing == true
        val s = session!!
        s.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, m?.title ?: "Playing in Vastra")
            .putString(MediaMetadata.METADATA_KEY_ARTIST, m?.artist ?: m?.host ?: "")
            .apply { m?.artwork?.let { putBitmap(MediaMetadata.METADATA_KEY_ART, it) } }
            .build())
        s.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_STOP)
            .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build())
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_note_play)
            .setContentTitle(m?.title ?: "Playing in Vastra")
            .setContentText(m?.artist?.ifBlank { null } ?: m?.host ?: "")
            .setLargeIcon(m?.artwork)
            .setContentIntent(open)
            .setDeleteIntent(pi(ACT_STOP, 5))
            .setOngoing(playing)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, R.drawable.ic_note_prev), "Previous", pi(ACT_PREV, 1)).build())
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, if (playing) R.drawable.ic_note_pause else R.drawable.ic_note_play), if (playing) "Pause" else "Play", pi(if (playing) ACT_PAUSE else ACT_PLAY, 2)).build())
            .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, R.drawable.ic_note_next), "Next", pi(ACT_NEXT, 3)).build())
            .setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(0, 1, 2))
            .build()
    }

    override fun onDestroy() { session?.release(); session = null; super.onDestroy() }

    companion object {
        const val CHANNEL = "media"
        const val NOTE_ID = 77
        const val ACT_PLAY = "play"; const val ACT_PAUSE = "pause"; const val ACT_NEXT = "next"; const val ACT_PREV = "prev"; const val ACT_STOP = "stop"
        const val ACT_REFRESH = "refresh"

        /** Starts or refreshes the notification. Call while Vastra is in front (Android's rule for media services). */
        fun update(ctx: Context) {
            runCatching { ctx.startForegroundService(Intent(ctx, MediaService::class.java).setAction(ACT_REFRESH)) }
        }
        fun stop(ctx: Context) { runCatching { ctx.stopService(Intent(ctx, MediaService::class.java)) } }
    }
}

/** Saving files the user asked for into the phone's shared Downloads / Pictures folders. */
object Saver {
    fun savePdf(ctx: Context, name: String, input: InputStream): Uri? = save(ctx, "$name.pdf", "application/pdf", MediaStore.Downloads.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_DOWNLOADS + "/Vastra") { out -> input.use { it.copyTo(out) } }

    fun saveImage(ctx: Context, name: String, bmp: Bitmap): Uri? = save(ctx, "$name.jpg", "image/jpeg", MediaStore.Images.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_PICTURES + "/Vastra") { out -> bmp.compress(Bitmap.CompressFormat.JPEG, 92, out) }

    /** A picture from a page, as it came (PNG, GIF, WebP…), into Pictures/Vastra. */
    fun saveBytes(ctx: Context, file: String, mime: String, bytes: ByteArray): Uri? = save(ctx, file, mime, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_PICTURES + "/Vastra") { it.write(bytes) }

    /** A text file (e.g. exported bookmarks) into Downloads/Vastra. */
    fun saveText(ctx: Context, file: String, mime: String, text: String): Uri? = save(ctx, file, mime, MediaStore.Downloads.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_DOWNLOADS + "/Vastra") { it.write(text.toByteArray()) }

    private fun save(ctx: Context, file: String, mime: String, collection: Uri, dir: String, write: (java.io.OutputStream) -> Unit): Uri? = runCatching {
        val cr = ctx.contentResolver
        val v = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, file)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, dir)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = cr.insert(collection, v) ?: return null
        cr.openOutputStream(uri)?.use(write)
        cr.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        uri
    }.getOrNull()

    fun safeName(title: String): String = title.replace(Regex("[\\\\/:*?\"<>|\\n\\r]"), " ").trim().take(60).ifBlank { "Vastra page" }

    /** Draws captured screen slices into one tall image. */
    fun stitch(slices: List<Pair<Bitmap, Int>>, width: Int, totalHeight: Int): Bitmap {
        val out = Bitmap.createBitmap(width, totalHeight.coerceAtLeast(1), Bitmap.Config.RGB_565)
        val c = Canvas(out)
        c.drawColor(android.graphics.Color.WHITE)
        slices.forEach { (b, top) ->
            val scaled = if (b.width == width) b else Bitmap.createScaledBitmap(b, width, b.height * width / b.width.coerceAtLeast(1), true)
            c.drawBitmap(scaled, 0f, top.toFloat(), null)
        }
        return out
    }
}

@Suppress("unused") private fun keep(b: Browser) = b
