package dev.heeler;

import android.app.*;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.os.*;
import android.view.PixelCopy;
import android.view.View;
import android.webkit.WebView;
import java.io.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Android instrumentation running inside the real debug app process.
 * Use on a fresh test device. The runner refuses to touch an existing profile. */
public final class DeviceChecks extends Instrumentation {

  private Main main;
  private boolean testingNotifications;
  Main mainForTest() { return main; }
  private Bundle args;
  private final StringBuilder log = new StringBuilder();
  private final Bundle result = new Bundle();
  private final long budget = 240_000;

  @Override
  public void onCreate(Bundle args) {
    this.args = args;
    super.onCreate(args);
    start();
  }

  String eval(String js) throws Exception {
    CompletableFuture<String> r = new CompletableFuture<>();
    runOnMainSync(() -> {
      if (main.web == null) r.completeExceptionally(new IllegalStateException("WebView renderer stopped"));
      else main.web.evaluateJavascript(js, r::complete);
    });
    long end = SystemClock.elapsedRealtime() + budget;
    while (SystemClock.elapsedRealtime() < end) {
      try {
        return r.get(1, TimeUnit.SECONDS);
      } catch (TimeoutException expired) {
        if (main.closed) throw new IllegalStateException("WebView renderer stopped", expired);
      }
    }
    throw new TimeoutException("WebView did not return a result for " + js.substring(0, Math.min(120, js.length())));
  }

  void waitFor(String expression) throws Exception {
    long end = SystemClock.elapsedRealtime() + (main != null && args != null &&
      ("1".equals(args.getString("direct")) || !args.getString("cold", "").isEmpty()) && !expression.contains("welcome") ? 40_000 : budget);
    while (SystemClock.elapsedRealtime() < end) {
      if ("true".equals(eval("Boolean(" + expression + ")"))) return;
      SystemClock.sleep(400);
    }
    throw new AssertionError("Timeout: " + expression + " | " + eval("document.body.innerText.slice(0,300)"));
  }

  void click(String selector) throws Exception {
    String element = "document.querySelector(" + JSONObject.quote(selector) + ")";
    waitFor(element + " && !" + element + ".disabled");
    eval(element + ".click()");
  }

  void named(String label) throws Exception {
    click("button[aria-label=\"" + label + "\"]");
  }

  void pass(String name) {
    log.append("PASS ").append(name).append("\n");
    Bundle progress = new Bundle();
    progress.putString("stream", "PASS " + name + "\n");
    sendStatus(1, progress);
  }

