"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, "assets/approval.js"), "utf8"), ctx);
const piTrust = vm.runInContext("piTrust", ctx);
const piTrustKeys = vm.runInContext("piTrustKeys", ctx);
const raw = fs.readFileSync(path.join(__dirname, "fixtures/pi-trust.ansi"), "utf8");

const dialog = piTrust(raw);
assert.equal(dialog.path, "/private/tmp/heeler-iso-pi2/proj");
assert.deepEqual(Array.from(dialog.options, o => o.label), [
  "Trust", "Trust parent folder (/private/tmp/heeler-iso-pi2)", "Trust (this session only)",
  "Do not trust", "Do not trust (this session only)",
]);
assert.equal(dialog.focus, 0);
assert.deepEqual(Array.from(piTrustKeys(dialog, 3)), ["down", "down", "down", "enter"]);
assert.deepEqual(Array.from(piTrustKeys(dialog, 0)), ["enter"]);
assert.equal(piTrustKeys(dialog, 9), undefined);

const moved = raw.replace("\u2192 Trust", "  Trust")
  .replace("   \x1b[0m\x1b[38;2;212;212;212mDo not trust\x1b", " \u2192 \x1b[0m\x1b[38;2;212;212;212mDo not trust\x1b");
const focused = piTrust(moved);
assert.equal(focused.focus, 3);
assert.equal(focused.fingerprint, dialog.fingerprint);
assert.deepEqual(Array.from(piTrustKeys(focused, 0)), ["up", "up", "up", "enter"]);

const rule = "\u2500".repeat(40);
const note = "This allows pi to load .pi settings and resources, install missing project packages, and execute project extensions.";
const screen = options => [rule, "", " Trust project folder?", " /private/tmp/", " very-long/nested", "", " " + note, "",
  ...options, "", " \u2191\u2193 navigate  enter select  escape/ctrl+c cancel", "", rule, ""].join("\n");
const wrapped = piTrust(screen(["   Trust", "   Trust parent folder (/private/tmp/", "   very-long/nested)",
  "   Trust (this session only)", " \u2192 Do not trust"]));
assert.equal(wrapped.path, "/private/tmp/very-long/nested");
assert.equal(wrapped.options[1].label, "Trust parent folder (/private/tmp/very-long/nested)");
assert.equal(wrapped.focus, 3);

assert.equal(piTrust(screen([" \u2192 Trust", "   Unexpected option", "   Do not trust"])), undefined);
assert.equal(piTrust(screen(["   Trust", "   Do not trust"])), undefined);
assert.equal(piTrust(screen([" \u2192 Trust", " \u2192 Do not trust"])), undefined);
assert.equal(piTrust(screen([" \u2192 Trust", "   Do not trust"]).replace(note, "Something else.")), undefined);
assert.equal(piTrust(raw + "\nprompt after the dialog"), undefined);
assert.equal(piTrust(raw.replace("Trust project folder?", "Trust project folder?\x1b[2J")), undefined);
console.log("pi trust prompt: ok");
