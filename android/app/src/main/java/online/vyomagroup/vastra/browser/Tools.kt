package online.vyomagroup.vastra.browser

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.data.WebApp
import org.mozilla.geckoview.GeckoWebExecutor
import org.mozilla.geckoview.WebRequest
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.security.MessageDigest
import kotlin.coroutines.resume

// ====================================================================== images on pages

/** Downloads a picture from the page (with the page's cookies, privately in private tabs). */
suspend fun Browser.fetchImage(url: String, private: Boolean): Pair<ByteArray, String>? {
    if (url.startsWith("data:")) return withContext(Dispatchers.Default) {
        runCatching {
            val head = url.substringBefore(',')
            val mime = head.removePrefix("data:").substringBefore(';').ifBlank { "image/png" }
            val body = url.substringAfter(',')
            (if (head.contains(";base64")) Base64.decode(body, Base64.DEFAULT) else Uri.decode(body).toByteArray()) to mime
        }.getOrNull()
    }
    if (!url.startsWith("http")) return null
    val res: WebResponse = suspendCancellableCoroutine { cont ->
        runCatching {
            webExecutor.fetch(WebRequest.Builder(url).build(), if (private) GeckoWebExecutor.FETCH_FLAGS_PRIVATE else GeckoWebExecutor.FETCH_FLAGS_NONE)
                .accept({ r -> if (cont.isActive) cont.resume(r) }, { if (cont.isActive) cont.resume(null) })
        }.onFailure { if (cont.isActive) cont.resume(null) }
    } ?: return null
    return withContext(Dispatchers.IO) {
        runCatching {
            val mime = res.headers.entries.firstOrNull { it.key.equals("Content-Type", true) }?.value?.substringBefore(';')?.trim()?.ifBlank { null } ?: "image/jpeg"
            val bytes = res.body?.use { input ->
                val out = java.io.ByteArrayOutputStream(); val buf = ByteArray(32 * 1024)
                while (true) { val n = input.read(buf); if (n < 0) break; out.write(buf, 0, n); if (out.size() > 20_000_000) return@runCatching null }
                out.toByteArray()
            } ?: return@runCatching null
            if (res.statusCode !in 200..299 || bytes.isEmpty()) null else bytes to mime
        }.getOrNull()
    }
}

private fun extFor(mime: String) = when (mime) { "image/png" -> "png"; "image/gif" -> "gif"; "image/webp" -> "webp"; "image/svg+xml" -> "svg"; "image/avif" -> "avif"; else -> "jpg" }

/** Writes bytes to Vastra's share folder and returns a content:// address other apps can read. */
fun shareableUri(ctx: Context, bytes: ByteArray, name: String): Uri {
    val dir = File(ctx.cacheDir, "shared").apply { mkdirs() }
    dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3_600_000L }?.forEach { it.delete() }
    val f = File(dir, name); f.writeBytes(bytes)
    return FileProvider.getUriForFile(ctx, ctx.packageName + ".files", f)
}

object ImageTools {
    fun lensUrl(src: String) = "https://lens.google.com/uploadbyurl?url=" + Uri.encode(src)

    fun copy(ctx: Context, bytes: ByteArray, mime: String) {
        val uri = shareableUri(ctx, bytes, "image." + extFor(mime))
        val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newUri(ctx.contentResolver, "Image", uri))
    }

    fun share(ctx: Context, bytes: ByteArray, mime: String) {
        val uri = shareableUri(ctx, bytes, "image." + extFor(mime))
        ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share image").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun save(ctx: Context, bytes: ByteArray, mime: String, name: String): Uri? =
        online.vyomagroup.vastra.Saver.saveBytes(ctx, online.vyomagroup.vastra.Saver.safeName(name) + "." + extFor(mime), mime, bytes)

    /** Small JPEG for an AI model: long side 1024 px. */
    fun forHelix(bytes: ByteArray): String? = runCatching {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
        var s = 1; while (maxOf(o.outWidth, o.outHeight) / (s * 2) >= 1024) s *= 2
        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = s }) ?: return null
        val scale = 1024f / maxOf(bmp.width, bmp.height)
        val fit = if (scale < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true) else bmp
        val out = java.io.ByteArrayOutputStream(); fit.compress(Bitmap.CompressFormat.JPEG, 82, out)
        Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }.getOrNull()
}

// ============================================================================== QR codes

object Qr {
    /** A QR code for [text], dark modules in [ink] on [paper], with a quiet border. */
    fun bitmap(text: String, size: Int = 720, ink: Int = 0xFF1A1A18.toInt(), paper: Int = 0xFFFFFFFF.toInt()): Bitmap? = runCatching {
        val hints = mapOf(com.google.zxing.EncodeHintType.MARGIN to 2, com.google.zxing.EncodeHintType.ERROR_CORRECTION to com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M, com.google.zxing.EncodeHintType.CHARACTER_SET to "UTF-8")
        val m = com.google.zxing.qrcode.QRCodeWriter().encode(text, com.google.zxing.BarcodeFormat.QR_CODE, size, size, hints)
        val px = IntArray(m.width * m.height)
        for (y in 0 until m.height) for (x in 0 until m.width) px[y * m.width + x] = if (m.get(x, y)) ink else paper
        Bitmap.createBitmap(px, m.width, m.height, Bitmap.Config.ARGB_8888)
    }.getOrNull()

