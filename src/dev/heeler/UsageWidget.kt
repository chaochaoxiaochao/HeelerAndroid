package dev.heeler

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

/** The launcher only receives aggregate values. Refreshes never start an SSH connection. */
class UsageWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        synchronized(UsageWidget::class.java) {
            val data = prefs(context).getString("summary", null)?.let { JSONObject(it) }
            ids.forEach { id ->
                val width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
                manager.updateAppWidget(id, render(context, data, width))
            }
        }
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        onUpdate(context, manager, intArrayOf(id))
    }

    override fun onDisabled(context: Context) { clear(context) }

    companion object {
        private fun prefs(c: Context) = c.getSharedPreferences("usage_widget", Context.MODE_PRIVATE)
        private fun provider(c: Context) = ComponentName(c, UsageWidget::class.java)

        @JvmStatic fun pin(c: Context): Boolean {
            val manager = AppWidgetManager.getInstance(c)
            return manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(provider(c), null, null)
        }

        @JvmStatic fun clear(c: Context) = synchronized(UsageWidget::class.java) {
            prefs(c).edit().clear().apply()
            val manager = AppWidgetManager.getInstance(c)
            UsageWidget().onUpdate(c, manager, manager.getAppWidgetIds(provider(c)))
        }

        @JvmStatic fun publish(c: Context, request: JSONObject): Boolean = synchronized(UsageWidget::class.java) {
            val manager = AppWidgetManager.getInstance(c)
            val ids = manager.getAppWidgetIds(provider(c))
            if (ids.isEmpty()) return false
            val summary = numericSummary(request)
            prefs(c).edit().putString("summary", summary.toString()).apply()
            UsageWidget().onUpdate(c, manager, ids)
            true
        }

        @JvmStatic fun numericSummary(request: JSONObject): JSONObject {
            fun amount(n: Double): Double = n.also { require(it.isFinite() && it in 0.0..9.007199254740991E15) }
            val daily = request.getJSONArray("daily")
            require(daily.length() == 7)
            val now = java.time.Instant.ofEpochMilli(request.optLong("readAt", System.currentTimeMillis())).atZone(java.time.ZoneId.systemDefault())
            val date = LocalDate.parse(request.getString("date"))
            val result = JSONObject().put("date", date.toString())
                .put("time", now.format(DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT)))
                .put("cost", amount(request.getDouble("cost")))
                .put("tokens", amount(request.getDouble("tokens")).toLong())
                .put("daily", JSONArray((0..6).map { amount(daily.getDouble(it)) }))
            for (id in listOf("claude", "codex")) {
                if (request.has(id)) result.put(id, amount(request.getDouble(id)).coerceAtMost(100.0).roundToInt())
            }
            return result
        }

        private fun compact(v: Double): String {
            val (factor, suffix) = when {
                v >= 1e9 -> 1e9 to "B"
                v >= 1e6 -> 1e6 to "M"
                v >= 1e3 -> 1e3 to "K"
                else -> return v.toLong().toString()
            }
            return String.format(Locale.US, "%.1f%s", v / factor, suffix)
        }

        private fun chart(values: JSONArray): Bitmap {
            val bitmap = Bitmap.createBitmap(350, 128, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val costs = (0..6).map { values.getDouble(it) }
            val max = (costs.maxOrNull() ?: 0.0).coerceAtLeast(0.01)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xffe6e6eb.toInt(); strokeWidth = 2f }
            for (y in listOf(8f, 64f, 120f)) canvas.drawLine(4f, y, 346f, y, paint)
            val line = Path()
            costs.forEachIndexed { i, value ->
                val x = 4f + 57f * i
                val y = (120.0 - value / max * 112).toFloat()
                if (i == 0) line.moveTo(x, y) else line.lineTo(x, y)
            }
            paint.color = 0x20cc6749
            canvas.drawPath(Path(line).apply { lineTo(346f, 120f); lineTo(4f, 120f); close() }, paint)
            paint.color = 0xffc96047.toInt()
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 4f
            paint.strokeJoin = Paint.Join.ROUND
            canvas.drawPath(line, paint)
            return bitmap
        }

        @JvmStatic fun render(c: Context, data: JSONObject?, width: Int): RemoteViews {
            val view = RemoteViews(c.packageName, R.layout.usage_widget)
            val intent = Intent.makeMainActivity(ComponentName(c, Main::class.java))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            view.setOnClickPendingIntent(R.id.usage_widget, PendingIntent.getActivity(c, 3, intent, PendingIntent.FLAG_IMMUTABLE))
            val wide = width >= 240
            view.setViewVisibility(R.id.usage_plot, if (wide && data != null) View.VISIBLE else View.GONE)
            view.setViewVisibility(R.id.usage_cost, if (data == null) View.GONE else View.VISIBLE)
            if (data == null) {
                view.setTextViewText(R.id.usage_period, c.getString(R.string.usage_label))
                view.setTextViewText(R.id.usage_time, "")
                view.setTextViewText(R.id.usage_tokens, c.getString(R.string.usage_empty))
                view.setTextViewText(R.id.usage_quota, "")
                return view
            }
            val date = LocalDate.parse(data.getString("date"))
            val day = date.format(DateTimeFormatter.ofPattern("MM/dd", Locale.ROOT))
            val v = data.getDouble("cost")
            val amount = if (v >= 1e6) compact(v) else String.format(Locale.US, "%,.2f", v)
            view.setTextViewText(R.id.usage_period, if (wide) "$day · 预估 API 费用" else day)
            view.setTextViewText(R.id.usage_time, data.getString("time") + if (wide) " 更新" else "")
            view.setTextViewText(R.id.usage_cost, "$" + amount)
            view.setTextViewText(R.id.usage_tokens, compact(data.getDouble("tokens")) + " tokens")
            if (wide) view.setImageViewBitmap(R.id.usage_plot, chart(data.getJSONArray("daily")))
            val limits = listOf("claude" to "Claude", "codex" to "Codex").mapNotNull { (id, name) ->
                if (data.has(id)) "$name " + data.getInt(id) + "%" else null
            }
            view.setTextViewText(R.id.usage_quota, when {
                !wide -> "预估 API 费用"
                limits.isEmpty() -> "近七天 · 费用趋势"
                else -> "每周已用　" + limits.joinToString("　")
            })
            return view
        }
    }
}
