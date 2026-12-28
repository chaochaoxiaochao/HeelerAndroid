package dev.heeler

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import java.security.MessageDigest
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

/** Main is exported. Never accept a pane, host or command supplied by a caller.
 * Authenticate only an app-created, read-only navigation request. Nothing
 * identifying a session goes in the action, notification text or a public URI.
 */
internal object AgentNotification {
    private const val PREFIX = "dev.heeler.OPEN_AGENT."
    private const val EXTRA = "sealed"
    private val fields = listOf("host", "backend", "pane", "terminal", "kind", "session", "identity")

    private fun binding(c: Context, host: String): String? {
        val encrypted = c.getSharedPreferences("hosts", Context.MODE_PRIVATE)
            .getString("h$host", null) ?: return null
        return java.util.Base64.getEncoder().encodeToString(
            MessageDigest.getInstance("SHA-256").digest(encrypted.toByteArray()))
    }

    @JvmStatic fun open(c: Context, key: SecretKey, row: JSONObject, subscription: String?): PendingIntent {
        val intent = intentFor(c, key, row, subscription)
        val flags = if (isTap(intent)) PendingIntent.FLAG_ONE_SHOT else 0
        return PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_IMMUTABLE or flags)
    }

    @JvmStatic fun intentFor(c: Context, key: SecretKey, row: JSONObject, subscription: String?): Intent {
        val intent = Intent(c, Main::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val host = row.optString("host")
        val profile = if (host.isEmpty()) null else binding(c, host)
        if (profile == null) return intent
        val target = JSONObject()
        for (field in fields) target.put(field, row.optString(field))
        if (row.optBoolean("pathSession")) target.put("pathSession", true)
        val bytes = target.put("profile", profile).put("subscription", subscription).toString().toByteArray()
        if (bytes.size > 8192) return intent
        // Extras alone do not distinguish PendingIntents. A distinct action
        // keeps old notifications pointing at their own original Agent.
        val action = PREFIX + UUID.randomUUID()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(action.toByteArray())
        return intent.setAction(action).putExtra(EXTRA, cipher.iv + cipher.doFinal(bytes))
    }

    @JvmStatic fun isTap(intent: Intent?) = intent?.action?.startsWith(PREFIX) == true &&
        (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0

    // null means unauthenticated. An empty object means an authentic tap on
    // a stale subscription or changed profile, which the UI handles safely.
    @JvmStatic fun resolve(c: Context, key: SecretKey, intent: Intent): JSONObject? {
        try {
            if (!isTap(intent)) return null
            val action = intent.action ?: return null
            if (action.length != PREFIX.length + 36) return null
            val bytes = intent.getByteArrayExtra(EXTRA) ?: return null
            if (bytes.size !in 28..(8192 + 28)) return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
            cipher.updateAAD(action.toByteArray())
            val target = JSONObject(String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
            val host = target.getString("host")
            if (target.remove("profile") != binding(c, host)) return JSONObject()
            val token = target.remove("subscription")
            if (token != null && token != c.getSharedPreferences("subscriptions", Context.MODE_PRIVATE)
                    .getString("active:$host", null)) return JSONObject()
            return target
        } catch (_: Exception) {
            return null
        }
    }
}
