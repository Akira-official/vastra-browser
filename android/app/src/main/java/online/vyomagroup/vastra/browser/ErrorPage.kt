package online.vyomagroup.vastra.browser

import android.annotation.SuppressLint
import android.content.Context
import android.util.Base64
import android.view.MotionEvent
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.PanZoomController
import org.mozilla.geckoview.WebRequestError

/** Calm "can't reach this page" screen in Paper & Ember, instead of Gecko's default. */
object ErrorPage {
    fun dataUri(uri: String?, code: Int): String {
        val host = runCatching { android.net.Uri.parse(uri).host }.getOrNull() ?: "this site"
        val (title, body) = when (code) {
            WebRequestError.ERROR_OFFLINE -> "You're offline" to "Vastra can't reach the internet right now. Check Wi-Fi or mobile data, then try again."
            WebRequestError.ERROR_UNKNOWN_HOST -> "Can't find $host" to "The address may be mistyped, or the site may no longer exist. Check the spelling and try again."
            WebRequestError.ERROR_NET_TIMEOUT -> "$host is taking too long" to "The site didn't answer in time. It may be busy, or your connection may be slow."
            WebRequestError.ERROR_CONNECTION_REFUSED -> "$host refused to connect" to "The site is up but isn't accepting connections. Try again in a moment."
            WebRequestError.ERROR_MALFORMED_URI -> "That address doesn't look right" to "Check it for typos and try again."
            else -> "Can't open this page" to "Something went wrong reaching $host. Try again in a moment."
        }
        val esc = { s: String -> s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;") }
        val html = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
:root{--paper:#FAF8F5;--ink:#1A1714;--ink2:#4A4540;--line:#E4DED6;--ember:#E8622A;--on:#fff}
@media (prefers-color-scheme:dark){:root{--paper:#14110D;--ink:#F0ECE6;--ink2:#B5AEA6;--line:#2E2822;--ember:#F2A65A;--on:#1A1208}}
html,body{margin:0;height:100%;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{min-height:100%;display:flex;flex-direction:column;justify-content:center;padding:32px 28px;box-sizing:border-box}
svg{width:64px;height:64px;margin-bottom:24px}
h1{font:500 30px/1.15 Georgia,serif;margin:0 0 12px;letter-spacing:-.3px}
p{color:var(--ink2);margin:0 0 28px}
button{font:600 15px system-ui;background:var(--ember);color:var(--on);border:0;border-radius:999px;padding:15px 28px}
small{display:block;margin-top:22px;color:var(--ink2);opacity:.7;word-break:break-all}
</style></head><body><main>
<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="color:var(--ember)"><path d="M4 26c10-6 18 6 28 0s18-6 28 0" opacity=".7"/><path d="M4 36c10-6 18 6 28 0s18-6 28 0" stroke-dasharray="2 7"/><path d="M4 46c10-6 18 6 28 0" opacity=".45"/></svg>
<h1>${esc(title)}</h1><p>${esc(body)}</p>
<div><button onclick="location.reload()">Try again</button></div>
<small>${esc(uri ?: "")}</small>
</main></body></html>"""
        return "data:text/html;base64," + Base64.encodeToString(html.toByteArray(), Base64.NO_WRAP)
    }
}

/**
 * GeckoView with pull-to-refresh. Gecko tells us, per touch, whether the page
 * is at its top and whether it handled the gesture itself (maps, carousels);
 * we only offer the pull when the page can't scroll up any further.
 */
@SuppressLint("ClickableViewAccessibility")
class VastraGeckoView(ctx: Context) : GeckoView(ctx) {
    companion object {
        /** When a finger last touched the page. Scrolls long after that are the page's own, not the user's. */
        @Volatile var lastTouch = 0L
    }
    var onPull: ((Float) -> Unit)? = null
    var onPullEnd: ((refresh: Boolean) -> Unit)? = null
    /** Whether the current page is scrolled to its very top (from Gecko's scroll reports). */
    var atTop: () -> Boolean = { false }
    /** The page's scroll position (from Gecko's reports), and what to do when a swipe doesn't move the page. */
    var scrollPos: () -> Int = { 0 }
    /** Swiped while the page couldn't scroll that way (end of the page, or a page shorter than the screen). dir: 1 = finger up, -1 = finger down. */
    var onStuckSwipe: ((dir: Int) -> Unit)? = null
    private var downScroll = 0
    private var stuckFired = false
    private var canPull = false
    private var pulling = false
    private var startY = 0f
    private val threshold get() = 96 * resources.displayMetrics.density

    override fun onTouchEvent(e: MotionEvent): Boolean {
        lastTouch = android.os.SystemClock.uptimeMillis()
        if (session == null) return super.onTouchEvent(e)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startY = e.y; pulling = false
                downScroll = scrollPos(); stuckFired = false
                canPull = atTop()
                requestFocus()
                onTouchEventForDetailResult(e).accept { d ->
                    // Pages that use the gesture themselves (maps, carousels) keep it.
                    if (d != null && d.handledResult() == PanZoomController.INPUT_RESULT_HANDLED_CONTENT) canPull = false
                }
                return true
            }
            MotionEvent.ACTION_POINTER_DOWN -> { if (pulling) { pulling = false; onPullEnd?.invoke(false) }; canPull = false }
            MotionEvent.ACTION_MOVE -> {
                val dy = e.y - startY
                if (!stuckFired && kotlin.math.abs(dy) > 56 * resources.displayMetrics.density && scrollPos() == downScroll) {
                    stuckFired = true; onStuckSwipe?.invoke(if (dy < 0) 1 else -1)
                }
                if (canPull && dy > 0) { pulling = true; onPull?.invoke(dy) }
                else if (pulling) { pulling = false; onPullEnd?.invoke(false) }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (pulling) {
                pulling = false
                onPullEnd?.invoke(e.actionMasked == MotionEvent.ACTION_UP && e.y - startY > threshold)
            }
        }
        return super.onTouchEvent(e)
    }
}
