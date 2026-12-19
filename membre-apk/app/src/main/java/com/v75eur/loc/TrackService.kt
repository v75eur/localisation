package com.v75eur.loc

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.math.roundToInt

class TrackService : Service(), LocationListener {
    companion object {
        const val CH = "loc_suivi"
        const val NID = 1
        const val ACTION_STOP = "com.v75eur.loc.STOP"
        @Volatile var running = false
    }

    private val filtre = FiltreGps()
    private val mqtt = MqttMini("broker.hivemq.com", 8883)
    private var lm: LocationManager? = null
    private var worker: ScheduledExecutorService? = null
    private var wl: PowerManager.WakeLock? = null
    private var cfg: Cfg? = null
    private var chif: Chiffreur? = null
    private var lastCfg = 0L
    private var lastSend = 0L
    private var lastPing = 0L
    private var lastGps = 0L
    private var backoff = 0L
    private var echecs = 0
    private var dernierTexte = ""
    private var arretDemande = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { arreter(); return START_NOT_STICKY }
        if (intent == null && !Prefs.actif(this)) { stopSelf(); return START_NOT_STICKY }
        if (intent != null) Prefs.setActif(this, true)
        try {
            premierPlan("Démarrage...")
        } catch (e: Exception) {
            Prefs.setStatut(this, "Impossible de démarrer : " + e.message)
            Prefs.setActif(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!running) {
            running = true
            arretDemande = false
            Prefs.setSos(this, 0L)
            demarrer()
        }
        return START_STICKY
    }

    private fun construire(texte: String): Notification {
        val pi = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH) else Notification.Builder(this)
        return b.setContentTitle("Localisation active")
            .setContentText(texte)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(pi)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private fun premierPlan(texte: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(NotificationChannel(CH, "Suivi de position", NotificationManager.IMPORTANCE_LOW))
        }
        val n = construire(texte)
        if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        else startForeground(NID, n)
    }

    @Synchronized
    private fun statut(t: String) {
        if (t == dernierTexte) return
        dernierTexte = t
        Prefs.setStatut(this, t)
        try {
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NID, construire(t))
        } catch (e: Exception) {
        }
    }

    private fun demarrer() {
        cfg = Prefs.cfg(this)
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val w = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "loc:suivi")
        w.setReferenceCounted(false)
        w.acquire(6 * 3600 * 1000L)
        wl = w
        gps()
        val ex = Executors.newSingleThreadScheduledExecutor()
        worker = ex
        ex.scheduleWithFixedDelay({
            try { tick() } catch (t: Throwable) { statut("Erreur : " + t.message) }
        }, 1, 1, TimeUnit.SECONDS)
    }

    @SuppressLint("MissingPermission")
    private fun gps() {
        lastGps = System.currentTimeMillis()
        try {
            val m = getSystemService(Context.LOCATION_SERVICE) as LocationManager
            lm = m
            if (!m.isProviderEnabled(LocationManager.GPS_PROVIDER)) statut("⚠️ Active la localisation (GPS) dans les réglages")
            m.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
        } catch (e: SecurityException) {
            statut("⚠️ Permission de position refusée")
        } catch (e: Exception) {
            statut("⚠️ GPS indisponible")
        }
    }

    private fun batterie(): Int? {
        return try {
            val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val v = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            if (v in 0..100) v else null
        } catch (e: Exception) {
            null
        }
    }

    private fun topic(c: Cfg): String = "suivi-groupe/" + c.g + "/" + Prefs.moi(this)

    private fun tick() {
        val now = System.currentTimeMillis()
        val w = wl
        if (w != null && !w.isHeld) w.acquire(6 * 3600 * 1000L)

        // 1. Configuration (groupe + clé publique), rafraîchie toutes les heures
        if (cfg == null || now - lastCfg > 3600000L) {
            val c = ConfigLoader.charger()
            if (c != null) {
                lastCfg = now
                val ancien = cfg
                if (ancien == null || ancien.g != c.g || ancien.pub != c.pub) {
                    cfg = c
                    chif = null
                    Prefs.setCfg(this, c)
                }
            } else {
                lastCfg = now - 3600000L + 15000L
            }
        }
        val c = cfg
        if (c == null) { statut("En attente de la configuration (internet ?)"); return }
        if (chif == null) chif = Chiffreur(c.pub)
        val ch = chif ?: return

        // 2. Relance du GPS s'il se tait
        if (now - filtre.dernierSignal > 120000L && now - lastGps > 120000L) {
            try { lm?.removeUpdates(this) } catch (e: Exception) {}
            gps()
        }

        // 3. Connexion au broker
        if (!mqtt.vivant && now >= backoff) {
            if (mqtt.connecter()) {
                echecs = 0
                lastPing = now
            } else {
                echecs++
                backoff = now + min(30000L, 2000L * echecs)
            }
        }
        if (mqtt.vivant && now - lastPing > 20000L) {
            mqtt.ping()
            lastPing = now
        }

        // 4. Envoi (3 s en mouvement, 6 s à l'arrêt)
        val intervalle = if (filtre.mouvConfirme) 3000L else 6000L
        if (now - lastSend < intervalle) return
        lastSend = now
        if (filtre.dernierSignal == 0L || now - filtre.dernierSignal > 60000L) { statut("Recherche du GPS... (sors à l'extérieur)"); return }
        val l = filtre.pourEnvoi()
        if (l == null) { statut("GPS trop imprécis (±" + filtre.accActuelle().roundToInt() + " m)"); return }
        if (!mqtt.vivant) { statut("Hors ligne, reconnexion..."); return }
        val j = JSONObject()
        j.put("lat", l.lat)
        j.put("lng", l.lng)
        j.put("acc", l.acc)
        l.vit?.let { j.put("vit", it) }
        l.cap?.let { j.put("cap", it) }
        l.alt?.let { j.put("alt", it) }
        j.put("nom", Prefs.nom(this))
        j.put("t", now)
        val sos = Prefs.sos(this)
        if (sos > 0L) j.put("sos", sos)
        batterie()?.let { j.put("bat", it) }
        val ok = mqtt.publier(topic(c), ch.chiffrer(j.toString()).toByteArray(), true)
        if (ok) {
            val kmh = ((l.vit ?: 0.0) * 3.6).roundToInt()
            statut("🟢 Envoi actif · ±" + l.acc.roundToInt() + " m · " + kmh + " km/h")
        } else {
            statut("Hors ligne, reconnexion...")
        }
    }

    private fun arreter() {
        arretDemande = true
        Prefs.setActif(this, false)
        Prefs.setStatut(this, "Arrêté")
        try { lm?.removeUpdates(this) } catch (e: Exception) {}
        val ex = worker
        val c = cfg
        if (ex != null && !ex.isShutdown) {
            ex.execute {
                try {
                    if (c != null) {
                        if (!mqtt.vivant) mqtt.connecter()
                        mqtt.publier(topic(c), ByteArray(0), true)
                    }
                } catch (e: Exception) {
                }
                mqtt.fermer()
                try { wl?.release() } catch (e: Exception) {}
            }
            ex.shutdown()
        } else {
            mqtt.fermer()
            try { wl?.release() } catch (e: Exception) {}
        }
        running = false
        stopForeground(true)
        stopSelf()
    }

    override fun onDestroy() {
        try { lm?.removeUpdates(this) } catch (e: Exception) {}
        if (!arretDemande) {
            worker?.shutdownNow()
            mqtt.fermer()
            try { wl?.release() } catch (e: Exception) {}
        }
        running = false
        super.onDestroy()
    }

    override fun onLocationChanged(loc: Location) { filtre.nouvelle(loc) }
    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}
    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
}
