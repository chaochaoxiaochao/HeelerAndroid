const { chromium } = require("playwright"),
  path = require("node:path");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    page.setDefaultTimeout(3500);
    const assets = path.resolve(__dirname, "../../assets");
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      return u.host === "heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({ path: path.join(assets, path.basename(u.pathname)) })
        : r.abort();
    });
    const c = await page.context().newCDPSession(page);
    const ime = (text) =>
      c.send("Input.imeSetComposition", {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
    const tap = (name) =>
      page.getByRole("button", { name, exact: true }).first().tap();
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").first().tap();
    await tap("显示键盘");
    await page.evaluate(() => {
      window.events = [];
      const original = input;
      input = (s) => {
        events.push(s);
        original(s);
      };
    });
    for (const delay of [0, 30]) {
      let failed = 0;
      for (let i = 0; i < 30; i++) {
        await page.keyboard.type("abc");
        await ime("ni");
        await ime("nihao");
        await page.keyboard.insertText("你好");
        if (delay) await page.waitForTimeout(delay);
        await page.keyboard.press("Enter");
        await page.waitForTimeout(25);
        const seq = await page.evaluate(() => events.splice(0));
        if (seq.join("") !== "abc你好\r") {
          failed++;
          console.log("Mismatch", delay, i + 1, JSON.stringify(seq));
        }
      }
      console.log(
        delay + " ms, " + (30 - failed) + "/30 sent abc你好 then Enter",
      );
      if (failed) process.exitCode = 1;
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
