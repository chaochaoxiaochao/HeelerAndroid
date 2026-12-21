package dev.heeler;

import static java.nio.charset.StandardCharsets.UTF_8;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.security.keystore.*;
import android.speech.RecognizerIntent;
import android.view.*;
import android.webkit.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import java.io.*;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

public class Main extends Activity {

  WebView web;
  SharedPreferences prefs;
  SecretKey key;
  Remote.Device device;
  final ExecutorService pool = Executors.newFixedThreadPool(8),
    keys = Executors.newSingleThreadExecutor();
  final Map<String, Remote> connections = new ConcurrentHashMap<>();
  final Map<String, Remote.Terminal> terminals = new ConcurrentHashMap<>();
  // Allocate a ticket in bridge call order, before work can be reordered by the pool.
  final Map<String, Integer> hostTickets = new HashMap<>();
  volatile boolean closed;
  private final TerminalWindow terminalWindow = new TerminalWindow(this);
  int picker;
  JSONObject pending;
  private Intent pendingAgentTap;
  private boolean pageReady;
  private int tapSerial;
  static final String ROOT = "https://heeler.invalid/";

  @Override
  public void onConfigurationChanged(Configuration config) {
    super.onConfigurationChanged(config);
    // Keep the current SSH session, terminal viewport and unsent draft alive.
    if (!closed && web != null) web.evaluateJavascript("window.systemAppearanceChanged?.()", null);
  }

  @Override
  public void onActionModeStarted(ActionMode mode) {
    super.onActionModeStarted(mode);
    terminalWindow.started(mode);
  }

  @Override
  public void onActionModeFinished(ActionMode mode) {
    terminalWindow.finished(mode);
    super.onActionModeFinished(mode);
  }

