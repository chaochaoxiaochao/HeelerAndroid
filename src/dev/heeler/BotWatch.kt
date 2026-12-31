package dev.heeler

import com.jcraft.jsch.ChannelDirectStreamLocal
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import org.json.JSONObject

/** What waits for the user on a host's bot service, read over the subscription's own SSH session. */
internal class BotWatch(private val remote: Remote) {
    data class Waiting(val key: String, val target: String, val title: String, val text: String)

    companion object {
        private const val MAX_LINE = 256 * 1024

        /** What the service says waits for the user, the same list the app shows as cards. */
        @JvmStatic fun waiting(overview: JSONObject): List<Waiting> {
            // A service from before 0.2 has no such list; the app asks to update it.
            val rows = overview.optJSONArray("waiting") ?: return emptyList()
            return List(rows.length()) { rows.getJSONObject(it) }
                .map { Waiting(it.getString("key"), it.getString("target"), it.getString("title"), it.getString("text")) }
        }
    }

    private val socket = "${remote.home}/.pi/agent/pi-bot/bot.sock"

    fun present(): Boolean = remote.exec("test -S '${socket.replace("'", "'\\''")}' && echo yes || :").trim() == "yes"

    fun overview(): JSONObject = remote.requestRpc(socket, "bot.overview", JSONObject(), true) as JSONObject

    /** Calls `changed` after every change until the channel ends. */
    fun follow(changed: () -> Unit) {
        val ch = remote.session.openChannel("direct-streamlocal@openssh.com") as ChannelDirectStreamLocal
        try {
            ch.setSocketPath(socket)
            val input = BufferedInputStream(ch.inputStream)
            val out = ch.outputStream
            ch.connect(10000)
            out.write((JSONObject().put("jsonrpc", "2.0").put("id", "watch").put("method", "events.watch")
                .put("params", JSONObject()).toString() + "\n").toByteArray())
            out.flush()
            // The first line answers the request. Read the state after it, so no change falls in between.
            while (skipLine(input)) changed()
        } finally {
            ch.disconnect()
        }
    }

    private fun skipLine(input: BufferedInputStream): Boolean {
        val line = ByteArrayOutputStream()
        while (line.size() <= MAX_LINE) {
            when (val b = input.read()) {
                -1 -> return false
                10 -> return true
                else -> line.write(b)
            }
        }
        throw IOException("bot 服务的消息过长")
    }
}
