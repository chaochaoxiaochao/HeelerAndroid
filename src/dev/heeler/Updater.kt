package dev.heeler

import android.app.Activity
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import org.json.JSONArray
import org.json.JSONObject

/**
 * Updates the app from its GitHub releases. The phone looks up and downloads by itself; a computer the user is connected to
 * does it only when the phone cannot. The page decides which way, this class does the work and trusts neither way: what is
 * installed has the announced checksum, the signer of the running app and a higher version. A package the Bot delivered in
 * the chat goes the same way, without an announced checksum.
 */
internal class Updater(private val context: Activity, private val progress: (String, Long, Long) -> Unit) {
    companion object {
        private const val REPOSITORY = "chaochaoxiaochao/HeelerAndroid"
        private const val MAX_APK = 120L * 1024 * 1024
        private const val REMOTE = "\$HOME/.cache/heeler-update"
        const val PERMISSION_REQUEST = 5

        private fun folder(context: Context) = File(context.cacheDir, "update")
        /** At most one package lies here, and none once an update ended in any way. */
        fun clean(context: Context) { folder(context).deleteRecursively() }

        private var begun = false
        /** The first screen of a new process: an update that the last one did not end is over. */
        fun begin(context: Context) {
            if (begun) return
            begun = true
            clean(context)
            abandon(context)
        }
        fun abandon(context: Context) {
            val installer = context.packageManager.packageInstaller
            for (old in installer.mySessions) runCatching { installer.abandonSession(old.sessionId) }
        }

        private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
        private fun quote(text: String) = "'" + text.replace("'", "'\\''") + "'"
        private fun signers(info: PackageInfo): Set<String> =
            info.signingInfo?.apkContentsSigners.orEmpty().map { hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }.toSet()
    }

