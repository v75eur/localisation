package com.v75eur.loc

import java.util.concurrent.ConcurrentHashMap

object Etat {
    @Volatile var aPos = false
    @Volatile var lat = 0.0
    @Volatile var lng = 0.0
    @Volatile var acc = 0.0
    @Volatile var kmh = 0.0
    val dest = ConcurrentHashMap<String, DoubleArray>()
    @Volatile var alerte: String? = null
}
