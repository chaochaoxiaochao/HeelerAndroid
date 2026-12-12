package dev.heeler;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.*;
import java.nio.file.*;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.json.*;

/** Test-only JSON lines driver around the unmodified JVM transport classes. */
public final class Bridge {

  Remote remote;
  Path home;
  JSONObject connection;
  final byte[] seed = new byte[32];

  Object handle(String op, JSONObject args) throws Exception {
    switch (op) {
      case "enroll": {
        connection = args;
        Remote.Device bootKey = new Remote.Device(Base64.getUrlDecoder().decode(args.getString("seed")));
        Remote boot = new Remote(args, bootKey);
        new SecureRandom().nextBytes(seed);
        Remote.Device device = new Remote.Device(seed);
        try {
          if (!boot.connect()) throw new AssertionError("Expected pinned fingerprint");
          boot.enroll(device);
        } finally {
          boot.session.disconnect();
        }
        var lines = Files.readAllLines(home.resolve(".ssh/authorized_keys"));
        if (
          lines.size() != 1 ||
          !lines
            .get(0)
            .startsWith("ssh-ed25519 " + Base64.getEncoder().encodeToString(device.getPublicKeyBlob()))
        ) throw new AssertionError("Bootstrap public key not replaced");
        return true;
      }
      case "login": {
        remote = new Remote(connection, new Remote.Device(seed));
        if (!remote.connect()) throw new AssertionError("Enrollment failed to establish SSH");
        remote.init("");
        return new JSONObject().put("home", remote.home).put("socket", remote.socket);
      }
      case "rpc":
        return remote.rpc(args.getString("method"), args.getJSONObject("params"));
      case "exec":
        return remote.exec(args.getString("cmd"));
      case "pty":
        return pty(args);
      case "sftp": {
        // The loopback sshd must set the SFTP home to a fresh, empty temp directory.
        com.jcraft.jsch.ChannelSftp s = (com.jcraft.jsch.ChannelSftp) remote.session.openChannel("sftp");
        try {
          s.connect(5000);
          if (!s.getHome().equals(home.toString())) throw new AssertionError("SFTP directory not isolated");
        } finally {
          s.disconnect();
        }
        byte[] bytes = new byte[131091];
        new Random(1).nextBytes(bytes);
        Path path = Path.of(remote.upload(new ByteArrayInputStream(bytes), "我的 文档 '/a.txt"));
        if (!path.getParent().equals(home.resolve(".heeler-uploads"))) throw new AssertionError(
          "Wrong destination"
        );
        if (!Arrays.equals(Files.readAllBytes(path), bytes)) throw new AssertionError("Corrupt file");
        if (
          !Files.getPosixFilePermissions(path.getParent()).equals(
            java.nio.file.attribute.PosixFilePermissions.fromString("rwx------")
          )
        ) throw new AssertionError("Wrong permissions");
        return true;
      }
      case "oversize": {
        InputStream in = new InputStream() {
          public int read() {
            return 1;
          }

          public int read(byte[] b, int o, int n) {
            Arrays.fill(b, o, o + n, (byte) 1);
            return n;
          }
        };
        try {
          remote.upload(in, "large.bin");
          throw new AssertionError("Oversize upload succeeded");
        } catch (IOException e) {
          if (!e.getMessage().contains("64 MiB")) throw e;
        }
        try (var files = Files.list(home.resolve(".heeler-uploads"))) {
          if (files.anyMatch(p -> p.toString().endsWith("large.bin"))) throw new AssertionError(
            "Partial upload remained"
          );
        }
        return true;
      }
      default:
        throw new IllegalArgumentException(op);
    }
  }

  String pty(JSONObject args) throws Exception {
    Remote.Terminal t = new Remote.Terminal(remote, args.getString("cmd"), 80, 24);
    if (args.has("immediate")) t.send(args.getString("immediate"));
    ByteArrayOutputStream transcript = new ByteArrayOutputStream();
    String needle = args.getString("expect");
    CountDownLatch observed = new CountDownLatch(1);
    CompletableFuture<Void> output = CompletableFuture.runAsync(() -> {
      try {
        t.run(chunk -> {
          transcript.writeBytes(Base64.getDecoder().decode(chunk));
          if (transcript.toString(UTF_8).contains(needle)) observed.countDown();
        });
      } catch (Exception e) {
        throw new CompletionException(e);
      }
    });
    try {
      if (args.has("send")) {
        Thread.sleep(750);
        t.ch.setPtySize(90, 28, 0, 0);
        Thread.sleep(150);
        t.send(args.getString("send"));
      }
      observed.await(4, TimeUnit.SECONDS);
      return transcript.toString(UTF_8);
    } finally {
      t.ch.disconnect();
      try {
        output.get(2, TimeUnit.SECONDS);
      } catch (ExecutionException e) {
        if (observed.getCount() != 0) throw e;
      }
    }
  }

  public static void main(String[] args) throws Exception {
    Bridge b = new Bridge();
    b.home = Path.of(args[0]);
    BufferedReader input = new BufferedReader(new InputStreamReader(System.in, UTF_8));
    try {
      for (String line; (line = input.readLine()) != null; ) {
        JSONObject req = new JSONObject(line),
          reply = new JSONObject().put("n", req.getInt("n"));
        try {
          reply.put("data", b.handle(req.getString("op"), req.getJSONObject("args")));
        } catch (Throwable e) {
          reply.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
        }
        System.out.println(reply);
      }
    } finally {
      if (b.remote != null) b.remote.session.disconnect();
      Remote.deadlines.shutdownNow();
    }
  }
}
