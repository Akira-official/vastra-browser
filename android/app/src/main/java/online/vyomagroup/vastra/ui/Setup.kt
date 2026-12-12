package online.vyomagroup.vastra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.vyomagroup.vastra.R
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.data.Engine
import online.vyomagroup.vastra.helix.providerOf

private const val STEPS = 7 // welcome, profile, look, search, privacy, helix, default

/**
 * First-run setup. One idea per screen, every step skippable, no account.
 * It ends on a home screen that already feels like yours.
 */
@Composable
fun SetupFlow(browser: Browser, isDefaultBrowser: () -> Boolean, onMakeDefault: () -> Unit, onDone: (openUrl: String?) -> Unit) {
    val store = browser.store
    var step by remember { mutableIntStateOf(0) }
    var forward by remember { mutableStateOf(true) }
    val haptic = LocalHapticFeedback.current
    fun go(to: Int) {
        haptic.performHapticFeedback(HapticFeedbackType.SegmentTick)
        forward = to > step
        if (to >= STEPS) onDone(null) else step = to.coerceAtLeast(0)
    }

    VastraTheme(store.theme) {
        val c = V.c
        Box(Modifier.fillMaxSize().background(c.paper)) {
            WovenThreads(Modifier.fillMaxWidth().height(300.dp).alpha(if (step == 0) 1f else 0.55f), color = c.ember, spark = step == 0)
            Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
                // top: back · progress thread · skip
                Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(48.dp)) { if (step > 0) IconBtn(VIcons.Back, "Back") { go(step - 1) } }
                    ThreadProgress(step, Modifier.weight(1f).padding(horizontal = 10.dp))
                    Box(Modifier.width(72.dp), contentAlignment = Alignment.CenterEnd) {
                        if (step in 1 until STEPS) Text("Skip", style = VType.label, color = c.ink3, modifier = Modifier.press { go(step + 1) }.padding(12.dp))
                    }
                }
                AnimatedContent(
                    step, Modifier.weight(1f),
                    transitionSpec = {
                        val dir = if (forward) 1 else -1
                        (slideInHorizontally(vSpring()) { it / 4 * dir } + fadeIn(tween(220, 60))) togetherWith
                            (slideOutHorizontally(vSpring()) { -it / 4 * dir } + fadeOut(tween(140)))
                    },
                    label = "setup",
                ) { s ->
                    when (s) {
                        0 -> Welcome { go(1) }
                        1 -> ProfileStep(browser) { go(2) }
                        2 -> LookStep(store.theme, onPick = { m -> VastraThemes.apply(browser, VastraThemes.vastra.first { it.mode == m }) }) { go(3) }
                        3 -> SearchStep(store.engine, onPick = { store.updateEngine(it) }) { go(4) }
                        4 -> PrivacyStep(store.strictBlocking, onToggle = { browser.setStrict(it) }) { go(5) }
                        5 -> HelixStep(browser, onNext = { go(6) }, onGetKey = { onDone(providerOf("gemini").keyUrl) })
                        else -> DefaultStep(isDefaultBrowser, onMakeDefault) { go(7) }
                    }
                }
            }
        }
        BackHandler(enabled = step > 0) { go(step - 1) }
    }
}

