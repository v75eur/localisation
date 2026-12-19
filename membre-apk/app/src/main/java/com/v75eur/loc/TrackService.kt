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
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

class TrackService : Service(), LocationListener {
    companion object {
        const val CH = "loc_suivi"
        const val CH_ALERTE = "loc_alerte"
        const val NID = 1
        const val ACTION_STOP = "com.v75eur.loc.STOP"
        @Volatile var running = false
    }

    private val filtre = FiltreGps { Reglages.lire(this) }
    private val mqtt = MqttMini("broker.hivemq.com", 8883) { t, p -> recu(t, p) }
    private var lm: LocationManager? = null
    private var worker: ScheduledExecutorService? = null
    private var wl: PowerManager.WakeLock? = null
    @Volatile private var cfg: Cfg? = null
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

    private fun pi(): PendingIntent =
        PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun construire(texte: String): Notification {
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH) else Notification.Builder(this)
        return b.setContentTitle("Localisation active")
            .setContentText(texte)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(pi())
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private fun premierPlan(texte: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(NotificationChannel(CH, "Suivi de position", NotificationManager.IMPORTANCE_LOW))
            val ca = NotificationChannel(CH_ALERTE, "Alertes et messages", NotificationManager.IMPORTANCE_HIGH)
            ca.enableVibration(true)
            nm.createNotificationChannel(ca)
        }
        val n = construire(texte)
        if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        else startForeground(NID, n)
    }

    private fun notifier(titre: String, texte: String, id: Int) {
        try {
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH_ALERTE) else Notification.Builder(this)
            val n = b.setContentTitle(titre)
                .setContentText(texte)
                .setStyle(Notification.BigTextStyle().bigText(texte))
                .setSmallIcon(android.R.drawable.ic_dialog_alert)
                .setContentIntent(pi())
                .setAutoCancel(true)
                .build()
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(id, n)
        } catch (e: Exception) {
        }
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

    private fun prefixe(c: Cfg): String = "suivi-groupe/" + c.g + "/"
    private fun topic(c: Cfg): String = prefixe(c) + Prefs.moi(this)

    private fun retenu(s: String): Boolean =
        listOf("rassemblement", "chrono", "rdv", "role", "points", "parcours", "admin").contains(s) || s.startsWith("reglages")

    /** Ordres de l'admin : on vérifie la signature avant toute action. */
    private fun recu(topic: String, payload: ByteArray) {
        val c = cfg ?: return
        val pre = prefixe(c)
        if (!topic.startsWith(pre) || payload.isEmpty() || c.spub.isEmpty()) return
        val s = topic.substring(pre.length)
        var m = ""
        try {
            val j = JSONObject(String(payload, Charsets.UTF_8))
            val txt = j.getString("m")
            val t = j.getLong("t")
            if (!Verif.ok(c.spub, s + "|" + t + "|" + txt, j.getString("s"))) { Etat.rejetes++; return }
            if (!retenu(s) && abs(System.currentTimeMillis() - t) > 1800000L) return
            m = txt
            Etat.recus++
        } catch (e: Exception) {
            return
        }
        val moi = Prefs.moi(this)
        when {
            s == "reglages" -> Reglages.setG(this, if (m.isEmpty()) "{}" else m)
            s == "reglages/" + moi -> Reglages.setI(this, if (m.isEmpty()) "{}" else m)
            s == "alerte" -> {
                Etat.alerte = m
                Boite.ajouter(this, "🚨 ALERTE : " + m)
                notifier("🚨 ORDRE D'URGENCE", m, 2)
            }
            s == "msg" -> { Boite.ajouter(this, "✉️ Admin : " + m); notifier("✉️ Message de l'admin", m, 3) }
            s == "priv/" + moi -> { Boite.ajouter(this, "🔒 Privé : " + m); notifier("🔒 Message privé", m, 4) }
            s == "photoAdmin/" + c.g -> {
                try {
                    val o = JSONObject(m)
                    if (Boite.sauverPhoto(this, o.getString("img"))) {
                        Boite.ajouter(this, "📸 Photo de l'admin reçue")
                        notifier("📸 Photo de l'admin", "Ouvre l'appli pour la voir", 5)
                    }
                } catch (e: Exception) {
                }
            }
            s == "retirer" -> if (m == moi) arreter()
            s == "rdv" || s == "rassemblement" || s == "admin" -> {
                try {
                    if (m.isEmpty()) {
                        Etat.dest.remove(s)
                    } else {
                        val o = JSONObject(m)
                        Etat.dest[s] = doubleArrayOf(o.getDouble("lat"), o.getDouble("lng"))
                    }
                } catch (e: Exception) {
                }
            }
        }
    }

    private fun tick() {
        val now = System.currentTimeMillis()
        val w = wl
        if (w != null && !w.isHeld) w.acquire(6 * 3600 * 1000L)

        filtre.affichage()?.let {
            Etat.aPos = true
            Etat.lat = it.lat
            Etat.lng = it.lng
            Etat.acc = it.acc
            Etat.kmh = (it.vit ?: 0.0) * 3.6
        }

        // 1. Configuration (groupe + clés publiques), rafraîchie toutes les heures
        if (cfg == null || now - lastCfg > 3600000L) {
            val nc = ConfigLoader.charger()
            if (nc != null) {
                lastCfg = now
                val ancien = cfg
                if (ancien == null || ancien.g != nc.g || ancien.pub != nc.pub || ancien.spub != nc.spub) {
                    cfg = nc
                    chif = null
                    mqtt.fermer()
                    Prefs.setCfg(this, nc)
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

        // 3. Connexion au broker et abonnement aux ordres
        if (!mqtt.vivant && now >= backoff) {
            if (mqtt.connecter()) {
                echecs = 0
                lastPing = now
            } else {
                echecs++
                backoff = now + min(30000L, 2000L * echecs)
            }
        }
        if (mqtt.vivant && !mqtt.abonne) {
            val moi = Prefs.moi(this)
            val pre = prefixe(c)
            mqtt.abonner(listOf("reglages", "reglages/" + moi, "alerte", "msg", "priv/" + moi, "retirer", "rdv", "rassemblement", "admin", "photoAdmin/" + c.g).map { pre + it })
        }
        if (mqtt.vivant && now - lastPing > 20000L) {
            mqtt.ping()
            lastPing = now
        }

        // 3b. Messages et photos à envoyer à l'admin
        if (mqtt.vivant) {
            while (true) {
                val tx = Etat.msgSortants.poll() ?: break
                val jm = JSONObject()
                jm.put("nom", Prefs.nom(this))
                jm.put("txt", tx)
                jm.put("t", now)
                if (mqtt.publier(prefixe(c) + "mmsg/" + Prefs.moi(this), ch.chiffrer(jm.toString()).toByteArray(), false)) {
                    Boite.ajouter(this, "➡️ Moi : " + tx)
                } else {
                    Etat.msgSortants.add(tx)
                    break
                }
            }
            while (true) {
                val ph = Etat.photosSortantes.poll() ?: break
                val jp = JSONObject()
                jp.put("img", ph)
                jp.put("nom", Prefs.nom(this))
                jp.put("t", now)
                if (mqtt.publier(prefixe(c) + "photo/" + Prefs.moi(this), jp.toString().toByteArray(), false)) {
                    Boite.ajouter(this, "📸 Photo envoyée à l'admin")
                } else {
                    Etat.photosSortantes.add(ph)
                    break
                }
            }
        }

        // 4. Envoi (intervalles réglables)
        val r = Reglages.lire(this)
        val intervalle = ((if (filtre.mouvConfirme) r.iMouv else r.iArret) * 1000).toLong()
        if (now - lastSend < intervalle) return
        lastSend = now
        if (filtre.dernierSignal == 0L || now - filtre.dernierSignal > 60000L) { statut("Recherche du GPS... (sors à l'extérieur)"); return }
        val l = filtre.pourEnvoi()
        if (l == null) { statut("GPS trop imprécis (±" + filtre.accActuelle().roundToInt() + " m, seuil " + r.prec.roundToInt() + " m)"); return }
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
        Etat.aPos = false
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
