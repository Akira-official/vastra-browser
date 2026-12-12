package online.vyomagroup.vastra.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Xml
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.Locale

/** Plain HTTPS GET with no cookies and a browser-like user agent. Nothing identifies the user. */
internal object Http {
    private const val UA = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36"
    fun bytes(url: String, timeout: Int = 8000, max: Int = 3_000_000): ByteArray? = runCatching {
        val c = URL(url).openConnection() as HttpURLConnection
        c.instanceFollowRedirects = true; c.connectTimeout = timeout; c.readTimeout = timeout
        c.setRequestProperty("User-Agent", UA)
        c.setRequestProperty("Accept-Language", Locale.getDefault().toLanguageTag() + ",en;q=0.8")
        try {
            if (c.responseCode !in 200..299) return null
            c.inputStream.use { ins ->
                val out = java.io.ByteArrayOutputStream(); val b = ByteArray(16384)
                while (out.size() < max) { val r = ins.read(b); if (r < 0) break; out.write(b, 0, r) }
                out.toByteArray()
            }
        } finally { c.disconnect() }
    }.getOrNull()
    fun text(url: String, timeout: Int = 8000) = bytes(url, timeout)?.toString(Charsets.UTF_8)
}

// ===================================================================== search suggestions

/** Live suggestions from the chosen search engine, like Chrome's address bar. Off in private tabs. */
object Suggest {
    suspend fun fetch(engine: Engine, q: String): List<String> = withContext(Dispatchers.IO) {
        if (q.isBlank() || q.length > 120) return@withContext emptyList()
        val e = URLEncoder.encode(q, "UTF-8")
        val url = when (engine) {
            Engine.Google, Engine.Startpage -> "https://suggestqueries.google.com/complete/search?client=firefox&q=$e"
            Engine.DuckDuckGo -> "https://duckduckgo.com/ac/?type=list&q=$e"
            Engine.Bing -> "https://api.bing.com/osjson.aspx?query=$e"
            Engine.Brave -> "https://search.brave.com/api/suggest?q=$e"
        }
        val body = Http.text(url, 3500) ?: return@withContext emptyList()
        runCatching {
            val a = JSONArray(body).getJSONArray(1)
            (0 until a.length()).map { a.getString(it) }.filter { !it.equals(q, true) }.take(5)
        }.getOrDefault(emptyList())
    }
}

// ===================================================================== news

data class Story(val title: String, val url: String, val source: String, val image: String?, val at: Long, val summary: String)

/**
 * Home's news feed: publishers' own RSS feeds (with pictures), merged newest first.
 * Fetched straight from the publishers with no account or tracking, cached for 20 minutes.
 * India gets Indian publishers first; everyone else gets world desks.
 */
class News(private val ctx: Context) {
    data class Topic(val id: String, val label: String)

    val topics = listOf(
        Topic("top", "Top stories"), Topic("world", "World"), Topic("tech", "Technology"), Topic("business", "Business"),
        Topic("sports", "Sports"), Topic("science", "Science"), Topic("entertainment", "Entertainment"), Topic("health", "Health"),
    )

    private val india = Locale.getDefault().country.equals("IN", true)

    private fun feeds(topic: String): List<Pair<String, String>> = when (topic) {
        "top" -> if (india) listOf(
            "The Hindu" to "https://www.thehindu.com/news/national/feeder/default.rss",
            "NDTV" to "https://feeds.feedburner.com/ndtvnews-top-stories",
            "Times of India" to "https://timesofindia.indiatimes.com/rssfeedstopstories.cms",
            "BBC" to "https://feeds.bbci.co.uk/news/world/rss.xml",
        ) else listOf(
            "BBC" to "https://feeds.bbci.co.uk/news/rss.xml",
            "The Guardian" to "https://www.theguardian.com/international/rss",
            "BBC" to "https://feeds.bbci.co.uk/news/world/rss.xml",
        )
        "world" -> listOf(
            "BBC" to "https://feeds.bbci.co.uk/news/world/rss.xml",
            "The Guardian" to "https://www.theguardian.com/world/rss",
            "The Hindu" to "https://www.thehindu.com/news/international/feeder/default.rss",
        )
        "tech" -> listOf(
            "The Verge" to "https://www.theverge.com/rss/index.xml",
            "BBC" to "https://feeds.bbci.co.uk/news/technology/rss.xml",
            "The Guardian" to "https://www.theguardian.com/uk/technology/rss",
            "Gadgets 360" to "https://feeds.feedburner.com/gadgets360-latest",
        ) + if (india) listOf("The Hindu" to "https://www.thehindu.com/sci-tech/technology/feeder/default.rss") else emptyList()
        "business" -> (if (india) listOf("The Hindu" to "https://www.thehindu.com/business/feeder/default.rss") else emptyList()) + listOf(
            "BBC" to "https://feeds.bbci.co.uk/news/business/rss.xml",
            "The Guardian" to "https://www.theguardian.com/uk/business/rss",
        )
        "sports" -> (if (india) listOf("The Hindu" to "https://www.thehindu.com/sport/feeder/default.rss") else emptyList()) + listOf(
            "BBC Sport" to "https://feeds.bbci.co.uk/sport/rss.xml",
            "The Guardian" to "https://www.theguardian.com/uk/sport/rss",
        )
        "science" -> listOf(
            "BBC" to "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
            "The Guardian" to "https://www.theguardian.com/science/rss",
            "The Hindu" to "https://www.thehindu.com/sci-tech/science/feeder/default.rss",
        )
        "entertainment" -> (if (india) listOf("The Hindu" to "https://www.thehindu.com/entertainment/feeder/default.rss") else emptyList()) + listOf(
            "BBC" to "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
        )
        "health" -> listOf("BBC" to "https://feeds.bbci.co.uk/news/health/rss.xml")
        else -> feeds("top")
    }

