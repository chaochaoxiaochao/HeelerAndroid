package dev.heeler

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/** Exercise Remote and PushTransport directly over disposable pinned OpenSSH sessions. */
object PushHostSsh {
    private data class Ready(val cursor: Long, val head: Long)
    private data class Gap(val count: Long)

    private fun until(label: String, seconds: Long, ready: () -> Boolean) {
        val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds)
        while (!ready()) {
            check(System.nanoTime() < end) { "Timed out waiting for $label" }
            Thread.sleep(50)
        }
    }

    @JvmStatic fun main(args: Array<String>) {
        val (path, user, port, fingerprint) = args
        val device = Remote.Device(ByteArray(32).apply { SecureRandom().nextBytes(this) })
        val home = File(path)
        File(home, "authorized_keys").writeText(device.line() + "\n")
        val profile = JSONObject().put("user", user).put("port", port.toInt())
            .put("addr", "127.0.0.1").put("fp", fingerprint)
        val sessions = mutableListOf<Remote>()
        fun open() = Remote(profile, device).apply {
            sessions.add(this)
            check(connect() && pin.found == fingerprint)
            init("")
            check(this.home == path)
        }
        val reader = Executors.newSingleThreadExecutor()
        try {
            val control = open()
            val source = File("assets/host/push.cjs").readText()
            fun client(code: String = source) = PushTransport(code, UUID.randomUUID().toString(), control.socket, "herdr")
            val transport = client()
            check(transport.register(control, true) == 0L)
            val journal = File(home, ".config/herdr/plugins/config/heeler-android-push/listener/state.json")
            check(journal.isFile)
            println("PASS JSch and pinned OpenSSH install the production asset over stdin")

            // A single queue verifies the warning arrives before the callback that commits the cursor.
            val messages = LinkedBlockingQueue<Any>()
            fun expect(expected: Any) {
                val received = messages.poll(15, TimeUnit.SECONDS)
                check(received == expected) { "Expected $expected, got $received" }
            }
            fun watch(stream: Remote, cursor: Long, device: PushTransport = transport) = reader.submit<Exception> {
                try {
                    device.watch(stream, cursor, { n, head -> messages.add(Ready(n, head)) },
                        { messages.add(it) }, { messages.add(Gap(it)) })
                    error("watch returned without an exit reason")
                } catch (e: IOException) {
                    e
                }
            }
            fun pid() = File(home, "pid.watch").readText().trim().toLong()
            fun stopped(pid: Long) = until("SSH watcher process exit", 5) {
                ProcessHandle.of(pid).map { !it.isAlive }.orElse(true)
            }
            fun disconnect(stream: Remote, listening: Future<Exception>) {
                val process = pid()
                stream.session.disconnect()
                check(listening.get(10, TimeUnit.SECONDS) !is PushTransport.Removed)
                stopped(process)
            }
            val first = open()
            val listening = watch(first, 0L)
            expect(Ready(0, 0))
            val previous = pid()
            val rootPane = JSONObject(control.exec("herdr workspace create --cwd \"\$HOME\""))
                .getJSONObject("result").getJSONObject("root_pane")
            val pane = rootPane.getString("pane_id")
            val terminal = rootPane.getString("terminal_id")
            check(terminal.startsWith("term_"))
            check(pane.matches(Regex("[a-zA-Z0-9:._]+")))
            fun report(status: String) = control.exec(
                "herdr pane report-agent $pane --source fixture --agent codex --state $status")
            report("blocked")
            val event = PushTransport.Event(1, pane, "codex", "blocked", terminal)
            expect(event)
            val acks = File(home, "acks")
            until("SSH pong", 25) { acks.exists() && acks.readText().startsWith("pong\n") }
            check(!listening.isDone)
            println("PASS Independent JSch exec -e stream delivered a real blocked event and acknowledged ping")

            disconnect(first, listening)
            check(control.session.isConnected)
            report("working")
            Thread.sleep(900)
            report("idle")
            until("offline completion committed by Herdr", 15) {
                JSONObject(journal.readText()).getJSONArray("sessions").getJSONObject(0).getLong("cursor") == 2L
            }
            check(messages.isEmpty())
            val next = open()
            check(next.session !== first.session && next.session !== control.session)
            val resumed = watch(next, event.cursor)
            expect(Ready(1, 2))
            val done = event.copy(cursor = 2, status = "done")
            expect(done)
            check(messages.poll(300, TimeUnit.MILLISECONDS) == null)
            check(pid() != previous)
            disconnect(next, resumed)
            println("PASS Disconnect stopped the host watcher. A fresh SSH session replayed just the offline completion")

            // Preload the real plugin's bounded journal in a single rename, as if hooks had
            // outpaced a disconnected or stalled reader. Exercise unmodified watch over SSH.
            val template = JSONObject(journal.readText()).getJSONArray("sessions").getJSONObject(0)
                .getJSONArray("events").getJSONObject(1).toString()
            fun retain(head: Long) {
                val state = JSONObject(journal.readText())
                val rows = JSONArray()
                for (n in head - 127..head) {
                    val row = JSONObject(template).put("cursor", n)
                    if (n == head - 127) row.remove("terminal") // older hooks
                    if (n == head - 126) row.put("session", "fixture-1")
                    rows.put(row)
                }
                state.getJSONArray("sessions").getJSONObject(0).put("cursor", head).put("events", rows)
                val temp = File(journal.parentFile, "new.json")
                temp.writeText(state.toString())
                Files.move(temp.toPath(), journal.toPath(), StandardCopyOption.ATOMIC_MOVE)
            }
            fun replay(head: Long) {
                expect(done.copy(cursor = head - 127, terminal = ""))
                expect(done.copy(cursor = head - 126, session = "fixture-1"))
                for (n in head - 125..head) expect(done.copy(cursor = n))
                check(messages.poll(200, TimeUnit.MILLISECONDS) == null)
            }
            retain(135)
            val catchup = open()
            val tail = watch(catchup, done.cursor)
            expect(Gap(5))
            expect(Ready(7, 135))
            replay(135)
            retain(266)
            expect(Gap(3))
            replay(266)
            disconnect(catchup, tail)
            println("PASS SSH retention gaps warn once before catch-up and live delivery of all 128 retained events")

            val late = client()
            check(late.register(control, true) == 266L)
            retain(394)
            val fresh = open()
            val firstWatch = watch(fresh, 0L, late)
            expect(Ready(266, 394))
            replay(394)
            disconnect(fresh, firstWatch)
            check(late.register(control, false) == 0L)
            val last = watch(open(), 395)
            expect(Ready(394, 394))
            check(messages.poll(200, TimeUnit.MILLISECONDS) == null)
            println("PASS New enrollment, exactly 128 events and a host rollback produce no false gap")

            val current = pid()
            check(transport.register(control, false) == 0L)
            val end = last.get(10, TimeUnit.SECONDS)
            check(end is PushTransport.Removed) { "Expected SSH exit status 42, got $end" }
            stopped(current)
            check(!journal.exists())
            check(!control.exec("herdr plugin list --json").contains("heeler-android-push"))
            println("PASS Active unsubscribe surfaced SSH exit 42 and removed the host watcher, journal and plugin")

            // Exercise malformed and legacy replies a current production hook will not emit.
            fun fixture(vararg frames: String): Throwable? {
                val lines = JSONObject.quote(frames.joinToString("\n", postfix = "\n"))
                return runCatching {
                    client("process.stdout.write($lines, () => process.exit(0))").watch(control, 0,
                        { n, head -> messages.add(Ready(n, head)) }, { messages.add(it) }, { messages.add(Gap(it)) })
                }.exceptionOrNull()
            }
            for (frame in listOf(
                """{"type":"ready","cursor":-1}""", """{"type":"ready","cursor":"4"}""",
                """{"type":"ready","cursor":9007199254740992}""", """{"type":"ready","cursor":4,"start":5}""",
                """{"type":"ready","cursor":5,"head":4}""", """{"type":"ready","cursor":0,"head":129}"""
            )) {
                check(fixture(frame) is IllegalArgumentException)
                check(messages.isEmpty())
            }
            val legacy = """{"type":"ready","cursor":0}"""
            val stale = """{"type":"event","cursor":3,"pane":"p1","status":"done","kind":"codex","terminal":"t","session":"/private/path"}"""
            check(fixture(legacy, stale, stale) is IOException)
            expect(Ready(0, 0))
            expect(Gap(2))
            expect(PushTransport.Event(3, "p1", "codex", "done"))
            check(messages.isEmpty())
            println("PASS Invalid cursor bounds fail before callbacks. Legacy and duplicate frames remain safe")
        } finally {
            sessions.forEach { it.session.disconnect() }
            reader.shutdownNow()
            Remote.deadlines.shutdownNow()
        }
    }
}
