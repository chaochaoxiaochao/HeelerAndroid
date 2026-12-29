#!/usr/bin/env bash
# Only a new, disposable CI emulator and its private Herdr server. No real users.
# Android instrumentation provisions the subscription and exits before measurements.
set -Eeuo pipefail
trap 'echo "Idle check stopped at line $LINENO" >&2' ERR
[[ "${GITHUB_ACTIONS:-}" = true && "${RUNNER_ENVIRONMENT:-}" = github-hosted && "$ANDROID_SERIAL" = emulator-5554 ]]
[[ $(adb shell getprop ro.boot.qemu | tr -d '\r') = 1 || $(adb shell getprop ro.kernel.qemu | tr -d '\r') = 1 ]]
root=$1
[[ "$root" == "$HOME"/hpush.?????? && -S "$root/.config/herdr/herdr.sock" ]]
package=dev.heeler
device() { timeout 15 adb shell "$@" | tr -d '\r'; }
herdr_fixture() {
  env -i HOME="$root" PATH="$root/bin:/usr/bin:/bin" TERM=xterm-256color LC_ALL=C.UTF-8 "$root/bin/herdr" "$@"
}
restore_power() {
  device dumpsys deviceidle unforce >/dev/null || :
  device dumpsys battery reset >/dev/null || :
  device input keyevent KEYCODE_WAKEUP >/dev/null || :
  device wm dismiss-keyguard >/dev/null || :
}
trap restore_power EXIT
journal="$(herdr_fixture plugin config-dir heeler-android-push)/listener/state.json"
[[ "$journal" = "$root"/* && -s "$journal" ]]
state() {
  python3 - "$journal" <<'PY'
import sys,json
sessions = json.load(open(sys.argv[1]))['sessions']
assert len(sessions)==1
row=sessions[0]
assert row['cursor']==len(row['events'])
for i,event in enumerate(row['events']):
    assert event['cursor']==i+1 and event['status']==('blocked','done')[i%2]
    assert event['kind']=='codex'
print(row['cursor'])
PY
}
wait_record() {
  for _ in {1..30}; do
    if [[ $(state) = "$1" ]];then return;fi
    sleep .5
  done
  echo "Expected host sequence $1, got $(state)" >&2
  exit 1
}
# Filter system notification keys to this synthetic subscription, without
# dumping content from the notification service or reading app-private data.
receipts() {
  device cmd notification list | awk -F'|' '$2=="dev.heeler" && $4~/^push:fixturepush033:/ {print $3":"$4}' | sort -n
}
expected=""
send_pair() {
  local pane seq=$1
  pane=$(herdr_fixture workspace create --cwd "$root" | python3 -c 'import json,sys;print(json.load(sys.stdin)["result"]["root_pane"]["pane_id"])')
  [[ "$pane" =~ ^[a-zA-Z0-9:._]+$ ]]
  expected="${expected:+$expected$'\n'}$seq:push:fixturepush033:$pane:blocked"$'\n'"$((seq+1)):push:fixturepush033:$pane:done"
  herdr_fixture pane report-agent "$pane" --source fixture --agent codex --state blocked >/dev/null
  wait_record "$seq"
  herdr_fixture pane report-agent "$pane" --source fixture --agent codex --state working >/dev/null
  sleep 1
  herdr_fixture pane report-agent "$pane" --source fixture --agent codex --state idle >/dev/null
  wait_record "$((seq+1))"
}
confirm_delivery() {
  local start=$SECONDS observed=""
  while (( SECONDS - start < 115 )); do
    observed=$(receipts)
    if [[ "$observed" = "$expected" ]];then
      echo "PASS $1, all $2 Android notification keys match host sequence, panes and states after $((SECONDS-start))s"
      return
    fi
    sleep 2
  done
  echo "Missing receipt for $1, expected $2, found $(grep -c . <<<"$observed" || :)" >&2
  exit 1
}
screen_off() {
  local power
  power=$(device dumpsys power)
  grep -Eq 'mWakefulness=(Asleep|Dozing)' <<<"$power"
}
deep_idle() {
  screen_off && [[ $(device cmd deviceidle get deep) = IDLE ]]
}
# Stop only the test APK in the CI AVD. Require explicit relaunch before
# expecting delivery. No instrumentation session runs after this point.
device am force-stop "$package"
[[ -z $(device pidof "$package" || :) && $(state) = 0 ]]
send_pair 1
[[ -z $(receipts) && -z $(device pidof "$package" || :) ]]
echo "PASS force-stopped, two events recorded remotely, app not running, no notification"
timeout 45 adb shell am start -W -n dev.heeler/.Main >/dev/null
confirm_delivery "replayed on explicit launch" 2
device input keyevent KEYCODE_HOME
device dumpsys battery unplug >/dev/null
device input keyevent KEYCODE_SLEEP
sleep 3
screen_off
send_pair 3
confirm_delivery "background with display off" 4
screen_off
before=$(receipts)
device dumpsys deviceidle force-idle deep
sleep 2
deep_idle
start=$SECONDS
send_pair 5
# Hold past both the 20 s ping and the 65 s channel deadline.
while (( SECONDS - start < 90 ));do
  deep_idle
  sleep 5
done
deep_idle
during=$(receipts)
if [[ "$during" = "$expected" ]]; then
  echo "OBSERVED all six posted by Android during $((SECONDS-start))s of forced deep idle"
elif [[ "$during" = "$before" ]]; then
  echo "OBSERVED both new events deferred during $((SECONDS-start))s of forced deep idle"
elif [[ "$during" = "${expected%$'\n'*}" ]]; then
  echo "OBSERVED second event deferred during $((SECONDS-start))s of forced deep idle"
else
  echo "Inconsistent system notification keys during deep idle" >&2
  exit 1
fi
restore_power
# Restoring power returns to the launcher. Never open the app to trigger replay.
confirm_delivery "after leaving deep idle without reopening the app" 6
sleep 5
[[ $(receipts) = "$expected" && $(state) = 6 ]]
echo "PASS six distinct events, no missing or extra notification after wake"

# Simulate 129 offline changes after the six real transitions. Seed the same
# private journal used by the live plugin. Only the newest 128 survive.
device am force-stop "$package"
[[ -z $(device pidof "$package" || :) && $(state) = 6 ]]
python3 - "$journal" <<'PY'
import json, os, sys, tempfile
path = sys.argv[1]
with open(path) as f:
    state = json.load(f)
session, = state["sessions"]
template = session["events"][-1]
session["cursor"] = 135
session["events"] = [dict(template, cursor=n) for n in range(8, 136)]
with tempfile.NamedTemporaryFile("w", dir=os.path.dirname(path), delete=False) as f:
    json.dump(state, f)
os.replace(f.name, path)
PY
retention_receipt() {
  # Inspect only the cursor and gap receipt of this isolated test profile.
  device run-as "$package" cat shared_prefs/subscriptions.xml | python3 -c '
import sys, xml.etree.ElementTree as ET
try:
    entries = {e.get("name"):e for e in ET.parse(sys.stdin).getroot()}
    if entries["cursor:fixturepush033"].get("value") == "135":
        value=entries["gap:fixturepush033"].text
        if value.startswith("1:"): print(value)
except (ET.ParseError, KeyError): pass'
}
timeout 45 adb shell am start -W -n dev.heeler/.Main >/dev/null
receipt=""
notices=""
for _ in {1..60}; do
  notices="$(device cmd notification list | awk -F'|' '$2=="dev.heeler" {print $4}')"
  if grep -Fxq 'gap:fixturepush033' <<<"$notices"; then
    receipt="$(retention_receipt || :)"
    if [[ -n "$receipt" ]]; then break; fi
  fi
  sleep 1
done
# Opening the app in the foreground suppresses the redundant "replay:" banner
# while still posting the durable retention gap warning and collapsing all 128
# retained events (zero individual push alerts).
[[ -n "$receipt" && -z $(receipts) ]]
if grep -Fxq 'replay:fixturepush033' <<<"$notices"; then
  echo "Unexpected foreground replay summary" >&2
  exit 1
fi
device am force-stop "$package"
timeout 45 adb shell am start -W -n dev.heeler/.Main >/dev/null
sleep 8
[[ $(retention_receipt) = "$receipt" ]]
[[ -z $(receipts) ]]
if device cmd notification list | awk -F'|' '$2=="dev.heeler" {print $4}' | grep -Ex '(gap|replay):fixturepush033'; then
  echo "Duplicate warning after restart" >&2
  exit 1
fi
echo "PASS 129 offline changes, one durable gap and 128 retained events summarized once"
