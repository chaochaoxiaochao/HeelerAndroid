@file:Suppress("DEPRECATION")

package dev.heeler

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.hardware.Camera
import android.os.Handler
import android.os.Looper
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Toast
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.Collections
import java.util.concurrent.Executor
import java.util.function.Consumer
import kotlin.math.abs

/** Live preview; preview frames stay in memory and are never saved. */
class Scanner(
    context: Activity,
    @JvmField val executor: Executor,
    @JvmField val callback: Consumer<String>,
) : Dialog(context, android.R.style.Theme_Material_NoActionBar_Fullscreen),
    SurfaceHolder.Callback,
    Camera.PreviewCallback {

    private val ui = Handler(Looper.getMainLooper())
    @JvmField var camera: Camera? = null
    @JvmField var finished: Boolean = false

    init {
        val layout = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
        }
        val view = SurfaceView(context)
        view.holder.addCallback(this)
        layout.addView(view, LinearLayout.LayoutParams(-1, 0, 1f))
        val close = Button(context).apply {
            text = "将配对码对准镜头  ·  取消"
            setOnClickListener { cancel() }
        }
        layout.addView(close, LinearLayout.LayoutParams(-1, -2))
        setContentView(layout)
        setOnCancelListener { finish("") }
    }

    fun finish(result: String) {
        if (finished) return
        finished = true
        release()
        dismiss()
        callback.accept(result)
    }

    fun release() {
        val old = camera ?: return
        camera = null
        try {
            old.setPreviewCallback(null)
            old.stopPreview()
        } catch (_: RuntimeException) {
        } finally {
            old.release()
        }
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        try {
            val cam = Camera.open()
            camera = cam
            val p = cam.parameters
            var best: Camera.Size? = null
            for (s in p.supportedPreviewSizes) {
                if (s.width <= 1920 && (best == null || abs(s.width - 1280) < abs(best.width - 1280))) {
                    best = s
                }
            }
            if (best != null) p.setPreviewSize(best.width, best.height)
            val focusModes = p.supportedFocusModes
            if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE)) {
                p.focusMode = Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE
            }
            cam.parameters = p
            val info = Camera.CameraInfo()
            Camera.getCameraInfo(0, info)
            val angle = window!!.windowManager.defaultDisplay.rotation * 90
            cam.setDisplayOrientation((info.orientation - angle + 360) % 360)
            cam.setPreviewDisplay(holder)
            cam.startPreview()
            capture()
        } catch (_: Exception) {
            Toast.makeText(context, "相机不可用，请从相册选择二维码。", Toast.LENGTH_LONG).show()
            finish("")
        }
    }

    fun capture() {
        val cam = camera
        if (cam == null || finished) return
        try {
            cam.setOneShotPreviewCallback(this)
        } catch (_: RuntimeException) {
            finish("")
        }
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onPreviewFrame(bytes: ByteArray?, c: Camera?) {
        if (finished || camera !== c || c == null || bytes == null) return
        try {
            val s = c.parameters.previewSize
            executor.execute {
                val found = decodeFrame(bytes, s.width, s.height)
                // A cancel can detach the dialog while the worker is decoding.
                ui.post {
                    if (finished || camera !== c) return@post
                    if (found != null) finish(found) else capture()
                }
            }
        } catch (_: RuntimeException) {
            finish("")
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        release()
    }

    override fun surfaceChanged(holder: SurfaceHolder, f: Int, w: Int, h: Int) {}

    companion object {
        /** Read the Y plane of a preview frame. A miss keeps the scanner running. */
        @JvmStatic
        fun decodeFrame(bytes: ByteArray?, width: Int, height: Int): String? {
            if (bytes == null || width <= 0 || height <= 0 || width.toLong() * height > bytes.size) return null
            try {
                val src: LuminanceSource =
                    PlanarYUVLuminanceSource(bytes, width, height, 0, 0, width, height, false)
                for (i in 0 until 2) {
                    try {
                        val img = BinaryBitmap(HybridBinarizer(if (i == 0) src else src.invert()))
                        return QRCodeReader()
                            .decode(img, Collections.singletonMap(DecodeHintType.TRY_HARDER, true))
                            .text
                    } catch (_: ReaderException) {
                    }
                }
            } catch (_: RuntimeException) {
            }
            return null
        }
    }
}
