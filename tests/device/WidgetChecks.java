package dev.heeler;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.FileOutputStream;
import java.util.concurrent.FutureTask;
import org.json.JSONObject;

/** Exercise Android's actual RemoteViews inflation, without installing a launcher widget. */
final class WidgetChecks {
  static void run(DeviceChecks runner) throws Exception {
    Main context = runner.mainForTest();
    android.app.Notification card = AgentStatus.notification(context, new JSONObject()
        .put("hosts", 2).put("blocked", 1).put("done", 2).put("running", 3).put("name", "private"));
    String text = card.extras.getCharSequence(android.app.Notification.EXTRA_TEXT).toString();
    if (!text.contains("等待回应 1") || !text.contains("运行中 3") || !text.contains("已完成 2")
        || text.contains("private") || card.getTimeoutAfter() != 90000
        || card.visibility != android.app.Notification.VISIBILITY_PRIVATE)
      throw new AssertionError("Status notification fields, expiry or visibility");
    runner.pass("Android private status summary and timeout");
    android.app.PendingIntent openIntent = android.app.PendingIntent.getActivity(
        context, 99, new android.content.Intent(context, Main.class), android.app.PendingIntent.FLAG_IMMUTABLE);
    java.util.List<AgentStatus.LiveAgent> liveList = java.util.Arrays.asList(
        new AgentStatus.LiveAgent("project_code · anytrace", "pi", "working"),
        new AgentStatus.LiveAgent("HeelerAndroid", "pi", "done"),
        new AgentStatus.LiveAgent("idle-one", "pi", "idle")
    );
    android.app.Notification liveCard = AgentStatus.buildLiveNotification(
        context, AgentStatus.LIVE_CHANNEL, liveList, 1, 1, true, openIntent, null, 0L, null);
    String bigText = String.valueOf(liveCard.extras.getCharSequence(android.app.Notification.EXTRA_BIG_TEXT));
    String liveTitle = String.valueOf(liveCard.extras.getCharSequence(android.app.Notification.EXTRA_TITLE));
    String liveText = String.valueOf(liveCard.extras.getCharSequence(android.app.Notification.EXTRA_TEXT));
    if (liveCard.visibility != android.app.Notification.VISIBILITY_PUBLIC
        || !liveTitle.equals("1 运行中 · 1 已完成")
        || liveText.contains("运行中")
        || !bigText.contains("• 运行中  project_code · anytrace")
        || !bigText.contains("✓ 已完成  HeelerAndroid")
        || bigText.contains("🟡") || bigText.contains("🟢")
        || bigText.contains("idle-one")
        || !liveCard.extras.getBoolean("android.requestPromotedOngoing", false))
      throw new AssertionError("Live multi-line lockscreen card fields");
    android.app.Notification idleCard = AgentStatus.buildLiveNotification(
        context, AgentStatus.LIVE_CHANNEL, java.util.Collections.emptyList(), 1, 1, true, openIntent, null, 0L, null);
    if (idleCard.extras.getBoolean("android.requestPromotedOngoing", false))
      throw new AssertionError("Idle card must not claim Super Island promotion");
    java.util.List<AgentStatus.LiveAgent> botLive = BotWatch.live("h1", new JSONObject(
        "{\"protocol\":3,\"waiting\":[],\"busy\":false,\"tasks\":[" +
        "{\"title\":\"鹈鹕骑车\",\"view\":{\"live\":true,\"tone\":\"amber\",\"name\":\"等你点\"}}," +
        "{\"title\":\"登录改造\",\"view\":{\"live\":true,\"tone\":\"blue\",\"name\":\"在做\",\"plan\":[{\"state\":\"done\"},{\"state\":\"now\"},{\"state\":\"\"}]}}," +
        "{\"title\":\"旧任务\",\"view\":{\"live\":false,\"tone\":\"green\",\"name\":\"已完成\"}}]}"));
    if (botLive.size() != 2
        || !botLive.get(0).getStatus().equals("blocked")
        || !botLive.get(0).getLabel().equals("Bot · 鹈鹕骑车（等你点）")
        || !botLive.get(1).getStatus().equals("working")
        || !botLive.get(1).getLabel().equals("Bot · 登录改造（1/3）"))
      throw new AssertionError("BotWatch.live task mapping: " + botLive);
    java.util.List<BotWatch.Done> results = BotWatch.done(new JSONObject(
        "{\"protocol\":3,\"tasks\":[{\"id\":1,\"report\":{\"status\":\"done\"}},{\"id\":2,\"report\":{\"status\":\"blocked\"}},{\"id\":3}],\"cards\":[" +
        "{\"id\":7,\"taskId\":1,\"kind\":\"done\",\"outcome\":null,\"project\":null,\"title\":\"鹈鹕骑车\",\"headline\":\"动图做好了\",\"at\":5}," +
        "{\"id\":8,\"taskId\":2,\"kind\":\"done\",\"outcome\":null,\"project\":\"shop\",\"title\":\"查日志\",\"headline\":\"没有权限\",\"at\":6}," +
        "{\"id\":9,\"taskId\":3,\"kind\":\"merge\",\"outcome\":null,\"project\":\"shop\",\"title\":\"登录\",\"headline\":\"好了\",\"at\":7}," +
        "{\"id\":10,\"taskId\":99,\"kind\":\"done\",\"outcome\":null,\"project\":null,\"title\":\"上一轮\",\"headline\":\"旧结果\",\"at\":8}]}"));
    if (results.size() != 2
        || !results.get(0).getNotice().equals(new BotWatch.Waiting("done:7", "card-7", "鹈鹕骑车 · Bot", "✓ 动图做好了")) || !results.get(0).getWell()
        || !results.get(1).getNotice().getText().equals("没做完：没有权限") || results.get(1).getWell())
      throw new AssertionError("BotWatch.done: " + results);
    android.app.Notification botCard = AgentStatus.buildLiveNotification(
        context, AgentStatus.LIVE_CHANNEL, botLive, 1, 1, true, openIntent, null, 0L, null);
    String botBig = String.valueOf(botCard.extras.getCharSequence(android.app.Notification.EXTRA_BIG_TEXT));
    if (!botCard.extras.getBoolean("android.requestPromotedOngoing", false)
        || !"1待回".equals(botCard.extras.getString("android.shortCriticalText"))
        || !botBig.contains("! 待确认  Bot · 鹈鹕骑车（等你点）")
        || !botBig.contains("• 运行中  Bot · 登录改造（1/3）"))
      throw new AssertionError("Bot Super Island / lockscreen notification fields");
    java.util.List<AgentStatus.LiveAgent> botBusy = BotWatch.live("h1", new JSONObject("{\"protocol\":3,\"waiting\":[],\"busy\":true,\"tasks\":[]}"));
    if (botBusy.size() != 1 || !botBusy.get(0).getLabel().equals("Bot · 正在回复"))
      throw new AssertionError("BotWatch.live busy state");
    runner.pass("Android public multi-line live Agent card and Live Update promotion");
    JSONObject snapshot = UsageWidget.numericSummary(new JSONObject(
      "{\"date\":\"2026-01-24\",\"cost\":25.24,\"tokens\":83800000," +
      "\"daily\":[4.5,19.2,13.4,7,10.2,3,25.24],\"claude\":27,\"codex\":7,\"ignore\":\"private\"}"));
    if (snapshot.has("ignore")) throw new AssertionError("Unknown widget field persisted");
    try {
      UsageWidget.numericSummary(new JSONObject(snapshot.toString()).put("tokens", -1));
      throw new AssertionError("Negative token count accepted");
    } catch (IllegalArgumentException expected) {}
    for (int width : new int[] {320, 146, 0}) {
      String name = width == 320 ? "11-widget" : width == 146 ? "11b-compact" : "11c-empty";
      FutureTask<Bitmap> render = new FutureTask<>(() -> {
        View v = UsageWidget.render(context, width == 0 ? null : snapshot, width)
          .apply(context, new FrameLayout(context));
        float density = context.getResources().getDisplayMetrics().density;
        int w = Math.round((width == 0 ? 260 : width) * density);
        int h = Math.round(130 * density);
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
          View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, h);
        TextView cost = v.findViewById(R.id.usage_cost);
        if (width == 0 ? cost.getVisibility() != View.GONE : !cost.getText().toString().equals("$25.24"))
          throw new AssertionError("Unexpected widget amount");
        if ((v.findViewById(R.id.usage_plot).getVisibility() == View.VISIBLE) != (width == 320))
          throw new AssertionError("Widget size adaptation");
        Bitmap img = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(img));
        return img;
      });
      runner.runOnMainSync(render);
      Bitmap img = render.get();
      try (FileOutputStream out = context.openFileOutput(name + ".png", 0)) {
        if (!img.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new AssertionError("Widget screenshot");
      } finally { img.recycle(); }
      runner.pass(name);
    }
  }
}
