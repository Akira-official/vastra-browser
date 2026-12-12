package online.vyomagroup.vastra.ui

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import online.vyomagroup.vastra.browser.Browser
import kotlin.math.pow

/**
 * Themes, the same catalog as Vastra for PC: Vastra's own looks plus solid
 * colours (dark and light) and your own colour. One palette drives the bar,
 * tab switcher, Home, sheets and the accent together.
 */
data class ThemeSpec(val id: String, val name: String, val base: String? = null, val accent: String? = null, val mode: String? = null)

object VastraThemes {
    val vastra = listOf(
        ThemeSpec("vastra", "Vastra", mode = "system"),
        ThemeSpec("vastra-paper", "Paper", mode = "light"),
        ThemeSpec("vastra-night", "Night loom", mode = "dark"),
    )
    // Same ids, colours and names as SOLID_THEMES in the desktop app.
    val solid = listOf(
        ThemeSpec("solid-maroon", "Maroon", "#4a1622", "#f5b041"),
        ThemeSpec("solid-midnight", "Midnight", "#10162a", "#8b9cff"),
        ThemeSpec("solid-ocean", "Ocean", "#0e3247", "#38d0c8"),
        ThemeSpec("solid-forest", "Forest", "#173326", "#8fd36b"),
        ThemeSpec("solid-plum", "Plum", "#33193f", "#f08ad0"),
        ThemeSpec("solid-mocha", "Mocha", "#33251d", "#e8a86a"),
        ThemeSpec("solid-graphite", "Graphite", "#1f2023", "#f97316"),
        ThemeSpec("solid-black", "Black", "#0a0a0b", "#fafafa"),
        ThemeSpec("solid-paper", "Paper white", "#e9e7e1", "#ea580c"),
        ThemeSpec("solid-sand", "Sand", "#e7d9c2", "#b45309"),
        ThemeSpec("solid-blush", "Blush", "#f1d3d8", "#be123c"),
        ThemeSpec("solid-mint", "Mint", "#cfe8d8", "#047857"),
        ThemeSpec("solid-sky", "Sky", "#cfe2f3", "#1d4ed8"),
        ThemeSpec("solid-lavender", "Lavender", "#ded5f2", "#6d28d9"),
    )

    val signature = listOf(ThemeSpec(Vice.ID, "Vice"))

    fun find(id: String, customBase: String?, customAccent: String?): ThemeSpec? =
        if (id == "custom" && customBase != null) ThemeSpec("custom", "Your colour", customBase, customAccent)
        else (signature + vastra + solid).firstOrNull { it.id == id }

