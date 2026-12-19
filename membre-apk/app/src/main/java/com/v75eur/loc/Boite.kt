package com.v75eur.loc

import android.content.Context
import android.util.Base64
import org.json.JSONArray
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Historique des messages et dernière photo reçue de l'admin. */
object Boite {
    private fun p(c: Context) = c.getSharedPreferences("loc", Context.MODE_PRIVATE)

    private fun lire(c: Context): JSONArray {
        return try { JSONArray(p(c).getString("boite", "[]")) } catch (e: Exception) { JSONArray() }
    }

    @Synchronized
    fun ajouter(c: Context, texte: String) {
        val a = lire(c)
        val h = SimpleDateFormat("dd/MM HH:mm", Locale.FRANCE).format(Date())
        a.put(h + " — " + texte)
        val n = JSONArray()
        val dep = if (a.length() > 50) a.length() - 50 else 0
        for (i in dep until a.length()) n.put(a.getString(i))
        p(c).edit().putString("boite", n.toString()).apply()
        Etat.nouveau = texte
    }

    @Synchronized
    fun texte(c: Context): String {
        val a = lire(c)
        val sb = StringBuilder()
        for (i in a.length() - 1 downTo 0) sb.append(a.getString(i)).append("\n\n")
        return sb.toString().trim()
    }

    @Synchronized
    fun nombre(c: Context): Int = lire(c).length()

    @Synchronized
    fun effacer(c: Context) {
        p(c).edit().putString("boite", "[]").apply()
    }

    fun fichierPhoto(c: Context): File = File(c.filesDir, "photo_admin.jpg")

    fun sauverPhoto(c: Context, b64: String): Boolean {
        return try {
            fichierPhoto(c).writeBytes(Base64.decode(b64, Base64.DEFAULT))
            Etat.photoNouvelle = true
            true
        } catch (e: Exception) {
            false
        }
    }
}
