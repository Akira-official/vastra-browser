package online.vyomagroup.vastra.helix

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class Provider(val id: String, val label: String, val baseUrl: String, val defaultModel: String, val keyUrl: String, val note: String)

/** Same presets as desktop 1.14's Settings → Helix & AI. */
val PROVIDERS = listOf(
    Provider("gemini", "Gemini", "https://generativelanguage.googleapis.com/v1beta", "gemini-3.5-flash-lite", "https://aistudio.google.com/apikey", "Free key from Google AI Studio"),
    Provider("openai", "OpenAI", "https://api.openai.com/v1", "", "https://platform.openai.com/api-keys", "Pick a model after connecting"),
    Provider("claude", "Claude", "https://api.anthropic.com/v1", "claude-sonnet-5-5", "https://console.anthropic.com/settings/keys", "Anthropic API key"),
    Provider("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", "openrouter/auto", "https://openrouter.ai/keys", "Hundreds of models, one key"),
    Provider("groq", "Groq", "https://api.groq.com/openai/v1", "", "https://console.groq.com/keys", "Very fast open models"),
    Provider("custom", "Custom", "", "", "", "Any OpenAI-compatible endpoint"),
)

fun providerOf(id: String) = PROVIDERS.firstOrNull { it.id == id } ?: PROVIDERS.first()

/** Recognises a pasted key by its shape, so people don't have to know which provider it's for. */
fun detectProvider(key: String): String? {
    val k = key.trim()
    if (k.length < 20 || k.contains(' ') || k.contains('\n')) return null
    return when {
        k.startsWith("AIza") -> "gemini"
        k.startsWith("sk-ant-") -> "claude"
        k.startsWith("sk-or-") -> "openrouter"
        k.startsWith("gsk_") -> "groq"
        k.startsWith("sk-") -> "openai"
        else -> null
    }
}

/** The model we pick from the account's list: the provider's everyday default, or a sensible fast one. */
fun pickModel(provider: String, models: List<String>): String {
    val def = providerOf(provider).defaultModel
    if (def.isNotBlank() && (models.isEmpty() || def in models)) return def
    val prefs = when (provider) {
        "gemini" -> listOf("flash-lite", "flash")
        "openai" -> listOf("gpt-5-mini", "mini", "gpt-5", "gpt-4o")
        "claude" -> listOf("sonnet", "haiku")
        "groq" -> listOf("versatile", "70b", "llama")
        "openrouter" -> listOf("openrouter/auto", "flash", "mini")
        else -> listOf("mini", "flash")
    }
    for (p in prefs) models.firstOrNull { it.contains(p) && !it.contains("preview") }?.let { return it }
    for (p in prefs) models.firstOrNull { it.contains(p) }?.let { return it }
    return models.firstOrNull().orEmpty()
}

/** One turn. Helix turns can carry research [sources] and suggested [followUps]. */
data class Msg(val role: String, val text: String, val chip: String? = null, val sources: List<Source> = emptyList(), val followUps: List<String> = emptyList(), val image: String? = null)

/** Splits the model's trailing "FOLLOWUPS: a | b | c" line off its answer. */
fun splitFollowUps(answer: String): Pair<String, List<String>> {
    val lines = answer.trimEnd().lines()
    val i = lines.indexOfLast { it.trim().startsWith("FOLLOWUPS:", ignoreCase = true) }
    if (i < 0) return answer.trim() to emptyList()
    val ups = lines[i].substringAfter(':').split('|').map { it.trim().trim('"', '*', '-', ' ') }.filter { it.length in 4..90 }.take(3)
    return lines.filterIndexed { j, _ -> j != i }.joinToString("\n").trim() to ups
}

class HelixError(message: String) : Exception(message)

