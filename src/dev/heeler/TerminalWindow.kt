package dev.heeler

import android.graphics.Color
import android.os.Build
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.WindowInsets
import android.webkit.WebView
import android.widget.FrameLayout

/** Owns the Activity's IME transitions and the system's floating text-selection toolbar. */
class TerminalWindow(private val owner: Main) {
    private var imeVisible = false
    private var selection: ActionMode? = null

    fun attach(view: WebView) {
        val root = FrameLayout(owner)
        root.addView(view)
        view.setBackgroundColor(Color.BLACK)
        owner.setContentView(root)
        if (Build.VERSION.SDK_INT < 30) return // adjustResize on earlier releases
        owner.window.setDecorFitsSystemWindows(false)
        root.setOnApplyWindowInsetsListener { container, insets ->
            val ime = WindowInsets.Type.ime()
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or ime)
            container.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            val now = insets.isVisible(ime)
            if (imeVisible && !now && active(view)) view.evaluateJavascript("window.imeDismissed?.()", null)
            imeVisible = now
            WindowInsets.CONSUMED
        }
        root.requestApplyInsets()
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
