package dev.heeler

import dev.heeler.HostSessionStateMachine.Effect
import dev.heeler.HostSessionStateMachine.ReconnectPolicy
import dev.heeler.HostSessionStateMachine.RunState
import dev.heeler.HostSessionStateMachine.Snapshot
import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

object HostSessionTest {
    private fun checkEq(actual: Any?, expected: Any?, label: String) {
        if (actual != expected) {
            throw AssertionError("$label: expected <$expected>, actual <$actual>")
        }
    }

    private fun checkTrue(cond: Boolean, label: String) {
        if (!cond) throw AssertionError(label)
    }

    @JvmStatic
    fun main(args: Array<String>) {
        testInitialConnectAndDedup()
        testForegroundSupersedesStuckPreauthDial()
        testBackgroundNetworkChangeRememberedForForeground()
        testForegroundNetworkChangeProbesAndReconnectsOnDeadSocket()
        testBackoffPolicyAndNonRetryableErrors()
        testBackgroundFailureWaitsUntilForeground()
        testPausedIgnoresForegroundAndNetworkEvents()
        testTransportLostInForegroundVsBackground()
        testStaleCallbacksIgnored()
        testAdoptConnectedReplacesInFlightAndLiveSession()
        testNetworkLostPausesRetriesUntilAvailable()
        testSuspectTransportTriggersDeduplicatedProbe()
        println("PASS HostSessionStateMachine (12/12)")

        testManagerCancelsStuckPreauthDialImmediatelyOnForeground()
        testManagerBackgroundNetworkSwitchProbesAndReconnects()
        testManagerWakesJumpDependentHost()
        testManagerPauseAndDeleteTeardown()
        testManagerEmitsDiagnosticLogs()
        testManagerReportCallFailureDeadAndTimeout()
        testManagerReleasesUnusedInBackground()
        println("PASS HostConnectionManager (7/7)")
    }

    private fun testInitialConnectAndDedup() {
        val sm = HostSessionStateMachine()
        val e1 = sm.connect()
        checkTrue(e1.any { it is Effect.StartDial && it.generation == 1L && it.attempt == 0 }, "initial StartDial")
        checkEq(sm.snapshot().phase, "connecting", "phase connecting")

        // Second non-forced connect deduplicates.
        checkEq(sm.connect(force = false), emptyList<Effect>(), "dedup connecting")

        val e2 = sm.onConnectSucceeded(1L, "/home/u", "/home/u/.config/herdr/herdr.sock")
        checkEq(e2.size, 1, "emit connected")
        checkEq(sm.snapshot().phase, "connected", "phase connected")
        checkEq(sm.snapshot().connGen, 1L, "connGen 1")
        checkEq(sm.snapshot().home, "/home/u", "home")

        // Non-forced connect on live session is a no-op (keeps 2FA session alive).
        checkEq(sm.connect(force = false), emptyList<Effect>(), "dedup connected")

        // Forced reconnect tears down live session and starts fresh dial.
        val e3 = sm.connect(force = true)
        checkTrue(e3.any { it is Effect.DisconnectSession && it.connGen == 1L }, "forced disconnect")
        checkTrue(e3.any { it is Effect.StartDial && it.generation == 2L }, "forced redial")
        checkEq(sm.snapshot().wasOnline, true, "wasOnline preserved")
    }

    private fun testForegroundSupersedesStuckPreauthDial() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onBackgroundEntered()

        // Short <3s background return with no network change lets dial keep running.
        checkEq(sm.onForegroundReturned(awayMs = 1_500L), emptyList<Effect>(), "brief return keeps dial")
        checkEq(sm.generation, 1L, "same gen after brief return")

        // Long >3s return cancels stuck preauth dial immediately and starts a fresh one.
        sm.onBackgroundEntered()
        val e = sm.onForegroundReturned(awayMs = 5_000L)
        checkTrue(e.any { it is Effect.CancelInFlight && it.generation == 1L }, "cancel stuck preauth")
        checkTrue(e.any { it is Effect.StartDial && it.generation == 2L && it.attempt == 0 }, "fresh dial")

