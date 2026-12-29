package dev.heeler

/**
 * Pure connection lifecycle state machine for a single Host.
 * Modeled after upstream iOS `HostSessionStateMachine` so every connect, probe,
 * backoff, cancel, foreground resume, and network-change decision lives in one
 * deterministic, invariant-checked place.
 */
class HostSessionStateMachine(
    private val policy: ReconnectPolicy = ReconnectPolicy.DEFAULT
) {
    companion object {
        const val STALE_AWAY_MS = 3_000L

        private val NON_RETRYABLE = Regex(
            "auth fail|auth cancel|userauth fail|host ?key|fingerprint|invalid remote home|invalid jump host|expired qr|连接信息已变动",
            RegexOption.IGNORE_CASE
        )

        fun isRetryableError(message: String?): Boolean =
            message.isNullOrEmpty() || !NON_RETRYABLE.containsMatchIn(message)
    }

    data class ReconnectPolicy(
        val initialDelayMs: Long = 1_000L,
        val maxDelayMs: Long = 30_000L,
        val jitterRatio: Double = 0.25
    ) {
        init {
            require(initialDelayMs >= 0L)
            require(maxDelayMs >= initialDelayMs)
            require(jitterRatio in 0.0..1.0)
        }

        fun delayMs(attempt: Int, randomUnit: Double): Long {
            val clamped = attempt.coerceAtLeast(1)
            val shift = (clamped - 1).coerceAtMost(10)
            val base = minOf(maxDelayMs, initialDelayMs shl shift)
            val factor = 1.0 + (randomUnit.coerceIn(0.0, 1.0) * 2.0 - 1.0) * jitterRatio
            return minOf(maxDelayMs, (base * factor).toLong().coerceAtLeast(0L))
        }

        companion object {
            val DEFAULT = ReconnectPolicy()
        }
    }

    sealed class RunState {
        object Idle : RunState()
        object Paused : RunState()
        data class Connecting(
            val generation: Long,
            val attempt: Int,
            val wasOnline: Boolean,
            val lastError: String
        ) : RunState()

        data class Connected(
            val generation: Long,
            val connGen: Long,
            val home: String,
            val socket: String
        ) : RunState()

        data class BackingOff(
            val generation: Long,
            val attempt: Int,
            val delayMs: Long,
            val lastError: String,
            val timerToken: Long,
            val wasOnline: Boolean
        ) : RunState()

        data class Failed(
            val generation: Long,
            val error: String,
            val wasOnline: Boolean
        ) : RunState()
    }

    data class Snapshot(
        val phase: String,
        val connGen: Long,
        val attempt: Int,
        val wasOnline: Boolean,
        val home: String,
        val socket: String,
        val error: String,
        val probing: Boolean = false,
        val offline: Boolean = false
    )

    sealed class Effect {
        data class CancelInFlight(val generation: Long) : Effect()
        data class DisconnectSession(val connGen: Long) : Effect()
        data class StartDial(val generation: Long, val attempt: Int) : Effect()
        data class StartProbe(val generation: Long, val connGen: Long, val probeToken: Long) : Effect()
        data class ScheduleBackoff(val timerToken: Long, val delayMs: Long) : Effect()
        data class CancelBackoff(val timerToken: Long) : Effect()
        data class EmitState(val snapshot: Snapshot) : Effect()
    }

    var state: RunState = RunState.Idle
        private set
    var generation: Long = 0L
        private set
    var connGen: Long = 0L
        private set
    var wasOnline: Boolean = false
        private set
    var inBackground: Boolean = false
        private set
    var networkStale: Boolean = false
        private set
    var networkOffline: Boolean = false
        private set
    var activeProbeToken: Long = 0L
        private set

    private var nextTimerToken: Long = 0L
    private var nextProbeToken: Long = 0L

    fun snapshot(): Snapshot = when (val s = state) {
        RunState.Idle -> Snapshot("idle", connGen, 0, wasOnline, "", "", "")
        RunState.Paused -> Snapshot("paused", connGen, 0, wasOnline, "", "", "")
        is RunState.Connecting -> Snapshot("connecting", connGen, s.attempt, s.wasOnline, "", "", s.lastError)
        is RunState.Connected -> Snapshot(
            "connected", s.connGen, 0, true, s.home, s.socket, "",
            probing = activeProbeToken != 0L
        )
        is RunState.BackingOff -> Snapshot(
            "backingOff", connGen, s.attempt, s.wasOnline, "", "", s.lastError,
            offline = networkOffline
        )
        is RunState.Failed -> Snapshot("failed", connGen, 0, s.wasOnline, "", "", s.error)
    }

    fun connect(force: Boolean = false): List<Effect> {
        val effects = mutableListOf<Effect>()
        networkOffline = false
        when (val s = state) {
            RunState.Idle, RunState.Paused, is RunState.Failed -> {
                networkStale = false
                startFreshDial(effects, attempt = 0, lastError = "")
            }
            is RunState.BackingOff -> {
                networkStale = false
                if (s.timerToken != 0L) effects += Effect.CancelBackoff(s.timerToken)
                startFreshDial(effects, attempt = 0, lastError = "")
            }
            is RunState.Connecting -> {
                if (!force) return emptyList()
                networkStale = false
                effects += Effect.CancelInFlight(s.generation)
                startFreshDial(effects, attempt = 0, lastError = "")
            }
            is RunState.Connected -> {
                if (!force) return emptyList()
                networkStale = false
                activeProbeToken = 0L
                effects += Effect.DisconnectSession(s.connGen)
                startFreshDial(effects, attempt = 0, lastError = "")
            }
        }
        checkInvariants()
        return effects
    }

    /** Adopt an already-connected Remote produced by synchronous add/edit/pair saveHost(). */
    fun adoptConnected(home: String, socket: String): List<Effect> {
        val effects = mutableListOf<Effect>()
        teardownCurrent(effects)
        generation += 1L
        connGen += 1L
        wasOnline = true
        networkStale = false
        activeProbeToken = 0L
        state = RunState.Connected(generation, connGen, home, socket)
        effects += Effect.EmitState(snapshot())
        checkInvariants()
        return effects
    }

    fun pause(): List<Effect> {
        if (state == RunState.Paused) return emptyList()
        val effects = mutableListOf<Effect>()
        teardownCurrent(effects)
        generation += 1L
        networkStale = false
        activeProbeToken = 0L
        state = RunState.Paused
        effects += Effect.EmitState(snapshot())
        checkInvariants()
        return effects
    }

    fun delete(): List<Effect> {
        if (state == RunState.Idle) return emptyList()
        val effects = mutableListOf<Effect>()
        teardownCurrent(effects)
        generation += 1L
        wasOnline = false
        networkStale = false
        activeProbeToken = 0L
        state = RunState.Idle
        effects += Effect.EmitState(snapshot())
        checkInvariants()
        return effects
    }

    fun onConnectSucceeded(dialGeneration: Long, home: String, socket: String): List<Effect> {
        val s = state as? RunState.Connecting ?: return emptyList()
        if (s.generation != dialGeneration) return emptyList()
        connGen += 1L
        wasOnline = true
        activeProbeToken = 0L
        state = RunState.Connected(dialGeneration, connGen, home, socket)
        checkInvariants()
        return listOf(Effect.EmitState(snapshot()))
    }

    fun onConnectFailed(
        dialGeneration: Long,
        error: String,
        retryable: Boolean = isRetryableError(error),
        jitter: Double = 0.5
    ): List<Effect> {
        val s = state as? RunState.Connecting ?: return emptyList()
        if (s.generation != dialGeneration) return emptyList()
        if (!retryable) {
            state = RunState.Failed(dialGeneration, error, s.wasOnline)
            checkInvariants()
            return listOf(Effect.EmitState(snapshot()))
        }
        val nextAttempt = s.attempt + 1
        if (inBackground || networkOffline) {
            state = RunState.BackingOff(dialGeneration, nextAttempt, 0L, error, 0L, s.wasOnline)
            checkInvariants()
            return listOf(Effect.EmitState(snapshot()))
        }
        val delayMs = policy.delayMs(nextAttempt, jitter)
        nextTimerToken += 1L
        val token = nextTimerToken
        state = RunState.BackingOff(dialGeneration, nextAttempt, delayMs, error, token, s.wasOnline)
        checkInvariants()
        return listOf(
            Effect.ScheduleBackoff(token, delayMs),
            Effect.EmitState(snapshot())
        )
    }

    fun onBackoffFired(timerToken: Long): List<Effect> {
        val s = state as? RunState.BackingOff ?: return emptyList()
        if (timerToken == 0L || s.timerToken != timerToken) return emptyList()
        if (inBackground || networkOffline) {
            state = s.copy(delayMs = 0L, timerToken = 0L)
            checkInvariants()
            return emptyList()
        }
        val effects = mutableListOf<Effect>()
        startFreshDial(effects, attempt = s.attempt, lastError = s.lastError)
        checkInvariants()
        return effects
    }

    fun onBackgroundEntered(): List<Effect> {
        inBackground = true
        checkInvariants()
        return emptyList()
    }

    fun onForegroundReturned(awayMs: Long, networkOnline: Boolean = !networkOffline): List<Effect> {
        inBackground = false
        if (networkOnline) networkOffline = false
        val stale = networkStale || awayMs > STALE_AWAY_MS
        networkStale = false
        val effects = mutableListOf<Effect>()
        when (val s = state) {
            RunState.Idle, RunState.Paused, is RunState.Failed -> return emptyList()
            is RunState.BackingOff -> {
                if (networkOffline) return emptyList()
                if (s.timerToken != 0L) effects += Effect.CancelBackoff(s.timerToken)
                startFreshDial(effects, attempt = 0, lastError = s.lastError)
            }
            is RunState.Connecting -> {
                if (networkOffline) {
                    effects += Effect.CancelInFlight(s.generation)
                    generation += 1L
                    state = RunState.BackingOff(generation, 0, 0L, "网络已断开", 0L, s.wasOnline)
                    effects += Effect.EmitState(snapshot())
                } else if (stale) {
                    effects += Effect.CancelInFlight(s.generation)
                    startFreshDial(effects, attempt = 0, lastError = s.lastError)
                }
            }
            is RunState.Connected -> {
                if (stale) startProbeIfIdle(s, effects)
            }
        }
        checkInvariants()
        return effects
    }

    fun onNetworkLost(inBackgroundNow: Boolean = inBackground): List<Effect> {
        networkOffline = true
        if (inBackgroundNow) {
            inBackground = true
            networkStale = true
            checkInvariants()
            return emptyList()
        }
        inBackground = false
        val effects = mutableListOf<Effect>()
        when (val s = state) {
            RunState.Idle, RunState.Paused, is RunState.Failed -> return emptyList()
            is RunState.Connecting -> {
                effects += Effect.CancelInFlight(s.generation)
                generation += 1L
                state = RunState.BackingOff(generation, 0, 0L, "网络已断开", 0L, s.wasOnline)
                effects += Effect.EmitState(snapshot())
            }
            is RunState.BackingOff -> {
                if (s.timerToken != 0L) effects += Effect.CancelBackoff(s.timerToken)
                state = s.copy(attempt = 0, delayMs = 0L, timerToken = 0L, lastError = s.lastError.ifEmpty { "网络已断开" })
                effects += Effect.EmitState(snapshot())
            }
            is RunState.Connected -> {
                startProbeIfIdle(s, effects)
            }
        }
        checkInvariants()
        return effects
    }

    fun onNetworkChanged(inBackgroundNow: Boolean = inBackground): List<Effect> {
        networkOffline = false
        if (inBackgroundNow) {
            inBackground = true
            networkStale = true
            checkInvariants()
            return emptyList()
        }
        inBackground = false
        networkStale = false
        val effects = mutableListOf<Effect>()
        when (val s = state) {
            RunState.Idle, RunState.Paused, is RunState.Failed -> return emptyList()
            is RunState.BackingOff -> {
                if (s.timerToken != 0L) effects += Effect.CancelBackoff(s.timerToken)
                startFreshDial(effects, attempt = 0, lastError = s.lastError)
            }
            is RunState.Connecting -> {
                effects += Effect.CancelInFlight(s.generation)
                startFreshDial(effects, attempt = 0, lastError = s.lastError)
            }
            is RunState.Connected -> {
                startProbeIfIdle(s, effects)
            }
        }
        checkInvariants()
        return effects
    }

    fun onSuspectTransport(sessionConnGen: Long): List<Effect> {
        val s = state as? RunState.Connected ?: return emptyList()
        if (s.connGen != sessionConnGen) return emptyList()
        val effects = mutableListOf<Effect>()
        startProbeIfIdle(s, effects)
        checkInvariants()
        return effects
    }

    fun onProbeFinished(
        probeGeneration: Long,
        sessionConnGen: Long,
        probeToken: Long,
        alive: Boolean
    ): List<Effect> {
        val s = state as? RunState.Connected ?: return emptyList()
        if (s.generation != probeGeneration || s.connGen != sessionConnGen || activeProbeToken != probeToken) {
            return emptyList()
        }
        activeProbeToken = 0L
        if (alive) {
            checkInvariants()
            return listOf(Effect.EmitState(snapshot()))
        }
        val effects = mutableListOf<Effect>()
        effects += Effect.DisconnectSession(s.connGen)
        if (inBackground || networkOffline) {
            generation += 1L
            val reason = if (networkOffline) "网络已断开" else ""
            state = RunState.BackingOff(generation, 0, 0L, reason, 0L, wasOnline = true)
            effects += Effect.EmitState(snapshot())
        } else {
            startFreshDial(effects, attempt = 0, lastError = "")
        }
        checkInvariants()
        return effects
    }

    fun onTransportLost(sessionConnGen: Long, reason: String): List<Effect> {
        val s = state as? RunState.Connected ?: return emptyList()
        if (s.connGen != sessionConnGen) return emptyList()
        activeProbeToken = 0L
        val effects = mutableListOf<Effect>()
        effects += Effect.DisconnectSession(s.connGen)
        if (inBackground || networkOffline) {
            generation += 1L
            val err = if (networkOffline && reason.isEmpty()) "网络已断开" else reason
            state = RunState.BackingOff(generation, 0, 0L, err, 0L, wasOnline = true)
            effects += Effect.EmitState(snapshot())
        } else {
            startFreshDial(effects, attempt = 0, lastError = reason)
        }
        checkInvariants()
        return effects
    }

    private fun startFreshDial(effects: MutableList<Effect>, attempt: Int, lastError: String) {
        generation += 1L
        activeProbeToken = 0L
        state = RunState.Connecting(generation, attempt, wasOnline, lastError)
        effects += Effect.StartDial(generation, attempt)
        effects += Effect.EmitState(snapshot())
    }

    private fun startProbeIfIdle(s: RunState.Connected, effects: MutableList<Effect>) {
        if (activeProbeToken != 0L) return
        nextProbeToken += 1L
        activeProbeToken = nextProbeToken
        effects += Effect.StartProbe(s.generation, s.connGen, activeProbeToken)
        effects += Effect.EmitState(snapshot())
    }

    private fun teardownCurrent(effects: MutableList<Effect>) {
        when (val s = state) {
            is RunState.Connecting -> effects += Effect.CancelInFlight(s.generation)
            is RunState.Connected -> effects += Effect.DisconnectSession(s.connGen)
            is RunState.BackingOff -> if (s.timerToken != 0L) effects += Effect.CancelBackoff(s.timerToken)
            RunState.Idle, RunState.Paused, is RunState.Failed -> {}
        }
    }

    private fun checkInvariants() {
        when (val s = state) {
            RunState.Idle, RunState.Paused -> {
                check(activeProbeToken == 0L) { "Active probe while $s" }
            }
            is RunState.Connecting -> {
                check(s.generation == generation)
                check(activeProbeToken == 0L)
            }
            is RunState.Connected -> {
                check(s.generation == generation)
                check(s.connGen == connGen && connGen > 0L)
                check(wasOnline)
            }
            is RunState.BackingOff -> {
                check(s.generation == generation)
                check(activeProbeToken == 0L)
            }
            is RunState.Failed -> {
                check(s.generation == generation)
                check(activeProbeToken == 0L)
            }
        }
    }
}
