package dev.heeler

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import java.util.concurrent.CopyOnWriteArraySet

/**
 * Single process-wide ConnectivityManager observer shared by Main and
 * PushService. Detects default network loss, recovery, transport changes
 * (Wi-Fi/cellular/VPN), and same-network IP/interface changes (e.g. AP roaming).
 */
object NetworkMonitor {
    enum class Event { AVAILABLE, CHANGED, LOST }

    fun interface Listener {
        fun onNetworkEvent(event: Event, detail: String)
    }

    private val lock = Any()
    private val listeners = CopyOnWriteArraySet<Listener>()
    private var registered = false
    private var initialized = false
    @Volatile private var online = true
    private var activeNetId = ""
    private var transportSig = ""
    private var linkSig = ""

    fun isOnline(): Boolean = online

    fun ensureStarted(context: Context) {
        synchronized(lock) {
            if (registered) return
            val app = context.applicationContext
            ConnLog.init(app)
            val cm = app.getSystemService(ConnectivityManager::class.java) ?: return
            val initial = cm.activeNetwork
            online = initial != null
            if (initial != null) {
                activeNetId = initial.toString()
                cm.getNetworkCapabilities(initial)?.let { transportSig = formatCaps(it) }
                cm.getLinkProperties(initial)?.let { linkSig = formatLink(it) }
                initialized = true
            }
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    val netId = network.toString()
                    var emit: Pair<Event, String>? = null
                    synchronized(lock) {
                        val wasOnline = online
                        val changedNet = initialized && activeNetId.isNotEmpty() && activeNetId != netId
                        online = true
                        activeNetId = netId
                        if (changedNet) {
                            transportSig = ""
                            linkSig = ""
                        }
                        if (!wasOnline) {
                            initialized = true
                            emit = Event.AVAILABLE to "available($netId)"
                        } else if (changedNet) {
                            emit = Event.CHANGED to "switch($netId)"
                        } else {
                            initialized = true
                        }
                    }
                    emit?.let { (ev, detail) -> dispatch(ev, detail) }
                }

                override fun onCapabilitiesChanged(network: Network, c: NetworkCapabilities) {
                    val netId = network.toString()
                    val caps = formatCaps(c)
                    var emit: Pair<Event, String>? = null
                    synchronized(lock) {
                        val wasOnline = online
                        val prevNet = activeNetId
                        val prevCaps = transportSig
                        online = true
                        activeNetId = netId
                        transportSig = caps
                        if (!initialized) {
                            initialized = true
                        } else if (!wasOnline) {
                            emit = Event.AVAILABLE to "available($netId:$caps)"
                        } else if (prevNet != netId || (prevCaps.isNotEmpty() && prevCaps != caps)) {
                            emit = Event.CHANGED to "caps($netId:$caps)"
                        }
                    }
                    emit?.let { (ev, detail) -> dispatch(ev, detail) }
                }

                override fun onLinkPropertiesChanged(network: Network, lp: LinkProperties) {
                    val netId = network.toString()
                    val link = formatLink(lp)
                    if (link.isEmpty()) return
                    var emit: Pair<Event, String>? = null
                    synchronized(lock) {
                        if (activeNetId.isNotEmpty() && activeNetId != netId) return
                        val prevLink = linkSig
                        linkSig = link
                        if (initialized && prevLink.isNotEmpty() && prevLink != link) {
                            emit = Event.CHANGED to "link($netId:$link)"
                        }
                    }
                    emit?.let { (ev, detail) -> dispatch(ev, detail) }
                }

                override fun onLost(network: Network) {
                    val netId = network.toString()
                    val stillHasNetwork = runCatching { cm.activeNetwork != null }.getOrDefault(false)
                    var emit: Pair<Event, String>? = null
                    synchronized(lock) {
                        if (activeNetId.isNotEmpty() && activeNetId != netId) return
                        if (!stillHasNetwork) {
                            if (online || initialized) {
                                online = false
                                activeNetId = ""
                                transportSig = ""
                                linkSig = ""
                                initialized = true
                                emit = Event.LOST to "lost($netId)"
                            }
                        } else {
                            // Another default network is already active; let its onAvailable/onCapabilitiesChanged
                            // fire the path change instead of transiently reporting offline.
                            activeNetId = ""
                            transportSig = ""
                            linkSig = ""
                        }
                    }
                    emit?.let { (ev, detail) -> dispatch(ev, detail) }
                }
            }
            runCatching {
                cm.registerDefaultNetworkCallback(cb)
                registered = true
            }
        }
    }

    fun addListener(context: Context, listener: Listener) {
        ensureStarted(context)
        listeners.add(listener)
    }

    fun removeListener(listener: Listener) {
        listeners.remove(listener)
    }

    private fun dispatch(event: Event, detail: String) {
        ConnLog.record("*", "net $event: $detail")
        for (l in listeners) {
            runCatching { l.onNetworkEvent(event, detail) }
        }
    }

    private fun formatCaps(c: NetworkCapabilities): String =
        "w=${c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)}," +
            "c=${c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)}," +
            "v=${c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)}"

    private fun formatLink(lp: LinkProperties): String {
        val iface = lp.interfaceName.orEmpty()
        val addrs = lp.linkAddresses.asSequence()
            .map { it.address }
            .filter { !it.isLinkLocalAddress && !it.isLoopbackAddress }
            .mapNotNull { it.hostAddress }
            .sorted()
            .joinToString(",")
        return if (addrs.isEmpty()) iface else "$iface:$addrs"
    }
}
