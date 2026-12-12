package online.vyomagroup.vastra.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** A saved address, filled into checkout and sign-up forms. */
data class Address(
    val id: String = UUID.randomUUID().toString(),
    val name: String = "", val org: String = "",
    val line1: String = "", val line2: String = "",
    val city: String = "", val state: String = "", val zip: String = "", val country: String = "India",
    val tel: String = "", val email: String = "",
    val used: Long = 0L,
) {
    val label: String get() = listOf(name, line1).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { email.ifBlank { "Address" } }
    val summary: String get() = listOf(line1, line2, city, state, zip).filter { it.isNotBlank() }.joinToString(", ")
    val isEmpty: Boolean get() = listOf(name, line1, city, zip, tel, email).all { it.isBlank() }
    /** What the page script needs to fill a form. */
    fun toFill(): JSONObject {
        val parts = name.trim().split(Regex("\\s+"))
        return JSONObject().put("name", name).put("given", parts.firstOrNull().orEmpty())
            .put("family", if (parts.size > 1) parts.last() else "").put("middle", if (parts.size > 2) parts.subList(1, parts.size - 1).joinToString(" ") else "")
            .put("org", org).put("line1", line1).put("line2", line2)
            .put("street", listOf(line1, line2).filter { it.isNotBlank() }.joinToString(", "))
            .put("city", city).put("state", state).put("zip", zip).put("country", country)
            .put("tel", tel).put("email", email)
    }
}

/** A saved payment card. The security code (CVV) is never stored. */
data class Card(
    val id: String = UUID.randomUUID().toString(),
    val name: String = "", val number: String = "", val month: Int = 0, val year: Int = 0, val nickname: String = "",
    val used: Long = 0L,
) {
    val digits: String get() = number.filter { it.isDigit() }
    val last4: String get() = digits.takeLast(4)
    val brand: String get() = cardBrand(digits)
    val expiry: String get() = if (month in 1..12 && year > 0) "%02d/%02d".format(month, year % 100) else ""
    val label: String get() = nickname.ifBlank { brand } + " •••• " + last4
    fun toFill(): JSONObject = JSONObject().put("ccname", name).put("ccnumber", digits)
        .put("ccmonth", if (month in 1..12) "%02d".format(month) else "").put("ccyear", if (year > 0) year.toString() else "")
        .put("ccexp", expiry)
}

fun cardBrand(d: String): String = when {
    d.startsWith("4") -> "Visa"
    Regex("^(5[1-5]|2[2-7])").containsMatchIn(d) -> "Mastercard"
    Regex("^3[47]").containsMatchIn(d) -> "Amex"
    Regex("^(60|65|81|82|508)").containsMatchIn(d) -> "RuPay"
    Regex("^(6011|64[4-9])").containsMatchIn(d) -> "Discover"
    Regex("^35").containsMatchIn(d) -> "JCB"
    Regex("^3(0|6|8)").containsMatchIn(d) -> "Diners"
    else -> "Card"
}

/** Luhn check, so random numbers in forms are never offered as cards. */
fun luhnOk(d: String): Boolean {
    if (d.length !in 12..19) return false
    var sum = 0; var alt = false
    for (i in d.length - 1 downTo 0) {
        var n = d[i] - '0'
        if (alt) { n *= 2; if (n > 9) n -= 9 }
        sum += n; alt = !alt
    }
    return sum % 10 == 0
}

/**
 * Addresses and cards for autofill. Kept only on this phone, encrypted with a key
 * in the Android Keystore, exactly like saved passwords. Showing a full card number
 * in Settings needs a fingerprint or screen-lock check.
 */
class Autofill(ctx: Context) {
    private val file = File(ctx.filesDir, "autofill.enc")
    private val prefs = ctx.getSharedPreferences("vastra.autofill", Context.MODE_PRIVATE)
    private val secure = Secure()
    val addresses = mutableStateListOf<Address>()
    val cards = mutableStateListOf<Card>()
    var addressesOn by mutableStateOf(prefs.getBoolean("addresses", true))
        private set
    var cardsOn by mutableStateOf(prefs.getBoolean("cards", true))
        private set

    init { read() }

    fun updateAddressesOn(on: Boolean) { addressesOn = on; prefs.edit().putBoolean("addresses", on).apply() }
    fun updateCardsOn(on: Boolean) { cardsOn = on; prefs.edit().putBoolean("cards", on).apply() }

