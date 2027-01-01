package dev.heeler

/**
 * What the phone tells about the work on a computer. Everything that can be told comes here as an [Item]; where it came from
 * only says which switches count. No Android in here, so that every case can be tested on its own.
 */
object NoticeRules {
    enum class From { BOT, AGENT }
    enum class State { ASK, DONE, BAD, RUN }

    /** One thing. `key` names this occurrence of it, `thing` the task or pane, and `at` is the computer's time of a result. */
    data class Item @JvmOverloads constructor(
        val from: From, val state: State, val key: String, val title: String,
        val thing: String = "", val target: String = "", val step: String = "", val at: Long = 0
    )

    data class Settings @JvmOverloads constructor(
        val botAsk: Boolean = true, val botDone: Boolean = true, val island: Boolean = true,
        val agentAsk: Boolean = true, val agentDone: Boolean = true
    )

    /** What is on the screen now. An empty `thing` is the chat with the bot, which shows all it does. */
    data class Looking(val host: String, val from: From, val thing: String = "")

    /** What was told already. Without `doneAt` this phone has not looked before: what is there by then is no news. */
    data class Memory(val asked: Set<String> = emptySet(), val doneAt: Long? = null)

    /** `keep` are the keys whose notices may stay. `glow` is a result to show for a moment where progress is shown. */
    data class Plan(val tell: List<Item>, val keep: Set<String>, val glow: Item?, val memory: Memory)

    /** The one quiet card. An empty `chip` asks for no place at the top of the screen. */
    data class Live(val title: String, val lines: List<String>, val chip: String, val state: State?)

    fun wanted(item: Item, s: Settings): Boolean = when (item.state) {
        State.RUN -> false
        State.ASK -> if (item.from == From.BOT) s.botAsk else s.agentAsk
        else -> if (item.from == From.BOT) s.botDone else s.agentDone
    }

    fun sees(looking: Looking?, host: String, item: Item): Boolean = looking != null && looking.host == host &&
        looking.from == item.from && (looking.thing == item.thing || item.from == From.BOT && looking.thing.isEmpty())

    fun alerts(host: String, item: Item, s: Settings, looking: Looking?): Boolean = wanted(item, s) && !sees(looking, host, item)

    /** All the bot of one computer has to tell now, against what was told before. */
    fun bot(host: String, items: List<Item>, memory: Memory, s: Settings, looking: Looking?): Plan {
        val asks = items.filter { it.state == State.ASK }
        val results = items.filter { it.state == State.DONE || it.state == State.BAD }
        val newest = results.maxOfOrNull { it.at } ?: 0L
        val told = memory.doneAt ?: newest
        val fresh = results.filter { it.at > told }
        return Plan(
            tell = (asks.filter { it.key !in memory.asked } + fresh).filter { alerts(host, it, s, looking) },
            keep = (asks + results).mapTo(HashSet()) { it.key },
            glow = fresh.lastOrNull { it.state == State.DONE && !sees(looking, host, it) },
            memory = Memory(asks.mapTo(HashSet()) { it.key }, maxOf(newest, told))
        )
    }

    fun words(item: Item): String = when (item.state) {
        State.ASK -> item.step.ifEmpty { if (item.from == From.BOT) "等你处理" else "等你回应" }
        State.DONE -> "做好了"
        State.BAD -> if (item.from == From.BOT) "没做完" else "出错了"
        State.RUN -> item.step.ifEmpty { "在做" }
    }

    fun source(from: From) = if (from == From.BOT) "Bot" else "终端 Agent"

    private fun line(item: Item) = "${item.title} · ${words(item)}"

    /** Only the bot is shown at work: a terminal the user opened needs no watching. */
    fun live(items: List<Item>, glow: Item?, s: Settings, idle: String): Live {
        val asks = items.filter { it.from == From.BOT && it.state == State.ASK }
        val runs = items.filter { it.from == From.BOT && it.state == State.RUN }
        val (state, title, chip) = when {
            asks.size == 1 && asks[0].step.isNotEmpty() -> Triple(State.BAD, line(asks[0]), asks[0].step)
            asks.isNotEmpty() -> Triple(State.ASK, "${asks.size} 项等你处理", "${asks.size} 项等你")
            glow != null -> Triple(State.DONE, line(glow), "✓ 做好了")
            runs.isNotEmpty() -> Triple(State.RUN, if (runs.size == 1) line(runs[0]) else "${runs.size} 件在做", words(runs[0]))
            else -> Triple(null, idle, "")
        }
        val lines = (asks + runs).map(::line).filter { it != title }
        return Live(title, if (lines.size > 6) lines.take(6) + "还有 ${lines.size - 6} 件" else lines, if (s.island) chip else "", state)
    }
}
