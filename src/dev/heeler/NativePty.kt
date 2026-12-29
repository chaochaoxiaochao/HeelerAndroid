package dev.heeler

import java.util.Base64

/** The input belongs to one PTY reader and is reused on the next read. */
object NativePty {
    const val MAX_CHUNK = 65536
    private const val PROBE_WINDOW = 4096
    private val QUERY_0 = "\u001b[?1016\$p\u001b[c".toByteArray(Charsets.ISO_8859_1)
    private val QUERY_1 = "\u001b[?1016\$p\u001b[?u\u001b[c".toByteArray(Charsets.ISO_8859_1)

    @Volatile
    private var loaded = try {
        System.loadLibrary("heeler_pty")
        true
    } catch (_: UnsatisfiedLinkError) {
        false
    }

    @JvmStatic
    private external fun encodeChunk(bytes: ByteArray, length: Int): ByteArray?

    @JvmStatic
    private external fun filterHerdrChunk(
        bytes: ByteArray,
        length: Int,
        state: IntArray,
        pending: ByteArray,
    ): ByteArray?

    @JvmStatic
    fun encode(bytes: ByteArray, length: Int): String {
        require(length in 0..bytes.size)
        if (loaded && length in 1024..MAX_CHUNK) {
            try {
                encodeChunk(bytes, length)?.let { return String(it, Charsets.ISO_8859_1) }
            } catch (_: UnsatisfiedLinkError) {
                loaded = false
            }
        }
        return Base64.getEncoder().encodeToString(if (length == bytes.size) bytes else bytes.copyOf(length))
    }

    /**
     * Stateful Herdr probe stripper + Base64 encoder for one PTY stream.
     * Strips the first `\x1b[?1016$p\x1b[c` or `\x1b[?1016$p\x1b[?u\x1b[c`
     * starting within the initial 4096 bytes (including across chunk boundaries).
     */
    class HerdrFilter {
        private val state = intArrayOf(PROBE_WINDOW, 0)
        private val pending = ByteArray(16)

        fun encode(bytes: ByteArray, length: Int): String {
            require(length in 0..bytes.size)
            if (loaded && length <= MAX_CHUNK) {
                try {
                    filterHerdrChunk(bytes, length, state, pending)?.let {
                        return if (it.isEmpty()) "" else String(it, Charsets.ISO_8859_1)
                    }
                } catch (_: UnsatisfiedLinkError) {
                    loaded = false
                }
            }
            return filterFallback(bytes, length)
        }

        private fun filterFallback(bytes: ByteArray, length: Int): String {
            var remaining = state[0]
            var pendingLen = state[1]
            if (remaining <= 0 && pendingLen == 0) return NativePty.encode(bytes, length)

            val combined = ByteArray(pendingLen + length)
            if (pendingLen > 0) System.arraycopy(pending, 0, combined, 0, pendingLen)
            if (length > 0) System.arraycopy(bytes, 0, combined, pendingLen, length)

            if (remaining <= 0) {
                state[0] = 0
                state[1] = 0
                return Base64.getEncoder().encodeToString(combined)
            }

            val total = combined.size
            val q0Pos = findQuery(combined, total, remaining, QUERY_0)
            val matchPos: Int
            val matchLen: Int
            if (q0Pos >= 0) {
                matchPos = q0Pos
                matchLen = QUERY_0.size
            } else {
                matchPos = findQuery(combined, total, remaining, QUERY_1)
                matchLen = QUERY_1.size
            }
            if (matchPos >= 0) {
                state[0] = 0
                state[1] = 0
                val out = ByteArray(total - matchLen)
                System.arraycopy(combined, 0, out, 0, matchPos)
                System.arraycopy(combined, matchPos + matchLen, out, matchPos, total - matchPos - matchLen)
                return if (out.isEmpty()) "" else Base64.getEncoder().encodeToString(out)
            }

            var hold = trailingPrefix(combined, total)
            var emitLen = total - hold
            remaining -= emitLen
            if (remaining <= 0) {
                emitLen = total
                hold = 0
                remaining = 0
            }
            state[0] = remaining
            state[1] = hold
            if (hold > 0) System.arraycopy(combined, emitLen, pending, 0, hold)
            if (emitLen == 0) return ""
            return Base64.getEncoder().encodeToString(if (emitLen == total) combined else combined.copyOf(emitLen))
        }
    }

    private fun findQuery(buf: ByteArray, len: Int, maxStart: Int, q: ByteArray): Int {
        val limit = minOf(len - q.size, maxStart - 1)
        outer@ for (pos in 0..limit) {
            for (j in q.indices) {
                if (buf[pos + j] != q[j]) continue@outer
            }
            return pos
        }
        return -1
    }

    private fun trailingPrefix(buf: ByteArray, len: Int): Int {
        val maxLen = minOf(len, 15)
        for (i in maxLen downTo 1) {
            if (matchesPrefix(buf, len - i, i, QUERY_0) || matchesPrefix(buf, len - i, i, QUERY_1)) {
                return i
            }
        }
        return 0
    }

    private fun matchesPrefix(buf: ByteArray, start: Int, len: Int, q: ByteArray): Boolean {
        if (len > q.size) return false
        for (j in 0 until len) if (buf[start + j] != q[j]) return false
        return true
    }
}
