package online.vyomagroup.vastra.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs

/** Scales down a touch on press — the quiet "give" every Vastra control has. */
@Composable
fun Modifier.press(enabled: Boolean = true, onLong: (() -> Unit)? = null, onClick: () -> Unit): Modifier {
    val src = remember { MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val s by animateFloatAsState(if (pressed) 0.94f else 1f, tween(120, easing = VEase), label = "press")
    val haptic = LocalHapticFeedback.current
    return this
        .scale(s)
        .combinedClickable(
            interactionSource = src, indication = null, enabled = enabled,
            onLongClick = onLong?.let { { haptic.performHapticFeedback(HapticFeedbackType.LongPress); it() } },
            onClick = onClick,
        )
}

@Composable
fun IconBtn(icon: ImageVector, label: String, modifier: Modifier = Modifier, tint: Color = V.c.ink, enabled: Boolean = true, size: Dp = 48.dp, onLong: (() -> Unit)? = null, onClick: () -> Unit) {
    Box(
        modifier.size(size).clip(CircleShape).press(enabled, onLong, onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, Modifier.size(22.dp), tint = if (enabled) tint else tint.copy(alpha = 0.3f))
    }
}

@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true, onClick: () -> Unit) {
    val c = V.c
    Row(
        modifier
            .height(52.dp)
            .clip(RoundedCornerShape(VShape.pill))
            .background(if (enabled) c.ember else c.line)
            .press(enabled, onClick = onClick)
            .padding(horizontal = 22.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, Modifier.size(18.dp), tint = c.onEmber); Spacer(Modifier.width(8.dp)) }
        Text(text, style = VType.label.copy(fontWeight = FontWeight.SemiBold), color = if (enabled) c.onEmber else c.ink3)
    }
}

@Composable
fun GhostButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, onClick: () -> Unit) {
    val c = V.c
    Row(
        modifier
            .height(52.dp)
            .clip(RoundedCornerShape(VShape.pill))
            .border(1.dp, c.line, RoundedCornerShape(VShape.pill))
            .press(onClick = onClick)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, Modifier.size(18.dp), tint = c.ink); Spacer(Modifier.width(8.dp)) }
        Text(text, style = VType.label, color = c.ink)
    }
}

@Composable
fun Chip(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, selected: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Row(
        modifier
            .height(38.dp)
            .clip(RoundedCornerShape(VShape.pill))
            .background(if (selected) c.ember else c.emberSoft)
            .press(onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, Modifier.size(15.dp), tint = if (selected) c.onEmber else c.ember); Spacer(Modifier.width(6.dp)) }
        Text(text, style = VType.label.copy(fontSize = 13.sp), color = if (selected) c.onEmber else c.ink, maxLines = 1)
    }
}

/** Letter mark for a site, tinted from its name so each site keeps one colour. */
@Composable
fun Monogram(label: String, size: Dp = 44.dp, modifier: Modifier = Modifier) {
    val c = V.c
    val palette = listOf(0xFFE8622A, 0xFF4F7CAC, 0xFF6C9A5B, 0xFFB5651D, 0xFF8E6BBF, 0xFFC0504D, 0xFF2F8F8B, 0xFFD49A2A)
    val tint = Color(palette[abs(label.lowercase().hashCode()) % palette.size])
    Box(
        modifier.size(size).clip(CircleShape).background(tint.copy(alpha = if (c.isDark) 0.22f else 0.13f)),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label.trim().firstOrNull()?.uppercase() ?: "•",
            style = VType.section.copy(fontSize = (size.value * 0.42f).sp, lineHeight = (size.value * 0.5f).sp),
            color = if (c.isDark) tint.copy(alpha = 0.95f) else tint,
        )
    }
}

@Composable
fun Card(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, onLong: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val c = V.c
    val shape = RoundedCornerShape(VShape.card)
    Box(
        modifier
            .clip(shape)
            .background(c.card)
            .border(1.dp, c.line, shape)
            .then(if (onClick != null) Modifier.press(onLong = onLong, onClick = onClick) else Modifier),
    ) { content() }
}