    /** A shareable card: the code, the page title and the address under it. */
    fun card(text: String, title: String, host: String): Bitmap? {
        val code = bitmap(text, 900) ?: return null
        val w = 1080; val h = 1320
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val cv = Canvas(out)
        cv.drawColor(0xFFF7F3EC.toInt())
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = 0xFFFFFFFF.toInt(); cv.drawRoundRect(RectF(60f, 60f, w - 60f, 1020f), 48f, 48f, p)
        cv.drawBitmap(code, null, RectF(110f, 90f, w - 110f, 990f), null)
        p.color = 0xFF1A1A18.toInt(); p.textSize = 52f; p.typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
        val t = TextUtilsCompat.ellipsize(title.ifBlank { host }, p, w - 160f)
        cv.drawText(t, (w - p.measureText(t)) / 2f, 1120f, p)
        p.color = 0xFF6B655C.toInt(); p.textSize = 38f; p.typeface = Typeface.DEFAULT
        cv.drawText(host, (w - p.measureText(host)) / 2f, 1180f, p)
        p.color = 0xFFE8622A.toInt(); p.textSize = 30f
        val brand = "Shared from Vastra"
        cv.drawText(brand, (w - p.measureText(brand)) / 2f, 1260f, p)
        return out
    }

    fun png(b: Bitmap): ByteArray = java.io.ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
}

private object TextUtilsCompat {
    fun ellipsize(s: String, p: Paint, max: Float): String {
        if (p.measureText(s) <= max) return s
        var e = s
        while (e.isNotEmpty() && p.measureText("$e…") > max) e = e.dropLast(1)
        return "$e…"
    }
}

// ============================================================================ site apps

/** optString turns JSON null into the text "null"; manifests are full of nulls. */
internal fun org.json.JSONObject.str(k: String): String = if (!has(k) || isNull(k)) "" else optString(k).let { if (it == "null") "" else it }

/** "Install app": a site on your Home screen with its own icon, opening full-screen in its own window. */
object WebApps {
    const val ACTION = "online.vyomagroup.vastra.WEBAPP"

    class Info(val name: String, val startUrl: String, val color: Int, val background: Int, val icons: List<Pair<String, Boolean>>, val fromManifest: Boolean)

    fun parseColor(s: String?): Int {
        val v = s?.trim()?.lowercase() ?: return 0
        return runCatching {
            when {
                v.startsWith("#") && v.length == 4 -> android.graphics.Color.parseColor("#" + v.drop(1).map { "$it$it" }.joinToString(""))
                // Gecko hands manifest colours over as #AARRGGBB, which Android reads as-is.
                v.startsWith("#") -> android.graphics.Color.parseColor(v)
                v.startsWith("rgb") -> {
                    val n = Regex("[\\d.]+").findAll(v).map { it.value.toFloat() }.toList()
                    android.graphics.Color.rgb(n[0].toInt(), n[1].toInt(), n[2].toInt())
                }
                else -> android.graphics.Color.parseColor(v)
            }
        }.getOrDefault(0)
    }

    /** What to install for this tab: the site's manifest when it has one, else its title and icon. */
    fun info(t: Tab): Info {
        val m = t.manifest
        val base = t.url
        fun abs(u: String) = runCatching { java.net.URL(java.net.URL(base), u).toString() }.getOrDefault(u)
        if (m != null) {
            val icons = ArrayList<Triple<String, Int, Boolean>>()
            m.optJSONArray("icons")?.let { a ->
                for (i in 0 until a.length()) {
                    val o = a.optJSONObject(i) ?: continue
                    val src = o.str("src").ifBlank { null } ?: continue
                    val sizes = o.str("sizes")
                    val size = if (sizes.contains("any")) 512 else Regex("(\\d+)x\\d+").findAll(sizes).maxOfOrNull { it.groupValues[1].toInt() } ?: 0
                    val purpose = o.str("purpose").ifBlank { "any" }
                    if (o.str("type").contains("svg")) continue
                    icons.add(Triple(abs(src), size, purpose.contains("maskable")))
                }
            }
            // A big maskable icon looks native on every launcher; otherwise the biggest normal one.
            val sorted = icons.sortedWith(compareByDescending<Triple<String, Int, Boolean>> { it.third && it.second >= 144 }.thenByDescending { it.second })
            val name = m.str("short_name").ifBlank { m.str("name") }.ifBlank { niceTitle(t) }
            val start = m.str("start_url").ifBlank { t.url }.let { abs(it) }
            return Info(name.take(30), if (Store.hostOf(start) == t.host) start else t.url, parseColor(m.str("theme_color")), parseColor(m.str("background_color")),
                sorted.map { it.first to it.third }, true)
        }
        return Info(niceTitle(t), "https://${Uri.parse(t.url).host}/", 0, 0, emptyList(), false)
    }

