package dev.heeler

import com.jcraft.jsch.ChannelDirectStreamLocal
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import org.json.JSONObject

/** What waits for the user on a host's bot service and what it finished, read over the subscription's own SSH session. */
internal class BotWatch(private val remote: Remote) {
    data class Waiting(val key: String, val target: String, val title: String, val text: String)
    /** A result. `at` is the computer's time, and `well` is false when the agent could not finish. */
    data class Done(val notice: Waiting, val at: Long, val well: Boolean)

    companion object {
        private const val MAX_LINE = 256 * 1024
        /** The same number as BOT_PROTOCOL in bot.js. A service with another one is only offered an update. */
        private const val PROTOCOL = 3

        fun matches(overview: JSONObject) = overview.optInt("protocol") == PROTOCOL

        /** What the service says waits for the user, the same list the app shows as cards. */
        @JvmStatic fun waiting(overview: JSONObject): List<Waiting> {
            if (!matches(overview)) return emptyList()
            val rows = overview.optJSONArray("waiting") ?: return emptyList()
            return List(rows.length()) { rows.getJSONObject(it) }
                .map { Waiting(it.getString("key"), it.getString("target"), it.getString("title"), it.getString("text")) }
        }

        /** Results that need nothing from the user. One whose task went on since is over: the list of tasks has only the newest round. Work that waits to be merged is in `waiting`, and merged work was tapped by the user. */
        @JvmStatic fun done(overview: JSONObject): List<Done> {
            if (!matches(overview)) return emptyList()
            val tasks = overview.optJSONArray("tasks")
            val status = (0 until (tasks?.length() ?: 0)).mapNotNull { tasks!!.optJSONObject(it) }
                .associate { it.optLong("id") to it.optJSONObject("report")?.optString("status").orEmpty() }
            val cards = overview.optJSONArray("cards") ?: return emptyList()
            return (0 until cards.length()).mapNotNull { cards.optJSONObject(it) }
                .filter { it.optString("kind") == "done" && it.isNull("outcome") && it.optLong("taskId") in status }
                .map {
                    val id = it.getLong("id")
                    val well = status[it.optLong("taskId")].orEmpty().let { said -> said.isEmpty() || said == "done" }
                    val project = if (it.isNull("project")) "Bot" else it.optString("project")
                    Done(Waiting("done:$id", "card-$id", "${it.optString("title")} · $project", (if (well) "✓ " else "没做完：") + it.optString("headline")), it.optLong("at"), well)
                }
        }

        /** Active Bot tasks (or the Bot replying) mapped from `task.view` for the live lockscreen card and Super Island. */
        @JvmStatic fun live(hostId: String, overview: JSONObject): List<AgentStatus.LiveAgent> {
            if (!matches(overview)) return emptyList()
            val tasks = overview.optJSONArray("tasks")
            val out = ArrayList<AgentStatus.LiveAgent>()
            if (tasks != null) {
                for (i in 0 until tasks.length()) {
                    val t = tasks.optJSONObject(i) ?: continue
                    val view = t.optJSONObject("view") ?: continue
                    if (!view.optBoolean("live", false)) continue
                    val status = when (view.optString("tone")) {
                        "amber", "red" -> "blocked"
                        "blue", "grey" -> "working"
                        else -> continue
                    }
                    val title = t.optString("title").trim().ifEmpty { "一件事" }
                    val stateName = view.optString("name").trim()
                    val plan = view.optJSONArray("plan")
                    val count = plan?.length() ?: 0
                    val done = (0 until count).count { plan!!.optJSONObject(it)?.optString("state") == "done" }
                    val stepTag = if (count > 1) "$done/$count" else ""
                    val extras = buildList {
                        if (stateName.isNotEmpty() && stateName != "在做") add(stateName)
                        if (stepTag.isNotEmpty()) add(stepTag)
                    }
                    val label = if (extras.isEmpty()) "Bot · $title" else "Bot · $title（${extras.joinToString(" · ")}）"
                    out.add(AgentStatus.LiveAgent(label, "bot", status, hostId))
                }
            }
            if (out.isEmpty() && overview.optBoolean("busy", false)) {
                out.add(AgentStatus.LiveAgent("Bot · 正在回复", "bot", "working", hostId))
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
