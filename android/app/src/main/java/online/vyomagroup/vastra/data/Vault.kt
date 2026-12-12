package online.vyomagroup.vastra.data

import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.Autocomplete
import org.mozilla.geckoview.GeckoResult
import java.io.File
import java.util.UUID

// ============================================================== passwords

data class Login(
    val guid: String, val origin: String, val formActionOrigin: String?, val httpRealm: String?,
    val username: String, val password: String, val created: Long, val used: Long,
) {
    val host: String get() = runCatching { Uri.parse(origin).host?.removePrefix("www.") }.getOrNull() ?: origin
    fun toEntry(): Autocomplete.LoginEntry = Autocomplete.LoginEntry.Builder()
        .guid(guid).origin(origin).formActionOrigin(formActionOrigin).httpRealm(httpRealm)
        .username(username).password(password).build()
}

/**
 * Saved passwords. The whole list is AES-GCM encrypted with a key that lives in
 * the Android Keystore (StrongBox where the phone has it), so the file on disk
 * is unreadable without this phone. Viewing passwords in Settings needs a
 * fingerprint, face or screen-lock check. Gecko fills them into login forms.
 */
class Passwords(ctx: Context) : Autocomplete.StorageDelegate {
    private val file = File(ctx.filesDir, "passwords.enc")
    private val prefs = ctx.getSharedPreferences("vastra.passwords", Context.MODE_PRIVATE)
    private val secure = Secure()
    val logins = mutableStateListOf<Login>().apply { addAll(read()) }
    var offerToSave by mutableStateOf(prefs.getBoolean("offer", true))
        private set
    val neverSave = mutableStateListOf<String>().apply { addAll(prefs.getStringSet("never", emptySet())!!) }

    fun updateOffer(on: Boolean) { offerToSave = on; prefs.edit().putBoolean("offer", on).apply() }
    fun never(host: String) { if (host !in neverSave) { neverSave.add(host); prefs.edit().putStringSet("never", neverSave.toSet()).apply() } }
    fun allowAgain(host: String) { neverSave.remove(host); prefs.edit().putStringSet("never", neverSave.toSet()).apply() }

    private fun hostOf(s: String?) = runCatching { Uri.parse(s).host?.removePrefix("www.") }.getOrNull() ?: s.orEmpty()

    override fun onLoginFetch(domain: String): GeckoResult<Array<Autocomplete.LoginEntry>> {
        val d = domain.removePrefix("www.")
        return GeckoResult.fromValue(logins.filter { it.host == d || it.host.endsWith(".$d") || d.endsWith(".${it.host}") }.map { it.toEntry() }.toTypedArray())
    }

    override fun onLoginFetch(): GeckoResult<Array<Autocomplete.LoginEntry>> = GeckoResult.fromValue(logins.map { it.toEntry() }.toTypedArray())

    override fun onLoginSave(login: Autocomplete.LoginEntry) {
        val now = System.currentTimeMillis()
        val i = logins.indexOfFirst { (login.guid != null && it.guid == login.guid) || (it.host == hostOf(login.origin) && it.username == login.username.orEmpty()) }
        val l = Login(
            guid = login.guid ?: logins.getOrNull(i)?.guid ?: UUID.randomUUID().toString(),
            origin = login.origin, formActionOrigin = login.formActionOrigin, httpRealm = login.httpRealm,
            username = login.username.orEmpty(), password = login.password.orEmpty(),
            created = logins.getOrNull(i)?.created ?: now, used = now,
        )
        if (i >= 0) logins[i] = l else logins.add(0, l)
        write()
    }

    override fun onLoginUsed(login: Autocomplete.LoginEntry, usedFields: Int) {
        val i = logins.indexOfFirst { it.guid == login.guid }
        if (i >= 0) { logins[i] = logins[i].copy(used = System.currentTimeMillis()); write() }
    }

    fun delete(l: Login) { logins.remove(l); write() }

    /** Adds logins from an import (e.g. Chrome's CSV). Skips exact duplicates. Returns how many were new. */
    fun importAll(items: List<Triple<String, String, String>>): Int {
        val now = System.currentTimeMillis()
        var added = 0
        items.forEach { (url, user, pass) ->
            val origin = runCatching { Uri.parse(url).let { u -> "${u.scheme ?: "https"}://${u.host}" + if (u.port > 0) ":${u.port}" else "" } }.getOrNull() ?: return@forEach
            if (pass.isEmpty() || origin.endsWith("://null")) return@forEach
            val i = logins.indexOfFirst { it.host == hostOf(origin) && it.username == user }
            if (i >= 0) { if (logins[i].password != pass) logins[i] = logins[i].copy(password = pass) ; return@forEach }
            logins.add(Login(UUID.randomUUID().toString(), origin, origin, null, user, pass, now, 0L)); added++
        }
        write()
        return added
    }

