package online.vyomagroup.vastra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import online.vyomagroup.vastra.browser.Browser
import org.mozilla.geckoview.GeckoView
import kotlin.math.roundToInt

/** Peek: a link in a floating card. Swipe it down to close, or open it as a tab. */
@Composable
fun PeekCard(browser: Browser) {
    val c = V.c
    val p = browser.peek
    AnimatedVisibility(p != null, enter = fadeIn(tween(160)), exit = fadeOut(tween(160))) {
        Box(
            Modifier.fillMaxSize().background(Color.Black.copy(alpha = if (c.isDark) 0.62f else 0.4f))
                .clickable(remember { MutableInteractionSource() }, null) { browser.closePeek() },
        )
    }
    AnimatedVisibility(
        p != null, modifier = Modifier.fillMaxSize(),
        enter = scaleIn(tween(220, easing = VEase), initialScale = 0.92f) + fadeIn(tween(180)),
        exit = slideOutVertically(tween(200, easing = VEase)) { it / 2 } + fadeOut(tween(160)),
    ) {
        val peek = browser.peek ?: return@AnimatedVisibility
        var drag by remember { mutableFloatStateOf(0f) }
        Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 18.dp), contentAlignment = Alignment.Center) {
            Column(
                Modifier.widthIn(max = 640.dp).fillMaxWidth().fillMaxHeight(0.86f)
                    .offset { IntOffset(0, drag.roundToInt().coerceAtLeast(0)) }
                    .alpha(1f - (drag / 900f).coerceIn(0f, 0.5f))
                    .clip(RoundedCornerShape(26.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(26.dp))
                    .clickable(remember { MutableInteractionSource() }, null) {},
            ) {
                // Header: drag it down to close.
                Column(Modifier.fillMaxWidth().pointerInput(Unit) {
                    detectVerticalDragGestures(onDragEnd = { if (drag > 160) browser.closePeek(); drag = 0f }, onDragCancel = { drag = 0f }) { ch, d -> ch.consume(); drag += d }
                }) {
                    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
                        Box(Modifier.width(36.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(c.line))
                    }
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        SiteIcon(browser, peek.url, peek.title.ifBlank { peek.url }, 30.dp)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(peek.title.ifBlank { "Loading…" }, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(online.vyomagroup.vastra.data.Store.hostOf(peek.url).orEmpty(), style = VType.small, color = c.ink3, maxLines = 1)
                        }
                        Chip("Open as tab", icon = VIcons.Open, selected = true) { browser.expandPeek() }
                        IconBtn(VIcons.Close, "Close peek", tint = c.ink2, size = 40.dp) { browser.closePeek() }
                    }
                    Box(Modifier.fillMaxWidth().height(2.dp).background(c.line)) {
                        if (peek.progress in 1..99) Box(Modifier.fillMaxHeight().fillMaxWidth(peek.progress / 100f).background(c.ember))
                    }
                }
                AndroidView(
                    factory = { ctx ->
                        GeckoView(ctx).apply {
                            // A texture-backed view composes correctly above the main page.
                            runCatching { setViewBackend(GeckoView.BACKEND_TEXTURE_VIEW) }
                            setSession(peek.session)
                        }
                    },
                    onRelease = { v -> runCatching { v.releaseSession() } },
                    modifier = Modifier.fillMaxWidth().weight(1f),
                )
            }
        }
        BackHandler { browser.closePeek() }
    }
}
