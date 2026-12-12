package dev.heeler;

import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** A single isolated loopback PTY. Only the fixed server-side echo program runs. */
public class KeyFeed {
  public static void main(String[] args) throws Exception {
    byte[] seed = new byte[32];
    new java.security.SecureRandom().nextBytes(seed);
    Remote.Device device = new Remote.Device(seed);
    Files.writeString(Path.of(args[0], "authorized_keys"), device.line() + "\n");
    JSONObject host = new JSONObject().put("user", System.getProperty("user.name"))
      .put("addr", "127.0.0.1").put("port", Integer.parseInt(args[1])).put("fp", args[2]);
    Remote r = new Remote(host, device);
    try {
      if (!r.connect()) throw new AssertionError("Host fingerprint mismatch");
      Remote.Terminal t = new Remote.Terminal(r, "echo-only", 60, 30);
      Thread reader = new Thread(() -> {
        try { t.run(System.out::println); }
        catch (Exception e) { e.printStackTrace(System.err); }
      });
      reader.setDaemon(true);
      reader.start();
      BufferedReader input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
      String s;
      while ((s = input.readLine()) != null) t.send(new JSONObject(s).getString("text"));
    } finally {
      r.session.disconnect();
      Remote.deadlines.shutdownNow();
    }
  }
}
