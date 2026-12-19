package com.v75eur.loc

import java.io.DataInputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/** Client MQTT 3.1.1 minimal : connexion TLS, publication (retain), ping. */
class MqttMini(private val host: String, private val port: Int) {
    @Volatile private var sock: Socket? = null
    @Volatile private var out: OutputStream? = null
    @Volatile var vivant = false
        private set

    private fun remLen(n: Int): ByteArray {
        var x = n
        val l = ArrayList<Byte>()
        do {
            var d = x % 128
            x /= 128
            if (x > 0) d = d or 128
            l.add(d.toByte())
        } while (x > 0)
        return l.toByteArray()
    }

    @Synchronized
    fun connecter(): Boolean {
        fermer()
        try {
            val raw = Socket()
            raw.connect(InetSocketAddress(host, port), 10000)
            val s = (SSLSocketFactory.getDefault() as SSLSocketFactory).createSocket(raw, host, port, true) as SSLSocket
            s.soTimeout = 15000
            s.startHandshake()
            if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, s.session)) {
                s.close()
                return false
            }
            val o = s.outputStream
            val din = DataInputStream(s.inputStream)
            val id = ("loc" + java.lang.Long.toString(System.currentTimeMillis(), 36) + (Math.random() * 1e6).toInt()).toByteArray()
            val vh = byteArrayOf(0, 4, 'M'.code.toByte(), 'Q'.code.toByte(), 'T'.code.toByte(), 'T'.code.toByte(), 4, 2, 0, 30)
            val body = vh + byteArrayOf((id.size shr 8).toByte(), id.size.toByte()) + id
            o.write(byteArrayOf(0x10) + remLen(body.size) + body)
            o.flush()
            val ack = ByteArray(4)
            din.readFully(ack)
            if (ack[0].toInt() != 0x20 || ack[3].toInt() != 0) {
                s.close()
                return false
            }
            s.soTimeout = 50000
            sock = s
            out = o
            vivant = true
            val t = Thread { lire(s, din) }
            t.isDaemon = true
            t.start()
            return true
        } catch (e: Exception) {
            fermer()
            return false
        }
    }

    private fun lire(s: Socket, din: DataInputStream) {
        try {
            while (true) {
                din.readUnsignedByte()
                var len = 0
                var mult = 1
                while (true) {
                    val b = din.readUnsignedByte()
                    len += (b and 127) * mult
                    if ((b and 128) == 0) break
                    mult *= 128
                }
                if (len > 0) din.readFully(ByteArray(len))
            }
        } catch (e: Exception) {
        }
        if (sock === s) vivant = false
        try { s.close() } catch (e: Exception) {}
    }

    @Synchronized
    fun publier(topic: String, payload: ByteArray, retain: Boolean): Boolean {
        val o = out ?: return false
        if (!vivant) return false
        return try {
            val t = topic.toByteArray()
            val body = byteArrayOf((t.size shr 8).toByte(), t.size.toByte()) + t + payload
            val head = (0x30 or (if (retain) 1 else 0)).toByte()
            o.write(byteArrayOf(head) + remLen(body.size) + body)
            o.flush()
            true
        } catch (e: Exception) {
            fermer()
            false
        }
    }

    @Synchronized
    fun ping() {
        try {
            out?.write(byteArrayOf(0xC0.toByte(), 0))
            out?.flush()
        } catch (e: Exception) {
            fermer()
        }
    }

    @Synchronized
    fun fermer() {
        vivant = false
        try { sock?.close() } catch (e: Exception) {}
        sock = null
        out = null
    }
}
