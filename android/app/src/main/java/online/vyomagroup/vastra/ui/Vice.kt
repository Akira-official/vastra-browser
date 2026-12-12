package online.vyomagroup.vastra.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import online.vyomagroup.vastra.R
import online.vyomagroup.vastra.browser.Browser
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.sin

/**
 * Vice: Vastra's signature neon-sunset theme, the same as on PC
 * (src/features/theme/vice.js). Hand-tuned palettes in four moods, a
 * hot-pink to sunset-orange neon, Bebas Neue headings with a neon script,
 * and its own Home backdrop: a striped sun sinking into the bay, art-deco
 * hotels, shimmering water and swaying palms, all drawn here.
 */
data class ViceOpts(
    val variant: String = "sunset",
    val neon: String = "pink",
    val glow: Int = 60,
    val fonts: Boolean = true,
    val motion: Boolean = true,
    val skyline: Boolean = true,
) {
    fun toJson(): String = JSONObject().put("variant", variant).put("neon", neon).put("glow", glow)
        .put("fonts", fonts).put("motion", motion).put("skyline", skyline).toString()

    companion object {
        fun from(json: String?): ViceOpts {
            val o = runCatching { JSONObject(json ?: "{}") }.getOrNull() ?: JSONObject()
            val d = ViceOpts()
            return ViceOpts(
                variant = o.optString("variant", d.variant).takeIf { it in Vice.variants } ?: d.variant,
                neon = o.optString("neon", d.neon).takeIf { it in Vice.neons } ?: d.neon,
                glow = o.optInt("glow", d.glow).coerceIn(0, 100),
                fonts = o.optBoolean("fonts", d.fonts),
                motion = o.optBoolean("motion", d.motion),
                skyline = o.optBoolean("skyline", d.skyline),
            )
        }
    }
}

class ViceVariant(
    val name: String, val desc: String, val dark: Boolean,
    val bg: IntArray, val surface: IntArray, val card: IntArray, val border: IntArray,
    val subtle: IntArray, val ink: IntArray, val inkSoft: IntArray,
    val sky: List<Long>, val sea: List<Long>, val sun: List<Long>, val city: Long, val palm: Long, val stars: Boolean,
)

class ViceNeon(val name: String, val a: IntArray, val b: IntArray)

object Vice {
    const val ID = "vice"

    private fun c(vararg v: Int) = v
    val variants = linkedMapOf(
        "sunset" to ViceVariant(
            "Sunset", "Dusk over the bay", true,
            c(30, 14, 50), c(36, 18, 58), c(45, 22, 70), c(86, 46, 116), c(178, 152, 202), c(255, 242, 249), c(216, 190, 224),
            listOf(0xFF1B0A33, 0xFF5B1A6E, 0xFFC2286F, 0xFFFF7A45, 0xFFFFC46B), listOf(0xFF3A1450, 0xFF14082A),
            listOf(0xFFFFE27A, 0xFFFF8A3D, 0xFFFF2E93), 0xFF1A0A2C, 0xFF0D0418, true,
        ),
        "night" to ViceVariant(
            "Night Drive", "Neon after midnight", true,
            c(14, 10, 28), c(18, 13, 35), c(25, 18, 46), c(58, 40, 96), c(152, 142, 192), c(242, 240, 255), c(192, 184, 222),
            listOf(0xFF05030D, 0xFF120A2E, 0xFF2A0F4A, 0xFF6B1466, 0xFFB0177A), listOf(0xFF1A0B33, 0xFF06030F),
            listOf(0xFFFF9BD8, 0xFFFF2ABE, 0xFF8C52FF), 0xFF0B0618, 0xFF030108, true,
        ),
        "ocean" to ViceVariant(
            "Ocean Drive", "Teal water, pink light", true,
            c(9, 34, 49), c(11, 40, 57), c(14, 49, 68), c(32, 88, 110), c(142, 192, 202), c(237, 252, 252), c(182, 222, 224),
            listOf(0xFF06243A, 0xFF0D4A63, 0xFF1F8A93, 0xFFFF8FB6, 0xFFFFD0A1), listOf(0xFF0B5363, 0xFF04202E),
            listOf(0xFFFFF1B8, 0xFFFFB07A, 0xFFFF5CA8), 0xFF062030, 0xFF02121B, false,
        ),
        "beach" to ViceVariant(
            "Beach Day", "Pastel sun, bright and light", false,
            c(255, 240, 233), c(255, 246, 241), c(255, 252, 250), c(238, 194, 184), c(138, 88, 118), c(46, 16, 56), c(108, 58, 98),
            listOf(0xFF7FD6E6, 0xFFB7E8EE, 0xFFFFD9CF, 0xFFFFB3B8, 0xFFFFC98F), listOf(0xFF33B5BD, 0xFF16808F),
            listOf(0xFFFFF6C4, 0xFFFFC15E, 0xFFFF6F91), 0xFFE48AA6, 0xFF3B1640, false,
        ),
    )
    val neons = linkedMapOf(
        "pink" to ViceNeon("Hot pink", c(255, 46, 147), c(255, 140, 66)),
        "teal" to ViceNeon("Ocean", c(34, 225, 214), c(64, 150, 255)),
        "orange" to ViceNeon("Sunset", c(255, 138, 61), c(255, 52, 120)),
        "violet" to ViceNeon("Violet", c(170, 92, 255), c(255, 46, 170)),
    )
    private val TEAL = c(34, 225, 214)

