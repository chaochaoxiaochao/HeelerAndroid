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

  private static AccessibilityNodeInfo body(UiAutomation ui) {
    AccessibilityNodeInfo root = ui.getRootInActiveWindow();
    if (root != null && "com.android.systemui".equals(String.valueOf(root.getPackageName())))
      for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByText(TEXT))
        if (node.isVisibleToUser() && TEXT.equals(String.valueOf(node.getText()))) return node;
    return null;
  }

  // Never save the full shade. Verify the test text stayed in place across the screenshot.
  private static void captureAndClick(DeviceChecks t, UiAutomation ui) throws Exception {
    await("synthetic notification in System UI", () -> body(ui));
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
    // System UI sends the real contentIntent, including Android 15 launch restrictions and auto-cancel.
    while (node != null && !node.isClickable()) node = node.getParent();
    if (node == null || !node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
      throw new AssertionError("Could not click the test notification");
  }

  static void run(DeviceChecks t) throws Exception {
    Main main = t.mainForTest();
    UiAutomation ui = t.getUiAutomation();
    NotificationManager manager = main.getSystemService(NotificationManager.class);
    if (Build.VERSION.SDK_INT != 35 || !("ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE))
        || manager.areNotificationsEnabled() || active(manager) != null
        || !"true".equals(t.eval("!demo && !hosts.length && !!document.querySelector('.welcome') && localStorage.notify == null")))
      throw new AssertionError("Requires a fresh Android 15 CI AVD");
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
      t.eval("call('notify',{id:" + JSONObject.quote(ID) + ",text:" + JSONObject.quote(TEXT) + "});true");
      Notification n = await("foreground bridge notification", () -> active(manager));
      if (!"agents".equals(n.getChannelId()) || !TEXT.equals(String.valueOf(n.extras.getCharSequence(Notification.EXTRA_TEXT)))
          || n.visibility != Notification.VISIBILITY_PRIVATE || (n.flags & Notification.FLAG_AUTO_CANCEL) == 0
          || n.contentIntent == null || !main.getPackageName().equals(n.contentIntent.getCreatorPackage()))
        throw new AssertionError("Unexpected notification payload or PendingIntent");
      if (!ui.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)) throw new AssertionError("Home failed");
      waitWindow(t, false);
      if (active(manager) == null) throw new AssertionError("Notification disappeared after Home");
      shade = ui.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);
      if (!shade) throw new AssertionError("Could not expand notification shade");
      captureAndClick(t, ui);
      waitWindow(t, true);
      shade = false;
      await("System UI auto-cancel", () -> active(manager) == null ? Boolean.TRUE : null);
      t.waitFor("!document.hidden && " + SWITCH + " === 'true'");
      t.named("运行时状态通知");
      t.waitFor("localStorage.notify === '0' && " + SWITCH + " === 'false'");
    } finally {
      manager.cancel(ID.hashCode());
      if (shade) {
        ui.performGlobalAction(AccessibilityService.GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE);
        SystemClock.sleep(1000);
      }
      t.eval("localStorage.removeItem('notify');welcome()");
    }
    t.waitFor("document.querySelector('.welcome') && localStorage.notify == null");
    t.pass("Foreground local notification survived Home, opened Heeler and auto-cancelled");
  }
}
