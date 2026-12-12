package online.vyomagroup.vastra.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import online.vyomagroup.vastra.browser.Browser
import online.vyomagroup.vastra.browser.Qr
import online.vyomagroup.vastra.browser.Tab
import online.vyomagroup.vastra.browser.UBLOCK_ID
import online.vyomagroup.vastra.browser.WebApps
import online.vyomagroup.vastra.browser.baseDomain
import online.vyomagroup.vastra.browser.shareableUri
import online.vyomagroup.vastra.data.Address
import online.vyomagroup.vastra.data.Card
import online.vyomagroup.vastra.data.Store
import online.vyomagroup.vastra.data.Visit
import online.vyomagroup.vastra.data.cardBrand
import online.vyomagroup.vastra.data.luhnOk
import org.mozilla.geckoview.WebExtension

// ============================================================================ share

/** Chrome-style share: a QR code anyone can scan, plus copy, save and send. */
@Composable
fun ShareSheet(browser: Browser, onShare: (String, String) -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    val t = browser.shareTab
    VSheet(t != null, { browser.shareTab = null }) {
        val tab = t ?: return@VSheet
        val url = tab.url
        val qr by produceState<Bitmap?>(null, url) { value = withContext(Dispatchers.Default) { Qr.bitmap(url, 640) } }
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SiteIcon(browser, url, tab.title.ifBlank { tab.host }, 42.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(tab.title.ifBlank { tab.host }, style = VType.bodyStrong, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(displayHost(url), style = VType.small, color = c.ink3, maxLines = 1)
            }
        }
        Spacer(Modifier.height(14.dp))
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Box(Modifier.size(232.dp).clip(RoundedCornerShape(24.dp)).background(androidx.compose.ui.graphics.Color.White).border(1.dp, c.line, RoundedCornerShape(24.dp)).padding(14.dp), contentAlignment = Alignment.Center) {
                val b = qr
                if (b != null) Image(b.asImageBitmap(), "QR code for this page", Modifier.fillMaxSize())
                else Breathing(Modifier.size(40.dp))
            }
        }
        Text("Point any phone camera here to open this page", style = VType.small, color = c.ink3, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 10.dp))
        Spacer(Modifier.height(14.dp))
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            RoundAction(VIcons.Copy, "Copy link") {
                (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", url))
                browser.shareTab = null; browser.toast("Link copied")
            }
            RoundAction(VIcons.Qr, "Share QR") {
                Qr.card(url, tab.title, displayHost(url))?.let { card ->
                    val uri = shareableUri(ctx, Qr.png(card), "vastra-qr.png")
                    ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri)
                        .putExtra(Intent.EXTRA_TEXT, url).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share QR code"))
                }
                browser.shareTab = null
            }
            RoundAction(VIcons.Download, "Save QR") {
                val card = Qr.card(url, tab.title, displayHost(url))
                val saved = card?.let { online.vyomagroup.vastra.Saver.saveImage(ctx, online.vyomagroup.vastra.Saver.safeName("QR " + tab.title.ifBlank { tab.host }), it) }
                browser.shareTab = null
                browser.toast(if (saved != null) "QR code saved to Pictures/Vastra" else "Couldn't save the QR code")
            }
            RoundAction(VIcons.Share, "More apps") { browser.shareTab = null; onShare(url, tab.title) }
        }
        Spacer(Modifier.height(18.dp))
    }
}

@Composable
fun RoundAction(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, accent: Boolean = false, onClick: () -> Unit) {
    val c = V.c
    Column(Modifier.width(78.dp).padding(vertical = 4.dp).press(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(52.dp).clip(CircleShape).background(if (accent) c.emberSoft else c.paper2), contentAlignment = Alignment.Center) {
            Icon(icon, label, Modifier.size(21.dp), tint = if (accent) c.ember else c.ink)
        }
        Spacer(Modifier.height(6.dp))
        Text(label, style = VType.small, color = c.ink2, maxLines = 1)
    }
}

// =========================================================================== install

