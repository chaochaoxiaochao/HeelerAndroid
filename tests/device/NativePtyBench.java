package dev.heeler;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.Random;

/** Tests the exact JNI entry points, then times the public Kotlin/Java paths. */
public final class NativePtyBench {
  private static volatile String sink;

  private static String original(byte[] data, int length) {
    return Base64.getEncoder().encodeToString(Arrays.copyOf(data, length));
  }

  private static long measure(byte[] data, int length, int count, boolean useKotlin) {
    long start = System.nanoTime();
    for (int i = 0; i < count; i++) {
      data[0] = (byte)i;
      sink = useKotlin ? NativePty.encode(data, length) : original(data, length);
    }
    return (System.nanoTime() - start) / count;
  }

  private static String feedFilter(byte[][] chunks) {
    NativePty.HerdrFilter filter = new NativePty.HerdrFilter();
    StringBuilder out = new StringBuilder();
    for (byte[] chunk : chunks) {
      String b64 = filter.encode(chunk, chunk.length);
      if (!b64.isEmpty()) out.append(new String(Base64.getDecoder().decode(b64), StandardCharsets.ISO_8859_1));
    }
    return out.toString();
  }

  private static void checkHerdrFilter(boolean fallback) {
    String q0 = "\u001b[?1016$p\u001b[c";
    String q1 = "\u001b[?1016$p\u001b[?u\u001b[c";

    // Single chunk strip for both Q0 and Q1.
    if (!"hello-world".equals(feedFilter(new byte[][]{("hello-" + q0 + "world").getBytes(StandardCharsets.ISO_8859_1)})))
      throw new AssertionError("Q0 single chunk");
    if (!"alpha-beta".equals(feedFilter(new byte[][]{("alpha-" + q1 + "beta").getBytes(StandardCharsets.ISO_8859_1)})))
      throw new AssertionError("Q1 single chunk");

    // Split across 3 chunks + byte-by-byte stream.
    if (!"abXY".equals(feedFilter(new byte[][]{
        "ab\u001b[?10".getBytes(StandardCharsets.ISO_8859_1),
        "16$p\u001b[?u".getBytes(StandardCharsets.ISO_8859_1),
        "\u001b[cXY".getBytes(StandardCharsets.ISO_8859_1)
    }))) throw new AssertionError("Q1 split 3 chunks");

    byte[] oneByOne = ("pre" + q1 + "post").getBytes(StandardCharsets.ISO_8859_1);
    byte[][] singles = new byte[oneByOne.length][1];
    for (int i = 0; i < oneByOne.length; i++) singles[i][0] = oneByOne[i];
    if (!"prepost".equals(feedFilter(singles))) throw new AssertionError("Q1 byte-by-byte");

    // False prefix must be flushed intact.
    String falsePrefix = "hi\u001b[?1016$pNORMAL";
    if (!falsePrefix.equals(feedFilter(new byte[][]{
        "hi\u001b[?1016$p".getBytes(StandardCharsets.ISO_8859_1),
        "NORMAL".getBytes(StandardCharsets.ISO_8859_1)
    }))) throw new AssertionError("False prefix");

    // Boundary at byte 4095 (stripped) vs byte 4096 (kept).
    char[] pad4095 = new char[4095];
    Arrays.fill(pad4095, 'A');
    String at4095 = new String(pad4095) + q0 + "Z";
    if (!(new String(pad4095) + "Z").equals(feedFilter(new byte[][]{at4095.getBytes(StandardCharsets.ISO_8859_1)})))
      throw new AssertionError("Boundary 4095 strip");

    char[] pad4096 = new char[4096];
    Arrays.fill(pad4096, 'B');
    String at4096 = new String(pad4096) + q0 + "Z";
    if (!at4096.equals(feedFilter(new byte[][]{at4096.getBytes(StandardCharsets.ISO_8859_1)})))
      throw new AssertionError("Boundary 4096 keep");

    // Large 64 KiB burst containing probe inside initial 4 KiB.
    byte[] big = new byte[65536];
    Arrays.fill(big, (byte)'x');
    byte[] q1Bytes = q1.getBytes(StandardCharsets.ISO_8859_1);
    System.arraycopy(q1Bytes, 0, big, 100, q1Bytes.length);
    NativePty.HerdrFilter bigFilter = new NativePty.HerdrFilter();
    byte[] decodedBig = Base64.getDecoder().decode(bigFilter.encode(big, big.length));
    if (decodedBig.length != 65536 - q1Bytes.length)
      throw new AssertionError("64KiB strip length=" + decodedBig.length + " fallback=" + fallback);
    for (byte b : decodedBig) if (b != (byte)'x') throw new AssertionError("64KiB strip content");
  }

