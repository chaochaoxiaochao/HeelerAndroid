#!/usr/bin/env bash
# Pinned Heeler notification tests. All device registrations are synthetic.
set -euo pipefail
cd "$(dirname "$0")/../.."
source_dir=${HEELER_IOS:-"$PWD/upstream"}
kit=${HEELER_HOST_KIT:-"$PWD/../Heeler-Host-Kit"}
plugin="$source_dir/plugin"
deps="$plugin/node_modules"
if [[ ! -d "$deps/smol-toml" && -d "$source_dir/heeler-pair/node_modules/smol-toml" ]]; then
  deps="$source_dir/heeler-pair/node_modules"
fi
if [[ ! -d "$deps/smol-toml" ]] && cmp -s "$plugin/package-lock.json" "$kit/plugin/package-lock.json"; then
  deps="$kit/heeler-pair/node_modules"
fi
[[ -d "$deps/smol-toml" ]] || {
  echo "Set HEELER_IOS and prepare the pinned plugin dependencies (see push032.md)" >&2
  exit 2
}
tmux=${HEELER_TEST_TMUX:-$(command -v tmux || true)}
tests=(plugin/test/{delivery-push,delivery-registrations,notification-config,notification-envelope,notify-hook,helper-notifications,helper-seen-marks}.test.js)
if [[ -x "$tmux" ]]; then
  tests+=(plugin/test/helper-tmux-notifications.test.js)
else
  echo "Missing tmux, cannot run the private tmux Helper tests" >&2
  if [[ ${PUSH_REQUIRE_ALL:-0} == 1 ]]; then exit 2; fi
fi

umask 077
root=$(mktemp -d /tmp/push032.XXXXXXXX)
trap 'rm -rf -- "$root"' EXIT
trap 'exit 1' INT HUP TERM
mkdir "$root"/{home,tmp,plugin}
cp -R "$plugin"/{src,helper,test,test-vectors,package.json} "$root/plugin/"
cp -R "$deps/." "$root/plugin/node_modules"
if [[ -f "$source_dir/relay/src/worker.js" ]]; then
  mkdir "$root/relay"
  cp -R "$source_dir/relay"/{src,test,package.json} "$root/relay/"
  tests+=(relay/test/{worker,apns-jwt,rate-limit}.test.js)
else
  echo "Missing upstream relay/, cannot run Worker or hook-to-Worker tests" >&2
  if [[ ${PUSH_REQUIRE_ALL:-0} == 1 ]]; then exit 2; fi
fi
cd "$root"

# The hook tests launch Node with a fresh environment. Keep the same guard
# there too, so even a regression to the default relay fails before DNS.
cat >local-only.cjs <<'NODE'
// The Core suite hard-codes /tmp/hh-. Keep late Helper writes inside our cleanup tree.
const fs = require("node:fs");
const mkdtemp = fs.mkdtempSync;
fs.mkdtempSync = (prefix, options) =>
  mkdtemp(prefix === "/tmp/hh-" ? process.env.TMPDIR + "/hh-" : prefix, options);
const cp = require("node:child_process");
const spawn = cp.spawn;
const send = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/push$/.test(url)) throw Error("External push disabled");
  return send(url, { ...options, redirect: "error" });
};
cp.spawn = (file, args, options) => {
  if (file === process.execPath && options?.env) {
    const { HOME, TMPDIR, NODE_OPTIONS } = process.env;
    options = { ...options, env: { HOME, TMPDIR, ...options.env, NODE_OPTIONS } };
  }
  return spawn(file, args, options);
};
require("node:module").syncBuiltinESMExports();
NODE

cat >receive.test.mjs <<'NODE'
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createDecipheriv, createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { test } from "node:test";
import { promisify } from "node:util";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const save = (path, data) => writeFileSync(path, JSON.stringify(data));
const nonempty = value => typeof value === "string" && value.length > 0;
const digest = (key, suffix, size) =>
  createHash("sha256").update(key).update(suffix).digest().subarray(0, size).toString("base64url");

// Test-only receiver, independent of the sender. The upstream Node suite
// checks canonical encryption but leaves decodeOnly and invalid to Swift.
function receive(envelope, key) {
  let frame;
  try { frame = JSON.parse(envelope); } catch { throw Error("bad_envelope"); }
  if (!Number.isInteger(frame?.v)) throw Error("bad_envelope");
  if (frame.v !== 1) throw Error("unsupported_version");
  const { kid, n, ct } = frame;
  if (![kid, n, ct].every(nonempty)) throw Error("bad_envelope");
  const nonce = Buffer.from(n, "base64url"), sealed = Buffer.from(ct, "base64url");
  if (nonce.length !== 12 || sealed.length < 16 ||
      nonce.toString("base64url") !== n || sealed.toString("base64url") !== ct) throw Error("bad_envelope");
  let bytes;
  try {
    const cipher = createDecipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from("HERDR-NOTIFY:1"));
    cipher.setAuthTag(sealed.subarray(-16));
    bytes = Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()]);
  } catch { throw Error("decrypt_failed"); }
  assert.equal(kid, digest(key, "", 8));
  let payload;
  try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw Error("bad_payload"); }
  const { pane, kind, status, ts } = payload ?? {};
  if (![pane, kind, status].every(nonempty) || !Number.isSafeInteger(ts) || ts <= 0) throw Error("bad_payload");
  const result = { paneId: pane, agentKind: kind, status, timestamp: ts };
  for (const field of ["project", "title", "tab", "directory"]) {
    if (payload[field] != null && typeof payload[field] !== "string") throw Error("bad_payload");
    if (payload[field]) result[field] = payload[field];
  }
  return result;
}

