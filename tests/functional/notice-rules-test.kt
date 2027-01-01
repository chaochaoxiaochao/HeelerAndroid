package dev.heeler

import dev.heeler.NoticeRules.From.*
import dev.heeler.NoticeRules.Item
import dev.heeler.NoticeRules.Looking
import dev.heeler.NoticeRules.Memory
import dev.heeler.NoticeRules.Settings
import dev.heeler.NoticeRules.State.*

object NoticeRulesTest {
    private fun eq(actual: Any?, expected: Any?, label: String) {
        if (actual != expected) throw AssertionError("$label: expected <$expected>, actual <$actual>")
    }
    private val all = Settings()
    private fun run(task: String, step: String) = Item(BOT, RUN, "task:$task", "任务$task", task, step = step)
    private fun ask(task: String, id: Int) = Item(BOT, ASK, "decision:$id", "任务$task", task)
    private fun result(task: String, id: Int, at: Long, well: Boolean = true) = Item(BOT, if (well) DONE else BAD, "done:$id", "任务$task", task, at = at)
    private val looked = Memory(emptySet(), 10)

    /** One after another, as the phone hears it. Returns the keys told at each step. */
    private fun story(vararg steps: Pair<List<Item>, Looking?>, settings: Settings = all, start: Memory = looked): List<List<String>> {
        var memory = start
        return steps.map { (items, looking) -> NoticeRules.bot("pc", items, memory, settings, looking).also { memory = it.memory }.tell.map { it.key } }
    }

    @JvmStatic fun main(args: Array<String>) {
        val chat = Looking("pc", BOT); val none: Looking? = null
        // Work, a question, an answer, the result: each is told once, and work itself never.
        eq(story(listOf(run("1", "第 1/3 步")) to none, listOf(ask("1", 7)) to none, listOf(ask("1", 7)) to none, listOf(run("1", "第 3/3 步")) to none,
            listOf(result("1", 9, 20)) to none, listOf(result("1", 9, 20)) to none),
            listOf(listOf(), listOf("decision:7"), listOf(), listOf(), listOf("done:9"), listOf()), "once each")
        // Elsewhere in the app it is told as well. On the page that shows it, it is not, and not later either.
        for ((where, heard) in listOf(Looking("pc", AGENT, "w1:p1") to true, Looking("other", BOT) to true, Looking("pc", BOT, "2") to true, chat to false, Looking("pc", BOT, "1") to false))
            eq(story(listOf(result("1", 9, 20)) to where, listOf(result("1", 9, 20)) to none), listOf(if (heard) listOf("done:9") else listOf(), listOf()), "looking at $where")
        // What was there before this phone looked is no news; what waits for the user is.
        eq(story(listOf(result("1", 9, 20), ask("2", 7)) to none, listOf(result("1", 9, 20), result("2", 10, 30)) to none, start = Memory()), listOf(listOf("decision:7"), listOf("done:10")), "first look")
        // Two at once, one of them not finished.
        eq(story(listOf(result("1", 9, 20), result("2", 10, 21, false)) to none), listOf(listOf("done:9", "done:10")), "two results")
        // Going on with a task takes its old result away, and the next one is told.
        val on = NoticeRules.bot("pc", listOf(run("3", "第 1/2 步")), Memory(emptySet(), 20), all, none)
        eq(on.keep, emptySet<String>(), "the earlier round is over")
        eq(NoticeRules.bot("pc", listOf(result("3", 11, 40)), on.memory, all, none).tell.map { it.key }, listOf("done:11"), "the next round")
        // The bot and the terminals have switches of their own. A switch that comes back on tells nothing old.
        val quiet = Settings(botDone = false)
        eq(story(listOf(result("1", 9, 20), ask("2", 7)) to none, settings = quiet), listOf(listOf("decision:7")), "results off")
        val agent = { state: NoticeRules.State -> Item(AGENT, state, "push:1", "ranking", "w1:p1") }
        eq(listOf(ASK, DONE, BAD, RUN).map { NoticeRules.alerts("pc", agent(it), quiet, none) }, listOf(true, true, true, false), "the bot's switch is not the terminals'")
        eq(listOf(ASK, DONE, BAD).map { NoticeRules.alerts("pc", agent(it), Settings(agentDone = false), none) }, listOf(true, false, false), "terminals only when they ask")
        eq(NoticeRules.alerts("pc", agent(DONE), all, Looking("pc", AGENT, "w1:p1")), false, "its own page")
        eq(NoticeRules.alerts("pc", agent(DONE), all, chat), true, "the chat does not show terminals")

        // The quiet card and the top of the screen.
        fun live(items: List<Item>, glow: Item? = null, s: Settings = all) = NoticeRules.live(items, glow, s, "Heeler 已连接")
        eq(live(emptyList()), NoticeRules.Live("Heeler 已连接", emptyList(), "", null), "nothing to do")
        eq(live(listOf(agent(RUN), agent(ASK))).chip, "", "a terminal never takes the top of the screen")
        eq(live(listOf(run("1", "第 2/3 步"))), NoticeRules.Live("任务1 · 第 2/3 步", emptyList(), "第 2/3 步", RUN), "progress")
        eq(live(listOf(run("1", "第 2/3 步"), ask("2", 7))).let { listOf(it.title, it.chip, it.lines) }, listOf("1 项等你处理", "1 项等你", listOf("任务2 · 等你处理", "任务1 · 第 2/3 步")), "what waits comes first")
        eq(live(listOf(run("2", "第 1/3 步")), result("1", 9, 20)).chip, "✓ 做好了", "a result for a moment, then progress again")
        eq(live(listOf(run("1", "第 2/3 步")), s = Settings(island = false)).let { it.chip to it.title }, "" to "任务1 · 第 2/3 步", "switched off it is only a card")
        eq(live(listOf(Item(BOT, ASK, "stuck:1", "任务1", "1", step = "卡住了"))).let { it.title to it.chip }, "任务1 · 卡住了" to "卡住了", "stuck says so")
        val glow = { items: List<Item>, looking: Looking? -> NoticeRules.bot("pc", items, looked, quiet, looking).glow?.key }
        eq(listOf(glow(listOf(result("1", 9, 20)), none), glow(listOf(result("1", 9, 20)), chat), glow(listOf(result("1", 9, 20, false)), none), glow(listOf(result("1", 9, 5)), none)),
            listOf("done:9", null, null, null), "only new, finished and not looked at")
        println("PASS NoticeRules")
    }
}