/** "Install app": the site's own icon and name, one tap to put it on the Home screen. */
@Composable
fun InstallSheet(browser: Browser) {
    val c = V.c
    val ctx = LocalContext.current
    val t = browser.installTab
    VSheet(t != null, { browser.installTab = null }) {
        val tab = t ?: return@VSheet
        val info = remember(tab.id, tab.manifest) { WebApps.info(tab) }
        var name by remember(tab.id) { mutableStateOf(info.name) }
        val icon by produceState<Pair<Bitmap?, Boolean>?>(null, tab.id) { value = WebApps.icon(browser, info, tab.host) }
        val launcher = remember(icon, name) { icon?.let { (b, m) -> WebApps.launcherIcon(b, m, name, info.background) } }
        Text(if (info.fromManifest) "Install app" else "Add to Home screen", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
        Text(
            if (info.fromManifest) "${info.name} opens full-screen in its own window, like an app from the Play Store. You stay signed in."
            else "${tab.host} gets its own icon and opens full-screen, without the browser bar. You stay signed in.",
            style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp),
        )
        Spacer(Modifier.height(18.dp))
        Row(Modifier.padding(horizontal = 22.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(64.dp).clip(RoundedCornerShape(20.dp)).background(c.card), contentAlignment = Alignment.Center) {
                val l = launcher
                if (l != null) Image(l.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                else Breathing(Modifier.size(28.dp))
            }
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text("NAME ON YOUR HOME SCREEN", style = VType.eyebrow, color = c.ink3)
                Spacer(Modifier.height(4.dp))
                BasicTextField(name, { name = it.take(30) }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.section.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                Box(Modifier.fillMaxWidth().height(1.dp).background(c.ember.copy(alpha = 0.4f)))
                Spacer(Modifier.height(4.dp))
                Text(displayHost(info.startUrl), style = VType.small, color = c.ink3, maxLines = 1)
            }
        }
        Spacer(Modifier.height(18.dp))
        Row(Modifier.padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GhostButton("Cancel", Modifier.weight(1f)) { browser.installTab = null }
            PrimaryButton(if (info.fromManifest) "Install" else "Add", Modifier.weight(1f), icon = VIcons.Plus, enabled = launcher != null && name.isNotBlank()) {
                val l = launcher ?: return@PrimaryButton
                val ok = WebApps.install(ctx, browser, name.trim(), info.startUrl, l, icon?.first, info.color)
                browser.installTab = null
                if (ok) browser.toast("Look for ${name.trim()} on your Home screen")
                else { browser.store.pinSite(name.trim(), info.startUrl); browser.toast("Your launcher can't add apps, so it's on Vastra's Home instead") }
            }
        }
        Spacer(Modifier.height(18.dp))
    }
}

/** Site apps in Settings: open, or remove. */
@Composable
fun SiteAppsSection(browser: Browser) {
    val c = V.c
    val ctx = LocalContext.current
    val pinned = remember(browser.store.webApps.size) { WebApps.pinnedIds(ctx) }
    val apps = browser.store.webApps.filter { it.id in pinned }
    if (apps.isEmpty()) {
        Text("Open a site, tap ⋮ then Install app. It gets its own icon and window.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        return
    }
    apps.forEach { a ->
        Row(Modifier.fillMaxWidth().clickable { ctx.startActivity(WebApps.launchIntent(ctx, a.id, a.name, a.url, a.color).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NEW_DOCUMENT)) }
            .padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            val bmp = remember(a.id) { runCatching { android.graphics.BitmapFactory.decodeFile(WebApps.iconFile(ctx, a.id).path) }.getOrNull() }
            Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(c.card).border(1.dp, c.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                if (bmp != null) Image(bmp.asImageBitmap(), null, Modifier.size(26.dp)) else Monogram(a.name, 30.dp)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(a.name, style = VType.body, color = c.ink, maxLines = 1)
                Text(displayHost(a.url), style = VType.small, color = c.ink3, maxLines = 1)
            }
            IconBtn(VIcons.Trash, "Remove ${a.name}", tint = c.ink3, size = 40.dp) {
                WebApps.uninstall(ctx, browser, a); browser.toast("${a.name} removed. Clear its greyed-out icon from your Home screen.")
            }
        }
    }
}

// ========================================================================== autofill

/** Saved addresses and cards, right above the keyboard when a checkout field has focus (like Chrome's keyboard accessory). */
@Composable
fun AutofillBar(browser: Browser, modifier: Modifier, onManage: () -> Unit) {
    val c = V.c
    val ask = browser.autofillAsk
    val af = browser.autofill
    val tab = browser.current
    val items: List<Triple<String, String, () -> Unit>> = when {
        ask == null || tab == null || ask.tab !== tab -> emptyList()
        ask.group == "card" -> af.sortedCards().map { cd -> Triple(cd.label, cd.expiry, { browser.fillForm(tab, cd.toFill(), cd.id) }) }
        else -> af.sortedAddresses().map { a -> Triple(a.name.ifBlank { a.line1 }, listOf(a.line1, a.city).filter { it.isNotBlank() }.joinToString(", "), { browser.fillForm(tab, a.toFill(), a.id) }) }
    }
    androidx.compose.animation.AnimatedVisibility(items.isNotEmpty(), modifier, enter = androidx.compose.animation.fadeIn() + androidx.compose.animation.slideInVertically { it }, exit = androidx.compose.animation.fadeOut()) {
        Row(
            Modifier.fillMaxWidth().background(c.card).border(1.dp, c.line).padding(vertical = 6.dp).horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(if (ask?.group == "card") VIcons.Key else VIcons.Home, null, Modifier.padding(start = 4.dp).size(18.dp), tint = c.ember)
            items.forEach { (title, sub, fill) ->
                Column(
                    Modifier.clip(RoundedCornerShape(14.dp)).background(c.emberSoft).press(onClick = fill).padding(horizontal = 14.dp, vertical = 7.dp).widthIn(max = 240.dp),
                ) {
                    Text(title, style = VType.label, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (sub.isNotBlank()) Text(sub, style = VType.small, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Text("Manage", style = VType.label, color = c.ember, modifier = Modifier.clip(RoundedCornerShape(VShape.pill)).press(onClick = onManage).padding(horizontal = 10.dp, vertical = 10.dp))
            IconBtn(VIcons.Close, "Hide", tint = c.ink3, size = 36.dp) { browser.autofillAsk = null }
        }
    }
}

@Composable
fun AutofillSaveSheet(browser: Browser) {
    val c = V.c
    val s = browser.autofillSave
    VSheet(s != null, { browser.autofillSave = null }) {
        val save = s ?: return@VSheet
        val a = save.address; val cd = save.card
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(c.emberSoft), contentAlignment = Alignment.Center) { Icon(if (cd != null) VIcons.Key else VIcons.Home, null, Modifier.size(20.dp), tint = c.ember) }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(if (cd != null) "Save this card?" else "Save this address?", style = VType.section, color = c.ink)
                Text("Next time it fills in one tap", style = VType.small, color = c.ink3)
            }
        }
        Column(Modifier.padding(horizontal = 22.dp, vertical = 14.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(16.dp)) {
            if (a != null) {
                if (a.name.isNotBlank()) Text(a.name, style = VType.bodyStrong, color = c.ink)
                Text(a.summary, style = VType.body, color = c.ink2)
                listOf(a.tel, a.email).filter { it.isNotBlank() }.forEach { Text(it, style = VType.small, color = c.ink3) }
            }
            if (cd != null) {
                Text("${cd.brand} •••• ${cd.last4}", style = VType.bodyStrong, color = c.ink)
                Text(listOf(cd.name, cd.expiry.let { if (it.isNotBlank()) "Expires $it" else "" }).filter { it.isNotBlank() }.joinToString(" · "), style = VType.small, color = c.ink3)
                Spacer(Modifier.height(6.dp))
                Text("The security code (CVV) is never saved.", style = VType.small, color = c.ink3)
            }
        }
        Text("Kept only on this phone, encrypted by its secure hardware.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp))
        Spacer(Modifier.height(14.dp))
        Row(Modifier.padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GhostButton("Not now", Modifier.weight(1f)) { browser.autofillSave = null }
            PrimaryButton("Save", Modifier.weight(1f), icon = VIcons.Check) {
                a?.let { browser.autofill.saveAddress(it) }; cd?.let { browser.autofill.saveCard(it) }
                browser.autofillSave = null; browser.toast(if (cd != null) "Card saved" else "Address saved")
            }
        }
        Spacer(Modifier.height(18.dp))
    }
}

@Composable
fun AutofillScreen(browser: Browser, onPasswords: () -> Unit, onClose: () -> Unit) {
    val c = V.c
    val af = browser.autofill
    var editAddress by remember { mutableStateOf<Address?>(null) }
    var editCard by remember { mutableStateOf<Card?>(null) }
    SubScreen("Passwords & autofill", onClose) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
            Section("Passwords") {
                ListRow(VIcons.Key, "Saved passwords", "${browser.passwords.logins.size} saved · fingerprint protected") { onPasswords() }
            }
            Section("Addresses") {
                ToggleRow("Save and fill addresses", "Name, phone and delivery address, filled into checkout forms in one tap.", af.addressesOn) { af.updateAddressesOn(it); browser.applyAutofill() }
                af.addresses.forEach { a ->
                    ListRow(VIcons.Home, a.name.ifBlank { a.line1.ifBlank { "Address" } }, a.summary.ifBlank { a.email }, trailing = { Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ink3) }) { editAddress = a }
                }
                ListRow(VIcons.Plus, "Add address") { editAddress = Address() }
            }
            Section("Payment cards") {
                ToggleRow("Save and fill cards", "Card number, name and expiry. The security code is never saved.", af.cardsOn) { af.updateCardsOn(it); browser.applyAutofill() }
                af.cards.forEach { cd ->
                    ListRow(VIcons.Key, cd.label, listOf(cd.name, if (cd.expiry.isNotBlank()) "Expires ${cd.expiry}" else "").filter { it.isNotBlank() }.joinToString(" · "),
                        trailing = { Icon(VIcons.ChevronRight, null, Modifier.size(16.dp), tint = c.ink3) }) { editCard = cd }
                }
                ListRow(VIcons.Plus, "Add card") { editCard = Card() }
            }
            Text("Addresses and cards are kept only on this phone, encrypted with a key in its secure hardware. Vastra fills them only when you tap one.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 18.dp))
        }
    }
    editAddress?.let { a -> AddressDialog(a, isNew = af.addresses.none { it.id == a.id }, onDelete = { af.deleteAddress(a); editAddress = null }, onDismiss = { editAddress = null }) { af.saveAddress(it); editAddress = null } }
    editCard?.let { cd -> CardDialog(cd, isNew = af.cards.none { it.id == cd.id }, onDelete = { af.deleteCard(cd); editCard = null }, onDismiss = { editCard = null }) { af.saveCard(it); editCard = null } }
}

@Composable
private fun FormField(label: String, value: String, keyboard: KeyboardType = KeyboardType.Text, caps: KeyboardCapitalization = KeyboardCapitalization.Words, modifier: Modifier = Modifier, onChange: (String) -> Unit) {
    val c = V.c
    Column(modifier.padding(vertical = 5.dp)) {
        Text(label, style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp, bottom = 4.dp))
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(horizontal = 14.dp, vertical = 13.dp)) {
            BasicTextField(value, onChange, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                keyboardOptions = KeyboardOptions(keyboardType = keyboard, capitalization = caps, autoCorrectEnabled = false))
        }
    }
}