object Helix {
    const val SYSTEM = "You are Helix, the assistant inside the Vastra browser on Android. " +
        "Be calm, clear and brief: the reader is on a phone. Prefer short paragraphs and tight bullet lists. " +
        "Use **bold** sparingly for the key point. When page content is provided, ground your answer in it and say so if the page doesn't cover the question. " +
        "You can't click or type on pages yet on mobile; if asked to act, explain the steps instead. " +
        "At the very end, on its own line, add exactly: FOLLOWUPS: <question> | <question> | <question> with three short follow-up questions the user might tap next."

    /** Keeps requests small: the last few turns plus a clipped page excerpt (the 1.14 "conversation too large" fix). */
    private fun trim(history: List<Msg>): List<Msg> {
        val last = history.takeLast(12).map { if (it.text.length > 6000) it.copy(text = it.text.take(6000)) else it }
        val keep = last.indexOfLast { it.image != null }
        return last.mapIndexed { i, m -> if (m.image != null && i != keep) m.copy(image = null, text = "[image] " + m.text) else m }
    }

    suspend fun ask(provider: String, baseUrl: String, model: String, key: String, history: List<Msg>, page: String?, system: String? = null): String = withContext(Dispatchers.IO) {
        if (key.isBlank()) throw HelixError("Add your AI key in Settings → Helix & AI first.")
        if (model.isBlank()) throw HelixError("Choose a model in Settings → Helix & AI.")
        val sys = (system ?: SYSTEM) + (page?.let { "\n\nThe user is looking at this page:\n$it" } ?: "")
        val msgs = trim(history)
        when (provider) {
            "gemini" -> gemini(baseUrl.ifBlank { providerOf("gemini").baseUrl }, model, key, sys, msgs)
            "claude" -> claude(baseUrl.ifBlank { providerOf("claude").baseUrl }, model, key, sys, msgs)
            else -> openAi(baseUrl.ifBlank { providerOf(provider).baseUrl }, model, key, sys, msgs)
        }
    }

    /** Anthropic's own Messages API. */
    private fun claude(base: String, model: String, key: String, sys: String, msgs: List<Msg>): String {
        val arr = JSONArray()
        // The API wants turns to start with the user and alternate.
        msgs.dropWhile { it.role != "user" }.forEach { m ->
            val content: Any = if (m.image != null && m.role == "user") JSONArray()
                .put(JSONObject().put("type", "image").put("source", JSONObject().put("type", "base64").put("media_type", "image/jpeg").put("data", m.image)))
                .put(JSONObject().put("type", "text").put("text", m.text)) else m.text
            arr.put(JSONObject().put("role", if (m.role == "user") "user" else "assistant").put("content", content))
        }
        val body = JSONObject().put("model", model).put("max_tokens", 2048).put("system", sys).put("messages", arr)
        val res = post("${base.trimEnd('/')}/messages", body, mapOf("x-api-key" to key, "anthropic-version" to "2023-06-01"))
        val parts = res.optJSONArray("content") ?: throw HelixError("The model returned no answer.")
        return (0 until parts.length()).map { parts.getJSONObject(it) }.filter { it.optString("type") == "text" }.joinToString("") { it.optString("text") }.trim()
    }

    private fun gemini(base: String, model: String, key: String, sys: String, msgs: List<Msg>): String {
        val contents = JSONArray()
        msgs.forEach { m ->
            val parts = JSONArray()
            if (m.image != null && m.role == "user") parts.put(JSONObject().put("inline_data", JSONObject().put("mime_type", "image/jpeg").put("data", m.image)))
            parts.put(JSONObject().put("text", m.text))
            contents.put(JSONObject().put("role", if (m.role == "user") "user" else "model").put("parts", parts))
        }
        val body = JSONObject()
            .put("systemInstruction", JSONObject().put("parts", JSONArray().put(JSONObject().put("text", sys))))
            .put("contents", contents)
            .put("generationConfig", JSONObject().put("temperature", 0.6))
        val res = post("${base.trimEnd('/')}/models/${model}:generateContent", body, mapOf("x-goog-api-key" to key))
        val parts = res.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")?.optJSONArray("parts")
            ?: throw HelixError("The model returned no answer. Try again in a moment.")
        return (0 until parts.length()).joinToString("") { parts.getJSONObject(it).optString("text") }.trim()
    }

