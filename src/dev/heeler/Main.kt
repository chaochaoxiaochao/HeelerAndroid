@file:Suppress("DEPRECATION")

package dev.heeler

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.speech.RecognizerIntent
import android.util.Size
import android.view.ActionMode
import android.view.HapticFeedbackConstants
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.io.BufferedReader
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStreamReader
import java.nio.charset.StandardCharsets.UTF_8
import java.security.KeyStore
import java.security.SecureRandom
import java.util.Base64
import java.util.Collections
import java.util.UUID
import java.util.concurrent.CancellationException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.function.BooleanSupplier
import java.util.function.Consumer
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

class Main : Activity() {

    @JvmField var web: WebView? = null
    lateinit var prefs: SharedPreferences
    lateinit var key: SecretKey
    @JvmField var device: Remote.Device? = null
    val pool: ExecutorService = Executors.newFixedThreadPool(8)
    val keys: ExecutorService = Executors.newSingleThreadExecutor()

    private val networkListener = NetworkMonitor.Listener { event, _ ->
        if (closed) return@Listener
        when (event) {
            NetworkMonitor.Event.LOST -> hostManager.onNetworkLost()
            NetworkMonitor.Event.AVAILABLE, NetworkMonitor.Event.CHANGED -> hostManager.onNetworkChanged()
        }
    }