  // Capture the real activity surface as well as the entire emulator display. The
  // latter can contain Android input methods or system dialogs over the activity.
  void captureWindow(String name) throws Exception {
    CompletableFuture<Void> drawn = new CompletableFuture<>();
    runOnMainSync(() -> {
      if (main.web == null) {
        drawn.completeExceptionally(new IllegalStateException("Renderer stopped"));
        return;
      }
      main.web.postVisualStateCallback(0, new WebView.VisualStateCallback() {
        public void onComplete(long request) { drawn.complete(null); }
      });
    });
    drawn.get(60, TimeUnit.SECONDS);
    SystemClock.sleep(650);
    CompletableFuture<Bitmap> result = new CompletableFuture<>();
    runOnMainSync(() -> {
      View decor = main.getWindow().getDecorView();
      Bitmap shot = Bitmap.createBitmap(decor.getWidth(), decor.getHeight(), Bitmap.Config.ARGB_8888);
      PixelCopy.request(main.getWindow(), shot, status -> {
        if (status == PixelCopy.SUCCESS) result.complete(shot);
        else {
          shot.recycle();
          result.completeExceptionally(new IOException("PixelCopy " + status));
        }
      }, new Handler(Looper.getMainLooper()));
    });
    Bitmap shot = result.get(30, TimeUnit.SECONDS);
    try (FileOutputStream out = main.openFileOutput(name + "-window.png", 0)) {
      if (!shot.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new IOException("Window PNG encode failed");
    } finally { shot.recycle(); }
  }

  void capture(String name) throws Exception {
    SystemClock.sleep(1300);
    if (!"failure".equals(name)) {
      try { captureWindow(name); }
      catch (Exception issue) { log.append("Window capture unavailable: ").append(issue.toString()).append("\n"); }
    }
    Bitmap b = getUiAutomation().takeScreenshot();
    if (b == null) {
      SystemClock.sleep(3500);
      b = getUiAutomation().takeScreenshot();
    }
    if (b == null) throw new AssertionError("Missing screenshot: " + name);
    try (FileOutputStream out = main.openFileOutput(name + ".png", 0)) {
      if (!b.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new IOException("PNG encode failed");
    } finally {
      b.recycle();
    }
    if (!"failure".equals(name)) pass(name);
  }

  // Real long-press release, including any compatibility click issued by WebView.
  private void holdFirstRow() throws Exception {
    String point=eval("(()=>{let r=document.querySelector('#rows .row').getBoundingClientRect();return [(r.x+r.width/2)/innerWidth,(r.y+r.height/2)/innerHeight]})()");
    org.json.JSONArray xy=new org.json.JSONArray(point);
    float x=(float)xy.getDouble(0), y=(float)xy.getDouble(1);
    long start=SystemClock.uptimeMillis();
    for (int action : new int[]{android.view.MotionEvent.ACTION_DOWN, android.view.MotionEvent.ACTION_UP}) {
      runOnMainSync(()->{
        android.view.MotionEvent e=android.view.MotionEvent.obtain(start,SystemClock.uptimeMillis(),action,
          x*main.web.getWidth(),y*main.web.getHeight(),0);
        e.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
        main.web.dispatchTouchEvent(e);
        e.recycle();
      });
      SystemClock.sleep(1300);
    }
    if (!"true".equals(eval("!!document.querySelector('.rowMenu') && !current"))) {
      log.append("FAIL row long-press did not keep the context menu open\n");
      if ("true".equals(eval("!!current"))) eval("leave()");
      eval("dismiss()");
      return;
    }
    capture("03f-hold");
    named("置顶");
    waitFor("document.querySelector('#rows .pinMark') && !current");
    pass("Real long press, release and pin without opening detail");
  }

  void touch(String selector) throws Exception {
    SystemClock.sleep(550);
    String point = eval("(()=>{let e=document.querySelector(" + JSONObject.quote(selector) +
      "); let r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;" +
      "return e.contains(document.elementFromPoint(x,y))?[x/innerWidth,y/innerHeight]:null})()");
    if ("null".equals(point)) throw new IOException("Covered or missing target " + selector);
    org.json.JSONArray xy = new org.json.JSONArray(point);
    float x = (float) xy.getDouble(0);
    float y = (float) xy.getDouble(1);
    boolean[] touched = {false};
    runOnMainSync(() -> {
      if (main.web == null || !main.web.hasWindowFocus()) return;
      long now = SystemClock.uptimeMillis();
      for (int action : new int[]{android.view.MotionEvent.ACTION_DOWN, android.view.MotionEvent.ACTION_UP}) {
        android.view.MotionEvent event = android.view.MotionEvent.obtain(
          now, SystemClock.uptimeMillis(), action, x * main.web.getWidth(), y * main.web.getHeight(), 0);
        event.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
        touched[0] = main.web.dispatchTouchEvent(event);
        event.recycle();
      }
    });
    if (!touched[0]) throw new IOException("No touch for " + selector);
  }

  private void waitKeyboard() throws Exception {
    if (Build.VERSION.SDK_INT < 30) throw new IOException("IME insets require Android 11+");
    boolean[] visible = {false};
    long until = SystemClock.elapsedRealtime() + 45000;
    while (!visible[0] && SystemClock.elapsedRealtime() < until) {
      SystemClock.sleep(500);
      runOnMainSync(() -> {
        if (main.web != null && main.web.getRootWindowInsets() != null)
          visible[0] = main.web.getRootWindowInsets().isVisible(android.view.WindowInsets.Type.ime());
      });
    }
    if (!visible[0]) throw new IOException("Android keyboard did not show");
  }
  private void softKeyboardTest() throws Exception {
    touch("#draft");
    waitKeyboard();
    waitFor("softOpen && document.activeElement.id==='draft'");
    SystemClock.sleep(1400);
    capture("04b-system-ime");
    runOnMainSync(() -> {
      if (main.web != null) main.web.getWindowInsetsController().hide(android.view.WindowInsets.Type.ime());
    });
    waitFor("!softOpen && document.activeElement.id!=='draft'");
    pass("Android IME shown after touch and hidden via insets, toolbar reset");
  }

  private void openSearch() throws Exception {
    waitFor("document.querySelectorAll('#rows .row').length>=10");
    eval("(()=>{const b=[...document.querySelectorAll('#rows .agentHead b')]" +
      ".find(e=>e.textContent.trim()==='Search').closest('button'); b.id='searchAgent';" +
      "b.scrollIntoView({block:'center'})})()");
    touch("#searchAgent");
    waitFor("current?.name==='Search'");
  }
  private void directChecks() throws Exception {
    eval("localStorage.agentInput='composer'");
    named("试用演示");
    waitFor("document.querySelectorAll('#rows .row').length>=10");
    capture("01-agents");
    openSearch();
    waitFor("mode==='terminal' && directMode && !softOpen && !!document.querySelector('.shortcuts') && !document.querySelector('#draft')");
    eval("window.firstTerm=terminal;true");
    waitFor("document.querySelector('.xterm-rows').textContent.includes('本机回显')");
    capture("01-default");
    touch("#inputButtons [aria-label=显示键盘]");
    String direct = "softOpen && directMode && terminal===window.firstTerm && document.activeElement.matches('.xterm-helper-textarea')";
    waitFor(direct);
    waitKeyboard();
    SystemClock.sleep(1250);
    sendStringSync("direct026");
    String output = "document.querySelector('.xterm-rows').textContent";
    waitFor(output+".includes('direct026')");
    capture("02-direct-ime");
    pass("Keyboard button sends keys directly to the terminal");
    touch("#inputButtons [aria-label=显示输入框]");
    String inline = "softOpen && !directMode && mode==='terminal' && terminal===window.firstTerm && document.activeElement.id==='draft'";
    waitFor(inline);
    waitKeyboard();
    capture("03-composer-ime");
    sendStringSync("draft026");
    waitFor("document.querySelector('#draft').value==='draft026' && !" + output + ".includes('draft026')");
    touch("#inputButtons [aria-label=直接输入]");
    waitFor(direct+" && !document.querySelector('#draft')");
    waitKeyboard();
    touch("#inputButtons [aria-label=显示输入框]");
    waitFor(inline+" && document.querySelector('#draft').value==='draft026' && !"+output+".includes('draft026')");
    waitKeyboard();
    capture("04-draft");
    pass("Pen keeps draft local and restores it after switching input mode");
    touch(".composer .send");
    waitFor("document.querySelector('#overlay .primary') && !"+output+".includes('draft026')");
    capture("04b-confirm");
    touch("#overlay [aria-label=取消]");
    waitFor("!overlay.childElementCount && document.querySelector('#draft').value==='draft026' && !"+output+".includes('draft026')");
    pass("Unsubmitted direct input triggers warning, cancel keeps both unchanged");
    touch(".composer .send");
    waitFor("document.querySelector('#overlay [aria-label=仍然发送]')");
    touch("#overlay [aria-label=仍然发送]");
    waitFor("!document.querySelector('#draft').value && "+output+".split('draft026').length===2");
    pass("Send arrow echoes draft once in the same demo terminal");
    if ("true".equals(eval("softOpen"))) touch("#inputButtons [aria-label=收起键盘]");
    waitFor("!softOpen && !directMode");
    capture("05-draft-down");
    touch(".caption [aria-label=对话]");
    waitFor("mode==='chat' && !!document.querySelector('#draft')");
    touch(".caption [aria-label=实时终端]");
    waitFor("mode==='terminal' && !directMode && !softOpen");
    touch("#inputButtons [aria-label=直接输入]");
    waitKeyboard();
    touch("#inputButtons [aria-label=收起键盘]");
    waitFor("!softOpen && directMode");
    named("返回");
    openSearch();
    waitFor("mode==='terminal' && directMode && !softOpen");
    pass("Chat switch and terminal input choice are independent");
    named("返回");
    compareDemo();
    if ("1".equals(args.getString("appearance"))) verifyCustomAppearance();
    boolean extensions = "1".equals(args.getString("extensions"));
    if (extensions) {
      if ("true".equals(eval("tab!==0"))) named("Agent");
      waitFor("document.querySelectorAll('#rows .row').length>=10");
      eval("(()=>{const b=[...document.querySelectorAll('#rows .agentHead b')]" +
        ".find(e=>e.textContent.trim()==='Storefront').closest('button'); b.id='blockedAgent';" +
        "b.scrollIntoView({block:'center'})})()");
      touch("#blockedAgent");
      waitFor("current?.name==='Storefront' && current.status==='blocked'");
      if ("true".equals(eval("mode==='terminal'"))) touch(".caption [aria-label=对话]");
      waitFor("document.querySelector('#blocked .answer')");
      touch("#blocked .answer");
      waitFor("document.querySelectorAll('#overlay .approval .cell').length===2");
      capture("30-approval");
      touch("#overlay .approval .cell");
      waitFor("current?.status==='running' && current.messages.filter(x=>x==='已选择 1').length===1 && !overlay.childElementCount");
      pass("Demo approval card accepted one touch and continued the same agent");
      named("返回");
      waitFor("!current && document.querySelector('#rows .row')");
    }
    named("演示 · 退出");
    waitFor("document.querySelector('.welcome')");
    if (extensions) {
      ScannerChecks.run(this);
      AlbumChecks.run(this);
      testingNotifications = true;
      NotificationChecks.run(this);
      testingNotifications = false;
    }
    pass("Direct input checks complete");
  }

  // Pair with the upstream demo's working agent, using this demo's own data.
  private void compareDemo() throws Exception {
    waitFor("document.querySelectorAll('#rows .row').length>=10");
    eval("(()=>{const b=[...document.querySelectorAll('#rows .agentHead b')]" +
      ".find(e=>e.textContent.trim()==='Auth Service').closest('button'); b.id='workingAgent';" +
      "b.scrollIntoView({block:'center'})})()");
    touch("#workingAgent");
    waitFor("current?.name==='Auth Service' && mode==='terminal' && directMode && !softOpen");
    capture("02-agent");
    touch("#inputButtons [aria-label=显示键盘]");
    waitKeyboard();
    capture("04-keyboard");
    touch("#inputButtons [aria-label=终端键盘]");
    waitFor("more && directMode && document.querySelector('#keyDock .terminal-pad')");
    SystemClock.sleep(800);
    capture("16-keypad");
    touch("#keyDock [aria-label=常用片段]");
    waitFor("document.querySelector('#keyDock .emptyPhrases .createPhrase')");
    capture("17-snippets");
    touch("#keyDock [aria-label=Skills]");
    waitFor("keyboardTab==='skills' && document.querySelector('#keyDock .toolTitle')");
    capture("18-skills");
    touch("#keyDock [aria-label=控制键]");
    waitFor("keyboardTab==='keys' && document.querySelector('#keyDock .terminal-pad')");
    touch("#inputButtons [aria-label=收起键盘]");
    waitFor("directMode && !more && !softOpen && document.querySelector('#keyDock').hidden");
    capture("03-direct");
    touch("#inputButtons [aria-label=显示键盘]");
    waitKeyboard();
    pass("Terminal keypad, empty snippets and Skills switch without changing input mode");
    touch("#inputButtons [aria-label=显示输入框]");
    waitFor("document.activeElement.id==='draft' && document.querySelector('.send[aria-label=停止]')");
    waitKeyboard();
    capture("05-draft");
    sendStringSync("test123");
    waitFor("document.querySelector('#draft').value==='test123' && document.querySelector('.send[aria-label=发送]')");
    capture("06-text");
    touch("#inputButtons [aria-label=收起键盘]");
    waitFor("!softOpen");
    capture("07-dismiss");
    eval("document.querySelector('#draft').setSelectionRange(1,4)");
    String selection = "document.querySelector('#draft')?.selectionStart===1" +
      " && document.querySelector('#draft').selectionEnd===4";
    touch(".caption [aria-label=对话]");
    waitFor("mode==='chat' && document.querySelector('#draft').value==='test123'");
    waitFor(selection);
    if ("1".equals(args.getString("appearance"))) {
      waitFor("getComputedStyle(document.querySelector('#screen.chat')).backgroundColor==='rgb(16, 16, 16)'"
        + " && getComputedStyle(document.querySelector('#screen.chat')).color==='rgb(255, 255, 255)'");
    }
    capture("08-chat");
    touch(".caption [aria-label=实时终端]");
    waitFor("mode==='terminal' && document.querySelector('#draft').value==='test123'");
    waitFor(selection);
    pass("Draft selection preserved across terminal and chat");
    capture("09-return");
    if ("1".equals(args.getString("appearance"))) verifyAppearance();
    named("返回");
    touch("nav [aria-label=终端]");
    waitFor("tab===1 && document.querySelector('#content .group')");
    capture("10-terminals");
    touch("nav [aria-label=用量]");
    waitFor("tab===3 && document.querySelector('.metric')");
    capture("11-usage");
    waitFor("!usageHost() && document.querySelector('.bar .words').textContent.includes('所有主机')");
    String total = eval("document.querySelector('.metric').textContent");
    touch("main .bar .words");
    waitFor("document.querySelector(\"#overlay [aria-label='Build Server']\")");
    capture("21-hosts");
    touch("#overlay [aria-label='Build Server']");
    waitFor("usageHost()?.name==='Build Server' && document.querySelector('.metric')" +
      " && document.querySelector('.metric').textContent!==" + total);
    capture("22-single");
    touch("main .bar .words");
    touch("#overlay [aria-label=所有主机]");
    waitFor("!usageHost() && document.querySelector('.metric')?.textContent===" + total);
    pass("Switching from all hosts to a single report and back restores the original total");
    touch("nav [aria-label=主机]");
    waitFor("tab===4 && document.querySelector('#content .cell')");
    capture("12-hosts");
    touch("#content .cell");
    waitFor("main.classList.contains('hostDetail024')");
    capture("19-host-detail");
    named("返回");
    waitFor("tab===4 && document.querySelector('#content .cell')");
    touch("nav [aria-label=设置]");
    waitFor("document.querySelector('.sRoot')");
    capture("13-settings");
    touch(".sRoot [aria-label=外观]");
    waitFor("main.classList.contains('sPage')");
    capture("14-appearance");
    named("返回");
    touch(".sRoot [aria-label='Agent 列表字段']");
    waitFor("main.classList.contains('sPage')");
    capture("15-fields");
    named("返回");
    pass("Working agent stop/send, draft preservation and all five tabs");
  }

  // Opt in only on a disposable emulator whose initial mode is forced dark.
  void nightMode(boolean dark) throws IOException {
    String command = "cmd uimode night " + (dark ? "yes" : "no");
    try (InputStream output = new ParcelFileDescriptor.AutoCloseInputStream(
        getUiAutomation().executeShellCommand(command))) {
      while (output.read() != -1) { /* wait for the command */ }
    }
  }

  void verifyAppearance() throws Exception {
    // Check the installed manifest without changing the emulator's font scale.
    ActivityInfo info = main.getPackageManager().getActivityInfo(main.getComponentName(), 0);
    if ((info.configChanges & ActivityInfo.CONFIG_FONT_SCALE) == 0)
      throw new AssertionError("Changing system font scale would recreate the terminal activity");
    String dark = "colorMode()==='auto' && !Android.systemLight() && themeName()==='Vesper'"
      + " && terminal.options.theme.background==='#101010' && terminal.options.theme.foreground==='#ffffff'"
      + " && getComputedStyle(document.querySelector('#screen')).backgroundColor==='rgb(16, 16, 16)'";
    String light = "colorMode()==='auto' && Android.systemLight() && themeName()==='Default'"
      + " && terminal.options.theme.background==='#f7f7f7' && terminal.options.theme.foreground==='#000000'"
      + " && getComputedStyle(document.querySelector('#screen')).backgroundColor==='rgb(247, 247, 247)'";
    String same = " && terminal===window.appearanceTerm && document.querySelector('#draft')?.value==='test123'"
      + " && terminal.options.fontFamily.includes('JetBrains Mono') && terminal.options.fontSize===8*4/3"
      + " && [...document.fonts].some(f=>f.family.includes('JetBrains Mono') && f.status==='loaded')";
    waitFor(dark);
    eval("window.appearanceTerm=terminal;true");
    try {
      nightMode(false);
      waitFor(light + same);
      capture("09b-light");
    } finally {
      nightMode(true);
    }
    waitFor(dark + same);
    eval("delete window.appearanceTerm");
    pass("Live Android theme switch preserved terminal and draft");
  }

  // Bring off-screen controls clear of the sticky header and bottom navigation.
  private void touchSetting(String selector) throws Exception {
    String control = "document.querySelector(" + JSONObject.quote(selector) + ")";
    waitFor(control + " && !main.inert");
    eval(control + ".scrollIntoView({block:'center'})");
    touch(selector);
  }

  private void verifyCustomAppearance() throws Exception {
    waitFor("demo && document.querySelector('.sRoot')");
    touchSetting(".sRoot [aria-label=外观]");
    touchSetting(".sThemes [aria-label=深色模式]");
    touchSetting(".sThemes [aria-label=Dracula]");
    touchSetting(".sThemes [aria-label=浅色模式]");
    touchSetting(".sThemes [aria-label=Vesper]");

    // Exercise the controls even though the fresh install already uses JetBrains Mono 8 pt.
    String font = ".sGroup:has([aria-label=增大终端字号]) [aria-label=字体]";
    for (String name : new String[]{"IBM Plex Mono", "JetBrains Mono"}) {
      touchSetting(font);
      String option = "#overlay [aria-label='" + name + "']";
      waitFor("document.querySelector(" + JSONObject.quote(option) + ")");
      touch(option);
      waitFor("!overlay.childElementCount && document.querySelector(" +
        JSONObject.quote(font + " .sValue") + ")?.textContent===" + JSONObject.quote(name));
    }
    touchSetting("[aria-label=增大终端字号]");
    waitFor("terminalPointSize()===9");
    touchSetting("[aria-label=减小终端字号]");
    waitFor("terminalPointSize()===8");
    touchSetting("[aria-label=增大对话字号]");
    waitFor("getComputedStyle(document.querySelector('.sSample')).fontSize==='16px'" +
      " && appearanceTheme(false)==='Dracula' && appearanceTheme(true)==='Vesper'");
    eval("main.scrollTop=0");
    capture("20-custom");

    touch(".sTop [aria-label=返回]");
    waitFor("document.querySelector('.sRoot')");
    touch("nav [aria-label=Agent]");
    openSearch();
    String dracula = "mode==='terminal' && terminal?.options.theme.background==='#282a36'" +
      " && getComputedStyle(document.querySelector('#screen')).backgroundColor==='rgb(40, 42, 54)'" +
      " && terminal.options.fontFamily.includes('JetBrains Mono') && terminal.options.fontSize===8*4/3";
    waitFor(dracula);
    try {
      nightMode(false);
      waitFor("Android.systemLight() && terminal.options.theme.background==='#101010'" +
        " && getComputedStyle(document.querySelector('#screen')).backgroundColor==='rgb(16, 16, 16)'");
    } finally {
      nightMode(true);
    }
    waitFor(dracula);
    touch(".caption [aria-label=对话]");
    waitFor("document.querySelector('#screen.chat .chat-answer')" +
      " && getComputedStyle(document.querySelector('#screen.chat .chat-answer')).fontSize==='16px'" +
      " && getComputedStyle(document.querySelector('#screen.chat')).backgroundColor==='rgb(40, 42, 54)'");
    named("返回");
    waitFor("!current && document.querySelector('#rows .row')");
    pass("Custom Android palettes, JetBrains Mono 8 pt and 16 pt chat applied to demo agent");
  }

  // Only the test APK uses this marker. Never emit a public key in CI logs.
  private void coldStart(String phase) throws Exception {
    String pub = main.device.line();
    if (!pub.startsWith("ssh-ed25519 ") || !"true".equals(eval("pub === " + JSONObject.quote(pub))))
      throw new AssertionError("Device key missing or bridge identity differs");
    int pid = android.os.Process.myPid();
    String marker = "test-cold-start";
    if ("seed".equals(phase)) {
      try (DataOutputStream out = new DataOutputStream(main.openFileOutput(marker, 0))) {
        out.writeInt(pid);
        out.writeUTF(pub);
      }
    } else if ("verify".equals(phase)) {
      try (DataInputStream in = new DataInputStream(main.openFileInput(marker))) {
        if (in.readInt() == pid) throw new AssertionError("App process was reused");
        if (!pub.equals(in.readUTF())) throw new AssertionError("New process lost device identity");
      }
      if (!main.deleteFile(marker)) throw new IOException("Cannot remove cold start marker");
    } else throw new IllegalArgumentException("Unknown cold start phase");
    pass("Cold start " + phase);
  }

  void launch() throws Exception {
    main = (Main) startActivitySync(
      new Intent(getTargetContext(), Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    );
    waitFor("document.querySelector('.welcome')");
  }

  // Warm taps use actual notification PendingIntents in PushChecks. Exercise
  // the same sealed request with no Activity or WebView to receive it yet.
  void coldAgentNotification(Remote r, String host) throws Exception {
    JSONObject row = new JSONObject(r.exec("herdr workspace create --cwd \"$HOME\""))
        .getJSONObject("result").getJSONObject("root_pane");
    String pane = row.getString("pane_id");
    if (!pane.matches("[a-zA-Z0-9:._]+")) throw new AssertionError("Unexpected pane ID");
    r.exec("herdr pane report-agent " + pane + " --source fixture --agent codex --state blocked");
    eval("window.coldTarget=null;freshPane(hosts[0],'herdr'," + JSONObject.quote(pane)
        + ").then(p=>{coldTarget={host:p.host.id,backend:p.backend,pane:p.id,kind:p.kind,"
        + "terminal:p.terminal,session:p.session?.value??'',identity:targetID(p)}});true");
    waitFor("window.coldTarget?.kind==='codex'");
    JSONObject target = new JSONObject(eval("window.coldTarget"));
    Main old = main;
    Intent tap = AgentNotification.intentFor(old, old.key, target, null);
    Intent forged = new Intent(tap).putExtra("sealed", new byte[32]);
    if (!AgentNotification.isTap(tap) || AgentNotification.resolve(old, old.key, forged) != null ||
        AgentNotification.resolve(old, old.key, new Intent(tap).addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)) != null)
      throw new AssertionError("Unexpected handling of forged or historical intent");
    runOnMainSync(old::finish);
    long deadline = SystemClock.elapsedRealtime() + 15_000;
    while (!old.closed && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100);
    if (!old.closed) throw new AssertionError("Old activity is still running");
    main = (Main) startActivitySync(tap.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    if (old == main) throw new AssertionError("Activity was reused");
    waitFor("window.document.querySelector('main.detail.chat-view #draft') && current?.host.id===" +
        JSONObject.quote(host) + " && current.id===" + JSONObject.quote(pane) +
        " && current.terminal===" + JSONObject.quote(row.getString("terminal_id")) + " && !tid");
    pass("Android cold notification verified target after reconnect and rejected forged intents");
  }

  // Reuse the already verified ephemeral SSH connection. No host, password or
  // account is persisted. The local sshd forces a fixed echo program.
  void webEcho(Remote ssh) throws Exception {
    waitFor("document.querySelector('.welcome')");
    main.connections.put("echo-fixture", ssh);
    try {
      eval("shell({id:'echo-fixture',name:'OpenSSH',home:'/',online:true},'/')");
      waitFor("terminal && tid && document.querySelector('.xterm')");
      pass("Android SSH xterm opened");
      // Assert the DOM rendered by our bundled xterm. Avoid walking the internal
      // scrollback buffer while the software emulator is painting the first frame.
      String screen = "(document.querySelector('.xterm-rows')?.textContent || '')";
      waitFor(screen + ".includes('READY')");
      pass("Android SSH xterm displays READY");
      named("直接输入");
      waitFor("document.activeElement.classList.contains('xterm-helper-textarea') && directMode");
      eval("terminal.input('direct'+String.fromCharCode(13),true)");
      waitFor(screen + ".includes('ECHO=direct')");
      pass("Android WebView xterm direct -> JS bridge -> SSH -> xterm");
      named("更多按键");
      named("先编辑再发送");
      eval("(()=>{const e=document.querySelector('#termText');e.value='第一行'+String.fromCharCode(10)+'第二行';e.dispatchEvent(new Event('input'))})()");
      named("关闭");
      named("更多按键");
      named("先编辑再发送");
      waitFor("document.querySelector('#termText').value.includes('第二行')");
      if (!"false".equals(eval(screen + ".includes('ECHO=第一行')"))) throw new AssertionError("Draft leaked");
      named("发送到终端");
      waitFor(screen + ".includes('ECHO=第一行') && " + screen + ".includes('ECHO=第二行')");
      waitFor("!document.querySelector('#termText')");
      capture("11-ssh-echo");
      pass("Android WebView restored multiline draft -> JS bridge -> SSH -> xterm");
      eval("stopDetail()");
    } finally {
      main.connections.remove("echo-fixture", ssh);
    }
  }

  // Optional, isolated second pass. No account is stored on the device.
  void sshTest() throws Exception {
    if (!"ranchu".equals(Build.HARDWARE) && !"goldfish".equals(Build.HARDWARE)) throw new AssertionError(
      "Test AVD only"
    );
    main = (Main) startActivitySync(
      new Intent(getTargetContext(), Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    );
    if (main.device == null) throw new AssertionError("Android Keystore device initialization");
    int port = Integer.parseInt(args.getString("port"));
    String fp = args.getString("fingerprint");
    String user = args.getString("user");
    JSONObject h = new JSONObject().put("addr", "127.0.0.1").put("port", port).put("user", user);
    try (FileOutputStream out = main.openFileOutput("test.pub", 0)) {
      out.write((main.device.line() + "\n").getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
    pass("Temporary public key ready");
    long until = SystemClock.elapsedRealtime() + 120000;
    while (!main.getFileStreamPath("host-ready").exists() && SystemClock.elapsedRealtime() < until)
      SystemClock.sleep(500);
    if (!main.getFileStreamPath("host-ready").exists()) throw new AssertionError(
      "Test SSH listener not ready"
    );
    Remote first = new Remote(h, main.device);
    try {
      if (first.connect() || !fp.equals(first.pin.found)) throw new AssertionError("TOFU");
    } finally {
      first.session.disconnect();
    }
    pass("Host fingerprint checked before authentication");
    Remote ssh = new Remote(h.put("fp", fp), main.device);
    try {
      if (!ssh.connect()) throw new AssertionError("Authentication failed");
      pass("Keystore-wrapped Ed25519 -> local OpenSSH");
      Remote.Terminal pty = new Remote.Terminal(ssh, "echo-test", 80, 24);
      pty.send("Device-中文-test\n");
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      ScheduledFuture<?> deadline = Remote.deadlines.schedule(pty.ch::disconnect, 40, TimeUnit.SECONDS);
      try {
        pty.run(chunk -> {
          byte[] data = java.util.Base64.getDecoder().decode(chunk);
          out.write(data, 0, data.length);
        });
      } finally {
        deadline.cancel(false);
      }
      if (!out.toString("UTF-8").contains("ECHO=Device-中文-test")) throw new AssertionError("PTY echo");
      pass("Android SSH PTY immediate UTF-8 send and receive");
      if ("1".equals(args.getString("webEcho"))) webEcho(ssh);
    } finally {
      ssh.session.disconnect();
      main.deleteFile("test.pub");
      main.deleteFile("host-ready");
    }
  }

  void pageChecks() throws Exception {
    named("试用演示");
    waitFor("document.querySelectorAll('#rows .row').length >= 10");
    named("终端");
    waitFor("tab===1 && document.querySelector('#content .group')");
    capture("06-sessions");
    click("nav [aria-label=Agent]");
    click("#rows .row");
    named("对话");
    waitFor("document.querySelector('#screen .chat-file')");
    capture("04-chat");
    eval("(()=>{const d=document.querySelector('#draft'); d.focus(); d.value='/better'; d.oninput()})()");
    waitFor("document.querySelectorAll('#commandMenu .commandRow').length===4");
    capture("04e-skills");
    named("/better-accessibility");
    waitFor("document.querySelector('#draft').value==='/better-accessibility ' && current.messages.length===2");
    pass("Command inserted, not sent");
    eval("(()=>{const d=document.querySelector('#draft'); d.value=''; d.oninput(); d.blur()})()");
    named("更多");
    named("更改与历史");
    waitFor("document.querySelector('.gitPage .gitFile')");
    capture("04f-changes");
    named("src/retry.js");
    waitFor("document.querySelector('.gitDiff pre')");
    capture("04g-diff");
    named("返回列表");
    named("历史");
    waitFor("document.querySelector('.gitList')?.innerText.includes('abc812f')");
    capture("04h-history");
    named("关闭");
    named("返回");
    click("nav [aria-label=用量]");
    waitFor("tab===3 && document.querySelector('.usage-summary .metric')");
    capture("08-usage");
    named("Tokens");
    waitFor("document.querySelector('.metric').innerText.includes('tokens')");
    pass("Usage metric changed");
    named("演示 · 退出");
    waitFor("document.querySelector('.welcome')");
    pass("Page checks complete");
  }

  @Override
  public void onStart() {
    int status = Activity.RESULT_CANCELED;
    try {
      if (
        getTargetContext()
          .getSharedPreferences("hosts", 0)
          .getAll()
          .keySet()
          .stream()
          .anyMatch(k -> k.startsWith("h"))
      ) throw new IllegalStateException("Use a clean test profile without saved hosts");
      if (args != null && args.containsKey("port")) {
        sshTest();
        status = Activity.RESULT_OK;
        return;
      }
      launch();
      pass("WebView ready");
      if (args != null && !args.getString("cold", "").isEmpty()) coldStart(args.getString("cold"));
      if (args != null && args.containsKey("cameraFeed")) {
        ScannerChecks.cameraFeed(this, args.getString("cameraFeed"));
        status = Activity.RESULT_OK;
        return;
      }
      if (args != null && args.containsKey("pushPort")) {
        testingNotifications = true;
        PushChecks.run(this, args);
        status = Activity.RESULT_OK;
        return;
      }
      eval("localStorage.removeItem('demo.agent.surface');localStorage.removeItem('demo.agent.inputMode')");
      if (args != null && "1".equals(args.getString("direct"))) {
        directChecks();
        status = Activity.RESULT_OK;
        return;
      }
      if (args != null && "1".equals(args.getString("pages"))) {
        pageChecks();
        WidgetChecks.run(this);
        status = Activity.RESULT_OK;
        return;
      }
      pass(NativePtyBench.run());
      capture("01-welcome");
      String pub = eval("pub");
      if (!pub.startsWith("\"ssh-ed25519 ")) throw new AssertionError("No device key");
      pass("Keystore + JS bridge");
      named("手动添加主机");
      waitFor("document.getElementById('addr')");
      capture("02-add-host");
      named("关闭");
      named("导入配对码");
      waitFor("document.getElementById('code')");
      eval("document.getElementById('code').value='invalid'");
      named("继续");
      waitFor("document.getElementById('toast').innerText.includes('HERDR-PAIR')");
      pass("Invalid pairing rejected");
      named("关闭");
      named("试用演示");
      waitFor("document.querySelectorAll('#rows .row').length>=10");
      capture("03-agents");
      holdFirstRow();
      named("新建");
      capture("03c-start");
      named("恢复对话");
      waitFor("document.querySelector('#historyList button.cell')");
      capture("03d-history");
      click("#historyList button.cell");
      waitFor("document.querySelector('#resumeAction button')");
      capture("03e-preview");
      named("关闭");
      waitFor("document.querySelectorAll('#rows .row').length===12 && !current");
      pass("Closing a history preview did not start an agent");
      named("新建");
      named("新建 Agent");
      named("浏览目录");
      waitFor("document.querySelector('#dirResults .cell')");
      capture("03b-directories");
      named("workspace");
      named("checkout-retry");
      named("选择目录");
      waitFor("document.querySelector('#cwd').value.endsWith('/workspace/checkout-retry')");
      named("关闭");
      pass("Select remote directory in demo without launching");
      eval("query='Auth'; agents()");
      waitFor("document.querySelectorAll('#rows .row').length===1");
      eval("query=''; agents()");
      click("#rows .row");
      named("对话");
      waitFor("document.querySelector('#draft')");
      capture("04-chat");
      if (args != null && "1".equals(args.getString("ime"))) {
        try { softKeyboardTest(); }
        catch (Exception e) { log.append("FAIL Android IME: ").append(e.toString()).append("\n"); }
      }
      click("#screen .chat-file");
      waitFor("document.querySelector('.chat-file-preview pre')?.innerText.includes('12 项')");
      named("文件操作");
      capture("04c-file");
      named("将路径添加到消息");
      waitFor("document.querySelector('#draft').value==='out/report' && current.messages.length===2");
      pass("Chat file preview inserted relative path without sending");
      eval("(()=>{const d=document.querySelector('#draft');d.focus();d.value='/re';d.oninput()})()");
      named("/resume");
      waitFor("document.querySelector('#draft').value==='/resume' && current.messages.length===2");
      pass("Slash completion selected without sending");
      named("发送");
      waitFor("document.querySelector('#historyList button[disabled]') && current.messages.length===2");
      capture("04d-switch");
      named("关闭");
      pass("Slash resume opened the switcher without sending a prompt");
      eval("append('Android中文测试')");
      named("发送");
      waitFor("document.querySelector('#screen').innerText.includes('Android中文测试')");
      pass("Draft and demo send");
      named("实时终端");
      waitFor("document.querySelector('.xterm')");
      capture("05-terminal");
      eval("window.priorTerm=terminal;true");
      click(".chip.active");
      if (!"true".equals(eval("terminal===window.priorTerm"))) throw new AssertionError("Active tap replaced terminal");
      pass("Tapping current chip preserves the terminal instance");
      if ("true".equals(eval("Boolean(document.querySelector('#draft'))"))) named("直接输入");
      named("更多按键");
      named("先编辑再发送");
      waitFor("document.querySelector('#termText')");
      eval(
        "(()=>{let d=document.querySelector('#termText');d.value='第一行'+String.fromCharCode(10)+'第二行';d.dispatchEvent(new Event('input'));d.dispatchEvent(new Event('compositionstart'))})()"
      );
      waitFor("document.querySelector('button[aria-label=发送到终端]').disabled");
      eval("document.querySelector('#termText').dispatchEvent(new Event('compositionend'))");
      capture("05b-compose");
      named("关闭");
      named("更多按键");
      named("先编辑再发送");
      waitFor("document.querySelector('#termText').value.includes('第二行')");
      named("发送到终端");
      waitFor("!document.querySelector('#termText')");
      pass("IME guard, multiline draft restore and send");
      if (!"true".equals(eval("softOpen"))) named("显示键盘");
      waitFor("document.activeElement.classList.contains('xterm-helper-textarea')");
      pass("Direct keyboard focus");
      // Exercise the always-available shortcut menu even on hardware-keyboard AVDs.
      named("更多按键");
      click("#overlay button[aria-label=终端键盘]");
      waitFor("document.querySelectorAll('.keyline').length===6");
      capture("05c-keys");
      named("Fn");
      waitFor("document.querySelector('button[aria-label=F12]')");
      named("Fn");
      named("收起键盘");
      named("显示输入框");
      waitFor("document.querySelector('#draft')");
      named("更多");
      click("#overlay button[aria-label=终端键盘]");
      waitFor("document.querySelector('.chat-controls')");
      capture("05d-control");
      pass("Terminal Fn layer and Agent controls");
      named("返回");
      named("终端");
      waitFor("tab===1 && document.querySelector('#content .group')");
      capture("06-sessions");
      named("用量");
      waitFor("tab===3 && document.querySelector('#content').children.length");
      capture("08-usage");
      named("主机");
      waitFor("tab===4 && document.querySelector('#content .cell')");
      capture("09-hosts");
      click("#content .cell");
      waitFor("main.classList.contains('hostDetail024')");
      capture("09b-machine");
      named("返回");
      named("设置");
      waitFor("document.querySelector('.sRoot')");
      capture("10-settings");
      named("外观");
      waitFor("main.classList.contains('sPage')");
      capture("10b-appearance");
      named("返回");
      named("Agent 列表字段");
      capture("10c-fields");
      named("返回");
      click(".sRoot [aria-label=GitHub]");
      named("返回");
      named("GitHub");
      waitFor("tab===2 && document.querySelector('#content').children.length");
      capture("07-github");
      named("主机");
      named("设置");
      click(".sRoot [aria-label=GitHub]");
      waitFor("tab===5 && !overlay.childElementCount");
      pass("GitHub tab enabled, opened, then restored to disabled");
      named("演示 · 退出");
      waitFor("document.querySelector('.welcome')");
      Main old = main;
      runOnMainSync(old::finish);
      long deadline = SystemClock.elapsedRealtime() + 15_000;
      while (!old.closed && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100);
      if (!old.closed) throw new AssertionError("Old activity is still running");
      launch();
      if (old == main) throw new AssertionError("Activity was reused");
      if (!pub.equals(eval("pub"))) throw new AssertionError("Device identity changed");
      pass("Activity recreation retains device identity");
      if (log.indexOf("FAIL ") < 0) status = Activity.RESULT_OK;
    } catch (Throwable t) {
      log.append("FAIL ").append(android.util.Log.getStackTraceString(t));
      try {
        if (main != null && !testingNotifications) capture("failure");
      } catch (Throwable e) { log.append("Capture failed ").append(e.toString()); }
    } finally {
      result.putString("stream", "\n" + log);
      finish(status, result);
    }
  }
}