@Composable
private fun FormDialog(title: String, onDismiss: () -> Unit, onDelete: (() -> Unit)?, saveEnabled: Boolean, onSave: () -> Unit, content: @Composable () -> Unit) {
    val c = V.c
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.padding(16.dp).widthIn(max = 520.dp).fillMaxWidth().heightIn(max = 640.dp).clip(RoundedCornerShape(VShape.sheet)).background(c.card).padding(22.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = VType.section, color = c.ink, modifier = Modifier.weight(1f))
                if (onDelete != null) IconBtn(VIcons.Trash, "Delete", tint = c.ink3, size = 40.dp, onClick = onDelete)
            }
            Spacer(Modifier.height(8.dp))
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) { content() }
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GhostButton("Cancel", Modifier.weight(1f), onClick = onDismiss)
                PrimaryButton("Save", Modifier.weight(1f), enabled = saveEnabled, onClick = onSave)
            }
        }
    }
}

@Composable
private fun AddressDialog(a: Address, isNew: Boolean, onDelete: () -> Unit, onDismiss: () -> Unit, onSave: (Address) -> Unit) {
    var v by remember(a.id) { mutableStateOf(a) }
    FormDialog(if (isNew) "Add address" else "Edit address", onDismiss, if (isNew) null else onDelete, saveEnabled = !v.isEmpty, onSave = { onSave(v) }) {
        FormField("Full name", v.name) { v = v.copy(name = it) }
        FormField("Mobile number", v.tel, KeyboardType.Phone, KeyboardCapitalization.None) { v = v.copy(tel = it) }
        FormField("Email", v.email, KeyboardType.Email, KeyboardCapitalization.None) { v = v.copy(email = it) }
        FormField("House, flat, building, street", v.line1) { v = v.copy(line1 = it) }
        FormField("Area, landmark (optional)", v.line2) { v = v.copy(line2 = it) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            FormField("City", v.city, modifier = Modifier.weight(1f)) { v = v.copy(city = it) }
            FormField("PIN code", v.zip, KeyboardType.Number, KeyboardCapitalization.None, Modifier.weight(1f)) { v = v.copy(zip = it) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            FormField("State", v.state, modifier = Modifier.weight(1f)) { v = v.copy(state = it) }
            FormField("Country", v.country, modifier = Modifier.weight(1f)) { v = v.copy(country = it) }
        }
        FormField("Company (optional)", v.org) { v = v.copy(org = it) }
    }
}

@Composable
private fun CardDialog(cd: Card, isNew: Boolean, onDelete: () -> Unit, onDismiss: () -> Unit, onSave: (Card) -> Unit) {
    val c = V.c
    var v by remember(cd.id) { mutableStateOf(cd) }
    var number by remember(cd.id) { mutableStateOf(if (isNew) "" else "•••• •••• •••• ${cd.last4}") }
    var exp by remember(cd.id) { mutableStateOf(cd.expiry) }
    val digits = number.filter { it.isDigit() }
    val numberOk = !isNew || luhnOk(digits)
    FormDialog(if (isNew) "Add card" else cd.label, onDismiss, if (isNew) null else onDelete, saveEnabled = numberOk, onSave = {
        val m = Regex("(\\d{1,2})\\s*/\\s*(\\d{2,4})").find(exp)
        var y = m?.groupValues?.get(2)?.toIntOrNull() ?: v.year
        if (y in 1..99) y += 2000
        onSave(v.copy(number = if (isNew) digits else v.number, month = m?.groupValues?.get(1)?.toIntOrNull() ?: v.month, year = y))
    }) {
        if (isNew) {
            FormField("Card number", number, KeyboardType.Number, KeyboardCapitalization.None) { s -> number = s.filter { it.isDigit() }.take(19).chunked(4).joinToString(" ") }
            if (digits.length >= 12) Text(if (luhnOk(digits)) cardBrand(digits) else "That number doesn't look right", style = VType.small, color = if (luhnOk(digits)) c.ember else c.ink3, modifier = Modifier.padding(start = 4.dp))
        } else Text(number, style = VType.mono, color = c.ink2, modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp))
        FormField("Name on card", v.name) { v = v.copy(name = it) }
        FormField("Expiry (MM/YY)", exp, KeyboardType.Number, KeyboardCapitalization.None) { s ->
            val d = s.filter { it.isDigit() }.take(4)
            exp = if (d.length > 2) d.substring(0, 2) + "/" + d.substring(2) else d
        }
        FormField("Nickname (optional)", v.nickname) { v = v.copy(nickname = it) }
        Text("The security code (CVV) is never saved. You type it each time.", style = VType.small, color = c.ink3, modifier = Modifier.padding(top = 6.dp, start = 4.dp))
    }
}

