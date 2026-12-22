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
    // Wi-Fi switch: networkChanged -> probe(false) reconnects new SSH session BEFORE old tid ends.
    await page.evaluate(async()=>{
      log.length = 0; quickDrops = 0; alive = false;
      const oldTid = tid;
      networkChanged();
      await new Promise(r=>setTimeout(r, 30));
      alive = true; // New SSH session is already connected before old terminal's ended() fires.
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
    await page.evaluate(async()=>{ log.length = 0; networkChanged(); });
    assert.deepEqual(await page.evaluate(()=>log.filter(x=>x[0]==="connected").map(x=>x[1].probe)), [true]);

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
    await page.evaluate(async()=>{ fail = "down"; alive = false; await inventory(hosts[0]); });
    assert.equal(await page.evaluate(()=>hosts[0].online), false);
    console.log("PASS a dead session still goes offline and retries");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });
