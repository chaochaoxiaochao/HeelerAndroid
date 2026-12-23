package dev.heeler;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.jcraft.jsch.*;
import java.io.*;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters;
import org.bouncycastle.crypto.signers.Ed25519Signer;
import org.json.*;

final class Remote {

  static final ScheduledExecutorService deadlines = Executors.newScheduledThreadPool(2);
  static final String PATH =
    "export PATH=\"$PATH:$HOME/.local/bin:$HOME/.cargo/bin:$HOME/.local/share/mise/shims:$HOME/.local/share/pi-node/current/bin:$HOME/.volta/bin:$HOME/.asdf/shims:$HOME/.nodenv/shims:$HOME/.local/share/fnm/aliases/default/bin:$HOME/.fnm/aliases/default/bin:/opt/homebrew/bin:/usr/local/bin\"; ";

  static {
    JSch.setConfig("ssh-ed25519", "com.jcraft.jsch.bc.SignatureEd25519");
    JSch.setConfig("xdh", "com.jcraft.jsch.bc.XDH");
    JSch.setConfig("keypairgen.eddsa", "com.jcraft.jsch.bc.KeyPairGenEdDSA");
    JSch.setConfig("keypairgen_fromprivate.eddsa", "com.jcraft.jsch.bc.KeyPairGenEdDSA");
  }

