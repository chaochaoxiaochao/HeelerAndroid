"use strict";
// Use daily rows for a consistent calendar day, including across host time zones.
// Only pass numeric aggregates to Android, never directories, account names or prompts.
function widgetSummary(programs, readAt) {
  const days = new Map();
  const limits = {};
  for (const p of programs) {
    for (const item of p.tokenUsage?.daily || []) {
      const row = days.get(item.date) || { cost: 0, tokens: 0 };
      row.cost += item.estimatedCostUSD ?? 0;
      row.tokens += item.tokens?.total ?? 0;
      days.set(item.date, row);
    }
    const id = { "Claude Code": "claude", Codex: "codex" }[reportName(p)];
    if (typeof id !== "string") continue;
    const weekly = p.usageLimits?.windows?.find(w =>
      !w.expired && !(Date.parse(w.resetsAt) <= Date.now()) && Number.isFinite(w.usedPercent) &&
      (/^(weekly|seven_?day|7d)$/i.test(w.id) || (id === "codex" && w.durationMinutes === 10080)));
    if (weekly) limits[id] = weekly.usedPercent;
  }
  const date = [...days.keys()].sort().pop();
  if (!date) return null;
  const daily = Array.from({length: 7}, (_, i) => {
    const day = dayString(new Date(Date.parse(date) - (6-i)*86400000));
    return days.get(day)?.cost ?? 0;
  });
  return {date, readAt, daily, ...days.get(date), ...limits};
}
function updateUsageWidget(host, programs) {
  if (!window.Android || demo || host.demo || !host.online || localStorage.usageTab === "off") return;
  const data = widgetSummary(programs, host.reportReadAt);
  if (!data) return;
  call("usageWidget", {id: host.id, ...data}).catch(() => {
    // A disabled launcher must not make the report itself unavailable.
  });
}
