package dev.heeler

import dev.heeler.HostSessionStateMachine.Effect
import dev.heeler.HostSessionStateMachine.ReconnectPolicy
import dev.heeler.HostSessionStateMachine.RunState
import dev.heeler.HostSessionStateMachine.Snapshot
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.ThreadFactory
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random

data class DialOutcome<S : Any>(
    val session: S,
    val home: String,
    val socket: String
)

fun interface CancelSink {
    fun register(cancel: Runnable)
}

interface HostSessionRuntime<S : Any> {
    @Throws(Exception::class)
    fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<S>

    fun probe(session: S): Boolean
    fun isAlive(session: S): Boolean
    fun disconnect(session: S)
    fun jumpHostId(hostId: String): String
    fun onStateChanged(hostId: String, snapshot: Snapshot)
    /** Whether a connection can be closed in the background and made again later without the user noticing. */
    fun mayRelease(hostId: String, session: S): Boolean = false
}

/**
 * Single native owner of every Host's connection lifecycle: dialing, active
 * cancellation of stuck handshakes, backoff timers, foreground/background
 * transitions, network-path probes, and jump-host wakeups.
 */
class HostConnectionManager<S : Any> @JvmOverloads constructor(
    private val runtime: HostSessionRuntime<S>,
    private val policy: ReconnectPolicy = ReconnectPolicy.DEFAULT,
    private val clockMs: () -> Long = { System.nanoTime() / 1_000_000L },
    private val randomUnit: () -> Double = { Random.nextDouble() },
    private val releaseAfterMs: Long = 300_000L,
    private val log: (hostId: String, message: String) -> Unit = { _, _ -> }
) {
    private class HostEntry<S : Any>(policy: ReconnectPolicy) {
        val sm = HostSessionStateMachine(policy)
        var liveSession: S? = null
        var liveConnGen: Long = 0L
        var inFlightGen: Long = 0L
        var inFlightCancel: (() -> Unit)? = null
        var backoffToken: Long = 0L
        var backoffTask: ScheduledFuture<*>? = null
        val waiters = mutableListOf<CompletableFuture<Snapshot>>()
    }

    private data class DispatchPlan<S : Any>(
        val cancelAction: (() -> Unit)? = null,
        val disconnectSession: S? = null,
        val startDial: Effect.StartDial? = null,
        val startProbe: Pair<Effect.StartProbe, S>? = null,
        val scheduleBackoff: Effect.ScheduleBackoff? = null,
        val cancelBackoff: ScheduledFuture<*>? = null,
        val emitSnapshot: Snapshot? = null,
        val resolvedWaiters: Pair<List<CompletableFuture<Snapshot>>, Snapshot>? = null,
        val wakeJumpDependentsOf: String? = null
    )

    private val lock = Any()
    private val entries = LinkedHashMap<String, HostEntry<S>>()
    private var inBackground = false
    private var backgroundedAtMs = 0L
    private var releaseTask: ScheduledFuture<*>? = null
    @Volatile
    private var shutdownFlag = false

    private val dialSeq = AtomicInteger()
    private val dialPool = Executors.newCachedThreadPool(daemonFactory("heeler-dial"))
    private val timerPool: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor(daemonFactory("heeler-backoff"))

    private fun daemonFactory(prefix: String): ThreadFactory = ThreadFactory { r ->
        Thread(r, "$prefix-${dialSeq.incrementAndGet()}").apply { isDaemon = true }
    }

    private fun entryLocked(hostId: String): HostEntry<S> =
        entries.getOrPut(hostId) {
            HostEntry<S>(policy).also {
                if (inBackground) it.sm.onBackgroundEntered()
            }
        }

    fun activeSession(hostId: String): S? = synchronized(lock) {
        entries[hostId]?.liveSession
    }

    fun snapshot(hostId: String): Snapshot = synchronized(lock) {
        entries[hostId]?.sm?.snapshot() ?: Snapshot("idle", 0L, 0, false, "", "", "")
    }

    /**
     * Request a connection for `hostId`. Returns a future that resolves once
     * the host reaches Connected, BackingOff, Failed, Paused, or Idle.
     * When `force` is false and the host is already Connected, returns
     * immediately without disturbing the live session.
     */
    fun connect(hostId: String, force: Boolean = false): CompletableFuture<Snapshot> {
        val future = CompletableFuture<Snapshot>()
        val (plan, phase) = synchronized(lock) {
            if (shutdownFlag) {
                future.complete(Snapshot("idle", 0L, 0, false, "", "", "Closed"))
                return future
            }
            val entry = entryLocked(hostId)
            val effects = entry.sm.connect(force)
            if (effects.isEmpty() && entry.sm.state is RunState.Connected) {
                future.complete(entry.sm.snapshot())
                return future
            }
            entry.waiters += future
            buildPlanLocked(hostId, entry, effects) to entry.sm.snapshot().phase
        }
        emitLog(hostId, "connect(force=$force) -> $phase")
        execute(hostId, plan)
        return future
    }

    /** Adopt an established session created by synchronous add/edit/pair saveHost(). */
    fun adoptConnected(hostId: String, session: S, home: String, socket: String): Snapshot {
        val (snap, plan) = synchronized(lock) {
            if (shutdownFlag) {
                return@synchronized Snapshot("idle", 0L, 0, false, "", "", "Closed") to
                    DispatchPlan<S>(disconnectSession = session)
            }
            val entry = entryLocked(hostId)
            val effects = entry.sm.adoptConnected(home, socket)
            val plan = buildPlanLocked(hostId, entry, effects, newLiveSession = session)
            entry.sm.snapshot() to plan
        }
        emitLog(hostId, "adoptConnected -> connGen=${snap.connGen}")
        execute(hostId, plan)
        return snap
    }

    fun pause(hostId: String) {
        val plan = synchronized(lock) {
            val entry = entryLocked(hostId)
            val effects = entry.sm.pause()
            buildPlanLocked(hostId, entry, effects)
        }
        emitLog(hostId, "pause")
        execute(hostId, plan)
    }

    fun delete(hostId: String) {
        val plan = synchronized(lock) {
            val entry = entries.remove(hostId) ?: return
            val effects = entry.sm.delete()
            buildPlanLocked(hostId, entry, effects)
        }
        emitLog(hostId, "delete")
        execute(hostId, plan)
    }

    fun isConnected(hostId: String, probe: Boolean): Boolean {
        val session = synchronized(lock) { entries[hostId]?.liveSession } ?: return false
        val alive = runCatching { if (probe) runtime.probe(session) else runtime.isAlive(session) }.getOrDefault(false)
        if (!alive) reportTransportLost(hostId, session, "SSH disconnected")
        return alive
    }

    fun reportTransportLost(hostId: String, session: S, reason: String) {
        val (plan, lostGen) = synchronized(lock) {
            if (shutdownFlag) return
            val entry = entries[hostId] ?: return
            if (entry.liveSession !== session) return
            val gen = entry.liveConnGen
            val effects = entry.sm.onTransportLost(gen, reason)
            buildPlanLocked(hostId, entry, effects) to gen
        }
        emitLog(hostId, "transportLost(connGen=$lostGen): $reason")
        execute(hostId, plan)
    }

    /**
     * Single entry point for SSH exec/rpc/upload/open failures: immediately marks
     * the host lost if the underlying session already closed, or triggers a
     * deduplicated 3s probe when a half-open socket times out / hits I/O errors.
     */
    fun reportCallFailure(hostId: String, session: S, error: Exception) {
        val msg = error.message?.takeIf { it.isNotEmpty() } ?: error.javaClass.simpleName
        val alive = runCatching { runtime.isAlive(session) }.getOrDefault(false)
        if (!alive) {
            reportTransportLost(hostId, session, msg)
            return
        }
        if (!isSuspectTransportError(error, msg)) return
        val (plan, connGen) = synchronized(lock) {
            if (shutdownFlag) return
            val entry = entries[hostId] ?: return
            if (entry.liveSession !== session) return
            val gen = entry.liveConnGen
            val effects = entry.sm.onSuspectTransport(gen)
            if (effects.isEmpty()) return
            buildPlanLocked(hostId, entry, effects) to gen
        }
        emitLog(hostId, "suspectTransport(connGen=$connGen): $msg -> probe")
        execute(hostId, plan)
    }

    private fun isSuspectTransportError(error: Exception, msg: String): Boolean {
        // Remote shell exit codes and JSON-RPC errors prove the SSH transport answered.
        if (msg.startsWith("SSH exit ") || msg.startsWith("[")) return false
        val lower = msg.lowercase()
        if (lower.contains("timeout") || lower.contains("timed out") ||
            lower.contains("broken pipe") || lower.contains("connection reset") ||
            lower.contains("session is down") || lower.contains("channel is not opened") ||
            lower.contains("ssh disconnected") || lower.contains("eof")) {
            return true
        }
        val cause = error.cause
        return cause is java.net.SocketException || cause is java.net.SocketTimeoutException
    }

    fun onBackground() {
        var entered = false
        synchronized(lock) {
            if (shutdownFlag || inBackground) return
            inBackground = true
            backgroundedAtMs = clockMs()
            entries.values.forEach { it.sm.onBackgroundEntered() }
            releaseTask = timerPool.scheduleWithFixedDelay({ runCatching { releaseUnused() } }, releaseAfterMs, releaseAfterMs, TimeUnit.MILLISECONDS)
            entered = true
        }
        if (entered) emitLog("*", "onBackground")
    }

    /** An idle connection still wakes the radio. Coming back dials again, as after any loss in the background. */
    private fun releaseUnused() {
        val live = synchronized(lock) { if (!inBackground) return; entries.mapNotNull { (id, entry) -> entry.liveSession?.let { id to it } } }
        val kept = live.filterNot { (id, session) -> runCatching { runtime.mayRelease(id, session) }.getOrDefault(false) }.mapTo(HashSet()) { it.first }
        // One that is kept needs the one it goes through.
        kept.toList().forEach { kept += runCatching { runtime.jumpHostId(it) }.getOrDefault("") }
        for ((id, session) in live) if (id !in kept) {
            val plan = synchronized(lock) {
                val entry = entries[id]
                if (!inBackground || shutdownFlag || entry == null || entry.liveSession !== session) null
                else buildPlanLocked(id, entry, entry.sm.onTransportLost(entry.liveConnGen, ""))
            } ?: continue
            emitLog(id, "released in the background")
            execute(id, plan)
        }
    }

    fun onForeground(networkOnline: Boolean = true) {
        val awayMs: Long
        val plans = synchronized(lock) {
            if (shutdownFlag) return
            awayMs = if (backgroundedAtMs > 0L) (clockMs() - backgroundedAtMs).coerceAtLeast(0L) else 0L
            inBackground = false
            backgroundedAtMs = 0L
            releaseTask?.cancel(false)
            releaseTask = null
            entries.map { (id, entry) ->
                id to buildPlanLocked(id, entry, entry.sm.onForegroundReturned(awayMs, networkOnline))
            }
        }
        emitLog("*", "onForeground(away=${awayMs}ms, netOnline=$networkOnline)")
        plans.forEach { (id, plan) -> execute(id, plan) }
    }

    fun onNetworkLost() {
        val bg: Boolean
        val plans = synchronized(lock) {
            if (shutdownFlag) return
            bg = inBackground
            entries.map { (id, entry) ->
                id to buildPlanLocked(id, entry, entry.sm.onNetworkLost(inBackground))
            }
        }
        emitLog("*", "onNetworkLost(inBackground=$bg)")
        plans.forEach { (id, plan) -> execute(id, plan) }
    }

    fun onNetworkChanged() {
        val bg: Boolean
        val plans = synchronized(lock) {
            if (shutdownFlag) return
            bg = inBackground
            entries.map { (id, entry) ->
                id to buildPlanLocked(id, entry, entry.sm.onNetworkChanged(inBackground))
            }
        }
        emitLog("*", "onNetworkChanged(inBackground=$bg)")
        plans.forEach { (id, plan) -> execute(id, plan) }
    }

    fun shutdown() {
        val plans = synchronized(lock) {
            if (shutdownFlag) return
            shutdownFlag = true
            val out = entries.map { (id, entry) ->
                id to buildPlanLocked(id, entry, entry.sm.delete())
            }
            entries.clear()
            out
        }
        plans.forEach { (_, plan) ->
            plan.cancelBackoff?.cancel(false)
            plan.cancelAction?.let { runCatching { it() } }
            plan.disconnectSession?.let { runCatching { runtime.disconnect(it) } }
            plan.resolvedWaiters?.let { (list, snap) -> list.forEach { it.complete(snap) } }
        }
        timerPool.shutdownNow()
        dialPool.shutdownNow()
    }

    private fun buildPlanLocked(
        hostId: String,
        entry: HostEntry<S>,
        effects: List<Effect>,
        newLiveSession: S? = null
    ): DispatchPlan<S> {
        var cancelAction: (() -> Unit)? = null
        var disconnectSession: S? = null
        var startDial: Effect.StartDial? = null
        var startProbe: Pair<Effect.StartProbe, S>? = null
        var scheduleBackoff: Effect.ScheduleBackoff? = null
        var cancelBackoff: ScheduledFuture<*>? = null
        var emitSnapshot: Snapshot? = null

        for (effect in effects) {
            when (effect) {
                is Effect.CancelInFlight -> {
                    if (entry.inFlightGen == effect.generation) {
                        cancelAction = entry.inFlightCancel
                        entry.inFlightGen = 0L
                        entry.inFlightCancel = null
                    }
                }
                is Effect.DisconnectSession -> {
                    if (entry.liveConnGen == effect.connGen && entry.liveSession != null) {
                        disconnectSession = entry.liveSession
                        entry.liveSession = null
                        entry.liveConnGen = 0L
                    }
                }
                is Effect.CancelBackoff -> {
                    if (entry.backoffToken == effect.timerToken) {
                        cancelBackoff = entry.backoffTask
                        entry.backoffTask = null
                        entry.backoffToken = 0L
                    }
                }
                is Effect.StartDial -> {
                    startDial = effect
                    entry.inFlightGen = effect.generation
                    entry.inFlightCancel = null
                }
                is Effect.StartProbe -> {
                    val live = entry.liveSession
                    if (live != null && entry.liveConnGen == effect.connGen) {
                        startProbe = effect to live
                    }
                }
                is Effect.ScheduleBackoff -> {
                    scheduleBackoff = effect
                }
                is Effect.EmitState -> {
                    emitSnapshot = effect.snapshot
                }
            }
        }

        if (newLiveSession != null) {
            val s = entry.sm.state as RunState.Connected
            entry.liveSession = newLiveSession
            entry.liveConnGen = s.connGen
        }

        val currentState = entry.sm.state
        val resolvedWaiters = if (entry.waiters.isNotEmpty() && currentState !is RunState.Connecting) {
            val list = ArrayList(entry.waiters)
            entry.waiters.clear()
            list to entry.sm.snapshot()
        } else null

        val wakeJump = if (emitSnapshot?.phase == "connected") hostId else null

        return DispatchPlan(
            cancelAction = cancelAction,
            disconnectSession = disconnectSession,
            startDial = startDial,
            startProbe = startProbe,
            scheduleBackoff = scheduleBackoff,
            cancelBackoff = cancelBackoff,
            emitSnapshot = emitSnapshot,
            resolvedWaiters = resolvedWaiters,
            wakeJumpDependentsOf = wakeJump
        )
    }

    private fun execute(hostId: String, plan: DispatchPlan<S>) {
        plan.cancelBackoff?.cancel(false)
        plan.cancelAction?.let { cancel ->
            emitLog(hostId, "cancel in-flight dial")
            runCatching { dialPool.execute { runCatching { cancel() } } }
                .onFailure { runCatching { cancel() } }
        }
        plan.disconnectSession?.let { session ->
            runCatching { dialPool.execute { runCatching { runtime.disconnect(session) } } }
                .onFailure { runCatching { runtime.disconnect(session) } }
        }
        plan.emitSnapshot?.let { snap ->
            if (!shutdownFlag) runCatching { runtime.onStateChanged(hostId, snap) }
        }
        plan.resolvedWaiters?.let { (list, snap) ->
            list.forEach { it.complete(snap) }
        }
        plan.startDial?.let { dial ->
            if (!shutdownFlag) {
                emitLog(hostId, "dial start gen=${dial.generation} attempt=${dial.attempt}")
                runCatching { dialPool.execute { runDial(hostId, dial.generation) } }
            }
        }
        plan.startProbe?.let { (probe, session) ->
            if (!shutdownFlag) {
                emitLog(hostId, "probe start connGen=${probe.connGen}")
                runCatching { dialPool.execute { runProbe(hostId, probe, session) } }
            }
        }
        plan.scheduleBackoff?.let { backoff ->
            if (!shutdownFlag) {
                emitLog(hostId, "backoff scheduled token=${backoff.timerToken} delay=${backoff.delayMs}ms")
                scheduleBackoffTimer(hostId, backoff.timerToken, backoff.delayMs)
            }
        }
        plan.wakeJumpDependentsOf?.let { jumpId ->
            wakeJumpDependents(jumpId)
        }
    }

    private fun runDial(hostId: String, generation: Long) {
        val register = CancelSink { runnable ->
            val cancel: () -> Unit = { runnable.run() }
            var cancelNow = false
            synchronized(lock) {
                val entry = entries[hostId]
                if (shutdownFlag || entry == null || entry.inFlightGen != generation) {
                    cancelNow = true
                } else {
                    entry.inFlightCancel = cancel
                }
            }
            if (cancelNow) runCatching { cancel() }
        }

        val startedAt = clockMs()
        val outcome: DialOutcome<S>
        try {
            outcome = runtime.dial(hostId, register)
        } catch (e: Exception) {
            val elapsed = (clockMs() - startedAt).coerceAtLeast(0L)
            val msg = e.message?.takeIf { it.isNotEmpty() } ?: e.toString()
            val (plan, nextPhase) = synchronized(lock) {
                val entry = entries[hostId] ?: return
                if (entry.inFlightGen == generation) {
                    entry.inFlightGen = 0L
                    entry.inFlightCancel = null
                }
                val effects = entry.sm.onConnectFailed(
                    dialGeneration = generation,
                    error = msg,
                    jitter = randomUnit()
                )
                buildPlanLocked(hostId, entry, effects) to entry.sm.snapshot().phase
            }
            emitLog(hostId, "dial fail gen=$generation (${elapsed}ms) ${e.javaClass.simpleName}: $msg -> $nextPhase")
            execute(hostId, plan)
            return
        }

        val elapsed = (clockMs() - startedAt).coerceAtLeast(0L)
        var adoptedConnGen = 0L
        val plan = synchronized(lock) {
            val entry = entries[hostId]
            if (shutdownFlag || entry == null) {
                return@synchronized DispatchPlan<S>(disconnectSession = outcome.session)
            }
            if (entry.inFlightGen == generation) {
                entry.inFlightGen = 0L
                entry.inFlightCancel = null
            }
            val effects = entry.sm.onConnectSucceeded(generation, outcome.home, outcome.socket)
            if (effects.isEmpty()) {
                return@synchronized DispatchPlan<S>(disconnectSession = outcome.session)
            }
            adoptedConnGen = entry.sm.snapshot().connGen
            buildPlanLocked(hostId, entry, effects, newLiveSession = outcome.session)
        }
        emitLog(
            hostId,
            if (adoptedConnGen > 0L) "dial ok gen=$generation (${elapsed}ms) -> connGen=$adoptedConnGen"
            else "dial ok gen=$generation (${elapsed}ms) -> discarded(stale)"
        )
        execute(hostId, plan)
    }

    private fun runProbe(hostId: String, probe: Effect.StartProbe, session: S) {
        val startedAt = clockMs()
        val alive = runCatching { runtime.probe(session) }.getOrDefault(false)
        val elapsed = (clockMs() - startedAt).coerceAtLeast(0L)
        emitLog(hostId, "probe done connGen=${probe.connGen} alive=$alive (${elapsed}ms)")
        val plan = synchronized(lock) {
            if (shutdownFlag) return
            val entry = entries[hostId] ?: return
            val effects = entry.sm.onProbeFinished(probe.generation, probe.connGen, probe.probeToken, alive)
            buildPlanLocked(hostId, entry, effects)
        }
        execute(hostId, plan)
    }

    private fun scheduleBackoffTimer(hostId: String, token: Long, delayMs: Long) {
        val task = runCatching {
            timerPool.schedule({
                emitLog(hostId, "backoff fired token=$token")
                val plan = synchronized(lock) {
                    if (shutdownFlag) return@schedule
                    val entry = entries[hostId] ?: return@schedule
                    if (entry.backoffToken == token) {
                        entry.backoffTask = null
                        entry.backoffToken = 0L
                    }
                    val effects = entry.sm.onBackoffFired(token)
                    buildPlanLocked(hostId, entry, effects)
                }
                execute(hostId, plan)
            }, delayMs.coerceAtLeast(0L), TimeUnit.MILLISECONDS)
        }.getOrNull() ?: return

        var cancelImmediately = false
        synchronized(lock) {
            val entry = entries[hostId]
            val s = entry?.sm?.state as? RunState.BackingOff
            if (shutdownFlag || entry == null || s == null || s.timerToken != token) {
                cancelImmediately = true
            } else {
                entry.backoffToken = token
                entry.backoffTask = task
            }
        }
        if (cancelImmediately) task.cancel(false)
    }

    private fun emitLog(hostId: String, message: String) {
        runCatching { log(hostId, message) }
    }

    private fun wakeJumpDependents(jumpHostId: String) {
        val plans = synchronized(lock) {
            if (shutdownFlag || inBackground) return
            entries.entries.mapNotNull { (id, entry) ->
                if (id == jumpHostId) return@mapNotNull null
                if (runCatching { runtime.jumpHostId(id) }.getOrDefault("") != jumpHostId) return@mapNotNull null
                if (entry.sm.state !is RunState.BackingOff) return@mapNotNull null
                id to buildPlanLocked(id, entry, entry.sm.connect(force = false))
            }
        }
        plans.forEach { (id, plan) -> execute(id, plan) }
    }
}
