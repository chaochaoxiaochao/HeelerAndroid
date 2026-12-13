package dev.heeler;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.net.Uri;
import android.provider.MediaStore;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import java.io.OutputStream;

/** Only the picker UI is replaced. Real content URI, PNG decoder, QR reader and pairing form. */
final class AlbumChecks {
  private static void pick(DeviceChecks t, Uri image) throws Exception {
    IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
    filter.addCategory(Intent.CATEGORY_OPENABLE);
    filter.addDataType("image/*");
    Instrumentation.ActivityResult reply = image == null
      ? new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null)
      : new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(image));
    Instrumentation.ActivityMonitor monitor = t.addMonitor(filter, reply, true);
    try {
      t.named("从相册选择二维码");
      t.waitFor("document.querySelector('#code') == null || " +
        "!document.querySelector('button[aria-label=从相册选择二维码]').disabled");
      if (monitor.getHits() != 1) throw new AssertionError("Expected a single image picker request");
    } finally {
      t.removeMonitor(monitor);
    }
  }

  private static void write(ContentResolver resolver, Uri uri, boolean valid) throws Exception {
    int n = 640;
    BitMatrix matrix = new QRCodeWriter().encode(ScannerChecks.CODE, BarcodeFormat.QR_CODE, n, n);
    int[] pixels = new int[n*n];
    for (int i=0; i<pixels.length; i++)
      pixels[i] = valid && matrix.get(i % n, i / n) ? 0xff000000 : 0xffffffff;
    Bitmap bitmap = Bitmap.createBitmap(pixels, n, n, Bitmap.Config.ARGB_8888);
    try (OutputStream stream = resolver.openOutputStream(uri, "wt")) {
      if (stream == null || !bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream))
        throw new AssertionError("Could not write test QR");
    } finally { bitmap.recycle(); }
  }

  static void run(DeviceChecks t) throws Exception {
    ContentResolver resolver = t.mainForTest().getContentResolver();
    ContentValues values = new ContentValues();
    values.put(MediaStore.Images.Media.DISPLAY_NAME, "Heeler-QR-fixture.png");
    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
    values.put(MediaStore.Images.Media.IS_PENDING, 1);
    Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
    if (uri == null) throw new AssertionError("MediaStore insert failed");
    try {
      t.named("导入配对码");
      pick(t, null);
      t.waitFor("!!document.querySelector('#code') && !hosts.length");
      write(resolver, uri, false);
      t.eval("document.querySelector('#toast').textContent=''");
      pick(t, uri);
      t.waitFor("!!document.querySelector('#code') && !!document.querySelector('#toast').textContent && !hosts.length");
      write(resolver, uri, true);
      pick(t, uri);
      t.waitFor("document.querySelector('select#addr')?.value==='192.0.2.12' && !hosts.length && " +
        "document.querySelector('#user')?.value==='camera' && document.querySelector('#port')?.value==='2207'");
      t.capture("32-album");
      t.named("关闭");
      t.waitFor("document.querySelector('.welcome') && !overlay.childElementCount && !hosts.length");
      t.pass("Album picker cancellation, blank PNG and real content URI QR decode without pairing");
    } finally {
      resolver.delete(uri, null, null);
    }
  }
}
