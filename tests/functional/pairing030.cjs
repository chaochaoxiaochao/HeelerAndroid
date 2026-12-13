// Run by pairing030.py, either as a PTY-only fixture preload or as the Android form driver.
"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

if (process.env.QR_FIXTURE_PUB) {
  // The upstream UI always reads /etc/ssh and enumerates local interfaces.
  // Only redirect that public file and hide interfaces in this test subprocess.
  const read = fs.readFileSync;
  fs.readFileSync = (path, ...args) =>
    read(path === "/etc/ssh/ssh_host_ed25519_key.pub" ? process.env.QR_FIXTURE_PUB : path, ...args);
  require("node:os").networkInterfaces = () => ({});
  require("node:module").syncBuiltinESMExports();
} else {
  run().catch((error) => {
    // Do not include the input, pairing seed, or temporary keys in test output.
    console.error("Android pairing assertion failed", error.stack.split("\n").find(s => s.includes("pairing030.cjs")));
    process.exitCode = 1;
  });
}

async function run() {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  const fields = { "#code": { value: "  " + input.code + "\n", isConnected: true } };
  const ctx = vm.createContext({
    document: { querySelector: (id) => fields[id], addEventListener() {} },
    icons: {}, window: {}, setInterval() {}, atob, TextDecoder, TextEncoder, crypto,
  });
  for (const path of ["assets/remote.js", "assets/app.js"])
    vm.runInContext(fs.readFileSync(path, "utf8"), ctx, { filename: path });
  let html, saved;
  ctx.sheet = (_, body) => { html = body; };
  ctx.saveHost = (data) => { saved = data; };
  const click = (label) => {
    const button = html.split("<button ").find(b => b.includes('aria-label="' + label + '"'));
    assert.ok(button);
    const id = Number(button.match(/data-action="(\d+)"/)[1]);
    return vm.runInContext("actions", ctx).get(id)();
  };
  ctx.pairSheet();
  if (input.expired) {
    assert.throws(() => click("继续"), /过期/);
    return;
  }
  // Simulate Android callbacks with the actual ZXing result. A callback that
  // arrives after its original sheet was dismissed must do nothing.
  for (const [button, op] of [["扫描二维码", "scan"], ["从相册选择二维码", "qr"]]) {
    ctx.call = async (action) => {
      assert.equal(action, op);
      return input.code;
    };
    const initial = html;
    const late = click(button);
    fields["#code"].isConnected = false;
    await late;
    assert.ok(html === initial);
    fields["#code"].isConnected = true;
    await click(button);
    assert.ok(html.includes("<option>127.0.0.1</option>") && html.includes(input.fp));
    ctx.pairSheet();
  }
  await click("继续");
  assert.ok(html.includes("<option>127.0.0.1</option>") && html.includes(input.fp));
  assert.ok(!html.includes('id="pass"'));
  for (const name of ["user", "port"]) {
    const match = html.match(new RegExp('id="' + name + '"[^>]*value="([^"]+)"'));
    fields["#" + name] = { value: match[1] };
  }
  fields["#addr"] = { value: "127.0.0.1" };
  fields["#jump"] = fields["#name"] = { value: "" };
  const user = fields["#user"].value;
  fields["#user"].value = user + "-changed";
  await assert.rejects(click("连接并保存"), /配对码一致/);
  fields["#user"].value = user;
  const port = fields["#port"].value;
  fields["#port"].value = port === "22" ? "23" : "22";
  await assert.rejects(click("连接并保存"), /配对码一致/);
  fields["#port"].value = port;
  assert.ok(!saved);
  await click("连接并保存");
  const wire = JSON.parse(Buffer.from(input.code.split(":")[2], "base64url"));
  assert.ok(saved.seed === wire.seed && saved.exp === wire.exp && saved.fp === input.fp);
  assert.ok(saved.sock === wire.sock && saved.herdr === wire.herdr);
  assert.throws(() => ctx.addHost({ ...ctx.pairing(input.code), exp: Math.floor(Date.now() / 1000) }), /过期/);
  const malformed = (changes) =>
    input.code.split(":").slice(0, 2).join(":") + ":" +
    Buffer.from(JSON.stringify({ ...wire, ...changes })).toString("base64url");
  for (const change of [
    { exp: undefined }, { exp: Number.MAX_SAFE_INTEGER + 1 },
    { seed: "a" }, { fp: [wire.fp] }, { seed: "/".repeat(42) + "A" },
  ])
    assert.throws(() => ctx.pairing(malformed(change)));
  // This JSON is only piped to the local JVM transport.
  process.stdout.write(JSON.stringify(saved));
}
