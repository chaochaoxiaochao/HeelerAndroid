package dev.heeler

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import dev.heeler.NoticeRules.From
import dev.heeler.NoticeRules.Item
import dev.heeler.NoticeRules.Looking
import dev.heeler.NoticeRules.State
import org.json.JSONObject

/** The only place that puts something in front of the user. [NoticeRules] decides what; this has the switches and the looks. */
object NoticeCenter {
    /** Keeps the id it always had, and with it what the user allowed in the system settings. */
    const val ALERT_CHANNEL = "agent_alerts"
    const val LIVE_CHANNEL = "agent_live"
    /** Of earlier versions. */
    private val retired = listOf("bot", "agents", "activity", "ssh_events")

    @Volatile @JvmField var visible = false
    @Volatile private var page: Looking? = null

    /** What is on the screen. Nothing while the app is in the background. */
    fun looking(): Looking? = if (visible) page else null

    @JvmStatic fun look(host: String, from: String, thing: String) {
        page = From.entries.find { it.name == from }?.let { Looking(host, it, thing) }
    }

    private fun prefs(c: Context) = c.getSharedPreferences("subscriptions", Context.MODE_PRIVATE)

    @JvmStatic fun settings(c: Context): NoticeRules.Settings = prefs(c).run {
        NoticeRules.Settings(
            botAsk = getBoolean("bot_ask", true), botDone = getBoolean("bot_done", true), island = getBoolean("super_island", true),
            agentAsk = getBoolean("agent_ask", true), agentDone = getBoolean("agent_done", getBoolean("notify_done", true))
        )
    }

    @JvmStatic fun settingsJson(c: Context): String = settings(c).run {
        JSONObject().put("botAsk", botAsk).put("botDone", botDone).put("island", island)
            .put("agentAsk", agentAsk).put("agentDone", agentDone).toString()
    }

    @JvmStatic fun set(c: Context, name: String, on: Boolean) {
        val key = mapOf("botAsk" to "bot_ask", "botDone" to "bot_done", "island" to "super_island",
            "agentAsk" to "agent_ask", "agentDone" to "agent_done")[name] ?: return
        prefs(c).edit().putBoolean(key, on).apply()
    }

    @JvmStatic fun allowed(c: Context): Boolean {
        val m = c.getSystemService(NotificationManager::class.java)
        return m.areNotificationsEnabled() &&
            m.getNotificationChannel(ALERT_CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE
    }

    @JvmStatic fun ensureChannels(c: Context) {
        val manager = c.getSystemService(NotificationManager::class.java)
        retired.forEach(manager::deleteNotificationChannel)
        manager.createNotificationChannel(
            NotificationChannel(ALERT_CHANNEL, "提醒", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Bot 或终端 Agent 等你处理、做完了或没做完"
                setSound(Settings.System.DEFAULT_NOTIFICATION_URI, AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(true)
            }
        )
        // Default importance without a sound: quiet, and still allowed on the lock screen and at the top of the screen.
        manager.createNotificationChannel(
            NotificationChannel(LIVE_CHANNEL, "运行状态", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Bot 的进度，也用于超级岛。始终静音"
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(false)
            }
        )
    }

    private fun color(state: State?): Int = when (state) {
        State.ASK -> 0xFFFFB84D
        State.BAD -> 0xFFF38BA8
        State.DONE -> 0xFF74D69B
        else -> 0xFF89B4FA
    }.toInt()

    /** A notice on the alert channel. Everything on it looks alike. */
    @JvmStatic fun builder(c: Context, state: State?, title: String, text: String, open: PendingIntent): Notification.Builder =
        Notification.Builder(c, ALERT_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_heeler)
            .setColor(color(state))
            .setContentTitle(title).setContentText(text)
            .setContentIntent(open)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setAutoCancel(true)

    /** The words tell who it is from: not every phone shows more than these two lines. */
    @JvmStatic fun alert(c: Context, item: Item, open: PendingIntent): Notification.Builder =
        builder(c, item.state, item.title, "${NoticeRules.source(item.from)} · ${NoticeRules.words(item)}", open)

    /** The state an agent reports, as a thing to tell. Null for work and rest. */
    @JvmStatic fun agent(status: String, key: String, title: String, pane: String): Item? = when (status) {
        "blocked" -> State.ASK
        "done" -> State.DONE
        "error" -> State.BAD
        else -> null
    }?.let { Item(From.AGENT, it, key, title, pane) }

    /** The card Android wants for a connection in the background. It is also where progress is shown. */
    @JvmStatic fun live(c: Context, live: NoticeRules.Live, open: PendingIntent): Notification {
        val builder = Notification.Builder(c, LIVE_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_heeler)
            .setColor(color(live.state))
            .setContentTitle(live.title)
            .setContentIntent(open)
            .setOngoing(true).setOnlyAlertOnce(true)
            .setGroup("heeler_live")
            .setCategory(Notification.CATEGORY_STATUS)
            // With nothing to tell it stays off the lock screen.
            .setVisibility(if (live.state == null) Notification.VISIBILITY_SECRET else Notification.VISIBILITY_PUBLIC)
        if (live.lines.isNotEmpty()) {
            builder.setContentText(live.lines[0]).setStyle(Notification.BigTextStyle().bigText(live.lines.joinToString("\n")))
        }
        if (live.chip.isNotEmpty()) promote(builder, live.chip)
        return builder.build()
    }

    /** Asks Android 16, and HyperOS with its island, to show it at the top of the screen. */
    private fun promote(builder: Notification.Builder, chip: String) {
        builder.addExtras(Bundle().apply {
            putBoolean("android.requestPromotedOngoing", true)
            putString("android.shortCriticalText", chip)
        })
        if (Build.VERSION.SDK_INT < 36) return
        // Not in the SDK this is built with.
        runCatching { builder.javaClass.getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType).invoke(builder, true) }
        runCatching { builder.javaClass.getMethod("setShortCriticalText", String::class.java).invoke(builder, chip) }
    }
}
