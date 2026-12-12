package dev.heeler;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.json.*;

public class CoreTest {

  static String attach(Remote ok, String command) throws Exception {
    Remote.Terminal t = new Remote.Terminal(ok, command, 96, 26);
    var output = new ByteArrayOutputStream();
    var service = java.util.concurrent.Executors.newSingleThreadExecutor();
    try {
      var job = service.submit(() -> {
        t.run(data -> output.writeBytes(Base64.getDecoder().decode(data)));
        return true;
      });
      Thread.sleep(800);
      t.send("echo CORE_APK_PTY_OK\r");
      Thread.sleep(850);
      t.send("\034");
      job.get(5, java.util.concurrent.TimeUnit.SECONDS);
      return output.toString("UTF-8");
    } finally {
      t.ch.disconnect();
      service.shutdownNow();
    }
  }

  public static void main(String[] args) throws Exception {
    byte[] seed = new byte[32];
    new java.security.SecureRandom().nextBytes(seed);
    Remote.Device d = new Remote.Device(seed);
    Files.writeString(Path.of(args[0], "authorized_keys"), d.line() + "\n");
    JSONObject h = new JSONObject()
      .put("user", System.getProperty("user.name"))
      .put("addr", "127.0.0.1")
      .put("port", Integer.parseInt(args[1]))
      .put("fp", args[2]);
    Remote ok = new Remote(h, d);
    try {
      if (!ok.connect()) throw new IOException("unexpected SSH host");
      var reader = new BufferedReader(new InputStreamReader(System.in));
      String line;
      while ((line = reader.readLine()) != null) {
        var r = new JSONObject(line);
        var result = new JSONObject();
        try {
          Object v = r.getString("op").equals("attach")
            ? attach(ok, r.getString("cmd"))
            : r.getString("op").equals("exec")
              ? ok.exec(r.getString("cmd"))
              : ok.requestRpc(r.getString("socket"), r.getString("method"), r.getJSONObject("params"), true);
          result.put("value", v);
        } catch (Exception e) {
          result.put("error", e.toString());
        }
        System.out.println(result);
      }
    } finally {
      ok.session.disconnect();
      Remote.deadlines.shutdownNow();
    }
  }
}
