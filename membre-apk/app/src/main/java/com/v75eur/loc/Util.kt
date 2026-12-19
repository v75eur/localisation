package com.v75eur.loc

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.math.BigInteger
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

object B64 {
    private const val F = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
    fun enc(b: ByteArray): String = Base64.encodeToString(b, F)
    fun dec(s: String): ByteArray = Base64.decode(s, F)
}

class Cfg(val g: String, val pub: String, val spub: String)

object ConfigLoader {
    private const val URL_CFG = "https://v75eur.github.io/localisation/config.json"
    fun charger(): Cfg? {
        return try {
            val c = URL(URL_CFG + "?t=" + System.currentTimeMillis()).openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = 10000
            val txt = c.inputStream.bufferedReader().use { it.readText() }
            c.disconnect()
            val j = JSONObject(txt)
            Cfg(j.getString("g"), j.getString("pub"), j.optString("spub", ""))
        } catch (e: Exception) {
            null
        }
    }
}

private fun fixe32(v: BigInteger): ByteArray {
    val b = v.toByteArray()
    return when {
        b.size == 32 -> b
        b.size > 32 -> b.copyOfRange(b.size - 32, b.size)
        else -> ByteArray(32 - b.size) + b
    }
}

/** Même format que le site : ephPub(65) + iv(12) + AES-GCM, en base64url. */
class Chiffreur(pubB64: String) {
    private val ephPub: ByteArray
    private val cle: SecretKeySpec
    private val rnd = SecureRandom()

    init {
        val raw = B64.dec(pubB64)
        require(raw.size == 65 && raw[0].toInt() == 4) { "clé publique invalide" }
        val kpg = KeyPairGenerator.getInstance("EC")
        kpg.initialize(ECGenParameterSpec("secp256r1"))
        val kp = kpg.generateKeyPair()
        val params = (kp.public as ECPublicKey).params
        val x = BigInteger(1, raw.copyOfRange(1, 33))
        val y = BigInteger(1, raw.copyOfRange(33, 65))
        val adminPub = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params))
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(kp.private)
        ka.doPhase(adminPub, true)
        cle = SecretKeySpec(fixe32(BigInteger(1, ka.generateSecret())), "AES")
        val w = (kp.public as ECPublicKey).w
        ephPub = byteArrayOf(4) + fixe32(w.affineX) + fixe32(w.affineY)
    }

    fun chiffrer(json: String): String {
        val iv = ByteArray(12)
        rnd.nextBytes(iv)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, cle, GCMParameterSpec(128, iv))
        val ct = c.doFinal(json.toByteArray(Charsets.UTF_8))
        return B64.enc(ephPub + iv + ct)
    }
}

object Prefs {
    private fun p(c: Context) = c.getSharedPreferences("loc", Context.MODE_PRIVATE)
    fun nom(c: Context): String = p(c).getString("nom", "") ?: ""
    fun setNom(c: Context, v: String) { p(c).edit().putString("nom", v).apply() }
    fun actif(c: Context): Boolean = p(c).getBoolean("actif", false)
    fun setActif(c: Context, v: Boolean) { p(c).edit().putBoolean("actif", v).apply() }
    fun sos(c: Context): Long = p(c).getLong("sos", 0L)
    fun setSos(c: Context, v: Long) { p(c).edit().putLong("sos", v).apply() }
    fun statut(c: Context): String = p(c).getString("statut", "Arrêté") ?: "Arrêté"
    fun setStatut(c: Context, v: String) { p(c).edit().putString("statut", v).apply() }
    fun moi(c: Context): String {
        val ex = p(c).getString("moi", null)
        if (ex != null) return ex
        val b = ByteArray(12)
        SecureRandom().nextBytes(b)
        val n = B64.enc(b)
        p(c).edit().putString("moi", n).apply()
        return n
    }
    fun cfg(c: Context): Cfg? {
        val g = p(c).getString("g", null)
        val k = p(c).getString("pub", null)
        return if (g != null && k != null) Cfg(g, k, p(c).getString("spub", "") ?: "") else null
    }
    fun setCfg(c: Context, v: Cfg) { p(c).edit().putString("g", v.g).putString("pub", v.pub).putString("spub", v.spub).apply() }
}