@Composable
fun Eyebrow(text: String, modifier: Modifier = Modifier, color: Color = V.c.ink3) {
    Text(text.uppercase(), style = VType.eyebrow, color = color, modifier = modifier)
}

@Composable
fun SheetHandle() {
    Box(Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 6.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(36.dp, 4.dp).clip(CircleShape).background(V.c.line))
    }
}

@Composable
fun ListRow(icon: ImageVector?, title: String, subtitle: String? = null, helix: Boolean = false, trailing: (@Composable () -> Unit)? = null, onLong: (() -> Unit)? = null, onClick: () -> Unit) {
    val c = V.c
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null || helix) {
            Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(c.paper2), contentAlignment = Alignment.Center) {
                if (icon != null) Icon(icon, null, Modifier.size(19.dp), tint = c.ink2) else HelixMark(size = 20.dp)
            }
            Spacer(Modifier.width(14.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (!subtitle.isNullOrBlank()) Text(subtitle, style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        trailing?.invoke()
    }
}

/**
 * Threads running across the top of a screen, like the loom on the website.
 * They draw in once, then drift very slowly.
 */
@Composable
fun WovenThreads(modifier: Modifier = Modifier, color: Color = V.c.ember, spark: Boolean = true) {
    val draw = remember { Animatable(0f) }
    LaunchedEffect(Unit) { draw.animateTo(1f, tween(1600, easing = VEase)) }
    val drift by rememberInfiniteTransition(label = "drift").animateFloat(
        0f, 1f, infiniteRepeatable(tween(14000, easing = LinearEasing), RepeatMode.Reverse), label = "d",
    )
    Canvas(modifier) {
        val w = size.width; val h = size.height
        val specs = listOf(
            Triple(0.30f, 0.55f, 1.6f), Triple(0.42f, 0.6f, 1.2f), Triple(0.55f, 0.45f, 1.0f), Triple(0.72f, 0.35f, 1.2f),
        )
        specs.forEachIndexed { i, (y, a, sw) ->
            val p = Path()
            val amp = h * 0.10f
            val shift = (drift - 0.5f) * h * 0.06f * (if (i % 2 == 0) 1 else -1)
            p.moveTo(0f, h * y + shift)
            p.cubicTo(w * 0.25f, h * y - amp + shift, w * 0.45f, h * y + amp * 1.3f - shift, w * 0.62f, h * y + shift)
            p.cubicTo(w * 0.78f, h * y - amp * 1.1f - shift, w * 0.9f, h * y - amp * 0.2f, w, h * y - amp * 0.6f + shift)
            val m = PathMeasure(); m.setPath(p, false)
            val seg = Path(); m.getSegment(0f, m.length * draw.value, seg, true)
            val col = if (i == 1) Color(0xFFF2A65A) else color
            drawPath(
                seg, col.copy(alpha = a * 0.55f),
                style = Stroke(width = sw * density, cap = StrokeCap.Round, pathEffect = if (i == 2) PathEffect.dashPathEffect(floatArrayOf(2 * density, 9 * density)) else null),
            )
        }
        // a small four-point spark, like the logo's
        val cx = w * 0.86f; val cy = h * 0.22f; val r = 7 * density * draw.value
        val sp = Path().apply {
            moveTo(cx, cy - r); quadraticTo(cx + r * 0.15f, cy - r * 0.15f, cx + r, cy); quadraticTo(cx + r * 0.15f, cy + r * 0.15f, cx, cy + r)
            quadraticTo(cx - r * 0.15f, cy + r * 0.15f, cx - r, cy); quadraticTo(cx - r * 0.15f, cy - r * 0.15f, cx, cy - r); close()
        }
        if (spark) drawPath(sp, color.copy(alpha = 0.5f))
    }
}

/** A soft ember glow that breathes — used while Helix is thinking. */
@Composable
fun Breathing(modifier: Modifier = Modifier) {
    val c = V.c
    val t by rememberInfiniteTransition(label = "b").animateFloat(0.35f, 1f, infiniteRepeatable(tween(900, easing = VEase), RepeatMode.Reverse), label = "a")
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(3) { i ->
            val a = ((t + i * 0.22f) % 1f).coerceIn(0.25f, 1f)
            Box(Modifier.size(7.dp).clip(CircleShape).background(c.ember.copy(alpha = a)))
        }
    }
}