const vectors = read("plugin/test-vectors/notification-payload-v1.json");
for (const { name, key, envelope, payload } of vectors.valid) {
  test("receive " + name, () => assert.deepEqual(receive(envelope, Buffer.from(key, "base64url")), payload));
}
for (const { name, key, envelope, error } of vectors.invalid) {
  test("reject " + name, () => assert.throws(() => receive(envelope, Buffer.from(key, "base64url")), { message: error }));
}

if (existsSync("relay")) test("notify hook → local Worker → fake APNs → receive, prune 410 and dedupe", async t => {
  const { createRelay } = await import("./relay/src/worker.js");
  const worker = createRelay();
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const config = {
    APNS_TEAM_ID: "FIXTURE123", APNS_KEY_ID: "TESTKEY123", APNS_TOPIC: "test.invalid",
    APNS_KEY_P8: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
  const devices = ["a", "b"].map(id => ({
    token: id.repeat(64), key: randomBytes(32).toString("base64url"), env: "sandbox", notify: { done: true },
  }));
  const posts = [], forwarded = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    forwarded.push({ url, ...options });
    return url.endsWith(devices[0].token)
      ? Response.json({ reason: "Unregistered" }, { status: 410 })
      : new Response(null, { status: 200 });
  });
  const server = createServer(async (req, res) => {
    const body = await text(req);
    posts.push({ method: req.method, path: req.url, type: req.headers["content-type"], body: JSON.parse(body) });
    const reply = await worker.fetch(new Request(origin + req.url, { method: req.method, headers: req.headers, body }), config);
    res.writeHead(reply.status).end(await reply.text());
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(done => server.close(done)));
  const origin = "http://127.0.0.1:" + server.address().port;
  save("notify.json", { relay_url: origin, debounce_ms: 0, retry_delay_ms: 0 });
  save("notifications.json", { v: 1, devices });
  writeFileSync("herdr", `#!/bin/sh
case "$1" in
  agent) echo '{"result":{"agent":{"agent_status":"done","workspace_id":"w1","tab_id":"t1","cwd":"/demo","terminal_title_stripped":"完成核对"}}}' ;;
  workspace) echo '{"result":{"workspace":{"label":"Example"}}}' ;;
  tab) echo '{"result":{"tabs":[{"workspace_id":"w1","tab_id":"t1","label":"Review"}]}}' ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
  const event = { event: "pane_agent_status_changed", data: { pane_id: "w1:p2", agent_status: "done", agent: "codex" } };
  const hook = () => promisify(execFile)(process.execPath, ["plugin/src/notify-hook.js"], { env: {
    ...process.env, HERDR_BIN_PATH: process.cwd() + "/herdr", HERDR_PLUGIN_STATE_DIR: process.cwd() + "/state",
    HERDR_PLUGIN_CONFIG_DIR: process.cwd(), HERDR_PLUGIN_EVENT_JSON: JSON.stringify(event),
  } });
  const start = Math.floor(Date.now() / 1000);
  await hook();
  assert.deepEqual(read("notifications.json"), { v: 1, devices: [devices[1]] });
  assert.equal(posts.length, 2);
  await hook();
  assert.equal(posts.length, 2);
  assert.equal(forwarded.length, 2);
  for (const [i, { token, key: encoded, env }] of devices.entries()) {
    const key = Buffer.from(encoded, "base64url");
    const { envelope } = posts[i].body;
    const collapse = digest(key, "HERDR-NOTIFY-COLLAPSE:w1:p2", 16);
    assert.deepEqual(posts[i], { method: "POST", path: "/push", type: "application/json", body: { token, env, envelope, collapse } });
    assert.deepEqual(Object.keys(JSON.parse(envelope)).sort(), ["ct", "kid", "n", "v"]);
    const push = forwarded[i];
    assert.equal(push.url, "https://api.sandbox.push.apple.com/3/device/" + token);
    assert.equal(push.headers["apns-collapse-id"], collapse);
    const alert = JSON.parse(push.body);
    assert.deepEqual(alert, { aps: { alert: { title: "Heeler", body: "Agent update" }, sound: "default", "mutable-content": 1 }, envelope });
    const decoded = receive(alert.envelope, key);
    assert.ok(decoded.timestamp >= start && decoded.timestamp <= Math.floor(Date.now() / 1000));
    assert.deepEqual(decoded, { paneId: "w1:p2", agentKind: "codex", status: "done", timestamp: decoded.timestamp,
      project: "Example", title: "完成核对", tab: "Review", directory: "/demo" });
    assert.throws(() => receive(alert.envelope, Buffer.from(devices[1 - i].key, "base64url")), { message: "decrypt_failed" });
  }
});
NODE

isolated=(env -i PATH="$(dirname "$(command -v node)"):/usr/bin:/bin" LANG=C.UTF-8 USER=fixture
  HOME="$root/home" TMPDIR="$root/tmp" HEELER_TEST_TMUX="$tmux" CI=true
  NODE_OPTIONS="--require=$root/local-only.cjs")
# Fail immediately if this environment denies the upstream fixtures a listener.
"${isolated[@]}" node -e 'const s = require("node:net").createServer(); s.listen(0, "127.0.0.1", () => s.close())'
"${isolated[@]}" timeout 180 node --test --test-concurrency=1 \
  --test-timeout=30000 "${tests[@]}" receive.test.mjs
