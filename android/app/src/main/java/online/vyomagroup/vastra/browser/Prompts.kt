package online.vyomagroup.vastra.browser

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PromptDelegate
import org.mozilla.geckoview.GeckoSession.PromptDelegate.PromptResponse

/** A page dialog waiting for the user: alert, confirm, text, select menu, file or date. */
sealed class PagePrompt {
    abstract val result: GeckoResult<PromptResponse>
    abstract fun dismiss()

    class Alert(val p: PromptDelegate.AlertPrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class Confirm(val p: PromptDelegate.ButtonPrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        fun answer(yes: Boolean) = result.complete(p.confirm(if (yes) PromptDelegate.ButtonPrompt.Type.POSITIVE else PromptDelegate.ButtonPrompt.Type.NEGATIVE))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class Text(val p: PromptDelegate.TextPrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        fun answer(v: String) = result.complete(p.confirm(v))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class Choice(val p: PromptDelegate.ChoicePrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        val multiple get() = p.type == PromptDelegate.ChoicePrompt.Type.MULTIPLE
        fun pick(c: PromptDelegate.ChoicePrompt.Choice) = result.complete(p.confirm(c))
        fun pickMany(cs: List<PromptDelegate.ChoicePrompt.Choice>) = result.complete(p.confirm(cs.toTypedArray()))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class DateTime(val p: PromptDelegate.DateTimePrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        fun answer(v: String) = result.complete(p.confirm(v))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class LoginSave(val p: PromptDelegate.AutocompleteRequest<org.mozilla.geckoview.Autocomplete.LoginSaveOption>, val host: String, val username: String, val update: Boolean, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        fun save() = result.complete(p.confirm(p.options[0]))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class LoginSelect(val p: PromptDelegate.AutocompleteRequest<org.mozilla.geckoview.Autocomplete.LoginSelectOption>, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        fun pick(i: Int) = result.complete(p.confirm(p.options[i]))
        override fun dismiss() { result.complete(p.dismiss()) }
    }
    class File(val p: PromptDelegate.FilePrompt, override val result: GeckoResult<PromptResponse>) : PagePrompt() {
        val multiple get() = p.type == PromptDelegate.FilePrompt.Type.MULTIPLE
        val mimes: Array<String> get() = p.mimeTypes?.takeIf { it.isNotEmpty() } ?: arrayOf("*/*")
        override fun dismiss() { result.complete(p.dismiss()) }
    }
}

class Prompts : PromptDelegate {
    var active by mutableStateOf<PagePrompt?>(null)
    /** Set by the activity: launches the system file picker and returns the chosen files. */
    var pickFiles: ((PagePrompt.File) -> Unit)? = null
    /** Decides whether to offer "Save password?" for a host (off in private tabs, "never" sites, or when disabled). */
    var offerLoginSave: (host: String, private: Boolean) -> Boolean = { _, _ -> true }

    private fun <P : PromptDelegate.BasePrompt> show(p: P, make: (GeckoResult<PromptResponse>) -> PagePrompt): GeckoResult<PromptResponse> {
        val r = GeckoResult<PromptResponse>()
        val pp = make(r)
        p.setDelegate(object : PromptDelegate.PromptInstanceDelegate {
            override fun onPromptDismiss(prompt: PromptDelegate.BasePrompt) { if (active === pp) active = null }
        })
        active?.dismiss()
        active = pp
        return r
    }

    fun clear(p: PagePrompt) { if (active === p) active = null }

    override fun onAlertPrompt(session: GeckoSession, prompt: PromptDelegate.AlertPrompt) = show(prompt) { PagePrompt.Alert(prompt, it) }
    override fun onButtonPrompt(session: GeckoSession, prompt: PromptDelegate.ButtonPrompt) = show(prompt) { PagePrompt.Confirm(prompt, it) }
    override fun onTextPrompt(session: GeckoSession, prompt: PromptDelegate.TextPrompt) = show(prompt) { PagePrompt.Text(prompt, it) }
    override fun onChoicePrompt(session: GeckoSession, prompt: PromptDelegate.ChoicePrompt) = show(prompt) { PagePrompt.Choice(prompt, it) }
    override fun onDateTimePrompt(session: GeckoSession, prompt: PromptDelegate.DateTimePrompt) = show(prompt) { PagePrompt.DateTime(prompt, it) }

    override fun onFilePrompt(session: GeckoSession, prompt: PromptDelegate.FilePrompt): GeckoResult<PromptResponse> {
        val r = GeckoResult<PromptResponse>()
        val pp = PagePrompt.File(prompt, r)
        val launcher = pickFiles
        if (launcher == null) r.complete(prompt.dismiss()) else launcher(pp)
        return r
    }

    override fun onLoginSave(session: GeckoSession, request: PromptDelegate.AutocompleteRequest<org.mozilla.geckoview.Autocomplete.LoginSaveOption>): GeckoResult<PromptResponse> {
        val entry = request.options.firstOrNull()?.value ?: return GeckoResult.fromValue(request.dismiss())
        val host = runCatching { android.net.Uri.parse(entry.origin).host?.removePrefix("www.") }.getOrNull() ?: entry.origin
        if (!offerLoginSave(host, session.settings.usePrivateMode)) return GeckoResult.fromValue(request.dismiss())
        return show(request) { PagePrompt.LoginSave(request, host, entry.username.orEmpty(), entry.guid != null, it) }
    }

    override fun onLoginSelect(session: GeckoSession, request: PromptDelegate.AutocompleteRequest<org.mozilla.geckoview.Autocomplete.LoginSelectOption>): GeckoResult<PromptResponse> {
        if (request.options.size == 1) return GeckoResult.fromValue(request.confirm(request.options[0]))
        return show(request) { PagePrompt.LoginSelect(request, it) }
    }

    override fun onBeforeUnloadPrompt(session: GeckoSession, prompt: PromptDelegate.BeforeUnloadPrompt): GeckoResult<PromptResponse> =
        GeckoResult.fromValue(prompt.confirm(org.mozilla.geckoview.AllowOrDeny.ALLOW))

    override fun onRepostConfirmPrompt(session: GeckoSession, prompt: PromptDelegate.RepostConfirmPrompt): GeckoResult<PromptResponse> =
        GeckoResult.fromValue(prompt.confirm(org.mozilla.geckoview.AllowOrDeny.ALLOW))

    companion object {
        fun completeFiles(p: PagePrompt.File, ctx: android.content.Context, uris: List<Uri>) {
            if (uris.isEmpty()) p.result.complete(p.p.dismiss())
            else if (p.multiple) p.result.complete(p.p.confirm(ctx, uris.toTypedArray()))
            else p.result.complete(p.p.confirm(ctx, uris.first()))
        }
    }
}
