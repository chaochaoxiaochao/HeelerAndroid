package dev.heeler

import com.jcraft.jsch.ChannelExec
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** Wire protocol for the bundled, unprivileged Herdr event plugin. No PTY, no shell interpolation. */
internal class PushTransport(
    private val source: String,
    private val client: String,
    private val socket: String,
    private val herdr: String
) {
    init {
        require(client.matches(Regex("[a-zA-Z0-9_-]{16,64}")))
        require(socket.startsWith("/") && (herdr == "herdr" || herdr.startsWith("/")))
        require(listOf(socket, herdr, source).none { it.contains('\u0000') })
    }

    class Removed : IOException("主机订阅已移除")
    data class Event(val cursor: Long, val pane: String, val kind: String, val status: String)
    private fun quote(s: String) = "'" + s.replace("'", "'\\''") + "'"
    private val args = listOf(client, socket, herdr).joinToString(" ", transform = ::quote)

    fun register(remote: Remote, install: Boolean): Long {
        val operation = if (install) "install" else "uninstall"
        val ch = remote.session.openChannel("exec") as ChannelExec
        ch.setCommand(Remote.PATH + "node --input-type=commonjs - $operation $args")
        val reply = JSONObject(remote.request(ch, source.toByteArray()))
        if (!install && reply.getString("type") == "removed") return 0
        if (!install || reply.getString("type") != "ready") throw IOException("主机未确认订阅")
        return reply.cursor()
    }

    private fun JSONObject.cursor(): Long {
        val n = getLong("cursor")
        require(n in 0..9007199254740991L && get("cursor").toString() == n.toString())
        return n
    }

    // Never let a bad stream allocate an unbounded line of text.
    private fun BufferedInputStream.message(): JSONObject? {
        val line = ByteArrayOutputStream()
        while (line.size() <= 1024) {
            when (val b = read()) {
                -1 -> return null
                10 -> return JSONObject(line.toString("UTF-8"))
                else -> line.write(b)
            }
        }
        throw IOException("主机事件过长")
    }

    fun watch(remote: Remote, after: Long, ready: (Long) -> Unit, receive: (Event) -> Unit) {
        require(after >= 0)
        val ch = remote.session.openChannel("exec") as ChannelExec
        try {
            ch.setCommand(Remote.PATH + "exec node --input-type=commonjs -e " +
                quote(source) + " -- watch $args $after")
            val input = BufferedInputStream(ch.inputStream)
            val out = ch.outputStream
            ch.connect(12000)
            var cursor = after
            var started = false
            while (!Thread.currentThread().isInterrupted) {
                // Bound even a live SSH session with a hung or partially written hook.
                val timeout = Remote.deadlines.schedule({ ch.disconnect() }, 65, TimeUnit.SECONDS)
                val msg = try { input.message() } finally { timeout.cancel(false) }
                if (msg == null) break
                val type = msg.getString("type")
                if (!started && type != "ready") throw IOException("缺少主机确认")
                when (type) {
                    "ready" -> {
                        require(!started)
                        started = true
                        cursor = msg.cursor()
                        ready(cursor)
                    }
                    "ping" -> {
                        out.write("pong\n".toByteArray())
                        out.flush()
                    }
                    "event" -> {
                        val n = msg.cursor()
                        if (n <= cursor) continue
                        val pane = msg.getString("pane")
                        val kind = msg.getString("kind")
                        val status = msg.getString("status")
                        require(pane.matches(Regex("[a-zA-Z0-9_.:%-]{1,100}")))
                        require(kind.matches(Regex("[a-zA-Z0-9_. -]{1,64}")))
                        require(status in setOf("blocked", "done", "error"))
                        receive(Event(n, pane, kind, status))
                        cursor = n
                    }
                    else -> throw IOException("无法识别主机事件")
                }
            }
            // SSH stream EOF and exit-status are separate protocol messages.
            val end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(750)
            while (!ch.isClosed && ch.exitStatus < 0 && System.nanoTime() < end) Thread.sleep(10)
            if (ch.exitStatus == 42) throw Removed()
            throw IOException("订阅已断开")
        } finally {
            ch.disconnect()
        }
    }
}
