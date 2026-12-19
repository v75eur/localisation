package com.v75eur.loc

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.InputFilter
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var nom: EditText
    private lateinit var etat: TextView
    private lateinit var perms: TextView
    private lateinit var bStart: Button
    private lateinit var bVue: Button
    private lateinit var ctrl: ScrollView
    private lateinit var web: WebView
    private var pret = false
    private var dialogue = false
    private val h = Handler(Looper.getMainLooper())
    private val boucle = object : Runnable {
        override fun run() {
            maj()
            h.postDelayed(this, 1000)
        }
    }

    private fun ok(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_LONG).show()

    private fun bouton(col: LinearLayout, txt: String, couleur: String, f: () -> Unit): Button {
        val b = Button(this)
        b.text = txt
        b.setTextColor(Color.WHITE)
        b.setBackgroundColor(Color.parseColor(couleur))
        b.setOnClickListener { f() }
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = (8 * resources.displayMetrics.density).toInt()
        col.addView(b, lp)
        return b
    }

    private fun texte(col: LinearLayout, txt: String, taille: Float): TextView {
        val t = TextView(this)
        t.text = txt
        t.textSize = taille
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = (8 * resources.displayMetrics.density).toInt()
        col.addView(t, lp)
        return t
    }

    private fun afficherVue(carte: Boolean) {
        web.visibility = if (carte) View.VISIBLE else View.GONE
        ctrl.visibility = if (carte) View.GONE else View.VISIBLE
        bVue.text = if (carte) "⚙️ Contrôles" else "🗺 Carte"
    }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val d = resources.displayMetrics.density
        val racine = LinearLayout(this)
        racine.orientation = LinearLayout.VERTICAL
        racine.setPadding(0, (24 * d).toInt(), 0, 0)

        bVue = Button(this)
        bVue.setOnClickListener { afficherVue(web.visibility != View.VISIBLE) }
        racine.addView(bVue, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        val fl = FrameLayout(this)
        ctrl = ScrollView(this)
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        val pad = (16 * d).toInt()
        col.setPadding(pad, pad, pad, pad)
        ctrl.addView(col)

        texte(col, "📍 Localisation — membre", 22f)
        texte(col, "Ton nom (vu par l'administrateur) :", 14f)
        nom = EditText(this)
        nom.setSingleLine(true)
        nom.filters = arrayOf(InputFilter.LengthFilter(30))
        nom.setText(Prefs.nom(this))
        col.addView(nom, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        texte(col, "À faire une seule fois :", 14f)
        bouton(col, "1. Autoriser la position et les notifications", "#15803d") { demanderPosition() }
        bouton(col, "2. Autoriser la position « tout le temps »", "#15803d") { demanderArrierePlan() }
        bouton(col, "3. Désactiver l'économie de batterie", "#15803d") { batterie() }
        perms = texte(col, "", 15f)

        bStart = bouton(col, "▶ Démarrer le partage", "#1d4ed8") {
            if (TrackService.running) arreter() else demarrer()
        }
        bouton(col, "🆘 SOS", "#dc2626") { sos() }
        etat = texte(col, "", 16f)
        texte(col, "Une notification permanente reste affichée tant que ta position est partagée. Elle continue écran éteint.", 12f)

        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(v: WebView?, u: String?) { pret = true }
        }
        web.loadUrl("file:///android_asset/carte.html")

        fl.addView(ctrl, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        fl.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        racine.addView(fl, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(racine)
        afficherVue(Prefs.actif(this))
    }

    override fun onResume() {
        super.onResume()
        h.post(boucle)
        if (Prefs.actif(this) && !TrackService.running && ok(Manifest.permission.ACCESS_FINE_LOCATION)) demarrer()
    }

    override fun onPause() {
        h.removeCallbacks(boucle)
        super.onPause()
    }

    private fun demanderPosition() {
        val l = ArrayList<String>()
        l.add(Manifest.permission.ACCESS_FINE_LOCATION)
        l.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS)
        requestPermissions(l.toTypedArray(), 1)
    }

    private fun demanderArrierePlan() {
        if (!ok(Manifest.permission.ACCESS_FINE_LOCATION)) { toast("Fais d'abord l'étape 1."); return }
        if (Build.VERSION.SDK_INT >= 30) {
            toast("Choisis Autorisations, Position, puis « Toujours autoriser ».")
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + packageName)))
        } else if (Build.VERSION.SDK_INT == 29) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), 2)
        } else {
            toast("Rien à faire sur ce téléphone.")
        }
    }

    private fun batterie() {
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + packageName)))
        } catch (e: Exception) {
            try { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) } catch (e2: Exception) {}
        }
    }

    private fun demarrer() {
        val n = nom.text.toString().trim()
        if (n.isEmpty()) { toast("Écris ton nom."); afficherVue(false); return }
        if (!ok(Manifest.permission.ACCESS_FINE_LOCATION)) { toast("Autorise d'abord la position (étape 1)."); afficherVue(false); return }
        Prefs.setNom(this, n)
        val i = Intent(this, TrackService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(i) else startService(i)
        } catch (e: Exception) {
            toast("Impossible de démarrer : " + e.message)
        }
    }

    private fun arreter() {
        startService(Intent(this, TrackService::class.java).setAction(TrackService.ACTION_STOP))
    }

    private fun sos() {
        if (!TrackService.running) { toast("Démarre d'abord le partage."); return }
        AlertDialog.Builder(this)
            .setMessage("Envoyer un SOS à l'administrateur ?")
            .setPositiveButton("Oui") { _, _ ->
                Prefs.setSos(this, System.currentTimeMillis())
                toast("🆘 SOS envoyé")
            }
            .setNegativeButton("Non", null)
            .show()
    }

    private fun maj() {
        val fine = ok(Manifest.permission.ACCESS_FINE_LOCATION)
        val bg = Build.VERSION.SDK_INT < 29 || ok(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
        val notif = Build.VERSION.SDK_INT < 33 || ok(Manifest.permission.POST_NOTIFICATIONS)
        val batt = (getSystemService(POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName)
        fun c(v: Boolean) = if (v) "✅" else "❌"
        perms.text = c(fine) + " Position\n" + c(bg) + " Position tout le temps\n" + c(notif) + " Notifications\n" + c(batt) + " Batterie sans restriction"
        bStart.text = if (TrackService.running) "⏹ Arrêter le partage" else "▶ Démarrer le partage"
        etat.text = (if (TrackService.running) Prefs.statut(this) else "Partage arrêté.") + "\n⚙️ " + Reglages.resume(this)

        if (pret && web.visibility == View.VISIBLE) {
            if (Etat.aPos) web.evaluateJavascript("try{maj(" + Etat.lat + "," + Etat.lng + "," + Etat.acc + "," + Etat.kmh + ")}catch(e){}", null)
            val jo = JSONObject()
            for ((k, v) in Etat.dest) jo.put(k, JSONArray().put(v[0]).put(v[1]))
            web.evaluateJavascript("try{dests(" + jo.toString() + ")}catch(e){}", null)
        }

        val a = Etat.alerte
        if (a != null && !dialogue) {
            dialogue = true
            AlertDialog.Builder(this)
                .setTitle("🚨 ORDRE D'URGENCE")
                .setMessage(a)
                .setCancelable(false)
                .setPositiveButton("J'ai compris") { _, _ -> Etat.alerte = null; dialogue = false }
                .show()
        }
    }
}
