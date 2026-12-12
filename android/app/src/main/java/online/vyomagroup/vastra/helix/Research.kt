package online.vyomagroup.vastra.helix

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder

/** A page Helix read while researching. [n] is its citation number, [snippet] what the search engine showed. */
data class Source(val n: Int, val title: String, val url: String, val snippet: String, val text: String = "") {
    val host: String get() = runCatching { URL(url).host.removePrefix("www.") }.getOrDefault(url)
}

/**
 * Research mode: search the web (DuckDuckGo, no key or account), read the top pages in parallel,
 * and have the user's own model write one answer with numbered citations.
 * Everything runs from this phone; only the chosen AI provider sees the page text.
 */
object Research {
    private const val UA = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36"

    const val SYSTEM = "You are Helix, the research assistant inside the Vastra browser. " +
        "You are given numbered web sources. Write a clear, well-organised answer for a phone screen: " +
        "start with a 1-2 sentence direct answer, then short sections or bullets. " +
        "Cite sources inline with their numbers in square brackets, like [1] or [2][4], right after the claim they support. " +
        "Only use the sources; if they disagree or don't cover something, say so. Never invent sources or numbers. " +
        "Use **bold** sparingly. No preamble like 'Based on the sources'. " +
        "At the very end, on its own line, add exactly: FOLLOWUPS: <question> | <question> | <question> with three short follow-up questions."

    suspend fun search(query: String, max: Int = 6): List<Source> = withContext(Dispatchers.IO) {
        val html = fetch("https://html.duckduckgo.com/html/?q=" + URLEncoder.encode(query, "UTF-8"), 12000) ?: return@withContext emptyList()
        val out = ArrayList<Source>()
        val linkRe = Regex("""class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>""", RegexOption.DOT_MATCHES_ALL)
        val snipRe = Regex("""class="result__snippet"[^>]*>(.*?)</a>""", RegexOption.DOT_MATCHES_ALL)
        val snippets = snipRe.findAll(html).map { clean(it.groupValues[1]) }.toList()
        linkRe.findAll(html).forEachIndexed { i, m ->
            val raw = m.groupValues[1].replace("&amp;", "&")
            val url = Regex("[?&]uddg=([^&]+)").find(raw)?.groupValues?.get(1)?.let { URLDecoder.decode(it, "UTF-8") } ?: raw.let { if (it.startsWith("//")) "https:$it" else it }
            if (!url.startsWith("http") || url.contains("duckduckgo.com/y.js") || out.any { it.url == url }) return@forEachIndexed
            if (out.size < max) out.add(Source(out.size + 1, clean(m.groupValues[2]), url, snippets.getOrNull(i).orEmpty()))
        }
        out
    }

    /** Reads each source's main text in parallel; a slow or blocked site falls back to its search snippet. */
    suspend fun read(sources: List<Source>, perSource: Int = 3500): List<Source> = coroutineScope {
        sources.map { s ->
            async(Dispatchers.IO) {
                val html = withTimeoutOrNull(9000) { fetch(s.url, 8000) }
                val text = html?.let { extract(it) }?.takeIf { it.length > 200 }?.take(perSource) ?: s.snippet
                s.copy(text = text)
            }
        }.awaitAll()
    }

    fun prompt(question: String, sources: List<Source>): String = buildString {
        append("Question: ").append(question).append("\n\nSources:\n")
        sources.forEach { s -> append("\n[").append(s.n).append("] ").append(s.title).append(" (").append(s.host).append(")\n").append(s.text).append('\n') }
    }

    private fun fetch(url: String, timeout: Int): String? = runCatching {
        val c = URL(url).openConnection() as HttpURLConnection
        c.instanceFollowRedirects = true
        c.connectTimeout = timeout; c.readTimeout = timeout
        c.setRequestProperty("User-Agent", UA)
        c.setRequestProperty("Accept", "text/html,application/xhtml+xml")
        c.setRequestProperty("Accept-Language", java.util.Locale.getDefault().toLanguageTag() + ",en;q=0.8")
        try {
            if (c.responseCode !in 200..299) return null
            val type = c.contentType.orEmpty()
            if (type.isNotEmpty() && !type.contains("html") && !type.contains("text")) return null
            c.inputStream.use { ins -> val buf = java.io.ByteArrayOutputStream(); val b = ByteArray(16384); var n = 0; while (buf.size() < 1_500_000) { val r = ins.read(b); if (r < 0) break; buf.write(b, 0, r); n += r }; buf.toString("UTF-8") }
        } finally { c.disconnect() }
    }.getOrNull()

    /** A small readability pass: drop chrome, keep paragraphs, headings and list items. */
    fun extract(html: String): String {
        var h = html
        listOf("script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "form", "iframe").forEach { tag ->
            h = h.replace(Regex("<$tag\\b.*?</$tag>", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)), " ")
        }
        val body = Regex("<(article|main)\\b.*?</\\1>", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)).find(h)?.value ?: h
        val parts = Regex("<(p|h[1-4]|li)\\b[^>]*>(.*?)</\\1>", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE))
            .findAll(body).map { clean(it.groupValues[2]) }.filter { it.length > 40 || (it.length > 12 && !it.endsWith(".")) }.toList()
        return parts.joinToString("\n").replace(Regex("\n{3,}"), "\n\n")
    }

    private fun clean(s: String): String = s.replace(Regex("<[^>]+>"), " ")
        .replace("&amp;", "&").replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ")
        .replace(Regex("&#(\\d+);")) { m -> m.groupValues[1].toIntOrNull()?.toChar()?.toString() ?: "" }
        .replace(Regex("\\s+"), " ").trim()
}
