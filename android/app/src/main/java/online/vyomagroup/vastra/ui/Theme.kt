package online.vyomagroup.vastra.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import online.vyomagroup.vastra.R

/** "Paper & Ember" tokens from docs/android-plan.md §6. */
@Immutable
data class VastraColors(
    val paper: Color,
    val paper2: Color,
    val card: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    val line: Color,
    val ember: Color,
    val emberSoft: Color,
    val onEmber: Color,
    val isDark: Boolean,
)

val LightPaper = VastraColors(
    paper = Color(0xFFFAF8F5),
    paper2 = Color(0xFFF3EDE4),
    card = Color(0xFFFDFCFA),
    ink = Color(0xFF1A1714),
    ink2 = Color(0xFF4A4540),
    ink3 = Color(0xFF8A837B),
    line = Color(0xFFE4DED6),
    ember = Color(0xFFE8622A),
    emberSoft = Color(0x17E8622A),
    onEmber = Color(0xFFFFFFFF),
    isDark = false,
)

val NightLoom = VastraColors(
    paper = Color(0xFF14110D),
    paper2 = Color(0xFF1E1A15),
    card = Color(0xFF231E18),
    ink = Color(0xFFF0ECE6),
    ink2 = Color(0xFFB5AEA6),
    ink3 = Color(0xFF7D766E),
    line = Color(0xFF2E2822),
    ember = Color(0xFFF2A65A),
    emberSoft = Color(0x1FF2A65A),
    onEmber = Color(0xFF1A1208),
    isDark = true,
)

/** Private browsing always wears the ink cloth, whatever the theme. */
val PrivateInk = NightLoom.copy(
    paper = Color(0xFF0F0D12),
    paper2 = Color(0xFF17141C),
    card = Color(0xFF1D1924),
    line = Color(0xFF2A2532),
    ember = Color(0xFFB79CFF),
    emberSoft = Color(0x24B79CFF),
    onEmber = Color(0xFF120E1A),
)

private fun dm(w: Int) = Font(
    R.font.dm_sans, FontWeight(w),
    variationSettings = FontVariation.Settings(FontVariation.weight(w), FontVariation.Setting("opsz", 14f)),
)

private fun pf(w: Int, italic: Boolean = false) = Font(
    if (italic) R.font.playfair_italic else R.font.playfair, FontWeight(w),
    if (italic) FontStyle.Italic else FontStyle.Normal,
    variationSettings = FontVariation.Settings(FontVariation.weight(w)),
)

val DmSans = FontFamily(dm(300), dm(400), dm(500), dm(600), dm(700))
val Playfair = FontFamily(pf(400), pf(500), pf(600), pf(700), pf(400, true), pf(500, true), pf(600, true))
val Mono = FontFamily(
    Font(R.font.jetbrains_mono, FontWeight.Normal, variationSettings = FontVariation.Settings(FontVariation.weight(400))),
    Font(R.font.jetbrains_mono, FontWeight.Medium, variationSettings = FontVariation.Settings(FontVariation.weight(500))),
)

object VType {
    val display = TextStyle(fontFamily = Playfair, fontWeight = FontWeight.Medium, fontSize = 34.sp, lineHeight = 40.sp, letterSpacing = (-0.4).sp)
    val title = TextStyle(fontFamily = Playfair, fontWeight = FontWeight.Medium, fontSize = 28.sp, lineHeight = 34.sp, letterSpacing = (-0.2).sp)
    val section = TextStyle(fontFamily = Playfair, fontWeight = FontWeight.Medium, fontSize = 20.sp, lineHeight = 26.sp)
    val body = TextStyle(fontFamily = DmSans, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 23.sp)
    val bodyStrong = body.copy(fontWeight = FontWeight.SemiBold)
    val label = TextStyle(fontFamily = DmSans, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 19.sp)
    val small = TextStyle(fontFamily = DmSans, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.2.sp)
    val eyebrow = TextStyle(fontFamily = DmSans, fontWeight = FontWeight.SemiBold, fontSize = 11.sp, lineHeight = 14.sp, letterSpacing = 1.4.sp)
    val url = TextStyle(fontFamily = DmSans, fontWeight = FontWeight.Medium, fontSize = 15.sp, lineHeight = 20.sp)
    val mono = TextStyle(fontFamily = Mono, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 20.sp)
}

object VShape {
    val card = 18.dp
    val sheet = 28.dp
    val pill = 999.dp
}

/** The desktop's --ease curve. */
val VEase = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

val LocalV = staticCompositionLocalOf { LightPaper }

/** App-wide look switches that every VastraTheme call should respect. */
object ThemePrefs {
    /** Android 12+: the accent follows your wallpaper. Paper and ink stay Vastra. */
    var materialYou by androidx.compose.runtime.mutableStateOf(false)
    /** A solid or custom theme's palette (Themes sheet); null = Vastra's own Paper / Night loom. */
    var palette by androidx.compose.runtime.mutableStateOf<VastraColors?>(null)
    /** Vice signature theme options while Vice is on (null otherwise). */
    var vice by androidx.compose.runtime.mutableStateOf<ViceOpts?>(null)
}

object V {
    val c: VastraColors @Composable get() = LocalV.current
}

@Composable
fun VastraTheme(mode: String = "system", private: Boolean = false, content: @Composable () -> Unit) {
    val dark = when (mode) { "light" -> false; "dark" -> true; else -> isSystemInDarkTheme() }
    val base = if (private) PrivateInk else ThemePrefs.vice?.let { Vice.palette(it) } ?: ThemePrefs.palette ?: if (dark) NightLoom else LightPaper
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val c = if (ThemePrefs.materialYou && ThemePrefs.palette == null && !private && android.os.Build.VERSION.SDK_INT >= 31) {
        val accent = Color(ctx.getColor(if (dark) android.R.color.system_accent1_200 else android.R.color.system_accent1_600))
        base.copy(ember = accent, emberSoft = accent.copy(alpha = if (dark) 0.14f else 0.10f), onEmber = if (dark) Color(0xFF14110D) else Color.White)
    } else base
    val scheme = if (c.isDark) darkColorScheme(
        primary = c.ember, onPrimary = c.onEmber, background = c.paper, onBackground = c.ink,
        surface = c.card, onSurface = c.ink, surfaceVariant = c.paper2, onSurfaceVariant = c.ink2, outline = c.line,
        surfaceContainer = c.card, surfaceContainerHigh = c.card, surfaceContainerLow = c.paper2,
    ) else lightColorScheme(
        primary = c.ember, onPrimary = c.onEmber, background = c.paper, onBackground = c.ink,
        surface = c.card, onSurface = c.ink, surfaceVariant = c.paper2, onSurfaceVariant = c.ink2, outline = c.line,
        surfaceContainer = c.card, surfaceContainerHigh = c.card, surfaceContainerLow = c.paper2,
    )
    CompositionLocalProvider(LocalV provides c) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
