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
    android.app.NotificationManager manager = context.getSystemService(android.app.NotificationManager.class);
    // An update from an earlier version leaves two kinds, and keeps what the user allowed for the first.
    for (String old : new String[] {"bot", "agents", "activity", "ssh_events"})
      manager.createNotificationChannel(new android.app.NotificationChannel(old, old, android.app.NotificationManager.IMPORTANCE_LOW));
    NoticeCenter.ensureChannels(context);
    java.util.Set<String> channels = new java.util.TreeSet<>();
    for (android.app.NotificationChannel c : manager.getNotificationChannels()) channels.add(c.getId() + " " + c.getName());
    if (!channels.equals(new java.util.TreeSet<>(java.util.Arrays.asList("agent_alerts 提醒", "agent_live 运行状态"))))
      throw new AssertionError("Notification channels: " + channels);
    runner.pass("Two notification channels, those of earlier versions are gone");

    String task = "{\"id\":%d,\"title\":\"%s\",%s\"view\":{\"live\":%b,\"tone\":\"%s\",\"name\":\"%s\",\"plan\":[{\"state\":\"done\"},{\"state\":\"%s\"},{\"state\":\"\"}]}}";
    String overview = "{\"protocol\":3,\"tasks\":[" + String.join(",",
        String.format(task, 1, "鹈鹕骑车", "", true, "amber", "等你点", "wait"),
        String.format(task, 2, "登录改造", "", true, "blue", "在做", "now"),
        String.format(task, 3, "修分页", "", true, "red", "卡住了", ""),
        String.format(task, 4, "排队的", "", true, "grey", "排队", ""),
        String.format(task, 5, "做完的", "\"report\":{\"status\":\"done\"},", false, "green", "已完成", "done"),
        String.format(task, 6, "查日志", "\"report\":{\"status\":\"blocked\"},", false, "green", "已完成", "done"))
        + "],\"waiting\":[{\"key\":\"decision:8\",\"target\":\"decision-8\",\"taskId\":1,\"title\":\"鹈鹕骑车 · Bot\",\"text\":\"要动图吗？\"}],\"cards\":["
        + "{\"id\":7,\"taskId\":5,\"kind\":\"done\",\"outcome\":null,\"headline\":\"秘密结论\",\"at\":5},"
        + "{\"id\":8,\"taskId\":6,\"kind\":\"done\",\"outcome\":null,\"headline\":\"没有权限\",\"at\":6},"
        + "{\"id\":9,\"taskId\":1,\"kind\":\"merge\",\"outcome\":null,\"headline\":\"好了\",\"at\":7},"
        + "{\"id\":10,\"taskId\":99,\"kind\":\"done\",\"outcome\":null,\"headline\":\"上一轮\",\"at\":8}]}";
    java.util.List<String> told = new java.util.ArrayList<>();
    java.util.List<NoticeRules.Item> items = BotWatch.items(new JSONObject(overview));
    for (NoticeRules.Item x : items) told.add(x.getState() + " " + x.getKey() + " " + x.getTitle() + " " + x.getThing() + " " + x.getTarget() + " " + NoticeRules.INSTANCE.words(x));
    if (!told.equals(java.util.Arrays.asList("ASK decision:8 鹈鹕骑车 1 decision-8 等你处理", "RUN task:2 登录改造 2  第 2/3 步", "ASK stuck:3 修分页 3  卡住了",
        "RUN task:4 排队的 4  排队", "DONE done:7 做完的 5 card-7 做好了", "BAD done:8 查日志 6 card-8 没做完")))
      throw new AssertionError("BotWatch.items: " + told);
    if (!BotWatch.items(new JSONObject(overview.replace("\"protocol\":3", "\"protocol\":4"))).isEmpty())
      throw new AssertionError("Another protocol must not be read");
    runner.pass("The bot's overview as things to tell, without the results of earlier rounds");

    android.app.PendingIntent open = android.app.PendingIntent.getActivity(
        context, 99, new android.content.Intent(context, Main.class), android.app.PendingIntent.FLAG_IMMUTABLE);
    NoticeRules.Settings all = new NoticeRules.Settings(), still = new NoticeRules.Settings(true, true, false);
    NoticeRules rules = NoticeRules.INSTANCE;
    android.app.Notification work = NoticeCenter.live(context, rules.live(items.subList(1, 2), null, all, "Heeler 已连接"), open);
    android.app.Notification waits = NoticeCenter.live(context, rules.live(items, null, all, "Heeler 已连接"), open);
    android.app.Notification off = NoticeCenter.live(context, rules.live(items, null, still, "Heeler 已连接"), open);
    android.app.Notification rest = NoticeCenter.live(context, rules.live(java.util.Collections.emptyList(), null, all, "Heeler 已连接"), open);
    if (!"登录改造 · 第 2/3 步".equals(String.valueOf(work.extras.getCharSequence(android.app.Notification.EXTRA_TITLE)))
        || !"第 2/3 步".equals(work.extras.getString("android.shortCriticalText")) || !work.extras.getBoolean("android.requestPromotedOngoing")
        || !"2 项等你".equals(waits.extras.getString("android.shortCriticalText"))
        || off.extras.getBoolean("android.requestPromotedOngoing") || rest.extras.getBoolean("android.requestPromotedOngoing")
        || work.visibility != android.app.Notification.VISIBILITY_PUBLIC || rest.visibility != android.app.Notification.VISIBILITY_SECRET
        || !NoticeCenter.LIVE_CHANNEL.equals(work.getChannelId()) || (work.flags & android.app.Notification.FLAG_ONGOING_EVENT) == 0)
      throw new AssertionError("Progress card: " + work.extras + waits.extras + rest.extras);
    android.app.Notification done = NoticeCenter.alert(context, items.get(4), open).build();
    if (!"做完的".equals(String.valueOf(done.extras.getCharSequence(android.app.Notification.EXTRA_TITLE)))
        || !"Bot · 做好了".equals(String.valueOf(done.extras.getCharSequence(android.app.Notification.EXTRA_TEXT))) || done.extras.toString().contains("秘密结论")
        || !"终端 Agent · 等你回应".equals(String.valueOf(NoticeCenter.alert(context, NoticeCenter.agent("blocked", "k", "ranking", "w1:p1"), open).build()
            .extras.getCharSequence(android.app.Notification.EXTRA_TEXT))) || NoticeCenter.agent("working", "k", "x", "p") != null)
      throw new AssertionError("Alert: " + done.extras);
    runner.pass("Progress at the top of the screen only when there is some, and results stay out of notices");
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