    private fun mix(a: IntArray, b: IntArray, t: Double) = IntArray(3) { i -> Math.round(a[i] * (1 - t) + b[i] * t).toInt() }
    private fun col(c: IntArray, a: Float = 1f) = Color(c[0], c[1], c[2]).copy(alpha = a)

    /** The neon pair (and teal) for these options, deepened on the light mood so text stays readable. */
    fun neonColors(o: ViceOpts): Triple<Color, Color, Color> {
        val v = variants.getValue(o.variant)
        val n = neons.getValue(o.neon)
        val a = if (v.dark) n.a else mix(n.a, c(40, 0, 40), 0.22)
        val b = if (v.dark) n.b else mix(n.b, c(40, 0, 40), 0.18)
        return Triple(col(a), col(b), col(if (v.dark) TEAL else c(0, 150, 150)))
    }

    fun palette(o: ViceOpts): VastraColors {
        val v = variants.getValue(o.variant)
        val n = neons.getValue(o.neon)
        val a = if (v.dark) n.a else mix(n.a, c(40, 0, 40), 0.22)
        val b = if (v.dark) n.b else mix(n.b, c(40, 0, 40), 0.18)
        val m = mix(a, b, 0.35)
        val lum = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255.0
        return VastraColors(
            paper = col(v.bg), paper2 = col(v.surface), card = col(v.card),
            ink = col(v.ink), ink2 = col(v.inkSoft), ink3 = col(v.subtle), line = col(v.border),
            ember = col(a), emberSoft = col(a, if (v.dark) 0.18f else 0.13f),
            onEmber = if (lum > 0.6) Color(0xFF181410) else Color.White, isDark = v.dark,
        )
    }

    val Display = FontFamily(Font(R.font.bebas_neue, FontWeight.Normal))
    val Script = FontFamily(Font(R.font.yellowtail, FontWeight.Normal))
}

/** The Vice options in use, or null when another theme is on. */
val viceOn: ViceOpts? get() = ThemePrefs.vice

// ============================================================================ backdrop

private const val W = 4000f
private const val H = 900f
private const val CX = W / 2
private const val HORIZON = 610f
private const val PW = 760f

/** mulberry32, so the scene is the same on every phone and on PC. */
private fun rng(seed: Int): () -> Double {
    var a = seed
    return {
        a += 0x6D2B79F5
        var t = a
        t = (t xor (t ushr 15)) * (t or 1)
        t = t xor (t + (t xor (t ushr 7)) * (t or 61))
        ((t xor (t ushr 14)).toLong() and 0xFFFFFFFFL) / 4294967296.0
    }
}

private class Palm(val trunk: Path, val rings: Path, val leaves: Path, val crown: Offset, val crownR: Float)