    // ---------------------------------------------------------------- colour math (ported from themes.js)
    private fun rgb(hex: String?): IntArray? {
        val h = hex?.trim()?.removePrefix("#") ?: return null
        val full = when (h.length) { 3 -> h.map { "$it$it" }.joinToString(""); 6 -> h; else -> return null }
        val n = full.toLongOrNull(16) ?: return null
        return intArrayOf(((n shr 16) and 255).toInt(), ((n shr 8) and 255).toInt(), (n and 255).toInt())
    }
    private fun mix(a: IntArray, b: IntArray, t: Double) = IntArray(3) { i -> Math.round(a[i] * (1 - t) + b[i] * t).toInt() }
    private val WHITE = intArrayOf(255, 255, 255)
    private val BLACK = intArrayOf(0, 0, 0)
    private val NEAR_BLACK = intArrayOf(24, 20, 16)
    private fun lum(c: IntArray): Double {
        fun f(v: Int): Double { val s = v / 255.0; return if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4) }
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
    }
    private fun ratio(a: IntArray, b: IntArray): Double { val (x, y) = listOf(lum(a), lum(b)).sortedDescending(); return (x + 0.05) / (y + 0.05) }
    fun isDark(c: IntArray) = ratio(WHITE, c) >= ratio(BLACK, c)
    private fun onColor(c: IntArray) = if (ratio(NEAR_BLACK, c) > ratio(WHITE, c)) NEAR_BLACK else WHITE
    private fun col(c: IntArray, a: Float = 1f) = Color(c[0], c[1], c[2]).copy(alpha = a)

    fun isDarkBase(hex: String?) = rgb(hex)?.let { isDark(it) } ?: true

    /** A full Vastra palette from one base colour, readable at every level. */
    fun palette(baseHex: String, accentHex: String?): VastraColors {
        val picked = rgb(baseHex) ?: intArrayOf(18, 26, 43)
        val dark = isDark(picked)
        var base = picked
        repeat(24) {
            if (if (dark) lum(base) <= 0.06 else lum(base) >= 0.5) return@repeat
            base = mix(base, if (dark) BLACK else WHITE, 0.1)
        }
        val accent = rgb(accentHex) ?: if (dark) intArrayOf(245, 158, 11) else intArrayOf(234, 88, 12)
        return if (dark) VastraColors(
            paper = col(mix(base, WHITE, 0.05)), paper2 = col(mix(base, WHITE, 0.08)), card = col(mix(base, WHITE, 0.11)),
            ink = col(mix(WHITE, base, 0.06)), ink2 = col(mix(WHITE, base, 0.32)), ink3 = col(mix(WHITE, base, 0.48)),
            line = col(mix(base, WHITE, 0.2)), ember = col(accent), emberSoft = col(accent, 0.14f), onEmber = col(onColor(accent)), isDark = true,
        ) else VastraColors(
            paper = col(mix(base, WHITE, 0.55)), paper2 = col(mix(base, WHITE, 0.7)), card = col(mix(base, WHITE, 0.86)),
            ink = col(mix(BLACK, base, 0.12)), ink2 = col(mix(BLACK, base, 0.42)), ink3 = col(mix(BLACK, base, 0.55)),
            line = col(mix(mix(base, BLACK, 0.18), WHITE, 0.25)), ember = col(accent), emberSoft = col(accent, 0.12f), onEmber = col(onColor(accent)), isDark = false,
        )
    }

    /** Hue 0–360 + light/dark → a pleasant base colour for "Your colour". */
    fun baseFromHue(hue: Float, dark: Boolean): String {
        val c = android.graphics.Color.HSVToColor(floatArrayOf(hue, if (dark) 0.55f else 0.16f, if (dark) 0.22f else 0.93f))
        return String.format("#%06x", c and 0xFFFFFF)
    }
    fun accentFromHue(hue: Float, dark: Boolean): String {
        val c = android.graphics.Color.HSVToColor(floatArrayOf((hue + 28f) % 360f, if (dark) 0.55f else 0.85f, if (dark) 0.98f else 0.62f))
        return String.format("#%06x", c and 0xFFFFFF)
    }

    /** Apply a theme everywhere: palette for Vastra's UI, light/dark for status bar and sites. */
    fun apply(browser: Browser, spec: ThemeSpec) {
        val store = browser.store
        if (spec.id == Vice.ID) { applyVice(browser, ViceOpts.from(store.viceJson)); return }
        ThemePrefs.vice = null
        if (spec.base != null) {
            ThemePrefs.palette = palette(spec.base, spec.accent)
            store.updateTheme(if (isDarkBase(spec.base)) "dark" else "light")
        } else {
            ThemePrefs.palette = null
            store.updateTheme(spec.mode ?: "system")
        }
        store.updateThemeId(spec.id, if (spec.id == "custom") spec.base else store.customThemeBase, if (spec.id == "custom") spec.accent else store.customThemeAccent)
        browser.applyPageFeatures()
    }

    /** Vice with these options: its own palette, light or dark by mood. */
    fun applyVice(browser: Browser, o: ViceOpts) {
        val store = browser.store
        ThemePrefs.vice = o
        ThemePrefs.palette = Vice.palette(o)
        store.updateVice(o.toJson())
        store.updateTheme(if (Vice.variants.getValue(o.variant).dark) "dark" else "light")
        store.updateThemeId(Vice.ID, store.customThemeBase, store.customThemeAccent)
        browser.applyPageFeatures()
    }

    /** Restore the saved theme at start-up. */
    fun restore(browser: Browser) {
        val store = browser.store
        if (store.themeId == Vice.ID) {
            val o = ViceOpts.from(store.viceJson)
            ThemePrefs.vice = o; ThemePrefs.palette = Vice.palette(o); return
        }
        ThemePrefs.vice = null
        val spec = find(store.themeId, store.customThemeBase, store.customThemeAccent)
        ThemePrefs.palette = spec?.base?.let { palette(it, spec.accent) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ThemesSheet(browser: Browser, visible: Boolean, onDismiss: () -> Unit) {
    val c = V.c
    val store = browser.store
    VSheet(visible, onDismiss) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 18.dp)) {
            Text("Themes", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp))
            Text("One tap changes the bar, tabs, Home and the accent together. Same themes as Vastra for PC.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))

            ThemeGroup("Signature")
            Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                val sel = store.themeId == Vice.ID
                val opts = ThemePrefs.vice ?: ViceOpts.from(store.viceJson)
                Column(Modifier.width(150.dp).press { VastraThemes.apply(browser, VastraThemes.signature[0]) }, horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        Modifier.size(width = 146.dp, height = 64.dp).clip(RoundedCornerShape(14.dp))
                            .border(if (sel) 2.dp else 1.dp, if (sel) c.ember else c.line, RoundedCornerShape(14.dp)),
                    ) {
                        ViceSwatchArt(Modifier.matchParentSize(), opts)
                        if (sel) Box(Modifier.align(Alignment.TopStart).padding(6.dp).size(16.dp).clip(CircleShape).background(c.ember), contentAlignment = Alignment.Center) {
                            Icon(VIcons.Check, null, Modifier.size(11.dp), tint = c.onEmber)
                        }
                    }
                    Spacer(Modifier.height(5.dp))
                    Text("Vice", style = VType.small, color = if (sel) c.ink else c.ink2, maxLines = 1)
                }
                Spacer(Modifier.width(12.dp))
                Text("Neon sunset: four moods, glowing neon, retro fonts and a living sunset on Home.", style = VType.small, color = c.ink3, modifier = Modifier.weight(1f))
            }
            if (store.themeId == Vice.ID) ViceCustomizer(browser)

            ThemeGroup("Vastra")
            FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                VastraThemes.vastra.forEach { t ->
                    val swatch = when (t.mode) { "light" -> LightPaper; "dark" -> NightLoom; else -> null }
                    ThemeSwatch(t.name, store.themeId == t.id, top = swatch?.paper ?: LightPaper.paper, bottom = swatch?.paper ?: NightLoom.paper, accent = (swatch ?: LightPaper).ember) {
                        VastraThemes.apply(browser, t)
                    }
                }
            }
            ThemeGroup("Dark colours")
            FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                VastraThemes.solid.filter { VastraThemes.isDarkBase(it.base) }.forEach { t -> SolidSwatch(browser, t) }
            }
            ThemeGroup("Light colours")
            FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                VastraThemes.solid.filterNot { VastraThemes.isDarkBase(it.base) }.forEach { t -> SolidSwatch(browser, t) }
            }

            ThemeGroup("Your colour")
            var hue by remember { mutableFloatStateOf(store.customThemeHue) }
            var dark by remember { mutableStateOf(store.customThemeBase?.let { VastraThemes.isDarkBase(it) } ?: true) }
            val previewBase = VastraThemes.baseFromHue(hue, dark)
            val preview = VastraThemes.palette(previewBase, VastraThemes.accentFromHue(hue, dark))
            Column(Modifier.padding(horizontal = 22.dp)) {
                // The rainbow is the slider's track; the handle rides on it.
                Box(Modifier.fillMaxWidth().height(44.dp), contentAlignment = Alignment.Center) {
                    Box(
                        Modifier.fillMaxWidth().padding(horizontal = 10.dp).height(18.dp).clip(RoundedCornerShape(9.dp))
                            .background(Brush.horizontalGradient((0..6).map { Color.hsv(it * 60f % 360f, 0.7f, 0.85f) })),
                    )
                    Slider(
                        value = hue, onValueChange = { hue = it }, valueRange = 0f..359f,
                        colors = SliderDefaults.colors(
                            thumbColor = Color.White, activeTrackColor = Color.Transparent, inactiveTrackColor = Color.Transparent,
                            activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Chip("Dark", selected = dark) { dark = true }
                    Chip("Light", selected = !dark) { dark = false }
                    Spacer(Modifier.weight(1f))
                    Box(Modifier.size(width = 54.dp, height = 34.dp).clip(RoundedCornerShape(10.dp)).background(preview.paper).border(1.dp, preview.line, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                        Box(Modifier.size(14.dp).clip(CircleShape).background(preview.ember))
                    }
                    Chip(if (store.themeId == "custom") "Update" else "Use it", selected = true) {
                        store.customThemeHue = hue
                        VastraThemes.apply(browser, ThemeSpec("custom", "Your colour", previewBase, VastraThemes.accentFromHue(hue, dark)))
                    }
                }
            }
        }
    }
}

