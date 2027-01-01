package dev.heeler

import com.jcraft.jsch.Channel
import com.jcraft.jsch.ChannelDirectStreamLocal
import com.jcraft.jsch.ChannelExec
import com.jcraft.jsch.ChannelSftp
import com.jcraft.jsch.HostKey
import com.jcraft.jsch.HostKeyRepository
import com.jcraft.jsch.Identity
import com.jcraft.jsch.JSch
import com.jcraft.jsch.Proxy
import com.jcraft.jsch.Session
import com.jcraft.jsch.SftpException
import com.jcraft.jsch.SocketFactory
import com.jcraft.jsch.UIKeyboardInteractive
import com.jcraft.jsch.UserInfo
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.InterruptedIOException
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.function.BooleanSupplier
import java.util.function.Consumer
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import java.util.concurrent.atomic.AtomicLong
import org.json.JSONObject

class Remote @JvmOverloads @Throws(Exception::class) constructor(
    h: JSONObject,
    device: Device,
    asker: Asker? = null
) {
    companion object {
        @JvmField
        val deadlines: ScheduledExecutorService = Executors.newScheduledThreadPool(2)

        const val PATH: String =
            "export PATH=\"\$PATH:\$HOME/.local/bin:\$HOME/.cargo/bin:\$HOME/.local/share/mise/shims:" +
                "\$HOME/.local/share/pi-node/current/bin:\$HOME/.volta/bin:\$HOME/.asdf/shims:" +
                "\$HOME/.nodenv/shims:\$HOME/.local/share/fnm/aliases/default/bin:\$HOME/.fnm/aliases/default/bin:" +
                "/opt/homebrew/bin:/usr/local/bin\"; "

        init {
            JSch.setConfig("ssh-ed25519", "com.jcraft.jsch.bc.SignatureEd25519")
            JSch.setConfig("xdh", "com.jcraft.jsch.bc.XDH")
            JSch.setConfig("keypairgen.eddsa", "com.jcraft.jsch.bc.KeyPairGenEdDSA")
            JSch.setConfig("keypairgen_fromprivate.eddsa", "com.jcraft.jsch.bc.KeyPairGenEdDSA")
        }

        @JvmStatic
        fun fingerprint(key: ByteArray): String = try {
            "SHA256:" + Base64.getEncoder().withoutPadding()
                .encodeToString(MessageDigest.getInstance("SHA-256").digest(key))
        } catch (e: Exception) {
            throw IllegalStateException(e)
        }
    }

    class Device(seed: ByteArray) : Identity {
        @JvmField
        val key: Ed25519PrivateKeyParameters

        init {
            require(seed.size == 32) { "Invalid Ed25519 seed" }
            key = Ed25519PrivateKeyParameters(seed, 0)
        }

        internal fun frame(data: ByteArray): ByteArray {
            val type = algName.toByteArray(UTF_8)
            return ByteBuffer.allocate(8 + type.size + data.size)
                .putInt(type.size)
                .put(type)
                .putInt(data.size)
                .put(data)
                .array()
        }

        fun line(): String =
            "$algName ${Base64.getEncoder().encodeToString(publicKeyBlob)} Heeler-Android"

        override fun getName(): String = "Heeler"

        override fun getAlgName(): String = "ssh-ed25519"

        override fun isEncrypted(): Boolean = false

        override fun setPassphrase(passphrase: ByteArray?): Boolean = true

        override fun clear() {}

        override fun getPublicKeyBlob(): ByteArray = frame(key.generatePublicKey().encoded)

        override fun getSignature(data: ByteArray): ByteArray {
            val signer = Ed25519Signer()
            signer.init(true, key)
            signer.update(data, 0, data.size)
            return frame(signer.generateSignature())
        }
    }

    // Return the server fingerprint before authenticating an unrecognised host.
    class Pin(@JvmField val expected: String) : HostKeyRepository {
        @Volatile
        @JvmField
        var found: String? = null

        override fun check(host: String, key: ByteArray): Int {
            val fp = fingerprint(key)
            found = fp
            return if (fp == expected) HostKeyRepository.OK else HostKeyRepository.NOT_INCLUDED
        }

        override fun add(hostkey: HostKey?, ui: UserInfo?) {}
        override fun remove(host: String?, type: String?) {}
        override fun remove(host: String?, type: String?, key: ByteArray?) {}
        override fun getHostKey(): Array<HostKey> = emptyArray()
        override fun getHostKey(host: String?, type: String?): Array<HostKey> = hostKey
        override fun getKnownHostsRepositoryID(): String = "Heeler"
    }

    /** Answers one keyboard-interactive round, or returns null to cancel the sign-in. */
    fun interface Asker {
        fun ask(name: String?, instruction: String?, prompts: Array<String>?, echo: BooleanArray?): Array<String>?
    }

    internal class Prompter(private val asker: Asker) : UserInfo, UIKeyboardInteractive {
        override fun promptKeyboardInteractive(
            destination: String?,
            name: String?,
            instruction: String?,
            prompt: Array<String>?,
            echo: BooleanArray?
        ): Array<String>? = asker.ask(name, instruction, prompt, echo)

        override fun getPassphrase(): String? = null
        override fun getPassword(): String? = null
        override fun promptPassword(message: String?): Boolean = false
        override fun promptPassphrase(message: String?): Boolean = false
        override fun promptYesNo(message: String?): Boolean = false
        override fun showMessage(message: String?) {}
    }

    /**
     * JSch's Session.disconnect() is a no-op while isConnected is still false
     * (during TCP connect or preauth handshake). Tracking the raw Socket lets
     * cancel() unblock a stuck dial immediately.
     */
    internal class CancellableSocketFactory(private val connectTimeoutMs: Int) : SocketFactory {
        @Volatile
        private var cancelled = false
        @Volatile
        private var activeSocket: Socket? = null

        @Throws(IOException::class)
        override fun createSocket(host: String, port: Int): Socket {
            if (cancelled) throw IOException("连接已取消")
            val s = Socket()
            activeSocket = s
            if (cancelled) {
                runCatching { s.close() }
                throw IOException("连接已取消")
            }
            try {
                s.connect(InetSocketAddress(host, port), connectTimeoutMs)
            } catch (e: IOException) {
                runCatching { s.close() }
                throw e
            }
            if (cancelled) {
                runCatching { s.close() }
                throw IOException("连接已取消")
            }
            return s
        }

        @Throws(IOException::class)
        override fun getInputStream(socket: Socket): InputStream = socket.getInputStream()

        @Throws(IOException::class)
        override fun getOutputStream(socket: Socket): OutputStream = socket.getOutputStream()

        fun cancel() {
            cancelled = true
            activeSocket?.let { runCatching { it.close() } }
        }
    }

    @JvmField
    val session: Session

    @JvmField
    val pin: Pin = Pin(h.optString("fp"))

    private val sockets = CancellableSocketFactory(12000)

    @Volatile
    private var activeJump: Proxy? = null

    @JvmField
    var socket: String = ""

    @JvmField
    var home: String = ""

    init {
        val ssh = JSch()
        ssh.hostKeyRepository = pin
        val password = h.optString("password")
        if (password.isEmpty()) ssh.addIdentity(device, null)
        session = ssh.getSession(h.getString("user"), h.getString("addr"), h.getInt("port"))
        session.setConfig("StrictHostKeyChecking", "yes")
        val first = if (password.isEmpty()) "publickey" else "password"
        session.setConfig("PreferredAuthentications", if (asker == null) first else "$first,keyboard-interactive")
        if (asker != null) session.userInfo = Prompter(asker)
        session.setConfig(
            "server_host_key",
            "ssh-ed25519,ecdsa-sha2-nistp256,ecdsa-sha2-nistp384,ecdsa-sha2-nistp521,rsa-sha2-512,rsa-sha2-256"
        )
        if (password.isNotEmpty()) session.setPassword(password)
        session.setSocketFactory(sockets)
        session.serverAliveInterval = 15000
        session.serverAliveCountMax = 3
    }

    /**
     * For a connection that mostly listens in the background. The host is heard from every minute, so the phone asks only when
     * that stops, instead of waking its radio four times a minute.
     */
    fun quiet() {
        session.serverAliveInterval = 100_000
        session.serverAliveCountMax = 1
    }

    fun setJump(jump: Proxy?) {
        activeJump = jump
        session.setProxy(jump)
    }

    /** Abort an in-flight TCP/preauth dial or disconnect an established session immediately. */
    fun cancel() {
        sockets.cancel()
        activeJump?.let { runCatching { it.close() } }
        runCatching { session.disconnect() }
    }

    @Throws(Exception::class)
    fun connect(): Boolean {
        try {
            session.connect(12000)
            return true
        } catch (e: Exception) {
            session.disconnect()
            val found = pin.found
            if (found != null && found != pin.expected) {
                if (pin.expected.isEmpty()) return false
                throw IOException("SSH host key mismatch! $found")
            }
            throw e
        }
    }

    @Throws(Exception::class)
    fun init(path: String) {
        home = exec("printf '%s' \"\$HOME\"").trim()
        if (!home.startsWith("/")) throw IOException("Invalid remote HOME")
        socket = if (path.isEmpty()) "$home/.config/herdr/herdr.sock" else path
    }

    @Throws(Exception::class)
    fun request(ch: Channel, input: ByteArray?): String {
        val deadline = deadlines.schedule({ ch.disconnect() }, 35, TimeUnit.SECONDS)
        try {
            val inputStream = ch.inputStream
            val out = ch.outputStream
            val err = ByteArrayOutputStream()
            if (ch is ChannelExec) {
                ch.setErrStream(object : OutputStream() {
                    override fun write(b: Int) {
                        if (err.size() < 2048) err.write(b)
                    }
                })
            }
            ch.connect(10000)
            if (input != null) {
                out.write(input)
                out.flush()
            }
            out.close()
            val bytes = ByteArrayOutputStream()
            val buf = ByteArray(16384)
            while (true) {
                val n = inputStream.read(buf)
                if (n == -1) break
                bytes.write(buf, 0, n)
                if (bytes.size() > 8 * 1024 * 1024) throw IOException("Response exceeds 8 MiB")
                if (ch is ChannelDirectStreamLocal && buf[n - 1] == '\n'.code.toByte()) break
            }
            if (ch is ChannelExec) {
                while (!ch.isClosed && !deadline.isDone) Thread.sleep(5)
                if (ch.exitStatus != 0) {
                    throw IOException(if (err.size() > 0) err.toString("UTF-8") else "SSH exit ${ch.exitStatus}")
                }
            }
            if (deadline.isDone) throw IOException("SSH timeout")
            return bytes.toString("UTF-8")
        } finally {
            deadline.cancel(false)
            ch.disconnect()
        }
    }

    @Throws(Exception::class)
    fun exec(cmd: String): String {
        val ch = session.openChannel("exec") as ChannelExec
        ch.setCommand(PATH + cmd)
        return request(ch, null)
    }

    /** Asks the server for a reply and drops the session when none comes in 3 s. */
    fun probe(): Boolean {
        if (!session.isConnected) return false
        val start = System.nanoTime()
        var ch: ChannelExec? = null
        try {
            ch = session.openChannel("exec") as ChannelExec
            ch.setCommand("true")
            ch.connect(3000)
        } catch (e: Exception) {
            // A quick channel-open refusal (e.g. MaxSessions) still came from the server.
            // Any transport I/O error or timeout means the SSH session is broken.
            val elapsed = System.nanoTime() - start
            val isTransportError = e is IOException || e.cause is IOException
            val msg = e.message.orEmpty()
            val isServerRefusal = !isTransportError && elapsed < 2_500_000_000L &&
                (msg.contains("open failed", ignoreCase = true) ||
                    msg.contains("administratively prohibited", ignoreCase = true))
            if (!isServerRefusal) cancel()
        } finally {
            ch?.disconnect()
        }
        return session.isConnected
    }

    @Throws(Exception::class)
    fun enroll(device: Device) {
        val ch = session.openChannel("exec") as ChannelExec
        ch.setCommand("true")
        val result = request(ch, (device.line() + "\n").toByteArray(UTF_8)).trim()
        if (result != "HERDR-ENROLL:OK:${fingerprint(device.publicKeyBlob)}") {
            throw IOException("Enrollment failed")
        }
    }

    @Throws(Exception::class)
    fun rpc(method: String, params: JSONObject): JSONObject =
        requestRpc(socket, method, params, false) as JSONObject

    @Throws(Exception::class)
    fun requestRpc(path: String, method: String, params: JSONObject, core: Boolean): Any {
        if (!path.startsWith("/") || path.indexOf('\u0000') >= 0) throw IOException("Invalid socket")
        val id = UUID.randomUUID().toString()
        val body = JSONObject().put("id", id).put("method", method).put("params", params)
        val ch = session.openChannel("direct-streamlocal@openssh.com") as ChannelDirectStreamLocal
        if (core) body.put("jsonrpc", "2.0")
        ch.setSocketPath(path)
        val response = JSONObject(request(ch, ("$body\n").toByteArray(UTF_8)))
        if (id != response.optString("id")) throw IOException("Unexpected response ID")
        if (response.has("error")) {
            val error = response.getJSONObject("error")
            throw IOException("[${error.optString("code", "unknown")}] ${error.optString("message")}")
        }
        if (core && "2.0" != response.optString("jsonrpc")) throw IOException("Invalid JSON-RPC version")
        return response.get("result")
    }

    fun interface Progress {
        @Throws(Exception::class)
        fun sent(bytes: Long)
    }

    /** One file of the host, for the user to look at. */
    @Throws(Exception::class)
    fun read(path: String): ByteArray {
        if (!path.startsWith("/")) throw IOException("Invalid path")
        val s = session.openChannel("sftp") as ChannelSftp
        try {
            s.connect(10000)
            val info = try {
                s.stat(path)
            } catch (e: SftpException) {
                throw IOException("文件已经不在了", e)
            }
            if (!info.isReg) throw IOException("这不是一个文件")
            if (info.size > 16L * 1024L * 1024L) throw IOException("文件太大，最多看 16 MB")
            val out = ByteArrayOutputStream()
            s.get(path, out)
            return out.toByteArray()
        } finally {
            s.disconnect()
        }
    }

    /** Copies one file of the host into `out`. A transfer that is cancelled or stands still for 40 seconds is cut off. */
    @Throws(Exception::class)
    fun download(path: String, out: OutputStream, limit: Long, cancelled: BooleanSupplier, progress: Progress) {
        val s = session.openChannel("sftp") as ChannelSftp
        val moved = AtomicLong(System.nanoTime())
        val watch = deadlines.scheduleWithFixedDelay({
            if (cancelled.asBoolean || System.nanoTime() - moved.get() > 40_000_000_000L) s.disconnect()
        }, 1, 1, TimeUnit.SECONDS)
        try {
            s.connect(10000)
            s.get(path).use { input ->
                val buffer = ByteArray(65536)
                var total = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n == -1) break
                    moved.set(System.nanoTime())
                    total += n
                    if (total > limit) throw IOException("文件太大")
                    out.write(buffer, 0, n)
                    progress.sent(total)
                }
            }
        } finally {
            watch.cancel(false)
            s.disconnect()
        }
    }

    @Throws(Exception::class)
    fun upload(input: InputStream, name: String): String =
        upload(input, name, Progress {}, BooleanSupplier { false })

    @Throws(Exception::class)
    fun upload(input: InputStream, name: String, progress: Progress, cancelled: BooleanSupplier): String {
        val s = session.openChannel("sftp") as ChannelSftp
        try {
            s.connect(10000)
            val dir = "${s.home}/.heeler-uploads"
            try {
                s.mkdir(dir)
            } catch (e: SftpException) {
                if (!s.lstat(dir).isDir || s.lstat(dir).isLink) throw e
            }
            s.chmod(448, dir) // 0700
            val file = "$dir/${UUID.randomUUID()}-${name.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"
            try {
                s.put(file).use { out ->
                    val buf = ByteArray(32768)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n == -1) break
                        if (cancelled.asBoolean) throw InterruptedIOException("Cancelled")
                        total += n
                        if (total > 64L * 1024L * 1024L) throw IOException("64 MiB maximum")
                        out.write(buf, 0, n)
                        progress.sent(total)
                    }
                }
            } catch (e: Exception) {
                s.rm(file)
                throw e
            }
            return file
        } finally {
            s.disconnect()
        }
    }

    class Terminal @Throws(Exception::class) constructor(
        val owner: Remote,
        cmd: String,
        cols: Int,
        rows: Int
    ) {
        @JvmField
        val ch: ChannelExec = owner.session.openChannel("exec") as ChannelExec

        @JvmField
        val out: OutputStream

        @JvmField
        val `in`: InputStream

        init {
            ch.setPty(true)
            ch.setPtyType("xterm-256color", cols, rows, 0, 0)
            ch.setCommand(PATH + cmd)
            `in` = ch.inputStream
            out = ch.outputStream
            // The bridge serializes constructor, input, resize and close. Only reads are asynchronous.
            try {
                ch.connect(12000)
            } catch (e: Exception) {
                ch.disconnect()
                throw e
            }
        }

        fun interface Encoder {
            fun encode(data: ByteArray, length: Int): String
        }

        @Throws(Exception::class)
        fun run(output: Consumer<String>) {
            run(Encoder { data, n -> Base64.getEncoder().encodeToString(data.copyOf(n)) }, output)
        }

        @Throws(Exception::class)
        fun run(encoder: Encoder, output: Consumer<String>) {
            try {
                val buf = ByteArray(65536)
                while (true) {
                    val first = `in`.read(buf, 0, buf.size)
                    if (first == -1) break
                    var len = first
                    while (len < buf.size && `in`.available() > 0) {
                        val more = `in`.read(buf, len, minOf(`in`.available(), buf.size - len))
                        if (more <= 0) break
                        len += more
                    }
                    // Keep interactive reads and TUI scroll redraws (< 4 KiB)
                    // at 0ms latency; coalesce sustained multi-packet bursts
                    // up to 8ms / 64 KiB, exiting early once the pipe goes idle.
                    if (len >= 4096 && len < buf.size) {
                        val deadline = System.nanoTime() + 8_000_000L
                        var idleTicks = 0
                        while (len < buf.size && !ch.isClosed && !ch.isEOF) {
                            val avail = `in`.available()
                            if (avail > 0) {
                                idleTicks = 0
                                val more = `in`.read(buf, len, minOf(avail, buf.size - len))
                                if (more <= 0) break
                                len += more
                            } else {
                                if (++idleTicks >= 2 || System.nanoTime() >= deadline) break
                                Thread.sleep(1L)
                            }
                        }
                    }
                    val encoded = encoder.encode(buf, len)
                    if (encoded.isNotEmpty()) output.accept(encoded)
                }
            } finally {
                ch.disconnect()
            }
        }

        @Throws(Exception::class)
        fun send(value: String) {
            out.write(value.toByteArray(UTF_8))
            out.flush()
        }
    }
}
