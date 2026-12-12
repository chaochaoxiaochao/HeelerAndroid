package dev.heeler;

import java.nio.file.*;
import java.util.*;
import org.json.*;

public class Smoke {

  public static void main(String[] args) throws Exception {
    byte[] seed = new byte[32];
    new java.security.SecureRandom().nextBytes(seed);
    Remote.Device d = new Remote.Device(seed);
    Files.writeString(Path.of(args[0], "authorized_keys"), d.line() + "\n");
    JSONObject h = new JSONObject()
      .put("user", System.getProperty("user.name"))
      .put("addr", "127.0.0.1")
      .put("port", Integer.parseInt(args[1]));
    Remote first = new Remote(h, d);
    assert !first.connect() && first.pin.found.startsWith("SHA256:");
    Remote bad = new Remote(h.put("fp", "SHA256:wrong"), d);
    try {
      bad.connect();
      throw new AssertionError();
    } catch (java.io.IOException e) {
      assert e.getMessage().contains("mismatch");
    }
    Remote ok = new Remote(h.put("fp", first.pin.found), d);
    try {
      assert ok.connect();
      ok.init(args[0] + "/herdr.sock");
      assert ok.exec("printf 'Hello 世界'").equals("Hello 世界");
      assert ok.rpc("session.snapshot", new JSONObject()).getJSONObject("snapshot").has("agents");
      Remote via = new Remote(h, d);
      via.session.setProxy(new Jump(ok.session));
      try {
        assert via.connect();
        assert via.exec("printf jump").equals("jump");
      } finally {
        via.session.disconnect();
      }
      Remote.Terminal t = new Remote.Terminal(ok, "stty size; read line; echo got:$line", 80, 25);
      StringBuilder s = new StringBuilder();
      t.run(chunk -> {
        s.append(new String(Base64.getDecoder().decode(chunk)));
        if (s.toString().contains("25 80") && s.indexOf("test") == -1) try {
          t.send("test\n");
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
      });
      assert s.toString().contains("got:test");
      System.out.println("OK: TOFU, changed pin, device key, exec, streamlocal, jump, PTY");
    } finally {
      ok.session.disconnect();
      Remote.deadlines.shutdownNow();
    }
  }
}
