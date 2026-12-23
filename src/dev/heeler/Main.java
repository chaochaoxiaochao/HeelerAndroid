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
  final HostConnectionManager<Remote> hostManager = new HostConnectionManager<>(
    new HostSessionRuntime<Remote>() {
      @Override
      public DialOutcome<Remote> dial(String hostId, CancelSink registerCancel) throws Exception {
        JSONObject h = host(hostId);
        String jump = h.optString("jump");
        if (jump.equals(hostId)) throw new IOException("Invalid jump host");
        SignIn signIn = new SignIn(hostId, h.optString("name", h.optString("addr")));
        Remote r = new Remote(h, device, signIn);
        registerCancel.register(r::cancel);
        if (!jump.isEmpty()) r.setJump(new Jump(remote(jump).session));
        try {
          if (!r.connect()) throw new IOException("Host key verification required");
        } catch (Exception e) {
          if (String.valueOf(e.getMessage()).startsWith("Auth fail")) signIn.finish(false);
          r.cancel();
          throw e;
        }
        signIn.finish(true);
        try {
          r.init(h.optString("sock"));
        } catch (Exception e) {
          r.cancel();
          throw e;
        }
        return new DialOutcome<>(r, r.home, r.socket);
      }

      @Override
      public boolean probe(Remote session) {
        return session.probe();
      }

      @Override
      public boolean isAlive(Remote session) {
        return session.session.isConnected();
      }

      @Override
      public void disconnect(Remote session) {
        session.cancel();
      }

      @Override
      public String jumpHostId(String hostId) {
        try {
          return prefs.contains("h" + hostId) ? host(hostId).optString("jump") : "";
        } catch (Exception e) {
          return "";
        }
      }

      @Override
      public void onStateChanged(String hostId, HostSessionStateMachine.Snapshot snapshot) {
        try {
          emit(
            "hostState",
            new JSONObject()
              .put("id", hostId)
              .put("phase", snapshot.getPhase())
              .put("connGen", snapshot.getConnGen())
              .put("attempt", snapshot.getAttempt())
              .put("wasOnline", snapshot.getWasOnline())
              .put("home", snapshot.getHome())
              .put("socket", snapshot.getSocket())
              .put("error", snapshot.getError())
          );
        } catch (JSONException ignored) {}
      }
    }
  );
  final Map<String, Remote.Terminal> terminals = new ConcurrentHashMap<>();
  // Allocate a ticket in bridge call order, before work can be reordered by the pool.
  final Map<String, Integer> hostTickets = new HashMap<>();
  volatile boolean closed;
  private final TerminalWindow terminalWindow = new TerminalWindow(this);
  int picker;
  JSONObject pending;
  int cameraPhotoRequest;
  JSONObject cameraPhotoPending;
  Uri cameraPhotoUri;
  final Map<String, Attachment> attachments = new ConcurrentHashMap<>();
  final ExecutorService uploads = Executors.newSingleThreadExecutor();

  static final class Attachment {

    final String host, name;
    final Uri uri;
    final long size;
    volatile boolean cancelled;

    Attachment(String host, Uri uri, String name, long size) {
      this.host = host;
      this.uri = uri;
      this.name = name;
      this.size = size;
    }
  }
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
    watchNetwork();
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

  Remote remote(String id) throws IOException {
    Remote r = hostManager.activeSession(id);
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

  Object connect(JSONObject h, int ticket) throws Exception {
    String id = h.getString("id");
    synchronized (hostTickets) {
      requireCurrent(id, ticket);
      if (h.optBoolean("keepPassword")) {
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
    // Synchronous add / edit / pair flow (needs verify prompt and atomic save).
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
      if (!jump.isEmpty()) boot.setJump(new Jump(remote(jump).session));
      try {
        if (!boot.connect()) throw new IOException("Missing fingerprint");
        synchronized (hostTickets) {
          requireCurrent(id, ticket);
        }
        boot.enroll(device);
      } finally {
        boot.cancel();
      }
      h.remove("seed");
      h.remove("exp");
    }
    SignIn signIn = new SignIn(id, h.optString("name", h.optString("addr")));
    Remote r = new Remote(h, device, signIn);
    try {
      if (!jump.isEmpty()) r.setJump(new Jump(remote(jump).session));
      try {
        if (!r.connect()) return new JSONObject().put("verify", r.pin.found);
      } catch (Exception e) {
        if (String.valueOf(e.getMessage()).startsWith("Auth fail")) signIn.finish(false);
        throw e;
      }
      signIn.finish(true);
      r.init(h.optString("sock"));
      synchronized (hostTickets) {
        requireCurrent(id, ticket);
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
      hostManager.adoptConnected(id, r, r.home, r.socket);
      return summary(h).put("home", r.home).put("socket", r.socket);
    } finally {
      if (hostManager.activeSession(id) != r) r.cancel();
    }
  }

  Object action(String op, JSONObject p, int ticket) throws Exception {
    String id = p.optString("id"),
      t = p.optString("tid");
    switch (op) {
      case "uploadCancel": {
        Attachment a = attachments.remove(p.getString("token"));
        if (a != null) a.cancelled = true;
        return true;
      }
      case "uploadRetry": {
        String token = p.getString("token");
        Attachment a = attachments.get(token);
        if (a == null) throw new IOException("The attachment is no longer available");
        startUpload(token, a);
        return true;
      }
      case "uploadPreview": {
        Attachment a = attachments.get(p.getString("token"));
        if (a == null) throw new IOException("The attachment is no longer available");
        ImageDecoder.Source src = ImageDecoder.createSource(getContentResolver(), a.uri);
        Bitmap b = ImageDecoder.decodeBitmap(src, (d, info, s) -> {
          d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
          int max = Math.max(info.getSize().getWidth(), info.getSize().getHeight());
          if (max > 1280) d.setTargetSampleSize(1 + max / 1280);
        });
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 88, out);
        return "data:image/jpeg;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP);
      }
      case "licenses":
        return readLicenses();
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
      case "connected":
        return hostManager.isConnected(id, p.optBoolean("probe"));
      case "delete":
      case "disconnect":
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
        }
        if ("delete".equals(op)) {
          hostManager.delete(id);
          UsageWidget.clear(this);
        } else {
          hostManager.pause(id);
        }
        return true;
      case "pinUsageWidget":
        return UsageWidget.pin(this);
      case "clearUsageWidget":
        UsageWidget.clear(this);
        return true;
      case "usageWidget":
        if (hostManager.activeSession(id) == null) return false;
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
        Remote owner = remote(id);
        Remote.Terminal term = new Remote.Terminal(
          owner,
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
                // A frozen or hidden WebView stops taking output. Hold the
                // channel back instead of closing it.
                while (!slots.tryAcquire(5, TimeUnit.SECONDS)) {
                  if (closed || terminals.get(t) != term) return;
                }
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
            boolean sessionLost = !owner.session.isConnected() || hostManager.activeSession(id) != owner;
            if (sessionLost) hostManager.reportTransportLost(id, owner, reason);
            terminals.remove(t, term);
            emit("ended", t, reason, sessionLost);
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
        // Finishing destroys the activity and closes every SSH session. Leave
        // like Home does, so returning finds the same connections.
        runOnUiThread(() -> moveTaskToBack(true));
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

  void startCameraPhoto(int n, JSONObject req) {
    if (checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      cameraPhotoRequest = n;
      cameraPhotoPending = req;
      requestPermissions(new String[] { android.Manifest.permission.CAMERA }, 7);
      return;
    }
    try {
      if (picker != 0) throw new IOException("Busy");
      ContentValues values = new ContentValues();
      values.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, "IMG_" + System.currentTimeMillis() + ".jpg");
      values.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
      if (android.os.Build.VERSION.SDK_INT >= 29) {
        values.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/Heeler");
      }
      Uri uri = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
      if (uri == null) throw new IOException("无法创建照片文件");
      cameraPhotoUri = uri;
      pending = req;
      Intent i = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
        .putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri)
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
      startActivityForResult(i, 4);
      picker = n;
    } catch (Exception e) {
      if (cameraPhotoUri != null) {
        try { getContentResolver().delete(cameraPhotoUri, null, null); } catch (Exception ignored) {}
        cameraPhotoUri = null;
      }
      pending = null;
      fail(n, e);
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
    if (code == 7 && cameraPhotoRequest != 0) {
      int id = cameraPhotoRequest;
      JSONObject req = cameraPhotoPending;
      cameraPhotoRequest = 0;
      cameraPhotoPending = null;
      if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) startCameraPhoto(id, req);
      else emit("reply", id, null, "未开启相机权限");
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
    public boolean hasNativeHostManager() {
      return true;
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
      if (op.equals("camera")) {
        runOnUiThread(() -> {
          try {
            startCameraPhoto(n, new JSONObject(json));
          } catch (Exception e) {
            fail(n, e);
          }
        });
        return;
      }
      if (op.equals("upload") || op.equals("photos") || op.equals("qr") || op.equals("speech")) {
        runOnUiThread(() -> {
          try {
            if (picker != 0) throw new IOException("Busy");
            pending = new JSONObject(json);
            Intent i;
            if (op.equals("speech")) {
              i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
              );
            } else if (op.equals("photos") && android.os.Build.VERSION.SDK_INT >= 33) {
              i = new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES)
                .putExtra(android.provider.MediaStore.EXTRA_PICK_IMAGES_MAX, android.provider.MediaStore.getPickImagesMaxLimit());
            } else if (op.equals("photos")) {
              i = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/*", "video/*" })
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            } else {
              i = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(op.equals("qr") ? "image/*" : "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, op.equals("upload"));
            }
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
        if (op.equals("connect") && !request.has("addr")) {
          String hostId = request.getString("id");
          synchronized (hostTickets) {
            if (closed) return;
            hostTickets.put(hostId, n);
          }
          boolean force = request.optBoolean("force");
          hostManager.connect(hostId, force).thenAccept(snap -> {
            if (closed) return;
            if ("connected".equals(snap.getPhase())) {
              try {
                emit("reply", n, summary(host(hostId)).put("home", snap.getHome()).put("socket", snap.getSocket()), null);
              } catch (Exception e) {
                fail(n, e);
              }
            } else {
              String msg = snap.getError().isEmpty() ? "连接已取消" : snap.getError();
              fail(n, new IOException(msg));
            }
          });
          return;
        }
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
    Uri captured = code == 4 ? cameraPhotoUri : null;
    if (code == 4) cameraPhotoUri = null;
    if (n == 0 || p == null || closed) {
      if (captured != null) try { getContentResolver().delete(captured, null, null); } catch (Exception ignored) {}
      return;
    }
    if (result != RESULT_OK || (code != 4 && data == null)) {
      if (captured != null) try { getContentResolver().delete(captured, null, null); } catch (Exception ignored) {}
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
        Uri uri = code == 4 ? captured : data.getData();
        if (code == 2 && (uri == null || !"content".equals(uri.getScheme()))) throw new IOException("Invalid URI");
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
          List<Uri> uris = new ArrayList<>();
          ClipData clip = code == 4 || data == null ? null : data.getClipData();
          if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
          else if (uri != null) uris.add(uri);
          JSONArray items = new JSONArray();
          for (Uri u : uris) {
            if (u == null || !"content".equals(u.getScheme())) continue;
            items.put(describe(resolver, u, p.getString("id")));
          }
          emit("reply", n, items, null);
          for (int i = 0; i < items.length(); i++) {
            String token = items.getJSONObject(i).getString("token");
            startUpload(token, attachments.get(token));
          }
        }
      } catch (Exception e) {
        fail(n, e);
      }
    });
  }

  JSONObject describe(ContentResolver resolver, Uri uri, String host) throws Exception {
    String name = "attachment";
    long size = -1;
    try (
      android.database.Cursor c = resolver.query(
        uri,
        new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE },
        null,
        null,
        null
      )
    ) {
      if (c != null && c.moveToFirst()) {
        if (!c.isNull(0)) name = c.getString(0);
        if (!c.isNull(1)) size = c.getLong(1);
      }
    }
    String mime = resolver.getType(uri);
    String token = UUID.randomUUID().toString();
    attachments.put(token, new Attachment(host, uri, name, size));
    JSONObject o = new JSONObject().put("token", token).put("name", name).put("size", size).put("mime", mime == null ? "" : mime);
    if (mime != null && (mime.startsWith("image/") || mime.startsWith("video/"))) {
      try {
        Bitmap thumb = null;
        if (android.os.Build.VERSION.SDK_INT >= 29) {
          try {
            thumb = resolver.loadThumbnail(uri, new android.util.Size(96, 96), null);
          } catch (Throwable ignored) {}
        }
        if (thumb == null && mime.startsWith("image/")) {
          ImageDecoder.Source src = ImageDecoder.createSource(resolver, uri);
          thumb = ImageDecoder.decodeBitmap(src, (d, info, s) -> {
            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            int max = Math.max(info.getSize().getWidth(), info.getSize().getHeight());
            if (max > 192) d.setTargetSampleSize(1 + max / 192);
          });
        }
        if (thumb != null) {
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          thumb.compress(Bitmap.CompressFormat.JPEG, 80, out);
          o.put("thumb", "data:image/jpeg;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP));
        }
      } catch (Throwable ignored) {}
      if (mime.startsWith("image/")) {
        try (InputStream in = resolver.openInputStream(uri)) {
          BitmapFactory.Options bounds = new BitmapFactory.Options();
          bounds.inJustDecodeBounds = true;
          BitmapFactory.decodeStream(in, null, bounds);
          if (bounds.outWidth > 0) o.put("width", bounds.outWidth).put("height", bounds.outHeight);
        } catch (Exception ignored) {}
      }
    }
    return o;
  }

  void startUpload(String token, Attachment a) {
    if (a == null) return;
    a.cancelled = false;
    uploads.execute(() -> {
      if (a.cancelled || closed) return;
      try (InputStream in = getContentResolver().openInputStream(a.uri)) {
        long[] last = { 0 };
        String path = remote(a.host).upload(
          in,
          a.name,
          sent -> {
            long now = System.currentTimeMillis();
            if (a.size > 0 && now - last[0] >= 120) {
              last[0] = now;
              emit("uploadEvent", token, new JSONObject().put("progress", Math.min(1.0, (double) sent / a.size)));
            }
          },
          () -> a.cancelled || closed
        );
        if (!a.cancelled) emit("uploadEvent", token, new JSONObject().put("path", path));
      } catch (Exception e) {
        if (a.cancelled) return;
        try {
          emit("uploadEvent", token, new JSONObject().put("error", e.getMessage() == null ? e.toString() : e.getMessage()));
        } catch (JSONException ignored) {}
      }
    });
  }

  @Override
  public void onBackPressed() {
    emit("back");
  }

  @Override
  protected void onStart() {
    super.onStart();
    if (!closed) hostManager.onForeground();
  }

  @Override
  protected void onPause() {
    if (scanner != null && scanner.isShowing()) scanner.finish("");
    super.onPause();
  }

  @Override
  protected void onStop() {
    if (!closed) hostManager.onBackground();
    super.onStop();
  }

  @Override
  protected void onDestroy() {
    releaseSession();
    super.onDestroy();
  }

  private String networkPath;
  private android.net.ConnectivityManager.NetworkCallback networkWatch;

  // A VPN keeps its own network while Wi-Fi and cellular swap beneath it, so
  // compare the transports too, not only the default network.
  private void watchNetwork() {
    networkWatch = new android.net.ConnectivityManager.NetworkCallback() {
      @Override
      public void onCapabilitiesChanged(android.net.Network network, android.net.NetworkCapabilities c) {
        String path = network + ":" + c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) +
          c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR);
        boolean changed = networkPath != null && !networkPath.equals(path);
        networkPath = path;
        if (changed && !closed) hostManager.onNetworkChanged();
      }

      @Override
      public void onLost(android.net.Network network) {
        if (networkPath != null) {
          networkPath = "";
          if (!closed) hostManager.onNetworkChanged();
        }
      }
    };
    getSystemService(android.net.ConnectivityManager.class).registerDefaultNetworkCallback(networkWatch);
  }

  private String readAsset(String name) throws IOException {
    try (BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open(name), UTF_8))) {
      StringBuilder sb = new StringBuilder();
      String line;
      while ((line = r.readLine()) != null) sb.append(line).append('\n');
      return sb.toString().trim();
    }
  }

  private String readLicenses() throws IOException {
    String[][] sections = {
      { null, "NOTICE.txt" },
      { "Apache License 2.0", "LICENSE.txt" },
      { "Third-Party Licenses", "THIRD_PARTY_LICENSES.txt" },
      { "JetBrains Mono (SIL OFL 1.1)", "JetBrainsMono-OFL-1.1.txt" },
      { "IBM Plex Mono (SIL OFL 1.1)", "IBMPlexMono-OFL-1.1.txt" },
    };
    StringBuilder sb = new StringBuilder();
    for (String[] section : sections) {
      if (sb.length() > 0) sb.append("\n\n");
      if (section[0] != null) sb.append("====================\n").append(section[0]).append("\n====================\n\n");
      sb.append(readAsset(section[1]));
    }
    return sb.append('\n').toString();
  }

  private void releaseSession() {
    synchronized (hostTickets) {
      if (closed) return;
      closed = true;
      hostTickets.clear();
    }
    if (networkWatch != null) getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(networkWatch);
    AgentStatus.update(this, null);
    if (scanner != null) scanner.finish("");
    signIns.values().forEach(reply -> reply.complete(null));
    hostManager.shutdown();
    pool.shutdown();
    keys.shutdown();
    if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
    web.destroy();
    web = null;
  }
}