    fun niceTitle(t: Tab): String {
        val parts = t.title.split(" - ", " | ", " · ", " — ", " – ").map { it.trim() }.filter { it.isNotEmpty() }
        return (parts.lastOrNull()?.takeIf { parts.size > 1 && it.length in 2..24 } ?: parts.firstOrNull()?.takeIf { it.length in 2..24 } ?: Store.prettyHost(t.host)).take(30)
    }

    /** Best icon we can get: manifest icon, else the site's own touch icon. Second value: already shaped for launchers. */
    suspend fun icon(b: Browser, info: Info, host: String): Pair<Bitmap?, Boolean> = withContext(Dispatchers.IO) {
        for ((url, maskable) in info.icons.take(3)) {
            val bytes = online.vyomagroup.vastra.data.Http.bytes(url, 8000, 2_000_000) ?: continue
            val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: continue
            if (bmp.width >= 48) return@withContext bmp to maskable
        }
        b.images.icon(host) to false
    }

    /** A 108 dp adaptive launcher icon (432 px), so it sits right in every launcher's shape. */
    fun launcherIcon(icon: Bitmap?, maskable: Boolean, name: String, background: Int): Bitmap {
        val s = 432
        val out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val cv = Canvas(out)
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        if (icon != null && maskable) { cv.drawBitmap(icon, null, RectF(0f, 0f, s.toFloat(), s.toFloat()), p); return out }
        cv.drawColor(if (background != 0 && android.graphics.Color.alpha(background) > 200) background else 0xFFFFFFFF.toInt())
        if (icon != null) {
            val box = s * 0.52f; val o = (s - box) / 2f
            cv.drawBitmap(icon, null, RectF(o, o, o + box, o + box), p)
        } else {
            cv.drawColor(0xFFFBE7DC.toInt())
            p.color = 0xFFE8622A.toInt(); p.textSize = s * 0.36f; p.typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
            val l = name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "V"
            val fm = p.fontMetrics
            cv.drawText(l, (s - p.measureText(l)) / 2f, s / 2f - (fm.ascent + fm.descent) / 2f, p)
        }
        return out
    }

    fun idFor(url: String): String = "web-" + MessageDigest.getInstance("SHA-1").digest((Uri.parse(url).host + Uri.parse(url).path.orEmpty()).toByteArray()).take(6).joinToString("") { "%02x".format(it) }

    fun iconFile(ctx: Context, id: String) = File(File(ctx.filesDir, "webapps").apply { mkdirs() }, "$id.png")

    fun launchIntent(ctx: Context, id: String, name: String, url: String, color: Int): Intent =
        Intent(ctx, online.vyomagroup.vastra.WebAppActivity::class.java).setAction(ACTION).setData(Uri.parse(url))
            .putExtra("id", id).putExtra("name", name).putExtra("color", color)

    /** Asks the launcher to pin it. Returns false if this launcher can't add apps. */
    fun install(ctx: Context, b: Browser, name: String, url: String, launcher: Bitmap, small: Bitmap?, color: Int): Boolean {
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(ctx)) return false
        val id = idFor(url)
        runCatching { iconFile(ctx, id).outputStream().use { (small ?: launcher).compress(Bitmap.CompressFormat.PNG, 100, it) } }
        val info = ShortcutInfoCompat.Builder(ctx, id)
            .setShortLabel(name.take(24)).setLongLabel(name)
            .setIcon(IconCompat.createWithAdaptiveBitmap(launcher))
            .setIntent(launchIntent(ctx, id, name, url, color))
            .build()
        // Installing a site again after removing it: Android keeps the old shortcut disabled until it's re-enabled.
        runCatching { ShortcutManagerCompat.enableShortcuts(ctx, listOf(info)) }
        val ok = runCatching { ShortcutManagerCompat.requestPinShortcut(ctx, info, null) }.getOrDefault(false)
        if (ok) b.store.addWebApp(WebApp(id, name, url, color, System.currentTimeMillis()))
        return ok
    }

    /** Site apps that are really on the Home screen (the launcher may have refused or the user removed one). */
    fun pinnedIds(ctx: Context): Set<String> = runCatching {
        ShortcutManagerCompat.getShortcuts(ctx, ShortcutManagerCompat.FLAG_MATCH_PINNED).filter { it.isEnabled }.map { it.id }.toSet()
    }.getOrDefault(emptySet())

    fun uninstall(ctx: Context, b: Browser, a: WebApp) {
        runCatching { ShortcutManagerCompat.disableShortcuts(ctx, listOf(a.id), "${a.name} was removed in Vastra") }
        iconFile(ctx, a.id).delete()
        b.store.removeWebApp(a.id)
    }
}