/** A single ember thread that weaves further across with each step. */
@Composable
private fun ThreadProgress(step: Int, modifier: Modifier) {
    val c = V.c
    val p by animateFloatAsState((step + 1f) / STEPS, vSpring(), label = "progress")
    Canvas(modifier.height(10.dp)) {
        val y = size.height / 2
        drawLine(c.line, androidx.compose.ui.geometry.Offset(0f, y), androidx.compose.ui.geometry.Offset(size.width, y), strokeWidth = 3.dp.toPx(), cap = StrokeCap.Round)
        drawLine(c.ember, androidx.compose.ui.geometry.Offset(0f, y), androidx.compose.ui.geometry.Offset(size.width * p, y), strokeWidth = 3.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(c.ember, 4.5.dp.toPx(), androidx.compose.ui.geometry.Offset(size.width * p, y))
    }
}

/** Shared page layout: big serif title, calm body, content, one primary action. */
@Composable
private fun Page(
    eyebrow: String, title: @Composable () -> Unit, body: String, cta: String, onCta: () -> Unit,
    ctaEnabled: Boolean = true, secondary: Pair<String, () -> Unit>? = null, content: @Composable ColumnScope.() -> Unit = {},
) {
    val c = V.c
    val appear = remember { Animatable(0f) }
    LaunchedEffect(Unit) { appear.animateTo(1f, tween(520, easing = VEase)) }
    Column(Modifier.fillMaxSize().padding(horizontal = 26.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).graphicsLayer { alpha = appear.value; translationY = (1 - appear.value) * 40f }) {
            Spacer(Modifier.height(36.dp))
            Eyebrow(eyebrow, color = c.ember)
            Spacer(Modifier.height(12.dp))
            title()
            Spacer(Modifier.height(12.dp))
            Text(body, style = VType.body, color = c.ink2)
            Spacer(Modifier.height(26.dp))
            content()
            Spacer(Modifier.height(20.dp))
        }
        // Soft fade so scrolling text dissolves into the paper instead of being cut off.
        Box(Modifier.fillMaxWidth().height(28.dp).offset(y = (-28).dp).background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(c.paper.copy(alpha = 0f), c.paper))))
        Spacer(Modifier.height((-28).dp.coerceAtLeast(0.dp)))
        if (secondary != null) Text(secondary.first, style = VType.label, color = c.ink2, textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().press(onClick = secondary.second).padding(14.dp))
        PrimaryButton(cta, Modifier.fillMaxWidth().padding(bottom = 18.dp), enabled = ctaEnabled, onClick = onCta)
    }
}

@Composable
private fun Serif(text: String, accent: String? = null) {
    val c = V.c
    Text(buildAnnotatedString {
        if (accent == null) append(text) else {
            val i = text.indexOf(accent)
            append(text.substring(0, i))
            withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = c.ember)) { append(accent) }
            append(text.substring(i + accent.length))
        }
    }, style = VType.display, color = c.ink)
}

// --------------------------------------------------------------- 0 welcome
@Composable
private fun Welcome(onStart: () -> Unit) {
    val c = V.c
    val logo = remember { Animatable(0f) }
    val words = remember { Animatable(0f) }
    LaunchedEffect(Unit) { logo.animateTo(1f, vSpring()); delay(120); words.animateTo(1f, tween(700, easing = VEase)) }
    val breathe by rememberInfiniteTransition(label = "b").animateFloat(1f, 1.04f, infiniteRepeatable(tween(2400, easing = VEase), RepeatMode.Reverse), label = "s")
    Column(Modifier.fillMaxSize().padding(horizontal = 26.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.weight(1f))
        Image(
            painterResource(R.mipmap.ic_launcher_bg), "Vastra",
            Modifier.size(112.dp).graphicsLayer { scaleX = logo.value * breathe; scaleY = scaleX; alpha = logo.value }.clip(RoundedCornerShape(30.dp)),
        )
        Spacer(Modifier.height(30.dp))
        Column(Modifier.graphicsLayer { alpha = words.value; translationY = (1 - words.value) * 30f }, horizontalAlignment = Alignment.CenterHorizontally) {
            Text(buildAnnotatedString {
                append("The calm browser,\n")
                withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = c.ember)) { append("in your pocket") }
            }, style = VType.display.copy(fontSize = 36.sp, lineHeight = 42.sp), color = c.ink, textAlign = TextAlign.Center)
            Spacer(Modifier.height(16.dp))
            Text("Fast, private and quietly helpful. Let's make it yours. It takes about a minute.",
                style = VType.body, color = c.ink2, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.weight(1f))
        Row(Modifier.alpha(words.value), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
            Fact(VIcons.User, "No sign-up")
            Fact(VIcons.Shield, "Trackers blocked")
            Fact(VIcons.Check, "Free")
        }
        Spacer(Modifier.height(24.dp))
        PrimaryButton("Get started", Modifier.fillMaxWidth().alpha(words.value), icon = VIcons.Forward, onClick = onStart)
        Spacer(Modifier.height(18.dp))
    }
}