/** Tiny markdown: **bold**, `code`, # headings, and - / 1. lists. Enough for Helix answers on a phone. */
@Composable
fun Markdown(text: String, modifier: Modifier = Modifier, color: Color = V.c.ink) {
    val c = V.c
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        text.trim().split("\n").fold(mutableListOf<String>()) { acc, l -> acc.apply { add(l) } }.forEach { raw ->
            val line = raw.trimEnd()
            when {
                line.isBlank() -> Spacer(Modifier.height(2.dp))
                line.startsWith("#") -> Text(inline(line.trimStart('#').trim(), c.ember), style = VType.bodyStrong.copy(fontFamily = Playfair, fontSize = 18.sp), color = color)
                Regex("^\\s*([-*•])\\s+").containsMatchIn(line) -> Row {
                    Text("•", style = VType.body, color = c.ember, modifier = Modifier.width(18.dp))
                    Text(inline(line.replaceFirst(Regex("^\\s*([-*•])\\s+"), ""), c.ember), style = VType.body, color = color)
                }
                Regex("^\\s*\\d+[.)]\\s+").containsMatchIn(line) -> Row {
                    val n = Regex("^\\s*(\\d+)").find(line)?.groupValues?.get(1) ?: "1"
                    Text("$n.", style = VType.body.copy(fontWeight = FontWeight.SemiBold), color = c.ember, modifier = Modifier.width(24.dp))
                    Text(inline(line.replaceFirst(Regex("^\\s*\\d+[.)]\\s+"), ""), c.ember), style = VType.body, color = color)
                }
                else -> Text(inline(line, c.ember), style = VType.body, color = color)
            }
        }
    }
}

private fun inline(s: String, accent: Color): AnnotatedString = buildAnnotatedString {
    var i = 0
    val re = Regex("\\*\\*(.+?)\\*\\*|`([^`]+)`|\\*(.+?)\\*")
    re.findAll(s).forEach { m ->
        append(s.substring(i, m.range.first))
        when {
            m.groupValues[1].isNotEmpty() -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(m.groupValues[1]) }
            m.groupValues[2].isNotEmpty() -> withStyle(SpanStyle(fontFamily = Mono, fontSize = 14.sp, color = accent)) { append(m.groupValues[2]) }
            else -> withStyle(SpanStyle(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)) { append(m.groupValues[3]) }
        }
        i = m.range.last + 1
    }
    append(s.substring(i))
}

/** Thin ember progress line along the top of the bottom bar. */
@Composable
fun LoadLine(progress: Int, visible: Boolean, modifier: Modifier = Modifier) {
    val c = V.c
    val p by animateFloatAsState(progress / 100f, tween(260, easing = VEase), label = "p")
    val a by animateFloatAsState(if (visible) 1f else 0f, tween(400), label = "a")
    Canvas(modifier.fillMaxWidth().height(2.dp)) {
        if (a <= 0.01f) return@Canvas
        drawLine(
            Brush.horizontalGradient(listOf(c.ember.copy(alpha = 0.2f * a), c.ember.copy(alpha = a))),
            Offset(0f, size.height / 2), Offset(size.width * p, size.height / 2), strokeWidth = size.height, cap = StrokeCap.Round,
        )
    }
}

/**
 * The Helix mark: a warm tile with a monitor knocked out of it, drawn from the
 * same proportions as HELIX/computer_use/android-app/make-icons.py so the
 * phone shows the real Helix logo, not a generic sparkle.
 */
@Composable
fun HelixMark(modifier: Modifier = Modifier, size: Dp = 24.dp) {
    // The original Helix artwork, rendered by HELIX/computer_use/android-app/make-icons.py.
    androidx.compose.foundation.Image(
        androidx.compose.ui.res.painterResource(online.vyomagroup.vastra.R.drawable.helix_mark),
        contentDescription = "Helix", modifier = modifier.size(size),
    )
}