@Composable
private fun ThemeGroup(title: String) {
    Text(title.uppercase(), style = VType.eyebrow, color = V.c.ink3, modifier = Modifier.padding(start = 22.dp, top = 18.dp, bottom = 8.dp))
}

@Composable
private fun SolidSwatch(browser: Browser, t: ThemeSpec) {
    val p = VastraThemes.palette(t.base!!, t.accent)
    ThemeSwatch(t.name, browser.store.themeId == t.id, top = p.paper, bottom = p.card, accent = p.ember) { VastraThemes.apply(browser, t) }
}

@Composable
private fun ThemeSwatch(name: String, selected: Boolean, top: Color, bottom: Color, accent: Color, onClick: () -> Unit) {
    val c = V.c
    Column(Modifier.width(76.dp).press(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier.size(width = 72.dp, height = 52.dp).clip(RoundedCornerShape(14.dp))
                .background(Brush.linearGradient(listOf(top, bottom)))
                .border(if (selected) 2.dp else 1.dp, if (selected) c.ember else c.line, RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.BottomEnd,
        ) {
            Box(Modifier.padding(7.dp).size(14.dp).clip(CircleShape).background(accent))
            if (selected) Box(Modifier.align(Alignment.TopStart).padding(6.dp).size(16.dp).clip(CircleShape).background(c.ember), contentAlignment = Alignment.Center) {
                Icon(VIcons.Check, null, Modifier.size(11.dp), tint = c.onEmber)
            }
        }
        Spacer(Modifier.height(5.dp))
        Text(name, style = VType.small, color = if (selected) c.ink else c.ink2, maxLines = 1)
    }
}
