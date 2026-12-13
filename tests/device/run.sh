#!/usr/bin/env bash
# Run against a dedicated fresh emulator. Never clear existing app data.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [ "$#" -eq 2 ]; then
  mainApk="$1"
  testApk="$2"
elif [ "$#" -eq 0 ]; then
  cd "$here/../.."
  mainApk=build/outputs/apk/debug/HeelerAndroid-debug.apk
  testApk=build/outputs/apk/androidTest/debug/HeelerAndroid-debug-androidTest.apk
else
  echo 'Usage: bash run.sh [main-debug.apk android-test.apk]' >&2
  exit 2
fi
: "${ANDROID_SERIAL:?Set ANDROID_SERIAL to the disposable test emulator}"
[[ "$ANDROID_SERIAL" == emulator-* ]] || { echo "Requires a dedicated emulator"; exit 2; }
[[ -s "$mainApk" && -s "$testApk" ]] || { echo 'Both APKs are required' >&2; exit 2; }
out="${OUT:-build/device-checks}"
mkdir -p "$out"
app=dev.heeler
runner=dev.heeler.test/dev.heeler.DeviceChecks
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 6; done
until adb shell service check input |grep -q "input: found"; do sleep 10; done
until adb shell service check package |grep -q "package: found"; do sleep 10; done
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb install --no-streaming -r "$mainApk"
adb install --no-streaming -r -t "$testApk"
adb shell dumpsys webviewupdate > "$out/webview.txt"
adb shell getprop ro.build.fingerprint > "$out/android.txt"

require_capture() {
  local file="$1.png"
  if ! grep -Fxq "$file" "$out/captures.txt" || [[ ! -s "$out/$file" ]]; then
    echo "Missing screenshot from this run: $file" >&2
    exit 1
  fi
}

# Each instrumentation invocation owns a separate log and set of screenshots.
run_suite() {
  local out=$1 direct=$2 pages=$3 ime=$4 appearance=$5 cold=$6 extensions=0
  echo "Android suite: $out"
  mkdir -p "$out"
  if [[ "$direct" = 1 && "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]; then
    extensions=1
  fi
  local files name file step
  local cold_args=()
  if [[ -n "$cold" ]]; then cold_args=(-e cold "$cold"); fi
  adb shell am instrument -w -r -e ime "$ime" -e pages "$pages" -e direct "$direct" \
    -e extensions "$extensions" -e appearance "$appearance" "${cold_args[@]}" "$runner" | tr -d '\r' | tee "$out/instrumentation.log"
  # Export only this run's captured states, never a stale failure from an earlier test.
  : > "$out/captures.txt"
  files=$(adb shell run-as "$app" ls files | tr -d '\r')
  while IFS= read -r file; do
    case "$file" in
      [0-9][0-9]*.png)
        name=${file%-window.png}
        name=${name%.png}
        grep -Fxq "PASS $name" "$out/instrumentation.log" || continue
        ;;
      failure.png) grep -q 'FAIL ' "$out/instrumentation.log" || continue;;
      *) continue;;
    esac
    adb exec-out run-as "$app" cat "files/$file" > "$out/$file"
    echo "$file" >> "$out/captures.txt"
  done <<< "$files"
  grep -Fxq 'INSTRUMENTATION_CODE: -1' "$out/instrumentation.log"
  if grep -q 'FAIL ' "$out/instrumentation.log"; then exit 1; fi
  if [[ -n "$cold" ]]; then
    grep -Fxq "PASS Cold start $cold" "$out/instrumentation.log"
  fi
  if [[ "$direct" = 1 ]]; then
    if [[ "$extensions" = 1 ]]; then
      for name in 30-approval 31-camera 32-album 33-notification; do
        require_capture "$name"
      done
      for step in 'PASS Demo approval' 'PASS Scanner synthetic NV21' 'PASS Scanner received two Android emulator' \
        'PASS Scanner cancel released' 'PASS Scanner reopened via WebView' 'PASS Album picker cancellation' \
        'PASS Android notification denial' 'PASS Foreground local notification survived Home'; do
        grep -Fq "$step" "$out/instrumentation.log"
      done
    fi
    grep -q 'PASS Direct input checks complete' "$out/instrumentation.log"
    for name in 01-default 02-direct-ime 03-composer-ime 04-draft 04b-confirm 05-draft-down \
      01-agents 02-agent 04-keyboard 05-draft 06-text 07-dismiss 08-chat 09-return \
      10-terminals 11-usage 12-hosts 13-settings 14-appearance 15-fields \
      03-direct 16-keypad 17-snippets 18-skills 19-host-detail 21-hosts 22-single; do
      require_capture "$name"
    done
    if [[ "$appearance" = 1 ]]; then
      grep -q 'PASS Live Android theme switch' "$out/instrumentation.log"
      require_capture "09b-light"
      require_capture "20-custom"
    fi
    return 0
  fi
  if [[ "$pages" = 1 ]]; then
    grep -q 'PASS Page checks complete' "$out/instrumentation.log"
    for name in 06-sessions 04-chat 04e-skills 04f-changes 04g-diff 04h-history 08-usage 11-widget 11b-compact 11c-empty; do
      require_capture "$name"
    done
    return 0
  fi
  grep -q 'PASS Activity recreation retains device identity' "$out/instrumentation.log"
  for name in 01-welcome 02-add-host 03-agents 03b-directories 03c-start 03d-history 03e-preview 03f-hold 04-chat 04c-file 04d-switch 05-terminal 05b-compose 05c-keys 05d-control 06-sessions 07-github 08-usage 09-hosts 09b-machine 10-settings 10b-appearance 10c-fields;do
    require_capture "$name"
  done
  if [[ "$ime" = 1 ]]; then
    grep -q 'PASS Android IME shown' "$out/instrumentation.log"
    require_capture "04b-system-ime"
  fi
}
if [[ "${TEST_ALL:-0}" == 1 ]]; then
  run_suite "$out/direct" 1 0 0 1 ""
  run_suite "$out/pages" 0 1 0 0 seed
  # Retain app data, but require a different app process for the full suite.
  adb shell am force-stop "$app"
  adb shell 'if pidof dev.heeler; then exit 1; fi'
  run_suite "$out/full" 0 0 1 0 verify
  echo "PASS All Android suites"
else
  run_suite "$out" "${TEST_DIRECT:-0}" "${TEST_PAGES:-0}" "${TEST_IME:-0}" "${TEST_APPEARANCE:-0}" ""
fi