private fun palm(x: Float, y: Float, height: Float, lean: Float, fronds: Int, size: Float, seed: Int): Palm {
    val r = rng(seed)
    val tx = x + lean; val ty = y - height
    val cx = x + lean * 0.15f; val cy = y - height * 0.55f
    val w0 = 16 * size; val w1 = 6 * size
    val trunk = Path().apply {
        moveTo(x - w0, y); quadraticTo(cx - (w0 + w1) / 2, cy, tx - w1, ty)
        lineTo(tx + w1, ty); quadraticTo(cx + (w0 + w1) / 2, cy, x + w0, y); close()
    }
    val rings = Path()
    for (i in 1 until 14) {
        val t = i / 14f
        val px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * tx
        val py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * ty
        val hw = w0 + (w1 - w0) * t
        rings.moveTo(px - hw, py); rings.relativeQuadraticTo(hw, -3 * size, hw * 2, 0f)
    }
    val leaves = Path()
    for (i in 0 until fronds) {
        val ang = ((-170 + (160.0 / (fronds - 1)) * i + (r() - 0.5) * 14) * (PI / 180)).toFloat()
        val len = ((150 + r() * 70) * size).toFloat()
        val dx = cos(ang); val dy = sin(ang)
        val droop = ((0.35 + r() * 0.3) * len * (1 - abs(dy) * 0.4)).toFloat()
        val tipX = tx + dx * len; val tipY = ty + dy * len * 0.55f + droop
        val mx = tx + dx * len * 0.5f; val my = ty + dy * len * 0.5f - len * 0.18f
        val px = -dy; val py = dx
        val wl = 26 * size
        leaves.moveTo(tx, ty)
        leaves.quadraticTo(mx + px * wl, my + py * wl, tipX, tipY)
        leaves.quadraticTo(mx - px * wl * 0.35f, my - py * wl * 0.35f + 10 * size, tx, ty)
        leaves.close()
        for (k in 1 until 7) {
            val t = k / 7f
            val lx = (1 - t) * (1 - t) * tx + 2 * (1 - t) * t * mx + t * t * tipX
            val ly = (1 - t) * (1 - t) * ty + 2 * (1 - t) * t * my + t * t * tipY
            val cut = (18 - k * 1.6f) * size
            leaves.moveTo(lx, ly)
            leaves.relativeLineTo(px * -cut * 0.4f + dx * cut * 0.6f, cut)
            leaves.relativeLineTo(4 * size, -cut * 0.2f)
            leaves.close()
        }
    }
    return Palm(trunk, rings, leaves, Offset(tx, ty), 10 * size)
}

private class Block(val shape: Path, val spire: Rect?, val windows: List<Rect>, val neon: Pair<Offset, Offset>?)

private fun skyline(seed: Int): List<Block> {
    val r = rng(seed)
    val out = ArrayList<Block>()
    var x = CX - 1500
    var i = 0
    while (x < CX + 1500) {
        val w = (38 + r() * 70).toFloat()
        val h = (24 + r() * 100 * max(0.15, 1 - abs(x - CX) / 1300.0)).toFloat()
        val step = r() > 0.55; val spire = r() > 0.8; val neon = r() > 0.7
        val top = HORIZON - h
        val shape = Path().apply {
            moveTo(x, HORIZON)
            if (step) {
                lineTo(x, top + 14); lineTo(x + w * 0.15f, top + 14); lineTo(x + w * 0.15f, top + 6)
                lineTo(x + w * 0.3f, top + 6); lineTo(x + w * 0.3f, top); lineTo(x + w * 0.7f, top)
                lineTo(x + w * 0.7f, top + 6); lineTo(x + w * 0.85f, top + 6); lineTo(x + w * 0.85f, top + 14)
                lineTo(x + w, top + 14)
            } else { lineTo(x, top); lineTo(x + w, top) }
            lineTo(x + w, HORIZON); close()
        }
        val rows = floor((h - 20) / 14).toInt(); val cols = floor((w - 6) / 12).toInt()
        val lit = ArrayList<Rect>()
        for (rr in 0 until rows) for (cc in 0 until cols) if ((rr * 7 + cc * 3 + i) % 5 == 0) {
            lit.add(Rect(Offset(x + 5 + cc * 12, top + 22 + rr * 14), Size(4f, 5f)))
        }
        out.add(Block(
            shape, if (spire) Rect(Offset(x + w / 2 - 1.5f, top - 26), Size(3f, 26f)) else null, lit,
            if (neon) Offset(x + 4, top + 16) to Offset(x + w - 4, top + 16) else null,
        ))
        x += w + (r() * 10).toFloat(); i++
    }
    return out
}