// =========================================================================== add-ons

@Composable
private fun AddonIcon(browser: Browser, ext: WebExtension?, url: String?, size: androidx.compose.ui.unit.Dp, label: String) {
    val c = V.c
    val fromExt = ext?.let { browser.addons.icons[it.id] }
    val fromUrl by produceState<Bitmap?>(null, url) { if (url != null && fromExt == null) value = browser.images.image(url, 128) }
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.28f)).background(c.paper2), contentAlignment = Alignment.Center) {
        val b = fromExt ?: fromUrl
        if (b != null) Image(b.asImageBitmap(), null, Modifier.size(size * 0.72f)) else Monogram(label, size * 0.8f)
    }
}

/** What an add-on asks for, before it goes in. */
@Composable
fun AddonPromptSheet(browser: Browser) {
    val c = V.c
    val p = browser.addons.prompt
    VSheet(p != null, { p?.answer(false, false) }) {
        val pr = p ?: return@VSheet
        var priv by remember(pr) { mutableStateOf(false) }
        val name = pr.ext.metaData.name ?: "This add-on"
        val icon by produceState<Bitmap?>(null, pr) { pr.ext.metaData.icon?.getBitmap(96)?.accept({ value = it }, { }) }
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).clip(RoundedCornerShape(14.dp)).background(c.paper2), contentAlignment = Alignment.Center) {
                icon?.let { Image(it.asImageBitmap(), null, Modifier.size(34.dp)) } ?: Monogram(name, 38.dp)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(when (pr.kind) { "install" -> "Add $name?"; "update" -> "$name needs more access"; else -> "$name asks for more access" }, style = VType.section, color = c.ink)
                pr.ext.metaData.creatorName?.let { Text("by $it", style = VType.small, color = c.ink3) }
            }
        }
        Column(Modifier.padding(horizontal = 22.dp, vertical = 12.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.paper2).padding(16.dp)) {
            if (pr.lines.isEmpty()) Text("It doesn't ask for any special access.", style = VType.body, color = c.ink2)
            else {
                Text("IT WILL BE ABLE TO", style = VType.eyebrow, color = c.ink3)
                Spacer(Modifier.height(8.dp))
                pr.lines.forEach { l ->
                    Row(Modifier.padding(vertical = 3.dp)) {
                        Box(Modifier.padding(top = 8.dp).size(5.dp).clip(CircleShape).background(c.ember))
                        Spacer(Modifier.width(10.dp))
                        Text(l, style = VType.body, color = c.ink)
                    }
                }
            }
        }
        if (pr.kind == "install") Row(Modifier.fillMaxWidth().clickable { priv = !priv }.padding(horizontal = 22.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Also run in private tabs", style = VType.body, color = c.ink, modifier = Modifier.weight(1f))
            Toggle(priv)
        }
        Text("Mozilla reviews and signs add-ons. Only add ones you trust.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        Spacer(Modifier.height(8.dp))
        Row(Modifier.padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GhostButton("Cancel", Modifier.weight(1f)) { pr.answer(false, false) }
            PrimaryButton(if (pr.kind == "install") "Add" else "Allow", Modifier.weight(1f)) { pr.answer(true, priv) }
        }
        Spacer(Modifier.height(18.dp))
    }
}