    private fun openAi(base: String, model: String, key: String, sys: String, msgs: List<Msg>): String {
        val arr = JSONArray().put(JSONObject().put("role", "system").put("content", sys))
        msgs.forEach { m ->
            val content: Any = if (m.image != null && m.role == "user") JSONArray()
                .put(JSONObject().put("type", "text").put("text", m.text))
                .put(JSONObject().put("type", "image_url").put("image_url", JSONObject().put("url", "data:image/jpeg;base64," + m.image))) else m.text
            arr.put(JSONObject().put("role", if (m.role == "user") "user" else "assistant").put("content", content))
        }
        val body = JSONObject().put("model", model).put("messages", arr)
        val res = post(completionUrl(base), body, mapOf("Authorization" to "Bearer $key"))
        return res.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content")?.trim()
            ?: throw HelixError("The model returned no answer.")
    }

    private fun completionUrl(base: String): String {
        val b = base.trimEnd('/')
        return if (b.endsWith("/chat/completions")) b else "$b/chat/completions"
    }

    /** Fetches the provider's real model list, so presets never ship guessed names. */
    suspend fun models(provider: String, baseUrl: String, key: String): List<String> = withContext(Dispatchers.IO) {
        if (key.isBlank()) throw HelixError("Enter a key first.")
        val base = baseUrl.ifBlank { providerOf(provider).baseUrl }.trimEnd('/')
        if (provider == "gemini") {
            val r = get("$base/models?pageSize=200", mapOf("x-goog-api-key" to key))
            val a = r.optJSONArray("models") ?: JSONArray()
            (0 until a.length()).map { a.getJSONObject(it) }
                .filter { o -> o.optJSONArray("supportedGenerationMethods")?.let { m -> (0 until m.length()).any { m.getString(it) == "generateContent" } } ?: true }
                .map { it.optString("name").removePrefix("models/") }
                .filter { it.startsWith("gemini") && !it.contains("tts") && !it.contains("image") && !it.contains("embedding") }
        } else {
            val headers = if (provider == "claude") mapOf("x-api-key" to key, "anthropic-version" to "2023-06-01") else mapOf("Authorization" to "Bearer $key")
            val r = get("$base/models", headers)
            val a = r.optJSONArray("data") ?: JSONArray()
            (0 until a.length()).map { a.getJSONObject(it).optString("id") }.filter { it.isNotBlank() }.sorted()
        }
    }

    private fun post(url: String, body: JSONObject, headers: Map<String, String>): JSONObject = request("POST", url, body.toString(), headers)
    private fun get(url: String, headers: Map<String, String>): JSONObject = request("GET", url, null, headers)

    private fun request(method: String, url: String, body: String?, headers: Map<String, String>): JSONObject {
        if (!url.startsWith("https://") && !url.startsWith("http://127.0.0.1") && !url.startsWith("http://localhost"))
            throw HelixError("AI endpoints must use HTTPS.")
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15000
            c.readTimeout = 90000
            c.setRequestProperty("Content-Type", "application/json")
            c.setRequestProperty("Accept", "application/json")
            headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
            if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val msg = runCatching {
                    val o = JSONObject(text)
                    o.optJSONObject("error")?.optString("message") ?: o.optString("message")
                }.getOrNull()?.takeIf { it.isNotBlank() }
                throw HelixError(when (code) {
                    401, 403 -> "The key was refused (${code}). Check it in Settings → Helix & AI."
                    404 -> "Model or endpoint not found. ${msg ?: ""}".trim()
                    429 -> "The provider says you're over quota right now. ${msg ?: ""}".trim()
                    else -> msg ?: "Request failed ($code)."
                })
            }
            return JSONObject(text)
        } catch (e: HelixError) { throw e } catch (e: java.io.IOException) {
            throw HelixError("Couldn't reach the AI provider. Check your connection.")
        } finally { c.disconnect() }
    }
}
