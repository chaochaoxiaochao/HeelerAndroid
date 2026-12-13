package dev.heeler;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.io.*;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import org.json.JSONObject;

/** Decode an in-memory rendering of the plugin's terminal QR through both client ZXing paths. */
final class Pairing030 {
  static String decode(LuminanceSource src) throws Exception {
    BinaryBitmap bitmap = new BinaryBitmap(new HybridBinarizer(src));
    return new QRCodeReader()
      .decode(bitmap, Collections.singletonMap(DecodeHintType.TRY_HARDER, true))
      .getText();
  }

  // Open a new connection for every check. Revocation cannot terminate an
  // existing SSH session and should only be tested with a fresh session.
  static void refused(JSONObject data, Remote.Device identity, String expected) throws Exception {
    Remote ssh = new Remote(data, identity);
    try {
      ssh.connect();
      throw new AssertionError("Expected SSH refusal");
    } catch (Exception e) {
      if (!e.getMessage().contains(expected)) throw new AssertionError("Unexpected SSH refusal");
    } finally {
      ssh.session.disconnect();
    }
  }

  static void enroll(String home) throws Exception {
    BufferedReader input = new BufferedReader(new InputStreamReader(System.in, UTF_8));
    JSONObject data = new JSONObject(input.readLine());
    Remote.Device boot = new Remote.Device(Base64.getUrlDecoder().decode(data.getString("seed")));
    byte[] seed = new byte[32];
    new SecureRandom().nextBytes(seed);
    Remote.Device phone = new Remote.Device(seed);
    String pin = data.getString("fp");
    refused(data.put("fp", "SHA256:" + "X".repeat(43)), boot, "host key mismatch");
    data.put("fp", pin);
    Remote initial = new Remote(data, boot);
    try {
      if (!initial.connect()) throw new AssertionError("Missing SSH pin");
      initial.enroll(phone);
    } finally {
      initial.session.disconnect();
    }
    data.remove("seed");
    data.remove("exp");
    Remote login = new Remote(data, phone);
    try {
      if (!login.connect()) throw new AssertionError("Device login failed");
      login.init(data.optString("sock"));
      if (!login.home.equals(home)) throw new AssertionError("Unexpected SSH home");
      if (!login.socket.equals(data.optString("sock", home + "/.config/herdr/herdr.sock")))
        throw new AssertionError("Unexpected Herdr socket");
    } finally {
      login.session.disconnect();
    }
    refused(data, boot, "Auth fail");
    System.out.println("enrolled");
    if (!"revoked".equals(input.readLine())) throw new AssertionError("Missing revocation");
    refused(data, phone, "Auth fail");
  }

  public static void main(String[] args) throws Exception {
    if (args.length != 0) {
      try {
        enroll(args[0]);
      } finally {
        Remote.deadlines.shutdownNow();
      }
      return;
    }
    String[] rows = new BufferedReader(new InputStreamReader(System.in, UTF_8))
      .lines().toArray(String[]::new);
    int scale = 6;
    int modules = rows[0].length();
    int size = (modules + 6) * scale;
    int[] pixels = new int[size * size];
    byte[] yPlane = new byte[pixels.length];
    // The terminal renders each pair of QR modules as one half-block character.
    for (int y = 0; y < size; y++) {
      for (int x = 0; x < size; x++) {
        int row = y / scale - 3, col = x / scale - 3;
        // The final terminal row is a white foreground top half-block.
        char cell = row < 0 || col < 0 || row >= modules - 1 || col >= modules
          ? ' ' : rows[row / 2].charAt(col);
        boolean black = cell == '█' || cell == (row % 2 == 0 ? '▀' : '▄');
        int i = y * size + x;
        pixels[i] = black ? 0xff000000 : 0xffffffff;
        yPlane[i] = (byte) (black ? 0 : 255);
      }
    }
    String rgb = decode(new RGBLuminanceSource(size, size, pixels));
    String yuv = decode(new PlanarYUVLuminanceSource(yPlane, size, size, 0, 0, size, size, false));
    if (!rgb.equals(yuv)) throw new AssertionError("RGB and camera luminance QR results differ");
    System.out.print(rgb);
  }
}