  @Override
  public void onCreate(Bundle bundle) {
    super.onCreate(bundle);
    web = new WebView(this);
    terminalWindow.attach(web);
    android.content.pm.PackageInfo provider = WebView.getCurrentWebViewPackage();
    if (provider == null || !provider.versionName.matches("([9][2-9]|[1-9][0-9]{2,})[.].*")) {
      new AlertDialog.Builder(this)
        .setMessage("请更新 Android System WebView 或 Chrome 至 92 以上再启动。")
        .setPositiveButton("确定", (d, n) -> finish())
        .show();
      return;
    }
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSaveFormData(false);
    web.setWebViewClient(
      new WebViewClient() {
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
          if (view != web) return true;
          releaseSession();
          if (!isFinishing() && !isDestroyed()) {
            new AlertDialog.Builder(Main.this)
              .setTitle("页面渲染已停止")
              .setMessage("Android System WebView 意外退出，连接已关闭。请检查 WebView 更新后重试。未发送的草稿无法恢复。")
              .setPositiveButton("重新打开", (dialog, n) -> recreate())
              .setNegativeButton("退出", (dialog, n) -> finish())
              .setOnCancelListener(dialog -> finish())
              .show();
          }
          return true;
        }

        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
          return true;
        }

        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
          String url = r.getUrl().toString();
          if (url.startsWith(ROOT)) {
            String file = url.substring(ROOT.length());
            if (file.matches("[a-zA-Z0-9_-]+\\.(js|html|png|css|svg|ttf)")) try {
              String ext = file.substring(file.lastIndexOf('.') + 1);
              String mime = ext.equals("ttf") ? "font/ttf" : ext.equals("svg")
                ? "image/svg+xml"
                : ext.equals("js")
                  ? "application/javascript"
                  : ext.equals("png")
                    ? "image/png"
                    : "text/" + ext;
              return new WebResourceResponse(mime, "UTF-8", getAssets().open(file));
            } catch (IOException ignored) {}
          }
          return new WebResourceResponse("text/plain", "UTF-8", null);
        }
      }
    );
    prefs = getSharedPreferences("hosts", MODE_PRIVATE);
    try {
      KeyStore store = KeyStore.getInstance("AndroidKeyStore");
      store.load(null);
      key = (SecretKey) store.getKey("heeler", null);
      if (key == null) {
        KeyGenerator g = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        g.init(
          new KeyGenParameterSpec.Builder(
            "heeler",
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
          )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        );
        key = g.generateKey();
      }
      if (!prefs.contains("seed")) {
        byte[] seed = new byte[32];
        new SecureRandom().nextBytes(seed);
        save("seed", seed);
      }
      device = new Remote.Device(read("seed"));
    } catch (Exception e) {
      new AlertDialog.Builder(this)
        .setMessage("Android Keystore: " + e.getMessage())
        .setPositiveButton("OK", (d, n) -> finish())
        .show();
      return;
    }
    getSystemService(NotificationManager.class).createNotificationChannel(
      new NotificationChannel("agents", "Agents", NotificationManager.IMPORTANCE_DEFAULT)
    );
    PushService.resumeEnabled(this);
    if (bundle == null && AgentNotification.isTap(getIntent())) pendingAgentTap = getIntent();
    web.addJavascriptInterface(new Bridge(), "Android");
    web.loadUrl(ROOT + "index.html");
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (!closed && AgentNotification.isTap(intent)) {
      pendingAgentTap = intent;
      deliverAgentTap();
    }
  }

  // Cold launch waits for boot and its host inventory. A later tap wins
  // even if the earlier decryption was still running on a worker.
  private void deliverAgentTap() {
    if (closed || !pageReady || pendingAgentTap == null) return;
    Intent tap = pendingAgentTap;
    pendingAgentTap = null;
    int serial = ++tapSerial;
    pool.execute(() -> {
      JSONObject target = AgentNotification.resolve(this, key, tap);
      if (target != null) runOnUiThread(() -> {
        if (!closed && serial == tapSerial) emit("openAgentNotification", target);
      });
    });
  }

  void save(String id, byte[] data) throws Exception {
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.ENCRYPT_MODE, key);
    Base64.Encoder b = Base64.getEncoder();
    if (
      !prefs
        .edit()
        .putString(id, b.encodeToString(c.getIV()) + "." + b.encodeToString(c.doFinal(data)))
        .commit()
    ) throw new IOException("Storage error");
  }

  byte[] read(String id) throws Exception {
    return readStored(prefs, key, id);
  }

  static byte[] readStored(SharedPreferences prefs, SecretKey key, String id) throws Exception {
    String[] v = prefs.getString(id, "").split("\\.");
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.getDecoder().decode(v[0])));
    return c.doFinal(Base64.getDecoder().decode(v[1]));
  }

  JSONObject host(String id) throws Exception {
    return new JSONObject(new String(read("h" + id), UTF_8));
  }

  JSONObject summary(JSONObject h) throws JSONException {
    h.put("hasPassword", !h.optString("password").isEmpty());
    h.remove("password");
    h.remove("seed");
    h.remove("exp");
    h.put("savedSignIn", prefs.contains("k" + h.optString("id")));
    return h;
  }

  void emit(String fn, Object... args) {
    JSONArray a = new JSONArray();
    for (Object x : args) a.put(x);
    String js = "window." + fn + ".apply(null," + a + ")";
    runOnUiThread(() -> {
      if (!closed) web.evaluateJavascript(js, null);
    });
  }

  void fail(int n, Exception e) {
    emit("reply", n, null, e.getMessage() == null ? e.toString() : e.getMessage());
  }

  void disconnect(String id) {
    Remote r = connections.remove(id);
    if (r != null) r.session.disconnect();
  }

  Remote remote(String id) throws IOException {
    Remote r = connections.get(id);
    if (r == null || !r.session.isConnected()) throw new IOException("SSH disconnected");
    return r;
  }

  void requireCurrent(String id, int ticket) throws IOException {
    if (closed || !Objects.equals(hostTickets.get(id), ticket)) throw new IOException("连接已取消");
  }

  final Map<Integer, CompletableFuture<JSONObject>> signIns = new ConcurrentHashMap<>();
  final java.util.concurrent.atomic.AtomicInteger signInSerial = new java.util.concurrent.atomic.AtomicInteger();

  JSONObject savedAnswers(String id) {
    try {
      return prefs.contains("k" + id) ? new JSONObject(new String(read("k" + id), UTF_8)) : new JSONObject();
    } catch (Exception e) {
      return new JSONObject();
    }
  }

  // One sign-in to a Host. A remembered answer is given at most once per
  // sign-in, saved only after the sign-in succeeds and forgotten if it fails.
  // Answers the server hides while typing are never saved.
  final class SignIn implements Remote.Asker {

    final String id, host;
    final JSONObject saved;
    final Set<String> fromSaved = new HashSet<>();
    final JSONObject toSave = new JSONObject();

    SignIn(String id, String host) {
      this.id = id;
      this.host = host;
      saved = savedAnswers(id);
    }

    public String[] ask(String name, String instruction, String[] prompts, boolean[] echo) {
      if (prompts == null || prompts.length == 0) return new String[0];
      boolean visible = true;
      for (boolean e : echo) visible &= e;
      String question = name + "\n" + instruction + "\n" + String.join("\n", prompts);
      JSONArray known = saved.optJSONArray(question);
      if (visible && known != null && known.length() == prompts.length && fromSaved.add(question)) {
        String[] answers = new String[prompts.length];
        for (int i = 0; i < answers.length; i++) answers[i] = known.optString(i);
        return answers;
      }
      int request = signInSerial.incrementAndGet();
      CompletableFuture<JSONObject> reply = new CompletableFuture<>();
      signIns.put(request, reply);
      try {
        if (closed) return null;
        emit("signInPrompt", request, host, name, instruction, new JSONArray(Arrays.asList(prompts)),
          new JSONArray(echo), visible);
        JSONObject answer = reply.get(150, TimeUnit.SECONDS);
        JSONArray values = answer == null ? null : answer.optJSONArray("answers");
        if (values == null || values.length() != prompts.length) return null;
        String[] answers = new String[prompts.length];
        for (int i = 0; i < answers.length; i++) answers[i] = values.optString(i);
        if (visible && answer.optBoolean("remember")) toSave.put(question, values);
        return answers;
      } catch (Exception e) {
        return null;
      } finally {
        signIns.remove(request);
        emit("signInClosed", request);
      }
    }

    void finish(boolean succeeded) {
      try {
        synchronized (signIns) {
          JSONObject current = savedAnswers(id);
          if (succeeded) for (Iterator<String> k = toSave.keys(); k.hasNext(); ) {
            String q = k.next();
            current.put(q, toSave.get(q));
          }
          else for (String q : fromSaved) current.remove(q);
          if (current.length() == 0) prefs.edit().remove("k" + id).commit();
          else save("k" + id, current.toString().getBytes(UTF_8));
        }
      } catch (Exception ignored) {}
    }
  }

  Object connect(JSONObject p, int ticket) throws Exception {
    String id = p.getString("id");
    JSONObject h;
    boolean editing = p.has("addr");
    synchronized (hostTickets) {
      requireCurrent(id, ticket);
      h = editing ? p : host(id);
      if (editing && h.optBoolean("keepPassword")) {
        JSONObject saved = host(id);
        for (String field : new String[] { "addr", "port", "user", "fp", "jump" }) {
          if (!saved.optString(field).equals(h.optString(field))) throw new IOException(
            "连接信息已变动，请重新输入密码"
          );
        }
        h.put("password", saved.getString("password"));
      }
      h.remove("keepPassword");
    }
    // A second factor would ask again on every redial. Keep a live session.
    Remote live = connections.get(id);
    if (!editing && !h.has("seed") && live != null && live.session.isConnected()) {
      try {
        live.exec("true");
        synchronized (hostTickets) {
          requireCurrent(id, ticket);
        }
        return summary(h).put("home", live.home).put("socket", live.socket);
      } catch (IOException e) {
        if ("连接已取消".equals(e.getMessage())) throw e;
      } catch (Exception e) {
        // A dead transport falls through to a fresh connection.
      }
    }
    String jump = h.optString("jump");
    if (jump.equals(id)) throw new IOException("Invalid jump host");
    if (h.has("seed")) {
      if (
        h.getLong("exp") <= System.currentTimeMillis() / 1000 || h.optString("fp").isEmpty()
      ) throw new IOException("Invalid or expired QR");
      h.put("hasPassword", !h.optString("password").isEmpty());
      h.remove("password");
      Remote boot = new Remote(h, new Remote.Device(Base64.getUrlDecoder().decode(h.getString("seed"))),
        new SignIn(id, h.optString("name", h.optString("addr"))));
      if (!jump.isEmpty()) boot.session.setProxy(new Jump(remote(jump).session));
      try {
        if (!boot.connect()) throw new IOException("Missing fingerprint");
        synchronized (hostTickets) {
          requireCurrent(id, ticket);
        }
        boot.enroll(device);
      } finally {
        boot.session.disconnect();
      }
      h.remove("seed");
      h.remove("exp");
    }
    SignIn signIn = new SignIn(id, h.optString("name", h.optString("addr")));
    Remote r = new Remote(h, device, signIn);
    try {
      if (!jump.isEmpty()) r.session.setProxy(new Jump(remote(jump).session));
      try {
        if (!r.connect()) return new JSONObject().put("verify", r.pin.found);
      } catch (Exception e) {
        if (String.valueOf(e.getMessage()).startsWith("Auth fail")) signIn.finish(false);
        throw e;
      }
      signIn.finish(true);
      r.init(h.optString("sock"));
      Remote previous;
      synchronized (hostTickets) {
        requireCurrent(id, ticket);
        if (editing) {
          if (prefs.contains("h" + id)) {
            JSONObject before = host(id);
            for (String field : new String[]{"addr","port","user","fp","sock","herdr","jump"}) {
              if (before.optString(field).equals(h.optString(field))) continue;
              PushService.invalidate(this, id, true);
              break;
            }
          }
          save("h" + id, h.toString().getBytes(UTF_8));
        }
        previous = connections.put(id, r);
      }
      if (previous != null) previous.session.disconnect();
      return summary(h).put("home", r.home).put("socket", r.socket);
    } finally {
      if (connections.get(id) != r) r.session.disconnect();
    }
  }

  Object action(String op, JSONObject p, int ticket) throws Exception {
    String id = p.optString("id"),
      t = p.optString("tid");
    switch (op) {
      case "licenses":
        try (
          BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("NOTICE.txt"), UTF_8))
        ) {
          StringBuilder sb = new StringBuilder();
          String line;
          while ((line = r.readLine()) != null) sb.append(line).append((char) 10);
          return sb.toString();
        }
      case "list":
        JSONArray a = new JSONArray();
        for (String k : prefs.getAll().keySet()) if (k.startsWith("h")) a.put(summary(host(k.substring(1))));
        return new JSONObject().put("hosts", a).put("pub", device.line());
      case "connect":
        return connect(p, ticket);
      case "pushSubscribe":
        return PushService.subscribe(this, id);
      case "pushUnsubscribe":
        return PushService.unsubscribe(this, id);
      case "pushPause":
        PushService.invalidate(this, id, false);
        return true;
      case "pushAcknowledge":
        return PushService.acknowledge(this, id, p.getString("receipt"));
      case "delete":
      case "disconnect":
        Remote previous;
        synchronized (hostTickets) {
          requireCurrent(id, ticket);
          PushService.invalidate(this, id, "delete".equals(op));
          if (
            "delete".equals(op) &&
            !prefs
              .edit()
              .remove("h" + id)
              .remove("k" + id)
              .commit()
          ) throw new IOException("删除失败");
          previous = connections.remove(id);
        }
        if (previous != null) previous.session.disconnect();
        if ("delete".equals(op)) UsageWidget.clear(this);
        return true;
      case "pinUsageWidget":
        return UsageWidget.pin(this);
      case "clearUsageWidget":
        UsageWidget.clear(this);
        return true;
      case "usageWidget":
        if (!connections.containsKey(id)) return false;
        return UsageWidget.publish(this, p);
      case "coreRpc":
        return remote(id).requestRpc(
          p.getString("socket"),
          p.getString("method"),
          p.getJSONObject("params"),
          true
        );
      case "rpc":
        return remote(id).rpc(p.getString("method"), p.getJSONObject("params"));
      case "exec":
        return remote(id).exec(p.getString("cmd"));
      case "open":
        Remote.Terminal term = new Remote.Terminal(
          remote(id),
          p.getString("cmd"),
          p.getInt("cols"),
          p.getInt("rows")
        );
        if (closed) {
          term.ch.disconnect();
          throw new IOException("Closed");
        }
        terminals.put(t, term);
        pool.execute(() -> {
          String reason = "Disconnected";
          try {
            Semaphore slots = new Semaphore(8);
            term.run(NativePty::encode, data -> {
              if (closed || terminals.get(t) != term) return;
              try {
                if (!slots.tryAcquire(30, TimeUnit.SECONDS)) throw new IllegalStateException("终端输出超时");
              } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new CancellationException();
              }
              runOnUiThread(() -> {
                if (closed || terminals.get(t) != term) {
                  slots.release();
                  return;
                }
                web.evaluateJavascript(
                  "window.stream(" + JSONObject.quote(t) + "," + JSONObject.quote(data) + ")",
                  ignored -> slots.release()
                );
              });
            });
            slots.tryAcquire(8, 10, TimeUnit.SECONDS);
          } catch (Exception e) {
            reason = e.toString();
          } finally {
            terminals.remove(t);
            emit("ended", t, reason);
          }
        });
        return true;
      case "close":
        Remote.Terminal old = terminals.remove(t);
        if (old != null) old.ch.disconnect();
        return true;
      case "input":
      case "resize":
        Remote.Terminal active = terminals.get(t);
        if (active == null) throw new IOException("终端已关闭");
        {
          if (op.equals("input")) active.send(p.getString("text"));
          else active.ch.setPtySize(p.getInt("cols"), p.getInt("rows"), 0, 0);
        }
        return true;
      case "clipboard":
        ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
        if (clip == null || clip.getItemCount() == 0) return "";
        CharSequence plain = clip.getItemAt(0).getText();
        if (plain == null) return "";
        if (plain.length() > 65536) throw new IOException("剪贴板文本过长");
        return plain.toString();
      case "copy":
        getSystemService(ClipboardManager.class).setPrimaryClip(
          ClipData.newPlainText("Heeler", p.getString("text"))
        );
        return true;
      case "link":
        Uri link = Uri.parse(p.getString("url"));
        if ("https".equals(link.getScheme()) && "github.com".equals(link.getHost())) startActivity(
          new Intent(Intent.ACTION_VIEW, link)
        );
        return true;
      case "language":
        startActivity(new Intent(android.provider.Settings.ACTION_LOCALE_SETTINGS));
        return true;
      case "notificationSettings":
        startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
        return true;
      case "agentStatus":
        synchronized (hostTickets) {
          if (!closed) AgentStatus.update(this, p);
        }
        return true;
      case "notify":
        if ("herdr".equals(p.optString("backend")) &&
            PushService.covers(this, p.optString("host"))) return false;
        getSystemService(NotificationManager.class).notify(
          id.hashCode(),
          new Notification.Builder(this, "agents")
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle("Heeler")
            .setContentText(p.getString("text"))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(AgentNotification.open(this, key, p, null))
            .build()
        );
        return true;
      case "signInAnswer": {
        CompletableFuture<JSONObject> reply = signIns.get(p.getInt("request"));
        return reply != null && reply.complete(p.has("answers") ? p : null);
      }
      case "signInForget":
        synchronized (signIns) {
          return prefs.edit().remove("k" + id).commit();
        }
      case "exit":
        runOnUiThread(() -> finish());
        return true;
      default:
        throw new IOException("Unknown action");
    }
  }

  Scanner scanner;
  int cameraRequest;
  private int notificationRequest;

  private void requestNotifications(int id) {
    if (closed) return;
    if (notificationRequest != 0) {
      emit("reply", id, null, "请先完成通知授权");
      return;
    }
    if (android.os.Build.VERSION.SDK_INT < 33 ||
        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
          android.content.pm.PackageManager.PERMISSION_GRANTED) {
      emit("reply", id, getSystemService(NotificationManager.class).areNotificationsEnabled(), null);
      return;
    }
    notificationRequest = id;
    try {
      requestPermissions(new String[] { android.Manifest.permission.POST_NOTIFICATIONS }, 5);
    } catch (RuntimeException e) {
      notificationRequest = 0;
      fail(id, e);
    }
  }

  void startScan(int n) {
    if (checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      cameraRequest = n;
      requestPermissions(new String[] { android.Manifest.permission.CAMERA }, 6);
    } else {
      scanner = new Scanner(this, pool, code -> emit("reply", n, code, null));
      scanner.show();
    }
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    super.onRequestPermissionsResult(code, names, results);
    if (code == 5 && notificationRequest != 0) {
      int id = notificationRequest;
      notificationRequest = 0;
      boolean granted = results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
      emit("reply", id, granted && getSystemService(NotificationManager.class).areNotificationsEnabled(), null);
    }
    if (code == 6) {
      if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) startScan(cameraRequest);
      else emit("reply", cameraRequest, null, "未开启相机权限，请从相册导入");
    }
  }

  public final class Bridge {

    @JavascriptInterface
    public void agentNotificationsReady() {
      runOnUiThread(() -> {
        pageReady = true;
        deliverAgentTap();
      });
    }

    @JavascriptInterface
    public String pushGap(String id) {
      return PushService.gapReceipt(Main.this, id);
    }

    @JavascriptInterface
    public String pushState(String id) {
      return PushService.state(Main.this, id);
    }

    @JavascriptInterface
    public boolean notificationsAllowed(boolean summary) {
      NotificationManager manager = getSystemService(NotificationManager.class);
      NotificationChannel channel = manager.getNotificationChannel(summary ? "activity" : "agents");
      return manager.areNotificationsEnabled() &&
        (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    @JavascriptInterface
    public boolean systemLight() {
      return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
        != Configuration.UI_MODE_NIGHT_YES;
    }

    @JavascriptInterface
    public void systemBars(String hex) {
      if (closed || hex == null || !hex.matches("#[A-Fa-f0-9]{6}")) return;
      int background = Color.parseColor(hex);
      runOnUiThread(() -> {
        if (!closed && web != null) terminalWindow.applySurface(background);
      });
    }

    @JavascriptInterface
    public void call(int n, String op, String json) {
      if (closed) return;
      if (op.equals("keyTap")) {
        runOnUiThread(() -> {
          if (!closed && web != null) web.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
        });
        return;
      }
      if (op.equals("permission")) {
        runOnUiThread(() -> requestNotifications(n));
        return;
      }
      if (op.equals("scan")) {
        runOnUiThread(() -> startScan(n));
        return;
      }
      if (op.equals("upload") || op.equals("qr") || op.equals("speech")) {
        runOnUiThread(() -> {
          try {
            if (picker != 0) throw new IOException("Busy");
            pending = new JSONObject(json);
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType(op.equals("qr") ? "image/*" : "*/*");
            if (op.equals("speech")) i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(
              RecognizerIntent.EXTRA_LANGUAGE_MODEL,
              RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            );
            startActivityForResult(i, op.equals("speech") ? 3 : op.equals("qr") ? 2 : 1);
            picker = n;
          } catch (Exception e) {
            fail(n, e);
          }
        });
        return;
      }
      JSONObject request;
      try {
        request = new JSONObject(json);
        if (Arrays.asList("connect", "delete", "disconnect").contains(op)) {
          synchronized (hostTickets) {
            if (closed) return;
            hostTickets.put(request.getString("id"), n);
          }
        }
      } catch (Exception e) {
        fail(n, e);
        return;
      }
      ExecutorService service = Arrays.asList("input", "resize", "close", "open", "agentStatus").contains(op) ? keys : pool;
      try {
        service.execute(() -> {
          try {
            emit("reply", n, action(op, request, n), null);
          } catch (Exception e) {
            fail(n, e);
          }
        });
      } catch (RejectedExecutionException e) {
        if (!closed) fail(n, e);
      }
    }
  }

  @Override
  protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    int n = picker;
    picker = 0;
    JSONObject p = pending;
    pending = null;
    if (n == 0 || p == null || closed) return;
    if (result != RESULT_OK || data == null) {
      emit("reply", n, "", null);
      return;
    }
    pool.execute(() -> {
      try {
        if (code == 3) {
          List<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
          emit("reply", n, results == null || results.isEmpty() ? "" : results.get(0), null);
          return;
        }
        Uri uri = data.getData();
        if (!"content".equals(uri.getScheme())) throw new IOException("Invalid URI");
        ContentResolver resolver = getContentResolver();
        if (code == 2) {
          ImageDecoder.Source src = ImageDecoder.createSource(resolver, uri);
          Bitmap b = ImageDecoder.decodeBitmap(src, (d, info, s) -> {
            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            d.setTargetSampleSize(1 + Math.max(info.getSize().getWidth(), info.getSize().getHeight()) / 2400);
          });
          int w = b.getWidth(),
            h = b.getHeight();
          int[] pixels = new int[w * h];
          b.getPixels(pixels, 0, w, 0, 0, w, h);
          BinaryBitmap img = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(w, h, pixels)));
          emit(
            "reply",
            n,
            new com.google.zxing.qrcode.QRCodeReader()
              .decode(img, Collections.singletonMap(DecodeHintType.TRY_HARDER, true))
              .getText(),
            null
          );
        } else {
          String file = "attachment";
          try (
            android.database.Cursor c = resolver.query(
              uri,
              new String[] { OpenableColumns.DISPLAY_NAME },
              null,
              null,
              null
            )
          ) {
            if (c != null && c.moveToFirst()) file = c.getString(0);
          }
          try (InputStream in = resolver.openInputStream(uri)) {
            emit("reply", n, remote(p.getString("id")).upload(in, file), null);
          }
        }
      } catch (Exception e) {
        fail(n, e);
      }
    });
  }

  @Override
  public void onBackPressed() {
    emit("back");
  }

  @Override
  protected void onPause() {
    if (scanner != null && scanner.isShowing()) scanner.finish("");
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    releaseSession();
    super.onDestroy();
  }

  private void releaseSession() {
    synchronized (hostTickets) {
      if (closed) return;
      closed = true;
      hostTickets.clear();
    }
    AgentStatus.update(this, null);
    if (scanner != null) scanner.finish("");
    signIns.values().forEach(reply -> reply.complete(null));
    pool.execute(() -> connections.keySet().forEach(this::disconnect));
    pool.shutdown();
    keys.shutdown();
    if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
    web.destroy();
    web = null;
  }
}