/** An add-on's own panel (its toolbar popup), shown in a sheet. */
@Composable
fun AddonPopupSheet(browser: Browser) {
    val c = V.c
    val p = browser.addons.popup
    VSheet(p != null, { browser.addons.popup = null }) {
        val pop = p ?: return@VSheet
        Row(Modifier.padding(start = 22.dp, end = 10.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            AddonIcon(browser, pop.ext, null, 32.dp, pop.ext.metaData.name ?: "")
            Spacer(Modifier.width(12.dp))
            Text(pop.ext.metaData.name ?: "Add-on", style = VType.bodyStrong, color = c.ink, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (pop.ext.metaData.optionsPageUrl != null) IconBtn(VIcons.Settings, "Add-on settings", tint = c.ink2, size = 42.dp) { browser.addons.openOptions(pop.ext) }
        }
        Box(Modifier.fillMaxWidth().height(480.dp).background(c.card)) {
            AndroidView(factory = { ctx -> org.mozilla.geckoview.GeckoView(ctx) }, modifier = Modifier.fillMaxSize(), update = { v ->
                if (v.session !== pop.session) {
                    val s = pop.session
                    v.post(object : Runnable {
                        var tries = 0
                        override fun run() {
                            if (v.session === s) return // already showing it (several of these can be queued)
                            if (s.isOpen) { if (v.session != null) v.releaseSession(); v.setSession(s) } else if (tries++ < 60) v.postDelayed(this, 30)
                        }
                    })
                }
            }, onRelease = { v -> runCatching { v.releaseSession() } })
        }
    }
}

@Composable
fun AddonsScreen(browser: Browser, onOpen: (String) -> Unit, onClose: () -> Unit) {
    val c = V.c
    val a = browser.addons
    var detail by remember { mutableStateOf<WebExtension?>(null) }
    LaunchedEffect(Unit) { a.refresh(); a.loadRecommended() }
    SubScreen("Add-ons", onClose) {
        LazyColumn(Modifier.weight(1f)) {
            item {
                Box(Modifier.padding(horizontal = 18.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.emberSoft)) {
                    WovenThreads(Modifier.matchParentSize(), color = c.ember, spark = false)
                    Column(Modifier.padding(18.dp)) {
                        Text("Firefox add-ons, in Vastra", style = VType.section, color = c.ink)
                        Spacer(Modifier.height(4.dp))
                        Text("Dark Reader, SponsorBlock, Bitwarden and more. Chrome on Android can't do this. Every add-on is reviewed and signed by Mozilla.", style = VType.small, color = c.ink2)
                    }
                }
            }
            if (a.installed.isNotEmpty()) {
                item { Eyebrow("ADDED · ${a.installed.size}", Modifier.padding(start = 22.dp, top = 14.dp, bottom = 4.dp), color = c.ember) }
                items(a.installed, key = { "i" + it.id }) { ext ->
                    val on = ext.metaData.enabled
                    Row(Modifier.fillMaxWidth().clickable { detail = ext }.padding(start = 20.dp, end = 12.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        AddonIcon(browser, ext, null, 42.dp, ext.metaData.name ?: "")
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(ext.metaData.name ?: ext.id, style = VType.body, color = if (on) c.ink else c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(if (ext.id == UBLOCK_ID) "Vastra's ad blocker · Block ads" else if (on) (ext.metaData.description ?: "On") else "Off", style = VType.small, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Box(Modifier.press { a.setEnabled(ext, !on) }) { Toggle(on) }
                    }
                }
            }
            item { Eyebrow("RECOMMENDED BY MOZILLA", Modifier.padding(start = 22.dp, top = 18.dp, bottom = 4.dp), color = c.ember) }
            if (a.loading && a.recommended.isEmpty()) item { Box(Modifier.fillMaxWidth().padding(30.dp), contentAlignment = Alignment.Center) { Breathing(Modifier.size(40.dp)) } }
            if (a.loadError) item {
                Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Couldn't load the list. Check your connection.", style = VType.body, color = c.ink3)
                    Spacer(Modifier.height(10.dp))
                    val scope = rememberCoroutineScope()
                    GhostButton("Try again", icon = VIcons.Reload) { scope.launch { a.loadRecommended() } }
                }
            }
            items(a.recommended.filter { r -> !a.isInstalled(r.guid) }, key = { "r" + it.guid }) { r ->
                Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    AddonIcon(browser, null, r.icon, 46.dp, r.name)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(r.name, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(r.summary, style = VType.small, color = c.ink2, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text("★ %.1f · %s users".format(r.rating, compactCount(r.users)), style = VType.small, color = c.ink3)
                    }
                    Spacer(Modifier.width(10.dp))
                    val busy = r.xpi in a.busy
                    Box(Modifier.height(36.dp).clip(RoundedCornerShape(VShape.pill)).background(if (busy) c.paper2 else c.ember).press(enabled = !busy) { a.install(r.xpi, r.name) }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                        Text(if (busy) "Adding…" else "Add", style = VType.label, color = if (busy) c.ink3 else c.onEmber)
                    }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    GhostButton("Browse all add-ons", icon = VIcons.Open) { onOpen("https://addons.mozilla.org/android/") }
                    Spacer(Modifier.height(8.dp))
                    Text("Add-ons made for Firefox for Android work in Vastra.", style = VType.small, color = c.ink3, textAlign = TextAlign.Center)
                }
            }
        }
    }
    VSheet(detail != null, { detail = null }) {
        val ext = a.installed.firstOrNull { it.id == detail?.id } ?: detail ?: return@VSheet
        val m = ext.metaData
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            AddonIcon(browser, ext, null, 48.dp, m.name ?: "")
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(m.name ?: ext.id, style = VType.section, color = c.ink, maxLines = 2)
                Text(listOfNotNull(m.version?.let { "Version $it" }, m.creatorName).joinToString(" · "), style = VType.small, color = c.ink3)
            }
        }
        m.description?.takeIf { it.isNotBlank() }?.let { Text(it, style = VType.small, color = c.ink2, modifier = Modifier.padding(horizontal = 22.dp, vertical = 8.dp)) }
        ListRow(VIcons.Check, "On", trailing = { Toggle(m.enabled) }) { a.setEnabled(ext, !m.enabled) }
        ListRow(VIcons.Mask, "Run in private tabs", trailing = { Toggle(m.allowedInPrivateBrowsing) }) { a.setPrivate(ext, !m.allowedInPrivateBrowsing) }
        if (a.actions[ext.id] != null) ListRow(VIcons.Layers, "Open its panel") { detail = null; a.click(ext) }
        if (m.optionsPageUrl != null) ListRow(VIcons.Settings, "Settings") { detail = null; a.openOptions(ext) }
        m.amoListingUrl?.let { u -> ListRow(VIcons.Info, "Details on addons.mozilla.org") { detail = null; onOpen(u) } }
        ListRow(VIcons.Trash, "Remove") { detail = null; a.remove(ext) }
        Spacer(Modifier.height(14.dp))
    }
}

private fun compactCount(n: Int): String = when {
    n >= 1_000_000 -> "%.1fM".format(n / 1_000_000f)
    n >= 1_000 -> "%.0fK".format(n / 1_000f)
    else -> n.toString()
}

/** Add-on buttons in the menu, like Firefox's toolbar: tap to open the add-on's panel. */
@Composable
fun AddonMenuRow(browser: Browser, onMore: () -> Unit, close: () -> Unit) {
    val c = V.c
    val list = browser.addons.installed.filter { it.metaData.enabled }
    if (list.isEmpty()) return
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        list.forEach { ext ->
            Column(Modifier.width(64.dp).press { close(); browser.addons.click(ext) }, horizontalAlignment = Alignment.CenterHorizontally) {
                Box {
                    AddonIcon(browser, ext, null, 44.dp, ext.metaData.name ?: "")
                    browser.addons.actions[ext.id]?.badgeText?.takeIf { it.isNotBlank() }?.let { b ->
                        Text(b.take(4), style = VType.small.copy(fontSize = 9.sp, fontWeight = FontWeight.Bold), color = c.onEmber,
                            modifier = Modifier.align(Alignment.TopEnd).clip(RoundedCornerShape(VShape.pill)).background(c.ember).padding(horizontal = 4.dp, vertical = 1.dp))
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text(ext.metaData.name ?: "", style = VType.small.copy(fontSize = 11.sp), color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Column(Modifier.width(64.dp).press { close(); onMore() }, horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, c.line, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) { Icon(VIcons.Plus, null, Modifier.size(18.dp), tint = c.ink2) }
            Spacer(Modifier.height(4.dp))
            Text("Manage", style = VType.small.copy(fontSize = 11.sp), color = c.ink2, maxLines = 1)
        }
    }
}

// ================================================================== search shortcuts

@Composable
fun SearchEnginesSettings(browser: Browser) {
    val c = V.c
    val store = browser.store
    var adding by remember { mutableStateOf(false) }
    Section("Search engine") {
        Column {
            online.vyomagroup.vastra.data.Engine.entries.forEach { e -> RadioRow(e.label, store.defaultCustom == null && store.engine == e) { store.updateEngine(e); store.useCustomDefault(null) } }
            store.customEngines.forEach { e -> RadioRow("${e.name} (yours)", store.defaultCustom == e.key) { store.useCustomDefault(e.key) } }
        }
    }
    Section("Search shortcuts") {
        Text("Type ! and a shortcut before (or after) your search to go straight to that site: !yt lo-fi music, !a headphones, !w Taj Mahal.", style = VType.small, color = c.ink3, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
        store.shortcuts.forEach { e ->
            Row(Modifier.fillMaxWidth().padding(start = 22.dp, end = 8.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("!" + e.key, style = VType.mono.copy(fontSize = 13.sp), color = c.ember, modifier = Modifier.widthIn(min = 56.dp).clip(RoundedCornerShape(8.dp)).background(c.emberSoft).padding(horizontal = 8.dp, vertical = 4.dp))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(e.name, style = VType.body, color = c.ink, maxLines = 1)
                    Text(displayHost(e.template), style = VType.small, color = c.ink3, maxLines = 1)
                }
                if (!e.builtIn) IconBtn(VIcons.Trash, "Remove ${e.name}", tint = c.ink3, size = 40.dp) { store.removeEngine(e.key) } else Spacer(Modifier.width(40.dp))
            }
        }
        ListRow(VIcons.Plus, "Add a search engine", "Any site with a search box") { adding = true }
    }
    if (adding) {
        val cur = browser.current
        var name by remember { mutableStateOf("") }
        var key by remember { mutableStateOf("") }
        var url by remember { mutableStateOf(cur?.url?.takeIf { it.startsWith("http") }.orEmpty()) }
        val ok = name.isNotBlank() && key.trim().trimStart('!', '@').matches(Regex("[\\w.-]{1,12}")) && url.startsWith("http") && url.contains("%s")
        FormDialog("Add a search engine", { adding = false }, null, ok, onSave = { store.addEngine(name, key, url); adding = false; browser.toast("Type !${key.trim().trimStart('!', '@').lowercase()} and your search") }) {
            FormField("Name", name) { name = it }
            FormField("Shortcut (e.g. imdb)", key, caps = KeyboardCapitalization.None) { key = it.replace(" ", "").take(12) }
            FormField("Search address, with %s for your words", url, KeyboardType.Uri, KeyboardCapitalization.None) { url = it.trim() }
            Text("Tip: search the site for TEST, copy the address from the address bar, paste it here and change TEST to %s.", style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp, top = 6.dp))
        }
    }
}

// ======================================================================== bookmarks

/** Chrome's "Edit bookmark": name and folder, right after you save one. */
@Composable
fun BookmarkEditSheet(browser: Browser, url: String?, onDismiss: () -> Unit) {
    val c = V.c
    val store = browser.store
    VSheet(url != null, onDismiss) {
        val b = store.bookmarks.firstOrNull { it.url == url } ?: return@VSheet
        var title by remember(b.url) { mutableStateOf(b.title) }
        var folder by remember(b.url) { mutableStateOf(b.folder) }
        var newFolder by remember { mutableStateOf<String?>(null) }
        Text("Edit bookmark", style = VType.section, color = c.ink, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp))
        Column(Modifier.padding(horizontal = 22.dp)) {
            FormField("Name", title, caps = KeyboardCapitalization.Sentences) { title = it }
            Text(displayHost(b.url), style = VType.small, color = c.ink3, modifier = Modifier.padding(start = 4.dp))
        }
        Eyebrow("FOLDER", Modifier.padding(start = 22.dp, top = 16.dp, bottom = 6.dp), color = c.ink3)
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Chip("Bookmarks", icon = VIcons.Star, selected = folder.isEmpty()) { folder = "" }
            store.folders.forEach { f -> Chip(f, icon = VIcons.Folder, selected = folder == f) { folder = f } }
            Chip("New folder", icon = VIcons.Plus) { newFolder = "" }
        }
        Spacer(Modifier.height(18.dp))
        Row(Modifier.padding(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GhostButton("Remove", Modifier.weight(1f), icon = VIcons.Trash) { store.removeBookmark(b); onDismiss(); browser.toast("Bookmark removed") }
            PrimaryButton("Done", Modifier.weight(1f)) { store.editBookmark(b.url, title, folder); onDismiss() }
        }
        Spacer(Modifier.height(18.dp))
        newFolder?.let { nf ->
            var n by remember { mutableStateOf(nf) }
            VDialog("New folder", null, confirm = "Create", cancel = "Cancel", onConfirm = { store.addFolder(n)?.let { folder = it }; newFolder = null }, onDismiss = { newFolder = null }) {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.paper2).padding(14.dp)) {
                    BasicTextField(n, { n = it.take(40) }, Modifier.fillMaxWidth(), singleLine = true, textStyle = VType.body.copy(color = c.ink), cursorBrush = SolidColor(c.ember),
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                }
            }
        }
    }
}

/** Writes bookmarks to Downloads/Vastra as a file Chrome, Firefox and Edge can import. */
fun exportBookmarks(ctx: Context, browser: Browser) {
    val date = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())
    val uri = online.vyomagroup.vastra.Saver.saveText(ctx, "Vastra bookmarks $date.html", "text/html", browser.store.bookmarksHtml())
    if (uri == null) browser.toast("Couldn't export bookmarks")
    else browser.toast("${browser.store.bookmarks.size} bookmarks saved to Downloads/Vastra", "Share" to {
        runCatching { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/html").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Share bookmarks").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    })
}

// ================================================================== recently closed

@Composable
fun RecentlyClosedSheet(browser: Browser, visible: Boolean, onDismiss: () -> Unit, onOpened: () -> Unit) {
    val c = V.c
    val list = browser.store.recentlyClosed
    VSheet(visible, onDismiss, Modifier.heightIn(max = 620.dp)) {
        Row(Modifier.padding(start = 22.dp, end = 12.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Recently closed", style = VType.section, color = c.ink, modifier = Modifier.weight(1f))
            if (list.isNotEmpty()) Text("Clear", style = VType.label, color = c.ember, modifier = Modifier.clip(RoundedCornerShape(VShape.pill)).press { browser.store.clearClosed() }.padding(10.dp))
        }
        if (list.isEmpty()) EmptyNote(VIcons.History, "Nothing closed yet", "Tabs you close show up here, so one tap brings them back.")
        LazyColumn(Modifier.weight(1f, fill = false)) {
            items(list.toList(), key = { it.url + it.at }) { ct ->
                Row(Modifier.fillMaxWidth().clickable { browser.reopen(ct); onOpened() }.padding(start = 20.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    SiteIcon(browser, ct.url, ct.title.ifBlank { displayHost(ct.url) }, 38.dp)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(ct.title.ifBlank { ct.url }, style = VType.body, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(displayHost(ct.url) + " · " + ago(ct.at), style = VType.small, color = c.ink3, maxLines = 1)
                    }
                    IconBtn(VIcons.Close, "Remove", tint = c.ink3, size = 40.dp) { browser.store.removeClosed(ct) }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

// ======================================================================= site actions

/** Hold a history entry: open, copy, delete it, delete the whole site, or forget the site. */
@Composable
fun SiteActionsSheet(browser: Browser, v: Visit?, onDismiss: () -> Unit, onOpen: (String) -> Unit) {
    val c = V.c
    val ctx = LocalContext.current
    var forget by remember { mutableStateOf<String?>(null) }
    VSheet(v != null, onDismiss) {
        val visit = v ?: return@VSheet
        val host = Store.hostOf(visit.url).orEmpty()
        val count = remember(visit) { browser.store.visitsFor(host) }
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SiteIcon(browser, visit.url, visit.title, 42.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(visit.title.ifBlank { visit.url }, style = VType.bodyStrong, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(host, style = VType.small, color = c.ink3)
            }
        }
        Spacer(Modifier.height(6.dp))
        ListRow(VIcons.Layers, "Open in new tab") { onDismiss(); browser.newTab(visit.url, private = false, select = false); browser.toast("Opened in a new tab", "Switch" to { browser.tabs.lastOrNull { it.url == visit.url }?.let { browser.select(it) } }) }
        ListRow(VIcons.Copy, "Copy link") { (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", visit.url)); onDismiss(); browser.toast("Link copied") }
        ListRow(VIcons.Close, "Delete this page from history") { browser.store.removeVisit(visit); onDismiss() }
        if (count > 1) ListRow(VIcons.Trash, "Delete all from $host", "$count pages") { val n = browser.store.removeSiteHistory(host); onDismiss(); browser.toast("Deleted $n pages from $host") }
        ListRow(VIcons.ShieldOff, "Forget this site", "History, cookies, site data and permissions") { forget = host }
        Spacer(Modifier.height(12.dp))
    }
    forget?.let { h -> ForgetSiteDialog(browser, h, onDismiss = { forget = null }) { forget = null; onDismiss() } }
}

@Composable
fun ForgetSiteDialog(browser: Browser, host: String, onDismiss: () -> Unit, onDone: () -> Unit = {}) {
    val base = baseDomain(host)
    VDialog("Forget $base?", "Deletes its cookies, site data, cache, permissions and every page of history from this site. You'll be signed out of it. Bookmarks and saved passwords stay.",
        confirm = "Forget", cancel = "Cancel", onConfirm = { browser.forgetSite(host); onDismiss(); onDone() }, onDismiss = onDismiss)
}

// ============================================================================ tablet

/** On tablets and wide windows: a tab strip across the top, like Chrome and Firefox on big screens. */
@Composable
fun TabStrip(browser: Browser, onNewTab: () -> Unit, onAllTabs: () -> Unit) {
    val c = V.c
    val cur = browser.current ?: return
    val list = browser.siblings(cur)
    val scroll = rememberScrollState()
    LaunchedEffect(cur.id) { delay(50); val i = list.indexOf(cur); if (i >= 0) scroll.animateScrollTo((i * 190 * 2).coerceAtMost(scroll.maxValue)) }
    Row(Modifier.fillMaxWidth().height(46.dp).background(c.paper2).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).horizontalScroll(scroll), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            list.forEach { t ->
                val sel = t.id == cur.id
                Row(
                    Modifier.width(196.dp).height(36.dp).clip(RoundedCornerShape(12.dp)).background(if (sel) c.card else c.paper2)
                        .then(if (sel) Modifier.border(1.dp, c.line, RoundedCornerShape(12.dp)) else Modifier)
                        .press { browser.select(t) }.padding(start = 10.dp, end = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (t.isHome) Icon(VIcons.Home, null, Modifier.size(15.dp), tint = c.ink3) else SiteIcon(browser, t.url, t.title.ifBlank { t.host }, 18.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(if (t.isHome) "New tab" else t.title.ifBlank { displayHost(t.url) }, style = VType.small.copy(fontSize = 13.sp), color = if (sel) c.ink else c.ink2,
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    // Only the current tab has a close button, so tapping a neighbour never closes it by accident.
                    if (sel) Box(Modifier.size(30.dp).clip(CircleShape).press { browser.close(t) }, contentAlignment = Alignment.Center) { Icon(VIcons.Close, "Close tab", Modifier.size(13.dp), tint = c.ink3) }
                    else Spacer(Modifier.width(8.dp))
                }
            }
        }
        IconBtn(VIcons.Plus, "New tab", tint = c.ink2, size = 40.dp, onClick = onNewTab)
        IconBtn(VIcons.Grid, "All tabs", tint = c.ink2, size = 40.dp, onClick = onAllTabs)
    }
}

/** Is this a tablet-sized window (or a phone in a wide split screen)? */
@Composable
fun isWide(): Boolean = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 720

@Suppress("unused")
private fun Tab.label() = if (isHome) "New tab" else title.ifBlank { host }
