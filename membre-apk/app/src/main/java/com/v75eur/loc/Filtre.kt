package com.v75eur.loc

import android.location.Location
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class Fix(val lat: Double, val lng: Double, var acc: Double, val vit: Double?, val cap: Double?, val alt: Double?)
class Lisse(val lat: Double, val lng: Double, val acc: Double, val vit: Double?, val cap: Double?, val alt: Double?)

private class DernierOK(val lat: Double, val lng: Double, val ts: Long)
private class Kal(var lat: Double, var lng: Double, var v: Double, var t: Long, var ts: Long?)

private fun dist(a1: Double, o1: Double, a2: Double, o2: Double): Double {
    val r = FloatArray(1)
    Location.distanceBetween(a1, o1, a2, o2, r)
    return r[0].toDouble()
}

/** Même logique que le site, avec des seuils réglables (Reg) : précision, saut, dérive, confirmation, Kalman. */
class FiltreGps(private val reg: () -> Reg) {
    private var maPos: Fix? = null
    private var dernierOK: DernierOK? = null
    private var cptMouv = 0
    private var vitL: Double? = null
    private var kf: Kal? = null
    @Volatile var mouvConfirme = false
        private set
    @Volatile var dernierSignal = 0L
        private set

    @Synchronized
    fun nouvelle(loc: Location) {
        val r = reg()
        dernierSignal = System.currentTimeMillis()
        val acc = if (loc.hasAccuracy()) loc.accuracy.toDouble() else 9999.0
        val lat = loc.latitude
        val lng = loc.longitude
        val ts = loc.time
        var vit: Double? = if (loc.hasSpeed()) loc.speed.toDouble() else null
        val cap: Double? = if (loc.hasBearing()) loc.bearing.toDouble() else null
        val alt: Double? = if (loc.hasAltitude()) loc.altitude else null
        val pr = dernierOK
        if (acc > r.prec) { maPos?.acc = acc; return }
        var d = 0.0
        if (pr != null) {
            d = dist(pr.lat, pr.lng, lat, lng)
            val dt = max(1.0, (ts - pr.ts) / 1000.0)
            val v0 = vit
            val bouge = (v0 != null && v0 >= 1.0) || d / dt >= 1.0
            cptMouv = if (bouge) cptMouv + 1 else 0
            mouvConfirme = cptMouv >= r.conf
            if (d / dt > r.saut || (!mouvConfirme && d < max(r.derive, acc * r.sens))) { maPos?.acc = acc; return }
        }
        dernierOK = DernierOK(lat, lng, ts)
        if (vit == null && pr != null) {
            val dtv = (ts - pr.ts) / 1000.0
            if (dtv > 0 && dtv < 30) vit = d / dtv
        }
        val v1 = vit
        if (v1 != null) {
            val l = vitL
            val s = if (l == null) v1 else 0.6 * l + 0.4 * v1
            vitL = s
            vit = s
        }
        maPos = Fix(lat, lng, acc, vit, cap, alt)
    }

    /** Position lissée (Kalman si activé), ou null si le GPS dépasse le seuil de précision. */
    @Synchronized
    fun pourEnvoi(): Lisse? {
        val r = reg()
        val p = maPos ?: return null
        if (p.acc > r.prec) return null
        if (!r.lisse) return Lisse(p.lat, p.lng, max(3.0, p.acc), p.vit, p.cap, p.alt)
        val accM = max(p.acc, 3.0)
        val tNow = System.currentTimeMillis()
        val old = kf
        val k: Kal
        if (old == null || tNow - old.t > 120000) {
            k = Kal(p.lat, p.lng, accM * accM, tNow, dernierOK?.ts)
            kf = k
        } else {
            k = old
            val q = if (mouvConfirme) r.kq else r.kq * 0.075
            val dt = (tNow - k.t) / 1000.0
            k.v += dt * q * q
            k.t = tNow
            val dok = dernierOK
            if (dok == null || k.ts != dok.ts) {
                val gain = k.v / (k.v + accM * accM)
                k.lat += gain * (p.lat - k.lat)
                k.lng += gain * (p.lng - k.lng)
                k.v = (1 - gain) * k.v
                k.ts = dok?.ts
            }
        }
        return Lisse(k.lat, k.lng, max(3.0, min(p.acc, sqrt(k.v))), p.vit, p.cap, p.alt)
    }

    @Synchronized
    fun affichage(): Fix? = maPos

    @Synchronized
    fun accActuelle(): Double = maPos?.acc ?: 9999.0
}
