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
import java.util.concurrent.atomic.AtomicBoolean
import javax.crypto.SecretKey
import org.json.JSONObject

/** User-started, visible SSH subscription. The Activity and its WebView can be destroyed independently. */
class PushService : Service() {
    private data class PaneMeta(val label: String, val terminal: String, val pathSession: Boolean)

    companion object {
        private const val NOTICE = 0x534853
        private const val STOP = "dev.heeler.PAUSE_SUBSCRIPTIONS"
        private val states = ConcurrentHashMap<String, String>()
        private val operations = ConcurrentHashMap.newKeySet<String>()
        /** What the bot of each host has to tell now. */
        private val botItems = ConcurrentHashMap<String, List<NoticeRules.Item>>()
        private val paneMeta = ConcurrentHashMap<String, PaneMeta>()
        private val lock = Any()
        private val main = Handler(Looper.getMainLooper())
        private var instance: PushService? = null // main thread only

        /** How long a result stays where progress is shown. */
        private const val GLOW_MS = 6000L
        private fun prefs(c: Context) = c.getSharedPreferences("subscriptions", MODE_PRIVATE)
        private fun enabled(p: SharedPreferences) = p.all.keys.filter { it.startsWith("active:") }.map { it.substringAfter(':') }

        private fun allowed(c: Context) = NoticeCenter.allowed(c)
        private fun client(p: SharedPreferences, id: String) = p.getString("client:$id", null)
        private fun transport(c: Context, id: String, socket: String, profile: JSONObject): PushTransport {
            val code = c.assets.open("host/push.cjs").bufferedReader().use { it.readText() }
            return PushTransport(code, id, socket, profile.optString("herdr").ifEmpty { "herdr" })
        }

        @JvmStatic fun hasActiveSubscriptions(c: Context): Boolean = enabled(prefs(c)).isNotEmpty()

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
                        check(edit.putString("active:$id", token)
                            .putString("via:$id", profile.optString("jump"))
                            .putString("socket:$id", r.socket).commit())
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
                        .remove("gap:$id").remove("socket:$id").remove("bot:$id").remove("botDone:$id").commit())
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
                if (forget) edit.remove("client:$id").remove("cursor:$id").remove("gap:$id").remove("socket:$id").remove("bot:$id").remove("botDone:$id")
                check(edit.commit())
                states.remove(id)
                botItems.remove(id)
                paneMeta.keys.filter { it.startsWith("$id:") }.forEach { paneMeta.remove(it) }
                val manager = c.getSystemService(NotificationManager::class.java)
                manager.cancel("gap:$id", 0)
                manager.cancel("replay:$id", 0)
                manager.activeNotifications.filter { it.tag?.startsWith("push:$id:") == true || it.tag?.startsWith("bot:$id:") == true }
                    .forEach { manager.cancel(it.tag, it.id) }
            }
            main.post { instance?.sync() }
        }

        @JvmStatic fun invalidate(c: Context, id: String, forget: Boolean) {
            pause(c, id, forget)
            val p = prefs(c)
            enabled(p).filter { p.getString("via:$it", null) == id }.forEach { pause(c, it, false) }
        }

        @JvmStatic fun refreshOngoing() {
            main.post { instance?.postOngoing() }
        }

        @JvmStatic fun cancelReplayNotices(c: Context) {
            val manager = c.getSystemService(NotificationManager::class.java)
            manager.activeNotifications.filter { it.tag?.startsWith("replay:") == true }
                .forEach { manager.cancel(it.tag, it.id) }
        }

        /** The user has seen it in the app. */
        @JvmStatic fun cancelBotNotice(c: Context, hostId: String, key: String) =
            c.getSystemService(NotificationManager::class.java).cancel("bot:$hostId:$key", 0)

        @JvmStatic fun cancelPaneNotifications(c: Context, hostId: String, paneId: String) {
            if (hostId.isEmpty() || paneId.isEmpty()) return
            val manager = c.getSystemService(NotificationManager::class.java)
            val prefix = "push:$hostId:$paneId:"
            manager.activeNotifications.filter { it.tag?.startsWith(prefix) == true }
                .forEach { manager.cancel(it.tag, it.id) }
        }

        private fun cleanTitle(raw: String): String {
            var s = raw.trim()
            if (s.startsWith("π - ")) s = s.removePrefix("π - ").trim()
            if (s.startsWith("π ")) s = s.removePrefix("π ").trim()
            return s.replace(Regex("^[\\u2800-\\u28ff·✢✳✶✻✽◐◓◑◒]\\s*"), "").trim()
        }
    }

    private val workers = Executors.newCachedThreadPool()
    private val jobs = mutableMapOf<String, Subscription>()
    private val store by lazy { prefs(this) }
    private val manager by lazy { getSystemService(NotificationManager::class.java) }
    private val networkListener = NetworkMonitor.Listener { event, _ ->
        main.post {
            val activeSubs = jobs.values.toList()
            when (event) {
                NetworkMonitor.Event.LOST -> activeSubs.forEach { it.onNetworkLost() }
                NetworkMonitor.Event.AVAILABLE, NetworkMonitor.Event.CHANGED ->
                    activeSubs.forEach { it.onNetworkChanged() }
            }
        }
    }

    override fun onBind(intent: Intent?) = null
    override fun onCreate() {
        super.onCreate()
        instance = this
        ConnLog.init(this)
        NetworkMonitor.addListener(this, networkListener)
        NoticeCenter.ensureChannels(this)
    }

    private fun open() = PendingIntent.getActivity(this, 3, Intent(this, Main::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE)

    /** A result that just came, shown for a moment where progress is shown. Main thread only, like `shown`. */
    private var glow: NoticeRules.Item? = null
    private var shown: NoticeRules.Live? = null
    private val dim = Runnable { glow = null; postOngoing() }

    private fun ongoing(): Notification {
        val all = enabled(store)
        val online = all.count { states[it] == "online" }
        val idle = when {
            !allowed(this) -> "通知权限已关闭"
            online == all.size -> "Heeler 已连接"
            online == 0 -> "Heeler 正在连接…"
            else -> "Heeler 已连接 $online/${all.size} 台"
        }
        val live = NoticeRules.live(all.flatMap { botItems[it].orEmpty() }, glow, NoticeCenter.settings(this), idle)
        shown = live
        return NoticeCenter.live(this, live, open())
    }

    private fun postOngoing() {
        main.post {
            if (instance === this@PushService && jobs.isNotEmpty()) {
                val before = shown
                val note = ongoing()
                if (shown != before) manager.notify(NOTICE, note)
            }
        }
    }

    private fun show(item: NoticeRules.Item) {
        main.post {
            glow = item
            main.removeCallbacks(dim)
            main.postDelayed(dim, GLOW_MS)
            postOngoing()
        }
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
        NetworkMonitor.removeListener(networkListener)
        instance = null
        jobs.values.forEach { it.stop() }
        workers.shutdownNow()
        jobs.clear()
        states.clear()
        botItems.clear()
        main.removeCallbacks(dim)
        paneMeta.clear()
        super.onDestroy()
    }

    private inner class Subscription(val id: String, val token: String) {
        @Volatile private var cancelled = false
        @Volatile private var direct: Remote? = null
        @Volatile private var proxy: Remote? = null
        @Volatile private var networkOffline = !NetworkMonitor.isOnline()
        @Volatile private var wakeRequested = false
        private val sleepLock = Object()
        private lateinit var job: Future<*>
        private fun active() = !cancelled && store.getString("active:$id", null) == token
        private fun update(s: String) {
            if (!active() || states.put(id, s) == s) return
            postOngoing()
        }

        /** The names of the panes, for a notice about one of them. */
        private fun readLabels(remote: Remote) {
            if (!active() || !remote.session.isConnected) return
            try {
                val res = remote.rpc("session.snapshot", JSONObject())
                val snap = res.optJSONObject("snapshot") ?: return
                val wsLabels = mutableMapOf<String, String>()
                val wsArr = snap.optJSONArray("workspaces")
                if (wsArr != null) {
                    for (i in 0 until wsArr.length()) {
                        val w = wsArr.optJSONObject(i) ?: continue
                        val wid = w.optString("workspace_id")
                        val lbl = w.optString("label").trim()
                        if (wid.isNotEmpty() && lbl.isNotEmpty()) wsLabels[wid] = lbl
                    }
                }
                val tabLabels = mutableMapOf<String, String>()
                val tabArr = snap.optJSONArray("tabs")
                if (tabArr != null) {
                    for (i in 0 until tabArr.length()) {
                        val t = tabArr.optJSONObject(i) ?: continue
                        val tid = t.optString("tab_id")
                        val lbl = t.optString("label").trim()
                        if (tid.isNotEmpty() && lbl.isNotEmpty()) tabLabels[tid] = lbl
                    }
                }
                val agents = snap.optJSONArray("agents") ?: return
                val seenKeys = mutableSetOf<String>()
                for (i in 0 until agents.length()) {
                    val a = agents.optJSONObject(i) ?: continue
                    val paneId = a.optString("pane_id")
                    if (paneId.isEmpty()) continue
                    val kind = a.optString("agent").ifEmpty { "agent" }
                    val terminal = a.optString("terminal_id")
                    val wsLabel = wsLabels[a.optString("workspace_id")].orEmpty()
                    val tabLabel = tabLabels[a.optString("tab_id")].orEmpty()
                    val title = cleanTitle(
                        a.optString("terminal_title_stripped")
                            .ifEmpty { a.optString("terminal_title") }
                            .ifEmpty { a.optString("name") }
                            .ifEmpty { a.optString("title") }
                    )
                    val detail = when {
                        title.isNotEmpty() && !title.equals(wsLabel, ignoreCase = true) -> title
                        tabLabel.isNotEmpty() && !tabLabel.matches(Regex("^\\d+$")) &&
                            !tabLabel.equals(wsLabel, ignoreCase = true) -> tabLabel
                        else -> ""
                    }
                    val livePrimary = when {
                        wsLabel.isNotEmpty() && !wsLabel.equals(kind, ignoreCase = true) -> wsLabel
                        detail.isNotEmpty() && !detail.equals(kind, ignoreCase = true) -> detail
                        wsLabel.isNotEmpty() -> wsLabel
                        else -> ""
                    }
                    val liveLabel = if (livePrimary.isNotEmpty() && !livePrimary.equals(kind, ignoreCase = true)) {
                        "$livePrimary · $kind"
                    } else {
                        kind
                    }
                    val sess = a.optJSONObject("agent_session")
                    val pathSession = sess?.optString("kind") == "path"
                    val key = "$id:$paneId"
                    seenKeys.add(key)
                    paneMeta[key] = PaneMeta(liveLabel, terminal, pathSession)
                }
                paneMeta.keys.filter { it.startsWith("$id:") && it !in seenKeys }.forEach { paneMeta.remove(it) }
            } catch (_: Exception) {
                // Snapshot enrichment is best-effort; never interrupt the push event stream.
            }
        }

        private fun summary(tag: String, title: String, text: String) {
            val note = NoticeCenter.builder(this@PushService, null, title, text, open()).setOnlyAlertOnce(true).build()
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
            direct?.let { readLabels(it) }
            val meta = paneMeta["$id:${e.pane}"]
            val tag = "push:$id:${e.pane}:${e.status}"
            val item = NoticeCenter.agent(e.status, tag, meta?.label.orEmpty().ifEmpty { e.kind }, e.pane) ?: return
            if (!NoticeRules.alerts(id, item, NoticeCenter.settings(this@PushService), NoticeCenter.looking())) return
            val terminal = e.terminal.ifEmpty { meta?.terminal.orEmpty() }
            val pathSession = e.session.isEmpty() && meta?.pathSession == true
            val payload = JSONObject()
                .put("host", id).put("backend", "herdr").put("pane", e.pane)
                .put("kind", e.kind).put("terminal", terminal).put("session", e.session)
            if (pathSession) payload.put("pathSession", true)
            // If the user has not dismissed/opened an existing unread alert for
            // this same (host, pane, status), update it silently in place instead
            // of stacking duplicates or buzzing repeatedly.
            val existing = manager.activeNotifications.firstOrNull { it.tag == tag }
            val noteId = existing?.id ?: e.cursor.toInt()
            val builder = NoticeCenter.alert(this@PushService, item, AgentNotification.open(this@PushService, key, payload, token))
                .setGroup("heeler_alerts")
            if (existing != null) builder.setOnlyAlertOnce(true)
            manager.notify(tag, noteId, builder.build())
        }

        /** Tells each new thing once and removes what was handled, here or anywhere else. */
        private fun tellBot(items: List<NoticeRules.Item>, key: SecretKey) = synchronized(lock) {
            if (!active() || !allowed(this@PushService)) return@synchronized
            val memory = NoticeRules.Memory(store.getStringSet("bot:$id", emptySet()).orEmpty(), if (store.contains("botDone:$id")) store.getLong("botDone:$id", 0L) else null)
            val plan = NoticeRules.bot(id, items, memory, NoticeCenter.settings(this@PushService), NoticeCenter.looking())
            val prefix = "bot:$id:"
            manager.activeNotifications.filter { it.tag?.startsWith(prefix) == true && it.tag.removePrefix(prefix) !in plan.keep }
                .forEach { manager.cancel(it.tag, it.id) }
            for (item in plan.tell) {
                val target = JSONObject().put("host", id).put("backend", "bot").put("pane", item.target).put("kind", "bot")
                manager.notify(prefix + item.key, 0, NoticeCenter.alert(this@PushService, item, AgentNotification.open(this@PushService, key, target, token)).build())
            }
            if (plan.memory != memory) check(store.edit().putStringSet("bot:$id", plan.memory.asked).putLong("botDone:$id", plan.memory.doneAt ?: 0L).commit())
            botItems[id] = items
            plan.glow?.let(::show)
            postOngoing()
        }

        /** Follows the host's bot for as long as this SSH session lives. A host without a bot costs a check every few minutes. */
        private fun followBot(remote: Remote, key: SecretKey, alive: AtomicBoolean) {
            val bot = BotWatch(remote)
            while (alive.get() && active() && remote.session.isConnected) {
                var wait = 300_000L
                try {
                    // Another version is left alone until it is updated.
                    if (bot.present() && BotWatch.matches(bot.overview())) {
                        wait = 3_000L
                        bot.follow {
                            tellBot(BotWatch.items(bot.overview()), key)
                        }
                    }
                } catch (e: Exception) {
                    ConnLog.record(id, "bot: ${e.message ?: e.javaClass.simpleName}")
                }
                // Nobody knows any more how far it is.
                if (active() && botItems.remove(id) != null) postOngoing()
                try {
                    Thread.sleep(wait)
                } catch (_: InterruptedException) {
                    return
                }
            }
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
                val via = Remote(host(jump), device).apply { quiet() }
                proxy = via
                check(active() && via.connect())
            }
            val remote = Remote(profile, device).apply { quiet() }
            direct = remote
            proxy?.let { remote.session.setProxy(Jump(it.session)) }
            check(active() && remote.connect() && active())
            remote.init(profile.optString("sock"))
            val alive = AtomicBoolean(true)
            val bot = workers.submit { followBot(remote, key, alive) }
            try {
                // Trouble with Herdr is not the bot's: it is tried again over the same connection.
                var delay = 5_000L
                while (active() && remote.session.isConnected) {
                    val began = System.nanoTime()
                    try {
                        watchHerdr(remote, clientId, profile, key)
                    } catch (e: PushTransport.Removed) {
                        throw e
                    } catch (e: Exception) {
                        if (!active() || !remote.session.isConnected) throw e
                        ConnLog.record(id, "push: herdr (${e.message ?: e.javaClass.simpleName})")
                        update("retrying")
                    }
                    if (System.nanoTime() - began > 120_000_000_000L) delay = 5_000L
                    waitBackoff(delay)
                    delay = minOf(300_000L, delay * 2)
                }
            } finally {
                alive.set(false)
                bot.cancel(true)
            }
        }

        private fun watchHerdr(remote: Remote, clientId: String, profile: JSONObject, key: SecretKey) {
            val reader = transport(this@PushService, clientId, remote.socket, profile)
            // If Herdr restarted on a new socket path, re-enroll this active
            // device on the new socket instead of hitting exit 42 and pausing.
            val savedSocket = store.getString("socket:$id", null)
            if (!savedSocket.isNullOrEmpty() && savedSocket != remote.socket) {
                val head = reader.register(remote, true)
                synchronized(lock) {
                    check(active())
                    check(store.edit().putString("socket:$id", remote.socket).putLong("cursor:$id", head).commit())
                }
            } else if (savedSocket.isNullOrEmpty()) {
                synchronized(lock) {
                    if (active()) store.edit().putString("socket:$id", remote.socket).apply()
                }
            }
            var lost = 0L
            var through = 0L
            var batched = 0
            reader.watch(remote, store.getLong("cursor:$id", 0), { cursor, head ->
                    synchronized(lock) {
                        save(cursor, lost)
                        lost = 0
                        // Collapse offline backlogs of 3+ events into one summary so
                        // reopening the app or reconnecting never bursts repeated popups.
                        if (head - cursor > 2) through = head
                    }
                    update("online")
                    ConnLog.record(id, "push: online (cursor=$cursor, head=$head)")
                }, { e ->
                    synchronized(lock) {
                        check(active() && allowed(this@PushService))
                        if (e.cursor <= through) batched++
                        if (e.cursor >= through) {
                            if (batched > 0) {
                                if (!NoticeCenter.visible) {
                                    summary("replay", "Heeler · 离线通知", "已补收 $batched 条通知，请查看 Agent 当前状态")
                                }
                                batched = 0
                            }
                            if (e.cursor > through) event(e, key)
                            // No intermediate advancement if the replay was interrupted.
                            save(e.cursor, lost)
                            lost = 0
                        }
                    }
                }, { count -> lost = Math.addExact(lost, count) }, pingSeconds = 60)
        }

        private fun close() {
            direct?.cancel()
            proxy?.cancel()
        }

        fun onNetworkLost() {
            networkOffline = true
            ConnLog.record(id, "push: network lost")
        }

        fun onNetworkChanged() {
            networkOffline = false
            synchronized(sleepLock) {
                wakeRequested = true
                sleepLock.notifyAll()
            }
            val current = direct
            if (current != null && active()) {
                workers.execute {
                    if (direct === current && !current.probe()) {
                        ConnLog.record(id, "push: probe failed after network change -> reconnect")
                        current.cancel()
                    }
                }
            }
        }

        private fun waitBackoff(delayMs: Long) {
            synchronized(sleepLock) {
                if (!active()) return
                if (wakeRequested) {
                    wakeRequested = false
                    return
                }
                try {
                    if (networkOffline) sleepLock.wait(60_000L)
                    else sleepLock.wait(delayMs)
                } catch (_: InterruptedException) {
                }
                wakeRequested = false
            }
        }

        fun start() {
            job = workers.submit {
                var delay = 1500L
                while (active()) {
                    if (networkOffline) {
                        update("retrying")
                        waitBackoff(60_000L)
                        delay = 1500L
                        continue
                    }
                    try {
                        check(allowed(this@PushService))
                        ConnLog.record(id, "push: dial start")
                        connect()
                    } catch (_: PushTransport.Removed) {
                        ConnLog.record(id, "push: removed by host")
                        synchronized(lock) { if (active()) pause(this@PushService, id, false) }
                        break
                    } catch (e: Exception) {
                        val msg = e.message?.takeIf { it.isNotEmpty() } ?: e.javaClass.simpleName
                        ConnLog.record(id, "push: failed ($msg)")
                        if (states[id] == "online") delay = 1500L
                        update("retrying")
                    } finally {
                        close()
                        direct = null
                        proxy = null
                    }
                    if (!active()) break
                    if (wakeRequested) {
                        wakeRequested = false
                        delay = 1500L
                        continue
                    }
                    waitBackoff(delay)
                    delay = if (networkOffline) 1500L else minOf(60000, delay * 2)
                }
            }
        }
        fun stop() {
            cancelled = true
            synchronized(sleepLock) { sleepLock.notifyAll() }
            job.cancel(true)
            // Closing the SSH socket unblocks both in-flight dials and active readers; never do network I/O on main.
            Thread({ close() }, "heeler-push-close").start()
        }
    }
}
