"use strict";
// Keep the displayed host selected across connection loss. Only a new selection
// may replace its report with another online machine's data.
const usageHost = () => hosts.find((h) => h.id === usageID) || hosts.find((h) => h.online);
const usageToday = () => {
  const now = new Date();
  return dayString(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
};
const usageZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
function usageExpired(h) {
  const age = Date.now() - h.reportReadAt;
  return !Number.isFinite(age) || age < 0 || age >= 60000 ||
    h.reportDay !== usageToday() || h.reportZone !== usageZone();
}
function refreshUsage() {
  const el = $("#content"), h = usageHost();
  if (el.usageMachine !== h || el.usageOnline !== !!h?.online) return render();
  // The foreground inventory cycle also checks reports that are still being
  // prepared. Keep the last reading visible and leave a selected day alone.
  if (!h?.online || !h.report || el.usageRequest ||
      overlay.childElementCount || el.querySelector(".clear-day:not([hidden])")) return;
  if (usageExpired(h) || (h.usageRefreshing && Date.now() - h.reportReadAt >= 3000))
    usage(true).catch(showError);
}
function chooseUsage() {
  let online = hosts.filter((h) => h.online);
  sheet(
    "选择主机",
    online.length
      ? card(
          online
            .map((h) =>
              cell(
                "server",
                h.name,
                () => {
                  usageID = h.id;
                  dismiss();
                  render();
                },
                usageHost() === h ? icon("check") : "",
              ),
            )
            .join(""),
        )
      : "暂无已连接主机",
  );
}
const dayString = (d) => d.toISOString().slice(0, 10);
function demoReport(host) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const programs = ["Claude Code", "Codex", "Antigravity"];
  const raw = programs.map((_, i) =>
    Array.from(
      { length: 30 },
      (_, j) =>
        [1, 0.08, 0.12][i] *
        (Math.abs(320 + 240 * Math.cos(j / 1.5 + i) + 123 * Math.sin(3 * j)) +
          (j === 27 ? 1900 : j === 22 ? 760 : 0)),
    ),
  );
  // The demo budget and totals match the 30-day example in the reference.
  const scale = (host.id === "demo1" ? 4659.29 : 15466.07) / raw.flat().reduce((v, n) => v + n, 0);
  return programs.map((program, i) => {
    const sample = (cost, count, unpricedTokens) => ({
      estimatedCostUSD: cost,
      tokens: { total: count },
      unpricedTokens,
      models: [
        {
          model: ["claude-opus-4-5", "gpt-5.3-codex", "gemini"][i],
          estimatedCostUSD: cost,
          totalTokens: count,
        },
      ],
      directories: [
        {
          path: "~/workspace/" + ["storefront", "docs-site", "inventory"][i],
          estimatedCostUSD: cost,
          totalTokens: count,
        },
      ],
    });
    const daily = raw[i].map((value, j) => {
      const cost = value * scale;
      return {
        date: dayString(new Date(today - (29 - j) * 86400000)),
        ...sample(
          cost,
          Math.round((cost * 32700000000) / 15466.07),
          Math.round((cost * 532000000) / 15466.07),
        ),
      };
    });
    const totals = {};
    for (const [key, n] of [
      ["today", 1],
      ["last7Days", 7],
      ["last30Days", 30],
    ]) {
      let period = daily.slice(-n);
      totals[key] = sample(
        period.reduce((sum, d) => sum + d.estimatedCostUSD, 0),
        period.reduce((sum, d) => sum + d.tokens.total, 0),
        period.reduce((sum, d) => sum + d.unpricedTokens, 0),
      );
    }
    return {
      program,
      tokenUsage: { daily, totals },
      usageLimits: {
        windows: [{ id: "Weekly", label: i === 2 ? "Gemini · 每周" : "每周", usedPercent: [30, 57, 36][i] }],
      },
    };
  });
}
// Never interpolate remote values as markup. Numeric columns are JSON numbers.
function validateUsage(programs) {
  function list(rows) {
    if (rows == null) return [];
    if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row)))
      throw Error("插件返回的列表格式有误。");
    return rows;
  }
  function numbers(...values) {
    if (values.some((n) => n != null && (!Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER)))
      throw Error("插件返回的用量数值有误。");
  }
  if (!Array.isArray(programs)) throw Error("插件未返回用量。");
  for (const program of list(programs)) {
    if (typeof program.program !== "string") throw Error("程序名称有误。");
    for (const window of list(program.usageLimits?.windows)) numbers(window.usedPercent);
    const usage = program.tokenUsage;
    const daily = list(usage?.daily);
    const dates = new Set();
    for (const row of daily) {
      if (
        typeof row.date !== "string" ||
        !/^\d{4}-\d\d-\d\d$/.test(row.date) ||
        !Number.isFinite(Date.parse(row.date)) ||
        dayString(new Date(row.date)) !== row.date ||
        dates.has(row.date)
      )
        throw Error("插件返回的日期有误。");
      dates.add(row.date);
    }
    for (const row of [...daily, ...list(Object.values(usage?.totals || {}).filter(Boolean))]) {
      numbers(row.estimatedCostUSD, row.tokens?.total, row.unpricedTokens);
      for (const item of [...list(row.models), ...list(row.directories)])
        numbers(item.estimatedCostUSD, item.totalTokens, item.tokens?.total);
    }
  }
  return programs;
}
const money = (v) =>
  "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tokens = (v) =>
  v >= 1e6
    ? Number(v).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 })
    : Number(v).toLocaleString("en-US");
