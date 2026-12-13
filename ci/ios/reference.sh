#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
out="$root/evidence"
temp="${RUNNER_TEMP:?}/HeelerTests"
mkdir -p "$out" "$temp"
cd upstream
if [[ "$1" == build ]]; then
  dev="$(python3 - <<'PY'
import glob, re
paths = glob.glob('/Applications/Xcode_[0-9]*.app')
print(max(paths, key=lambda p: tuple(map(int,re.findall(r'\d+',p))))+'/Contents/Developer')
PY
)"
  export DEVELOPER_DIR="$dev"
  echo "DEVELOPER_DIR=$dev" >> "$GITHUB_ENV"
  { git rev-parse HEAD; xcodebuild -version; xcrun simctl list runtimes; df -h .; } | tee "$out/versions.txt"
  # Xcode 26 still type-checks the unreachable, iOS 27-only widget view.
  # Only shim that one property in the disposable upstream checkout.
  if [[ "$(xcodebuild -version | head -1)" == "Xcode 26."* ]]; then
    widget=Sources/HeelerWidgets/AgentLiveActivityWidget.swift
    grep -Fq '@Environment(\.isDynamicIslandLimitedInWidth) private var isLimited' "$widget"
    sed -i '' '/isDynamicIslandLimitedInWidth) private var isLimited/s/.*/    private let isLimited = false/' "$widget"
    git diff -- "$widget" | tee "$out/sdk-compatibility.diff"
  fi
  make build-ci-app-only > "$temp/build.log" 2>&1 || {
    grep -Ei 'error:|failed to|could not resolve|unable to' "$temp/build.log" | head -n 35 | cut -c 1-450 || true
    tail -n 30 "$temp/build.log" | cut -c 1-450
    exit 1
  }
  tail -n 4 "$temp/build.log"
  exit
fi
command -v xcodegen || HOMEBREW_NO_AUTO_UPDATE=1 brew install xcodegen
udid="$(xcrun simctl list -j devices available | python3 -c '
import json,sys
devices = json.load(sys.stdin)["devices"]
order = ["iPhone 16 Pro","iPhone 17","iPhone 16","iPhone 15 Pro","iPhone 14 Pro"]
items=[(tuple(map(int,r.split("iOS-")[1].split("-"))), -order.index(d["name"]) if d["name"] in order else -50, d["udid"])
       for r,ds in devices.items() if ".iOS-" in r for d in ds if d["name"].startswith("iPhone")]
print(max(items)[2])')"
echo "iPhone simulator $udid"
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl bootstatus "$udid" -b
xcrun simctl ui "$udid" appearance dark
xcrun simctl install "$udid" .ci/app-derived/Build/Products/Debug-iphonesimulator/Heeler.app
xcrun simctl launch "$udid" dev.bybee.heeler --demo-screenshots -AppleLanguages '(zh-Hans)' -AppleLocale zh_CN
cp -R scripts/sim-driver "$temp/driver"
cp "$root/ci/ios/Reference.swift" "$temp/driver/Driver/Driver.swift"
cd "$temp/driver"
xcodegen generate --quiet
export TEST_RUNNER_DRIVER_DIR="$out"
xcodebuild test -project SimDriver.xcodeproj -scheme Driver -destination "platform=iOS Simulator,id=$udid" \
  -derivedDataPath "$temp/dd" -parallel-testing-enabled NO -collect-test-diagnostics never \
  > "$temp/ui.log" 2>&1 || {
  grep -E 'REF |error:|failed|Failing' "$temp/ui.log" | tail -n 45 | cut -c 1-370 || true
  tail -n 12 "$temp/ui.log" | cut -c 1-320
  xcrun simctl io "$udid" screenshot "$out/last.png" || true
  exit 1
}
grep -E 'REF |Test Case|TEST SUCCEEDED' "$temp/ui.log" | cut -c 1-370
test -s "$out/01-agents.png"
test -s "$out/02-agent.png"