@Composable
private fun Fact(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String) {
    val c = V.c
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(14.dp), tint = c.ember)
        Spacer(Modifier.width(5.dp))
        Text(text, style = VType.small, color = c.ink2)
    }
}

// ------------------------------------------------------------------ 1 name
@Composable
private fun NameStep(initial: String, onNext: (String) -> Unit) {
    val c = V.c
    var name by remember { mutableStateOf(initial) }
    val focus = remember { androidx.compose.ui.focus.FocusRequester() }
    LaunchedEffect(Unit) { delay(350); runCatching { focus.requestFocus() } }
    Page("Hello", { Serif("What should we call you?", "call you") },
        "Vastra greets you by name on every new tab. It never leaves this phone.",
        cta = if (name.isBlank()) "Continue without a name" else "Nice to meet you, ${name.trim()}", onCta = { onNext(name) }) {
        Box(Modifier.fillMaxWidth().height(60.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.5.dp, c.ember.copy(alpha = 0.55f), RoundedCornerShape(VShape.pill)).padding(horizontal = 22.dp), contentAlignment = Alignment.CenterStart) {
            if (name.isEmpty()) Text("Your first name", style = VType.body.copy(fontSize = 18.sp), color = c.ink3)
            BasicTextField(name, { name = it.take(30) }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                textStyle = VType.body.copy(fontSize = 18.sp, color = c.ink), cursorBrush = SolidColor(c.ember),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
                keyboardActions = KeyboardActions(onNext = { onNext(name) }))
        }
        Spacer(Modifier.height(22.dp))
        // live preview of the greeting
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                Eyebrow("Preview")
                Spacer(Modifier.height(8.dp))
                Text(buildAnnotatedString {
                    append("Good ")
                    withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = c.ember)) { append(partOfDay()) }
                    append(if (name.isBlank()) "." else ", ${name.trim()}")
                }, style = VType.title, color = c.ink)
            }
        }
    }
}

private fun partOfDay(): String = when (java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)) {
    in 5..11 -> "morning"; in 12..16 -> "afternoon"; in 17..21 -> "evening"; else -> "night"
}

// ------------------------------------------------------------------ 2 look
@Composable
private fun LookStep(current: String, onPick: (String) -> Unit, onNext: () -> Unit) {
    Page("Look", { Serif("Pick your cloth", "cloth") },
        "Paper is warm and light. Night loom is soft and dark. System follows your phone.",
        cta = "Continue", onCta = onNext) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            ThemeTile("system", "System", current, Modifier.weight(1f), onPick)
            ThemeTile("light", "Paper", current, Modifier.weight(1f), onPick)
            ThemeTile("dark", "Night loom", current, Modifier.weight(1f), onPick)
        }
    }
}

@Composable
private fun ThemeTile(id: String, label: String, current: String, modifier: Modifier, onPick: (String) -> Unit) {
    val c = V.c
    val sel = id == current
    val border by animateDpAsState(if (sel) 2.5.dp else 1.dp, vSpring(), label = "b")
    Column(modifier.press { onPick(id) }, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier.fillMaxWidth().height(170.dp).clip(RoundedCornerShape(VShape.card))
                .border(border, if (sel) c.ember else c.line, RoundedCornerShape(VShape.card)),
        ) {
            when (id) {
                "light" -> MiniPhone(LightPaper, Modifier.fillMaxSize())
                "dark" -> MiniPhone(NightLoom, Modifier.fillMaxSize())
                else -> Row(Modifier.fillMaxSize()) {
                    MiniPhone(LightPaper, Modifier.weight(1f).fillMaxSize())
                    MiniPhone(NightLoom, Modifier.weight(1f).fillMaxSize())
                }
            }
            if (sel) Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(22.dp).clip(CircleShape).background(c.ember), contentAlignment = Alignment.Center) {
                Icon(VIcons.Check, null, Modifier.size(13.dp), tint = c.onEmber)
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(label, style = VType.label, color = if (sel) c.ink else c.ink2)
    }
}