  private static String check(boolean host, boolean fallback) throws Exception {
    byte[] data = new byte[8192];
    new Random(20261212L).nextBytes(data);
    Method jni = NativePty.class.getDeclaredMethod("encodeChunk", byte[].class, int.class);
    jni.setAccessible(true);
    int checked = 0;
    for (int n = 0; n <= data.length; n++) {
      if (!host && n > 18 && n < 8190 && (n < 254 || n > 258) && n % 1024 != 0) continue;
      String expected = original(data, n);
      if (!fallback && !expected.equals(new String((byte[])jni.invoke(null, data, n), StandardCharsets.ISO_8859_1)))
        throw new AssertionError("JNI n=" + n);
      if (!expected.equals(NativePty.encode(data, n))) throw new AssertionError("Kotlin n=" + n);
      checked++;
    }
    byte[] big = new byte[65536];
    new Random(20261223L).nextBytes(big);
    for (int n : new int[]{8193, 12288, 16384, 32767, 65535, 65536}) {
      String expected = original(big, n);
      if (!fallback && !expected.equals(new String((byte[])jni.invoke(null, big, n), StandardCharsets.ISO_8859_1)))
        throw new AssertionError("JNI big n=" + n);
      if (!expected.equals(NativePty.encode(big, n))) throw new AssertionError("Kotlin big n=" + n);
      checked++;
    }
    for (int n : new int[]{-1, 8193}) {
      if (!fallback && jni.invoke(null, data, n) != null) throw new AssertionError("JNI bounds");
      try {
        NativePty.encode(data, n);
        throw new AssertionError("Kotlin bounds");
      } catch (IllegalArgumentException expected) { }
    }
    if (!fallback && jni.invoke(null, new byte[1], 512) != null) throw new AssertionError("JNI short input");
    checkHerdrFilter(fallback);
    if (fallback) return "Java fallback " + checked + " lengths, bounds and Herdr probe filter";
    StringBuilder log = new StringBuilder("JNI PTY " + checked + " lengths, bounds and Herdr filter. Median ns/op Java vs Kotlin+JNI");
    for (int n : new int[]{256, 1024, 4096, 8192, 32768, 65536}) {
      byte[] buf = n <= 8192 ? data : big;
      int count = host ? 4194304 / n : 8;
      int rounds = host ? 9 : 3;
      long[] javaTimes = new long[rounds], nativeTimes = new long[rounds];
      for (int r = -2; r < rounds; r++) {
        boolean first = (r & 1) == 0;
        long a = measure(buf, n, count, first);
        long b = measure(buf, n, count, !first);
        if (r >= 0) {
          javaTimes[r] = first ? b : a;
          nativeTimes[r] = first ? a : b;
        }
      }
      Arrays.sort(javaTimes);
      Arrays.sort(nativeTimes);
      log.append(" ").append(n).append("B=").append(javaTimes[rounds/2]).append("/").append(nativeTimes[rounds/2]);
    }
    return log.toString();
  }

  public static String run() throws Exception { return check(false, false); }
  public static void main(String[] args) throws Exception {
    System.out.println(check(true, args.length > 0 && "fallback".equals(args[0])));
  }
}
