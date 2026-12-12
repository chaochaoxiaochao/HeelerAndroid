#!/usr/bin/env bash
# Branch builds and opt-in manual runs use a fresh GitHub-hosted emulator.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_SERIAL=emulator-5554 OUT="$PWD/build/ci/device" TEST_DIRECT=1
mkdir -p "$OUT"
sudo setfacl -m "u:$(id -un):rw" /dev/kvm
image='system-images;android-35;google_apis;x86_64'
sdkmanager emulator "$image"
avdmanager create avd --name heeler-ci --package "$image" --device pixel_6 <<<no
adb start-server
emulator -avd heeler-ci -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader -accel on > "$OUT/emulator.log" 2>&1 &
emulator_pid=$!
trap 'kill "$emulator_pid" 2>/dev/null || true' EXIT
if ! timeout 300 bash -c 'adb wait-for-device; until adb shell getprop sys.boot_completed | grep -q 1; do sleep 3; done'; then
  tail -n 40 "$OUT/emulator.log"
  exit 1
fi
adb shell settings put secure show_ime_with_hard_keyboard 1
bash tests/device/run.sh