    /** What the system says about the installation. Not exported, so nobody else can say it. */
    class Result : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { heard?.invoke(intent) }
        companion object { @Volatile var heard: ((Intent) -> Unit)? = null }
    }

    /** One download. A new one cancels the last and waits until it has cleaned up, so two never share a file. */
    private class Operation { @Volatile var cancelled = false }

    /** The new version runs now: the package is of no use any more. The system does not open the app again by itself. */
    class Replaced : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
            clean(context)
            NoticeCenter.ensureChannels(context)
            val open = PendingIntent.getActivity(context, 0, Intent(context, Main::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
            val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
            context.getSystemService(NotificationManager::class.java).notify("update".hashCode(), Notification.Builder(context, NoticeCenter.ALERT_CHANNEL)
                .setSmallIcon(R.drawable.heeler).setContentTitle("Heeler 更新好了").setContentText("现在是 $version，点这里打开").setContentIntent(open).setAutoCancel(true).build())
        }
    }

    private val prefs = context.getSharedPreferences("update", Context.MODE_PRIVATE)
    private val own = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    /** Only a debug build can be pointed at another place, by a file that only the tests can write. */
    private val source = File(context.filesDir, "update-source").takeIf { context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 && it.isFile }?.readText()?.trim()
    private val list = source?.let { "$it/releases.json" } ?: "https://api.github.com/repos/$REPOSITORY/releases?per_page=15"
    private val assets = source?.let { "$it/" } ?: "https://github.com/$REPOSITORY/releases/download/"
    private val turn = ReentrantLock()
    @Volatile private var operation: Operation? = null
    /** The checksum of the package that passed. What is handed to the system must still have it. */
    @Volatile private var approved: String? = null

    fun info(): JSONObject = JSONObject().put("version", own.versionName).put("code", own.longVersionCode).put("leftover", JSONArray(leftovers().toList()))
    /** Computers that may still have a package. A name leaves only when that computer said it is gone. */
    private fun leftovers(): Set<String> = prefs.getStringSet("hosts", null).orEmpty()
    private fun note(id: String, there: Boolean) { synchronized(prefs) { prefs.edit().putStringSet("hosts", if (there) leftovers() + id else leftovers() - id).commit() } }
    fun cancel() { operation?.cancelled = true }

    /** Tells of every release, newest first as GitHub has them. The page picks. */
    fun releases(remote: Remote?): JSONArray = JSONArray(if (remote != null) remote.exec("curl -fsSL -m 25 ${quote(list)}") else String(download(list, 8L * 1024 * 1024)))

    /** Brings the package of `version` here and checks it. What fails is deleted on both sides. */
    fun fetch(remote: Remote?, id: String, url: String, sums: String, version: String): String {
        var used = false
        try {
            return bring { part, mine ->
                for (address in listOf(url, sums)) if (!address.startsWith(assets)) throw IOException("下载地址不对")
                val announced = if (remote != null) remote.exec("curl -fsSL -m 25 ${quote(sums)}") else String(download(sums, 64 * 1024, mine))
                val name = url.substringAfterLast('/')
                val expected = announced.lines().map { it.trim().split(Regex("\\s+\\*?")) }.firstOrNull { it.size == 2 && it[1] == name }?.get(0)?.lowercase()
                    ?: throw IOException("这个版本没有校验值，没有安装")
                if (mine.cancelled) throw IOException("已取消")
                if (remote != null) {
                    used = true
                    throughComputer(remote, id, url, part, mine)
                } else part.outputStream().use { out -> stream(url, MAX_APK, mine) { data, n -> out.write(data, 0, n) } }
                progress("check", 0, 0)
                if (hex(digest(part)) != expected) throw IOException("校验值不对，没有安装")
                version
            }
        } finally {
            if (remote != null && used) runCatching { cleanComputer(remote, id) }
        }
    }

    /** Brings a package that lies on a computer, such as one the Bot delivered. The file there is the user's and stays. */
    fun fetchFile(remote: Remote, path: String): String = bring { part, mine ->
        if (!path.startsWith("/")) throw IOException("找不到这个文件")
        val size = remote.exec("if [ -f ${quote(path)} ]; then wc -c < ${quote(path)}; fi").trim().toLongOrNull() ?: throw IOException("电脑上没有这个文件了")
        part.outputStream().use { out -> remote.download(path, out, MAX_APK, { mine.cancelled }) { done -> progress("phone", done, size) } }
        if (part.length() != size) throw IOException("没有传完整，再试一次")
        progress("check", 0, 0)
        null
    }

    /** `work` writes the package and tells which version was announced, if any. Returns the version that is ready to be installed. */
    private fun bring(work: (File, Operation) -> String?): String {
        val mine = Operation()
        synchronized(this) { cancel(); operation = mine }
        return turn.withLock {
            try {
                clean(context)
                approved = null
                val folder = folder(context).apply { mkdirs() }
                val part = File(folder, "heeler.apk.part")
                val version = verify(part, work(part, mine))
                val sum = hex(digest(part))
                if (mine.cancelled) throw IOException("已取消")
                if (!part.renameTo(File(folder, "heeler.apk"))) throw IOException("安装包保存不了")
                approved = sum
                version
            } catch (e: Exception) {
                clean(context)
                throw if (mine.cancelled) IOException("已取消") else e
            }
        }
    }

    private fun throughComputer(remote: Remote, id: String, url: String, target: File, mine: Operation) {
        // Noted first: a crash in between must not leave the file on the computer for good.
        note(id, true)
        // The download ends itself, and only itself, once its directory is gone or is another one. It writes by relative
        // names, so it can never put a file into a later directory. A failure removes the directory, which is how it is told here.
        remote.exec("rm -rf \"$REMOTE\"; mkdir -p \"$REMOTE\" && chmod 700 \"$REMOTE\" && { nohup sh -c " +
            quote("cd \"$REMOTE\" || exit; mine() { [ \"$REMOTE\" -ef . ]; }; curl -fsSL -m 1500 -o heeler.apk.part ${quote(url)} & job=\$!; " +
                "while kill -0 \$job 2>/dev/null; do mine || { kill \$job; exit; }; sleep 1; done; " +
                "wait \$job && mv heeler.apk.part heeler.apk || { mine && rm -rf \"$REMOTE\"; }") + " </dev/null >/dev/null 2>&1 & }; :")
        var total = 0L
        var moved = System.nanoTime()
        while (true) {
            if (mine.cancelled) throw IOException("已取消")
            val state = remote.exec("if [ -e \"$REMOTE/heeler.apk\" ]; then echo done; wc -c < \"$REMOTE/heeler.apk\"; elif [ -d \"$REMOTE\" ]; then echo part; wc -c < \"$REMOTE/heeler.apk.part\" 2>/dev/null || echo 0; else echo failed; fi").trim().lines()
            val size = state.getOrNull(1)?.trim()?.toLongOrNull() ?: 0
            if (state[0] == "failed") throw IOException("电脑没有下载成功")
            if (size != total) moved = System.nanoTime()
            total = size
            if (state[0] == "done") break
            if (System.nanoTime() - moved > 60_000_000_000L) throw IOException("电脑下载停住了")
            progress("computer", total, 0)
            Thread.sleep(700)
        }
        target.outputStream().use { out ->
            remote.download("${remote.home}/.cache/heeler-update/heeler.apk", out, MAX_APK, { mine.cancelled }) { done -> progress("phone", done, total) }
        }
    }

    fun cleanComputer(remote: Remote, id: String) {
        val left = remote.exec("rm -rf \"$REMOTE\"; if [ -e \"$REMOTE\" ]; then echo there; else echo gone; fi").trim()
        if (left != "gone") throw IOException("电脑上的安装包没有删掉")
        note(id, false)
    }

    /** A newer Heeler by the same signer. What a release announced also has to be exactly that version, not only something the same key once signed. */
    private fun verify(apk: File, announced: String?): String {
        val info = context.packageManager.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNING_CERTIFICATES)
        if (info == null || info.packageName != context.packageName) throw IOException("这不是 Heeler 的安装包，没有安装")
        if (signers(info).isEmpty() || signers(info) != signers(own)) throw IOException("签名和现在的不一样，没有安装")
        if (info.longVersionCode <= own.longVersionCode) throw IOException("它不比现在的版本新，没有安装")
        val debug = { flags: Int -> flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 }
        if (debug(info.applicationInfo?.flags ?: 0) && !debug(context.applicationInfo.flags)) throw IOException("这是调试用的安装包，没有安装")
        if (announced != null && (info.versionName != announced || '-' in announced && '-' !in own.versionName.orEmpty())) throw IOException("安装包和说的版本不一致，没有安装")
        return info.versionName.orEmpty()
    }
    private fun digest(apk: File): ByteArray = MessageDigest.getInstance("SHA-256").also { sum -> apk.inputStream().use { copy(it) { data, n -> sum.update(data, 0, n) } } }.digest()
    private fun copy(input: InputStream, write: (ByteArray, Int) -> Unit) {
        val buffer = ByteArray(65536)
        while (true) { val n = input.read(buffer); if (n < 0) return; write(buffer, n) }
    }

    private fun download(address: String, limit: Long, mine: Operation? = null): ByteArray = ByteArrayOutputStream().also { out -> stream(address, limit, mine) { data, n -> out.write(data, 0, n) } }.toByteArray()
    private fun stream(address: String, limit: Long, mine: Operation?, write: (ByteArray, Int) -> Unit) {
        val connection = URL(address).openConnection() as HttpURLConnection
        connection.connectTimeout = 12_000
        connection.readTimeout = 25_000
        try {
            if (connection.responseCode != 200) throw IOException("GitHub 返回 ${connection.responseCode}")
            val total = connection.contentLengthLong
            connection.inputStream.use { input: InputStream ->
                val buffer = ByteArray(65536)
                var done = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    if (mine?.cancelled == true) throw IOException("已取消")
                    done += n
                    if (done > limit) throw IOException("下载的内容太大")
                    write(buffer, n)
                    if (limit == MAX_APK) progress("phone", done, total)
                }
                if (total in 0..Long.MAX_VALUE && done != total) throw IOException("下载中断了")
            }
        } finally { connection.disconnect() }
    }

    fun allowed(): Boolean = context.packageManager.canRequestPackageInstalls()
    fun askPermission() = context.startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")), PERMISSION_REQUEST)

    /** Hands the checked package to the system, which asks the user. `ended` hears once why nothing was installed; after an installation this process is gone. */
    fun install(ended: (String) -> Unit) = turn.withLock {
        val apk = File(folder(context), "heeler.apk")
        val expected = approved
        if (!apk.isFile || expected == null) throw IOException("安装包不在了，重新下载")
        abandon(context)
        val installer = context.packageManager.packageInstaller
        val session = installer.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(context.packageName); setSize(apk.length()) })
        fun end(how: String) {
            Result.heard = null
            approved = null
            clean(context)
            ended(how)
        }
        Result.heard = { intent ->
            if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) == session) when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> try {
                    @Suppress("DEPRECATION") val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                    context.startActivity(confirm!!)
                } catch (e: Exception) {
                    runCatching { installer.abandonSession(session) }
                    end("系统的安装窗口打不开")
                }
                PackageInstaller.STATUS_SUCCESS -> end("installed")
                PackageInstaller.STATUS_FAILURE_ABORTED -> end("cancelled")
                else -> end("系统没有装上：${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty().take(200)}")
            }
        }
        try {
            installer.openSession(session).use { open ->
                // The bytes the system gets are the ones that count, whatever happened to the file since it was checked.
                val sum = MessageDigest.getInstance("SHA-256")
                open.openWrite("heeler.apk", 0, apk.length()).use { out ->
                    apk.inputStream().use { copy(it) { data, n -> sum.update(data, 0, n); out.write(data, 0, n) } }
                    open.fsync(out)
                }
                if (hex(sum.digest()) != expected) throw IOException("安装包变过了，没有安装")
                open.commit(PendingIntent.getBroadcast(context, session, Intent(context, Result::class.java), PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0).intentSender)
            }
        } catch (e: Exception) {
            Result.heard = null
            approved = null
            runCatching { installer.abandonSession(session) }
            clean(context)
            throw e
        }
    }

    /** The user went away from the installer and starts again. */
    fun giveUp() {
        Result.heard = null
        approved = null
        abandon(context)
    }
}
