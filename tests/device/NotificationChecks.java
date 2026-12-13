package dev.heeler;

import android.Manifest;
import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.UiAutomation;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.FileOutputStream;
import java.util.function.Supplier;
import org.json.JSONObject;

/** Disposable CI AVD only. A foreground post surviving Home is not remote push delivery. */
final class NotificationChecks {
  private static final String ID = "heeler-ci-local-event";
  private static final String TEXT = "Heeler CI 033 · 已完成";
  private static final String SWITCH = "document.querySelector('[aria-label=运行时状态通知]').getAttribute('aria-checked')";

  private static <T> T await(String description, Supplier<T> probe) {
    long until = SystemClock.elapsedRealtime() + 20_000;
    do {
      T result = probe.get();
      if (result != null) return result;
      SystemClock.sleep(250);
    } while (SystemClock.elapsedRealtime() < until);
    throw new AssertionError("Timeout waiting for " + description);
  }

  private static Notification active(NotificationManager manager) {
    for (StatusBarNotification n : manager.getActiveNotifications())
      if (n.getTag() == null && n.getId() == ID.hashCode()) return n.getNotification();
    return null;
  }

  private static void deny(UiAutomation ui) {
    AccessibilityServiceInfo info = ui.getServiceInfo();
    int flags = info.flags;
    try {
      info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
      ui.setServiceInfo(info);
      AccessibilityNodeInfo button = await("Android notification permission dialog", () -> {
        AccessibilityNodeInfo root = ui.getRootInActiveWindow();
        if (root == null) return null;
        for (String pkg : new String[]{"com.android.permissioncontroller", "com.google.android.permissioncontroller"})
          for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(pkg + ":id/permission_deny_button"))
            if (node.isVisibleToUser() && node.isEnabled()) return node;
        return null;
      });
      if (!button.performAction(AccessibilityNodeInfo.ACTION_CLICK))
        throw new AssertionError("Could not deny notification permission");
    } finally {
      info.flags = flags;
      ui.setServiceInfo(info);
    }
  }

  private static void waitWindow(DeviceChecks t, boolean foreground) {
    await(foreground ? "Heeler foreground" : "Heeler background", () -> {
      boolean[] ready = {false};
      t.runOnMainSync(() -> {
        Main m = t.mainForTest();
        boolean visible = m.getWindow().getDecorView().getWindowVisibility() == View.VISIBLE;
        ready[0] = visible == foreground && m.hasWindowFocus() == foreground;
      });
      return ready[0] ? Boolean.TRUE : null;
    });
  }

  private static AccessibilityNodeInfo find(AccessibilityNodeInfo node) {
    if (node == null) return null;
    CharSequence text = node.getText();
    if (text != null && text.toString().contains(TEXT) && node.isVisibleToUser()) return node;
    for (int i=0; i<node.getChildCount(); i++) {
      AccessibilityNodeInfo match = find(node.getChild(i));
      if (match != null) return match;
    }
    return null;
  }

  private static AccessibilityNodeInfo body(UiAutomation ui) {
    // The status bar can be an overlay while the launcher is still the active window.
    for (android.view.accessibility.AccessibilityWindowInfo w : ui.getWindows()) {
      AccessibilityNodeInfo root = w.getRoot();
      // RemoteViews children may use the posting app's package name.
      if (root == null || !"com.android.systemui".equals(String.valueOf(root.getPackageName()))) continue;
      AccessibilityNodeInfo match = find(root);
      if (match != null) return match;
    }
    return null;
  }

  private static void expand(UiAutomation ui) throws Exception {
    try (var stream = new android.os.ParcelFileDescriptor.AutoCloseInputStream(
        ui.executeShellCommand("cmd statusbar expand-notifications"))) {
      while (stream.read() != -1) { /* drain */ }
    }
    SystemClock.sleep(1400);
  }

  // Never save the full shade. Verify the test text stayed in place across the screenshot.
  private static void captureAndClick(DeviceChecks t, UiAutomation ui) throws Exception {
    for (int attempt=0; attempt<3 && body(ui)==null; attempt++) expand(ui);
    if (body(ui)==null) {
      // On a clean GitHub AVD, report only anonymous view IDs and visibility.
      StringBuilder detail = new StringBuilder();
      for (android.view.accessibility.AccessibilityWindowInfo w : ui.getWindows()) {
        AccessibilityNodeInfo root = w.getRoot();
        if (root == null) continue;
        detail.append(" Window ").append(w.getType()).append(" ").append(root.getPackageName());
        for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByText("Heeler"))
          detail.append(" Heeler row ").append(node.getViewIdResourceName()).append(" ").append(node.isVisibleToUser());
      }
      throw new AssertionError("Missing synthetic notification in expanded System UI windows" + detail);
    }
    SystemClock.sleep(1000);
    Rect before = new Rect(), after = new Rect();
    await("visible test text", () -> body(ui)).getBoundsInScreen(before);
    Bitmap screen = ui.takeScreenshot();
    if (screen == null) throw new AssertionError("Missing System UI screenshot");
    AccessibilityNodeInfo node;
    try {
      node = await("visible test text after capture", () -> body(ui));
      node.getBoundsInScreen(after);
      if (before.isEmpty() || !before.equals(after) || before.height() > screen.getHeight() / 8
          || !new Rect(0, 0, screen.getWidth(), screen.getHeight()).contains(before))
        throw new AssertionError("Unstable test notification bounds");
      Bitmap crop = Bitmap.createBitmap(screen, before.left, before.top, before.width(), before.height());
      try (FileOutputStream out = t.mainForTest().openFileOutput("33-notification.png", 0)) {
        if (!crop.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new AssertionError("PNG encode failed");
      } finally { crop.recycle(); }
    } finally { screen.recycle(); }
    t.pass("33-notification");
    // Tap the actual position, even when the child label has no clickable ancestor.
    long start = SystemClock.uptimeMillis();
    for (int action : new int[]{android.view.MotionEvent.ACTION_DOWN, android.view.MotionEvent.ACTION_UP}) {
      android.view.MotionEvent event = android.view.MotionEvent.obtain(start, SystemClock.uptimeMillis(),
        action, before.centerX(), before.centerY(), 0);
      event.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
      try {
        if (!ui.injectInputEvent(event, true)) throw new AssertionError("Could not tap notification");
      } finally { event.recycle(); }
      SystemClock.sleep(70);
    }
  }

  static void run(DeviceChecks t) throws Exception {
    Main main = t.mainForTest();
    UiAutomation ui = t.getUiAutomation();
    NotificationManager manager = main.getSystemService(NotificationManager.class);
    if (Build.VERSION.SDK_INT != 35 || !("ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE))
        || manager.areNotificationsEnabled() || active(manager) != null
        || !"true".equals(t.eval("!demo && !hosts.length && !!document.querySelector('.welcome') && localStorage.notify == null")))
      throw new AssertionError("Requires a fresh Android 15 CI AVD");
    AccessibilityServiceInfo service = ui.getServiceInfo();
    int originalFlags = service.flags;
    boolean shade = false;
    try {
      t.eval("notificationSettings()");
      t.named("运行时状态通知");
      deny(ui);
      t.waitFor("!requestingNotifications && !Android.notificationsAllowed(false) && localStorage.notify == null && "
        + SWITCH + " === 'false'");
      if (manager.areNotificationsEnabled() || active(manager) != null)
        throw new AssertionError("Notification enabled despite denial");
      t.pass("Android notification denial left the app switch off");

      // Revoking this grant would kill instrumentation. CI destroys this AVD after the test.
      ui.grantRuntimePermission(main.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
      t.waitFor("Android.notificationsAllowed(false)");
      t.named("运行时状态通知");
      t.waitFor("!requestingNotifications && localStorage.notify === '1' && " + SWITCH + " === 'true'");
      waitWindow(t, true);
      if (!ui.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)) throw new AssertionError("Home failed");
      waitWindow(t, false);
      t.waitFor("document.hidden");
      t.pass("Home before event: confirmed hidden page");
      t.eval("call('notify',{id:" + JSONObject.quote(ID) + ",text:" + JSONObject.quote(TEXT) + "});true");
      Notification n = await("local notification while hidden", () -> active(manager));
      if (!"agents".equals(n.getChannelId()) || !TEXT.equals(String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TEXT)))
          || n.visibility != Notification.VISIBILITY_PRIVATE || (n.flags & Notification.FLAG_AUTO_CANCEL) == 0
          || n.contentIntent == null || !main.getPackageName().equals(n.contentIntent.getCreatorPackage()))
        throw new AssertionError("Unexpected notification payload or PendingIntent");
      if (active(manager) == null) throw new AssertionError("Notification disappeared after Home");
      service.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS |
        AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS | AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
      ui.setServiceInfo(service);
      // Wait for the Home transition before asking SystemUI to show the shade.
      SystemClock.sleep(1800);
      shade = true;
      expand(ui);
      captureAndClick(t, ui);
      waitWindow(t, true);
      shade = false;
      await("System UI auto-cancel", () -> active(manager) == null ? Boolean.TRUE : null);
      t.waitFor("!document.hidden && " + SWITCH + " === 'true'");
      t.named("运行时状态通知");
      t.waitFor("localStorage.notify === '0' && " + SWITCH + " === 'false'");
    } finally {
      service.flags = originalFlags;
      ui.setServiceInfo(service);
      manager.cancel(ID.hashCode());
      if (shade) {
        ui.performGlobalAction(AccessibilityService.GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE);
        SystemClock.sleep(1000);
      }
      t.eval("localStorage.removeItem('notify');welcome()");
    }
    t.waitFor("document.querySelector('.welcome') && localStorage.notify == null");
    t.pass("Injected local event after Home appeared in System UI, reopened Heeler and auto-cancelled");
  }
}
