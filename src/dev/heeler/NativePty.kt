package dev.heeler

import java.util.Base64

/** The input belongs to one PTY reader and is reused on the next read. */
object NativePty {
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
    fun encode(bytes: ByteArray, length: Int): String {
        require(length in 0..bytes.size)
        if (loaded && length in 1024..8192) {
            try {
                encodeChunk(bytes, length)?.let { return String(it, Charsets.ISO_8859_1) }
            } catch (_: UnsatisfiedLinkError) {
                loaded = false
            }
        }
        return Base64.getEncoder().encodeToString(if (length == bytes.size) bytes else bytes.copyOf(length))
    }
}
