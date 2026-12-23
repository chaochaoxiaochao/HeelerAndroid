package dev.heeler

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import java.io.IOException
import java.security.KeyStore
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Future
import javax.crypto.SecretKey
import org.json.JSONObject

/** User-started, visible SSH subscription. The Activity and its WebView can be destroyed independently. */
class PushService : Service() {
    companion object {
        private const val CHANNEL = "ssh_events"
        private const val NOTICE = 0x534853
        private const val STOP = "dev.heeler.PAUSE_SUBSCRIPTIONS"
        private val states = ConcurrentHashMap<String, String>()
        private val operations = ConcurrentHashMap.newKeySet<String>()
        private val lock = Any()
        private val main = Handler(Looper.getMainLooper())
        private var instance: PushService? = null // main thread only
        private fun prefs(c: Context) = c.getSharedPreferences("subscriptions", MODE_PRIVATE)
        private fun enabled(p: SharedPreferences) = p.all.keys.filter { it.startsWith("active:") }.map { it.substringAfter(':') }

        private fun allowed(c: Context): Boolean {
            val m = c.getSystemService(NotificationManager::class.java)
            return m.areNotificationsEnabled() && m.getNotificationChannel("agents")?.importance != NotificationManager.IMPORTANCE_NONE
        }
        private fun client(p: SharedPreferences, id: String) = p.getString("client:$id", null)
        private fun transport(c: Context, id: String, socket: String, profile: JSONObject): PushTransport {
            val code = c.assets.open("host/push.cjs").bufferedReader().use { it.readText() }
            return PushTransport(code, id, socket, profile.optString("herdr").ifEmpty { "herdr" })
        }

        @JvmStatic fun state(c: Context, id: String): String {
            val p = prefs(c)
            if (!p.contains("active:$id")) return if (p.contains("client:$id")) "paused" else "off"
            return if (!allowed(c)) "denied" else states[id] ?: "starting"
        }
        @JvmStatic fun covers(c: Context, id: String) = state(c, id) == "online"

        // Count and revision stay visible in Settings even if Android limits
        // the notification drawer. An old tap must not clear a newer warning.
        @JvmStatic fun gapReceipt(c: Context, id: String): String =
            prefs(c).getString("gap:$id", "").orEmpty()

        @JvmStatic fun acknowledge(c: Context, id: String, receipt: String): Boolean = synchronized(lock) {
            if (receipt.isEmpty() || receipt != gapReceipt(c, id)) return@synchronized false
            check(prefs(c).edit().remove("gap:$id").commit())
            c.getSystemService(NotificationManager::class.java).cancel("gap:$id", 0)
            true
        }

        @JvmStatic fun resumeEnabled(c: Context) {
            if (enabled(prefs(c)).isEmpty() || !allowed(c)) return
            try {
                c.startForegroundService(Intent(c, PushService::class.java))
            } catch (_: RuntimeException) {
                // Android can reject a foreground service launch after the user presses Home.
                enabled(prefs(c)).forEach { if (states[it] != "online") states[it] = "stopped" }
            }
        }

        // Persist the client id before touching the remote plugin. A lost install
        // reply can then be retried or removed using the same id.
        @JvmStatic fun subscribe(a: Main, id: String): Boolean {
            require(allowed(a)) { "请先允许 Agent 通知" }
            check(operations.add(id)) { "订阅操作正在进行" }
            try {
                val p = prefs(a)
                val r = a.remote(id)
                val profile = a.host(id)
                check(profile.optString("fp").isNotEmpty() && r.pin.found == profile.getString("fp"))
                val token = UUID.randomUUID().toString()
                val key = synchronized(lock) {
                    val k = client(p, id) ?: UUID.randomUUID().toString()
                    check(p.edit().putString("client:$id", k).putString("pending:$id", token).commit())
                    k
                }
                val head = try {
                    transport(a, key, r.socket, profile).register(r, true)
                } catch (e: Exception) {
                    val detail = e.message?.trim()?.lineSequence()?.firstOrNull()?.take(120).orEmpty()
                    val suffix = if (detail.isNotEmpty() && !detail.startsWith("Value ") && !detail.startsWith("End of input"))
                        "（$detail）" else ""
                    throw IOException("订阅失败$suffix。请检查主机上的 Herdr TUI 和 Node.js 20 或更高版本。")
                }
                synchronized(a.hostTickets) {
                    synchronized(lock) {
                        check(!a.closed && a.hostManager.activeSession(id) === r && p.getString("pending:$id", null) == token) {
                            "连接已变化，请重新检查主机订阅"
                        }
                        val edit = p.edit().remove("pending:$id")
                        if (!p.contains("active:$id")) edit.putLong("cursor:$id", head)
                        check(edit.putString("active:$id", token).putString("via:$id", profile.optString("jump")).commit())
                        states[id] = "starting"
                    }
                }
                resumeEnabled(a)
                return true
            } finally {
                operations.remove(id)
            }
        }

        @JvmStatic fun unsubscribe(a: Main, id: String): Boolean {
            check(operations.add(id)) { "订阅操作正在进行" }
            try {
                val p = prefs(a)
                val key = client(p, id) ?: return true
                pause(a, id, false)
                try {
                    val r = a.remote(id)
                    transport(a, key, r.socket, a.host(id)).register(r, false)
                } catch (_: Exception) {
                    throw IOException("本机已暂停。连接主机后可重试移除订阅。")
                }
                synchronized(lock) {
                    if (client(p, id) == key) check(p.edit().remove("client:$id").remove("cursor:$id")
                        .remove("gap:$id").commit())
                }
                return true
            } finally {
                operations.remove(id)
            }
        }

        private fun pause(c: Context, id: String, forget: Boolean) {
            val p = prefs(c)
            synchronized(lock) {
                if (!p.contains("client:$id")) return
                val edit = p.edit().remove("active:$id").remove("pending:$id").remove("via:$id")
                if (forget) edit.remove("client:$id").remove("cursor:$id").remove("gap:$id")
                check(edit.commit())
                states.remove(id)
                val manager = c.getSystemService(NotificationManager::class.java)
                manager.cancel("gap:$id", 0)
                manager.cancel("replay:$id", 0)
                manager.activeNotifications.filter { it.tag?.startsWith("push:$id:") == true }
                    .forEach { manager.cancel(it.tag, it.id) }
            }
            main.post { instance?.sync() }
        }

        @JvmStatic fun invalidate(c: Context, id: String, forget: Boolean) {
            pause(c, id, forget)
            val p = prefs(c)
            enabled(p).filter { p.getString("via:$it", null) == id }.forEach { pause(c, it, false) }
        }
    }