const reportNames = new Map([
  ["claude", "Claude Code"],
  ["agy", "Antigravity"],
  ["codex", "Codex"],
]);
const reportName = (p) => reportNames.get(p.program) ?? p.program;
const reportColor = (p, themed = true) => {
  switch (reportName(p)) {
    case "Claude Code":
      return themed ? "var(--usage-claude,#e08a6d)" : "#e08a6d";
    case "Codex":
      return themed ? "var(--usage-codex,#f2f2f7)" : "#f2f2f7";
    case "Antigravity":
      return themed ? "var(--usage-agy,#4d97ff)" : "#4d97ff";
    default:
      return "#8e8e93";
  }
};
const reportDot = (p) => '<i class="dot" style="color:' + reportColor(p) + '"></i> ';
const reportValue = (d) =>
  Number(metric ? (d?.tokens?.total ?? d?.totalTokens ?? 0) : (d?.estimatedCostUSD ?? 0));
const reportFormat = (d) => (metric ? tokens : money)(reportValue(d));
const dateText = (day) => day.slice(5).split("-").map(Number).join("/");
function reportBreakdown(programs, entries) {
  const rows = programs
    .map((p, i) =>
      entries[i]
        ? '<div class="cell"><span class="grow">' +
          reportDot(p) +
          esc(reportName(p)) +
          '</span><span class="end">' +
          reportFormat(entries[i]) +
          "<small>" +
          (metric
            ? money(entries[i].estimatedCostUSD || 0)
            : tokens(entries[i].tokens?.total || 0) + " tokens") +
          "</small></span></div>"
        : "",
    )
    .join("");
  function grouped(property, title) {
    const merged = new Map();
    for (const d of entries) {
      for (const item of d?.[property] || []) {
        const k = item.model || item.path;
        merged.set(k, (merged.get(k) || 0) + reportValue(item));
      }
    }
    if (!merged.size) return "";
    return (
      "<h3>" +
      title +
      "</h3>" +
      card(
        [...merged]
          .sort((a, b) => b[1] - a[1])
          .map(
            ([name, v]) =>
              '<div class="cell"><span class="grow">' +
              esc(name) +
              "</span>" +
              (metric ? tokens(v) : money(v)) +
              "</div>",
          )
          .join(""),
      )
    );
  }
  return card(rows) + grouped("models", "模型") + grouped("directories", "工作目录");
}
function usageLimits(programs) {
  const limits = programs.flatMap((p, i) =>
    (p.usageLimits?.windows || []).map((w) => ({
      ...w,
      i,
      program: reportName(p),
      expired: w.expired || Date.parse(w.resetsAt) <= Date.now(),
    })),
  );
  if (!limits.length) return "";
  const label = (w) =>
    w.label ||
    { fiveHour: "5 小时", sevenDay: "每周", sevenDayOpus: "Opus · 每周", sevenDaySonnet: "Sonnet · 每周" }[
      w.id
    ] ||
    (w.durationMinutes === 10080 ? "每周" : w.durationMinutes === 300 ? "5 小时" : w.id);
  const pct = (w) => (w.expired ? "已过期" : w.usedPercent == null ? "—" : Math.round(w.usedPercent) + "%");
  function show() {
    sheet(
      "用量限额",
      card(
        limits
          .map(
            (w) =>
              '<div class="cell"><span class="grow">' +
              reportDot(programs[w.i]) +
              esc(w.program + " · " + label(w)) +
              (w.resetsAt
                ? "<small>重置时间 " + esc(new Date(w.resetsAt).toLocaleString()) + "</small>"
                : "") +
              "</span>" +
              pct(w) +
              "</div>",
          )
          .join(""),
      ),
    );
  }
  const active = limits
    .filter((w) => !w.expired && w.usedPercent != null)
    .sort((a, b) => b.usedPercent - a.usedPercent);
  const chips = active.map((w) => {
    const color =
      w.usedPercent >= 90 ? "#ff453a" : w.usedPercent >= 70 ? "#ff9f0a" : reportColor(programs[w.i]);
    const progress = Math.min(100, w.usedPercent);
    const ring =
      '<svg viewBox="0 0 40 40" aria-hidden="true" class="limit-ring">' +
      '<circle cx="20" cy="20" r="18" stroke="#343437"/>' +
      (progress
        ? '<circle cx="20" cy="20" r="18" pathLength="100" transform="rotate(-90 20 20)" stroke="' +
          color +
          '" stroke-dasharray="' +
          progress +
          ' 100"/>'
        : "") +
      "</svg>";
    return btn(
      '<span class="ring">' +
        ring +
        '<span class="mark">' +
        pct(w) +
        '</span></span><span class="clip"><small>' +
        reportDot(programs[w.i]) +
        '<span class="clip">' +
        esc(w.program) +
        "</span></small>" +
        esc(label(w)) +
        "</span>",
      show,
      "limit",
      w.program + " · " + label(w) + " " + pct(w),
    );
  });
  return (
    '<h3 class="flex usage-limits"><span class="grow">用量限额</span>' +
    btn("详情", show, "blue") +
    "</h3>" +
    (chips.length
      ? '<div class="scroll usage-chips">' + chips.join("") + "</div>"
      : btn("暂无有效限额", show, "sub usage-inactive"))
  );
}
function usageCalendar(days, dayInfo, open) {
  const first = days[0],
    last = days[days.length - 1],
    today = usageToday();
  const start = new Date(first).getUTCDay(),
    end = 6 - new Date(last).getUTCDay();
  let cells = Array.from("日一二三四五六", (week) => "<span>" + week + "</span>").join("");
  const max = Math.max(0, ...days.map((d) => dayInfo.get(d)?.value || 0));
  function adjacent(day, offset, future) {
    const date = new Date(Date.parse(day) + offset * 86400000);
    return '<i class="' + (future ? "" : "blank") + '">' + date.getUTCDate() + "</i>";
  }
  for (let i = -start; i < 0; i++) cells += adjacent(first, i, false);
  cells += days
    .map((d) => {
      const info = dayInfo.get(d);
      if (!info) return adjacent(d, 0, false);
      const level = max > 0 ? Math.ceil((info.value / max) * 4) : 0;
      const text = d === first || d.endsWith("-01") ? dateText(d) : String(+d.slice(-2));
      return btn(text, () => open(d), "heat heat" + level + (d === today ? " today" : ""), d);
    })
    .join("");
  for (let i = 1; i <= end; i++) cells += adjacent(last, i, true);
  return (
    '<section class="card calendar"><div class="flex"><b class="grow">' +
    dateText(first) +
    " – " +
    dateText(last) +
    '</b><span class="sub">' +
    (metric ? "每日 Tokens" : "每日预估 API 费用") +
    '</span></div><div class="week">' +
    cells +
    '</div><div class="legend">少' +
    [0, 1, 2, 3, 4].map((i) => '<i class="heat' + i + '"></i>').join("") +
    '多' + (days.includes(today) && dayInfo.has(today) ? ' <i class="today"></i> 今天' : '') +
    (start || days.some((d) => !dayInfo.has(d)) ? ' <i class="blank"></i> 无记录' : "") +
    "</div></section>"
  );
}
// Cubic Hermite interpolation on evenly spaced days. A zero tangent at a
// local extremum keeps the curve within the two recorded daily values.
function usageCurve(ys, reverse = false) {
  const slopes = ys.slice(1).map((y, i) => y - ys[i]);
  const tangent = ys.map((_, i) => {
    const a = slopes[i - 1] ?? slopes[0],
      b = slopes[i] ?? a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  // Each day occupies three horizontal units, leaving half a day at each end.
  let i = reverse ? ys.length - 1 : 0,
    step = reverse ? -1 : 1;
  const x = (index) => 1.5 + index * 3;
  let path = (reverse ? "L" : "M") + x(i) + "," + ys[i];
  for (let j = i + step; j >= 0 && j < ys.length; j += step) {
    path +=
      "C" +
      (x(i) + step) +
      "," +
      (ys[i] + (step * tangent[i]) / 3) +
      " " +
      (x(j) - step) +
      "," +
      (ys[j] - (step * tangent[j]) / 3) +
      " " +
      x(j) +
      "," +
      ys[j];
    i = j;
  }
  return path;
}
function usageChart(programs, dates, info) {
  const max = Math.max(metric ? 2 : 0.02, ...dates.map((d) => info.get(d)?.value || 0));
  const unit = 10 ** Math.floor(Math.log10(max));
  const top = [1, 2, 4, 6, 8, 10].find((step) => step * unit >= max) * unit;
  const y = (v) => 132 - (v / top) * 132;
  const axis = (v) =>
    metric || v >= 1e6
      ? (metric ? "" : "$") + v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 })
      : Number.isInteger(v)
        ? "$" + v.toLocaleString("en-US")
        : money(v);
  const ticks = [0, top / 2, top];
  const axisWidth = Math.max(42, 6 + 6.3 * Math.max(...ticks.map((v) => axis(v).length)));
  const grid = ticks
    .map(
      (v) =>
        '<line stroke="#545458" stroke-width=".6" x2="100%" y1="' +
        y(v) +
        '" y2="' +
        y(v) +
        '"/>' +
        '<text x="100%" dx="4" y="' +
        (y(v) + 4) +
        '">' +
        axis(v) +
        "</text>",
    )
    .join("");
  const step = Math.max(1, Math.floor((dates.length - 1) / 3));
  const labels = dates
    .map((d, j) => {
      if ((dates.length - 1 - j) % step) return "";
      const anchor = j < step ? "start" : j === dates.length - 1 ? "end" : "middle";
      return (
        '<text x="' +
        ((j + 0.5) * 100) / dates.length +
        '%" y="146" text-anchor="' +
        anchor +
        '">' +
        dateText(d) +
        "</text>"
      );
    })
    .join("");

  // Build cumulative bands from the bottom program up. Reuse each upper
  // boundary as the next lower one, including for gaps in individual series.
  const totals = dates.map(() => 0);
  let lower = totals.map(y);
  let areas = "",
    lines = "",
    markers = "";
  for (let i = programs.length - 1; i >= 0; i--) {
    const p = programs[i],
      color = reportColor(p);
    const upper = dates.map((d, j) => y((totals[j] += reportValue(info.get(d)?.items[i]))));
    const path = usageCurve(upper);
    areas +=
      '<path class="usage-area" fill="' +
      color +
      '" opacity="' +
      (reportName(p) === "Codex" ? 0.1 : 0.2) +
      '" d="' +
      path +
      usageCurve(lower, true) +
      'Z"/>';
    lines +=
      '<path class="usage-line" fill="none" vector-effect="non-scaling-stroke" stroke="' +
      reportColor(p, false) +
      '" style="stroke:' +
      color +
      '" stroke-width="1.6" d="' +
      path +
      '"/>';
    markers +=
      '<circle r="4" fill="#1c1c1e" stroke="' +
      color +
      '" stroke-width="2" data-y="' +
      upper.join(",") +
      '"/>';
    lower = upper;
  }
  const legend = programs
    .map((p) => "<span>" + reportDot(p) + '<span class="clip">' + esc(reportName(p)) + "</span></span>")
    .join("");
  return (
    '<section class="card chart"><div class="flex sub">' +
    legend +
    '</div><button class="chart-value" disabled>按住图表查看单日用量</button>' +
    '<svg class="usage-plot" style="--axis:' +
    axisWidth +
    'px" role="img" aria-label="每日用量趋势">' +
    grid +
    labels +
    '<svg class="usage-bands" width="100%" height="132" preserveAspectRatio="none" viewBox="0 0 ' +
    dates.length * 3 +
    ' 132">' +
    areas +
    lines +
    '</svg><g id="cursor" visibility="hidden"><line y2="132" stroke="#888"/>' +
    markers +
    "</g></svg></section>"
  );
}
function bindUsageChart(dates, info, open, selectDay) {
  const plot = $(".usage-plot"),
    cursor = $("#cursor"),
    value = $(".chart-value");
  const rule = cursor.querySelector("line");
  let index;
  function read(event) {
    const rect = plot.getBoundingClientRect();
    const nearest = Math.floor(((event.clientX - rect.left) * dates.length) / rect.width);
    index = Math.max(0, Math.min(dates.length - 1, nearest));
    const d = dates[index],
      pos = ((index + 0.5) * 100) / dates.length + "%";
    rule.setAttribute("x1", pos);
    rule.setAttribute("x2", pos);
    for (const point of cursor.querySelectorAll("circle")) {
      point.setAttribute("cx", pos);
      point.setAttribute("cy", point.dataset.y.split(",")[index]);
    }
    cursor.setAttribute("visibility", "visible");
    value.disabled = !info.has(d);
    value.textContent = d + " · " + (info.has(d) ? (metric ? tokens : money)(info.get(d).value) : "无记录");
    selectDay(d);
  }
  plot.onpointerdown = (e) => {
    plot.setPointerCapture(e.pointerId);
    read(e);
  };
  plot.onpointermove = (e) => {
    if (plot.hasPointerCapture(e.pointerId)) read(e);
  };
  const clear = () => {
    index = undefined;
    value.disabled = true;
    cursor.setAttribute("visibility", "hidden");
    value.textContent = "按住图表查看单日用量";
    selectDay(null);
  };
  plot.onpointercancel = clear;
  $(".usage-summary .clear-day").onclick = clear;
  value.onclick = () => {
    if (index != null && info.has(dates[index])) open(dates[index]);
  };
}
async function usage(poll = false) {
  const h = usageHost(),
    el = $("#content");
  if (el.usageMachine && el.usageMachine !== h) return render();
  el.usageMachine = h;
  el.usageOnline = !!h?.online;
  if (h) usageID = h.id;
  if (!h?.online) {
    if (h) h.report = null;
    return mount(
      el,
      empty(
        "server",
        h ? h.name + " 已离线" : "未连接主机",
        h ? "重新连接此主机后即可查看用量。" : "连接装有 Heeler 插件的主机以查看用量。",
        hosts.some((host) => host.online)
          ? btn("选择其他主机", chooseUsage, "blue")
          : btn("主机", () => go(4), "blue"),
      ),
    );
  }
  const refresh = () => {
    h.report = null;
    return usage();
  };
  if (!h.report || poll || (!demo && usageExpired(h))) {
    const request = {}, day = usageToday(), zone = usageZone();
    el.usageRequest = request;
    if (!poll) mount(el, empty("chart-column", "正在获取用量…", h.name));
    try {
      const report = validateUsage(demo ? demoReport(h) : await usageReport(h));
      if (el.usageRequest !== request || !h.online || !hosts.includes(h)) return;
      h.report = report;
      h.reportReadAt = Date.now();
      h.reportDay = day;
      h.reportZone = zone;
    } catch (e) {
      if (el.isConnected && el.usageRequest === request && h === usageHost()) {
        h.report = null;
        mount(
          el,
          empty(
            "chart-column",
            "无法读取用量",
            "请在主机详情检查插件或 Host Helper。" + e.message,
            btn("重试", usage, "blue"),
          ),
        );
      }
      return;
    } finally {
      if (el.usageRequest === request) delete el.usageRequest;
    }
    if (!el.isConnected || h !== usageHost()) return;
  }
  const programs = h.report;
  const latest = programs.flatMap((p) => (p.tokenUsage?.daily || []).map((d) => d.date)).sort().pop();
  const outdated = latest && latest !== usageToday();
  const messages = [];
  if (h.usageRefreshing) messages.push("正在刷新用量，当前数据可能不完整。");
  if (h.usageIncomplete?.length)
    messages.push("以下程序读取失败，未计入合计：" + h.usageIncomplete.join("、") + "。");
  if (outdated) messages.push("报告最后一天为 " + latest + "，请刷新后查看今天的用量。");
  if (!messages.length && typeof updateUsageWidget === "function" && el.isConnected && h === usageHost())
    updateUsageWidget(h, programs);
  const key = ["today", "last7Days", "last30Days"][usageRange];
  const title = outdated
    ? [latest, "截至 " + latest + " 的 7 天", "截至 " + latest + " 的 30 天"][usageRange]
    : ["今天", "最近 7 天", "最近 30 天"][usageRange];
  const entries = programs.map((p) => p.tokenUsage?.totals?.[key]);
  const controls =
    '<div class="flex usage-switch">' +
    segment(["预估费用", "Tokens"], metric, (i) => {
      metric = i;
      usage();
    }) +
    segment(["今天", "7 天", "30 天"], usageRange, (i) => {
      usageRange = i;
      usage();
    }) +
    "</div>" +
    (messages.length ? '<p role="status" class="muted">' + esc(messages.join(" ")) + "</p>" : "");
  const limits = usageLimits(programs);
  if (!entries.some(Boolean))
    return mount(
      el,
      controls +
        limits +
        empty("chart-column", "暂无用量", "插件未返回统计数据。", btn("刷新", refresh, "blue")),
    );
  const info = new Map();
  programs.forEach((p, i) => {
    for (const item of p.tokenUsage?.daily || []) {
      if (!info.has(item.date)) info.set(item.date, { items: Array(programs.length).fill(null), value: 0 });
      const row = info.get(item.date);
      row.items[i] = item;
      row.value += reportValue(item);
    }
  });
  let plots = "",
    chartDays;
  const open = (d) => sheet(d, reportBreakdown(programs, info.get(d).items));
  if (info.size) {
    const last = Date.parse([...info.keys()].sort().pop());
    const days = Array.from({ length: 30 }, (_, i) => dayString(new Date(last - (29 - i) * 86400000)));
    chartDays = days.slice(usageRange === 2 ? -30 : -7);
    plots =
      '<div class="plots">' +
      usageChart(programs, chartDays, info) +
      usageCalendar(days, info, open) +
      "</div>";
  }
  const summaryFor = (day) => {
    const rows = day ? info.get(day)?.items : entries;
    const sum = (fn) => rows?.reduce((v, d) => v + Number(fn(d) || 0), 0);
    const cost = sum((d) => d?.estimatedCostUSD),
      count = sum((d) => d?.tokens?.total),
      unpriced = sum((d) => d?.unpricedTokens);
    return '<div class="sub">' +
    (metric ? "Token 用量" : "预估 API 费用") +
    " · " +
    (day || title) +
    '</div><div class="metric">' +
    (!rows ? '无记录</div>' :
    (metric ? tokens(count) : money(cost)) +
    (metric ? '<span> tokens</span>' : '') +
    '</div><div class="sub">' +
    (metric ? "此主机预估 API 费用 " + money(cost) : "此主机共使用 " + tokens(count) + " tokens") +
    "</div>" +
    (!metric && unpriced ? '<small>包含未计价的 Tokens（' + tokens(unpriced) + "）</small>" : ""));
  };
  const summary = '<div class="usage-summary"><div class="usage-totals">' + summaryFor(null) +
    '</div><button hidden class="clear-day blue" aria-label="清除单日选择">' + icon("x") + '</button></div>';
  mount(
    el,
    controls +
      summary +
      limits +
      plots +
      '<h3 class="flex"><span class="grow">' +
      title +
      "</span>" +
      ib("refresh-cw", refresh, "刷新", "blue") +
      "</h3>" +
      reportBreakdown(programs, entries),
  );
  if (chartDays) bindUsageChart(chartDays, info, open, day => {
    $(".usage-totals").innerHTML = summaryFor(day);
    $(".usage-summary .clear-day").hidden = !day;
  });
}
let githubScope = "";
async function github() {
  let projects = all().filter(
    (p, i, a) => p.cwd && a.findIndex((v) => p.host === v.host && p.cwd === v.cwd) === i,
  );
  let project = projects.find((p) => p.key === ghKey) || projects[0];
  let el = $("#content");
  const scope = project
    ? JSON.stringify([
        demo,
        project.host.id,
        project.host.addr,
        project.host.user,
        project.host.port,
        project.cwd,
        ghTab,
      ])
    : "";
  const token = ++serial;
  el.dataset.token = token;
  if (scope !== githubScope) {
    ghRows = null;
    ghError = "";
    githubScope = scope;
  }
  if (!project) return mount(el, empty("git-branch", "暂无工作目录", "连接主机并打开有 Git 仓库的工作区。"));
  let select = () =>
    sheet(
      "工作目录",
      card(
        projects
          .map((p) =>
            cell(
              "folder-git-2",
              p.group,
              () => {
                ghKey = p.key;
                ghRows = null;
                ghError = "";
                dismiss();
                github();
              },
              arrow,
              p.host.name + " · " + p.cwd,
            ),
          )
          .join(""),
      ),
    );
  const heading = () =>
    btn(
      icon("folder-git-2") +
        '<span class="grow clip">' +
        esc(project.group) +
        "</span>" +
        icon("chevron-down"),
      select,
      "cell",
    ) +
    segment(["Pull Requests", "Issues"], ghTab, (i) => {
      ghTab = i;
      ghRows = null;
      ghError = "";
      github();
    });
  if (!ghRows && !ghError) {
    mount(el, heading() + empty("git-branch", "正在读取 GitHub…", ""));
    try {
      let rows = demo
        ? (ghTab
            ? ["Retry exhausted after timeout", "Update integration fixtures"]
            : ["Retry failed webhook deliveries", "Add idempotency checks", "Fix checkout state"]
          ).map((title, i) => ({
            title,
            number: 128 - i,
            author: { login: "zingerbee" },
            body: "Track the changes for " + project.group + ".",
          }))
        : JSON.parse(
            await exec(
              project.host,
              inDir(project) +
                "gh " +
                (ghTab ? "issue" : "pr") +
                " list --state open --limit 40 --json number,title,author,url,body",
            ),
          );
      if (el.dataset.token != token || !el.isConnected || scope !== githubScope) return;
      if (
        !Array.isArray(rows) ||
        rows.some((r) => !r || typeof r.title !== "string" || !Number.isSafeInteger(r.number))
      )
        throw new Error("返回的列表格式不正确");
      ghRows = rows;
    } catch (e) {
      if (el.dataset.token != token || !el.isConnected || scope !== githubScope) return;
      ghError = e.message;
    }
  }
  mount(
    el,
    heading() +
      "<br>" +
      (ghError
        ? empty("git-branch", "GitHub 不可用", "请确认远端已登录 gh，且当前目录为 GitHub 仓库。" + ghError)
        : ghRows.length
          ? card(
              ghRows
                .map((r) =>
                  cell(
                    ghTab ? "circle-dot" : "git-pull-request",
                    r.title,
                    () =>
                      sheet(
                        "#" + r.number,
                        "<b>" +
                          esc(r.title) +
                          '</b><p class="selectable">' +
                          esc(r.body) +
                          "</p>" +
                          (r.url ? btn("在 GitHub 打开", () => call("link", { url: r.url }), "primary") : ""),
                      ),
                    arrow,
                    "#" + r.number + " · " + r.author?.login,
                  ),
                )
                .join(""),
            )
          : empty("circle-check", "没有待处理项", project.group)),
  );
}