/** A tiny sketch of the home screen in a given palette. */
@Composable
private fun MiniPhone(p: VastraColors, modifier: Modifier) {
    Column(modifier.background(p.paper).padding(10.dp)) {
        Box(Modifier.width(44.dp).height(7.dp).clip(RoundedCornerShape(4.dp)).background(p.ink))
        Spacer(Modifier.height(5.dp))
        Box(Modifier.width(30.dp).height(7.dp).clip(RoundedCornerShape(4.dp)).background(p.ember))
        Spacer(Modifier.height(10.dp))
        Box(Modifier.fillMaxWidth().height(14.dp).clip(RoundedCornerShape(7.dp)).background(p.card).border(1.dp, p.line, RoundedCornerShape(7.dp)))
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            Box(Modifier.weight(1f).height(30.dp).clip(RoundedCornerShape(6.dp)).background(p.card))
            Box(Modifier.weight(1f).height(30.dp).clip(RoundedCornerShape(6.dp)).background(p.card))
        }
        Spacer(Modifier.weight(1f))
        Box(Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp)).background(p.paper2))
    }
}

// ---------------------------------------------------------------- 3 search
@Composable
private fun SearchStep(current: Engine, onPick: (Engine) -> Unit, onNext: () -> Unit) {
    val c = V.c
    Page("Search", { Serif("Where should searches go?", "searches") },
        "Anything you type that isn't a web address is searched here. You can change it any time in Settings.",
        cta = "Continue", onCta = onNext) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.card).border(1.dp, c.line, RoundedCornerShape(VShape.card))) {
            Engine.entries.forEachIndexed { i, e ->
                if (i > 0) Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp).height(1.dp).background(c.line))
                val sel = e == current
                Row(Modifier.fillMaxWidth().press { onPick(e) }.padding(horizontal = 18.dp, vertical = 15.dp), verticalAlignment = Alignment.CenterVertically) {
                    Monogram(e.label, 34.dp)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(e.label, style = VType.body, color = c.ink)
                        Text(engineNote(e), style = VType.small, color = c.ink3)
                    }
                    Box(Modifier.size(22.dp).clip(CircleShape).border(2.dp, if (sel) c.ember else c.line, CircleShape), contentAlignment = Alignment.Center) {
                        if (sel) Box(Modifier.size(11.dp).clip(CircleShape).background(c.ember))
                    }
                }
            }
        }
    }
}

private fun engineNote(e: Engine) = when (e) {
    Engine.Google -> "The most familiar results"
    Engine.DuckDuckGo -> "Doesn't track your searches"
    Engine.Bing -> "Microsoft's search"
    Engine.Brave -> "Independent index, private"
    Engine.Startpage -> "Google results, privately"
}

// --------------------------------------------------------------- 4 privacy
@Composable
private fun PrivacyStep(strict: Boolean, onToggle: (Boolean) -> Unit, onNext: () -> Unit) {
    val c = V.c
    val pulse by rememberInfiniteTransition(label = "p").animateFloat(0.9f, 1.08f, infiniteRepeatable(tween(1600, easing = VEase), RepeatMode.Reverse), label = "s")
    Page("Privacy", { Serif("Private by default", "default") },
        "Vastra blocks trackers, cryptominers and fingerprinting on every site, before they load. No account, no analytics, nothing sent to us.",
        cta = "Continue", onCta = onNext) {
        Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(96.dp).graphicsLayer { scaleX = pulse; scaleY = pulse }.clip(CircleShape).background(c.emberSoft))
            Box(Modifier.size(64.dp).clip(CircleShape).background(c.ember), contentAlignment = Alignment.Center) {
                Icon(VIcons.Shield, null, Modifier.size(30.dp), tint = c.onEmber)
            }
        }
        Spacer(Modifier.height(10.dp))
        Card(Modifier.fillMaxWidth(), onClick = { onToggle(!strict) }) {
            Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Strict tracking protection", style = VType.bodyStrong, color = c.ink)
                    Text(if (strict) "Recommended. A rare site may need it off." else "Standard: blocks the worst trackers only.", style = VType.small, color = c.ink3)
                }
                Spacer(Modifier.width(12.dp))
                Toggle(strict)
            }
        }
        Spacer(Modifier.height(12.dp))
        listOf("Private tabs forget everything when closed", "Your Helix key is encrypted by the phone's secure chip", "Updates come straight from vastra.vyomagroup.online").forEach {
            Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(VIcons.Check, null, Modifier.size(16.dp), tint = c.ember)
                Spacer(Modifier.width(10.dp))
                Text(it, style = VType.label, color = c.ink2)
            }
        }
    }
}

