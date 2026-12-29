package dev.heeler

import com.jcraft.jsch.ChannelDirectTCPIP
import com.jcraft.jsch.Proxy
import com.jcraft.jsch.Session
import com.jcraft.jsch.SocketFactory
import java.io.InputStream
import java.io.OutputStream
import java.net.Socket

internal class Jump(private val upstream: Session) : Proxy {
    @Volatile
    private var channel: ChannelDirectTCPIP? = null
    private var input: InputStream? = null
    private var output: OutputStream? = null

    @Throws(Exception::class)
    override fun connect(factory: SocketFactory?, host: String, port: Int, timeout: Int) {
        val ch = upstream.openChannel("direct-tcpip") as ChannelDirectTCPIP
        channel = ch
        ch.setHost(host)
        ch.setPort(port)
        input = ch.inputStream
        output = ch.outputStream
        try {
            ch.connect(timeout)
        } catch (e: Exception) {
            close()
            throw e
        }
    }

    override fun getInputStream(): InputStream? = input

    override fun getOutputStream(): OutputStream? = output

    override fun getSocket(): Socket? = null

    override fun close() {
        channel?.disconnect()
    }
}