    @JvmField
    val hostManager: HostConnectionManager<Remote> = HostConnectionManager(
        runtime = object : HostSessionRuntime<Remote> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<Remote> {
                val h = host(hostId)
                val jump = h.optString("jump")
                if (jump == hostId) throw IOException("Invalid jump host")
                val signIn = SignIn(hostId, h.optString("name", h.optString("addr")))
                val r = Remote(h, device!!, signIn)
                registerCancel.register(Runnable { r.cancel() })
                if (jump.isNotEmpty()) r.setJump(Jump(remote(jump).session))
                try {
                    if (!r.connect()) throw IOException("Host key verification required")
                } catch (e: Exception) {
                    if (e.message.toString().startsWith("Auth fail")) signIn.finish(false)
                    r.cancel()
                    throw e
                }
                signIn.finish(true)
                try {
                    r.init(h.optString("sock"))
                } catch (e: Exception) {
                    r.cancel()
                    throw e
                }
                return DialOutcome(r, r.home, r.socket)
            }

            override fun probe(session: Remote): Boolean = session.probe()

            override fun isAlive(session: Remote): Boolean = session.session.isConnected

            override fun disconnect(session: Remote) {
                session.cancel()
            }

            override fun jumpHostId(hostId: String): String = try {
                if (prefs.contains("h$hostId")) host(hostId).optString("jump") else ""
            } catch (_: Exception) {
                ""
            }

            override fun onStateChanged(hostId: String, snapshot: HostSessionStateMachine.Snapshot) {
                try {
                    emit(
                        "hostState",
                        JSONObject()
                            .put("id", hostId)
                            .put("phase", snapshot.phase)
                            .put("connGen", snapshot.connGen)
                            .put("attempt", snapshot.attempt)
                            .put("wasOnline", snapshot.wasOnline)
                            .put("home", snapshot.home)
                            .put("socket", snapshot.socket)
                            .put("error", snapshot.error)
                            .put("probing", snapshot.probing)
                            .put("offline", snapshot.offline)
                    )
                } catch (_: JSONException) {
                }
            }
        },
        log = { hostId, msg -> ConnLog.record(hostId, msg) }
    )

    @JvmField val terminals: MutableMap<String, Remote.Terminal> = ConcurrentHashMap()
    private val terminalSlots: MutableMap<String, Semaphore> = ConcurrentHashMap()
    private val pendingScrollInput: MutableMap<String, StringBuilder> = ConcurrentHashMap()
    @Volatile private var streamPort: WebMessagePort? = null
    private var pendingStreamPort: WebMessagePort? = null
    // Allocate a ticket in bridge call order, before work can be reordered by the pool.
    internal val hostTickets = HashMap<String, Int>()
    @JvmField @Volatile var closed: Boolean = false
    private val terminalWindow = TerminalWindow(this)
    private var picker: Int = 0
    private val updater by lazy { Updater(this) { stage, done, total -> emit("updateProgress", stage, done, total) } }
    @Volatile private var updateReply: Int = 0
    private var pending: JSONObject? = null
    private var cameraPhotoRequest: Int = 0
    private var cameraPhotoPending: JSONObject? = null
    private var cameraPhotoUri: Uri? = null
    private val attachments: MutableMap<String, Attachment> = ConcurrentHashMap()
    private val uploads: ExecutorService = Executors.newSingleThreadExecutor()

    class Attachment(
        val host: String,
        val uri: Uri,
        val name: String,
        val size: Long,
    ) {
        @Volatile var cancelled: Boolean = false
    }

    private var pendingAgentTap: Intent? = null
    private var pageReady: Boolean = false
    private var tapSerial: Int = 0

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        // Keep the current SSH session, terminal viewport and unsent draft alive.
        if (!closed) web?.evaluateJavascript("window.systemAppearanceChanged?.()", null)
    }

    override fun onActionModeStarted(mode: ActionMode?) {
        super.onActionModeStarted(mode)
        if (mode != null) terminalWindow.started(mode)
    }

    override fun onActionModeFinished(mode: ActionMode?) {
        if (mode != null) terminalWindow.finished(mode)
        super.onActionModeFinished(mode)
    }

    override fun onCreate(bundle: Bundle?) {
        super.onCreate(bundle)
        val view = WebView(this)
        web = view
        terminalWindow.attach(view)
        val provider = WebView.getCurrentWebViewPackage()
        if (provider == null || !provider.versionName.orEmpty().matches(Regex("([9][2-9]|[1-9][0-9]{2,})[.].*"))) {
            AlertDialog.Builder(this)
                .setMessage("请更新 Android System WebView 或 Chrome 至 92 以上再启动。")
                .setPositiveButton("确定") { _, _ -> finish() }
                .show()
            return
        }
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            saveFormData = false
        }
        view.webViewClient = object : WebViewClient() {
            override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (v !== web) return true
                releaseSession()
                if (!isFinishing && !isDestroyed) {
                    AlertDialog.Builder(this@Main)
                        .setTitle("页面渲染已停止")
                        .setMessage("Android System WebView 意外退出，连接已关闭。请检查 WebView 更新后重试。未发送的草稿无法恢复。")
                        .setPositiveButton("重新打开") { _, _ -> recreate() }
                        .setNegativeButton("退出") { _, _ -> finish() }
                        .setOnCancelListener { finish() }
                        .show()
                }
                return true
            }

            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean = true

            override fun onPageFinished(v: WebView, url: String?) {
                if (!closed && v === web && url?.startsWith(ROOT) == true) {
                    setupStreamPort(v)
                }
            }

            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse {
                val url = r.url.toString()
                if (url.startsWith(ROOT)) {
                    val file = url.substring(ROOT.length)
                    if (file.matches(Regex("[a-zA-Z0-9_-]+\\.(js|html|png|css|svg|ttf)"))) {
                        try {
                            val ext = file.substring(file.lastIndexOf('.') + 1)
                            val mime = when (ext) {
                                "ttf" -> "font/ttf"
                                "svg" -> "image/svg+xml"
                                "js" -> "application/javascript"
                                "png" -> "image/png"
                                else -> "text/$ext"
                            }
                            return WebResourceResponse(mime, "UTF-8", assets.open(file))
                        } catch (_: IOException) {
                        }
                    }
                }
                return WebResourceResponse("text/plain", "UTF-8", null)
            }
        }
        prefs = getSharedPreferences("hosts", MODE_PRIVATE)
        try {
            val store = KeyStore.getInstance("AndroidKeyStore")
            store.load(null)
            var existing = store.getKey("heeler", null) as? SecretKey
            if (existing == null) {
                val g = KeyGenerator.getInstance("AES", "AndroidKeyStore")
                g.init(
                    KeyGenParameterSpec.Builder(
                        "heeler",
                        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
                    )
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build()
                )
                existing = g.generateKey()
            }
            key = existing
            if (!prefs.contains("seed")) {
                val seed = ByteArray(32)
                SecureRandom().nextBytes(seed)
                save("seed", seed)
            }
            device = Remote.Device(read("seed"))
        } catch (e: Exception) {
            AlertDialog.Builder(this)
                .setMessage("Android Keystore: ${e.message}")
                .setPositiveButton("OK") { _, _ -> finish() }
                .show()
            return
        }
        ConnLog.init(this)
        // An update that a crash cut off starts over.
        Updater.begin(this)
        AgentStatus.ensureChannels(this)
        PushService.resumeEnabled(this)
        if (bundle == null && AgentNotification.isTap(intent)) pendingAgentTap = intent
        PushService.cancelReplayNotices(this)
        view.addJavascriptInterface(Bridge(), "Android")
        view.loadUrl("${ROOT}index.html")
        NetworkMonitor.addListener(this, networkListener)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        PushService.cancelReplayNotices(this)
        if (!closed && AgentNotification.isTap(intent)) {
            pendingAgentTap = intent
            deliverAgentTap()
        }
    }

    // Cold launch waits for boot and its host inventory. A later tap wins
    // even if the earlier decryption was still running on a worker.
    private fun deliverAgentTap() {
        if (closed || !pageReady || pendingAgentTap == null) return
        val tap = pendingAgentTap!!
        pendingAgentTap = null
        val serial = ++tapSerial
        pool.execute {
            val target = AgentNotification.resolve(this, key, tap)
            if (target != null) {
                runOnUiThread {
                    if (!closed && serial == tapSerial) emit("openAgentNotification", target)
                }
            }
        }
    }

    private fun setupStreamPort(view: WebView) {
        streamPort = null
        try {
            pendingStreamPort?.close()
        } catch (_: Exception) {
        }
        pendingStreamPort = null
        try {
            val ports = view.createWebMessageChannel()
            val local = ports[0]
            pendingStreamPort = local
            local.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                override fun onMessage(port: WebMessagePort, message: WebMessage) {
                    if (closed) return
                    val data = message.data ?: return
                    if (data == "ready") {
                        if (pendingStreamPort === port) streamPort = port
                        return
                    }
                    // Fire-and-forget scroll/wheel input ("i:<tid>:<payload>")
                    // coalesces bursts queued behind an active SSH write into
                    // one packet, avoiding JSON and window.reply() overhead.
                    if (data.startsWith("i:")) {
                        val sep = data.indexOf(':', 2)
                        if (sep > 2) {
                            val targetTid = data.substring(2, sep)
                            val payload = data.substring(sep + 1)
                            if (payload.isNotEmpty()) {
                                val scheduleDrain = synchronized(pendingScrollInput) {
                                    val existing = pendingScrollInput[targetTid]
                                    if (existing != null) {
                                        existing.append(payload)
                                        false
                                    } else {
                                        pendingScrollInput[targetTid] = StringBuilder(payload)
                                        true
                                    }
                                }
                                if (scheduleDrain) {
                                    try {
                                        keys.execute {
                                            val merged = synchronized(pendingScrollInput) {
                                                pendingScrollInput.remove(targetTid)?.toString()
                                            }
                                            if (!closed && !merged.isNullOrEmpty()) {
                                                try {
                                                    terminals[targetTid]?.send(merged)
                                                } catch (_: Exception) {
                                                }
                                            }
                                        }
                                    } catch (_: RejectedExecutionException) {
                                        synchronized(pendingScrollInput) { pendingScrollInput.remove(targetTid) }
                                    }
                                }
                            }
                        }
                        return
                    }
                    terminalSlots[data]?.release()
                }
            })
            view.postWebMessage(WebMessage("heeler-pty-port", arrayOf(ports[1])), Uri.parse(ROOT))
        } catch (_: Exception) {
            streamPort = null
        }
    }

    @Throws(Exception::class)
    fun save(id: String, data: ByteArray) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key)
        val b = Base64.getEncoder()
        if (!prefs.edit()
                .putString(id, "${b.encodeToString(c.iv)}.${b.encodeToString(c.doFinal(data))}")
                .commit()
        ) {
            throw IOException("Storage error")
        }
    }

    @Throws(Exception::class)
    fun read(id: String): ByteArray = readStored(prefs, key, id)

    @Throws(Exception::class)
    fun host(id: String): JSONObject = JSONObject(String(read("h$id"), UTF_8))

    @Throws(JSONException::class)
    fun summary(h: JSONObject): JSONObject {
        h.put("hasPassword", h.optString("password").isNotEmpty())
        h.remove("password")
        h.remove("seed")
        h.remove("exp")
        h.put("savedSignIn", prefs.contains("k${h.optString("id")}"))
        return h
    }

    fun emit(fn: String, vararg args: Any?) {
        val a = JSONArray()
        for (x in args) a.put(x)
        val js = "window.$fn.apply(null,$a)"
        runOnUiThread {
            if (!closed) web?.evaluateJavascript(js, null)
        }
    }

    fun fail(n: Int, e: Exception) {
        emit("reply", n, null, e.message ?: e.toString())
    }

    @Throws(IOException::class)
    fun remote(id: String): Remote {
        val r = hostManager.activeSession(id) ?: throw IOException("SSH disconnected")
        if (!r.session.isConnected) {
            hostManager.reportTransportLost(id, r, "SSH disconnected")
            throw IOException("SSH disconnected")
        }
        return r
    }

    private inline fun <T> withRemote(id: String, block: (Remote) -> T): T {
        val r = remote(id)
        return try {
            block(r)
        } catch (e: Exception) {
            hostManager.reportCallFailure(id, r, e)
            throw e
        }
    }

    @Throws(IOException::class)
    fun requireCurrent(id: String, ticket: Int) {
        if (closed || hostTickets[id] != ticket) throw IOException("连接已取消")
    }

    private val signIns: MutableMap<Int, CompletableFuture<JSONObject?>> = ConcurrentHashMap()
    private val signInSerial = AtomicInteger()

    fun savedAnswers(id: String): JSONObject = try {
        if (prefs.contains("k$id")) JSONObject(String(read("k$id"), UTF_8)) else JSONObject()
    } catch (_: Exception) {
        JSONObject()
    }

    // One sign-in to a Host. A remembered answer is given at most once per
    // sign-in, saved only after the sign-in succeeds and forgotten if it fails.
    // Answers the server hides while typing are never saved.
    internal inner class SignIn(private val id: String, private val host: String) : Remote.Asker {
        private val saved: JSONObject = savedAnswers(id)
        private val fromSaved = HashSet<String>()
        private val toSave = JSONObject()

        override fun ask(
            name: String?,
            instruction: String?,
            prompts: Array<String>?,
            echo: BooleanArray?,
        ): Array<String>? {
            if (prompts == null || prompts.isEmpty()) return emptyArray()
            val echoFlags = echo ?: BooleanArray(prompts.size)
            var visible = true
            for (e in echoFlags) visible = visible && e
            val question = "$name\n$instruction\n${prompts.joinToString("\n")}"
            val known = saved.optJSONArray(question)
            if (visible && known != null && known.length() == prompts.size && fromSaved.add(question)) {
                return Array(prompts.size) { i -> known.optString(i) }
            }
            val request = signInSerial.incrementAndGet()
            val reply = CompletableFuture<JSONObject?>()
            signIns[request] = reply
            return try {
                if (closed) return null
                emit(
                    "signInPrompt",
                    request,
                    host,
                    name,
                    instruction,
                    JSONArray(prompts.toList()),
                    JSONArray(echoFlags),
                    visible
                )
                val answer = reply.get(150, TimeUnit.SECONDS)
                val values = answer?.optJSONArray("answers")
                if (values == null || values.length() != prompts.size) return null
                val answers = Array(prompts.size) { i -> values.optString(i) }
                if (visible && answer.optBoolean("remember")) toSave.put(question, values)
                answers
            } catch (_: Exception) {
                null
            } finally {
                signIns.remove(request)
                emit("signInClosed", request)
            }
        }

        fun finish(succeeded: Boolean) {
            try {
                synchronized(signIns) {
                    val current = savedAnswers(id)
                    if (succeeded) {
                        val k = toSave.keys()
                        while (k.hasNext()) {
                            val q = k.next()
                            current.put(q, toSave.get(q))
                        }
                    } else {
                        for (q in fromSaved) current.remove(q)
                    }
                    if (current.length() == 0) prefs.edit().remove("k$id").commit()
                    else save("k$id", current.toString().toByteArray(UTF_8))
                }
            } catch (_: Exception) {
            }
        }
    }

    @Throws(Exception::class)
    fun connect(h: JSONObject, ticket: Int): Any {
        val id = h.getString("id")
        synchronized(hostTickets) {
            requireCurrent(id, ticket)
            if (h.optBoolean("keepPassword")) {
                val saved = host(id)
                for (field in arrayOf("addr", "port", "user", "fp", "jump")) {
                    if (saved.optString(field) != h.optString(field)) {
                        throw IOException("连接信息已变动，请重新输入密码")
                    }
                }
                h.put("password", saved.getString("password"))
            }
            h.remove("keepPassword")
        }
        // Synchronous add / edit / pair flow (needs verify prompt and atomic save).
        val jump = h.optString("jump")
        if (jump == id) throw IOException("Invalid jump host")
        if (h.has("seed")) {
            if (h.getLong("exp") <= System.currentTimeMillis() / 1000 || h.optString("fp").isEmpty()) {
                throw IOException("Invalid or expired QR")
            }
            h.put("hasPassword", h.optString("password").isNotEmpty())
            h.remove("password")
            val boot = Remote(
                h,
                Remote.Device(Base64.getUrlDecoder().decode(h.getString("seed"))),
                SignIn(id, h.optString("name", h.optString("addr")))
            )
            if (jump.isNotEmpty()) boot.setJump(Jump(remote(jump).session))
            try {
                if (!boot.connect()) throw IOException("Missing fingerprint")
                synchronized(hostTickets) { requireCurrent(id, ticket) }
                boot.enroll(device!!)
            } finally {
                boot.cancel()
            }
            h.remove("seed")
            h.remove("exp")
        }
        val signIn = SignIn(id, h.optString("name", h.optString("addr")))
        val r = Remote(h, device!!, signIn)
        try {
            if (jump.isNotEmpty()) r.setJump(Jump(remote(jump).session))
            try {
                if (!r.connect()) return JSONObject().put("verify", r.pin.found)
            } catch (e: Exception) {
                if (e.message.toString().startsWith("Auth fail")) signIn.finish(false)
                throw e
            }
            signIn.finish(true)
            r.init(h.optString("sock"))
            synchronized(hostTickets) {
                requireCurrent(id, ticket)
                if (prefs.contains("h$id")) {
                    val before = host(id)
                    for (field in arrayOf("addr", "port", "user", "fp", "sock", "herdr", "jump")) {
                        if (before.optString(field) == h.optString(field)) continue
                        PushService.invalidate(this, id, true)
                        break
                    }
                }
                save("h$id", h.toString().toByteArray(UTF_8))
            }
            hostManager.adoptConnected(id, r, r.home, r.socket)
            return summary(h).put("home", r.home).put("socket", r.socket)
        } finally {
            if (hostManager.activeSession(id) !== r) r.cancel()
        }
    }

    @Throws(Exception::class)
    fun action(op: String, p: JSONObject, ticket: Int): Any {
        val id = p.optString("id")
        val t = p.optString("tid")
        return when (op) {
            "uploadCancel" -> {
                attachments.remove(p.getString("token"))?.cancelled = true
                true
            }
            "uploadRetry" -> {
                val token = p.getString("token")
                val a = attachments[token] ?: throw IOException("The attachment is no longer available")
                startUpload(token, a)
                true
            }
            "uploadPreview" -> {
                val a = attachments[p.getString("token")]
                    ?: throw IOException("The attachment is no longer available")
                val src = ImageDecoder.createSource(contentResolver, a.uri)
                val b = ImageDecoder.decodeBitmap(src) { d, info, _ ->
                    d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    val max = maxOf(info.size.width, info.size.height)
                    if (max > 1280) d.setTargetSampleSize(1 + max / 1280)
                }
                val out = ByteArrayOutputStream()
                b.compress(Bitmap.CompressFormat.JPEG, 88, out)
                "data:image/jpeg;base64," + android.util.Base64.encodeToString(
                    out.toByteArray(),
                    android.util.Base64.NO_WRAP
                )
            }
            "licenses" -> readLicenses()
            "list" -> {
                val a = JSONArray()
                for (k in prefs.all.keys) {
                    if (k.startsWith("h")) a.put(summary(host(k.substring(1))))
                }
                JSONObject().put("hosts", a).put("pub", device!!.line())
            }
            "connect" -> connect(p, ticket)
            "pushSubscribe" -> PushService.subscribe(this, id)
            "pushUnsubscribe" -> PushService.unsubscribe(this, id)
            "pushPause" -> {
                PushService.invalidate(this, id, false)
                true
            }
            "pushAcknowledge" -> PushService.acknowledge(this, id, p.getString("receipt"))
            "connected" -> hostManager.isConnected(id, p.optBoolean("probe"))
            "delete", "disconnect" -> {
                val deleting = op == "delete"
                synchronized(hostTickets) {
                    requireCurrent(id, ticket)
                    if (deleting) {
                        PushService.invalidate(this, id, true)
                        if (!prefs.edit().remove("h$id").remove("k$id").commit()) {
                            throw IOException("删除失败")
                        }
                    }
                }
                if (deleting) {
                    hostManager.delete(id)
                    UsageWidget.clear(this)
                } else {
                    hostManager.pause(id)
                }
                true
            }
            "pinUsageWidget" -> UsageWidget.pin(this)
            "clearUsageWidget" -> {
                UsageWidget.clear(this)
                true
            }
            "usageWidget" -> {
                if (hostManager.activeSession(id) == null) false else UsageWidget.publish(this, p)
            }
            "coreRpc" -> withRemote(id) { r ->
                r.requestRpc(
                    p.getString("socket"),
                    p.getString("method"),
                    p.getJSONObject("params"),
                    true
                )
            }
            "rpc" -> withRemote(id) {
                it.requestRpc(p.optString("socket").ifEmpty { it.socket }, p.getString("method"), p.getJSONObject("params"), false)
            }
            "exec" -> withRemote(id) { it.exec(p.getString("cmd")) }
            "picture" -> {
                val path = p.getString("path")
                val type = Preview.imageType(path) ?: throw IOException("这不是图片")
                val bytes = withRemote(id) { it.read(path) }
                if (bytes.size > 6 * 1024 * 1024) throw IOException("图片太大")
                "data:$type;base64," + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
            }
            "updateInfo" -> updater.info()
            "updateList" -> if (id.isEmpty()) updater.releases(null) else withRemote(id) { updater.releases(it) }
            "updateFetch" -> {
                val url = p.getString("url")
                val sums = p.getString("sums")
                if (updateReply != 0) { updater.giveUp(); endUpdate("cancelled") }
                updater.fetch(if (id.isEmpty()) null else remote(id), id, url, sums, p.getString("version"))
            }
            "updateFile" -> {
                if (updateReply != 0) { updater.giveUp(); endUpdate("cancelled") }
                updater.fetchFile(remote(id), p.getString("path"))
            }
            "updateCancel" -> {
                updater.cancel()
                true
            }
            "updateClean" -> {
                if (id.isEmpty()) Updater.clean(this) else withRemote(id) { updater.cleanComputer(it, id) }
                true
            }
            "preview" -> {
                val path = p.getString("path")
                val bytes = withRemote(id) { it.read(path) }
                runOnUiThread {
                    if (closed || isFinishing) return@runOnUiThread
                    preview?.dismiss()
                    preview = Preview(this, path, bytes, p.optBoolean("dark", true)) { preview = null }.also { it.show() }
                }
                true
            }
            "open" -> {
                val owner = remote(id)
                val term = try {
                    Remote.Terminal(owner, p.getString("cmd"), p.getInt("cols"), p.getInt("rows"))
                } catch (e: Exception) {
                    hostManager.reportCallFailure(id, owner, e)
                    throw e
                }
                if (closed) {
                    term.ch.disconnect()
                    throw IOException("Closed")
                }
                val herdrFilter = if (p.optString("filter") == "herdr") NativePty.HerdrFilter() else null
                val preFiltered = herdrFilter != null
                val filterFlag = if (preFiltered) "1" else "0"
                val encoder = if (herdrFilter != null) {
                    Remote.Terminal.Encoder { bytes, len -> herdrFilter.encode(bytes, len) }
                } else {
                    Remote.Terminal.Encoder { bytes, len -> NativePty.encode(bytes, len) }
                }
                terminals[t] = term
                pool.execute {
                    var reason = "Disconnected"
                    val slots = Semaphore(8)
                    terminalSlots[t] = slots
                    try {
                        term.run(
                            encoder,
                            Consumer { data ->
                                if (closed || terminals[t] !== term) return@Consumer
                                try {
                                    // A frozen or hidden WebView stops taking output. Hold the
                                    // channel back instead of closing it.
                                    while (!slots.tryAcquire(5, TimeUnit.SECONDS)) {
                                        if (closed || terminals[t] !== term) return@Consumer
                                    }
                                } catch (_: InterruptedException) {
                                    Thread.currentThread().interrupt()
                                    throw CancellationException()
                                }
                                runOnUiThread {
                                    if (closed || terminals[t] !== term) {
                                        slots.release()
                                        return@runOnUiThread
                                    }
                                    val port = streamPort
                                    if (port != null) {
                                        try {
                                            port.postMessage(WebMessage("$t:$filterFlag:$data"))
                                            return@runOnUiThread
                                        } catch (_: IllegalStateException) {
                                            if (streamPort === port) streamPort = null
                                        }
                                    }
                                    web?.evaluateJavascript(
                                        "window.stream(${JSONObject.quote(t)},${JSONObject.quote(data)},$preFiltered)"
                                    ) { slots.release() } ?: slots.release()
                                }
                            }
                        )
                        if (!closed && terminals[t] === term) {
                            slots.tryAcquire(8, 10, TimeUnit.SECONDS)
                        }
                    } catch (e: Exception) {
                        reason = e.toString()
                    } finally {
                        terminalSlots.remove(t, slots)
                        slots.release(8)
                        val sessionLost = !owner.session.isConnected || hostManager.activeSession(id) !== owner
                        if (sessionLost) hostManager.reportTransportLost(id, owner, reason)
                        terminals.remove(t, term)
                        emit("ended", t, reason, sessionLost)
                    }
                }
                true
            }
            "close" -> {
                val removed = terminals.remove(t)
                terminalSlots.remove(t)?.release(8)
                synchronized(pendingScrollInput) { pendingScrollInput.remove(t) }
                if (removed != null) {
                    val closeChannel = {
                        try { removed.ch.sendSignal("HUP") } catch (_: Exception) {}
                        try { removed.out.close() } catch (_: Exception) {}
                        try { removed.ch.disconnect() } catch (_: Exception) {}
                    }
                    try {
                        pool.execute(closeChannel)
                    } catch (_: RejectedExecutionException) {
                        closeChannel()
                    }
                }
                true
            }
            "input", "resize" -> {
                val active = terminals[t] ?: throw IOException("终端已关闭")
                if (op == "input") active.send(p.getString("text"))
                else active.ch.setPtySize(p.getInt("cols"), p.getInt("rows"), 0, 0)
                true
            }
            "clipboard" -> {
                val clip = getSystemService(ClipboardManager::class.java).primaryClip
                if (clip == null || clip.itemCount == 0) ""
                else {
                    val plain = clip.getItemAt(0).text ?: ""
                    if (plain.length > 65536) throw IOException("剪贴板文本过长")
                    plain.toString()
                }
            }
            "copy" -> {
                getSystemService(ClipboardManager::class.java).setPrimaryClip(
                    ClipData.newPlainText("Heeler", p.getString("text"))
                )
                true
            }
            "link" -> {
                val link = Uri.parse(p.getString("url"))
                runOnUiThread { if (!closed) Preview.openLink(this, link) }
                true
            }
            "language" -> {
                startActivity(Intent(Settings.ACTION_LOCALE_SETTINGS))
                true
            }
            "notificationSettings" -> {
                startActivity(
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                )
                true
            }
            "alertChannelSettings" -> {
                AgentStatus.ensureChannels(this)
                startActivity(
                    Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        .putExtra(Settings.EXTRA_CHANNEL_ID, AgentStatus.ALERT_CHANNEL)
                )
                true
            }
            "liveChannelSettings" -> {
                AgentStatus.ensureChannels(this)
                startActivity(
                    Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        .putExtra(Settings.EXTRA_CHANNEL_ID, AgentStatus.LIVE_CHANNEL)
                )
                true
            }
            "agentStatus" -> {
                synchronized(hostTickets) {
                    if (!closed) AgentStatus.update(this, p)
                }
                true
            }
            "testNotify" -> {
                AgentStatus.ensureChannels(this)
                val delayMs = p.optLong("delayMs", 3000L).coerceIn(0L, 10000L)
                val title = p.optString("title").ifEmpty { "project_code · pi" }
                val text = p.optString("text").ifEmpty { "已完成（测试弹窗）" }
                val ctx = applicationContext
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    val open = PendingIntent.getActivity(
                        ctx, 9,
                        Intent(ctx, Main::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                        PendingIntent.FLAG_IMMUTABLE
                    )
                    ctx.getSystemService(NotificationManager::class.java).notify(
                        "test_alert".hashCode(),
                        Notification.Builder(ctx, AgentStatus.ALERT_CHANNEL)
                            .setSmallIcon(R.drawable.ic_stat_heeler)
                            .setColor(AgentStatus.accentColor("done"))
                            .setContentTitle(title)
                            .setContentText(text)
                            .setGroup("heeler_alerts")
                            .setCategory(Notification.CATEGORY_MESSAGE)
                            .setVisibility(Notification.VISIBILITY_PUBLIC)
                            .setAutoCancel(true)
                            .setContentIntent(open)
                            .build()
                    )
                }, delayMs)
                true
            }
            "notify" -> {
                val isTest = p.optBoolean("test")
                if (!isTest && p.optString("backend") == "herdr" && PushService.covers(this, p.optString("host"))) {
                    false
                } else {
                    AgentStatus.ensureChannels(this)
                    val contentIntent = if (isTest) {
                        PendingIntent.getActivity(
                            this, 9,
                            Intent(this, Main::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                            PendingIntent.FLAG_IMMUTABLE
                        )
                    } else {
                        AgentNotification.open(this, key, p, null)
                    }
                    val manager = getSystemService(NotificationManager::class.java)
                    val noteId = id.hashCode()
                    val alreadyUnread = !isTest && manager.activeNotifications.any { it.tag == null && it.id == noteId }
                    val builder = Notification.Builder(this, AgentStatus.ALERT_CHANNEL)
                        .setSmallIcon(R.drawable.ic_stat_heeler)
                        .setColor(AgentStatus.accentColor(
                            when {
                                p.optString("text").contains("等待") || p.optString("text").contains("出错") -> "blocked"
                                p.optString("text").contains("完成") -> "done"
                                else -> "idle"
                            }
                        ))
                        .setContentTitle(p.optString("title").ifEmpty { "Heeler" })
                        .setContentText(p.getString("text"))
                        .setGroup("heeler_alerts")
                        .setCategory(Notification.CATEGORY_MESSAGE)
                        .setVisibility(Notification.VISIBILITY_PUBLIC)
                        .setAutoCancel(true)
                        .setContentIntent(contentIntent)
                    if (alreadyUnread) builder.setOnlyAlertOnce(true)
                    manager.notify(noteId, builder.build())
                    true
                }
            }
            "signInAnswer" -> {
                val reply = signIns[p.getInt("request")]
                reply != null && reply.complete(if (p.has("answers")) p else null)
            }
            "signInForget" -> synchronized(signIns) { prefs.edit().remove("k$id").commit() }
            "exit" -> {
                // Finishing destroys the activity and closes every SSH session. Leave
                // like Home does, so returning finds the same connections.
                runOnUiThread { moveTaskToBack(true) }
                true
            }
            else -> throw IOException("Unknown action")
        }
    }

    @JvmField var scanner: Scanner? = null
    private var preview: Preview? = null
    private var cameraRequest: Int = 0
    private var notificationRequest: Int = 0

    private fun requestNotifications(id: Int) {
        if (closed) return
        if (notificationRequest != 0) {
            emit("reply", id, null, "请先完成通知授权")
            return
        }
        if (Build.VERSION.SDK_INT < 33 ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        ) {
            emit("reply", id, getSystemService(NotificationManager::class.java).areNotificationsEnabled(), null)
            return
        }
        notificationRequest = id
        try {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 5)
        } catch (e: RuntimeException) {
            notificationRequest = 0
            fail(id, e)
        }
    }

    fun startScan(n: Int) {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            cameraRequest = n
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 6)
        } else {
            val s = Scanner(this, pool, Consumer { code -> emit("reply", n, code, null) })
            scanner = s
            s.show()
        }
    }

    fun startCameraPhoto(n: Int, req: JSONObject) {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            cameraPhotoRequest = n
            cameraPhotoPending = req
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 7)
            return
        }
        try {
            if (picker != 0) throw IOException("Busy")
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "IMG_${System.currentTimeMillis()}.jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                if (Build.VERSION.SDK_INT >= 29) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Heeler")
                }
            }
            val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw IOException("无法创建照片文件")
            cameraPhotoUri = uri
            pending = req
            val i = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivityForResult(i, 4)
            picker = n
        } catch (e: Exception) {
            cameraPhotoUri?.let {
                try {
                    contentResolver.delete(it, null, null)
                } catch (_: Exception) {
                }
                cameraPhotoUri = null
            }
            pending = null
            fail(n, e)
        }
    }

    override fun onRequestPermissionsResult(code: Int, names: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(code, names, results)
        if (code == 5 && notificationRequest != 0) {
            val id = notificationRequest
            notificationRequest = 0
            val granted = results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED
            emit("reply", id, granted && getSystemService(NotificationManager::class.java).areNotificationsEnabled(), null)
        }
        if (code == 6) {
            if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) startScan(cameraRequest)
            else emit("reply", cameraRequest, null, "未开启相机权限，请从相册导入")
        }
        if (code == 7 && cameraPhotoRequest != 0) {
            val id = cameraPhotoRequest
            val req = cameraPhotoPending!!
            cameraPhotoRequest = 0
            cameraPhotoPending = null
            if (results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED) startCameraPhoto(id, req)
            else emit("reply", id, null, "未开启相机权限")
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun agentNotificationsReady() {
            runOnUiThread {
                pageReady = true
                deliverAgentTap()
            }
        }

        @JavascriptInterface
        fun hasNativeHostManager(): Boolean = true

        @JavascriptInterface
        fun hasUpdater(): Boolean = true

        @JavascriptInterface
        fun appVersion(): String = packageManager.getPackageInfo(packageName, 0).versionName.orEmpty()

        @JavascriptInterface
        fun connectionLog(id: String): String = ConnLog.read(id)

        @JavascriptInterface
        fun pushGap(id: String): String = PushService.gapReceipt(this@Main, id)

        @JavascriptInterface
        fun pushState(id: String): String = PushService.state(this@Main, id)

        @JavascriptInterface
        fun notificationsAllowed(summary: Boolean): Boolean {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = manager.getNotificationChannel(if (summary) "activity" else AgentStatus.ALERT_CHANNEL)
            return manager.areNotificationsEnabled() &&
                (channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE)
        }

        @JavascriptInterface
        fun setLiveAgents(raw: String?) {
            if (!closed) {
                AgentStatus.setForegroundItems(raw)
                PushService.updateLiveFromForeground(this@Main, AgentStatus.currentForegroundItems())
            }
        }

        @JavascriptInterface
        fun setBotLive(hostId: String?, rawOverview: String?) {
            if (closed || hostId.isNullOrEmpty()) return
            val items = if (rawOverview.isNullOrBlank()) emptyList() else try {
                BotWatch.live(hostId, JSONObject(rawOverview))
            } catch (_: Exception) {
                emptyList()
            }
            AgentStatus.setForegroundBotItems(hostId, items)
            PushService.updateBotLiveFromForeground(this@Main, hostId, items)
        }

        @JavascriptInterface
        fun notifyDone(): Boolean = AgentStatus.isNotifyDoneEnabled(this@Main)

        @JavascriptInterface
        fun setNotifyDone(enabled: Boolean) {
            if (!closed) AgentStatus.setNotifyDoneEnabled(this@Main, enabled)
        }

        @JavascriptInterface
        fun superIsland(): Boolean = AgentStatus.isSuperIslandEnabled(this@Main)

        @JavascriptInterface
        fun setSuperIsland(enabled: Boolean) {
            if (!closed) {
                AgentStatus.setSuperIslandEnabled(this@Main, enabled)
                PushService.refreshOngoing()
            }
        }

        @JavascriptInterface
        fun clearBotNotice(hostId: String?, key: String?) {
            if (!closed && !hostId.isNullOrEmpty() && !key.isNullOrEmpty()) PushService.cancelBotNotice(this@Main, hostId, key)
        }

        @JavascriptInterface
        fun clearPaneNotice(hostId: String?, paneId: String?, key: String?) {
            if (closed) return
            if (!hostId.isNullOrEmpty() && !paneId.isNullOrEmpty()) {
                PushService.cancelPaneNotifications(this@Main, hostId, paneId)
            }
            if (!key.isNullOrEmpty()) {
                getSystemService(NotificationManager::class.java).cancel(key.hashCode())
            }
        }

        @JavascriptInterface
        fun alertChannelHeadsUp(): Boolean {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = manager.getNotificationChannel(AgentStatus.ALERT_CHANNEL)
            return channel == null || channel.importance >= NotificationManager.IMPORTANCE_HIGH
        }

        @JavascriptInterface
        fun systemLight(): Boolean =
            (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) != Configuration.UI_MODE_NIGHT_YES

        @JavascriptInterface
        fun systemBars(hex: String?) {
            if (closed || hex == null || !hex.matches(Regex("#[A-Fa-f0-9]{6}"))) return
            val background = Color.parseColor(hex)
            runOnUiThread {
                if (!closed && web != null) terminalWindow.applySurface(background)
            }
        }

        @JavascriptInterface
        fun call(n: Int, op: String, json: String) {
            if (closed) return
            when (op) {
                "keyTap" -> {
                    runOnUiThread {
                        if (!closed) web?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    }
                    return
                }
                "permission" -> {
                    runOnUiThread { requestNotifications(n) }
                    return
                }
                "updateInstall" -> {
                    runOnUiThread {
                        if (updateReply != 0) fail(n, IOException("正在安装")) else {
                            updateReply = n
                            if (updater.allowed()) installUpdate() else try {
                                updater.askPermission()
                            } catch (e: Exception) {
                                endUpdate(e.message ?: e.toString())
                            }
                        }
                    }
                    return
                }
                "scan" -> {
                    runOnUiThread { startScan(n) }
                    return
                }
                "camera" -> {
                    runOnUiThread {
                        try {
                            startCameraPhoto(n, JSONObject(json))
                        } catch (e: Exception) {
                            fail(n, e)
                        }
                    }
                    return
                }
                "upload", "photos", "qr", "speech" -> {
                    runOnUiThread {
                        try {
                            if (picker != 0) throw IOException("Busy")
                            pending = JSONObject(json)
                            val i = when {
                                op == "speech" -> Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(
                                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                                )
                                op == "photos" && Build.VERSION.SDK_INT >= 33 -> Intent(MediaStore.ACTION_PICK_IMAGES)
                                    .putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit())
                                op == "photos" -> Intent(Intent.ACTION_OPEN_DOCUMENT)
                                    .addCategory(Intent.CATEGORY_OPENABLE)
                                    .setType("image/*")
                                    .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
                                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                                else -> Intent(Intent.ACTION_OPEN_DOCUMENT)
                                    .addCategory(Intent.CATEGORY_OPENABLE)
                                    .setType(if (op == "qr") "image/*" else "*/*")
                                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, op == "upload")
                            }
                            startActivityForResult(i, if (op == "speech") 3 else if (op == "qr") 2 else 1)
                            picker = n
                        } catch (e: Exception) {
                            fail(n, e)
                        }
                    }
                    return
                }
            }
            val request = try {
                val req = JSONObject(json)
                if (op == "connect" && !req.has("addr")) {
                    val hostId = req.getString("id")
                    val force = req.optBoolean("force")
                    hostManager.connect(hostId, force).thenAccept { snap ->
                        if (closed) return@thenAccept
                        if (snap.phase == "connected") {
                            try {
                                emit(
                                    "reply",
                                    n,
                                    summary(host(hostId))
                                        .put("home", snap.home)
                                        .put("socket", snap.socket)
                                        .put("connGen", snap.connGen),
                                    null
                                )
                            } catch (e: Exception) {
                                fail(n, e)
                            }
                        } else {
                            val msg = snap.error.ifEmpty { "连接已取消" }
                            fail(n, IOException(msg))
                        }
                    }
                    return
                }
                if (op == "connect" || op == "delete" || op == "disconnect") {
                    synchronized(hostTickets) {
                        if (closed) return
                        hostTickets[req.getString("id")] = n
                    }
                }
                req
            } catch (e: Exception) {
                fail(n, e)
                return
            }
            val service = if (op in KEY_OPS) keys else pool
            try {
                service.execute {
                    try {
                        emit("reply", n, action(op, request, n), null)
                    } catch (e: Exception) {
                        fail(n, e)
                    }
                }
            } catch (e: RejectedExecutionException) {
                if (!closed) fail(n, e)
            }
        }
    }

    private fun installUpdate() {
        pool.execute {
            try {
                updater.install { runOnUiThread { endUpdate(it) } }
            } catch (e: Exception) {
                runOnUiThread { endUpdate(e.message ?: e.toString()) }
            }
        }
    }

    private fun endUpdate(how: String) {
        val n = updateReply
        updateReply = 0
        Updater.clean(this)
        if (n != 0) emit("reply", n, how, null)
    }

    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code, result, data)
        if (code == Updater.PERMISSION_REQUEST) {
            // The settings page gives no result: what counts is the switch.
            if (updateReply != 0) { if (updater.allowed()) installUpdate() else endUpdate("没有打开“允许安装应用”，没有安装") }
            return
        }
        val n = picker
        picker = 0
        val p = pending
        pending = null
        val captured = if (code == 4) cameraPhotoUri else null
        if (code == 4) cameraPhotoUri = null
        if (n == 0 || p == null || closed) {
            if (captured != null) try {
                contentResolver.delete(captured, null, null)
            } catch (_: Exception) {
            }
            return
        }
        if (result != RESULT_OK || (code != 4 && data == null)) {
            if (captured != null) try {
                contentResolver.delete(captured, null, null)
            } catch (_: Exception) {
            }
            emit("reply", n, "", null)
            return
        }
        pool.execute {
            try {
                if (code == 3) {
                    val results = data!!.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                    emit("reply", n, if (results.isNullOrEmpty()) "" else results[0], null)
                    return@execute
                }
                val uri = if (code == 4) captured else data?.data
                if (code == 2 && (uri == null || uri.scheme != "content")) throw IOException("Invalid URI")
                val resolver = contentResolver
                if (code == 2) {
                    val src = ImageDecoder.createSource(resolver, uri!!)
                    val b = ImageDecoder.decodeBitmap(src) { d, info, _ ->
                        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                        d.setTargetSampleSize(1 + maxOf(info.size.width, info.size.height) / 2400)
                    }
                    val w = b.width
                    val h = b.height
                    val pixels = IntArray(w * h)
                    b.getPixels(pixels, 0, w, 0, 0, w, h)
                    val img = BinaryBitmap(HybridBinarizer(RGBLuminanceSource(w, h, pixels)))
                    emit(
                        "reply",
                        n,
                        QRCodeReader()
                            .decode(img, Collections.singletonMap(DecodeHintType.TRY_HARDER, true))
                            .text,
                        null
                    )
                } else {
                    val uris = ArrayList<Uri>()
                    val clip = if (code == 4) null else data?.clipData
                    if (clip != null) {
                        for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
                    } else if (uri != null) {
                        uris.add(uri)
                    }
                    val items = JSONArray()
                    for (u in uris) {
                        if (u.scheme != "content") continue
                        items.put(describe(resolver, u, p.getString("id")))
                    }
                    emit("reply", n, items, null)
                    for (i in 0 until items.length()) {
                        val token = items.getJSONObject(i).getString("token")
                        startUpload(token, attachments[token])
                    }
                }
            } catch (e: Exception) {
                fail(n, e)
            }
        }
    }

    @Throws(Exception::class)
    fun describe(resolver: ContentResolver, uri: Uri, host: String): JSONObject {
        var name = "attachment"
        var size = -1L
        resolver.query(
            uri,
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
            null,
            null,
            null
        )?.use { c ->
            if (c.moveToFirst()) {
                if (!c.isNull(0)) name = c.getString(0)
                if (!c.isNull(1)) size = c.getLong(1)
            }
        }
        val mime = resolver.getType(uri)
        val token = UUID.randomUUID().toString()
        attachments[token] = Attachment(host, uri, name, size)
        val o = JSONObject()
            .put("token", token)
            .put("name", name)
            .put("size", size)
            .put("mime", mime ?: "")
        if (mime != null && (mime.startsWith("image/") || mime.startsWith("video/"))) {
            try {
                var thumb: Bitmap? = null
                if (Build.VERSION.SDK_INT >= 29) {
                    try {
                        thumb = resolver.loadThumbnail(uri, Size(96, 96), null)
                    } catch (_: Throwable) {
                    }
                }
                if (thumb == null && mime.startsWith("image/")) {
                    val src = ImageDecoder.createSource(resolver, uri)
                    thumb = ImageDecoder.decodeBitmap(src) { d, info, _ ->
                        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                        val max = maxOf(info.size.width, info.size.height)
                        if (max > 192) d.setTargetSampleSize(1 + max / 192)
                    }
                }
                if (thumb != null) {
                    val out = ByteArrayOutputStream()
                    thumb.compress(Bitmap.CompressFormat.JPEG, 80, out)
                    o.put(
                        "thumb",
                        "data:image/jpeg;base64," + android.util.Base64.encodeToString(
                            out.toByteArray(),
                            android.util.Base64.NO_WRAP
                        )
                    )
                }
            } catch (_: Throwable) {
            }
            if (mime.startsWith("image/")) {
                try {
                    resolver.openInputStream(uri)?.use { input ->
                        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeStream(input, null, bounds)
                        if (bounds.outWidth > 0) o.put("width", bounds.outWidth).put("height", bounds.outHeight)
                    }
                } catch (_: Exception) {
                }
            }
        }
        return o
    }

    fun startUpload(token: String, a: Attachment?) {
        if (a == null) return
        a.cancelled = false
        uploads.execute {
            if (a.cancelled || closed) return@execute
            try {
                val input = contentResolver.openInputStream(a.uri)
                    ?: throw IOException("The attachment is no longer available")
                input.use { stream ->
                    var last = 0L
                    val path = withRemote(a.host) { r ->
                        r.upload(
                            stream,
                            a.name,
                            Remote.Progress { sent ->
                                val now = System.currentTimeMillis()
                                if (a.size > 0 && now - last >= 120) {
                                    last = now
                                    emit(
                                        "uploadEvent",
                                        token,
                                        JSONObject().put("progress", minOf(1.0, sent.toDouble() / a.size))
                                    )
                                }
                            },
                            BooleanSupplier { a.cancelled || closed }
                        )
                    }
                    if (!a.cancelled) emit("uploadEvent", token, JSONObject().put("path", path))
                }
            } catch (e: Exception) {
                if (a.cancelled) return@execute
                try {
                    emit("uploadEvent", token, JSONObject().put("error", e.message ?: e.toString()))
                } catch (_: JSONException) {
                }
            }
        }
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onBackPressed() {
        emit("back")
    }

    override fun onStart() {
        super.onStart()
        PushService.setAppForeground(true)
        PushService.cancelReplayNotices(this)
        if (!closed) hostManager.onForeground(NetworkMonitor.isOnline())
    }

    override fun onPause() {
        scanner?.let { if (it.isShowing) it.finish("") }
        super.onPause()
    }

    override fun onStop() {
        PushService.setAppForeground(false)
        if (!closed) hostManager.onBackground()
        super.onStop()
    }

    override fun onDestroy() {
        releaseSession()
        super.onDestroy()
    }

    @Throws(IOException::class)
    private fun readAsset(name: String): String =
        BufferedReader(InputStreamReader(assets.open(name), UTF_8)).use { r ->
            val sb = StringBuilder()
            while (true) {
                val line = r.readLine() ?: break
                sb.append(line).append('\n')
            }
            sb.toString().trim()
        }

    @Throws(IOException::class)
    private fun readLicenses(): String {
        val sections = arrayOf(
            null to "NOTICE.txt",
            "Apache License 2.0" to "LICENSE.txt",
            "Third-Party Licenses" to "THIRD_PARTY_LICENSES.txt",
            "JetBrains Mono (SIL OFL 1.1)" to "JetBrainsMono-OFL-1.1.txt",
            "IBM Plex Mono (SIL OFL 1.1)" to "IBMPlexMono-OFL-1.1.txt",
        )
        val sb = StringBuilder()
        for ((title, file) in sections) {
            if (sb.isNotEmpty()) sb.append("\n\n")
            if (title != null) sb.append("====================\n").append(title).append("\n====================\n\n")
            sb.append(readAsset(file))
        }
        return sb.append('\n').toString()
    }

    private fun releaseSession() {
        synchronized(hostTickets) {
            if (closed) return
            closed = true
            hostTickets.clear()
        }
        NetworkMonitor.removeListener(networkListener)
        AgentStatus.update(this, null)
        scanner?.finish("")
        preview?.dismiss()
        signIns.values.forEach { it.complete(null) }
        streamPort = null
        try {
            pendingStreamPort?.close()
        } catch (_: Exception) {
        }
        pendingStreamPort = null
        terminalSlots.values.forEach { it.release(8) }
        terminalSlots.clear()
        synchronized(pendingScrollInput) { pendingScrollInput.clear() }
        hostManager.shutdown()
        pool.shutdown()
        keys.shutdown()
        web?.let { w ->
            (w.parent as? ViewGroup)?.removeView(w)
            w.destroy()
            web = null
        }
    }

    companion object {
        const val ROOT = "https://heeler.invalid/"
        private val KEY_OPS = setOf("input", "resize", "close", "open")

        @JvmStatic
        @Throws(Exception::class)
        fun readStored(prefs: SharedPreferences, key: SecretKey, id: String): ByteArray {
            val v = prefs.getString(id, "").orEmpty().split(".")
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.getDecoder().decode(v[0])))
            return c.doFinal(Base64.getDecoder().decode(v[1]))
        }
    }
}
