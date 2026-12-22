// Offline UI test. All SSH, plugin and Helper calls terminate in the fake bridge.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname,"../..");
const out = path.resolve(process.argv[2] || path.join(root,"../QA-0.2.4/hosts"));
fs.mkdirSync(out,{recursive:true});
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox"]});
  try {
    for (const [width,height] of [[394,811],[320,640],[844,390]]) {
      const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,locale:"zh-CN"});
      const errors = [];
      page.setDefaultTimeout(3500);
      page.on("pageerror",e => errors.push(e.message));
      await page.route("**/*",route => {
        const url = new URL(route.request().url());
        if (url.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(url.pathname)) return route.abort();
        return route.fulfill({path:path.join(root,"assets",path.basename(url.pathname))});
      });
      const click = name => page.getByRole("button",{name,exact:true}).first().click();
      const shot = async name => {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({path:path.join(out,width+"x"+height+"-"+name+".png"),animations:"disabled"});
        assert.ok(await page.evaluate(()=>[...document.querySelectorAll("main,.card,.sheet")].every(el=>el.scrollWidth <= el.clientWidth + 1)));
      };
      await page.goto("https://heeler.invalid/index.html");
      await page.evaluate(() => {
        const host = {id:"fixture",name:"演示主机",addr:"192.168.100.124",user:"developer",port:22,online:true,
          socket:"/tmp/herdr/herdr.sock",home:"/tmp",ms:458,backends:["Herdr TUI"],items:[],coreVersion:"0.1.22",
          scanWarning:"SSH connection to example.invalid timed out"};
        window.trace024 = [];
        window.Android = {call(id,op,json) {
          const {cmd,method} = JSON.parse(json);
          trace024.push(method || op);
          let result = "", error;
          if (op === "connect") {
            const params = JSON.parse(json);
            result = params.addr ? {...params,socket:params.sock || host.home+"/.config/herdr/herdr.sock",home:host.home} :
              {socket:host.socket,home:host.home};
          }
          else if (method === "plugin.list") result = {plugins:[]};
          else if (method === "session.snapshot") result = {snapshot:{agents:[],workspaces:[],panes:[{pane_id:"p1",title:"Workspace"}]}};
          else if (cmd?.includes("tmux list-panes")) result = "__HERDR__\n";
          else if (cmd?.includes("command -v npm")) result = 'v22.0.0\nnpm\n{"version":"0.5.23"}';
          else if (cmd?.includes("herdr-core --version")) result = "herdr-core 0.1.22";
          else if (!cmd?.includes("core.lock") && !["disconnect","delete"].includes(op)) error = "Unexpected "+op;
          setTimeout(()=>reply(id,result,error),1);
        }};
        hosts = [host];
        go(4);
      });
      const row = page.locator(".hostOverview024 .cell");
      await shot("01-hosts");
      const box = await row.boundingBox();
      if (width === 394) { assert.ok(Math.abs(box.height-73.67)<.5); assert.ok(Math.abs(box.y-150)<.5); }
      await page.locator(".hostOverview024 .group").click();
      assert.equal(await row.count(),0);
      await page.locator(".hostOverview024 .group").click();
      await row.click();
      await shot("02-detail");
      if (width === 394) {
        const first = await page.locator(".hostDetail024 .card").first().boundingBox();
        assert.equal(first.x,16); assert.equal(first.width,362);
        assert.ok(Math.abs(first.y-118)<.5 && Math.abs(first.height-300.33)<.5);
        console.log("List",box,"Detail",await page.locator(".hostDetail024 .card").first().boundingBox(),
          "Route",await page.locator(".hostRoute").boundingBox());
      }
      await click("详情");
      await page.getByText(/SSH connection to/).waitFor();
      await shot("03-expanded");
      await click("隐藏详情");
      await click("编辑");
      assert.equal(await page.inputValue("#addr"),"192.168.100.124");
      await click("关闭");
      await click("按名称添加…");
      await page.fill("#hostSessionName","../bad");
      await click("开启");
      assert.match(await page.locator("#toast").innerText(),/请使用/);
      await shot("04-add");
      await click("关闭");
      await page.evaluate(()=>toast(""));
      await click("重新扫描");
      await page.locator(".hostWarning").waitFor({state:"detached"});
      await page.waitForFunction(()=>!hosts[0].scanning && hosts[0].items.length===1);
      const tui = page.getByRole("switch",{name:"Herdr TUI",exact:true});
      await tui.click();
      assert.equal(await tui.getAttribute("aria-checked"),"false");
      await page.evaluate(()=>{trace024.length=0});
      assert.equal(await page.evaluate(()=>all().length),0);
      await page.evaluate(async()=>{delete hosts[0].servicePrefs;await inventory(hosts[0]);refresh()});
      assert.equal(await page.evaluate(()=>all().length),0);
      await click("电脑端插件");
      await page.getByText(/已检测到 Herdr TUI，请在主机详情中打开该服务/).waitFor();
      assert.equal(await page.evaluate(()=>trace024.includes("plugin.list")),false);
      await click("关闭");
      await tui.click();
      await page.waitForFunction(()=>all().length===1);
      await click("Herdr TUI");
      await page.getByText("Workspace",{exact:true}).waitFor();
      await click("关闭");
      await click("重新连接");
      await page.waitForFunction(()=>!hosts[0].scanning && trace024.includes("connect"));
      await click("Host Helper");
      await page.getByText("0.5.23",{exact:true}).waitFor();
      await shot("05-helper");
      await click("关闭");
      await click("电脑端插件");
      await page.getByText("安装插件",{exact:true}).waitFor();
      await click("关闭");
      await click("断开连接");
      await page.waitForFunction(()=>!hosts[0].online);
      await click("连接");
      await page.waitForFunction(()=>hosts[0].online && !hosts[0].scanning);
      await page.evaluate(()=>{
        const h = hosts[0];
        h.herdr = "/tmp/xdg/herdr/plugins/config/heeler/launcher";
        h.socket = h.sock = "/tmp/xdg/herdr/sessions/qa/herdr.sock";
      });
      for (const name of ["qa", "herdr", "", "other"]) {
        await click("按名称添加…");
        await page.fill("#hostSessionName",name);
        await click("开启");
        await page.waitForFunction(()=>!!document.querySelector(".hostOverview024") && !hosts[0].busy);
        const expected = "/tmp/xdg/herdr/" + (name ? "sessions/"+name+"/" : "") + "herdr.sock";
        assert.deepEqual(await page.evaluate(()=>[hosts[0].sock,hosts[0].socket,hosts[0].herdr]),
          [expected,expected,"/tmp/xdg/herdr/plugins/config/heeler/launcher"]);
        await row.click();
      }
      await click("返回");
      await row.click();
      await click("删除主机");
      await click("取消");
      assert.equal(await page.evaluate(()=>hosts.length),1);
      await click("删除主机");
      await click("删除");
      await page.waitForFunction(()=>hosts.length===0 && !!document.querySelector(".hostOverview024"));
      assert.deepEqual(errors,[]);
      console.log("PASS",width,height,"list, details, SSH, switches, edit, name validation, relocated v2 session, disabled TUI, plugin, Helper, delete");
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1 });