val HelixAccent = Color(0xFFD97757)
val HelixScreen = Color(0xFF1A1A18)

/** Your Google photo if signed in, otherwise your initial on an ember disc. */
@Composable
fun Avatar(google: online.vyomagroup.vastra.data.GoogleAccount, name: String, size: Dp = 40.dp, modifier: Modifier = Modifier) {
    val c = V.c
    val bmp = google.avatar
    Box(modifier.size(size).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) {
        if (bmp != null) androidx.compose.foundation.Image(bmp.asImageBitmapCompat(), "Profile", Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
        else if (name.isNotBlank()) Text(name.trim().first().uppercase(), style = VType.section.copy(fontSize = (size.value * 0.42f).sp), color = c.ember)
        else Icon(VIcons.User, null, Modifier.size(size * 0.5f), tint = c.ember)
    }
}

private fun android.graphics.Bitmap.asImageBitmapCompat(): androidx.compose.ui.graphics.ImageBitmap = this.asImageBitmap()

/** "Continue with Google" in Google's own neutral style, as their branding asks. */
@Composable
fun GoogleButton(busy: Boolean = false, modifier: Modifier = Modifier, label: String = "Continue with Google", onClick: () -> Unit) {
    val c = V.c
    Row(
        modifier.height(52.dp).clip(RoundedCornerShape(VShape.pill)).background(if (c.isDark) Color(0xFF131314) else Color.White)
            .border(1.dp, if (c.isDark) Color(0xFF8E918F) else Color(0xFF747775), RoundedCornerShape(VShape.pill))
            .press(enabled = !busy, onClick = onClick).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (busy) Breathing() else {
            GoogleG(Modifier.size(20.dp))
            Spacer(Modifier.width(12.dp))
            Text(label, style = VType.label.copy(fontWeight = FontWeight.Medium), color = if (c.isDark) Color(0xFFE3E3E3) else Color(0xFF1F1F1F))
        }
    }
}

@Composable
fun GoogleG(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = size.minDimension
        val sw = s * 0.2f
        val inset = sw / 2
        val box = androidx.compose.ui.geometry.Size(s - sw, s - sw)
        val tl = Offset(inset, inset)
        val st = Stroke(width = sw)
        drawArc(Color(0xFFEA4335), -150f, 105f, false, tl, box, style = st) // red, top
        drawArc(Color(0xFFFBBC05), 150f, 60f, false, tl, box, style = st)   // yellow, left-bottom
        drawArc(Color(0xFF34A853), 45f, 105f, false, tl, box, style = st)   // green, bottom
        drawArc(Color(0xFF4285F4), -45f, 90f, false, tl, box, style = st)   // blue, right
        drawArc(Color(0xFFFBBC05), 195f, 15f, false, tl, box, style = st)
        drawArc(Color(0xFFEA4335), -165f, 15f, false, tl, box, style = st)
        drawRect(Color(0xFF4285F4), topLeft = Offset(s / 2, s / 2 - sw / 2), size = androidx.compose.ui.geometry.Size(s / 2 - inset + sw / 2, sw))
    }
}

/** Softly fades content into the top edge, so scrolled cards don't look cut off. */
fun Modifier.fadeTop(height: androidx.compose.ui.unit.Dp): Modifier = this
    .graphicsLayer(compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen)
    .drawWithContent {
        drawContent()
        drawRect(
            androidx.compose.ui.graphics.Brush.verticalGradient(0f to Color.Transparent, 1f to Color.Black, startY = 0f, endY = height.toPx()),
            size = androidx.compose.ui.geometry.Size(size.width, height.toPx()),
            blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
        )
    }

/** "BETA": this release line is a beta. */
@Composable
fun BetaTag(modifier: Modifier = Modifier) {
    val c = V.c
    Box(modifier.clip(RoundedCornerShape(6.dp)).background(c.emberSoft).border(1.dp, c.ember.copy(alpha = 0.4f), RoundedCornerShape(6.dp)).padding(horizontal = 6.dp, vertical = 1.dp)) {
        Text("BETA", style = VType.small.copy(fontSize = 10.sp, letterSpacing = 1.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold), color = c.ember)
    }
}
