package com.v75eur.loc

import android.content.Context
import org.json.JSONObject
import kotlin.math.roundToInt

class Reg(
    val prec: Double, val derive: Double, val sens: Double, val conf: Int,
    val iMouv: Double, val iArret: Double, val kq: Double, val lisse: Boolean, val saut: Double
)

/** Réglages envoyés par l'admin : groupe (regG) puis individuel (regI), qui prime. */
object Reglages {
    private fun p(c: Context) = c.getSharedPreferences("loc", Context.MODE_PRIVATE)
    fun setG(c: Context, json: String) { p(c).edit().putString("regG", json).apply() }
    fun setI(c: Context, json: String) { p(c).edit().putString("regI", json).apply() }

    private fun obj(c: Context, k: String): JSONObject {
        return try { JSONObject(p(c).getString(k, "{}") ?: "{}") } catch (e: Exception) { JSONObject() }
    }

    fun lire(c: Context): Reg {
        val g = obj(c, "regG")
        val i = obj(c, "regI")
        fun d(k: String, def: Double, lo: Double, hi: Double): Double {
            val src = if (i.has(k)) i else g
            return src.optDouble(k, def).coerceIn(lo, hi)
        }
        val lissSrc = if (i.has("lisse")) i else g
        return Reg(
            d("prec", 50.0, 10.0, 150.0),
            d("derive", 10.0, 0.0, 30.0),
            d("sens", 0.8, 0.0, 2.0),
            d("conf", 2.0, 1.0, 5.0).roundToInt(),
            d("iMouv", 3.0, 1.0, 10.0),
            d("iArret", 6.0, 2.0, 30.0),
            d("kq", 4.0, 1.0, 10.0),
            lissSrc.optBoolean("lisse", true),
            d("saut", 60.0, 10.0, 200.0)
        )
    }

    fun resume(c: Context): String {
        val r = lire(c)
        return "précision ≤ " + r.prec.roundToInt() + " m · envoi " + r.iMouv.roundToInt() + " s / " + r.iArret.roundToInt() + " s"
    }
}
