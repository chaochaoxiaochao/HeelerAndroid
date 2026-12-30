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
        private const val MAX_TEXT = 160

        /** The same list the app shows as cards. A new report on a returned task is a new thing to decide. */
        @JvmStatic fun waiting(overview: JSONObject): List<Waiting> {
            val out = mutableListOf<Waiting>()
            val titles = HashMap<Long, String>()
            val tasks = overview.getJSONArray("tasks")
            for (i in 0 until tasks.length()) {
                val task = tasks.getJSONObject(i)
                val id = task.getLong("id")
                // Name the project too. It also keeps a short title clear of the bell Android draws after it, which takes taps.
                val title = "${task.getString("title").ifBlank { "任务 #$id" }} · ${task.optString("project")}"
                titles[id] = title
                if (task.getString("status") != "awaiting_merge" || task.optBoolean("merging")) continue
                val reports = task.getJSONArray("reports")
                val report = if (reports.length() > 0) reports.getJSONObject(reports.length() - 1).getLong("id") else 0
                out += Waiting("merge:$id:$report", "merge-$id", title, "等你合入 ${task.optString("base", "main")}")
            }
            val decisions = overview.getJSONArray("decisions")
            for (i in 0 until decisions.length()) {
                val row = decisions.getJSONObject(i)
                val id = row.getLong("id")
                val question = row.getString("question").lineSequence().first().take(MAX_TEXT)
                out += Waiting("decision:$id", "decision-$id", titles[row.optLong("taskId")] ?: "Bot", "等你选：$question")
            }
            return out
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