    fun saveAddress(a: Address) {
        val i = addresses.indexOfFirst { it.id == a.id }
        if (i >= 0) addresses[i] = a else addresses.add(0, a)
        write()
    }
    fun deleteAddress(a: Address) { addresses.removeAll { it.id == a.id }; write() }
    fun saveCard(c: Card) {
        val i = cards.indexOfFirst { it.id == c.id }
        if (i >= 0) cards[i] = c else cards.add(0, c)
        write()
    }
    fun deleteCard(c: Card) { cards.removeAll { it.id == c.id }; write() }
    fun markUsed(id: String) {
        val now = System.currentTimeMillis()
        addresses.indexOfFirst { it.id == id }.takeIf { it >= 0 }?.let { addresses[it] = addresses[it].copy(used = now) }
        cards.indexOfFirst { it.id == id }.takeIf { it >= 0 }?.let { cards[it] = cards[it].copy(used = now) }
        write()
    }

    /** Most recently used first, so the address you always use is the first chip. */
    fun sortedAddresses() = addresses.sortedByDescending { it.used }
    fun sortedCards() = cards.sortedByDescending { it.used }

    /** A form the user just sent: an address worth offering to save, or null if we already have it. */
    fun newAddressFrom(o: JSONObject): Address? {
        fun s(k: String) = o.optString(k).trim()
        val name = s("name").ifBlank { listOf(s("given"), s("middle"), s("family")).filter { it.isNotBlank() }.joinToString(" ") }
        val line1 = s("line1").ifBlank { s("street") }
        val a = Address(name = name, org = s("org"), line1 = line1, line2 = s("line2"), city = s("city"), state = s("state"),
            zip = s("zip"), country = s("country").ifBlank { "India" }, tel = s("tel"), email = s("email"))
        val filled = listOf(a.name, a.line1, a.city, a.zip, a.tel).count { it.isNotBlank() }
        if (filled < 3 || a.line1.isBlank()) return null
        val dup = addresses.any { it.line1.equals(a.line1, true) && (it.zip == a.zip || it.city.equals(a.city, true)) }
        return if (dup) null else a
    }

    fun newCardFrom(o: JSONObject): Card? {
        val d = o.optString("ccnumber").filter { it.isDigit() }
        if (!luhnOk(d) || cards.any { it.digits == d }) return null
        var m = o.optString("ccmonth").filter { it.isDigit() }.toIntOrNull() ?: 0
        var y = o.optString("ccyear").filter { it.isDigit() }.toIntOrNull() ?: 0
        val exp = o.optString("ccexp")
        Regex("(\\d{1,2})\\s*[/-]\\s*(\\d{2,4})").find(exp)?.let { mm -> m = mm.groupValues[1].toInt(); y = mm.groupValues[2].toInt() }
        if (y in 1..99) y += 2000
        return Card(name = o.optString("ccname").trim(), number = d, month = m, year = y)
    }

    private fun write() {
        val o = JSONObject()
        o.put("a", JSONArray().also { arr ->
            addresses.forEach { arr.put(JSONObject().put("i", it.id).put("n", it.name).put("o", it.org).put("1", it.line1).put("2", it.line2)
                .put("c", it.city).put("s", it.state).put("z", it.zip).put("k", it.country).put("t", it.tel).put("e", it.email).put("u", it.used)) }
        })
        o.put("c", JSONArray().also { arr ->
            cards.forEach { arr.put(JSONObject().put("i", it.id).put("n", it.name).put("d", it.number).put("m", it.month).put("y", it.year).put("k", it.nickname).put("u", it.used)) }
        })
        secure.write(o.toString())?.let { file.writeText(it) } ?: file.delete()
    }

    private fun read() {
        runCatching {
            val plain = secure.read(file.takeIf { it.exists() }?.readText()) ?: return
            val o = JSONObject(plain)
            o.optJSONArray("a")?.let { arr ->
                for (i in 0 until arr.length()) arr.getJSONObject(i).let {
                    addresses.add(Address(it.optString("i"), it.optString("n"), it.optString("o"), it.optString("1"), it.optString("2"),
                        it.optString("c"), it.optString("s"), it.optString("z"), it.optString("k"), it.optString("t"), it.optString("e"), it.optLong("u")))
                }
            }
            o.optJSONArray("c")?.let { arr ->
                for (i in 0 until arr.length()) arr.getJSONObject(i).let {
                    cards.add(Card(it.optString("i"), it.optString("n"), it.optString("d"), it.optInt("m"), it.optInt("y"), it.optString("k"), it.optLong("u")))
                }
            }
        }
    }
}