// ----------------------------------------------------------------- 5 helix
@Composable
private fun HelixStep(browser: Browser, onNext: () -> Unit, onGetKey: () -> Unit) {
    val c = V.c
    val store = browser.store
    var key by remember { mutableStateOf(store.aiKey) }
    var fromClip by remember { mutableStateOf(false) }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    LaunchedEffect(Unit) {
        owner.lifecycle.currentStateFlow.collect { st ->
            if (st == androidx.lifecycle.Lifecycle.State.RESUMED && key.isBlank()) {
                delay(300)
                val clip = runCatching { (ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).primaryClip?.getItemAt(0)?.text?.toString()?.trim() }.getOrNull().orEmpty()
                if (online.vyomagroup.vastra.helix.detectProvider(clip) != null) { key = clip; fromClip = true }
            }
        }
    }
    val detected = online.vyomagroup.vastra.helix.detectProvider(key)
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val float by rememberInfiniteTransition(label = "f").animateFloat(-4f, 4f, infiniteRepeatable(tween(1800, easing = VEase), RepeatMode.Reverse), label = "y")
    Page("Helix", { Serif("Meet Helix", "Helix") },
        "Your assistant on every page: summarise, explain, translate, or just ask. Helix runs on your own AI key, so your questions go straight to the provider you choose.",
        cta = if (key.isBlank()) "Set up later" else "Save and continue",
        onCta = {
            if (key.isNotBlank()) {
                val p = providerOf(detected ?: "gemini")
                store.setAi(p.id, "", p.defaultModel.ifBlank { store.aiModel }, key)
                // Check the key and pick the best model from the account in the background.
                scope.launch { val err = browser.connectHelix(p.id, key); browser.toast(if (err == null) "Helix is connected" else "Helix: $err") }
            }
            onNext()
        },
        secondary = if (key.isBlank()) "Get a free Gemini key" to onGetKey else null,
    ) {
        Box(Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
            HelixMark(Modifier.offset(y = float.dp), size = 76.dp)
        }
        Spacer(Modifier.height(8.dp))
        Text(
            when { fromClip && detected != null -> "Found the ${providerOf(detected).label} key you copied"; detected != null -> "${providerOf(detected).label} key"; else -> "Your AI key (Gemini's is free from Google AI Studio)" },
            style = VType.label, color = if (fromClip) c.ember else c.ink2, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp),
        )
        Box(Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(16.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(16.dp)).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
            if (key.isEmpty()) Text("Paste your key", style = VType.body, color = c.ink3)
            BasicTextField(key, { key = it.trim() }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.mono.copy(color = c.ink),
                cursorBrush = SolidColor(c.ember), visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false))
        }
        Spacer(Modifier.height(6.dp))
        Text("Works with Gemini, OpenAI, Claude, OpenRouter and Groq keys. Vastra recognises which one you paste. Copy a key and come back: it fills in by itself.", style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp))
    }
}