    private fun write() {
        val a = JSONArray()
        logins.forEach {
            a.put(JSONObject().put("g", it.guid).put("o", it.origin).put("f", it.formActionOrigin).put("r", it.httpRealm)
                .put("u", it.username).put("p", it.password).put("c", it.created).put("t", it.used))
        }
        secure.write(a.toString())?.let { file.writeText(it) } ?: file.delete()
    }

    private fun read(): List<Login> = runCatching {
        val plain = secure.read(file.takeIf { it.exists() }?.readText()) ?: return emptyList()
        val a = JSONArray(plain)
        (0 until a.length()).map { a.getJSONObject(it) }.map {
            Login(it.getString("g"), it.getString("o"), it.optString("f").ifEmpty { null }, it.optString("r").ifEmpty { null },
                it.optString("u"), it.optString("p"), it.optLong("c"), it.optLong("t"))
        }
    }.getOrDefault(emptyList())

    companion object {
        /** Fingerprint / face / screen lock before showing passwords. */
        fun unlock(activity: Activity, title: String, onResult: (ok: Boolean, message: String?) -> Unit) {
            val b = BiometricPrompt.Builder(activity).setTitle(title).setSubtitle("Confirm it's you")
            if (Build.VERSION.SDK_INT >= 30) {
                b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                val bm = activity.getSystemService(BiometricManager::class.java)
                if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL) != BiometricManager.BIOMETRIC_SUCCESS) {
                    onResult(false, "Set a screen lock on this phone to protect saved passwords."); return
                }
            } else {
                @Suppress("DEPRECATION") b.setDeviceCredentialAllowed(true)
            }
            runCatching {
                b.build().authenticate(CancellationSignal(), activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onResult(true, null)
                    override fun onAuthenticationError(code: Int, msg: CharSequence) = onResult(false, if (code == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED || code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED) null else msg.toString())
                })
            }.onFailure { onResult(false, "Couldn't open the lock screen check.") }
        }
    }
}

// ========================================================= site permissions

/** Camera/mic choices (Gecko doesn't remember those) and the settings list. */
class SitePermissions(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("vastra.media", Context.MODE_PRIVATE)
    /** host -> "camera"/"mic" -> allowed */
    val media = mutableStateListOf<Triple<String, String, Boolean>>().apply {
        prefs.all.forEach { (k, v) -> val (h, kind) = k.split("|", limit = 2).let { it[0] to it.getOrElse(1) { "" } }; if (v is Boolean) add(Triple(h, kind, v)) }
    }
    fun decision(host: String, kind: String): Boolean? = media.firstOrNull { it.first == host && it.second == kind }?.third
    fun remember(host: String, kind: String, allow: Boolean) {
        media.removeAll { it.first == host && it.second == kind }
        media.add(Triple(host, kind, allow))
        prefs.edit().putBoolean("$host|$kind", allow).apply()
    }
    fun forget(host: String, kind: String) {
        media.removeAll { it.first == host && it.second == kind }
        prefs.edit().remove("$host|$kind").apply()
    }
}

// ================================================================ downloads

// ============================================================= reading list

data class SavedArticle(val id: String, val url: String, val title: String, val site: String, val minutes: Int, val at: Long)

/** "Save for later": the reader-mode article is kept on the phone, so it reads offline. */
class ReadingList(ctx: Context) {
    private val dir = File(ctx.filesDir, "reading").apply { mkdirs() }
    val items = mutableStateListOf<SavedArticle>().apply { addAll(load()) }

    fun contains(url: String) = items.any { it.url == url }

    fun save(url: String, article: JSONObject) {
        items.firstOrNull { it.url == url }?.let { remove(it) }
        val id = UUID.randomUUID().toString()
        val words = article.optInt("length", 0) / 5
        File(dir, "$id.json").writeText(JSONObject().put("url", url).put("at", System.currentTimeMillis()).put("article", article).toString())
        items.add(0, SavedArticle(id, url, article.optString("title").ifBlank { url }, article.optString("site"), (words / 220).coerceAtLeast(1), System.currentTimeMillis()))
    }

    fun open(a: SavedArticle): JSONObject? = runCatching { JSONObject(File(dir, "${a.id}.json").readText()).getJSONObject("article") }.getOrNull()

    fun remove(a: SavedArticle) { File(dir, "${a.id}.json").delete(); items.remove(a) }

    private fun load(): List<SavedArticle> = (dir.listFiles() ?: emptyArray()).mapNotNull { f ->
        runCatching {
            val o = JSONObject(f.readText()); val art = o.getJSONObject("article")
            SavedArticle(f.nameWithoutExtension, o.getString("url"), art.optString("title"), art.optString("site"),
                (art.optInt("length", 0) / 5 / 220).coerceAtLeast(1), o.optLong("at"))
        }.getOrNull()
    }.sortedByDescending { it.at }
}
