package com.v75eur.loc

import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec

/** Vérifie les ordres signés de l'admin (ECDSA P-256, signature brute r||s comme WebCrypto). */
object Verif {
    private var cache: Pair<String, PublicKey>? = null

    private fun cle(spub: String): PublicKey {
        val c = cache
        if (c != null && c.first == spub) return c.second
        val raw = B64.dec(spub)
        require(raw.size == 65 && raw[0].toInt() == 4) { "clé de signature invalide" }
        val ap = AlgorithmParameters.getInstance("EC")
        ap.init(ECGenParameterSpec("secp256r1"))
        val params = ap.getParameterSpec(ECParameterSpec::class.java)
        val x = BigInteger(1, raw.copyOfRange(1, 33))
        val y = BigInteger(1, raw.copyOfRange(33, 65))
        val k = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params))
        cache = Pair(spub, k)
        return k
    }

    private fun entier(b: ByteArray): ByteArray {
        var s = 0
        while (s < b.size - 1 && b[s].toInt() == 0) s++
        var v = b.copyOfRange(s, b.size)
        if (v[0].toInt() < 0) v = byteArrayOf(0) + v
        return byteArrayOf(2, v.size.toByte()) + v
    }

    fun ok(spub: String, data: String, sigB64: String): Boolean {
        return try {
            val raw = B64.dec(sigB64)
            if (raw.size != 64) return false
            val r = entier(raw.copyOfRange(0, 32))
            val s = entier(raw.copyOfRange(32, 64))
            val der = byteArrayOf(0x30, (r.size + s.size).toByte()) + r + s
            val sg = Signature.getInstance("SHA256withECDSA")
            sg.initVerify(cle(spub))
            sg.update(data.toByteArray(Charsets.UTF_8))
            sg.verify(der)
        } catch (e: Exception) {
            false
        }
    }
}
