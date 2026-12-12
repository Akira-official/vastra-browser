package online.vyomagroup.vastra.data

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Reads the files Chrome (and Google Password Manager) export. Android doesn't let one app read
 * another app's data, so this is the only honest way to move passwords and bookmarks over.
 * Files are read once, in memory; nothing is copied or kept.
 */
object Importer {
    /** Google Password Manager / Chrome CSV: name,url,username,password,note (column order is read from the header). */
    suspend fun passwords(ctx: Context, uri: Uri): List<Triple<String, String, String>> = withContext(Dispatchers.IO) {
        val text = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: return@withContext emptyList()
        val rows = csv(text.removePrefix("﻿"))
        if (rows.isEmpty()) return@withContext emptyList()
        val head = rows.first().map { it.trim().lowercase() }
        val iu = head.indexOfFirst { it == "url" || it == "origin" || it == "login_uri" }
        val iuser = head.indexOfFirst { it == "username" || it == "login_username" || it == "user" }
        val ipass = head.indexOfFirst { it == "password" || it == "login_password" }
        if (iu < 0 || ipass < 0) throw IllegalArgumentException("That doesn't look like a passwords export. Choose the .csv file Chrome saved.")
        rows.drop(1).mapNotNull { r ->
            val url = r.getOrNull(iu)?.trim().orEmpty(); val pass = r.getOrNull(ipass).orEmpty()
            if (!url.startsWith("http") || pass.isEmpty()) null else Triple(url, r.getOrNull(iuser).orEmpty(), pass)
        }
    }

    /** The Netscape bookmarks HTML that Chrome, Firefox, Edge and Safari all export. */
    suspend fun bookmarks(ctx: Context, uri: Uri): List<Pair<String, String>> = withContext(Dispatchers.IO) {
        val html = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: return@withContext emptyList()
        val re = Regex("<A\\s+[^>]*HREF=\"([^\"]+)\"[^>]*>(.*?)</A>", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
        val out = re.findAll(html).map { m ->
            m.groupValues[1].replace("&amp;", "&") to m.groupValues[2].replace(Regex("<[^>]+>"), "").replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">").trim()
        }.filter { it.first.startsWith("http") }.toList()
        if (out.isEmpty() && !html.contains("NETSCAPE-Bookmark", true)) throw IllegalArgumentException("That doesn't look like a bookmarks export. Choose the .html file Chrome saved.")
        out
    }

    /** Tries to delete the exported file (it holds passwords in plain text). True if it's gone. */
    fun deleteExport(ctx: Context, uri: Uri): Boolean = runCatching { android.provider.DocumentsContract.deleteDocument(ctx.contentResolver, uri) }.getOrDefault(false)

    /** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes. */
    private fun csv(s: String): List<List<String>> {
        val rows = ArrayList<List<String>>(); var row = ArrayList<String>(); val f = StringBuilder()
        var q = false; var i = 0
        while (i < s.length) {
            val ch = s[i]
            if (q) {
                if (ch == '"') { if (i + 1 < s.length && s[i + 1] == '"') { f.append('"'); i++ } else q = false } else f.append(ch)
            } else when (ch) {
                '"' -> q = true
                ',' -> { row.add(f.toString()); f.setLength(0) }
                '\r' -> {}
                '\n' -> { row.add(f.toString()); f.setLength(0); if (row.any { it.isNotEmpty() }) rows.add(row); row = ArrayList() }
                else -> f.append(ch)
            }
            i++
        }
        if (f.isNotEmpty() || row.isNotEmpty()) { row.add(f.toString()); if (row.any { it.isNotEmpty() }) rows.add(row) }
        return rows
    }
}
