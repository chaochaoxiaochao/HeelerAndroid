package dev.heeler;

import android.app.*;
import android.graphics.Color;
import android.hardware.Camera;
import android.os.Handler;
import android.os.Looper;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

/** Live preview; preview frames stay in memory and are never saved. */
@SuppressWarnings("deprecation")
final class Scanner extends Dialog implements SurfaceHolder.Callback, Camera.PreviewCallback {

  private final Handler ui = new Handler(Looper.getMainLooper());
  final Executor executor;
  final Consumer<String> callback;
  Camera camera;
  boolean finished;

  Scanner(Activity context, Executor executor, Consumer<String> callback) {
    super(context, android.R.style.Theme_Material_NoActionBar_Fullscreen);
    this.executor = executor;
    this.callback = callback;
    LinearLayout layout = new LinearLayout(context);
    layout.setOrientation(LinearLayout.VERTICAL);
    layout.setBackgroundColor(Color.BLACK);
    SurfaceView view = new SurfaceView(context);
    view.getHolder().addCallback(this);
    layout.addView(view, new LinearLayout.LayoutParams(-1, 0, 1));
    Button close = new Button(context);
    close.setText("将配对码对准镜头  ·  取消");
    close.setOnClickListener(v -> cancel());
    layout.addView(close, new LinearLayout.LayoutParams(-1, -2));
    setContentView(layout);
    setOnCancelListener(d -> finish(""));
  }

  void finish(String result) {
    if (finished) return;
    finished = true;
    release();
    dismiss();
    callback.accept(result);
  }

  void release() {
    if (camera != null) {
      Camera old = camera;
      camera = null;
      try {
        old.setPreviewCallback(null);
        old.stopPreview();
      } catch (RuntimeException ignored) {
      } finally {
        old.release();
      }
    }
  }

  @Override
  public void surfaceCreated(SurfaceHolder holder) {
    try {
      camera = Camera.open();
      Camera.Parameters p = camera.getParameters();
      Camera.Size best = null;
      for (Camera.Size s : p.getSupportedPreviewSizes())
        if (
          s.width <= 1920 && (best == null || Math.abs(s.width - 1280) < Math.abs(best.width - 1280))
        ) best = s;
      if (best != null) p.setPreviewSize(best.width, best.height);
      List<String> focusModes = p.getSupportedFocusModes();
      if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
        p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
      camera.setParameters(p);
      Camera.CameraInfo info = new Camera.CameraInfo();
      Camera.getCameraInfo(0, info);
      int angle = getWindow().getWindowManager().getDefaultDisplay().getRotation() * 90;
      camera.setDisplayOrientation((info.orientation - angle + 360) % 360);
      camera.setPreviewDisplay(holder);
      camera.startPreview();
      capture();
    } catch (Exception e) {
      Toast.makeText(getContext(), "相机不可用，请从相册选择二维码。", Toast.LENGTH_LONG).show();
      finish("");
    }
  }

  void capture() {
    if (camera == null || finished) return;
    try {
      camera.setOneShotPreviewCallback(this);
    } catch (RuntimeException error) {
      finish("");
    }
  }

  @Override
  public void onPreviewFrame(byte[] bytes, Camera c) {
    if (finished || camera != c || c == null || bytes == null) return;
    try {
      Camera.Size s = c.getParameters().getPreviewSize();
      executor.execute(() -> {
        String found = decodeFrame(bytes, s.width, s.height);
        // A cancel can detach the dialog while the worker is decoding.
        ui.post(() -> {
          if (finished || camera != c) return;
          if (found != null) finish(found);
          else capture();
        });
      });
    } catch (RuntimeException error) {
      finish("");
    }
  }

  /** Read the Y plane of a preview frame. A miss keeps the scanner running. */
  static String decodeFrame(byte[] bytes, int width, int height) {
    if (bytes == null || width <= 0 || height <= 0 || (long) width * height > bytes.length) return null;
    try {
      LuminanceSource src = new PlanarYUVLuminanceSource(bytes, width, height, 0, 0, width, height, false);
      for (int i = 0; i < 2; i++) {
        try {
          BinaryBitmap img = new BinaryBitmap(new HybridBinarizer(i == 0 ? src : src.invert()));
          return new com.google.zxing.qrcode.QRCodeReader()
            .decode(img, Collections.singletonMap(DecodeHintType.TRY_HARDER, true))
            .getText();
        } catch (ReaderException ignored) {}
      }
    } catch (RuntimeException ignored) {}
    return null;
  }

  @Override
  public void surfaceDestroyed(SurfaceHolder holder) {
    release();
  }

  @Override
  public void surfaceChanged(SurfaceHolder holder, int f, int w, int h) {}
}
