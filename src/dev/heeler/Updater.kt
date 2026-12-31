package dev.heeler

import android.app.Activity
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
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
import org.json.JSONArray
import org.json.JSONObject

/**
 * Updates the app from its GitHub releases. A computer the user is connected to looks up and downloads; the phone does it
 * itself only when no computer can. The page decides which way, this class does the work and trusts neither way: what is
 * installed has the announced checksum, the signer of the running app and a higher version.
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

        private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
        private fun quote(text: String) = "'" + text.replace("'", "'\\''") + "'"
        private fun signers(info: PackageInfo): Set<String> =
            info.signingInfo?.apkContentsSigners.orEmpty().map { hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }.toSet()
    }

    /** The new version runs now: the package is of no use any more. The system does not open the app again by itself. */
    class Replaced : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
            clean(context)
            AgentStatus.ensureChannels(context)
            val open = PendingIntent.getActivity(context, 0, Intent(context, Main::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
            val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
            context.getSystemService(NotificationManager::class.java).notify("update".hashCode(), Notification.Builder(context, AgentStatus.ALERT_CHANNEL)
                .setSmallIcon(R.drawable.heeler).setContentTitle("Heeler 更新好了").setContentText("现在是 $version，点这里打开").setContentIntent(open).setAutoCancel(true).build())
        }
    }

    private val prefs = context.getSharedPreferences("update", Context.MODE_PRIVATE)
    private val own = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    /** Only a debug build can be pointed at another place, by a file that only the tests can write. */
    private val source = File(context.filesDir, "update-source").takeIf { context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 && it.isFile }?.readText()?.trim()
    private val list = source?.let { "$it/releases.json" } ?: "https://api.github.com/repos/$REPOSITORY/releases?per_page=15"
    private val assets = source?.let { "$it/" } ?: "https://github.com/$REPOSITORY/releases/download/"
    @Volatile private var cancelled = false
    private var session = -1

    fun info(): JSONObject = JSONObject().put("version", own.versionName).put("code", own.longVersionCode).put("leftover", prefs.getString("host", null) ?: JSONObject.NULL)
    fun cancel() { cancelled = true }

    /** Tells of every release, newest first as GitHub has them. The page picks. */
    fun releases(remote: Remote?): JSONArray = JSONArray(if (remote != null) remote.exec("curl -fsSL -m 25 ${quote(list)}") else String(download(list, 8L * 1024 * 1024)))

    /** Brings the package here and checks it. What fails is deleted on both sides. */
    fun fetch(remote: Remote?, id: String?, url: String, sums: String): Boolean {
        cancelled = false
        for (address in listOf(url, sums)) if (!address.startsWith(assets)) throw IOException("下载地址不对")
        clean(context)
        val folder = folder(context).apply { mkdirs() }
        val part = File(folder, "heeler.apk.part")
        try {
            val announced = if (remote != null) remote.exec("curl -fsSL -m 25 ${quote(sums)}") else String(download(sums, 64 * 1024))
            val name = url.substringAfterLast('/')
            val expected = announced.lines().map { it.trim().split(Regex("\\s+\\*?")) }.firstOrNull { it.size == 2 && it[1] == name }?.get(0)?.lowercase()
                ?: throw IOException("这个版本没有校验值，没有安装")
            if (remote != null) throughComputer(remote, id!!, url, part) else part.outputStream().use { out -> stream(url, MAX_APK) { data, n -> out.write(data, 0, n) } }
            progress("check", 0, 0)
            verify(part, expected)
            if (!part.renameTo(File(folder, "heeler.apk"))) throw IOException("安装包保存不了")
            return true
        } catch (e: Exception) {
            clean(context)
            throw if (cancelled) IOException("已取消") else e
        } finally {
            if (remote != null) runCatching { cleanComputer(remote) }
        }
    }

    private fun throughComputer(remote: Remote, id: String, url: String, target: File) {
        // Remembered first: a crash in between must not leave the file on the computer for good.
        prefs.edit().putString("host", id).commit()
        val size = "wc -c < \"$REMOTE/heeler.apk"
        remote.exec("rm -rf \"$REMOTE\"; mkdir -p \"$REMOTE\" && chmod 700 \"$REMOTE\" && { nohup sh -c " +
            quote("cd \"$REMOTE\" && if curl -fsSL -m 1500 -o \"$REMOTE/heeler.apk.part\" ${quote(url)}; then mv heeler.apk.part heeler.apk; else rm -rf \"$REMOTE\"; fi") + " </dev/null >/dev/null 2>&1 & }; :")
        var total: Long
        while (true) {
            if (cancelled) throw IOException("已取消")
            val state = remote.exec("if [ -e \"$REMOTE/heeler.apk\" ]; then echo done; $size\"; elif [ -d \"$REMOTE\" ]; then echo part; $size.part\" 2>/dev/null || echo 0; else echo failed; fi").trim().lines()
            total = state.getOrNull(1)?.trim()?.toLongOrNull() ?: 0
            if (state[0] == "failed") throw IOException("电脑没有下载成功")
            if (state[0] == "done") break
            progress("computer", total, 0)
            Thread.sleep(700)
        }
        if (total > MAX_APK) throw IOException("安装包太大")
        target.outputStream().use { out ->
            remote.download("${remote.home}/.cache/heeler-update/heeler.apk", out) { done -> if (cancelled) throw IOException("已取消"); progress("phone", done, total) }
        }
    }

    fun cleanComputer(remote: Remote) {
        remote.exec("pkill -f \"[h]eeler-update.*heeler.apk.part\" 2>/dev/null; rm -rf \"$REMOTE\"")
        prefs.edit().remove("host").commit()
    }

    private fun verify(apk: File, expected: String) {
        val digest = MessageDigest.getInstance("SHA-256")
        apk.inputStream().use { input -> val buffer = ByteArray(65536); while (true) { val n = input.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) } }
        if (hex(digest.digest()) != expected) throw IOException("校验值不对，没有安装")
        val info = context.packageManager.getPackageArchiveInfo(apk.path, PackageManager.GET_SIGNING_CERTIFICATES)
        if (info == null || info.packageName != context.packageName) throw IOException("这不是 Heeler 的安装包，没有安装")
        if (signers(info).isEmpty() || signers(info) != signers(own)) throw IOException("签名和现在的不一样，没有安装")
        if (info.longVersionCode <= own.longVersionCode) throw IOException("它不比现在的版本新，没有安装")
    }

    private fun download(address: String, limit: Long): ByteArray = ByteArrayOutputStream().also { out -> stream(address, limit) { data, n -> out.write(data, 0, n) } }.toByteArray()
    private fun stream(address: String, limit: Long, write: (ByteArray, Int) -> Unit) {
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
                    if (cancelled) throw IOException("已取消")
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

    /** Hands the checked package to the system, which asks the user. `ended` hears why nothing was installed; after an installation this process is gone. */
    fun install(ended: (String) -> Unit) {
        val apk = File(folder(context), "heeler.apk")
        if (!apk.isFile) throw IOException("安装包不在了，重新下载")
        val installer = context.packageManager.packageInstaller
        for (old in installer.mySessions) runCatching { installer.abandonSession(old.sessionId) }
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(context.packageName); setSize(apk.length()) }
        session = installer.createSession(params)
        val action = "${context.packageName}.UPDATE"
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(from: Context, intent: Intent) {
                if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != session) return
                when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                    PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                        @Suppress("DEPRECATION") val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                        if (confirm != null) context.startActivity(confirm)
                    }
                    else -> {
                        context.unregisterReceiver(this)
                        clean(context)
                        ended(if (status == PackageInstaller.STATUS_SUCCESS) "installed" else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "cancelled"
                            else "系统没有装上：${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty().take(200)}")
                    }
                }
            }
        }
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, IntentFilter(action), Context.RECEIVER_NOT_EXPORTED)
        else @Suppress("UnspecifiedRegisterReceiverFlag") context.registerReceiver(receiver, IntentFilter(action))
        try {
            installer.openSession(session).use { open ->
                open.openWrite("heeler.apk", 0, apk.length()).use { out -> apk.inputStream().use { it.copyTo(out) }; open.fsync(out) }
                val result = Intent(action).setPackage(context.packageName)
                open.commit(PendingIntent.getBroadcast(context, session, result, PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0).intentSender)
            }
        } catch (e: Exception) {
            context.unregisterReceiver(receiver)
            clean(context)
            throw e
        }
    }
}
