package dev.heeler

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.text.TextUtils
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.security.MessageDigest

/**
 * Shows one file from a host: a page with its scripts, a picture, or text. It has a WebView of its own, because the app's
 * bridge reaches every frame of the main one: nothing in here can call the app or read its pages.
 */
class Preview(private val context: Activity, path: String, bytes: ByteArray, dark: Boolean, private val closed: () -> Unit) :
    Dialog(context, android.R.style.Theme_Material_NoActionBar) {

    private val web = WebView(context)

    init {
        val name = path.substringAfterLast('/')
        val back = if (dark) Color.BLACK else Color.WHITE
        val ink = if (dark) Color.WHITE else Color.BLACK
        val unit = context.resources.displayMetrics.density
        val bar = LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding((6 * unit).toInt(), 0, (16 * unit).toInt(), 0)
            addView(Button(context, null, android.R.attr.borderlessButtonStyle).apply {
                text = "完成"
                isAllCaps = false
                setTextColor(Color.parseColor(if (dark) "#4db5ff" else "#0067b3"))
                setOnClickListener { dismiss() }
            })
            addView(TextView(context).apply {
                text = name
                textSize = 16f
                typeface = Typeface.DEFAULT_BOLD
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.MIDDLE
                setTextColor(ink)
            }, LinearLayout.LayoutParams(0, -2, 1f))
        }
        setContentView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(back)
            addView(bar, LinearLayout.LayoutParams(-1, (52 * unit).toInt()))
            addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
            setOnApplyWindowInsetsListener { view: View, insets: WindowInsets ->
                @Suppress("DEPRECATION")
                if (Build.VERSION.SDK_INT >= 30) {
                    val at = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                    view.setPadding(at.left, at.top, at.right, at.bottom)
                } else view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                insets
            }
        })
        window?.apply {
            setLayout(-1, -1)
            @Suppress("DEPRECATION")
            decorView.systemUiVisibility = if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            @Suppress("DEPRECATION")
            statusBarColor = back
            @Suppress("DEPRECATION")
            navigationBarColor = back
        }
        setOnDismissListener { web.destroy(); closed() }
        show(path, name, bytes, dark)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun show(path: String, name: String, bytes: ByteArray, dark: Boolean) {
        web.settings.apply {
            javaScriptEnabled = true
            // A page that remembers something, such as a game's best score, keeps it apart from other files.
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
        }
        val own = MessageDigest.getInstance("SHA-256").digest(path.toByteArray()).take(12).joinToString("") { "%02x".format(it) }
        val origin = "https://$own.preview.invalid/"
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.hasGesture() && request.isForMainFrame && !request.url.toString().startsWith(origin)) openLink(context, request.url)
                return true
            }

            // Other files the page asks for next to itself are not fetched from the host.
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (request.url.host == Uri.parse(origin).host) WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), "".byteInputStream()) else null

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                dismiss()
                return true
            }
        }
        val image = imageType(name)
        val colors = if (dark) "background:#000;color:#eee" else "background:#fff;color:#111"
        val head = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
        val page = when {
            image != null -> "$head<body style='margin:0;min-height:100vh;display:grid;place-items:center;$colors'><img style='max-width:100%' src='data:$image;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}'>"
            name.matches(Regex("(?i).*\\.html?")) -> bytes.toString(Charsets.UTF_8)
            else -> "$head<pre style='margin:0;padding:12px;font:13px/1.55 monospace;white-space:pre-wrap;overflow-wrap:anywhere;$colors'>${TextUtils.htmlEncode(bytes.toString(Charsets.UTF_8))}</pre>"
        }
        web.loadDataWithBaseURL(origin, page, "text/html", "UTF-8", null)
    }

    companion object {
        private val images = mapOf("png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif", "webp" to "image/webp", "svg" to "image/svg+xml")

        fun imageType(name: String) = images[name.substringAfterLast('.', "").lowercase()]

        /** Hands an address to the user's browser. */
        fun openLink(context: Activity, link: Uri) {
            if (link.scheme != "https" && link.scheme != "http") return
            try {
                context.startActivity(Intent(Intent.ACTION_VIEW, link))
            } catch (_: ActivityNotFoundException) {
                android.widget.Toast.makeText(context, "手机上没有能打开链接的浏览器", android.widget.Toast.LENGTH_SHORT).show()
            }
        }
    }
}
