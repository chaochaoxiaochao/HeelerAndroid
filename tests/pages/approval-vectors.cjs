// Recorded permissions requiring the current styled screen. All other
// upstream screens from these programs remain terminal-only.
"use strict";
const {stripVTControlCharacters} = require("node:util");
const buttons = {
  "omp-23-approval-a-ctrlq-early.ansi": ["ctrl+q","esc"],
  "omp-24-approval-a-dialog.ansi": ["ctrl+q","esc"],
  "omp-36-approval-edit-18-12.ansi": ["ctrl+q","esc"],
  "omp-37-approval-session-a-after-down.ansi": ["ctrl+q","esc"],
  "opencode-10-permission-180.ansi": ["enter","esc"],
  "opencode-12-permission-right2-180.ansi": ["esc"],
  "opencode-27-permission-shell-180.ansi": ["enter"],
  "opencode-29-permission-shell-next-180.ansi": ["enter"],
  "opencode-37-permission-long-62.ansi": ["enter"],
  "devin-exec.ansi": ["enter","esc"],
  "devin-write.ansi": ["enter","esc"],
  "droid-execute.ansi": ["enter","esc"],
  "droid-create.ansi": ["enter","esc"],
};
const styled = kind => ["omp","opencode","devin","droid"].includes(kind);
const cwdFor = kind => kind === "devin" ? "/tmp/heeler-qa" : "/fixture";
const textFor = (kind,data) => {
  const raw = data.toString("utf8").replace(/\r\n?/g,"\n");
  return styled(kind) ? raw : stripVTControlCharacters(raw).trimEnd();
};
function labelFor(kind,key) {
  if (key === "esc") return (kind === "devin" ? "取消" : "拒绝") + " · Esc";
  if (key === "ctrl+q") return "仅允许这一次 · Ctrl+Q";
  if (key === "enter") return "仅允许这一次 · Enter";
  throw Error("Unrecognized key: " + key);
}
module.exports = {buttons, styled, textFor, cwdFor, labelFor};
