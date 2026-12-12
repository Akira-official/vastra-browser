package online.vyomagroup.vastra.helix

import android.content.Context
import androidx.compose.runtime.mutableStateListOf
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** A saved Helix conversation. */
class Chat(val id: Long, var title: String, var at: Long, val msgs: List<Msg>, val research: Boolean)

/**
 * Helix conversations, kept only on this phone (app-private storage, never synced or uploaded).
 * Private tabs never save. The newest 40 are kept.
 */
class Chats(ctx: Context) {
    private val file = File(ctx.filesDir, "helix-chats.json")
    val list = mutableStateListOf<Chat>()

    init { load() }

    fun save(id: Long, msgs: List<Msg>, research: Boolean) {
        if (msgs.none { it.role == "helix" }) return
        val title = (msgs.firstOrNull { it.role == "user" }?.let { it.chip ?: it.text } ?: "Chat").replace(Regex("\\s+"), " ").take(80)
        val i = list.indexOfFirst { it.id == id }
        val chat = Chat(id, title, System.currentTimeMillis(), msgs.toList(), research)
        if (i >= 0) list.removeAt(i)
        list.add(0, chat)
        while (list.size > 40) list.removeAt(list.lastIndex)
        write()
    }

    fun delete(id: Long) { list.removeAll { it.id == id }; write() }
    fun clear() { list.clear(); file.delete() }

    private fun write() = runCatching {
        val a = JSONArray()
        list.forEach { c ->
            a.put(JSONObject().put("id", c.id).put("title", c.title).put("at", c.at).put("research", c.research).put("msgs", JSONArray().also { arr ->
                c.msgs.forEach { m ->
                    arr.put(JSONObject().put("r", m.role).put("t", m.text).put("c", m.chip ?: "")
                        .put("f", JSONArray(m.followUps))
                        .put("s", JSONArray().also { sa -> m.sources.forEach { s -> sa.put(JSONObject().put("n", s.n).put("t", s.title).put("u", s.url)) } }))
                }
            }))
        }
        val tmp = File(file.path + ".tmp"); tmp.writeText(a.toString()); tmp.renameTo(file)
    }

    private fun load() = runCatching {
        if (!file.exists()) return@runCatching
        val a = JSONArray(file.readText())
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            val ma = o.getJSONArray("msgs")
            val msgs = (0 until ma.length()).map { j ->
                val m = ma.getJSONObject(j)
                val fa = m.optJSONArray("f") ?: JSONArray()
                val sa = m.optJSONArray("s") ?: JSONArray()
                Msg(
                    m.optString("r"), m.optString("t"), m.optString("c").ifBlank { null },
                    (0 until sa.length()).map { k -> sa.getJSONObject(k).let { s -> Source(s.optInt("n"), s.optString("t"), s.optString("u"), "") } },
                    (0 until fa.length()).map { k -> fa.getString(k) },
                )
            }
            list.add(Chat(o.optLong("id"), o.optString("title"), o.optLong("at"), msgs, o.optBoolean("research")))
        }
    }
}
