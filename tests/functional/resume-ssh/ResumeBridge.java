package dev.heeler;

import java.io.*;
import java.nio.file.*;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Host-side harness for the same SSH device identities and command transport used on Android. */
public final class ResumeBridge {

  public static void main(String[] args) throws Exception {
    JSONObject host = new JSONObject()
      .put("addr", "127.0.0.1")
      .put("user", System.getProperty("user.name"))
      .put("port", Integer.parseInt(args[1]))
      .put("fp", args[2]);
    List<Remote> clients = new ArrayList<>();
    StringBuilder keys = new StringBuilder();
    SecureRandom random = new SecureRandom();
    for (int i = 0; i < 4; i++) {
      byte[] seed = new byte[32];
      random.nextBytes(seed);
      Remote.Device key = new Remote.Device(seed);
      keys.append("restrict,from=\"127.0.0.1\" ").append(key.line()).append("\n");
      clients.add(new Remote(host, key));
    }
    Files.writeString(Path.of(args[0], "authorized_keys"), keys);
    ExecutorService executor = Executors.newFixedThreadPool(4);
    CyclicBarrier ready = new CyclicBarrier(4);
    try {
      for (Remote c : clients) if (!c.connect()) throw new IOException("Host key mismatch");
      System.out.println("READY");
      BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
      String line;
      while ((line = input.readLine()) != null) {
        JSONObject req = new JSONObject(line);
        executor.submit(() -> {
          JSONObject reply = new JSONObject().put("id", req.getInt("id"));
          try {
            if (req.getBoolean("gate")) ready.await(15, TimeUnit.SECONDS);
            reply.put("value", clients.get(req.getInt("device")).exec(req.getString("cmd")));
          } catch (Exception ex) {
            reply.put("error", ex.getMessage() == null ? ex.toString() : ex.getMessage());
          }
          System.out.println(reply);
        });
      }
      executor.shutdown();
      executor.awaitTermination(30, TimeUnit.SECONDS);
    } finally {
      executor.shutdownNow();
      for (Remote c : clients) c.session.disconnect();
      Remote.deadlines.shutdownNow();
    }
  }
}
