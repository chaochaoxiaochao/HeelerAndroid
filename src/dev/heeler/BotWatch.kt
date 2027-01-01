package dev.heeler

import com.jcraft.jsch.ChannelDirectStreamLocal
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import dev.heeler.NoticeRules.From
import dev.heeler.NoticeRules.Item
import dev.heeler.NoticeRules.State
import org.json.JSONObject

/** What the bot of a host is at, read over the subscription's own SSH session. */
internal class BotWatch(private val remote: Remote) {
    companion object {
        private const val MAX_LINE = 256 * 1024
        /** The same number as BOT_PROTOCOL in bot.js. A service with another one is only offered an update. */
        private const val PROTOCOL = 3

        fun matches(overview: JSONObject) = overview.optInt("protocol") == PROTOCOL

        /**
         * All that can be told of it. What waits is the list the app shows as cards, and work that waits to be merged is in
         * there. A result whose task went on since is over: the list of tasks has only the newest round.
         */
        @JvmStatic fun items(overview: JSONObject): List<Item> {
            if (!matches(overview)) return emptyList()
            fun rows(name: String) = overview.optJSONArray(name)?.let { all -> List(all.length()) { all.getJSONObject(it) } }.orEmpty()
            val tasks = rows("tasks").associateBy { it.optLong("id") }
            val asks = rows("waiting").map {
                val task = tasks[it.optLong("taskId")]
                Item(From.BOT, State.ASK, it.getString("key"), task?.optString("title") ?: it.optString("title"), if (task == null) "" else "${it.optLong("taskId")}", it.getString("target"))
            }
            val asking = asks.mapTo(HashSet()) { it.thing }
            val work = tasks.values.mapNotNull { task ->
                val id = "${task.optLong("id")}"
                val view = task.optJSONObject("view")
                if (view == null || !view.optBoolean("live") || id in asking) return@mapNotNull null
                val title = task.optString("title")
                if (view.optString("tone") == "red") Item(From.BOT, State.ASK, "stuck:$id", title, id, step = "卡住了")
                else Item(From.BOT, State.RUN, "task:$id", title, id, step = step(view))
            }
            val results = rows("cards").filter { it.optString("kind") == "done" && it.isNull("outcome") && it.optLong("taskId") in tasks }.map {
                val task = tasks.getValue(it.optLong("taskId"))
                val said = task.optJSONObject("report")?.optString("status").orEmpty()
                Item(From.BOT, if (said.isEmpty() || said == "done") State.DONE else State.BAD, "done:${it.getLong("id")}", task.optString("title"),
                    "${it.optLong("taskId")}", "card-${it.getLong("id")}", at = it.optLong("at"))
            }
            return asks + work + results
        }

        /** The step it is at, counted like the steps on the page of the task. */
        private fun step(view: JSONObject): String {
            val plan = view.optJSONArray("plan")
            val at = (0 until (plan?.length() ?: 0)).indexOfFirst { plan!!.getJSONObject(it).optString("state") in setOf("now", "wait") }
            return if (at < 0) view.optString("name") else "第 ${at + 1}/${plan!!.length()} 步"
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
            // Several changes at once are one read.
            while (skipLine(input)) if (input.available() == 0) changed()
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
