package online.vyomagroup.vastra.data

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import online.vyomagroup.vastra.BuildConfig
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

data class GoogleProfile(val name: String, val givenName: String, val email: String, val photoUrl: String)

/**
 * "Sign in with Google", the same idea as the desktop app's Google connection:
 * an identity (name, email, photo) for your Vastra profile, nothing more. It
 * uses Android's own Google account sheet, so no password is ever typed into
 * Vastra and you can pick any account already on the phone.
 *
 * Signing in is optional. Browsing, Helix, blocking and everything else work
 * the same signed out. Signing in to Gmail or YouTube inside a tab is separate
 * and works like any browser.
 */
class GoogleAccount(private val ctx: Context, private val store: Store) {
    private val prefs = ctx.getSharedPreferences("vastra.google", Context.MODE_PRIVATE)
    private val avatarFile = File(ctx.filesDir, "google-avatar.png")

    var profile by mutableStateOf(load())
        private set
    var avatar by mutableStateOf<Bitmap?>(runCatching { if (avatarFile.exists()) BitmapFactory.decodeFile(avatarFile.path) else null }.getOrNull())
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)

    /**
     * Whether Vastra's tabs are signed in to Google (Gmail, YouTube, "Sign in with Google" on other sites).
     * That's Google's own web session, like on Vastra for PC: signed in once on Google's page, shared by every tab.
     */
    var webSignedIn by mutableStateOf(prefs.getBoolean("web", false))
        private set
    /** Set after signing in to Vastra, so the app can finish by signing the tabs in too. */
    var wantsWebSignIn by mutableStateOf(false)
    fun setWeb(on: Boolean) { if (webSignedIn != on) { webSignedIn = on; prefs.edit().putBoolean("web", on).apply() } }

    /**
     * The account Vastra's tabs are actually signed in to (read from Google, like Vastra for PC does).
     * Your Vastra profile follows it, so the name and photo always match Gmail and YouTube.
     */
    suspend fun applyWebAccount(name: String, email: String, photo: String) {
        setWeb(true)
        if (profile?.email.equals(email, ignoreCase = true) && (photo.isBlank() || profile?.photoUrl == photo)) return
        val oldGiven = profile?.givenName.orEmpty()
        val given = name.substringBefore(' ').ifBlank { email.substringBefore('@') }
        val p = GoogleProfile(name.ifBlank { email.substringBefore('@') }, given, email, photo)
        save(p)
        if (store.name.isBlank() || store.name == oldGiven) store.updateName(given)
        store.markAskedName()
        avatar = if (photo.isNotBlank()) withContext(Dispatchers.IO) { cacheAvatar(photo) } else null
        if (photo.isBlank()) avatarFile.delete()
    }

    /** Google's own sign-in page, with your account already filled in; lands on My Account once you're in. */
    fun webSignInUrl(): String {
        val email = profile?.email.orEmpty()
        val hint = if (email.isNotBlank()) "&Email=" + java.net.URLEncoder.encode(email, "UTF-8") + "&login_hint=" + java.net.URLEncoder.encode(email, "UTF-8") else ""
        return "https://accounts.google.com/ServiceLogin?hl=" + java.util.Locale.getDefault().language + "&passive=false&continue=https%3A%2F%2Fmyaccount.google.com%2F" + hint
    }

    val configured get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()
    val signedIn get() = profile != null

    /** Shows Google's account sheet. Returns true when signed in. */
    suspend fun signIn(activity: Activity): Boolean {
        error = null
        if (!configured) {
            error = "Google sign-in isn't set up in this build yet."
            return false
        }
        busy = true
        try {
            val option = GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build()
            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
            val result = CredentialManager.create(activity).getCredential(activity, request)
            val cred = result.credential
            if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                error = "Google returned an unexpected sign-in. Try again."
                return false
            }
            val g = GoogleIdTokenCredential.createFrom(cred.data)
            val p = GoogleProfile(
                name = g.displayName.orEmpty(),
                givenName = g.givenName ?: g.displayName?.substringBefore(' ').orEmpty(),
                email = g.id,
                photoUrl = g.profilePictureUri?.toString()?.takeIf { it.startsWith("https://") }.orEmpty(),
            )
            save(p)
            if (store.name.isBlank() && p.givenName.isNotBlank()) store.updateName(p.givenName)
            store.markAskedName()
            if (p.photoUrl.isNotBlank()) avatar = withContext(Dispatchers.IO) { cacheAvatar(p.photoUrl) }
            if (!webSignedIn) wantsWebSignIn = true
            return true
        } catch (e: GetCredentialCancellationException) {
            return false
        } catch (e: NoCredentialException) {
            error = "No Google account on this phone. Add one in Android Settings → Accounts."
            return false
        } catch (e: GetCredentialException) {
            error = "Couldn't sign in with Google. ${e.message ?: ""}".trim()
            return false
        } finally { busy = false }
    }

    /** Forgets the Google identity on this phone. Your typed name and everything else stay. */
    suspend fun signOut(activity: Activity) {
        runCatching { CredentialManager.create(activity).clearCredentialState(ClearCredentialStateRequest()) }
        val web = webSignedIn
        prefs.edit().clear().putBoolean("web", web).apply()
        avatarFile.delete()
        profile = null
        avatar = null
    }

    private fun cacheAvatar(url: String): Bitmap? = runCatching {
        // Ask Google for a crisp 192px version of the photo.
        val sized = if (url.contains("googleusercontent.com")) url.replace(Regex("=s\\d+(-c)?$"), "") + "=s192-c" else url
        val c = URL(sized).openConnection() as HttpURLConnection
        c.connectTimeout = 10000; c.readTimeout = 10000
        try {
            val bytes = c.inputStream.use { it.readBytes() }
            if (bytes.size > 512 * 1024) return null
            val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            avatarFile.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bmp
        } finally { c.disconnect() }
    }.getOrNull()

    private fun save(p: GoogleProfile) {
        prefs.edit().putString("name", p.name).putString("given", p.givenName).putString("email", p.email).putString("photo", p.photoUrl).apply()
        profile = p
    }

    private fun load(): GoogleProfile? {
        val email = prefs.getString("email", null) ?: return null
        return GoogleProfile(prefs.getString("name", "") ?: "", prefs.getString("given", "") ?: "", email, prefs.getString("photo", "") ?: "")
    }
}
