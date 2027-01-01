package dev.heeler

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/** Live multi-line Agent status notification (lockscreen + Android 16/HyperOS Live Updates)
 *  and shared notification channel setup. */
object AgentStatus {
    const val ALERT_CHANNEL = "agent_alerts"
    const val BOT_CHANNEL = "bot"
    const val LEGACY_ALERT_CHANNEL = "agents"
    const val LIVE_CHANNEL = "agent_live"
    private const val SUMMARY_CHANNEL = "activity"
    private const val TAG = "agent_summary"

    data class LiveAgent @JvmOverloads constructor(
        val label: String,
        val kind: String,
        val status: String,
        val host: String = ""
    )

    @Volatile private var foregroundItems: List<LiveAgent> = emptyList()
    private val foregroundBotItems = java.util.concurrent.ConcurrentHashMap<String, List<LiveAgent>>()

    private fun prefStore(c: Context) = c.getSharedPreferences("subscriptions", Context.MODE_PRIVATE)

    @JvmStatic fun isNotifyDoneEnabled(c: Context): Boolean =
        prefStore(c).getBoolean("notify_done", true)

    @JvmStatic fun setNotifyDoneEnabled(c: Context, enabled: Boolean) {
        prefStore(c).edit().putBoolean("notify_done", enabled).apply()
    }

    @JvmStatic fun isSuperIslandEnabled(c: Context): Boolean =
        prefStore(c).getBoolean("super_island", true)

    @JvmStatic fun setSuperIslandEnabled(c: Context, enabled: Boolean) {
        prefStore(c).edit().putBoolean("super_island", enabled).apply()
    }

    @JvmStatic fun accentColor(status: String): Int = when (status.lowercase()) {
        "blocked", "error" -> 0xFFF38BA8.toInt()
        "working", "running" -> 0xFFF9E2AF.toInt()
        "done" -> 0xFFA6E3A1.toInt()
        else -> 0xFF89B4FA.toInt()
    }

    @JvmStatic fun alertBody(status: String): String = when (status.lowercase()) {
        "blocked" -> "等待回应 — 需要你确认"
        "done" -> "已完成"
        "error" -> "出错"
        else -> status
    }