private class Scene(val city: List<Block>, val stars: List<FloatArray>, val sun: Path, val palms: List<Palm>)

private fun buildScene(): Scene {
    val r = rng(9)
    val stars = List(170) { floatArrayOf((r() * W).toFloat(), (r() * 360).toFloat(), (0.6 + r() * 1.7).toFloat(), (r() * 4).toFloat()) }
    val sunCy = HORIZON - 50; val sunR = 250f
    val disc = Path().apply { addOval(Rect(Offset(CX, sunCy), sunR)) }
    val cuts = Path().apply { for (i in 0 until 7) addRect(Rect(Offset(CX - sunR, sunCy - 150 + i * 30), Size(sunR * 2, 4f + i * 3))) }
    val above = Path().apply { addRect(Rect(0f, 0f, W, HORIZON)) }
    val sun = Path.combine(PathOperation.Intersect, Path.combine(PathOperation.Difference, disc, cuts), above)
    val palms = listOf(
        palm(90f, H + 20, 600f, 140f, 10, 1.2f, 7),
        palm(300f, H + 40, 420f, 70f, 9, 0.82f, 11),
    )
    return Scene(skyline(42), stars, sun, palms)
}

private fun col(v: Long, a: Float = 1f) = Color(v).copy(alpha = a)

/**
 * The Vice sunset, cropped to fill [modifier] by height so the horizon sits at
 * the same place on any width. [fadeTo] blends the bottom into the page.
 */
@Composable
fun ViceBackdrop(modifier: Modifier, opts: ViceOpts, fadeTo: Color?, palmScale: Float = 0.5f) {
    val scene = remember { buildScene() }
    val v = Vice.variants.getValue(opts.variant)
    val (na, _, teal) = Vice.neonColors(opts)
    val glow = opts.glow / 100f
    val phase = if (opts.motion) {
        val p by rememberInfiniteTransition(label = "vice").animateFloat(0f, 1f, infiniteRepeatable(tween(12000, easing = LinearEasing), RepeatMode.Restart), label = "p")
        p
    } else 0.25f
    val tau = (2 * PI).toFloat()

    Canvas(modifier) {
        val s = size.height / H
        val ox = (size.width - W * s) / 2
        val visL = -ox / s - 10; val visR = (size.width - ox) / s + 10
        translate(ox, 0f) {
            scale(s, s, pivot = Offset.Zero) {
                // Sky
                drawRect(Brush.verticalGradient(v.sky.map { col(it) }, 0f, HORIZON), Offset(visL, 0f), Size(visR - visL, HORIZON + 2))
                if (v.stars) scene.stars.forEach { st ->
                    if (st[0] < visL || st[0] > visR) return@forEach
                    val tw = 0.55f + 0.45f * sin(tau * (phase * 3 + st[3] / 4f))
                    drawCircle(Color.White.copy(alpha = ((0.3f + st[2] / 2.3f * 0.5f) * tw).coerceIn(0f, 1f)), st[2], Offset(st[0], st[1]))
                }
                // Halo and sun
                val sunCy = HORIZON - 50
                val pulse = 0.85f + 0.15f * sin(tau * phase * 2)
                drawCircle(
                    Brush.radialGradient(
                        0f to col(v.sun[1], 0.55f * (0.4f + glow) * pulse), 0.45f to col(v.sun[2], 0.22f * (0.4f + glow) * pulse), 1f to Color.Transparent,
                        center = Offset(CX, sunCy), radius = 250f * 2.6f,
                    ),
                    250f * 2.6f, Offset(CX, sunCy),
                )
                val bob = sin(tau * phase) * 6f
                clipRect(0f, 0f, W, HORIZON) {
                    translate(0f, bob) {
                        drawPath(scene.sun, Brush.verticalGradient(0f to col(v.sun[0]), 0.55f to col(v.sun[1]), 1f to col(v.sun[2]), startY = sunCy - 250, endY = sunCy + 250))
                    }
                }
                // Skyline
                if (opts.skyline) scene.city.forEachIndexed { i, b ->
                    val bounds = b.shape.getBounds()
                    if (bounds.right < visL || bounds.left > visR) return@forEachIndexed
                    drawPath(b.shape, col(v.city))
                    b.spire?.let { drawRect(col(v.city), it.topLeft, it.size) }
                    val lit = col(v.sun[0], if (v.dark) 0.5f else 0.35f)
                    b.windows.forEach { w -> drawRect(lit, w.topLeft, w.size) }
                    b.neon?.let { (p0, p1) ->
                        val flick = 0.65f + 0.35f * sin(tau * (phase * 4 + (i % 5) * 0.17f))
                        val nc = if (i % 2 == 1) teal else na
                        if (glow > 0f) drawLine(nc.copy(alpha = 0.25f * glow * flick), p0, p1, 9f, StrokeCap.Round)
                        drawLine(nc.copy(alpha = flick), p0, p1, 2.4f, StrokeCap.Round)
                    }
                }
                // Sea, reflection, swell
                drawRect(Brush.verticalGradient(v.sea.map { col(it) }, HORIZON, H), Offset(visL, HORIZON), Size(visR - visL, H - HORIZON))
                drawRect(col(v.sun[1], 0.55f), Offset(visL, HORIZON), Size(visR - visL, 2f))
                for (i in 0 until 14) {
                    val y = HORIZON + 10 + i * i * 1.2f + i * 7
                    val half = (250f * 0.95f) * (1 - i / 20f) + sin(i * 1.7f) * 22
                    val sh = 0.7f + 0.3f * sin(tau * (phase * 3 + (i % 4) * 0.1f))
                    drawRoundRect(
                        col(if (i % 3 != 0) v.sun[1] else v.sun[2], ((0.75f - i * 0.045f) * sh).coerceIn(0f, 1f)),
                        Offset(CX - half, y), Size(half * 2, 2 + i * 0.4f), androidx.compose.ui.geometry.CornerRadius(2f),
                    )
                }
                for (i in 0 until 6) {
                    val y = HORIZON + 46 + i * 42
                    val p = Path().apply { moveTo(0f, y); quadraticTo(1000f, y - 7, 2000f, y); quadraticTo(3000f, y + 7, 4000f, y) }
                    drawPath(p, teal.copy(alpha = 0.12f + i * 0.02f), style = Stroke(1.5f))
                }
            }
        }
        // Palms pinned to both edges
        val ps = s * palmScale
        drawPalms(scene.palms, v, ps, mirror = false, phase, tau, 0f)
        drawPalms(scene.palms, v, ps, mirror = true, phase, tau, 2.1f)
        // Fade into the page
        if (fadeTo != null) drawRect(Brush.verticalGradient(0f to Color.Transparent, 0.62f to Color.Transparent, 1f to fadeTo, startY = 0f, endY = size.height))
    }
}

