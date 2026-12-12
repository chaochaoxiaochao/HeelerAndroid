package dev.heeler;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Base64;
import java.util.Random;

/** Tests the exact JNI entry point, then times the public Kotlin/Java paths. */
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

  private static String check(boolean host, boolean fallback) throws Exception {
    byte[] data = new byte[8192];
    new Random(20261212L).nextBytes(data);
    Method jni = NativePty.class.getDeclaredMethod("encodeChunk", byte[].class, int.class);
    jni.setAccessible(true);
    int checked = 0;
    for (int n = 0; n <= data.length; n++) {
      if (!host && n > 18 && n < 8190 && (n < 254 || n > 258) && n % 1024 != 0) continue;
      String expected = original(data, n);
      if (!fallback && !expected.equals(new String((byte[])jni.invoke(null, data, n), java.nio.charset.StandardCharsets.ISO_8859_1))) throw new AssertionError("JNI n=" + n);
      if (!expected.equals(NativePty.encode(data, n))) throw new AssertionError("Kotlin n=" + n);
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
    if (fallback) return "Java fallback " + checked + " lengths and bounds";
    StringBuilder log = new StringBuilder("JNI PTY " + checked + " lengths and bounds. Median ns/op Java vs Kotlin+JNI");
    for (int n : new int[]{256, 1024, 4096, 8192}) {
      int count = host ? 4194304 / n : 8;
      int rounds = host ? 9 : 3;
      long[] javaTimes = new long[rounds], nativeTimes = new long[rounds];
      for (int r = -2; r < rounds; r++) {
        boolean first = (r & 1) == 0;
        long a = measure(data, n, count, first);
        long b = measure(data, n, count, !first);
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
