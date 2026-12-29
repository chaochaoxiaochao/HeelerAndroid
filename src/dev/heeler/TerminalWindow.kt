package dev.heeler

import android.graphics.Color
import android.os.Build
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.WebView
import android.widget.FrameLayout

/** Owns the Activity's IME transitions and the system's floating text-selection toolbar. */
class TerminalWindow(private val owner: Main) {
    private var imeVisible = false
    private var selection: ActionMode? = null
    private lateinit var root: FrameLayout
    private var lastSurface: Int? = null

    fun attach(view: WebView) {
        root = FrameLayout(owner)
        root.addView(view)
        view.setBackgroundColor(Color.BLACK)
        owner.setContentView(root)
        applySurface(Color.BLACK)
        if (Build.VERSION.SDK_INT < 30) return // adjustResize on earlier releases
        owner.window.setDecorFitsSystemWindows(false)
        root.setOnApplyWindowInsetsListener { container, insets ->
            val ime = WindowInsets.Type.ime()
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or ime)
            container.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            val now = insets.isVisible(ime)
            if (now != imeVisible && active(view)) view.evaluateJavascript(
                if (now) "window.imeShown?.()" else "window.imeDismissed?.()",
                null,
            )
            imeVisible = now
            WindowInsets.CONSUMED
        }
        root.requestApplyInsets()
    }

    @Suppress("DEPRECATION")
    fun applySurface(background: Int) {
        if (lastSurface == background) return
        lastSurface = background
        val window = owner.window
        root.setBackgroundColor(background)
        val light = Color.luminance(background) > 0.179f
        if (Build.VERSION.SDK_INT >= 30) {
            val mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (light) mask else 0, mask)
            window.isNavigationBarContrastEnforced = false
            // When drawing edge to edge, the inset area belongs to root.
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
        } else {
            val mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            val current = window.decorView.systemUiVisibility
            window.decorView.systemUiVisibility = if (light) current or mask else current and mask.inv()
            window.statusBarColor = background
            window.navigationBarColor = background
        }
    }

    private fun active(view: WebView) = !owner.closed && owner.web === view

    fun started(mode: ActionMode) {
        val view = owner.web ?: return
        if (mode.type != ActionMode.TYPE_FLOATING || !active(view)) return
        selection = mode
        view.evaluateJavascript("window.chatSelectionToken?.()") { token ->
            // Only numeric handles may cross back into script. Never interpolate selected content.
            if (selection !== mode || !active(view) || token == null ||
                !token.matches(Regex("\"[0-9]+:[0-9]+:[0-9]+\""))) return@evaluateJavascript
            fun item(label: String, code: Boolean) {
                val action = mode.menu.add(Menu.NONE, View.generateViewId(), Menu.NONE, label)
                action.setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM)
                action.setOnMenuItemClickListener {
                    if (selection === mode && active(view)) {
                        view.evaluateJavascript("window.copyChatSelection?.($token,$code)") {
                            if (selection === mode && active(view)) mode.finish()
                        }
                    }
                    true
                }
            }
            item("复制消息", false)
            if (!token.endsWith(":0\"")) item("复制代码", true)
            mode.invalidate()
        }
    }

    fun finished(mode: ActionMode) {
        if (selection === mode) selection = null
    }
}