    @JvmStatic fun setForegroundItems(rawJson: String?) {
        if (rawJson.isNullOrBlank()) {
            foregroundItems = emptyList()
            return
        }
        try {
            val arr = JSONArray(rawJson)
            val list = ArrayList<LiveAgent>(arr.length())
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val label = o.optString("label").trim()
                val status = o.optString("status").trim().lowercase()
                if (label.isEmpty() || status !in setOf("blocked", "working", "running", "done")) continue
                list.add(LiveAgent(label, o.optString("kind").trim(), status, o.optString("host").trim()))
            }
            foregroundItems = list
        } catch (_: Exception) {
            foregroundItems = emptyList()
        }
    }

    @JvmStatic fun setForegroundBotItems(hostId: String, items: List<LiveAgent>) {
        if (hostId.isEmpty()) return
        if (items.isEmpty()) foregroundBotItems.remove(hostId)
        else foregroundBotItems[hostId] = items
    }

    @JvmStatic fun currentForegroundItems(): List<LiveAgent> =
        foregroundItems + foregroundBotItems.values.flatten()

    @JvmStatic fun ensureChannels(c: Context) {
        val manager = c.getSystemService(NotificationManager::class.java)
        val alertSound = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_COMMUNICATION_INSTANT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        manager.createNotificationChannel(
            NotificationChannel(ALERT_CHANNEL, "Agent 完成与确认弹窗", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Agent 从运行中变为已完成或等待确认时的顶部悬浮弹窗与锁屏提醒"
                setSound(Settings.System.DEFAULT_NOTIFICATION_URI, alertSound)
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(true)
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(LEGACY_ALERT_CHANNEL, "Agents", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(Settings.System.DEFAULT_NOTIFICATION_URI, alertSound)
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(BOT_CHANNEL, "Bot 的提醒", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Bot 做完了一件事，或有事等你选、等你合入"
                setSound(Settings.System.DEFAULT_NOTIFICATION_URI, alertSound)
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(true)
            }
        )
        // IMPORTANCE_DEFAULT with sound=null keeps the live card prominent on the
        // lockscreen (not buried under Silent) and eligible for Android 16 / HyperOS 4
        // Live Updates, while staying completely quiet on every refresh.
        manager.createNotificationChannel(
            NotificationChannel(LIVE_CHANNEL, "Agent 实时状态", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "锁屏与超级岛实时展示运行中、待确认和已完成的 Agent"
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(false)
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(SUMMARY_CHANNEL, "Agent 状态摘要", NotificationManager.IMPORTANCE_LOW).apply {
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setShowBadge(false)
            }
        )
    }

    /** Request Android 16+ (API 36 / HyperOS 3–4) Live Update / Super Island promotion safely. */
    @JvmStatic fun applyPromotedOngoing(builder: Notification.Builder, shortChip: String) {
        val extras = Bundle().apply {
            putBoolean("android.requestPromotedOngoing", true)
            if (shortChip.isNotEmpty()) putString("android.shortCriticalText", shortChip)
        }
        builder.addExtras(extras)
        if (Build.VERSION.SDK_INT >= 36) {
            try {
                builder.javaClass.getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
                    .invoke(builder, true)
            } catch (_: Throwable) {}
            if (shortChip.isNotEmpty()) {
                try {
                    builder.javaClass.getMethod("setShortCriticalText", String::class.java)
                        .invoke(builder, shortChip)
                } catch (_: Throwable) {}
            }
        }
    }

    private fun statusRank(status: String): Int = when (status) {
        "blocked" -> 0
        "working", "running" -> 1
        "done" -> 2
        else -> 3
    }

    private fun formatLine(item: LiveAgent): String {
        val prefix = when (item.status) {
            "blocked" -> "! 待确认"
            "working", "running" -> "• 运行中"
            "done" -> "✓ 已完成"
            else -> "•"
        }
        return "$prefix  ${item.label}"
    }

    @JvmStatic fun buildLiveNotification(
        c: Context,
        channel: String,
        items: List<LiveAgent>,
        connectedHosts: Int,
        totalHosts: Int,
        ongoing: Boolean,
        contentIntent: PendingIntent,
        stopAction: Notification.Action? = null,
        timeoutMs: Long = 0L,
        disabledNote: String? = null
    ): Notification {
        val active = items
            .filter { it.status in setOf("blocked", "working", "running", "done") && it.label.isNotEmpty() }
            .sortedBy { statusRank(it.status) }
        val blocked = active.count { it.status == "blocked" }
        val running = active.count { it.status == "working" || it.status == "running" }
        val done = active.count { it.status == "done" }

        val titleParts = mutableListOf<String>()
        if (blocked > 0) titleParts.add("$blocked 待确认")
        if (running > 0) titleParts.add("$running 运行中")
        if (done > 0) titleParts.add("$done 已完成")
        val title = when {
            !disabledNote.isNullOrEmpty() -> disabledNote
            titleParts.isNotEmpty() -> titleParts.joinToString(" · ")
            totalHosts > 0 -> "后台推送已连接"
            else -> "Heeler"
        }

        val lines = active.take(8).map(::formatLine).toMutableList()
        if (active.size > 8) lines.add("…及其他 ${active.size - 8} 个")

        // Keep collapsed single-line text free of duplicate status words or emoji
        // so OEM lockscreen/shade stacking reads cleanly as "<title>  <summaryLine>".
        val summaryLine = when {
            !disabledNote.isNullOrEmpty() -> "请在系统通知设置中允许通知"
            active.isNotEmpty() -> if (active.size == 1) active[0].label else "${active[0].label} 等 ${active.size} 个"
            totalHosts > 0 -> "等待 Agent 状态更新（$connectedHosts/$totalHosts 台主机）"
            else -> "暂无活跃 Agent"
        }

        val chip = when {
            blocked > 0 -> "${blocked}待回"
            running > 0 -> "${running}运行"
            done > 0 -> "${done}完成"
            else -> ""
        }
        val accent = when {
            blocked > 0 -> accentColor("blocked")
            running > 0 -> accentColor("working")
            done > 0 -> accentColor("done")
            else -> accentColor("idle")
        }

        val builder = Notification.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_heeler)
            .setColor(accent)
            .setContentTitle(title)
            .setContentText(summaryLine)
            .setContentIntent(contentIntent)
            .setOngoing(ongoing)
            .setOnlyAlertOnce(true)
            .setGroup("heeler_live")
            .setCategory(Notification.CATEGORY_STATUS)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
        if (lines.isNotEmpty()) {
            builder.setStyle(Notification.BigTextStyle().bigText(lines.joinToString("\n")))
        }
        if (stopAction != null) builder.addAction(stopAction)
        if (timeoutMs > 0L) builder.setTimeoutAfter(timeoutMs)
        if (ongoing && chip.isNotEmpty() && isSuperIslandEnabled(c)) applyPromotedOngoing(builder, chip)
        return builder.build()
    }

    /** Legacy aggregate notification builder (preserved for WidgetChecks offline test). */
    @JvmStatic fun notification(c: Context, counts: JSONObject): Notification {
        val blocked = counts.optInt("blocked").coerceAtLeast(0)
        val done = counts.optInt("done").coerceAtLeast(0)
        val running = counts.optInt("running").coerceAtLeast(0)
        val hosts = counts.optInt("hosts").coerceAtLeast(0)
        val launch = Intent.makeMainActivity(ComponentName(c, Main::class.java))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return Notification.Builder(c, SUMMARY_CHANNEL)
            .setContentIntent(PendingIntent.getActivity(c, 2, launch, PendingIntent.FLAG_IMMUTABLE))
            .setSmallIcon(R.drawable.ic_stat_heeler)
            .setColor(accentColor("idle"))
            .setContentTitle("Agent · " + hosts + " 台主机")
            .setContentText("等待回应 $blocked　运行中 $running　已完成 $done")
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setCategory(Notification.CATEGORY_STATUS)
            .setOnlyAlertOnce(true)
            .setTimeoutAfter(90000)
            .build()
    }

    @JvmStatic fun update(c: Context, counts: JSONObject?) {
        val manager = c.getSystemService(NotificationManager::class.java)
        if (counts == null || counts.optInt("hosts") <= 0 || PushService.hasActiveSubscriptions(c)) {
            manager.cancel(TAG, 1)
            return
        }
        if (!manager.areNotificationsEnabled()) return
        ensureChannels(c)
        val items = foregroundItems
        val launch = Intent.makeMainActivity(ComponentName(c, Main::class.java))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        val pending = PendingIntent.getActivity(c, 2, launch, PendingIntent.FLAG_IMMUTABLE)
        val note = if (items.isNotEmpty()) {
            buildLiveNotification(
                c, LIVE_CHANNEL, items,
                counts.optInt("hosts").coerceAtLeast(0),
                counts.optInt("hosts").coerceAtLeast(0),
                ongoing = false, contentIntent = pending, timeoutMs = 90000L
            )
        } else {
            notification(c, counts)
        }
        manager.notify(TAG, 1, note)
    }

    @JvmStatic fun cancelSummary(c: Context) {
        c.getSystemService(NotificationManager::class.java).cancel(TAG, 1)
    }
}