private fun DrawScope.drawPalms(palms: List<Palm>, v: ViceVariant, ps: Float, mirror: Boolean, phase: Float, tau: Float, delay: Float) {
    val fill = col(v.palm)
    val ringC = col(v.sky[1], 0.25f)
    translate(if (mirror) size.width else 0f, size.height - H * ps) {
        scale(if (mirror) -ps else ps, ps, pivot = Offset.Zero) {
            palms.forEachIndexed { i, p ->
                drawPath(p.trunk, fill)
                drawPath(p.rings, ringC, style = Stroke(1.2f))
                val sway = sin(tau * phase * 2 + i * 0.9f + delay) * 2.2f
                rotate(sway, pivot = p.crown) {
                    drawPath(p.leaves, fill)
                    drawCircle(fill, p.crownR * (if (i == 0) 1.2f else 0.8f), p.crown)
                }
            }
        }
    }
}

// ============================================================================ text helpers

/** Bebas Neue for headings when Vice's retro fonts are on. */
fun viceHeading(base: androidx.compose.ui.text.TextStyle, sizeSp: Float): androidx.compose.ui.text.TextStyle {
    val o = ThemePrefs.vice ?: return base
    if (!o.fonts) return base
    return base.copy(fontFamily = Vice.Display, fontWeight = FontWeight.Normal, fontSize = androidx.compose.ui.unit.TextUnit(sizeSp, androidx.compose.ui.unit.TextUnitType.Sp), letterSpacing = androidx.compose.ui.unit.TextUnit(1.2f, androidx.compose.ui.unit.TextUnitType.Sp))
}