        // Late failure from cancelled gen 1 must be ignored.
        checkEq(sm.onConnectFailed(1L, "Read timed out"), emptyList<Effect>(), "ignore cancelled gen 1 fail")
        checkEq(sm.snapshot().phase, "connecting", "still connecting gen 2")
    }

    private fun testBackgroundNetworkChangeRememberedForForeground() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onConnectSucceeded(1L, "/h", "/s")

        sm.onBackgroundEntered()
        // Network switch while screen locked does not dial in background, but marks networkStale.
        checkEq(sm.onNetworkChanged(inBackgroundNow = true), emptyList<Effect>(), "hidden net change deferred")
        checkTrue(sm.networkStale, "networkStale set")

        // Even a 500ms foreground return triggers probe because network changed while hidden.
        val e = sm.onForegroundReturned(awayMs = 500L)
        val probe = e.filterIsInstance<Effect.StartProbe>().singleOrNull()
        checkTrue(probe != null && probe.connGen == 1L, "probe started on foreground return")
        checkTrue(sm.snapshot().probing, "snapshot reflects probing=true")
        checkTrue(!sm.networkStale, "networkStale cleared")

        // Duplicate probe request while probe in flight is ignored.
        checkEq(sm.onNetworkChanged(), emptyList<Effect>(), "probe deduplicated")

        // Alive probe keeps session intact and clears probing=false.
        val aliveEffects = sm.onProbeFinished(probe!!.generation, probe.connGen, probe.probeToken, alive = true)
        val emitted = aliveEffects.filterIsInstance<Effect.EmitState>().singleOrNull()
        checkTrue(emitted != null && !emitted.snapshot.probing, "alive probe emits probing=false")
        checkEq(sm.snapshot().phase, "connected", "still connected")
        checkTrue(!sm.snapshot().probing, "probing cleared")
    }

    private fun testForegroundNetworkChangeProbesAndReconnectsOnDeadSocket() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onConnectSucceeded(1L, "/h", "/s")

        val e1 = sm.onNetworkChanged(inBackgroundNow = false)
        val probe = e1.filterIsInstance<Effect.StartProbe>().single()
        val e2 = sm.onProbeFinished(probe.generation, probe.connGen, probe.probeToken, alive = false)
        checkTrue(e2.any { it is Effect.DisconnectSession && it.connGen == 1L }, "disconnect dead session")
        checkTrue(e2.any { it is Effect.StartDial && it.generation == 2L }, "redial immediately")

        sm.onConnectSucceeded(2L, "/h", "/s")
        checkEq(sm.snapshot().connGen, 2L, "connGen incremented to 2")
    }

    private fun testBackoffPolicyAndNonRetryableErrors() {
        val sm = HostSessionStateMachine()
        sm.connect()

        // Retryable failure schedules backoff (attempt 1 -> 1000ms at neutral jitter 0.5).
        val e1 = sm.onConnectFailed(1L, "Connection reset", jitter = 0.5)
        val sched1 = e1.filterIsInstance<Effect.ScheduleBackoff>().single()
        checkEq(sched1.delayMs, 1_000L, "attempt 1 delay")
        checkEq(sm.snapshot().phase, "backingOff", "phase backingOff")

        // Firing timer starts attempt 1 dial.
        val e2 = sm.onBackoffFired(sched1.timerToken)
        val dial2 = e2.filterIsInstance<Effect.StartDial>().single()
        checkEq(dial2.attempt, 1, "dial attempt 1")

        // Second retryable failure doubles delay (attempt 2 -> 2000ms).
        val e3 = sm.onConnectFailed(dial2.generation, "Read timed out", jitter = 0.5)
        val sched2 = e3.filterIsInstance<Effect.ScheduleBackoff>().single()
        checkEq(sched2.delayMs, 2_000L, "attempt 2 delay")

        // Foreground network change cancels backoff and resets attempt to 0.
        val e4 = sm.onNetworkChanged(inBackgroundNow = false)
        checkTrue(e4.any { it is Effect.CancelBackoff && it.timerToken == sched2.timerToken }, "cancel backoff")
        val dial3 = e4.filterIsInstance<Effect.StartDial>().single()
        checkEq(dial3.attempt, 0, "attempt reset on network change")

        // Non-retryable Auth fail moves to Failed without scheduling backoff.
        val e5 = sm.onConnectFailed(dial3.generation, "Auth fail for methods 'password'")
        checkTrue(e5.none { it is Effect.ScheduleBackoff }, "no backoff for Auth fail")
        checkEq(sm.snapshot().phase, "failed", "phase failed")
        checkEq(sm.onNetworkChanged(inBackgroundNow = false), emptyList<Effect>(), "failed ignores net change")
        checkEq(sm.onForegroundReturned(awayMs = 10_000L), emptyList<Effect>(), "failed ignores foreground")
    }

    private fun testBackgroundFailureWaitsUntilForeground() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onBackgroundEntered()

        val e1 = sm.onConnectFailed(1L, "Read timed out")
        checkTrue(e1.none { it is Effect.ScheduleBackoff }, "no timer scheduled while hidden")
        checkEq(sm.snapshot().phase, "backingOff", "backingOff waiting for foreground")

        // Returning to foreground wakes immediately even with awayMs=100.
        val e2 = sm.onForegroundReturned(awayMs = 100L)
        checkTrue(e2.any { it is Effect.StartDial && it.attempt == 0 }, "immediate dial on foreground")
    }

    private fun testPausedIgnoresForegroundAndNetworkEvents() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onConnectSucceeded(1L, "/h", "/s")

        val e1 = sm.pause()
        checkTrue(e1.any { it is Effect.DisconnectSession && it.connGen == 1L }, "pause disconnects")
        checkEq(sm.snapshot().phase, "paused", "phase paused")

        checkEq(sm.onNetworkChanged(inBackgroundNow = false), emptyList<Effect>(), "paused ignores net change")
        sm.onBackgroundEntered()
        checkEq(sm.onForegroundReturned(awayMs = 60_000L), emptyList<Effect>(), "paused ignores foreground")

        // Explicit connect resumes.
        val e2 = sm.connect()
        checkTrue(e2.any { it is Effect.StartDial }, "explicit connect resumes from paused")
    }

    private fun testTransportLostInForegroundVsBackground() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onConnectSucceeded(1L, "/h", "/s")

        // Foreground transport loss reconnects immediately.
        val e1 = sm.onTransportLost(1L, "SSH disconnected")
        checkTrue(e1.any { it is Effect.DisconnectSession && it.connGen == 1L }, "fg loss disconnects")
        checkTrue(e1.any { it is Effect.StartDial && it.generation == 2L }, "fg loss redials")

        sm.onConnectSucceeded(2L, "/h", "/s")
        checkEq(sm.snapshot().connGen, 2L, "connGen 2")

        // Background transport loss defers dial until foreground.
        sm.onBackgroundEntered()
        val e2 = sm.onTransportLost(2L, "Broken pipe")
        checkTrue(e2.any { it is Effect.DisconnectSession && it.connGen == 2L }, "bg loss disconnects")
        checkTrue(e2.none { it is Effect.StartDial }, "bg loss does not dial while hidden")
        checkEq(sm.snapshot().phase, "backingOff", "bg loss waits in backingOff")

        val e3 = sm.onForegroundReturned(awayMs = 500L)
        checkTrue(e3.any { it is Effect.StartDial }, "fg return dials after bg loss")
    }

    private fun testStaleCallbacksIgnored() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.connect(force = true) // gen 1 cancelled, now gen 2
        checkEq(sm.onConnectSucceeded(1L, "/old", "/old"), emptyList<Effect>(), "ignore old gen success")
        checkEq(sm.onConnectFailed(1L, "timeout"), emptyList<Effect>(), "ignore old gen fail")
        checkEq(sm.onBackoffFired(999L), emptyList<Effect>(), "ignore unknown timer")
        checkEq(sm.onProbeFinished(1L, 1L, 1L, false), emptyList<Effect>(), "ignore probe while connecting")
    }

    private fun testAdoptConnectedReplacesInFlightAndLiveSession() {
        val sm = HostSessionStateMachine()
        sm.connect() // gen 1 connecting
        val e1 = sm.adoptConnected("/h1", "/s1")
        checkTrue(e1.any { it is Effect.CancelInFlight && it.generation == 1L }, "adopt cancels in-flight")
        checkEq(sm.snapshot().phase, "connected", "adopted connected")
        checkEq(sm.snapshot().connGen, 1L, "adopted connGen 1")

        // Adopting again (e.g. host edited) disconnects old live session and bumps connGen.
        val e2 = sm.adoptConnected("/h2", "/s2")
        checkTrue(e2.any { it is Effect.DisconnectSession && it.connGen == 1L }, "re-adopt disconnects old")
        checkEq(sm.snapshot().connGen, 2L, "re-adopted connGen 2")
        checkEq(sm.snapshot().home, "/h2", "re-adopted home")
        checkTrue(sm.state is RunState.Connected, "state connected")
    }

    private fun testNetworkLostPausesRetriesUntilAvailable() {
        val sm = HostSessionStateMachine()
        sm.connect()
        val fail1 = sm.onConnectFailed(1L, "Read timed out", jitter = 0.5)
        val sched = fail1.filterIsInstance<Effect.ScheduleBackoff>().single()

        // Network lost cancels timer and parks offline without scheduling new retries.
        val lostEffects = sm.onNetworkLost(inBackgroundNow = false)
        checkTrue(lostEffects.any { it is Effect.CancelBackoff && it.timerToken == sched.timerToken }, "cancel backoff on net lost")
        checkTrue(lostEffects.none { it is Effect.ScheduleBackoff || it is Effect.StartDial }, "no retry while offline")
        checkTrue(sm.snapshot().offline, "snapshot offline=true")

        // Network recovery immediately dials with attempt=0 and clears offline.
        val backEffects = sm.onNetworkChanged(inBackgroundNow = false)
        val dial = backEffects.filterIsInstance<Effect.StartDial>().single()
        checkEq(dial.attempt, 0, "attempt reset on network recovery")
        checkTrue(!sm.snapshot().offline, "offline cleared on recovery")
    }

    private fun testSuspectTransportTriggersDeduplicatedProbe() {
        val sm = HostSessionStateMachine()
        sm.connect()
        sm.onConnectSucceeded(1L, "/h", "/s")

        val e1 = sm.onSuspectTransport(1L)
        val probe = e1.filterIsInstance<Effect.StartProbe>().single()
        checkTrue(sm.snapshot().probing, "suspect transport enters probing")
        // Second concurrent timeout while probe is in flight is deduplicated.
        checkEq(sm.onSuspectTransport(1L), emptyList<Effect>(), "suspect probe deduplicated")

        // Dead probe disconnects and immediately redials.
        val e2 = sm.onProbeFinished(probe.generation, probe.connGen, probe.probeToken, alive = false)
        checkTrue(e2.any { it is Effect.DisconnectSession && it.connGen == 1L }, "dead suspect probe disconnects")
        checkTrue(e2.any { it is Effect.StartDial && it.generation == 2L }, "dead suspect probe redials")
    }

    private class FakeSession(val id: Int) {
        val alive = AtomicBoolean(true)
        val disconnected = AtomicBoolean(false)
    }

    private fun testManagerCancelsStuckPreauthDialImmediatelyOnForeground() {
        val now = AtomicLong(1_000L)
        val dialCount = AtomicInteger(0)
        val firstDialEntered = CountDownLatch(1)
        val firstDialCancelled = CountDownLatch(1)
        val events = CopyOnWriteArrayList<Snapshot>()

        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                val n = dialCount.incrementAndGet()
                if (n == 1) {
                    val cancelLatch = CountDownLatch(1)
                    registerCancel.register(Runnable {
                        cancelLatch.countDown()
                        firstDialCancelled.countDown()
                    })
                    firstDialEntered.countDown()
                    // Simulate a 12s stuck preauth handshake that unblocks on cancel().
                    if (cancelLatch.await(5, TimeUnit.SECONDS)) throw IOException("连接已取消")
                    throw IOException("Read timed out")
                }
                return DialOutcome(FakeSession(n), "/home/u", "/home/u/herdr.sock")
            }

            override fun probe(session: FakeSession) = session.alive.get()
            override fun isAlive(session: FakeSession) = session.alive.get()
            override fun disconnect(session: FakeSession) {
                session.alive.set(false)
                session.disconnected.set(true)
            }
            override fun jumpHostId(hostId: String) = ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {
                events.add(snapshot)
            }
        }

        val mgr = HostConnectionManager(
            runtime = runtime,
            policy = ReconnectPolicy(initialDelayMs = 50L, maxDelayMs = 200L, jitterRatio = 0.0),
            clockMs = { now.get() },
            randomUnit = { 0.5 }
        )
        try {
            val pending = mgr.connect("h1")
            checkTrue(firstDialEntered.await(2, TimeUnit.SECONDS), "first dial entered")
            mgr.onBackground()
            now.addAndGet(5_000L) // Away > 3s while preauth is stuck.
            mgr.onForeground()

            checkTrue(firstDialCancelled.await(1, TimeUnit.SECONDS), "stuck preauth dial actively cancelled")
            val snap = pending.get(2, TimeUnit.SECONDS)
            checkEq(snap.phase, "connected", "waiter resolved with fresh connected session")
            checkEq(snap.connGen, 1L, "connGen 1")
            checkEq(mgr.activeSession("h1")?.id, 2, "second dial won")
            checkTrue(events.last().phase == "connected", "last emitted event is connected")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerBackgroundNetworkSwitchProbesAndReconnects() {
        val now = AtomicLong(1_000L)
        val dialCount = AtomicInteger(0)
        val probeCount = AtomicInteger(0)
        val reconnected = CountDownLatch(1)

        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                val n = dialCount.incrementAndGet()
                return DialOutcome(FakeSession(n), "/h$n", "/s$n")
            }

            override fun probe(session: FakeSession): Boolean {
                probeCount.incrementAndGet()
                return session.alive.get()
            }

            override fun isAlive(session: FakeSession) = session.alive.get()
            override fun disconnect(session: FakeSession) {
                session.alive.set(false)
                session.disconnected.set(true)
            }
            override fun jumpHostId(hostId: String) = ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {
                if (snapshot.phase == "connected" && snapshot.connGen == 2L) reconnected.countDown()
            }
        }

        val mgr = HostConnectionManager(runtime = runtime, clockMs = { now.get() }, randomUnit = { 0.5 })
        try {
            val s1 = mgr.connect("h1").get(2, TimeUnit.SECONDS)
            checkEq(s1.connGen, 1L, "initial connGen")
            val oldSession = mgr.activeSession("h1")!!

            mgr.onBackground()
            oldSession.alive.set(false) // Socket died during Wi-Fi switch while locked.
            mgr.onNetworkChanged()
            // Must NOT probe or dial while hidden.
            Thread.sleep(60)
            checkEq(probeCount.get(), 0, "no probe while backgrounded")
            checkEq(dialCount.get(), 1, "no dial while backgrounded")

            // Return even after only 200ms -> remembered networkStale triggers probe + reconnect!
            now.addAndGet(200L)
            mgr.onForeground()
            checkTrue(reconnected.await(2, TimeUnit.SECONDS), "reconnected automatically on foreground")
            checkEq(probeCount.get(), 1, "probed once on foreground")
            checkTrue(oldSession.disconnected.get(), "old session disconnected")
            checkEq(mgr.activeSession("h1")?.id, 2, "new session active")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerWakesJumpDependentHost() {
        val directUp = AtomicBoolean(false)
        val viaConnected = CountDownLatch(1)

        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                if (hostId == "via" && !directUp.get()) throw IOException("SSH disconnected")
                if (hostId == "direct") directUp.set(true)
                return DialOutcome(FakeSession(if (hostId == "direct") 1 else 2), "/h", "/s")
            }

            override fun probe(session: FakeSession) = session.alive.get()
            override fun isAlive(session: FakeSession) = session.alive.get()
            override fun disconnect(session: FakeSession) { session.alive.set(false) }
            override fun jumpHostId(hostId: String) = if (hostId == "via") "direct" else ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {
                if (hostId == "via" && snapshot.phase == "connected") viaConnected.countDown()
            }
        }

        // Long backoff on via so it only succeeds quickly if direct's connect wakes it!
        val mgr = HostConnectionManager(
            runtime = runtime,
            policy = ReconnectPolicy(initialDelayMs = 60_000L, maxDelayMs = 60_000L, jitterRatio = 0.0),
            randomUnit = { 0.5 }
        )
        try {
            val viaAttempt = mgr.connect("via").get(2, TimeUnit.SECONDS)
            checkEq(viaAttempt.phase, "backingOff", "via enters long backoff when direct is down")

            val directSnap = mgr.connect("direct").get(2, TimeUnit.SECONDS)
            checkEq(directSnap.phase, "connected", "direct connects")
            checkTrue(viaConnected.await(2, TimeUnit.SECONDS), "direct connect wakes jump-dependent via")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerPauseAndDeleteTeardown() {
        val dialStarted = CountDownLatch(1)
        val dialCancelled = CountDownLatch(1)

        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                val latch = CountDownLatch(1)
                registerCancel.register(Runnable {
                    latch.countDown()
                    dialCancelled.countDown()
                })
                dialStarted.countDown()
                latch.await(5, TimeUnit.SECONDS)
                throw IOException("连接已取消")
            }

            override fun probe(session: FakeSession) = false
            override fun isAlive(session: FakeSession) = false
            override fun disconnect(session: FakeSession) { session.alive.set(false) }
            override fun jumpHostId(hostId: String) = ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {}
        }

        val mgr = HostConnectionManager(runtime = runtime)
        try {
            val f = mgr.connect("h1")
            checkTrue(dialStarted.await(2, TimeUnit.SECONDS), "dial started")
            mgr.pause("h1")
            checkTrue(dialCancelled.await(1, TimeUnit.SECONDS), "pause cancels in-flight dial")
            checkEq(f.get(2, TimeUnit.SECONDS).phase, "paused", "waiter resolves paused")
            mgr.delete("h1")
            checkEq(mgr.snapshot("h1").phase, "idle", "deleted returns to idle")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerEmitsDiagnosticLogs() {
        val now = AtomicLong(1_000L)
        val logs = CopyOnWriteArrayList<String>()
        val failOnce = AtomicBoolean(true)
        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                now.addAndGet(25L)
                if (failOnce.compareAndSet(true, false)) throw IOException("Read timed out")
                return DialOutcome(FakeSession(1), "/h", "/s")
            }
            override fun probe(session: FakeSession) = true
            override fun isAlive(session: FakeSession) = true
            override fun disconnect(session: FakeSession) { session.alive.set(false) }
            override fun jumpHostId(hostId: String) = ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {}
        }
        val mgr = HostConnectionManager(
            runtime = runtime,
            policy = ReconnectPolicy(initialDelayMs = 20L, maxDelayMs = 50L, jitterRatio = 0.0),
            clockMs = { now.get() },
            randomUnit = { 0.5 },
            log = { id, msg -> logs.add("[$id] $msg") }
        )
        try {
            val first = mgr.connect("h1").get(2, TimeUnit.SECONDS)
            checkEq(first.phase, "backingOff", "first attempt fails to backingOff")
            // Wait for backoff retry to succeed.
            val deadline = System.currentTimeMillis() + 2_000L
            while (mgr.snapshot("h1").phase != "connected" && System.currentTimeMillis() < deadline) {
                Thread.sleep(10)
            }
            checkEq(mgr.snapshot("h1").phase, "connected", "backoff retry succeeded")
            val joined = logs.joinToString("\n")
            checkTrue(joined.contains("[h1] dial start gen=1"), "logs dial start")
            checkTrue(joined.contains("dial fail gen=1 (25ms) IOException: Read timed out -> backingOff"), "logs dial fail with class & elapsed")
            checkTrue(joined.contains("backoff scheduled"), "logs backoff scheduled")
            checkTrue(joined.contains("backoff fired"), "logs backoff fired")
            checkTrue(joined.contains("dial ok gen=2 (25ms) -> connGen=1"), "logs dial ok")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerReportCallFailureDeadAndTimeout() {
        val dialCount = AtomicInteger(0)
        val probeCount = AtomicInteger(0)
        val reconnected = CountDownLatch(1)
        val runtime = object : HostSessionRuntime<FakeSession> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<FakeSession> {
                val n = dialCount.incrementAndGet()
                return DialOutcome(FakeSession(n), "/h$n", "/s$n")
            }
            override fun probe(session: FakeSession): Boolean {
                probeCount.incrementAndGet()
                return session.alive.get()
            }
            override fun isAlive(session: FakeSession) = session.alive.get()
            override fun disconnect(session: FakeSession) {
                session.alive.set(false)
                session.disconnected.set(true)
            }
            override fun jumpHostId(hostId: String) = ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {
                if (snapshot.phase == "connected" && snapshot.connGen == 2L) reconnected.countDown()
            }
        }
        val mgr = HostConnectionManager(runtime = runtime, randomUnit = { 0.5 })
        try {
            val s1 = mgr.connect("h1").get(2, TimeUnit.SECONDS)
            checkEq(s1.connGen, 1L, "initial connected")
            val firstSession = mgr.activeSession("h1")!!

            // Remote command non-zero exit must NOT trigger a probe or reconnect.
            mgr.reportCallFailure("h1", firstSession, IOException("SSH exit 1"))
            mgr.reportCallFailure("h1", firstSession, IOException("[not_found] pane missing"))
            Thread.sleep(40)
            checkEq(probeCount.get(), 0, "application error does not probe")
            checkEq(dialCount.get(), 1, "application error does not redial")

            // Half-open timeout triggers a single probe; if alive, stays connected.
            mgr.reportCallFailure("h1", firstSession, IOException("SSH timeout"))
            val probeDeadline = System.currentTimeMillis() + 1_500L
            while ((probeCount.get() < 1 || mgr.snapshot("h1").probing) && System.currentTimeMillis() < probeDeadline) {
                Thread.sleep(10)
            }
            checkEq(probeCount.get(), 1, "timeout triggered probe")
            checkEq(mgr.snapshot("h1").phase, "connected", "alive probe preserves session")
            checkEq(dialCount.get(), 1, "alive probe does not redial")

            // Dead transport on call failure immediately triggers reconnect to connGen 2.
            firstSession.alive.set(false)
            mgr.reportCallFailure("h1", firstSession, IOException("Broken pipe"))
            checkTrue(reconnected.await(2, TimeUnit.SECONDS), "dead transport call failure redials immediately")
            checkEq(mgr.activeSession("h1")?.id, 2, "reconnected to session 2")
        } finally {
            mgr.shutdown()
        }
    }

    private fun testManagerReleasesUnusedInBackground() {
        // "app" goes through "jump"; "busy" has work on its way; "idle" has nothing to do.
        val closed = CopyOnWriteArrayList<String>()
        val dials = AtomicInteger()
        val runtime = object : HostSessionRuntime<String> {
            override fun dial(hostId: String, registerCancel: CancelSink): DialOutcome<String> = DialOutcome("$hostId-${dials.incrementAndGet()}", "/h", "/s")
            override fun probe(session: String) = true
            override fun isAlive(session: String) = true
            override fun disconnect(session: String) { closed += session.substringBefore('-') }
            override fun jumpHostId(hostId: String) = if (hostId == "app") "jump" else ""
            override fun onStateChanged(hostId: String, snapshot: Snapshot) {}
            override fun mayRelease(hostId: String, session: String) = hostId != "busy" && hostId != "app"
        }
        val mgr = HostConnectionManager(runtime, releaseAfterMs = 80L)
        try {
            val hosts = listOf("jump", "app", "busy", "idle")
            hosts.forEach { mgr.connect(it).get(3, TimeUnit.SECONDS) }
            Thread.sleep(300)
            checkEq(closed.toList(), emptyList<String>(), "nothing is closed while the app is open")
            mgr.onBackground()
            Thread.sleep(400)
            checkEq(closed.toList(), listOf("idle"), "only what nobody uses")
            checkEq(hosts.map { mgr.snapshot(it).phase }, listOf("connected", "connected", "connected", "backingOff"), "phases in the background")
            checkEq(dials.get(), 4, "no dial in the background")
            mgr.onForeground()
            val until = System.nanoTime() + 3_000_000_000L
            while (mgr.snapshot("idle").phase != "connected" && System.nanoTime() < until) Thread.sleep(20)
            checkEq(mgr.snapshot("idle").phase, "connected", "back at once")
            checkEq(dials.get(), 5, "one dial")
        } finally { mgr.shutdown() }
    }
}
