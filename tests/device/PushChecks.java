package dev.heeler;

import android.app.ActivityOptions;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.accessibilityservice.AccessibilityService;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/** Fresh CI emulator and a dedicated ephemeral sshd behind adb reverse only. */
@android.annotation.TargetApi(35)
final class PushChecks {
  private static final String ID="fixturepush033";
  private static final String GAP="gap:"+ID;
  private static final String UNAVAILABLE="!current && tab===0 && !overlay.childElementCount && "
      +"document.querySelector('#toast')?.textContent.includes('通知中的 Agent')";
  private static void waitFor(String label, BooleanSupplier check) {
    long end=SystemClock.elapsedRealtime()+35000;
    while (!check.getAsBoolean()) {
      if (SystemClock.elapsedRealtime()>end) throw new AssertionError("Timeout: "+label);
      SystemClock.sleep(250);
    }
  }
  private static boolean cleared(NotificationManager manager) {
    for (var entry : manager.getActiveNotifications()) {
      String tag=entry.getTag();
      if (tag!=null && (tag.startsWith("push:"+ID+":") || tag.equals(GAP) || tag.equals("replay:"+ID)))
        return false;
    }
    return true;
  }
  private static PendingIntent notification(NotificationManager manager, String tag, int after, String title, String text) {
    PendingIntent[] match={null};
    waitFor(tag,()->{
      for (var entry : manager.getActiveNotifications()) {
        if (!tag.equals(entry.getTag()) || entry.getId()<=after) continue;
        Notification n=entry.getNotification();
        PendingIntent tap=n.contentIntent;
        if (match[0]!=null || !NoticeCenter.ALERT_CHANNEL.equals(n.getChannelId()) || n.visibility!=Notification.VISIBILITY_PUBLIC
            || (n.flags&Notification.FLAG_AUTO_CANCEL)==0 || tap==null || !tap.isActivity() || !tap.isImmutable()
            || !entry.getPackageName().equals(tap.getCreatorPackage())
            || !String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TITLE)).contains(title)
            || !String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TEXT)).contains(text))
          throw new AssertionError("Duplicate or unexpected notification for "+tag);
        match[0]=tap;
      }
      return match[0]!=null;
    });
    return match[0];
  }
  private static final class Pane {
    final String id, terminal, report;
    Pane(Remote r) throws Exception {
      JSONObject pane=new JSONObject(r.exec("herdr workspace create --cwd \"$HOME\""))
          .getJSONObject("result").getJSONObject("root_pane");
      id=pane.getString("pane_id");
      terminal=pane.getString("terminal_id");
      if (!id.matches("[a-zA-Z0-9:._]+") || terminal.isEmpty()) throw new AssertionError("Unexpected fixture pane");
      report="herdr pane report-agent "+id+" --source fixture --agent codex --state ";
    }
    PendingIntent alert(NotificationManager manager, String state, int after) {
      String body = state.equals("blocked") ? "终端 Agent · 等你回应" : "终端 Agent · 做好了";
      return notification(manager,"push:"+ID+":"+id+":"+state,after,"codex",body);
    }
    void open(DeviceChecks t, PendingIntent tap, String draft) throws Exception {
      // This instrumentation process sends the real notification intent. Android
      // 15 requires the sender to opt into background activity launches.
      tap.send(ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(
          ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle());
      t.waitFor("!document.hidden && current?.host===hosts[0] && current.host.id==='"+ID+"'"
          +" && current.agent && current.kind==='codex' && current.backend==='herdr'"
          +" && current.id==="+JSONObject.quote(id)+" && current.terminal==="+JSONObject.quote(terminal)
          +" && !overlay.childElementCount"
          +" && (drafts.get(targetID(current)) || '')==="+JSONObject.quote(draft));
    }
  }
  private static void skipOneEvent(Remote r) throws Exception {
    // Model a live watcher falling one event behind retention in this disposable
    // host's journal. The next real Herdr hook will append event 4. Use the same
    // atomic replacement and private mode as the plugin, without flooding Android.
    r.exec("node -e 'const fs=require(\"node:fs\"), file=process.argv[1], state=JSON.parse(fs.readFileSync(file));"
        +"const s=state.sessions[0]; if(state.sessions.length!==1 || s.cursor!==2) process.exit(1);"
        +"s.cursor++;s.events=[];fs.writeFileSync(file+\".tmp\",JSON.stringify(state),{mode:0o600,flag:\"wx\"});"
        +"fs.renameSync(file+\".tmp\",file)' \"$HOME/.config/herdr/plugins/config/heeler-android-push/listener/state.json\"");
  }
  private static void subscribe(DeviceChecks t) throws Exception {
    t.eval("notificationSettings()");
    t.named("SSH fixture");
    t.named("开启并订阅");
    waitFor("pinned subscription online", () -> "online".equals(PushService.state(t.mainForTest(),ID)));
    t.waitFor("!pushBusy.size && document.querySelector('[aria-label=\"SSH fixture\"] .sValue')?.textContent==='已连接'");
  }
  private static void approve(DeviceChecks t, Remote r, String kind, String tool, boolean allow) throws Exception {
    boolean omp = kind.equals("omp");
    String cli = omp ? "OMP" : "OpenCode";
    String name = tool + (omp ? (allow ? "-once" : "-deny") : (allow ? "-allow" : "-reject"));
    String target = omp ? (tool.equals("write") ? "result.txt" : "input.txt") : "demo.txt";
    dispatch(t,r,kind,name,target,allow);
    t.pass("Android and SSH " + cli + " " + name + " checked against CLI result and filesystem");
  }
  private static void replay(DeviceChecks t, Remote r, String fixture, String text) throws Exception {
    for (boolean allow : new boolean[]{true,false}) {
      String name=fixture+(allow ? "-enter" : "-esc");
      dispatch(t,r,fixture.split("-")[0],name,text,allow);
      t.pass("Android and SSH " + name + " checked against PTY recorder only");
    }
  }
  private static void dispatch(DeviceChecks t, Remote r, String kind, String name, String target, boolean allow) throws Exception {
    String marker = "\"$HOME/mobile/" + name + ".";
    r.exec("touch " + marker + "start\" && until test -f " + marker + "ready\";do sleep .2;done");
    t.eval("window.testOpened=false;(async()=>{const h=hosts[0];"
        + "while(h.busy)await new Promise(resolve=>setTimeout(resolve,100));"
        + "await setHostService(h,'Tmux',true);const p=h.items.find(p=>p.kind==='"+kind+"' && p.backend==='tmux');"
        + "if(p?.status==='blocked'){openPane(p,'chat');testOpened=true}})();true");
    t.waitFor("window.testOpened && document.querySelector('#blocked .answer')");
    t.touch("#blocked .answer");
    t.waitFor("document.querySelectorAll('.approval .cell').length===2 && document.querySelector('.approval').innerText.includes('" + target + "')");
    String selector = ".approval .cell:" + (allow ? "first-child" : "last-child");
    t.waitFor("document.querySelector('" + selector + "').innerText.includes('" + (allow ? "仅允许这一次" : kind.equals("devin") ? "取消" : "拒绝") + "')");
    t.touch(selector);
    t.waitFor("!overlay.childElementCount && !approvalWrites.size");
    // The host marks the operation verified after checking the tool or PTY result.
    r.exec("until test -f " + marker + "verified\";do sleep .2;done");
    t.eval("leave()");
  }
  static void run(DeviceChecks t,Bundle args) throws Exception {
    Main m=t.mainForTest();
    if (Build.VERSION.SDK_INT!=35 || !"ranchu".equals(Build.HARDWARE) && !"goldfish".equals(Build.HARDWARE))
      throw new AssertionError("Only supported on fresh CI AVD");
    NotificationManager manager=m.getSystemService(NotificationManager.class);
    if (!manager.areNotificationsEnabled())
      t.getUiAutomation().grantRuntimePermission(m.getPackageName(),android.Manifest.permission.POST_NOTIFICATIONS);
    // The one-time server reads just the public key through run-as. The app's
    // private key stays in the Android Keystore protected store.
    try (FileOutputStream out=m.openFileOutput("push.pub",0)) {
      out.write((m.device.line()+"\n").getBytes(StandardCharsets.UTF_8));
    }
    waitFor("fixture key ready", ()->m.getFileStreamPath("push.ready").exists());
    boolean prepareIdle="1".equals(args.getString("prepareIdle"));
    int pushPort=Integer.parseInt(args.getString("pushPort"));
    if (prepareIdle) {
      // Cold-booted Android 15 AVDs can report sys.boot_completed before netd
      // installs the virtual route to 10.0.2.2, causing immediate ENETUNREACH.
      waitFor("emulator route to 10.0.2.2", ()->{
        try (java.net.Socket s=new java.net.Socket()) {
          s.connect(new java.net.InetSocketAddress("10.0.2.2",pushPort),2000);
          return true;
        } catch (Exception ignored) {
          return false;
        }
      });
    }
    JSONObject h=new JSONObject().put("id",ID).put("name","SSH fixture")
      .put("addr",prepareIdle ? "10.0.2.2" : "127.0.0.1").put("user",args.getString("pushUser"))
      .put("port",pushPort).put("fp",args.getString("pushPin"));
    t.eval("window.pushLoaded=false;call('connect',"+h+").then(async c=>{hosts=[Object.assign(c,{online:true,items:[]})];"
        +"await inventory(hosts[0]);pushLoaded=hosts[0].backends.includes('Herdr TUI')}).catch(e=>{window.pushError=String(e)});true");
    t.waitFor("pushLoaded || window.pushError");
    if (!"true".equals(t.eval("pushLoaded"))) throw new AssertionError("fixture SSH: "+t.eval("pushError"));
    Remote r=m.remote(ID);
    t.pass("Android established pinned SSH and discovered real Herdr TUI");
    boolean provisioned=false;
    try {
      subscribe(t);
      t.pass("Subscribed from Settings, installed Herdr plugin and connected independent SSH stream");
      if (prepareIdle) {
        // Only the disposable AVD keeps this profile for the subsequent
        // uninstrumented test. The entire AVD is discarded after the job.
        provisioned=true;
        t.pass("Subscription ready for cold start and sleep checks");
        return;
      }
      if (!t.getUiAutomation().performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME))
        throw new AssertionError("Cannot background activity");
      t.waitFor("document.hidden");
      waitFor("activity behind Home",()->{
        boolean[] hidden={false};
        t.runOnMainSync(()->hidden[0]=m.getWindow().getDecorView().getWindowVisibility()!=View.VISIBLE
            && !m.hasWindowFocus());
        return hidden[0];
      });
      // Call the test host, never the notification bridge. Real Herdr dispatches
      // its hooks. Blocked and done must both survive the hidden WebView.
      var subscriptions=m.getSharedPreferences("subscriptions",0);
      Pane first=new Pane(r);
      r.exec(first.report+"blocked");
      PendingIntent older=first.alert(manager,"blocked",0);
      t.pass("Remote Herdr blocked reached Android after Home through SSH");
      r.exec(first.report+"working");
      SystemClock.sleep(900);
      r.exec(first.report+"idle");
      PendingIntent done=first.alert(manager,"done",1);
      if (!older.equals(first.alert(manager,"blocked",0)) || older.equals(done))
        throw new AssertionError("Lost or overwritten earlier request");
      waitFor("sequential events committed",()->subscriptions.getLong("cursor:"+ID,0)==2);
      if (subscriptions.contains(GAP)) throw new AssertionError("Spurious gap on contiguous stream");
      t.pass("Separate completion and approval notifications survived while WebView hidden");

      Pane second=new Pane(r);
      if (first.id.equals(second.id) || first.terminal.equals(second.terminal))
        throw new AssertionError("Expected distinct live Agents");
      skipOneEvent(r);
      r.exec(second.report+"blocked");
      PendingIntent newer=second.alert(manager,"blocked",3);
      notification(manager,GAP,-1,"Heeler · 通知有缺失","有 1 条较早的通知已超出主机保留范围");
      waitFor("gap plus cursor",()->subscriptions.getLong("cursor:"+ID,0)==4 && subscriptions.contains(GAP));
      String receipt=subscriptions.getString(GAP,"");
      if (!receipt.startsWith("1:") || !"true".equals(t.eval("document.hidden")))
        throw new AssertionError("Missing background gap receipt");

      // Same host, same Agent name. Follow the earlier completion, switch to
      // the newer request, then follow the oldest alert back to its own draft.
      first.open(t,done,"");
      t.eval("saveDraft(current,'unsent fixture');true");
      t.waitFor("drafts.get(targetID(current))==='unsent fixture'");
      second.open(t,newer,"");
      first.open(t,older,"unsent fixture");
      try {
        older.send();
        throw new AssertionError("Agent intent could be replayed");
      } catch (PendingIntent.CanceledException expected) { /* one-shot */ }
      t.pass("Android notification opened the exact Herdr Agent and restored its draft");

      // Leave two fresh, unused intents for independent invalidation checks.
      r.exec(second.report+"working");
      SystemClock.sleep(900);
      r.exec(second.report+"idle && "+first.report+"blocked");
      PendingIntent closed=second.alert(manager,"done",4);
      PendingIntent removed=first.alert(manager,"blocked",4);
      waitFor("following events committed",()->subscriptions.getLong("cursor:"+ID,0)==6);
      if (!receipt.equals(subscriptions.getString(GAP,"")))
        throw new AssertionError("Contiguous updates lost or repeated a gap");
      t.eval("leave()");
      t.waitFor("!current && !overlay.childElementCount");
      r.exec("herdr pane close "+second.id);
      closed.send();
      t.waitFor(UNAVAILABLE);

      t.eval("notificationSettings()");
      t.waitFor("Android.pushGap('"+ID+"')==="+JSONObject.quote(receipt));
      t.named("1 条通知未能补发");
      t.waitFor("overlay.innerText.includes('SSH fixture 有 1 条较早的通知已超出主机保留范围')");
      t.named("我知道了");
      t.waitFor("!Android.pushGap('"+ID+"') && !main.innerText.includes('通知未能补发')");
      waitFor("gap acknowledgment",()->{
        for (var entry : manager.getActiveNotifications()) if (GAP.equals(entry.getTag())) return false;
        return true;
      });
      if (!removed.equals(first.alert(manager,"blocked",4)) || subscriptions.getLong("cursor:"+ID,0)!=6)
        throw new AssertionError("Acknowledgment removed a live alert or reset the cursor");
      t.pass("Android live retention gap warned once and kept the newer event");

      t.named("SSH fixture");
      t.named("移除订阅");
      t.named("移除");
      waitFor("unsubscribe",()->"off".equals(PushService.state(m,ID)));
      waitFor("local notification cleanup",()->cleared(manager));
      t.waitFor("!pushBusy.size && !Android.pushGap('"+ID+"') && !("+UNAVAILABLE+")");
      if (r.exec("herdr plugin list --json").contains("heeler-android-push"))
        throw new AssertionError("Remote plugin residue");
      t.pass("Remote notification reopened app, unsubscribe removed plugin and local notifications");
      removed.send();
      t.waitFor(UNAVAILABLE);
      t.pass("Android stale notification did not switch Agents");
      for (String kind : new String[]{"opencode","omp"}) {
        for (String tool : new String[]{"read","write"}) {
          approve(t,r,kind,tool,true);
          approve(t,r,kind,tool,false);
        }
      }
      replay(t,r,"devin-exec","HEELER_SCOPE_9");
      replay(t,r,"devin-write","DEVIN_BETA");
      replay(t,r,"droid-execute","command-proof.txt");
      replay(t,r,"droid-create","ALPHA-DROID");
      t.coldAgentNotification(r, ID);
    } finally {
      if (!provisioned) {
        PushService.invalidate(m,ID,true);
        m.prefs.edit().remove("h"+ID).commit();
      }
      // The cold notification check can have replaced this Activity.
      t.mainForTest().hostManager.pause(ID);
      m.deleteFile("push.pub");m.deleteFile("push.ready");
    }
  }
}
