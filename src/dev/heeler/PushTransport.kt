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
    private companion object {
        const val MAX_CURSOR = 9007199254740991L // Number.MAX_SAFE_INTEGER on the host
        val identity = Regex("[A-Za-z0-9_][A-Za-z0-9_.:%-]{0,127}")
    }

    init {
        require(client.matches(Regex("[a-zA-Z0-9_-]{16,64}")))
        require(socket.startsWith("/") && (herdr == "herdr" || herdr.startsWith("/")))
        require(listOf(socket, herdr, source).none { it.contains('\u0000') })
    }

    class Removed : IOException("主机订阅已移除")
    data class Event(
        val cursor: Long, val pane: String, val kind: String, val status: String,
        val terminal: String = "", val session: String = ""
    )
    private fun quote(s: String) = "'" + s.replace("'", "'\\''") + "'"
    private val args = listOf(client, socket, herdr).joinToString(" ", transform = ::quote)
    private fun nodeCommand(exec: Boolean, tail: String): String {
        val findNode =
            "N=\"\"; for c in \"$(command -v node 2>/dev/null)\" " +
            "\"\$HOME/.local/share/pi-node/current/bin/node\" " +
            "\"\$HOME/.volta/bin/node\" \"\$HOME/.asdf/shims/node\" \"\$HOME/.nodenv/shims/node\" " +
            "\"\$HOME/.local/share/fnm/aliases/default/bin/node\" \"\$HOME/.fnm/aliases/default/bin/node\" " +
            "\"\$HOME/.local/share/mise/shims/node\" " +
            "\"\$HOME/.nvm/versions/node\"/v*/bin/node " +
            "\"\$HOME/.local/share/fnm/node-versions\"/v*/installation/bin/node " +
            "\"\$HOME/.local/share/mise/installs/node\"/*/bin/node " +
            "/opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do " +
            "[ -n \"\$c\" ] && [ -x \"\$c\" ] && [ \"\$(\"\$c\" -p 'parseInt(process.versions.node,10)>=20' 2>/dev/null)\" = true ] && { N=\"\$c\"; break; }; " +
            "done; [ -n \"\$N\" ] || { echo '需要 Node.js 20 或更高版本' >&2; exit 127; }; "
        return Remote.PATH + findNode + (if (exec) "exec " else "") + "\"\$N\" " + tail
    }

    fun register(remote: Remote, install: Boolean): Long {
        val operation = if (install) "install" else "uninstall"
        val ch = remote.session.openChannel("exec") as ChannelExec
        ch.setCommand(nodeCommand(false, "--input-type=commonjs - $operation $args"))
        val reply = JSONObject(remote.request(ch, source.toByteArray()))
        if (!install && reply.getString("type") == "removed") return 0
        if (!install || reply.getString("type") != "ready") throw IOException("主机未确认订阅")
        return reply.cursor()
    }

    private fun JSONObject.cursor(field: String = "cursor"): Long {
        val raw = get(field)
        require(raw is Int || raw is Long)
        val n = getLong(field)
        require(n in 0..MAX_CURSOR)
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

    fun watch(
        remote: Remote, after: Long, ready: (cursor: Long, head: Long) -> Unit,
        receive: (Event) -> Unit, gap: (Long) -> Unit, pingSeconds: Int = 20
    ) {
        require(after in 0..MAX_CURSOR)
        require(pingSeconds in 15..120)
        val ch = remote.session.openChannel("exec") as ChannelExec
        try {
            val pingTail = if (pingSeconds == 20) "" else " $pingSeconds"
            val readDeadlineSec = pingSeconds * 3L + 10L
            ch.setCommand(nodeCommand(true, "--input-type=commonjs -e " +
                quote(source) + " -- watch $args $after$pingTail"))
            val input = BufferedInputStream(ch.inputStream)
            val out = ch.outputStream
            ch.connect(12000)
            var cursor = after
            var started = false
            while (!Thread.currentThread().isInterrupted) {
                // Bound even a live SSH session with a hung or partially written hook.
                val timeout = Remote.deadlines.schedule({ ch.disconnect() }, readDeadlineSec, TimeUnit.SECONDS)
                val msg = try { input.message() } finally { timeout.cancel(false) }
                if (msg == null) break
                val type = msg.getString("type")
                if (!started && type != "ready") throw IOException("缺少主机确认")
                when (type) {
                    "ready" -> {
                        require(!started)
                        cursor = msg.cursor()
                        val start = if (msg.has("start")) msg.cursor("start") else 0L
                        val head = if (msg.has("head")) msg.cursor("head") else cursor
                        require(start <= cursor && head - cursor in 0L..128L)
                        started = true
                        // Events before this device enrolled were never owed to it.
                        val expected = maxOf(after, start)
                        if (cursor > expected) gap(cursor - expected)
                        ready(cursor, head)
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
                        require(!pane.startsWith("-") && pane.matches(Regex("[a-zA-Z0-9_.:%-]{1,100}")))
                        require(kind.matches(Regex("[a-zA-Z0-9_. -]{1,64}")))
                        require(status in setOf("blocked", "done", "error"))
                        val terminal = msg.opt("terminal") as? String
                        val session = msg.opt("session") as? String
                        val event = if (terminal != null && identity.matches(terminal) &&
                            (!msg.has("session") || session != null && identity.matches(session))) {
                            Event(n, pane, kind, status, terminal, session.orEmpty())
                        } else Event(n, pane, kind, status)
                        // A slow listener can fall behind retention on a live channel too.
                        if (n > cursor + 1) gap(n - cursor - 1)
                        receive(event)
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
