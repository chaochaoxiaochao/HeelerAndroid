package dev.heeler;

import android.Manifest;
import android.accessibilityservice.AccessibilityService;
import android.os.SystemClock;

/** Test-only runner on a disposable emulator with -camera-back imagefile:... */
final class CameraImageChecks {
  static void run(DeviceChecks t) throws Exception {
    Main main = t.mainForTest();
    t.eval("window.lifecycle=[];document.addEventListener('visibilitychange',()=>lifecycle.push(document.hidden));true");
    if (!t.getUiAutomation().performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME))
      throw new AssertionError("Home failed");
    SystemClock.sleep(6500);
    try (var out = new android.os.ParcelFileDescriptor.AutoCloseInputStream(t.getUiAutomation().executeShellCommand(
      "am start -W --activity-single-top -n dev.heeler/.Main"))) { while (out.read()!=-1) {} }
    t.waitFor("!document.hidden && lifecycle.includes(true) && lifecycle[lifecycle.length-1]===false");
    t.pass("Android Home and resume toggled the WebView visibility gate");
    t.getUiAutomation().grantRuntimePermission(main.getPackageName(), Manifest.permission.CAMERA);
    for (int i=0; i<2; i++) {
      t.named("导入配对码");
      t.named("扫描二维码");
      t.waitFor("document.querySelector('select#addr')?.value==='192.0.2.27' && " +
          "document.querySelector('#user')?.value==='avdimage' && document.querySelector('#port')?.value==='2227' && !hosts.length");
      t.capture("40-image-"+i);
      t.runOnMainSync(() -> {
        if (main.scanner == null || !main.scanner.finished || main.scanner.camera != null || main.scanner.isShowing())
          throw new AssertionError("Scanner did not close and release the camera");
      });
      t.named("关闭");
      t.waitFor("document.querySelector('.welcome') && !overlay.childElementCount && !hosts.length");
    }
    t.pass("Two imagefile camera reads through Android Camera API without callback injection");
  }
}
