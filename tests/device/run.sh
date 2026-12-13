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
extensions=0
if [[ "${TEST_DIRECT:-0}" = 1 && "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]; then
  extensions=1
fi
adb shell am instrument -w -r -e ime "${TEST_IME:-0}" -e pages "${TEST_PAGES:-0}" -e direct "${TEST_DIRECT:-0}" \
  -e extensions "$extensions" -e appearance "${TEST_APPEARANCE:-0}" "$runner" | tee "$out/instrumentation.log"
# Export only this run's captured states, never a stale failure from an earlier test.
while IFS= read -r file; do
  case "$file" in
    [0-9][0-9]*.png)
      name=${file%-window.png}
      name=${name%.png}
      grep -Fq "PASS $name" "$out/instrumentation.log" || continue
      ;;
    failure.png) grep -q 'FAIL ' "$out/instrumentation.log" || continue;;
    *) continue;;
  esac
  adb exec-out run-as "$app" cat "files/$file" > "$out/$file"
done < <(adb shell run-as "$app" ls files | tr -d '\r')
grep -q 'INSTRUMENTATION_CODE: -1' "$out/instrumentation.log"
if grep -q 'FAIL ' "$out/instrumentation.log"; then exit 1; fi
if [[ "${TEST_DIRECT:-0}" = 1 ]]; then
  if [[ "$extensions" = 1 ]]; then
    for name in 30-approval 31-camera 32-album 33-notification; do
      test -s "$out/$name.png" || { echo "Missing screenshot $name" >&2; exit 1; }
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
    test -s "$out/$name.png" || { echo "Missing screenshot $name" >&2; exit 1; }
  done
  if [[ "${TEST_APPEARANCE:-0}" = 1 ]]; then
    grep -q 'PASS Live Android theme switch' "$out/instrumentation.log"
    test -s "$out/09b-light.png"
    test -s "$out/20-custom.png"
  fi
  exit 0
fi
if [[ "${TEST_PAGES:-0}" = 1 ]]; then
  grep -q 'PASS Page checks complete' "$out/instrumentation.log"
  for name in 06-sessions 04-chat 04e-skills 04f-changes 04g-diff 04h-history 08-usage 11-widget 11b-compact 11c-empty; do
    test -s "$out/$name.png" || { echo "Missing screenshot: $name" >&2; exit 1; }
  done
  exit 0
fi
grep -q 'PASS Cold activity restart retains device identity' "$out/instrumentation.log"
for name in 01-welcome 02-add-host 03-agents 03b-directories 03c-start 03d-history 03e-preview 03f-hold 04-chat 04c-file 04d-switch 05-terminal 05b-compose 05c-keys 05d-control 06-sessions 07-github 08-usage 09-hosts 09b-machine 10-settings 10b-appearance 10c-fields;do
  test -s "$out/$name.png" || { echo "Missing screenshot: $name" >&2; exit 1; }
done
if [[ "${TEST_IME:-0}" = 1 ]]; then
  grep -q 'PASS Android IME shown' "$out/instrumentation.log"
  test -s "$out/04b-system-ime.png"
fi
