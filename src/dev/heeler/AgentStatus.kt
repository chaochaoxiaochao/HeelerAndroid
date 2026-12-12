package dev.heeler

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import org.json.JSONObject

/** Short-lived aggregate of the current foreground session. No host or prompt names. */
object AgentStatus {
    private const val CHANNEL = "activity"
    private const val TAG = "agent_summary"
    @JvmStatic fun notification(c: Context, counts: JSONObject): Notification {
        val blocked = counts.optInt("blocked").coerceAtLeast(0)
        val done = counts.optInt("done").coerceAtLeast(0)
        val running = counts.optInt("running").coerceAtLeast(0)
        val hosts = counts.optInt("hosts").coerceAtLeast(0)
        val launch = Intent.makeMainActivity(ComponentName(c, Main::class.java))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return Notification.Builder(c, CHANNEL)
            .setContentIntent(PendingIntent.getActivity(c, 2, launch, PendingIntent.FLAG_IMMUTABLE))
            .setSmallIcon(android.R.drawable.stat_notify_chat)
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
        if (counts == null || counts.optInt("hosts") <= 0) {
            manager.cancel(TAG, 1)
            return
        }
        if (!manager.areNotificationsEnabled()) return
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Agent 状态摘要", NotificationManager.IMPORTANCE_LOW))
        manager.notify(TAG, 1, notification(c, counts))
    }
}