    private val workers = Executors.newCachedThreadPool()
    private val jobs = mutableMapOf<String, Subscription>()
    private val store by lazy { prefs(this) }
    private val manager by lazy { getSystemService(NotificationManager::class.java) }

    override fun onBind(intent: Intent?) = null
    override fun onCreate() {
        super.onCreate()
        instance = this
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "SSH 后台连接", NotificationManager.IMPORTANCE_LOW))
    }

    private fun open() = PendingIntent.getActivity(this, 3, Intent(this, Main::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE)

    private fun ongoing(): Notification {
        val all = enabled(store)
        val online = all.count { states[it] == "online" }
        val label = if (!allowed(this)) "通知权限已关闭" else "已连接 $online / ${all.size} 台主机"
        val stop = PendingIntent.getService(this, 4, Intent(this, PushService::class.java)
            .setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("Heeler 后台推送")
            .setContentText(label).setContentIntent(open()).setOngoing(true).setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null, "全部暂停", stop).build()).build()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTICE, ongoing())
        if (intent?.action == STOP) enabled(store).forEach { pause(this, it, false) }
        sync()
        return if (jobs.isNotEmpty()) START_STICKY else START_NOT_STICKY
    }

    private fun sync() {
        val active = enabled(store).associateWith { store.getString("active:$it", null) }
        for ((id, sub) in jobs.toMap()) if (active[id] != sub.token) {
            jobs.remove(id)
            sub.stop()
        }
        for ((id, token) in active) if (token != null && id !in jobs) {
            val sub = Subscription(id, token)
            jobs[id] = sub
            sub.start()
        }
        if (jobs.isEmpty()) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        } else manager.notify(NOTICE, ongoing())
    }

    override fun onDestroy() {
        instance = null
        jobs.values.forEach { it.stop() }
        workers.shutdownNow()
        jobs.clear()
        states.clear()
        super.onDestroy()
    }

    private inner class Subscription(val id: String, val token: String) {
        @Volatile private var cancelled = false
        @Volatile private var direct: Remote? = null
        @Volatile private var proxy: Remote? = null
        private lateinit var job: Future<*>
        private fun active() = !cancelled && store.getString("active:$id", null) == token
        private fun update(s: String) {
            if (!active() || states.put(id, s) == s) return
            main.post { if (active() && instance === this@PushService) manager.notify(NOTICE, ongoing()) }
        }
        private fun summary(tag: String, title: String, text: String) {
            val note = Notification.Builder(this@PushService, "agents")
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle(title).setContentText(text)
                .setContentIntent(open()).setAutoCancel(true).setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).build()
            manager.notify("$tag:$id", 0, note)
        }

        // Commit the gap and cursor together, including a jump while already
        // connected. Reconnecting at the saved cursor must not count it twice.
        private fun save(cursor: Long, lost: Long) {
            check(active())
            val edit = store.edit().putLong("cursor:$id", cursor)
            if (lost > 0) {
                val previous = gapReceipt(this@PushService, id).substringBefore(':').toLongOrNull() ?: 0
                val count = Math.addExact(previous, lost)
                edit.putString("gap:$id", "$count:${UUID.randomUUID()}")
                summary("gap", "Heeler · 通知有缺失", "有 $count 条较早的通知已超出主机保留范围")
            }
            check(edit.commit())
        }

        private fun event(e: PushTransport.Event, key: SecretKey) {
            val title = when (e.status) {
                "blocked" -> "等待回应"
                "done" -> "已完成"
                else -> "出错"
            }
            // Preserve a short-lived approval even if completion follows immediately.
            // A replay after interruption replaces the same notification id.
            val note = Notification.Builder(this@PushService, "agents")
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle("Heeler · " + e.kind).setContentText(title)
                .setContentIntent(AgentNotification.open(this@PushService, key, JSONObject()
                    .put("host", id).put("backend", "herdr").put("pane", e.pane)
                    .put("kind", e.kind).put("terminal", e.terminal).put("session", e.session), token))
                .setAutoCancel(true).setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).build()
            manager.notify("push:$id:${e.pane}:${e.status}", e.cursor.toInt(), note)
        }

        private fun connect() {
            val secrets = getSharedPreferences("hosts", MODE_PRIVATE)
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val key = ks.getKey("heeler", null) as SecretKey
            fun read(k: String) = Main.readStored(secrets, key, k)
            fun host(k: String) = JSONObject(String(read("h$k"), Charsets.UTF_8))
            val profile = host(id)
            val clientId = client(store, id) ?: return
            val device = Remote.Device(read("seed"))
            val jump = profile.optString("jump")
            if (jump.isNotEmpty()) {
                val via = Remote(host(jump), device)
                proxy = via
                check(active() && via.connect())
            }
            val remote = Remote(profile, device)
            direct = remote
            proxy?.let { remote.session.setProxy(Jump(it.session)) }
            check(active() && remote.connect() && active())
            remote.init(profile.optString("sock"))
            val reader = transport(this@PushService, clientId, remote.socket, profile)
            var lost = 0L
            var through = 0L
            var batched = 0
            reader.watch(remote, store.getLong("cursor:$id", 0), { cursor, head ->
                synchronized(lock) {
                    save(cursor, lost)
                    lost = 0
                    // Avoid exhausting Android's per-app notification slots.
                    // Small replays and all subsequent live events stay individual.
                    if (head - cursor > 8) through = head
                }
                update("online")
            }, { e ->
                synchronized(lock) {
                    check(active() && allowed(this@PushService))
                    if (e.cursor <= through) batched++
                    if (e.cursor >= through) {
                        if (batched > 0) {
                            summary("replay", "Heeler · 离线通知", "已补收 $batched 条通知，请查看 Agent 当前状态")
                            batched = 0
                        }
                        if (e.cursor > through) event(e, key)
                        // No intermediate advancement if the replay was interrupted.
                        save(e.cursor, lost)
                        lost = 0
                    }
                }
            }, { count -> lost = Math.addExact(lost, count) })
        }
        private fun close() {
            direct?.session?.disconnect()
            proxy?.session?.disconnect()
        }
        fun start() {
            job = workers.submit {
                var delay = 1500L
                while (active()) {
                    try {
                        check(allowed(this@PushService))
                        connect()
                    } catch (_: PushTransport.Removed) {
                        synchronized(lock) { if (active()) pause(this@PushService, id, false) }
                        break
                    } catch (_: Exception) {
                        if (states[id] == "online") delay = 1500L
                        update("retrying")
                    } finally {
                        close()
                        direct = null
                        proxy = null
                    }
                    if (active()) Thread.sleep(delay)
                    delay = minOf(60000, delay * 2)
                }
            }
        }
        fun stop() {
            cancelled = true
            job.cancel(true)
            // Closing the SSH channel unblocks a reader; never do network I/O on the main thread.
            Thread({ close() }, "heeler-push-close").start()
        }
    }
}
