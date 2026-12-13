#!/usr/bin/env bash
# Branch builds and opt-in manual runs use a fresh GitHub-hosted emulator.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_SERIAL=emulator-5554 OUT="$PWD/build/ci/device" TEST_DIRECT=1
# Newer SDK tools may use XDG_CONFIG_HOME while the emulator still
# searches ~/.android. Give both processes the same isolated AVD home.
export ANDROID_USER_HOME="$RUNNER_TEMP/heeler-android"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME" ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$OUT" "$ANDROID_AVD_HOME"
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
image='system-images;android-35;google_apis;x86_64'
sdkmanager emulator "$image"
avdmanager create avd --name heeler-ci --package "$image" --device pixel_6 --path "$ANDROID_AVD_HOME/heeler-ci.avd" <<<no
if [[ ! -s "$ANDROID_AVD_HOME/heeler-ci.ini" ]] || ! emulator -list-avds | grep -Fx heeler-ci; then
  avdmanager list avd
  exit 1
fi
adb start-server
emulator -avd heeler-ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
  -camera-back emulated -gpu swiftshader -accel on > "$OUT/emulator.log" 2>&1 &
emulator_pid=$!
trap 'kill "$emulator_pid" 2>/dev/null || true' EXIT
deadline=$((SECONDS + 300))
until timeout 8 adb shell getprop sys.boot_completed 2>/dev/null | grep -q 1; do
  if (( SECONDS >= deadline )) || ! kill -0 "$emulator_pid" 2>/dev/null; then
    tail -n 40 "$OUT/emulator.log"
    exit 1
  fi
  sleep 3
done
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell cmd uimode night yes
adb install --no-streaming -r build/outputs/apk/debug/HeelerAndroid-debug.apk
adb install --no-streaming -r -t build/outputs/apk/androidTest/debug/HeelerAndroid-debug-androidTest.apk
bash ci/push-emulator.sh
