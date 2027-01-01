#!/usr/bin/env bash
# Run only against local fixtures. No personal hosts or upstream checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/build/ci"
mkdir -p "$out/logs"
export JSON_JAR="$PWD/build/host/json-20250517.jar"
if [[ -z "${CHROMIUM:-}" ]]; then
  CHROMIUM="$(node -p "require('playwright').chromium.executablePath()")"
  export CHROMIUM
fi
[[ -x "$CHROMIUM" ]] || { echo "Run npx playwright install chromium or set CHROMIUM" >&2; exit 1; }
export OUTPUT="$out/ssh" TERMINAL_QA="$out/terminal" IME_QA="$out/ime"
export RESUME_QA="$out/resume" CHAT_QA="$out/chat" GESTURE_QA="$out/gestures"
export CHAT_ACTIONS_QA="$out/chat-actions" KEYS_QA="$out/keys" SKILLS_QA="$out/skills"
export STOP_QA="$out/stop" CONTRAST_QA="$out/contrast"

run_case() {
  local label=$1
  shift
  echo "::group::$label"
  timeout 240 "$@" 2>&1 | tee "$out/logs/$label.txt"
  echo "::endgroup::"
}

run_case protocol node tests/protocol.cjs
run_case pi-trust node tests/pi-trust.cjs
run_case core node tests/core/test.cjs
run_case widget node tests/pages/widget025.cjs
run_case status node tests/pages/status025.cjs
run_case selection node tests/pages/selection031.cjs
run_case plugin node tests/host-plugin.cjs
run_case host-controls node tests/host-controls.cjs
run_case plugin-ui node tests/host-plugin-ui.cjs "$out/plugin-ui"
run_case openssh bash tests/test.sh
run_case keyfeed bash tests/keyfeed/run.sh
for test in session target; do
  run_case "$test" node "tests/functional/$test.cjs"
done
run_case chat node tests/chat/test.cjs
run_case approval032 node tests/pages/approval032.cjs "$out/approval032"
run_case approval033 node tests/pages/approval033.cjs
run_case push033 node tests/pages/push033.cjs "$out"
run_case approval-pty node tests/functional/approval-pty.cjs
run_case notification-poll node tests/pages/notification-poll.cjs
run_case notification-open node tests/pages/notification-open.cjs
run_case history node tests/history.cjs
run_case resume-race node tests/functional/resume-race.cjs
run_case resume-ssh bash tests/functional/resume-ssh/check.sh
run_case history031 node tests/pages/history031.cjs "$out/history031"
for test in input fast-commit ime keys023 terminal024 pending gestures resume chat-actions chat025 skills025 reports; do
  run_case "$test" node "tests/pages/$test.cjs"
done
run_case settings node tests/pages/settings024.cjs "$out/settings"
for test in input029 stop029 navigation029 contrast029 earlier029; do
  run_case "$test" node "tests/pages/$test.cjs"
done
run_case settings029 node tests/pages/settings029.cjs "$out/settings029"
run_case hosts024 node tests/pages/hosts024.cjs "$out/hosts024"
run_case bot node tests/pages/bot.cjs "$out/bot"
run_case home030 node tests/pages/home030.cjs
run_case workspaces031 node tests/pages/workspaces031.cjs "$out/workspaces031"
run_case theme030 node tests/pages/theme030.cjs "$out/theme030"
run_case layout030 node tests/pages/layout030.cjs "$out/layout030"
export TERMINAL030_QA="$out/terminal030"
run_case terminal030 node tests/pages/terminal030.cjs
run_case stable035 node tests/pages/stable035.cjs
run_case attach034 node tests/pages/attach034.cjs
run_case usage node tests/pages/usage025.cjs "$out/usage"
run_case usage031 node tests/pages/usage031.cjs "$out/usage031"
run_case pages node tests/pages/capture.cjs "$out/pages"
