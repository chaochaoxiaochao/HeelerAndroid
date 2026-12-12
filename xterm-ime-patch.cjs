// Recreate assets/xterm.js from the pinned @xterm/xterm 6.0.0 UMD distribution.
// Usage: node xterm-ime-patch.cjs /path/to/@xterm/xterm/lib/xterm.js
// CompositionHelper.keydown() can flush a completed composition before the
// deferred compositionupdate callback records its end. Use the committed
// textarea contents, skipping data already sent, just as the deferred path does.
// Do not change candidate selection (229), modifiers or ongoing compositions.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const source = fs.readFileSync(process.argv[2], "utf8");
assert.equal(
  require("node:crypto").createHash("sha256").update(source).digest("hex"),
  "14903579ff54664cd72f8e8699e6961a6272c21863ec1c3b118cdc8af5d4a972",
);
const flush = "this._finalizeComposition(!1)";
assert.equal(source.split(flush).length, 2);
const fix =
  "if(this._isSendingComposition&&!this._isComposing){" +
  "this._compositionPosition.start+=this._dataAlreadySent.length;" +
  "this._compositionPosition.end=this._textarea.value.length;}";
fs.writeFileSync(
  path.join(__dirname, "assets/xterm.js"),
  source.replace(flush, fix + flush),
);