  static String fingerprint(byte[] key) {
    try {
      return (
        "SHA256:" +
        Base64.getEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(key))
      );
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  static final class Device implements Identity {

    final Ed25519PrivateKeyParameters key;

    Device(byte[] seed) {
      if (seed.length != 32) throw new IllegalArgumentException("Invalid Ed25519 seed");
      key = new Ed25519PrivateKeyParameters(seed, 0);
    }

    byte[] frame(byte[] data) {
      byte[] type = getAlgName().getBytes(UTF_8);
      return ByteBuffer.allocate(8 + type.length + data.length)
        .putInt(type.length)
        .put(type)
        .putInt(data.length)
        .put(data)
        .array();
    }

    public String line() {
      return getAlgName() + " " + Base64.getEncoder().encodeToString(getPublicKeyBlob()) + " Heeler-Android";
    }

    public String getName() {
      return "Heeler";
    }

    public String getAlgName() {
      return "ssh-ed25519";
    }

    public boolean isEncrypted() {
      return false;
    }

    public boolean setPassphrase(byte[] p) {
      return true;
    }

    public void clear() {}

    public byte[] getPublicKeyBlob() {
      return frame(key.generatePublicKey().getEncoded());
    }

    public byte[] getSignature(byte[] data) {
      Ed25519Signer signer = new Ed25519Signer();
      signer.init(true, key);
      signer.update(data, 0, data.length);
      return frame(signer.generateSignature());
    }
  }

  // Return the server fingerprint before authenticating an unrecognised host.
  static final class Pin implements HostKeyRepository {

    final String expected;
    volatile String found;

    Pin(String fp) {
      expected = fp;
    }

    public int check(String host, byte[] key) {
      found = fingerprint(key);
      return found.equals(expected) ? OK : NOT_INCLUDED;
    }

    public void add(HostKey key, UserInfo ui) {}

    public void remove(String host, String type) {}

    public void remove(String host, String type, byte[] key) {}

    public HostKey[] getHostKey() {
      return new HostKey[0];
    }

    public HostKey[] getHostKey(String host, String type) {
      return getHostKey();
    }

    public String getKnownHostsRepositoryID() {
      return "Heeler";
    }
  }

  /** Answers one keyboard-interactive round, or returns null to cancel the sign-in. */
  interface Asker {
    String[] ask(String name, String instruction, String[] prompts, boolean[] echo);
  }

  static final class Prompter implements UserInfo, UIKeyboardInteractive {

    final Asker asker;

    Prompter(Asker asker) {
      this.asker = asker;
    }

    public String[] promptKeyboardInteractive(
      String destination,
      String name,
      String instruction,
      String[] prompt,
      boolean[] echo
    ) {
      return asker.ask(name, instruction, prompt, echo);
    }

    public String getPassphrase() {
      return null;
    }

    public String getPassword() {
      return null;
    }

    public boolean promptPassword(String message) {
      return false;
    }

    public boolean promptPassphrase(String message) {
      return false;
    }

    public boolean promptYesNo(String message) {
      return false;
    }

    public void showMessage(String message) {}
  }

  /**
   * JSch's Session.disconnect() is a no-op while isConnected is still false
   * (during TCP connect or preauth handshake). Tracking the raw Socket lets
   * cancel() unblock a stuck dial immediately.
   */
  static final class CancellableSocketFactory implements SocketFactory {

    private final int connectTimeoutMs;
    private volatile boolean cancelled;
    private volatile Socket activeSocket;

    CancellableSocketFactory(int connectTimeoutMs) {
      this.connectTimeoutMs = connectTimeoutMs;
    }

    @Override
    public Socket createSocket(String host, int port) throws IOException {
      if (cancelled) throw new IOException("连接已取消");
      Socket s = new Socket();
      activeSocket = s;
      if (cancelled) {
        try { s.close(); } catch (IOException ignored) {}
        throw new IOException("连接已取消");
      }
      try {
        s.connect(new InetSocketAddress(host, port), connectTimeoutMs);
      } catch (IOException e) {
        try { s.close(); } catch (IOException ignored) {}
        throw e;
      }
      if (cancelled) {
        try { s.close(); } catch (IOException ignored) {}
        throw new IOException("连接已取消");
      }
      return s;
    }

    @Override
    public InputStream getInputStream(Socket socket) throws IOException {
      return socket.getInputStream();
    }

    @Override
    public OutputStream getOutputStream(Socket socket) throws IOException {
      return socket.getOutputStream();
    }

    void cancel() {
      cancelled = true;
      Socket s = activeSocket;
      if (s != null) {
        try { s.close(); } catch (IOException ignored) {}
      }
    }
  }

  final Session session;
  final Pin pin;
  private final CancellableSocketFactory sockets = new CancellableSocketFactory(12000);
  private volatile Proxy activeJump;
  String socket, home;

  Remote(JSONObject h, Device device) throws Exception {
    this(h, device, null);
  }

  // Without an asker, as in the background push service, a Host that asks a
  // second sign-in question fails instead of waiting for nobody.
  Remote(JSONObject h, Device device, Asker asker) throws Exception {
    JSch ssh = new JSch();
    pin = new Pin(h.optString("fp"));
    ssh.setHostKeyRepository(pin);
    String password = h.optString("password");
    if (password.isEmpty()) ssh.addIdentity(device, null);
    session = ssh.getSession(h.getString("user"), h.getString("addr"), h.getInt("port"));
    session.setConfig("StrictHostKeyChecking", "yes");
    String first = password.isEmpty() ? "publickey" : "password";
    session.setConfig("PreferredAuthentications", asker == null ? first : first + ",keyboard-interactive");
    if (asker != null) session.setUserInfo(new Prompter(asker));
    session.setConfig(
      "server_host_key",
      "ssh-ed25519,ecdsa-sha2-nistp256,ecdsa-sha2-nistp384,ecdsa-sha2-nistp521,rsa-sha2-512,rsa-sha2-256"
    );
    if (!password.isEmpty()) session.setPassword(password);
    session.setSocketFactory(sockets);
    session.setServerAliveInterval(15000);
    session.setServerAliveCountMax(3);
  }

  void setJump(Proxy jump) {
    activeJump = jump;
    session.setProxy(jump);
  }

  /** Abort an in-flight TCP/preauth dial or disconnect an established session immediately. */
  void cancel() {
    sockets.cancel();
    Proxy jump = activeJump;
    if (jump != null) {
      try { jump.close(); } catch (Exception ignored) {}
    }
    try { session.disconnect(); } catch (Exception ignored) {}
  }

  boolean connect() throws Exception {
    try {
      session.connect(12000);
      return true;
    } catch (Exception e) {
      session.disconnect();
      if (pin.found != null && !pin.found.equals(pin.expected)) {
        if (pin.expected.isEmpty()) return false;
        throw new IOException("SSH host key mismatch! " + pin.found);
      }
      throw e;
    }
  }

  void init(String path) throws Exception {
    home = exec("printf '%s' \"$HOME\"").trim();
    if (!home.startsWith("/")) throw new IOException("Invalid remote HOME");
    socket = path.isEmpty() ? home + "/.config/herdr/herdr.sock" : path;
  }

  String request(Channel ch, byte[] input) throws Exception {
    ScheduledFuture<?> deadline = deadlines.schedule(ch::disconnect, 35, TimeUnit.SECONDS);
    try {
      InputStream in = ch.getInputStream();
      OutputStream out = ch.getOutputStream();
      ByteArrayOutputStream err = new ByteArrayOutputStream();
      if (ch instanceof ChannelExec) ((ChannelExec) ch).setErrStream(
        new OutputStream() {
          public void write(int b) {
            if (err.size() < 2048) err.write(b);
          }
        }
      );
      ch.connect(10000);
      if (input != null) {
        out.write(input);
        out.flush();
      }
      out.close();
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      byte[] buf = new byte[16384];
      int n;
      while ((n = in.read(buf)) != -1) {
        bytes.write(buf, 0, n);
        if (bytes.size() > 8 * 1024 * 1024) throw new IOException("Response exceeds 8 MiB");
        if (ch instanceof ChannelDirectStreamLocal && buf[n - 1] == '\n') break;
      }
      if (ch instanceof ChannelExec) {
        while (!ch.isClosed() && !deadline.isDone()) Thread.sleep(5);
        if (ch.getExitStatus() != 0) throw new IOException(
          err.size() > 0 ? err.toString("UTF-8") : "SSH exit " + ch.getExitStatus()
        );
      }
      if (deadline.isDone()) throw new IOException("SSH timeout");
      return bytes.toString("UTF-8");
    } finally {
      deadline.cancel(false);
      ch.disconnect();
    }
  }

  String exec(String cmd) throws Exception {
    ChannelExec ch = (ChannelExec) session.openChannel("exec");
    ch.setCommand(PATH + cmd);
    return request(ch, null);
  }

  /** Asks the server for a reply and drops the session when none comes in 3 s. */
  boolean probe() {
    if (!session.isConnected()) return false;
    long start = System.nanoTime();
    ChannelExec ch = null;
    try {
      ch = (ChannelExec) session.openChannel("exec");
      ch.setCommand("true");
      ch.connect(3000);
    } catch (Exception e) {
      // A quick refusal, such as a session limit, still came from the server.
      if (System.nanoTime() - start >= 2_500_000_000L) session.disconnect();
    } finally {
      if (ch != null) ch.disconnect();
    }
    return session.isConnected();
  }

  void enroll(Device device) throws Exception {
    ChannelExec ch = (ChannelExec) session.openChannel("exec");
    ch.setCommand("true");
    String result = request(ch, (device.line() + "\n").getBytes(UTF_8)).trim();
    if (!result.equals("HERDR-ENROLL:OK:" + fingerprint(device.getPublicKeyBlob()))) throw new IOException(
      "Enrollment failed"
    );
  }

  JSONObject rpc(String method, JSONObject params) throws Exception {
    return (JSONObject) requestRpc(socket, method, params, false);
  }

  Object requestRpc(String path, String method, JSONObject params, boolean core) throws Exception {
    if (!path.startsWith("/") || path.indexOf(0) >= 0) throw new IOException("Invalid socket");
    String id = UUID.randomUUID().toString();
    JSONObject body = new JSONObject().put("id", id).put("method", method).put("params", params);
    ChannelDirectStreamLocal ch = (ChannelDirectStreamLocal) session.openChannel(
      "direct-streamlocal@openssh.com"
    );
    if (core) body.put("jsonrpc", "2.0");
    ch.setSocketPath(path);
    JSONObject response = new JSONObject(request(ch, (body + "\n").getBytes(UTF_8)));
    if (!id.equals(response.optString("id"))) throw new IOException("Unexpected response ID");
    if (response.has("error")) {
      JSONObject error = response.getJSONObject("error");
      throw new IOException("[" + error.optString("code", "unknown") + "] " + error.optString("message"));
    }
    if (core && !"2.0".equals(response.optString("jsonrpc"))) throw new IOException(
      "Invalid JSON-RPC version"
    );
    return response.get("result");
  }

  String upload(InputStream in, String name) throws Exception {
    return upload(in, name, bytes -> {}, () -> false);
  }

  interface Progress {
    void sent(long bytes) throws Exception;
  }

  String upload(InputStream in, String name, Progress progress, java.util.function.BooleanSupplier cancelled)
    throws Exception {
    ChannelSftp s = (ChannelSftp) session.openChannel("sftp");
    try {
      s.connect(10000);
      String dir = s.getHome() + "/.heeler-uploads";
      try {
        s.mkdir(dir);
      } catch (SftpException e) {
        if (!s.lstat(dir).isDir() || s.lstat(dir).isLink()) throw e;
      }
      s.chmod(0700, dir);
      String file = dir + "/" + UUID.randomUUID() + "-" + name.replaceAll("[^a-zA-Z0-9._-]", "_");
      try (OutputStream out = s.put(file)) {
        byte[] buf = new byte[32768];
        long total = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
          if (cancelled.getAsBoolean()) throw new InterruptedIOException("Cancelled");
          if ((total += n) > 64 * 1024 * 1024) throw new IOException("64 MiB maximum");
          out.write(buf, 0, n);
          progress.sent(total);
        }
      } catch (Exception e) {
        s.rm(file);
        throw e;
      }
      return file;
    } finally {
      s.disconnect();
    }
  }

  static final class Terminal {

    final ChannelExec ch;
    final OutputStream out;
    final InputStream in;

    Terminal(Remote remote, String cmd, int cols, int rows) throws Exception {
      ch = (ChannelExec) remote.session.openChannel("exec");
      ch.setPty(true);
      ch.setPtyType("xterm-256color", cols, rows, 0, 0);
      ch.setCommand(PATH + cmd);
      in = ch.getInputStream();
      out = ch.getOutputStream();
      // The bridge serializes constructor, input, resize and close. Only reads are asynchronous.
      try {
        ch.connect(12000);
      } catch (Exception e) {
        ch.disconnect();
        throw e;
      }
    }

    void run(Consumer<String> output) throws Exception {
      run((data, n) -> Base64.getEncoder().encodeToString(Arrays.copyOf(data, n)), output);
    }

    interface Encoder {
      String encode(byte[] data, int length);
    }

    void run(Encoder encoder, Consumer<String> output) throws Exception {
      try {
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1)
          output.accept(encoder.encode(buf, n));
      } finally {
        ch.disconnect();
      }
    }

    void send(String value) throws Exception {
      out.write(value.getBytes(UTF_8));
      out.flush();
    }
  }
}
