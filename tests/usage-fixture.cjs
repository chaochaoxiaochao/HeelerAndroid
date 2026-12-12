// Purely synthetic data. 30 days ending on a leap day, including split totals
// and empty days. No accounts, filesystem paths or actual usage reports.
const programs = ["claude", "codex", "gemini"].map((program, i) => {
  const amount = n => ({ tokens: { total: n * 100 }, estimatedCostUSD: n * 0.25 });
  const daily = Array.from({ length: 30 }, (_, index) => ({
    date: new Date(Date.UTC(2024, 1, index)).toISOString().slice(0, 10),
    ...amount(index === 29 ? i + 1 : index >= 23 ? 0 : (i + 1) * (index % 5)),
  }));
  function total(days) {
    return amount(daily.slice(-days).reduce((sum, day) => sum + day.tokens.total, 0) / 100);
  }
  return {
    program,
    tokenUsage: { daily, totals: { today: total(1), last7Days: total(7), last30Days: total(30) } },
    usageLimits: { windows: [{ id: "weekly", usedPercent: (i + 1) * 10 }] },
  };
});
module.exports = { version: 1, programs };
