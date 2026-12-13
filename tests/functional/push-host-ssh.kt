package dev.heeler

import java.io.File
import java.io.IOException
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** Exercise Remote and PushTransport directly over disposable pinned OpenSSH sessions. */
object PushHostSsh {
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
            val transport = PushTransport(File("assets/host/push.cjs").readText(), UUID.randomUUID().toString(),
                control.socket, "herdr")
            check(transport.register(control, true) == 0L)
            val journal = File(home, ".config/herdr/plugins/config/heeler-android-push/listener/state.json")
            check(journal.isFile)
            println("PASS JSch and pinned OpenSSH install the production asset over stdin")

            val heads = LinkedBlockingQueue<Long>()
            val events = LinkedBlockingQueue<PushTransport.Event>()
            fun watch(stream: Remote, cursor: Long) = reader.submit<Exception> {
                try {
                    transport.watch(stream, cursor, { heads.add(it) }, { events.add(it) })
                    error("watch returned without an exit reason")
                } catch (e: IOException) {
                    e
                }
            }
            fun pid() = File(home, "pid.watch").readText().trim().toLong()
            fun stopped(pid: Long) = until("SSH watcher process exit", 5) {
                ProcessHandle.of(pid).map { !it.isAlive }.orElse(true)
            }
            val first = open()
            val listening = watch(first, 0L)
            check(heads.poll(10, TimeUnit.SECONDS) == 0L)
            val previous = pid()
            val pane = JSONObject(control.exec("herdr workspace create --cwd \"\$HOME\""))
                .getJSONObject("result").getJSONObject("root_pane").getString("pane_id")
            check(pane.matches(Regex("[a-zA-Z0-9:._]+")))
            fun report(status: String) = control.exec(
                "herdr pane report-agent $pane --source fixture --agent codex --state $status")
            report("blocked")
            val event = events.poll(15, TimeUnit.SECONDS)
            check(event == PushTransport.Event(1, pane, "codex", "blocked")) { "Unexpected blocked event $event" }
            val acks = File(home, "acks")
            until("SSH pong", 25) { acks.exists() && acks.readText().startsWith("pong\n") }
            check(!listening.isDone)
            println("PASS Independent JSch exec -e stream delivered a real blocked event and acknowledged ping")

            first.session.disconnect()
            check(listening.get(10, TimeUnit.SECONDS) !is PushTransport.Removed)
            stopped(previous)
            check(control.session.isConnected)
            report("working")
            Thread.sleep(900)
            report("idle")
            until("offline completion committed by Herdr", 15) {
                JSONObject(journal.readText()).getJSONArray("sessions").getJSONObject(0).getLong("cursor") == 2L
            }
            check(events.isEmpty())
            val next = open()
            check(next.session !== first.session && next.session !== control.session)
            val resumed = watch(next, event.cursor)
            check(heads.poll(10, TimeUnit.SECONDS) == 1L)
            val done = events.poll(10, TimeUnit.SECONDS)
            check(done == PushTransport.Event(2, pane, "codex", "done")) { "Unexpected completion $done" }
            check(events.poll(300, TimeUnit.MILLISECONDS) == null)
            val current = pid()
            check(current != previous)
            println("PASS Disconnect stopped the host watcher. A fresh SSH session replayed just the offline completion")

            check(transport.register(control, false) == 0L)
            val end = resumed.get(10, TimeUnit.SECONDS)
            check(end is PushTransport.Removed) { "Expected SSH exit status 42, got $end" }
            stopped(current)
            check(!journal.exists())
            check(!control.exec("herdr plugin list --json").contains("heeler-android-push"))
            println("PASS Active unsubscribe surfaced SSH exit 42 and removed the host watcher, journal and plugin")
        } finally {
            sessions.forEach { it.session.disconnect() }
            reader.shutdownNow()
            Remote.deadlines.shutdownNow()
        }
    }
}