    var stories by mutableStateOf<List<Story>>(emptyList())
        private set
    var loading by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set
    var topic by mutableStateOf("")
        private set
    private val lock = Mutex()

    private fun cacheFile(t: String) = File(ctx.cacheDir, "news-$t.json")

    /** Shows the cached feed straight away, then refreshes it if it's older than 20 minutes (or [force]). */
    suspend fun load(t: String, force: Boolean = false) = lock.withLock {
        if (t != topic) { topic = t; stories = readCache(t).orEmpty(); failed = false }
        val f = cacheFile(t)
        if (!force && stories.isNotEmpty() && System.currentTimeMillis() - f.lastModified() < 20 * 60_000) return@withLock
        loading = true
        val fresh = withContext(Dispatchers.IO) { fetchAll(feeds(t)) }
        loading = false
        if (fresh.isNotEmpty()) { stories = fresh; failed = false; writeCache(t, fresh) } else if (stories.isEmpty()) failed = true
    }

    private suspend fun fetchAll(list: List<Pair<String, String>>): List<Story> = coroutineScope {
        val all = list.map { (name, url) -> async { runCatching { parse(name, Http.bytes(url, 9000) ?: return@runCatching emptyList()) }.getOrDefault(emptyList()) } }.awaitAll()
        // Interleave sources so one publisher doesn't fill the screen, newest first within the last two days.
        val cutoff = System.currentTimeMillis() - 48 * 3600_000L
        val seen = HashSet<String>()
        all.flatten().filter { it.at == 0L || it.at > cutoff }.sortedByDescending { it.at }
            .filter { seen.add(it.title.lowercase().take(60)) && seen.add(it.url) }
            .let { sorted ->
                // Round-robin across publishers (each newest first), so the feed mixes sources like a front page.
                val bySource = sorted.groupBy { it.source }.values.map { ArrayDeque(it) }
                val out = ArrayList<Story>()
                while (out.size < 60 && bySource.any { it.isNotEmpty() }) bySource.forEach { q -> q.removeFirstOrNull()?.let { out.add(it) } }
                out
            }
    }

