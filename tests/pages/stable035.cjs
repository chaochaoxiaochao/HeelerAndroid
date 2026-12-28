/* Terminal scroll, reattach and resize rules against a fake bridge. */
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage({viewport:{width:394,height:853},hasTouch:true,isMobile:true});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.route("**/*", r=>{
      const u = new URL(r.request().url());
      return u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({path:path.join(__dirname,"../../assets",path.basename(u.pathname))}) : r.abort();
    });
    await page.goto("https://heeler.invalid/index.html");
    await page.evaluate(()=>{
      window.log = []; window.alive = true; window.fail = "";
      window.Android = {call(n, op, raw) {
        const a = JSON.parse(raw); log.push([op, a]);
        if (op === "connected") return reply(n, alive);
        if (op === "exec" && fail) return reply(n, null, fail);
        if (op === "exec") return reply(n, "__HERDR__\n");
        if (op === "rpc" && a.method === "session.snapshot") return reply(n, {snapshot:{agents:[],tabs:[],
          workspaces:[{workspace_id:"w",label:"w"}],panes:[{pane_id:"p",terminal_id:"t",workspace_id:"w",cwd:"/w"}]}});
        if (op === "connect") return reply(n, {home:"/h", socket:"/s"});
        reply(n, true);
      }};
      coreInventory = async()=>null;
      const h = {id:"h",name:"h",online:true,home:"/h",socket:"/s",items:[]};
      hosts = [h]; demo = false; go(1);
      return inventory(h);
    });
    const count = op=>page.evaluate(op=>log.filter(x=>x[0]===op).length, op);
    await page.evaluate(()=>{ hosts[0].items[0].fresh = true; openPane(hosts[0].items[0], "terminal"); });
    await page.waitForFunction(()=>log.some(x=>x[0]==="input" && x[1].text==="\x0c"));
    console.log("PASS a shell created here redraws once at phone width");

    // A poll that times out on a live session must not touch the terminal.
    await page.evaluate(async()=>{ fail = "SSH timeout"; await inventory(hosts[0]); });
    assert.deepEqual(await page.evaluate(()=>[hosts[0].online, hosts[0].items.length, !!tid]), [true, 1, true]);
    assert.equal(await count("connect"), 0);
    console.log("PASS one slow poll keeps the host, its list and the terminal");

    // herdr modes: alternate screen with mouse reports. Small steps, as at 120 Hz.
    const cdp = await page.context().newCDPSession(page);
    const box = await page.locator("#screen").boundingBox();
    const drag = async (x, from, step)=>{
      await page.evaluate(()=>{ log.length = 0; window.cancelled = 0; });
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y:from}]});
      for (let i=1;i<=50;i++) await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:from+i*step}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await page.waitForTimeout(80);
      return page.evaluate(()=>[log.filter(x=>x[0]==="input").map(x=>x[1].text).join(""), cancelled]);
    };
    await page.evaluate(()=>new Promise(done=>{
      $("#screen").addEventListener("touchcancel",()=>cancelled++,true);
      terminal.write("\x1b[?1049h\x1b[?1000h\x1b[?1006h", done);
    }));
    assert.equal(await page.evaluate(()=>getComputedStyle($(".xterm-viewport")).touchAction), "none");
    for (const x of [box.x+150, box.x+1, box.x+box.width-1]) {
      const [older, c1] = await drag(x, box.y+100, 3), [newer, c2] = await drag(x, box.y+box.height-30, -3);
      assert.match(older, /^(\x1b\[<64;\d+;\d+M){5,}$/);
      assert.match(newer, /^(\x1b\[<65;\d+;\d+M){5,}$/);
      assert.equal(c1+c2, 0);
    }
    // The composer and key panel lock typing, never reading.
    await page.evaluate(()=>{ terminal.options.disableStdin = true; });
    assert.match((await drag(box.x+150, box.y+100, 3))[0], /^(\x1b\[<64;\d+;\d+M){5,}$/);
    assert.equal(await page.evaluate(()=>terminal.options.disableStdin), true);
    await page.evaluate(()=>{ log.length = 0; terminal.input("x"); });
    assert.equal(await count("input"), 0);
    await page.evaluate(()=>{ terminal.options.disableStdin = false; });
    console.log("PASS history scrolls while the composer locks typing");

    // Tapping Pi's "↓ Jump to latest message · Ctrl+End" in the upper/middle
    // viewport reports an SGR left click in both direct and composer modes
    // without popping up the keyboard, and snaps ±1 row onto the 1-row banner.
    const bannerTarget = await page.evaluate(async()=>{
      await new Promise(r=>terminal.write("\x1b[2J\x1b[11;6H\u2193 Jump to latest message \u00b7 Ctrl+End", r));
      const rect = $(".xterm-screen").getBoundingClientRect();
      const rowH = rect.height / terminal.rows, colW = rect.width / terminal.cols;
      return { x: rect.left + 12 * colW, yExact: rect.top + 10.5 * rowH, yAbove: rect.top + 9.5 * rowH };
    });
    await page.evaluate(()=>{ log.length = 0; });
    await page.touchscreen.tap(bannerTarget.x, bannerTarget.yExact);
    await page.waitForTimeout(80);
    assert.match(await page.evaluate(()=>log.filter(x=>x[0]==="input").map(x=>x[1].text).join("")), /^\x1b\[<0;\d+;11M\x1b\[<0;\d+;11m$/);
    assert.equal(await page.evaluate(()=>softOpen), false);
    await page.evaluate(()=>{ log.length = 0; terminal.options.disableStdin = true; reach.live = false; });
    await page.touchscreen.tap(bannerTarget.x, bannerTarget.yAbove);
    await page.waitForTimeout(80);
    assert.match(await page.evaluate(()=>log.filter(x=>x[0]==="input").map(x=>x[1].text).join("")), /^\x1b\[<0;\d+;11M\x1b\[<0;\d+;11m$/);
    assert.deepEqual(await page.evaluate(()=>[softOpen, terminal.options.disableStdin, reach.live]), [false, true, true]);
    await page.evaluate(()=>{ terminal.options.disableStdin = false; });
    console.log("PASS tapping Jump to latest message works in direct & composer modes with ±1 row snap and no IME");
    // The agent identity changes after /new, or the host is briefly offline.
    await page.evaluate(()=>{ hosts[0].online = false; });
    assert.match((await drag(box.x+150, box.y+100, 3))[0], /64;/);
    await page.evaluate(()=>{ hosts[0].online = true; });
    console.log("PASS slow drags scroll from every edge, without touchcancel, while a poll is failing");

    // The keyboard only covers a shell; it must not resize it.
    await page.evaluate(()=>{ log.length = 0; });
    await page.setViewportSize({width:394,height:520}); await page.waitForTimeout(350);
    await page.evaluate(()=>new Promise(r=>terminal.write("\x1b[999;1H$ ", r)));
    const seen = await page.evaluate(()=>{ const line = $(".xterm-screen").clientHeight/terminal.rows;
      const bottom = $(".xterm-screen").getBoundingClientRect().top + (terminal.buffer.active.cursorY+1)*line;
      return bottom <= $("#screen").getBoundingClientRect().bottom + 1; });
    assert.ok(seen, "cursor stays visible above the keyboard");
    await page.setViewportSize({width:394,height:853}); await page.waitForTimeout(350);
    assert.equal(await count("resize"), 0);
    assert.equal(await page.evaluate(()=>terminal.element.style.transform), "");
    console.log("PASS the keyboard never resizes a shell and the cursor stays visible");

    // Drops reattach in place, repeatedly, without rebuilding the page.
    await page.evaluate(()=>{ fail = ""; window.kept = terminal; });
    for (let i=0;i<2;i++) {
      await page.evaluate(()=>{ log.length = 0; ended(tid, "Disconnected"); });
      await page.waitForFunction(()=>tid && log.some(x=>x[0]==="open"));
      assert.ok(await page.evaluate(()=>terminal===kept));
      assert.equal(await page.evaluate(()=>log.filter(x=>x[0]==="input").length), 0);
    }
    console.log("PASS two drops in a row reattach to the same screen");
    const lastOpen = ()=>page.evaluate(()=>log.filter(x=>x[0]==="open").at(-1)[1].cmd);
    assert.doesNotMatch(await lastOpen(), /--takeover/);
    await page.evaluate(()=>{ log.length = 0; alive = false; ended(tid, "Disconnected"); setTimeout(()=>{ alive = true; }, 50); });
    await page.waitForFunction(()=>tid && log.some(x=>x[0]==="open"));
    assert.match(await lastOpen(), /--takeover/);
    // Async connected(false) must resolve before reconnect(h) attaches (no 0ms race).
    await page.evaluate(()=>{
      log.length = 0; alive = false; quickDrops = 0;
      window._realCall = Android.call;
      Android.call = (n, op, raw)=>{
        if (op === "connected") return setTimeout(()=>window._realCall(n, op, raw), 40);
        return window._realCall(n, op, raw);
      };
      ended(tid, "Disconnected");
    });
    await page.waitForFunction(()=>tid && log.some(x=>x[0]==="open"));
    await page.evaluate(()=>{ Android.call = window._realCall; alive = true; });
    assert.match(await lastOpen(), /--takeover/);
    // Wi-Fi switch: native HostConnectionManager drops old session and connects a new one
    // BEFORE old tid's ended() fires; noteHostDrop() still triggers --takeover.
    await page.evaluate(async()=>{
      log.length = 0; quickDrops = 0; alive = true;
      const oldTid = tid;
      hostState({ id: "h", phase: "connecting", connGen: 1, wasOnline: true, error: "" });
      hostState({ id: "h", phase: "connected", connGen: 2, wasOnline: true, home: "/h", socket: "/s", error: "" });
      await new Promise(r=>setTimeout(r, 30));
      ended(oldTid, "Disconnected");
    });
    await page.waitForFunction(()=>tid && log.some(x=>x[0]==="open"));
    assert.match(await lastOpen(), /--takeover/);
    // Native Main.java passing sessionLost=true takes over even when connected() is already true,
    // and preserves takeover if the first open() throws before reaching herdr.
    await page.evaluate(()=>{
      log.length = 0; quickDrops = 0; alive = true;
      let failOnce = true;
      window._realCall = Android.call;
      Android.call = (n, op, raw)=>{
        if (op === "open" && failOnce) { failOnce = false; log.push([op, JSON.parse(raw)]); return reply(n, null, "SSH disconnected"); }
        return window._realCall(n, op, raw);
      };
      ended(tid, "Disconnected", true);
    });
    await page.waitForFunction(()=>tid && log.filter(x=>x[0]==="open").length >= 2);
    await page.evaluate(()=>{ Android.call = window._realCall; });
    assert.match(await lastOpen(), /--takeover/);
    // Subsequent drop on a healthy live session (sessionLost=false) must NOT take over.
    await page.evaluate(()=>{ log.length = 0; quickDrops = 0; alive = true; ended(tid, "Disconnected", false); });
    await page.waitForFunction(()=>tid && log.some(x=>x[0]==="open"));
    assert.doesNotMatch(await lastOpen(), /--takeover/);
    console.log("PASS a lost connection replaces its own stale client; a live one never takes over");

    // Native hostState(connected) forces a fresh inventory() even when a stale poll still holds
    // h.busy, and late failures from the superseded exec never clobber the fresh online state.
    await page.evaluate(async()=>{
      const h = hosts[0];
      log.length = 0;
      const real = Android.call;
      let staleExec;
      Android.call = (n, op, raw)=>{
        if (op === "exec" && !staleExec) { staleExec = () => reply(n, null, "SSH timeout"); log.push([op, JSON.parse(raw)]); return; }
        return real(n, op, raw);
      };
      inventory(h);
      await new Promise(r=>setTimeout(r, 20));
      hostState({ id: "h", phase: "backingOff", connGen: 2, wasOnline: true, error: "Read timed out" });
      if (hostIssue(h)?.condition !== "reconnecting") throw Error("expected reconnecting");
      hostState({ id: "h", phase: "connected", connGen: 3, wasOnline: true, home: "/h", socket: "/s", error: "" });
      await new Promise(r=>setTimeout(r, 50));
      staleExec();
      await new Promise(r=>setTimeout(r, 30));
      Android.call = real;
    });
    assert.deepEqual(await page.evaluate(()=>[hosts[0].online, hosts[0].connecting, hosts[0].backingOff, hosts[0].warning, hosts[0].items.length]), [true, false, false, "", 1]);
    console.log("PASS native hostState forces fresh inventory and ignores stale hanging exec");

    // Cold-start / reconnect gap: once SSH connects (hostState "connected")
    // but before the initial inventory() completes, Agents list must stay
    // pending instead of flashing the empty "暂无 Agent" screen.
    const coldEmptyState = await page.evaluate(async()=>{
      leave();
      go(0);
      const h = hosts[0];
      h.online = false;
      h.items = undefined;
      let releaseInv;
      const real = Android.call;
      Android.call = (n, op, raw)=>{
        if (op === "exec" && !releaseInv) {
          releaseInv = () => real(n, op, raw);
          return;
        }
        return real(n, op, raw);
      };
      hostState({ id: "h", phase: "connected", connGen: 4, wasOnline: true, home: "/h", socket: "/s", error: "" });
      await new Promise(r=>setTimeout(r, 30));
      const duringSync = {
        pending: hostsPending(),
        issue: hostIssue(h)?.condition || "",
        emptyShown: $("#rows").innerText.includes("暂无 Agent"),
      };
      releaseInv();
      await h.syncPromise;
      await new Promise(r=>setTimeout(r, 30));
      Android.call = real;
      return { duringSync, afterCount: h.items?.length || 0, afterPending: hostsPending() };
    });
    assert.deepEqual(coldEmptyState, {
      duringSync: { pending: true, issue: "connecting", emptyShown: false },
      afterCount: 1,
      afterPending: false,
    });
    console.log("PASS cold-start connected state stays pending until initial inventory returns");

    // Closing hides the row at once and restores it when the host refuses.
    const closed = await page.evaluate(async()=>{
      leave(); const p = hosts[0].items[0], real = Android.call; const out = [];
      const wait = ms=>new Promise(r=>setTimeout(r, ms));
      Android.call = (n, op, raw)=>setTimeout(()=>JSON.parse(raw).method === "pane.close" ? reply(n, null, "refused") : real(n, op, raw), 150);
      closePane(p, targetID(p)); [...overlay.querySelectorAll("button")].find(b=>b.textContent==="关闭窗格").click();
      await wait(30); out.push(hosts[0].items.length); await wait(500); out.push(hosts[0].items.length);
      Android.call = real; return out;
    });
    assert.deepEqual(closed, [0, 1]);
    console.log("PASS closing responds at once and a refusal restores the row");
    // 1) Herdr TUI must NEVER park in termPool on leave (iOS ADR 0017): leaving
    //    or backgrounding immediately closes the SSH attach so desktop panes
    //    release Herdr's resize lock, while preserving cached preview & seamless
    //    foreground resume.
    // 2) Herdr Core still retains warm pooled terminals across leave/reopen at
    //    0ms and receives background stream frames.
    // 3) Bidirectional WebMessagePort sends scrollInput directly without call("input").
    const warmCheck = await page.evaluate(async()=>{
      const p = hosts[0].items[0];
      p.agent = true;
      savePanePreview(p.host.id, p.id, "CACHED_PREVIEW_LINE", 1);
      log.length = 0;
      openPane(p, "terminal");
      await new Promise(r=>setTimeout(r, 80));
      const previewSeen = terminal.buffer.active.getLine(0)?.translateToString(true).includes("CACHED_PREVIEW_LINE");
      const firstTid = tid;
      // Control-only setup packet must NOT wipe the cached preview to blank.
      stream(firstTid, btoa("\x1b[?25l\x1b[?1000h"), true);
      await new Promise(r=>setTimeout(r, 20));
      const previewKeptAcrossControl = terminal.buffer.active.getLine(0)?.translateToString(true).includes("CACHED_PREVIEW_LINE");
      stream(firstTid, btoa("LIVE_OUTPUT_OK"), true);
      await new Promise(r=>setTimeout(r, 30));
      const clearedOnLive = previewKeptAcrossControl &&
        !terminal.buffer.active.getLine(0)?.translateToString(true).includes("CACHED_PREVIEW_LINE") &&
        terminal.buffer.active.getLine(0)?.translateToString(true).includes("LIVE_OUTPUT_OK");
      // Backgrounding while on a Herdr terminal immediately closes attach and
      // seamlessly reattaches on foreground return.
      log.length = 0;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      const closeOnBg = log.filter(x=>x[0]==="close" && x[1].tid===firstTid).length;
      const tidWhileBg = tid;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(r=>setTimeout(r, 60));
      const reopenOnFg = log.filter(x=>x[0]==="open").length;
      const secondTid = tid;
      // Leaving a Herdr pane immediately closes attach (never parks in termPool)
      // and keeps the true ANSI preview cache instead of overwriting it with
      // stripped monochrome text.
      log.length = 0;
      leave();
      const herdrPooledSize = termPool.size;
      const herdrCloseAfterLeave = log.filter(x=>x[0]==="close" && x[1].tid===secondTid).length;
      const herdrPreviewSaved = !!panePreviewCache.get(previewCacheKey(p.host.id, p.id))?.text?.includes("CACHED_PREVIEW_LINE");

      // Herdr Core still parks in termPool across leave/reopen at 0ms.
      hosts[0].core = { id: "core1", socket: "/core.sock" };
      const corePane = {
        ...p,
        backend: "core",
        key: "h:core:tc1",
        id: "tc1",
        terminal: "tc1",
        core: hosts[0].core,
        pid: 99,
        created: 1,
        agent: true,
      };
      hosts[0].items.push(corePane);
      log.length = 0;
      openPane(corePane, "terminal");
      await new Promise(r=>setTimeout(r, 80));
      const coreTid = tid, coreTerm = terminal;
      log.length = 0;
      leave();
      const pooledSize = termPool.size;
      const closeAfterLeave = log.filter(x=>x[0]==="close").length;
      stream(coreTid, btoa("BG_LINE_LIVE"), true);
      await new Promise(r=>setTimeout(r, 30));
      openPane(corePane, "terminal");
      await new Promise(r=>setTimeout(r, 50));
      const sameInstance = terminal === coreTerm && tid === coreTid;
      const openAfterReenter = log.filter(x=>x[0]==="open").length;
      const bgLinePresent = [0,1,2,3].some(i=>terminal.buffer.active.getLine(i)?.translateToString(true).includes("BG_LINE_LIVE"));
      // Verify bidirectional WebMessagePort scrollInput fast-path.
      const ch = new MessageChannel();
      const portMsgs = [];
      const gotInput = new Promise(resolve => {
        ch.port1.onmessage = e => {
          portMsgs.push(e.data);
          if (typeof e.data === "string" && e.data.startsWith("i:")) resolve();
        };
      });
      window.postMessage("heeler-pty-port", "*", [ch.port2]);
      await new Promise(r=>setTimeout(r, 20));
      log.length = 0;
      scrollInput("\x1b[<64;10;10M");
      await gotInput;
      const bridgeInputs = log.filter(x=>x[0]==="input").length;
      ptyPort = null;
      ch.port1.close();
      stopDetail(false);
      hosts[0].items.pop();
      p.agent = false;
      return {
        previewSeen, clearedOnLive, closeOnBg, tidWhileBg, reopenOnFg,
        herdrPooledSize, herdrCloseAfterLeave, herdrPreviewSaved,
        pooledSize, closeAfterLeave, sameInstance, openAfterReenter, bgLinePresent, portMsgs, bridgeInputs,
      };
    });
    assert.deepEqual(warmCheck, {
      previewSeen: true,
      clearedOnLive: true,
      closeOnBg: 1,
      tidWhileBg: "",
      reopenOnFg: 1,
      herdrPooledSize: 0,
      herdrCloseAfterLeave: 1,
      herdrPreviewSaved: true,
      pooledSize: 1,
      closeAfterLeave: 0,
      sameInstance: true,
      openAfterReenter: 0,
      bgLinePresent: true,
      portMsgs: ["ready", warmCheck.portMsgs[1]],
      bridgeInputs: 0,
    });
    assert.match(warmCheck.portMsgs[1], /^i:[0-9a-f]+:\x1b\[<64;10;10M$/);
    console.log("PASS Herdr detaches immediately on leave/background, Core keeps warm termPool, and WebMessagePort scrollInput");

    // 1) Opening a working Herdr agent calls agent.focus so subagent tabs stay focused.
    // 2) Wide desktop previews refit horizontal dividers to phone width (no 3-line wrap).
    // 3) agent_not_found stops reattach loop cleanly instead of printing raw JSON + retrying.
    const focusAndRefit = await page.evaluate(async()=>{
      const p = hosts[0].items[0];
      p.agent = true;
      p.status = "working";
      const wideDivider = "─".repeat(160);
      const widePreview = wideDivider + "\n  hi" + " ".repeat(120) + "\n" + wideDivider + "\n~/proj   " + " ".repeat(60) + "gpt-6\n";
      savePanePreview(p.host.id, p.id, widePreview, 2);
      log.length = 0;
      openPane(p, "terminal");
      await new Promise(r=>setTimeout(r, 80));
      const focusedOnWorking = log.some(x=>x[0]==="rpc" && x[1].method==="agent.focus" && x[1].params?.target===p.id);
      const line0 = terminal.buffer.active.getLine(0)?.translateToString(true) || "";
      const line1 = terminal.buffer.active.getLine(1)?.translateToString(true) || "";
      const dividerSingleLine = line0.startsWith("─".repeat(10)) && line0.length <= terminal.cols && !line1.startsWith("─");
      const activeTid = tid;
      log.length = 0;
      stream(activeTid, btoa('{"error":{"code":"agent_not_found","message":"agent target not found"}}'), true);
      ended(activeTid, "Disconnected", false);
      await new Promise(r=>setTimeout(r, 80));
      const retryOpens = log.filter(x=>x[0]==="open").length;
      const lines = Array.from({length: terminal.rows}, (_, i) => terminal.buffer.active.getLine(i)?.translateToString(true) || "").join("\n");
      const cleanGoneMsg = lines.includes("会话已结束") && !lines.includes("agent_not_found");
      stopDetail(false);
      p.agent = false;
      p.status = "idle";
      return { focusedOnWorking, dividerSingleLine, retryOpens, cleanGoneMsg };
    });
    assert.deepEqual(focusAndRefit, {
      focusedOnWorking: true,
      dividerSingleLine: true,
      retryOpens: 0,
      cleanGoneMsg: true,
    });
    console.log("PASS working Herdr agent focuses tab, wide preview refits cleanly, agent_not_found stops retries");

    // Shell -> Agent promotion keeps direct input working on the same terminal_id,
    // while replaced terminal_id or Agent -> Shell exit still fails closed.
    const shellPromo = await page.evaluate(async () => {
      const h = hosts[0];
      const shell = {
        host: h,
        key: h.id + ":h:p-promo",
        backend: "herdr",
        agent: false,
        id: "p-promo",
        terminal: "t-promo",
        workspace: "w1",
        name: "shell",
        kind: "",
        cwd: "/tmp",
        status: "idle",
      };
      h.items = [shell];
      openPane(shell, "terminal");
      await new Promise((r) => setTimeout(r, 80));
      // Same terminal_id promotes to Pi agent on next inventory refresh.
      h.items = [{ ...shell, agent: true, kind: "pi", name: "pi" }];
      log.length = 0;
      toast("");
      input("hi\r");
      const sentAfterPromo = log.some((x) => x[0] === "input" && x[1].text === "hi\r");
      const toastAfterPromo = $("#toast").textContent;
      // Seamless UI promotion: shell-view upgrades in place to agent-term chrome
      // while keeping the exact same live PTY tid & terminal instance (zero reconnect).
      const beforePromoAgentTerm = main.classList.contains("agent-term");
      const beforePromoTid = tid, beforePromoTerm = terminal;
      log.length = 0;
      const promoted = promoteShellToAgent(h.items[0]);
      await new Promise((r) => setTimeout(r, 40));
      const afterPromoAgentTerm = main.classList.contains("agent-term") && !!$(".agentMeta") && !!$("#termFloat");
      const keptLivePty = promoted && tid === beforePromoTid && terminal === beforePromoTerm &&
        log.filter((x) => x[0] === "open" || x[0] === "close").length === 0;
      // Replaced terminal_id must still fail closed.
      h.items = [{ ...shell, agent: true, kind: "pi", terminal: "t-other" }];
      log.length = 0;
      input("nope\r");
      const sentAfterReplace = log.some((x) => x[0] === "input" && x[1].text === "nope\r");
      const toastAfterReplace = $("#toast").textContent;
      stopDetail(false);
      // Agent exiting back to a shell must still fail closed.
      const ag = { ...shell, agent: true, kind: "pi", name: "pi" };
      h.items = [ag];
      openPane(ag, "terminal");
      await new Promise((r) => setTimeout(r, 80));
      h.items = [{ ...shell, agent: false, kind: "" }];
      log.length = 0;
      toast("");
      input("no-shell\r");
      const sentAfterExit = log.some((x) => x[0] === "input" && x[1].text === "no-shell\r");
      const toastAfterExit = $("#toast").textContent;
      stopDetail(false);
      return {
        sentAfterPromo,
        toastAfterPromo,
        beforePromoAgentTerm,
        afterPromoAgentTerm,
        keptLivePty,
        sentAfterReplace,
        staleReplace: toastAfterReplace.includes("会话已结束"),
        sentAfterExit,
        staleExit: toastAfterExit.includes("会话已结束"),
      };
    });
    assert.deepEqual(shellPromo, {
      sentAfterPromo: true,
      toastAfterPromo: "",
      beforePromoAgentTerm: false,
      afterPromoAgentTerm: true,
      keptLivePty: true,
      sentAfterReplace: false,
      staleReplace: true,
      sentAfterExit: false,
      staleExit: true,
    });
    console.log("PASS shell->agent promotion upgrades UI chrome in-place without reconnecting; replaced terminal and agent exit still fail closed");

    // Fresh Herdr agent with launch_pending + screen_detection_skipped + idle
    // falls back to pane.send_text + enter; explicit pre-delivery refusals never
    // trigger retryWarning / uncertainDrafts, while lost transport still does.
    const promptCases = await page.evaluate(async () => {
      const h = hosts[0];
      const origCall = Android.call;
      const rpcCalls = [];
      let modeCase = "hook-idle";
      Android.call = (n, op, raw) => {
        const a = JSON.parse(raw);
        if (op === "rpc") {
          rpcCalls.push([a.method, a.params]);
          if (a.method === "agent.prompt") {
            if (modeCase === "hook-idle") return reply(n, null, "[agent_not_ready] agent p-new is not an active named agent");
            if (modeCase === "blocked") return reply(n, null, "[agent_not_ready] agent p-new is blocked");
            if (modeCase === "not-found") return reply(n, null, "[agent_not_found] agent target p-new not found");
            if (modeCase === "lost") return reply(n, null, "lost connection");
          }
          if (a.method === "session.snapshot") {
            const st = modeCase === "blocked" ? "blocked" : "idle";
            return reply(n, {
              snapshot: {
                workspaces: [{ workspace_id: "w1", label: "Main" }],
                panes: [{ pane_id: "p-new", terminal_id: "t-new", workspace_id: "w1", cwd: "/tmp" }],
                agents: [{
                  pane_id: "p-new",
                  terminal_id: "t-new",
                  workspace_id: "w1",
                  agent: "pi",
                  agent_status: st,
                  launch_pending: true,
                  screen_detection_skipped: modeCase === "hook-idle",
                  cwd: "/tmp",
                }],
              },
            });
          }
          if (a.method === "pane.send_text" || a.method === "pane.send_keys") return reply(n, { type: "ok" });
        }
        return origCall(n, op, raw);
      };
      try {
        const ag = {
          host: h,
          key: h.id + ":h:p-new",
          backend: "herdr",
          agent: true,
          id: "p-new",
          terminal: "t-new",
          workspace: "w1",
          name: "pi",
          kind: "pi",
          cwd: "/tmp",
          status: "idle",
        };
        const key = targetID(ag);
        uncertainDrafts.clear();

        // Case A: hook-idle fallback succeeds cleanly without uncertainDrafts
        modeCase = "hook-idle";
        rpcCalls.length = 0;
        await deliverDraft(ag, "hello\nworld", () => promptAgent(ag, "hello\nworld"));
        const fallbackSent =
          rpcCalls.some(([m, p]) => m === "pane.send_text" && p.pane_id === "p-new" && p.text === "hello\nworld") &&
          rpcCalls.some(([m, p]) => m === "pane.send_keys" && p.pane_id === "p-new" && p.keys?.[0] === "enter");
        const uncertainAfterFallback = uncertainDrafts.has(key);

        // Case B: blocked during startup fails immediately with clear message and no uncertainDrafts
        modeCase = "blocked";
        let blockedErr = "";
        try { await deliverDraft(ag, "msg", () => promptAgent(ag, "msg")); } catch (e) { blockedErr = e.message; }
        const uncertainAfterBlocked = uncertainDrafts.has(key);

        // Case C: explicit agent_not_found never triggers retryWarning
        modeCase = "not-found";
        let notFoundErr = "";
        try { await deliverDraft(ag, "msg", () => promptAgent(ag, "msg")); } catch (e) { notFoundErr = e.message; }
        const uncertainAfterNotFound = uncertainDrafts.has(key);

        // Case D: lost transport still triggers retryWarning + uncertainDrafts
        modeCase = "lost";
        let lostErr = "";
        try { await deliverDraft(ag, "msg", () => promptAgent(ag, "msg")); } catch (e) { lostErr = e.message; }
        const uncertainAfterLost = uncertainDrafts.get(key) === "msg";
        uncertainDrafts.clear();

        return {
          fallbackSent,
          uncertainAfterFallback,
          blockedClear: blockedErr.includes("等待确认") && !blockedErr.includes("结果不确定"),
          uncertainAfterBlocked,
          notFoundClear: notFoundErr.includes("agent_not_found") && !notFoundErr.includes("结果不确定"),
          uncertainAfterNotFound,
          lostWarns: lostErr.includes("结果不确定"),
          uncertainAfterLost,
        };
      } finally {
        Android.call = origCall;
      }
    });
    assert.deepEqual(promptCases, {
      fallbackSent: true,
      uncertainAfterFallback: false,
      blockedClear: true,
      uncertainAfterBlocked: false,
      notFoundClear: true,
      uncertainAfterNotFound: false,
      lostWarns: true,
      uncertainAfterLost: true,
    });
    console.log("PASS fresh Herdr agent launch_pending+hook-idle fallback and pre-delivery refusal classification");

    // Herdr takeover parity & recovery:
    // 1. Opening a Herdr Agent passes --takeover (matching iOS AgentAttachStore), so an orphaned
    //    mobile TCP client never locks out the user.
    // 2. When another device displaces a live pane (sessionLost=false -> non-takeover reattach ->
    //    `already has an attached client; retry with --takeover`), raw error text is suppressed,
    //    cached/live screen stays intact, retries stop immediately, and the Take Over card lets
    //    the user take over in one tap.
    // 3. An existing Herdr Shell opens without --takeover, shows Take Over if occupied, and
    //    auto-takes over if THIS device's own parked attach was dropped by noteHostDrop().
    const takeoverCases = await page.evaluate(async()=>{
      const h = hosts[0];
      const origCall = Android.call;
      const toB64 = (s) => btoa(s);
      try {
        h.online = true;
        h.items = [
          {
            host: h,
            backend: "herdr",
            agent: true,
            id: "pane_pi2",
            terminal: "term_pi2",
            name: "pi · 2",
            kind: "pi",
            status: "idle",
            cwd: "/w",
            group: "w",
          },
          {
            host: h,
            backend: "herdr",
            agent: false,
            id: "pane_sh2",
            terminal: "term_sh2",
            name: "shell",
            status: "idle",
            cwd: "/w",
            group: "w",
          },
        ];
        Android.call = (n, op, raw) => {
          const a = JSON.parse(raw);
          log.push([op, a]);
          if (op === "connected") return reply(n, true);
          if (op === "rpc" && a.method === "agent.read") return reply(n, { read: { text: "PI_HISTORY_LINE" } });
          if (op === "rpc" && a.method === "agent.focus") return reply(n, true);
          if (op === "connect") return reply(n, { home: "/h", socket: "/s" });
          reply(n, true);
        };
        // 1) Agent cold open passes --takeover.
        log.length = 0;
        openPane(h.items[0], "terminal");
        await new Promise(r => setTimeout(r, 80));
        const agentOpenCmd = log.filter(x => x[0] === "open").at(-1)?.[1]?.cmd || "";
        // Emit live content, then simulate displacement by another device:
        // (a) herdr emits "herdr: server shut down: terminal attach taken over" on the live stream
        //     -> immediately suppresses raw error, skips reattach retry, shows Take Over card.
        stream(tid, toB64("PI_LIVE_OUTPUT\r\n"), true);
        await new Promise(r => setTimeout(r, 30));
        log.length = 0;
        stream(tid, toB64("herdr: server shut down: terminal attach taken over\r\n"), true);
        ended(tid, "Disconnected", false);
        await new Promise(r => setTimeout(r, 120));
        const liveTakenOverCard = !$("#termStatus")?.hidden;
        const liveTakenOverOpens = log.filter(x => x[0] === "open").length;
        // Re-take over cleanly, then verify (b) silent disconnect (sessionLost=false) ->
        // non-takeover retry -> split "already has an attached client; retry with --takeover".
        [...document.querySelectorAll("#termStatus button")].find(b => b.textContent.trim() === "接管终端").click();
        await new Promise(r => setTimeout(r, 80));
        stream(tid, toB64("PI_LIVE_OUTPUT\r\n"), true);
        await new Promise(r => setTimeout(r, 30));
        log.length = 0;
        ended(tid, "Disconnected", false);
        await new Promise(r => setTimeout(r, 60));
        const displaceRetryCmd = log.filter(x => x[0] === "open").at(-1)?.[1]?.cmd || "";
        // Server rejects the non-takeover retry with split chunks.
        stream(tid, toB64("herdr: server shut down: terminal attach\r\n"), true);
        stream(tid, toB64("terminal term_pi2 already has an attached client; retry with --takeover\r\n"), true);
        ended(tid, "Disconnected", false);
        await new Promise(r => setTimeout(r, 350));
        const opensAfterConflict = log.filter(x => x[0] === "open").length;
        const cardVisible = !$("#termStatus")?.hidden;
        const screenText = Array.from({ length: terminal.rows }, (_, i) =>
          terminal.buffer.active.getLine(terminal.buffer.active.viewportY + i)?.translateToString(true) || ""
        ).join("\n");
        const suppressedRawError = !screenText.includes("already has an attached client") &&
          !screenText.includes("terminal attach taken over") &&
          !screenText.includes("正在重新连接") &&
          screenText.includes("PI_LIVE_OUTPUT");
        // Tap "接管终端" on the card.
        log.length = 0;
        const takeBtn = [...document.querySelectorAll("#termStatus button")].find(b => b.textContent.trim() === "接管终端");
        takeBtn.click();
        await new Promise(r => setTimeout(r, 80));
        const cardHiddenAfterTap = !!$("#termStatus")?.hidden;
        const manualTakeoverCmd = log.filter(x => x[0] === "open").at(-1)?.[1]?.cmd || "";

        // 2) Existing Herdr Shell cold open does NOT pass --takeover by default.
        leave();
        clearTermPool();
        localStorage.removeItem("heeler.ownAttaches");
        log.length = 0;
        openPane(h.items[1], "terminal");
        await new Promise(r => setTimeout(r, 80));
        const shellColdCmd = log.filter(x => x[0] === "open").at(-1)?.[1]?.cmd || "";
        // Simulate SSH drop while the shell is open (noteHostDrop), then leave
        // and expire recentSelfClose (simulating >6s elapsed) and reopen.
        noteHostDrop(h);
        leave();
        recentSelfClose.clear();
        h.online = true;
        log.length = 0;
        openPane(h.items[1], "terminal");
        await new Promise(r => setTimeout(r, 80));
        const shellReopenAfterDropCmd = log.filter(x => x[0] === "open").at(-1)?.[1]?.cmd || "";
        leave();
        clearTermPool();
        return {
          agentHasTakeover: /--takeover/.test(agentOpenCmd),
          liveTakenOverCard,
          liveTakenOverOpens,
          displaceRetryNoTakeover: !/--takeover/.test(displaceRetryCmd),
          opensAfterConflict,
          cardVisible,
          suppressedRawError,
          cardHiddenAfterTap,
          manualTakeoverHasFlag: /--takeover/.test(manualTakeoverCmd),
          shellColdNoTakeover: !/--takeover/.test(shellColdCmd),
          shellReopenAfterDropHasTakeover: /--takeover/.test(shellReopenAfterDropCmd),
        };
      } finally {
        Android.call = origCall;
      }
    });
    assert.deepEqual(takeoverCases, {
      agentHasTakeover: true,
      liveTakenOverCard: true,
      liveTakenOverOpens: 0,
      displaceRetryNoTakeover: true,
      opensAfterConflict: 1,
      cardVisible: true,
      suppressedRawError: true,
      cardHiddenAfterTap: true,
      manualTakeoverHasFlag: true,
      shellColdNoTakeover: true,
      shellReopenAfterDropHasTakeover: true,
    });
    console.log("PASS Herdr takeover parity, conflict Take Over card, and parked-drop recovery");

    // Shell panes (including nested VM Agents like claude-cage that Herdr sees as shells)
    // expose the same inline composer without a modal sheet, deliver over PTY, and persist mode.
    const shellComposer = await page.evaluate(async () => {
      const h = hosts[0];
      const shell = {
        host: h,
        key: h.id + ":h:p-cage",
        backend: "herdr",
        agent: false,
        id: "p-cage",
        terminal: "t-cage",
        workspace: "w1",
        name: "✳ Claude Code",
        kind: "",
        cwd: "/tmp",
        status: "unknown",
      };
      h.items = [shell];
      delete localStorage.shellInputMode;
      openPane(shell, "terminal");
      await new Promise((r) => setTimeout(r, 80));
      const hasPenBtn = !!document.querySelector('.shellBar [aria-label="显示输入框"]');
      document.querySelector('.shellBar [aria-label="显示输入框"]').click();
      await new Promise((r) => setTimeout(r, 30));
      const inlineOpen = $("#inputCard").classList.contains("inline") &&
        !!$("#draft") &&
        overlay.childElementCount === 0 &&
        getComputedStyle($(".strip")).display !== "none" &&
        !!document.querySelector('#inputButtons [aria-label="直接输入"]');
      const persistedComposer = localStorage.shellInputMode === "composer";

      // Plain PTY send
      log.length = 0;
      const d = $("#draft");
      d.value = "echo hi";
      d.oninput();
      await send(current);
      const plainInputs = log.filter((x) => x[0] === "input").map((x) => x[1].text);
      const clearedPlain = $("#draft").value === "";

      // Bracketed paste PTY send (separates paste frame and trailing Return)
      await new Promise((resolve) => terminal.write("\x1b[?2004h", resolve));
      log.length = 0;
      d.value = "第一行\n第二行";
      d.oninput();
      await send(current);
      const bpInputs = log.filter((x) => x[0] === "input").map((x) => x[1].text);
      const clearedBp = $("#draft").value === "";

      // Re-entering shell remembers inline composer preference
      stopDetail(false);
      openPane(shell, "terminal");
      await new Promise((r) => setTimeout(r, 80));
      const reopenedInline = !directMode && $("#inputCard").classList.contains("inline") && !!$("#draft");

      // Switching back to direct restores shellBar and preference
      document.querySelector('#inputButtons [aria-label="直接输入"]').click();
      await new Promise((r) => setTimeout(r, 30));
      const backToDirect = directMode && !$("#inputCard").classList.contains("inline") && !!$(".shellBar") &&
        localStorage.shellInputMode === "direct";
      stopDetail(false);
      return {
        hasPenBtn,
        inlineOpen,
        persistedComposer,
        plainInputs,
        clearedPlain,
        bpInputs,
        clearedBp,
        reopenedInline,
        backToDirect,
      };
    });
    assert.deepEqual(shellComposer, {
      hasPenBtn: true,
      inlineOpen: true,
      persistedComposer: true,
      plainInputs: ["echo hi\r"],
      clearedPlain: true,
      bpInputs: ["\x1b[200~第一行\r第二行\x1b[201~", "\r"],
      clearedBp: true,
      reopenedInline: true,
      backToDirect: true,
    });
    console.log("PASS shell inline composer toggles without modal, sends via PTY (plain & bracketed), and persists preference");

    await page.evaluate(async()=>{ fail = "down"; alive = false; await inventory(hosts[0]); });
    assert.equal(await page.evaluate(()=>hosts[0].online), false);
    console.log("PASS a dead session still goes offline and retries");

    // Host Detail keeps "重新连接" available while connecting (to force-cancel stuck dials)
    // and exposes native connection diagnostics log sheet + copy.
    const diagResult = await page.evaluate(async()=>{
      const h = hosts[0];
      log.length = 0;
      const prevLog = Android.connectionLog;
      Android.connectionLog = (id) => `23:10:01.000 dial start gen=1 (${id})\n23:10:13.000 dial fail gen=1 (12000ms) SocketTimeoutException: Read timed out -> backingOff`;
      hostState({ id: h.id, phase: "connecting", connGen: 4, wasOnline: true, error: "Read timed out" });
      hostInfo(h);
      const redialVisibleWhileConnecting = [...document.querySelectorAll(".hostDetail024 .hostHeader button")]
        .some(b => b.textContent.trim() === "重新连接");
      const redialBtn = [...document.querySelectorAll(".hostDetail024 .hostHeader button")]
        .find(b => b.textContent.trim() === "重新连接");
      redialBtn.click();
      await new Promise(r => setTimeout(r, 30));
      const forcedConnectCalled = log.some(x => x[0] === "connect" && x[1].id === h.id && x[1].force === true);
      const logCell = [...document.querySelectorAll(".hostDetail024 .hostActions button")]
        .find(b => b.textContent.includes("连接日志"));
      logCell.click();
      await new Promise(r => setTimeout(r, 20));
      const logText = $(".connLogPre")?.textContent || "";
      const copyBtn = [...overlay.querySelectorAll("button")].find(b => b.textContent.trim() === "复制日志");
      copyBtn.click();
      await new Promise(r => setTimeout(r, 20));
      const copied = log.some(x => x[0] === "copy" && x[1].text.includes("SocketTimeoutException"));
      dismiss();
      if (prevLog === undefined) delete Android.connectionLog; else Android.connectionLog = prevLog;
      return { redialVisibleWhileConnecting, forcedConnectCalled, hasLogText: logText.includes("Read timed out"), copied };
    });
    assert.deepEqual(diagResult, {
      redialVisibleWhileConnecting: true,
      forcedConnectCalled: true,
      hasLogText: true,
      copied: true,
    });
    console.log("PASS connecting host keeps Reconnect button and opens/copies connection log sheet");

    // Unified view router + native hostState: opening Host Detail from Agent (tab 0),
    // Terminals (tab 1), GitHub (tab 2), or Usage (tab 3) corner issue badge must never
    // throw TypeError (missing #rows) or clobber Host Detail on hostState / reconnect.
    const hostDetailRouter = await page.evaluate(async()=>{
      const h = hosts[0];
      const prevNative = Android.hasNativeHostManager;
      Android.hasNativeHostManager = () => true;
      const results = [];
      for (const originTab of [0, 1, 2, 3]) {
        log.length = 0;
        go(originTab);
        hostState({ id: h.id, phase: "backingOff", connGen: 4, wasOnline: true, error: "Read timed out", offline: true });
        const offlineBadge = hostIssue(h)?.condition || "";
        // Simulate clicking corner host-issue badge (passes returnToParent so tab stays originTab).
        hostInfo(h, () => go(originTab));
        const offlineRouteText = $(".hostDetail024 .hostRoute .hostTag")?.textContent?.trim() || "";
        // Native host reconnects while user is still viewing Host Detail from originTab.
        hostState({ id: h.id, phase: "connected", connGen: 5 + originTab, wasOnline: true, home: "/h", socket: "/s", error: "", probing: false, offline: false });
        await new Promise(r => setTimeout(r, 30));
        const stillHostDetailAfterConnect = main.classList.contains("hostDetail024");
        const connectedRouteText = $(".hostDetail024 .hostRoute .hostTag")?.textContent?.trim() || "";
        // Tapping "重新连接" must invoke native connect(force=true) without crashing.
        const redialBtn = [...document.querySelectorAll(".hostDetail024 .hostHeader button")]
          .find(b => b.textContent.trim() === "重新连接");
        redialBtn.click();
        await new Promise(r => setTimeout(r, 30));
        const forcedConnect = log.some(x => x[0] === "connect" && x[1].id === h.id && x[1].force === true);
        const stillHostDetailAfterRedial = main.classList.contains("hostDetail024");
        results.push({
          originTab,
          offlineBadge,
          offlineRouteText,
          stillHostDetailAfterConnect,
          connectedRouteText,
          forcedConnect,
          stillHostDetailAfterRedial,
          scanningCleared: !h.scanning,
        });
      }
      if (prevNative === undefined) delete Android.hasNativeHostManager; else Android.hasNativeHostManager = prevNative;
      return results;
    });
    for (const r of hostDetailRouter) {
      assert.deepEqual(r, {
        originTab: r.originTab,
        offlineBadge: "offline",
        offlineRouteText: "无网络",
        stillHostDetailAfterConnect: true,
        connectedRouteText: "使用中",
        forcedConnect: true,
        stillHostDetailAfterRedial: true,
        scanningCleared: true,
      });
    }
    console.log("PASS hostDetail024 opened from any tab (0/1/2/3) safely updates on hostState and Reconnect without crashing");

    // Native foreground probe + terminal drop coordination:
    // 1) Returning from background while host is probing waits for probing=false instead of racing.
    // 2) Native-managed session drop waits for hostState(connected) without calling redundant connected/connect.
    const nativeTermCoord = await page.evaluate(async()=>{
      const h = hosts[0];
      const prevNative = Android.hasNativeHostManager;
      Android.hasNativeHostManager = () => true;
      fail = ""; alive = true;
      go(1);
      await inventory(h, true);
      openPane(h.items[0], "terminal");
      await new Promise(r => setTimeout(r, 120));
      log.length = 0;

      // Simulate native-managed SSH drop: ended(..., sessionLost=true) must NOT fire redundant
      // connected/connect RPCs, and reattaches once when hostState(connected) arrives.
      const droppedId = tid;
      hostState({ id: h.id, phase: "connecting", connGen: h.connGen || 8, wasOnline: true, error: "Broken pipe" });
      ended(droppedId, "Broken pipe", true);
      await new Promise(r => setTimeout(r, 60));
      const redundantConnected = log.filter(x => x[0] === "connected").length;
      const redundantConnect = log.filter(x => x[0] === "connect").length;
      const opensBeforeReconnect = log.filter(x => x[0] === "open").length;

      hostState({ id: h.id, phase: "connected", connGen: (h.connGen || 8) + 1, wasOnline: true, home: "/h", socket: "/s", error: "" });
      await new Promise(r => setTimeout(r, 120));
      const opensAfterReconnect = log.filter(x => x[0] === "open");
      const takeoverAfterReconnect = opensAfterReconnect.length === 1 && /--takeover/.test(opensAfterReconnect[0][1].cmd);

      // Simulate background detach followed by foreground return while native probe is still in flight.
      log.length = 0;
      const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(r => setTimeout(r, 20));
      hostState({ id: h.id, phase: "connected", connGen: h.connGen, wasOnline: true, home: "/h", socket: "/s", error: "", probing: true });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(r => setTimeout(r, 40));
      const opensWhileProbing = log.filter(x => x[0] === "open").length;

      // Probe finishes alive -> onHostProbeAlive immediately reattaches.
      hostState({ id: h.id, phase: "connected", connGen: h.connGen, wasOnline: true, home: "/h", socket: "/s", error: "", probing: false });
      await new Promise(r => setTimeout(r, 80));
      const opensAfterProbeAlive = log.filter(x => x[0] === "open").length;

      if (hiddenDesc) Object.defineProperty(document, "hidden", hiddenDesc);
      else delete document.hidden;
      if (prevNative === undefined) delete Android.hasNativeHostManager; else Android.hasNativeHostManager = prevNative;
      return {
        redundantConnected,
        redundantConnect,
        opensBeforeReconnect,
        takeoverAfterReconnect,
        opensWhileProbing,
        opensAfterProbeAlive,
      };
    });
    assert.deepEqual(nativeTermCoord, {
      redundantConnected: 0,
      redundantConnect: 0,
      opensBeforeReconnect: 0,
      takeoverAfterReconnect: true,
      opensWhileProbing: 0,
      opensAfterProbeAlive: 1,
    });
    console.log("PASS native HostConnectionManager coordinates foreground probe and terminal reattach without races");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });
