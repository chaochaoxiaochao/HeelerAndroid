package dev.heeler;

import android.app.Notification;
import android.app.NotificationManager;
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
final class PushChecks {
  private static final String ID="fixturepush033";
  private static void waitFor(String label, BooleanSupplier check) {
    long end=SystemClock.elapsedRealtime()+35000;
    while (!check.getAsBoolean()) {
      if (SystemClock.elapsedRealtime()>end) throw new AssertionError("Timeout: "+label);
      SystemClock.sleep(250);
    }
  }
  private static int count(NotificationManager manager, String title, String text) {
    int seen=0;
    for (var entry : manager.getActiveNotifications()) {
      if (entry.getTag()==null || !entry.getTag().startsWith("push:"+ID+":")) continue;
      Notification n=entry.getNotification();
      if (!"agents".equals(n.getChannelId()) || n.visibility!=Notification.VISIBILITY_PRIVATE
          || (n.flags&Notification.FLAG_AUTO_CANCEL)==0 || n.contentIntent==null)
        throw new AssertionError("Unexpected remote notification visibility or channel");
      if (title.equals(n.extras.getString(Notification.EXTRA_TITLE)) &&
          text.equals(n.extras.getString(Notification.EXTRA_TEXT))) seen++;
    }
    return seen;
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
    JSONObject h=new JSONObject().put("id",ID).put("name","SSH fixture")
      .put("addr",prepareIdle ? "10.0.2.2" : "127.0.0.1").put("user",args.getString("pushUser"))
      .put("port",Integer.parseInt(args.getString("pushPort"))).put("fp",args.getString("pushPin"));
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
      boolean[] hidden={false};
      t.runOnMainSync(()->hidden[0]=m.getWindow().getDecorView().getWindowVisibility()!=View.VISIBLE);
      if (!hidden[0]) throw new AssertionError("Activity still visible");
      // Call the test host, never the notification bridge. Real Herdr dispatches
      // its hooks. Blocked and done must both survive the hidden WebView.
      String pane=new JSONObject(r.exec("herdr workspace create --cwd \"$HOME\""))
        .getJSONObject("result").getJSONObject("root_pane").getString("pane_id");
      if (!pane.matches("[a-zA-Z0-9:._]+")) throw new AssertionError("Unexpected fixture pane");
      String report="herdr pane report-agent "+pane+" --source fixture --agent codex --state ";
      r.exec(report+"blocked");
      waitFor("background blocked",()->count(manager,"Heeler · codex","等待回应")==1);
      t.pass("Remote Herdr blocked reached Android after Home through SSH");
      r.exec(report+"working");
      SystemClock.sleep(900);
      r.exec(report+"idle");
      waitFor("background completion",()->count(manager,"Heeler · codex","已完成")==1);
      if (count(manager,"Heeler · codex","等待回应")!=1) throw new AssertionError("Lost earlier request");
      t.pass("Separate completion and approval notifications survived while WebView hidden");
      // Exercise the SystemUI intent and then real plugin removal via the page.
      for (var entry:manager.getActiveNotifications()) {
        if (entry.getTag()!=null && entry.getTag().startsWith("push:"+ID+":") && entry.getTag().endsWith(":done")) {
          entry.getNotification().contentIntent.send();
          break;
        }
      }
      t.waitFor("!document.hidden");
      t.eval("notificationSettings()");
      t.named("SSH fixture");
      t.named("移除订阅");
      t.named("移除");
      waitFor("unsubscribe",()->"off".equals(PushService.state(m,ID)));
      if (r.exec("herdr plugin list --json").contains("heeler-android-push") ||
          count(manager,"Heeler · codex","等待回应")!=0) throw new AssertionError("Remote or local residue");
      t.pass("Remote notification reopened app, unsubscribe removed plugin and local notifications");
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
    } finally {
      if (!provisioned) {
        PushService.invalidate(m,ID,true);
        m.prefs.edit().remove("h"+ID).commit();
      }
      m.disconnect(ID);
      m.deleteFile("push.pub");m.deleteFile("push.ready");
    }
  }
}
