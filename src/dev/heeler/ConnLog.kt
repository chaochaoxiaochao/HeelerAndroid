package dev.heeler

import android.content.Context
import android.util.Log
import java.io.File
import java.nio.charset.StandardCharsets.UTF_8
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.Executors

/**
 * Shared persistent ring buffer for connection diagnostics across Main,
 * HostConnectionManager, NetworkMonitor, and PushService. Survives process
 * restarts so connection failures can still be inspected after force-stop.
 */
object ConnLog {
    private const val TAG = "HeelerConn"
    private const val MAX_LINES = 400
    private const val MAX_FILE_BYTES = 128 * 1024L
    private const val FILE_NAME = "conn.log"
    private val TIME_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("MM-dd HH:mm:ss.SSS")

    private val lock = Any()
    private val entries = ArrayDeque<Pair<String, String>>(MAX_LINES)
    @Volatile private var logFile: File? = null
    private var writesSinceCompact = 0
    private val io = Executors.newSingleThreadExecutor { r ->
        Thread(r, "heeler-connlog").apply {
            isDaemon = true
            priority = Thread.MIN_PRIORITY
        }
    }

    fun init(context: Context) {
        initFile(File(context.applicationContext.filesDir, FILE_NAME))
    }

    internal fun initFile(file: File) {
        synchronized(lock) {
            if (logFile == file) return
            logFile = file
            entries.clear()
            if (file.isFile) {
                runCatching {
                    val lines = file.readLines(UTF_8)
                    val start = (lines.size - MAX_LINES).coerceAtLeast(0)
                    for (i in start until lines.size) {
                        val line = lines[i]
                        val sep = line.indexOf('\t')
                        if (sep > 0) {
                            entries.addLast(line.substring(0, sep) to line.substring(sep + 1))
                        }
                    }
                }
            }
        }
    }

    fun record(hostId: String, message: String) {
        val cleanId = hostId.replace('\t', ' ').replace('\n', ' ').ifEmpty { "*" }
        val cleanMsg = message.replace('\r', ' ').replace('\n', ' ')
        val ts = LocalDateTime.now().format(TIME_FMT)
        val formatted = "$ts $cleanMsg"
        runCatching { Log.i(TAG, "[$cleanId] $cleanMsg") }

        val target: File?
        val snapshotToCompact: List<Pair<String, String>>?
        synchronized(lock) {
            if (entries.size >= MAX_LINES) entries.removeFirst()
            entries.addLast(cleanId to formatted)
            target = logFile
            writesSinceCompact += 1
            snapshotToCompact = if (target != null && (writesSinceCompact >= 64 || target.length() > MAX_FILE_BYTES)) {
                writesSinceCompact = 0
                ArrayList(entries)
            } else {
                null
            }
        }

        if (target != null) {
            runCatching {
                io.execute {
                    runCatching {
                        if (snapshotToCompact != null) {
                            val tmp = File(target.parentFile, "$FILE_NAME.tmp")
                            tmp.writeText(
                                snapshotToCompact.joinToString("\n", postfix = "\n") { (id, line) -> "$id\t$line" },
                                UTF_8
                            )
                            if (!tmp.renameTo(target)) {
                                target.writeText(tmp.readText(UTF_8), UTF_8)
                                tmp.delete()
                            }
                        } else {
                            target.appendText("$cleanId\t$formatted\n", UTF_8)
                        }
                    }
                }
            }
        }
    }

    fun read(hostId: String): String = synchronized(lock) {
        entries.asSequence()
            .filter { (id, _) -> id == "*" || id == hostId }
            .map { (_, line) -> line }
            .joinToString("\n")
    }
}