// --------------------------------------------------------------- 6 default
@Composable
private fun DefaultStep(isDefault: () -> Boolean, onMakeDefault: () -> Unit, onNext: () -> Unit) {
    val c = V.c
    var already by remember { mutableStateOf(isDefault()) }
    // Re-check when the user comes back from Android's chooser.
    LaunchedEffect(Unit) { while (true) { delay(600); already = isDefault() } }
    Page("Last step", { Serif("Open links in Vastra?", "Vastra") },
        "Make Vastra your default browser and links from WhatsApp, Gmail and every other app open here, with trackers already blocked.",
        cta = if (already) "Start browsing" else "Make Vastra default",
        onCta = { if (already) onNext() else onMakeDefault() },
        secondary = if (already) null else "Not now" to onNext,
    ) {
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                listOf("WhatsApp" to "Chat link", "Gmail" to "Newsletter", "Instagram" to "Bio link").forEach { (app, what) ->
                    Row(Modifier.padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                        Monogram(app, 34.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(app, style = VType.label, color = c.ink)
                            Text(what, style = VType.small, color = c.ink3)
                        }
                        Icon(VIcons.Forward, null, Modifier.size(16.dp), tint = c.ink3)
                        Spacer(Modifier.width(8.dp))
                        Box(Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)), contentAlignment = Alignment.Center) {
                            Image(painterResource(R.mipmap.ic_launcher_bg), null, Modifier.fillMaxSize())
                        }
                    }
                }
            }
        }
        if (already) {
            Spacer(Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(VIcons.Check, null, Modifier.size(18.dp), tint = c.ember)
                Spacer(Modifier.width(8.dp))
                Text("Vastra is your default browser", style = VType.label.copy(fontWeight = FontWeight.SemiBold), color = c.ember)
            }
        }
    }
}

// --------------------------------------------------------------- 1 profile
/** One page for who you are: sign in with Google (optional) or just type a name. */
@Composable
private fun ProfileStep(browser: Browser, onNext: () -> Unit) {
    val c = V.c
    val store = browser.store
    val g = browser.google
    val activity = androidx.compose.ui.platform.LocalContext.current as android.app.Activity
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val p = g.profile
    var name by remember { mutableStateOf(store.name) }
    LaunchedEffect(p) { if (p != null && name.isBlank()) name = p.givenName.ifBlank { p.name } }
    fun finish() { store.updateName(name); store.markAskedName(); onNext() }
    Page("Hello", { Serif("What should we call you?", "call you") },
        "Vastra greets you by name on every new tab. Sign in with Google to bring your photo too. Both are optional and stay on this phone.",
        cta = if (name.isBlank()) "Skip for now" else "Nice to meet you, ${name.trim()}", onCta = { finish() },
    ) {
        if (p == null) {
            GoogleButton(busy = g.busy, modifier = Modifier.fillMaxWidth()) { scope.launch { g.signIn(activity) } }
            g.error?.let { Spacer(Modifier.height(8.dp)); Text(it, style = VType.small, color = c.ember) }
            Spacer(Modifier.height(16.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f).height(1.dp).background(c.line))
                Text("or type a name", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 12.dp))
                Box(Modifier.weight(1f).height(1.dp).background(c.line))
            }
            Spacer(Modifier.height(16.dp))
        } else {
            Card(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(g, p.name, 48.dp)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(p.name, style = VType.bodyStrong, color = c.ink)
                        Text(p.email, style = VType.small, color = c.ink3)
                    }
                    Icon(VIcons.Check, null, Modifier.size(18.dp), tint = c.ember)
                }
            }
            Spacer(Modifier.height(16.dp))
        }
        Box(Modifier.fillMaxWidth().height(58.dp).clip(RoundedCornerShape(VShape.pill)).background(c.card).border(1.5.dp, c.ember.copy(alpha = 0.45f), RoundedCornerShape(VShape.pill)).padding(horizontal = 22.dp), contentAlignment = Alignment.CenterStart) {
            if (name.isEmpty()) Text("Your first name", style = VType.body.copy(fontSize = 17.sp), color = c.ink3)
            BasicTextField(name, { name = it.take(30) }, Modifier.fillMaxWidth(), singleLine = true,
                textStyle = VType.body.copy(fontSize = 17.sp, color = c.ink), cursorBrush = SolidColor(c.ember),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { finish() }))
        }
    }
}