// ============================================================================ customizer

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ViceCustomizer(browser: Browser) {
    val c = V.c
    val o = ThemePrefs.vice ?: return
    fun set(n: ViceOpts) = VastraThemes.applyVice(browser, n)
    Column(Modifier.padding(horizontal = 22.dp).padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(16.dp)) {
        Text("Mood", style = VType.small, color = c.ink3)
        Spacer(Modifier.height(8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Vice.variants.forEach { (id, v) -> Chip(v.name, selected = o.variant == id) { set(o.copy(variant = id)) } }
        }
        Spacer(Modifier.height(14.dp))
        Text("Neon", style = VType.small, color = c.ink3)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Vice.neons.forEach { (id, n) ->
                val sel = o.neon == id
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.press { set(o.copy(neon = id)) }) {
                    Box(
                        Modifier.size(36.dp).clip(CircleShape)
                            .background(Brush.linearGradient(listOf(Color(n.a[0], n.a[1], n.a[2]), Color(n.b[0], n.b[1], n.b[2]))))
                            .border(if (sel) 2.dp else 0.dp, if (sel) c.ink else Color.Transparent, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) { if (sel) Icon(VIcons.Check, null, Modifier.size(16.dp), tint = Color.White) }
                    Spacer(Modifier.height(4.dp))
                    Text(n.name, style = VType.small, color = if (sel) c.ink else c.ink3)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Glow", style = VType.small, color = c.ink3, modifier = Modifier.width(54.dp))
            Slider(
                value = o.glow.toFloat(), onValueChange = { ThemePrefs.vice = o.copy(glow = it.toInt()) },
                onValueChangeFinished = { ThemePrefs.vice?.let { set(it) } }, valueRange = 0f..100f,
                colors = SliderDefaults.colors(thumbColor = c.ember, activeTrackColor = c.ember, inactiveTrackColor = c.line),
                modifier = Modifier.weight(1f),
            )
        }
        ViceSwitch("Retro fonts", "Bebas Neue headings, neon script", o.fonts) { set(o.copy(fonts = it)) }
        ViceSwitch("Motion", "Drifting sun, swaying palms, shimmering water", o.motion) { set(o.copy(motion = it)) }
        ViceSwitch("Skyline", "Art-deco hotels on the horizon", o.skyline) { set(o.copy(skyline = it)) }
    }
}

@Composable
private fun ViceSwitch(title: String, sub: String, on: Boolean, onChange: (Boolean) -> Unit) {
    val c = V.c
    Row(Modifier.fillMaxWidth().press { onChange(!on) }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = VType.label, color = c.ink)
            Text(sub, style = VType.small, color = c.ink3)
        }
        Switch(on, onChange, colors = SwitchDefaults.colors(checkedTrackColor = c.ember, checkedThumbColor = c.onEmber, uncheckedTrackColor = c.line, uncheckedBorderColor = c.line))
    }
}

/** A tiny Vice sunset for the theme swatch. */
@Composable
fun ViceSwatchArt(modifier: Modifier, opts: ViceOpts) {
    val v = Vice.variants.getValue(opts.variant)
    Canvas(modifier) {
        val hz = size.height * 0.66f
        drawRect(Brush.verticalGradient(v.sky.map { col(it) }, 0f, hz), size = Size(size.width, hz))
        val r = size.height * 0.3f
        val cx = size.width / 2; val cy = hz - r * 0.15f
        clipRect(0f, 0f, size.width, hz) {
            drawCircle(Brush.verticalGradient(listOf(col(v.sun[0]), col(v.sun[1]), col(v.sun[2])), cy - r, cy + r), r, Offset(cx, cy))
        }
        for (i in 0 until 3) {
            val y = cy - r * 0.15f + i * r * 0.28f
            drawRect(col(v.sky[2]), Offset(cx - r, y), Size(r * 2, 1.2f + i))
        }
        drawRect(Brush.verticalGradient(v.sea.map { col(it) }, hz, size.height), Offset(0f, hz), Size(size.width, size.height - hz))
        drawRect(col(v.sun[1], 0.7f), Offset(cx - r * 0.8f, hz + 3), Size(r * 1.6f, 1.5f))
        drawRect(col(v.sun[1], 0.5f), Offset(cx - r * 0.55f, hz + 7), Size(r * 1.1f, 1.5f))
    }
}