    private fun parse(source: String, bytes: ByteArray): List<Story> {
        val out = ArrayList<Story>()
        val x = Xml.newPullParser()
        x.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        x.setInput(bytes.inputStream(), null)
        var inItem = false
        var title = ""; var link = ""; var img: String? = null; var imgW = 0; var date = ""; var desc = ""
        var ev = x.eventType
        while (ev != XmlPullParser.END_DOCUMENT) {
            when (ev) {
                XmlPullParser.START_TAG -> {
                    val n = x.name.lowercase()
                    if (n == "item" || n == "entry") { inItem = true; title = ""; link = ""; img = null; imgW = 0; date = ""; desc = "" }
                    else if (inItem) when (n) {
                        "title" -> title = x.nextText().orEmpty()
                        "link" -> { val href = x.getAttributeValue(null, "href"); link = if (href != null) { if (link.isEmpty() || x.getAttributeValue(null, "rel") == "alternate") href else link } else x.nextText().orEmpty() }
                        "pubdate", "published", "updated", "dc:date" -> if (date.isEmpty()) date = x.nextText().orEmpty()
                        "media:content", "media:thumbnail" -> {
                            val u = x.getAttributeValue(null, "url"); val w = x.getAttributeValue(null, "width")?.toIntOrNull() ?: 1
                            val medium = x.getAttributeValue(null, "medium"); val type = x.getAttributeValue(null, "type")
                            if (u != null && (medium == null || medium == "image") && (type == null || type.startsWith("image")) && w >= imgW) { img = u; imgW = w }
                        }
                        "enclosure" -> { val u = x.getAttributeValue(null, "url"); val type = x.getAttributeValue(null, "type").orEmpty(); if (u != null && img == null && (type.startsWith("image") || type.isEmpty())) img = u }
                        "description", "summary", "content", "content:encoded" -> {
                            val t = runCatching { x.nextText() }.getOrNull().orEmpty()
                            if (img == null) Regex("<img[^>]+src=\"([^\"]+)\"").find(t)?.let { img = it.groupValues[1].replace("&amp;", "&") }
                            if (desc.isEmpty()) desc = t.replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim().take(240)
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    val n = x.name.lowercase()
                    if ((n == "item" || n == "entry") && inItem) {
                        inItem = false
                        val t = clean(title)
                        if (t.isNotBlank() && link.startsWith("http")) out.add(Story(t, link.trim(), source, img?.takeIf { it.startsWith("http") }?.let { upgrade(it) }, parseDate(date), clean(desc)))
                    }
                }
            }
            ev = runCatching { x.next() }.getOrElse { XmlPullParser.END_DOCUMENT }
        }
        return out
    }

    /** Ask BBC/Guardian image CDNs for a sharper picture than the feed's thumbnail. */
    private fun upgrade(u: String) = u.replace("/standard/240/", "/standard/800/").replace("/ace/standard/240/", "/ace/standard/800/").replace("width=140", "width=700")

    private fun clean(s: String) = s.replace(Regex("<[^>]+>"), "").replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&#039;", "'").replace("&apos;", "'")
        .replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ").replace(Regex("\\s+"), " ").trim()

    private fun parseDate(s: String): Long {
        val t = s.trim(); if (t.isEmpty()) return 0L
        val fmts = listOf("EEE, dd MMM yyyy HH:mm:ss Z", "EEE, dd MMM yyyy HH:mm:ss zzz", "EEE, d MMM yyyy HH:mm:ss Z", "yyyy-MM-dd'T'HH:mm:ssXXX", "yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ss'Z'")
        for (f in fmts) runCatching { return java.text.SimpleDateFormat(f, Locale.US).parse(t)!!.time }
        return 0L
    }

    private fun readCache(t: String): List<Story>? = runCatching {
        val a = JSONArray(cacheFile(t).readText())
        (0 until a.length()).map { a.getJSONObject(it).let { o -> Story(o.getString("t"), o.getString("u"), o.getString("s"), o.optString("i").ifBlank { null }, o.optLong("a"), o.optString("d")) } }.distinctBy { it.url }
    }.getOrNull()

    private fun writeCache(t: String, list: List<Story>) = runCatching {
        cacheFile(t).writeText(JSONArray().also { a -> list.forEach { s -> a.put(JSONObject().put("t", s.title).put("u", s.url).put("s", s.source).put("i", s.image ?: "").put("a", s.at).put("d", s.summary)) } }.toString())
    }
}

// ===================================================================== images & site icons

/**
 * Small disk + memory cache for news pictures and site icons. Site icons come from the site itself
 * (apple-touch-icon, then favicon), never from a third-party icon service.
 */
class Images(ctx: Context) {
    private val dir = File(ctx.cacheDir, "img").apply { mkdirs() }
    private val mem = object : android.util.LruCache<String, Bitmap>(24 * 1024 * 1024) { override fun sizeOf(key: String, value: Bitmap) = value.byteCount }
    private val missing = HashSet<String>()

    private fun keyOf(s: String) = MessageDigest.getInstance("SHA-1").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }

    fun cached(key: String): Bitmap? = mem.get(key)

    suspend fun image(url: String, maxW: Int = 900): Bitmap? = load("i:$url", maxW) { Http.bytes(url, 9000, 4_000_000) }

    suspend fun icon(host: String): Bitmap? = load("f:$host", 192) {
        val main = host.removePrefix("m.").removePrefix("en.m.").removePrefix("mobile.")
        listOf(host, "www.$main", main).distinct().flatMap { h -> listOf("https://$h/apple-touch-icon.png", "https://$h/apple-touch-icon-precomposed.png", "https://$h/favicon.ico") }
            .firstNotNullOfOrNull { u -> Http.bytes(u, 5000, 400_000)?.takeIf { b -> decodes(b) } }
    }

    private fun decodes(b: ByteArray): Boolean { val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(b, 0, b.size, o); return o.outWidth >= 16 }

    private suspend fun load(key: String, maxW: Int, fetch: () -> ByteArray?): Bitmap? {
        mem.get(key)?.let { return it }
        if (key in missing) return null
        return withContext(Dispatchers.IO) {
            val f = File(dir, keyOf(key))
            val bytes = if (f.exists() && System.currentTimeMillis() - f.lastModified() < 7 * 86_400_000L) f.readBytes() else fetch()?.also { runCatching { f.writeBytes(it) } }
            val bmp = bytes?.let { decode(it, maxW) }
            if (bmp != null) mem.put(key, bmp) else synchronized(missing) { missing.add(key) }
            bmp
        }
    }

    private fun decode(b: ByteArray, maxW: Int): Bitmap? = runCatching {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        var s = 1; while (o.outWidth / (s * 2) >= maxW) s *= 2
        BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s })
    }.getOrNull()
}
