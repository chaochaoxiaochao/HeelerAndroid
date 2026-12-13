package dev.heeler;

import android.Manifest;
import android.content.pm.PackageManager;
import android.hardware.Camera;
import android.os.Build;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.concurrent.*;

/** Disposable AVD only. Never save camera frames, contact a host or submit the form. */
@SuppressWarnings("deprecation")
final class ScannerChecks {
  static final String CODE = "HERDR-PAIR:3:" + Base64.getUrlEncoder().withoutPadding().encodeToString(
    ("{\"addrs\":[\"192.0.2.12\"],\"port\":2207,\"user\":\"camera\"," +
     "\"fp\":\"SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\"}").getBytes(StandardCharsets.UTF_8));

  // This path never calls the decoder, the Camera callback or the pairing bridge.
  // The random ID arrives in a real preview from the AVD imagefile camera.
  static void cameraFeed(DeviceChecks t, String id) throws Exception {
    if (!("ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE)) ||
        !id.matches("[a-f0-9]{8}")) throw new AssertionError("AVD fixture required");
    Main a=t.mainForTest();
    t.getUiAutomation().grantRuntimePermission(a.getPackageName(),Manifest.permission.CAMERA);
    for (int i=0; i<2; i++) {
      Scanner old=ui(t, ()->a.scanner);
      t.named("导入配对码");
      t.named("扫描二维码");
      try {
        t.waitFor("document.querySelector('select#addr')?.value==='192.0.2.35' && " +
          "document.querySelector('#user')?.value==='avd"+id+"' && document.querySelector('#port')?.value==='2218' && "+
          "overlay.innerText.includes('SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')");
      } catch (AssertionError timeout) {
        // Only collect anonymous geometry of a failed emulator frame. No image is saved.
        CompletableFuture<String> stats = new CompletableFuture<>();
        t.runOnMainSync(()->{
          if (a.scanner==null || a.scanner.camera==null) {
            stats.complete("preview not active");
            return;
          }
          a.scanner.camera.setOneShotPreviewCallback((bytes,camera)->{
            Camera.Size size=camera.getParameters().getPreviewSize();
            int left=size.width, right=-1, top=size.height, bottom=-1, dark=0;
            for(int y=0;y<size.height;y++) for(int x=0;x<size.width;x++) {
              if((bytes[y*size.width+x]&255)<100){
                left=Math.min(left,x);right=Math.max(right,x);
                top=Math.min(top,y);bottom=Math.max(bottom,y);
                dark++;
              }
            }
            stats.complete(size.width+"x"+size.height+" dark="+dark+" bounds="+left+","+top+"-"+right+","+bottom);
          });
        });
        throw new AssertionError("AVD feed: "+stats.get(10,TimeUnit.SECONDS),timeout);
      }
      ui(t, ()->{
        if (a.scanner==null || a.scanner==old) throw new AssertionError("Scanner was not reopened");
        assertClosed(a.scanner);
        return null;
      });
      t.named("关闭");
      t.waitFor("document.querySelector('.welcome') && !overlay.childElementCount && hosts.length===0");
      t.pass("AVD camera feed decoded through Android preview, verified pairing fields and released camera "+(i+1));
    }
  }

  static void run(DeviceChecks t) throws Exception {
    if (!"ranchu".equals(Build.HARDWARE) && !"goldfish".equals(Build.HARDWARE))
      throw new AssertionError("Camera checks require a disposable emulator");
    checkFrames(t);
    Main activity = t.mainForTest();
    t.getUiAutomation().grantRuntimePermission(activity.getPackageName(), Manifest.permission.CAMERA);
    if (activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
      throw new AssertionError("Camera permission unavailable");
    checkCancel(t);
    checkBridge(t);
  }

  // NV21 has a full-resolution Y plane followed by half as many interleaved V/U bytes.
  private static byte[] frame(BitMatrix qr, boolean inverted) {
    int w = qr.getWidth(), h = qr.getHeight();
    byte[] bytes = new byte[w * h * 3 / 2];
    Arrays.fill(bytes, w * h, bytes.length, (byte) 128);
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++)
        bytes[y * w + x] = (byte) (qr.get(x, y) ^ inverted ? 16 : 235);
    return bytes;
  }

  private static void checkFrames(DeviceChecks t) throws Exception {
    BitMatrix qr = new QRCodeWriter().encode(CODE, BarcodeFormat.QR_CODE, 320, 240);
    for (int angle = 0; angle < 360; angle += 90) {
      for (boolean inverted : new boolean[] {false, true}) {
        String text = Scanner.decodeFrame(frame(qr, inverted), qr.getWidth(), qr.getHeight());
        if (!CODE.equals(text)) throw new AssertionError("NV21 rotation " + angle + ", inverted " + inverted);
      }
      qr.rotate90();
    }
    byte[] damaged = frame(qr, false);
    Arrays.fill(damaged, 0, 320 * 140, (byte) 235);
    if (Scanner.decodeFrame(damaged, 320, 240) != null ||
        Scanner.decodeFrame(new byte[320 * 240 * 3 / 2], 320, 240) != null ||
        Scanner.decodeFrame(new byte[20], 320, 240) != null ||
        Scanner.decodeFrame(null, 320, 240) != null)
      throw new AssertionError("Accepted damaged, blank, truncated or missing frame");
    t.pass("Scanner synthetic NV21, four rotations, normal/inverted, damaged and empty frames");
  }

  private static <T> T ui(DeviceChecks t, Callable<T> action) throws Exception {
    FutureTask<T> task = new FutureTask<>(action);
    t.runOnMainSync(task);
    return task.get();
  }

  private static void assertClosed(Scanner dialog) {
    if (!dialog.finished || dialog.camera != null || dialog.isShowing())
      throw new AssertionError("Scanner still active after completion");
  }

  private static byte[] previewFixture(DeviceChecks t, Scanner scanner) throws Exception {
    Camera.Size size = ui(t, () -> scanner.camera.getParameters().getPreviewSize());
    BitMatrix qr = new QRCodeWriter().encode(CODE, BarcodeFormat.QR_CODE, size.width, size.height);
    return frame(qr, true);
  }

  private static void checkCancel(DeviceChecks t) throws Exception {
    // Hold worker jobs to make cancellation during a pending decode deterministic.
    BlockingQueue<Runnable> jobs = new LinkedBlockingQueue<>();
    ArrayList<String> replies = new ArrayList<>();
    Scanner scanner = ui(t, () -> {
      Scanner dialog = new Scanner(t.mainForTest(), jobs::add, code -> {
        if (Looper.myLooper() != Looper.getMainLooper()) throw new AssertionError("Off-main reply");
        replies.add(code);
      });
      dialog.show();
      return dialog;
    });
    try {
      Runnable first = jobs.poll(45, TimeUnit.SECONDS);
      if (first == null) throw new AssertionError("No camera preview. Use -camera-back emulated");
      first.run();
      if (jobs.poll(45, TimeUnit.SECONDS) == null) throw new AssertionError("No preview retry after miss");
      t.pass("Scanner received two Android emulator camera frames and retried after a miss");
      byte[] bytes = previewFixture(t, scanner);
      Runnable delayed = ui(t, () -> {
        scanner.onPreviewFrame(bytes, scanner.camera);
        Runnable pending = jobs.remove();
        ArrayList<View> buttons = new ArrayList<>();
        scanner.getWindow().getDecorView().findViewsWithText(buttons, "取消", View.FIND_VIEWS_WITH_TEXT);
        if (buttons.size() != 1 || !buttons.get(0).performClick()) throw new AssertionError("Cancel button");
        return pending;
      });
      // Android dispatches the cancel listener on its main queue.
      ui(t, () -> { assertClosed(scanner); return null; });
      delayed.run();
      ui(t, () -> {
        scanner.finish(CODE);
        assertClosed(scanner);
        if (!replies.equals(Collections.singletonList("")) || !jobs.isEmpty())
          throw new AssertionError("Cancel returned a code, repeated a reply or resumed preview");
        return null;
      });
      t.pass("Scanner cancel released camera and ignored a late QR result");
    } finally {
      t.runOnMainSync(() -> scanner.finish(""));
    }
  }

  private static void checkBridge(DeviceChecks t) throws Exception {
    Main activity = t.mainForTest();
    Scanner previous = ui(t, () -> activity.scanner);
    t.named("导入配对码");
    t.named("扫描二维码");
    try {
      long deadline = SystemClock.elapsedRealtime() + 45_000;
      while (SystemClock.elapsedRealtime() < deadline) {
        Scanner scanner = ui(t, () -> {
          Scanner dialog = activity.scanner;
          if (dialog == null || dialog == previous) return null;
          if (dialog.finished) throw new AssertionError("Camera failed to reopen");
          return dialog.isShowing() && dialog.camera != null ? dialog : null;
        });
        if (scanner == null) {
          SystemClock.sleep(100);
          continue;
        }
        // The AVD supplies the preview. Supply a QR in the same format and size
        // to the production callback in place of an optical scan.
        byte[] bytes = previewFixture(t, scanner);
        t.runOnMainSync(() -> scanner.onPreviewFrame(bytes, scanner.camera));
        t.waitFor("document.querySelector('select#addr')?.value==='192.0.2.12' && " +
          "document.querySelector('#user')?.value==='camera' && document.querySelector('#port')?.value==='2207'");
        ui(t, () -> { assertClosed(scanner); return null; });
        t.capture("31-camera");
        t.named("关闭");
        t.waitFor("document.querySelector('.welcome') && !overlay.childElementCount");
        t.pass("Scanner reopened via WebView, synthetic preview decoded into unsaved pairing form");
        return;
      }
      throw new AssertionError("Scanner preview did not open");
    } finally {
      t.runOnMainSync(() -> {
        if (activity.scanner != null && activity.scanner != previous) activity.scanner.finish("");
      });
    }
  }
}
