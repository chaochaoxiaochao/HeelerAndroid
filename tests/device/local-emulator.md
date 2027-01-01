# Local Android 15 Emulator QA Workflow

Standard local loop for evaluating bugs, checking iOS parity, and verifying UI/SSH/Herdr changes on this workstation before shipping an APK.

---

## 1. Evaluate Against Upstream iOS (Before Editing)

Pinned upstream reference: `ZingerLittleBee/Heeler` @ `f9e383386fcfe94de1288caad96f97a770f0655e`.

```bash
# Find upstream Swift files for a feature
gh api 'repos/ZingerLittleBee/Heeler/git/trees/f9e383386fcfe94de1288caad96f97a770f0655e?recursive=1' \
  --jq '.tree[].path' | grep -i '<keyword>'

# Read a specific Swift file
gh api 'repos/ZingerLittleBee/Heeler/contents/<path>?ref=f9e383386fcfe94de1288caad96f97a770f0655e' \
  --jq '.content' | base64 -d
```

**Done when**: you have compared the actual iOS view/model against Android's code and listed any intentional platform differences before writing code.

---

## 2. Start the Local Android 15 Emulator (`heeler-local`)

AVD `heeler-local` (Pixel 6, `system-images;android-35;google_apis;x86_64`, KVM hardware acceleration) is already created. Always pass `-s emulator-5554` to `adb` so USB devices are untouched.

```bash
export DISPLAY=:0 ANDROID_HOME=~/Android/Sdk PATH="$HOME/Android/Sdk/emulator:$HOME/Android/Sdk/platform-tools:$PATH"

# Check if already running; start if absent
adb devices -l | grep -q 'emulator-5554' || {
  mkdir -p build/local-emulator
  emulator -avd heeler-local -port 5554 -no-audio -no-boot-anim -gpu auto -accel on \
    > build/local-emulator/emulator.log 2>&1 &
  until [ "$(adb -s emulator-5554 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
  adb -s emulator-5554 shell settings put secure show_ime_with_hard_keyboard 1
  adb -s emulator-5554 shell cmd uimode night yes
  adb -s emulator-5554 shell input keyevent KEYCODE_WAKEUP
  adb -s emulator-5554 shell wm dismiss-keyguard
}
```

**Done when**: `adb -s emulator-5554 shell getprop sys.boot_completed` returns `1`.

---

## 3. Build & Install the Fixed-Signature APK

`local.properties` (gitignored) configures both `signingConfigs.debug` and `signingConfigs.release` with `~/.android/heeler-signing.jks` (`CN=Heeler Android, O=Heeler, C=CN`, SHA-256 `2044b6f1...`) so every local debug or release build upgrades in-place without losing app state or SSH keys.

```bash
export JAVA_HOME=~/software/android-studio/jbr ANDROID_HOME=~/Android/Sdk PATH="$HOME/Android/Sdk/platform-tools:$PATH"

# Debug APK (for emulator QA / androidTest) or Release APK (for daily phone install: ./gradlew assembleRelease -q)
./gradlew assembleDebug assembleDebugAndroidTest -q
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --print-certs build/outputs/apk/debug/HeelerAndroid-debug.apk | head -n 2
adb -s emulator-5554 install --no-streaming -r build/outputs/apk/debug/HeelerAndroid-debug.apk
adb -s emulator-5554 shell am force-stop dev.heeler
adb -s emulator-5554 shell am start -n dev.heeler/.Main
```

> If `emulator-5554` holds an APK signed by a different keystore, run `adb -s emulator-5554 uninstall dev.heeler` once before installing.

**Done when**: `apksigner` prints `CN=Heeler Android` and `adb install` prints `Success`.

---

## 4. Connect Real Local SSH + Real Herdr (Isolated `sshd`)

Use a temporary `sshd` under `/tmp/heeler-emu-ssh/` with `adb reverse` so the emulator talks to the real `herdr server` and SFTP on this workstation without touching `~/.ssh/authorized_keys`.

1. **Read the emulator app's Ed25519 public key**: open `设置 → SSH 身份` inside Heeler (or copy from screenshot).
2. **Start isolated `sshd` on `127.0.0.1:22222`** (includes `internal-sftp` for real attachment uploads):

```bash
set -euo pipefail
d=/tmp/heeler-emu-ssh
mkdir -p "$d" && chmod 700 "$d"
cat > "$d/authorized_keys" <<'EOF'
<paste ssh-ed25519 ... Heeler-Android public key here>
EOF
chmod 600 "$d/authorized_keys"
[ -f "$d/host_key" ] || ssh-keygen -q -t ed25519 -N '' -f "$d/host_key"
cat > "$d/sshd_config" <<EOF
ListenAddress 127.0.0.1
Port 22222
HostKey $d/host_key
PidFile $d/sshd.pid
AuthorizedKeysFile $d/authorized_keys
AllowUsers $(id -un)
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes no
Subsystem sftp internal-sftp
EOF
/usr/sbin/sshd -D -e -f "$d/sshd_config" > "$d/sshd.log" 2>&1 &
adb -s emulator-5554 reverse tcp:22222 tcp:22222
```

3. **Add host in Heeler**: `添加主机` → `127.0.0.1`, port `22222`, user `maxiaochao` → trust the host fingerprint matching `ssh-keygen -lf /tmp/heeler-emu-ssh/host_key.pub`.
4. **Push sample media** (only needed for attachment/Photo Picker tests):

```bash
adb -s emulator-5554 push <sample.png> /sdcard/Pictures/heeler_test_photo.png
adb -s emulator-5554 shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Pictures/heeler_test_photo.png >/dev/null
```

**Done when**: `主机` shows `LocalHost` online with `Herdr TUI` badge and `Agent` lists live host panes.

---

## 5. Interactive Verification Matrix

Capture every verified state to `build/local-emulator/shots/` and visually inspect the PNGs:

```bash
mkdir -p build/local-emulator/shots
adb -s emulator-5554 exec-out screencap -p > build/local-emulator/shots/<name>.png
```

Run every row that overlaps your change:

| Area | How to Exercise on `emulator-5554` | Pass Criterion |
|---|---|---|
| **Status rings & animations** | Capture 2 frames ~400 ms apart on `Agent` list | Both `working` and `running` agents show a rotating 72% yellow arc; `done` (green), `blocked` (red), `idle` (gray) stay full rings |
| **Terminal long-press selection** | `adb -s emulator-5554 shell input swipe x y x y 800` on terminal text, then check `adb -s emulator-5554 shell dumpsys input_method \| grep mInputShown` | Word highlighted, `复制 / 全选` popup shown, `mInputShown=false` (no keyboard popup) |
| **History swipe scroll** | `input swipe 540 500 540 1500 350` (older) and `540 1500 540 500 350` (newer) in both real `herdr` Pi TUI and Chat view | Viewport scrolls smoothly in the expected direction; no stuck scroll or accidental input |
| **Right jump tab (`#termFloat .jumpTab`)** | Tap `^` / `v` in real `herdr` Pi TUI; drag using `input motionevent DOWN -> sleep 0.6 -> MOVE -> UP`; force-stop and reopen | `^` stops on previous user message (not top banner); `v` returns to live and hides; drag docks without firing a jump, avoids `<` drawer, and persists across restart |
| **Focus clears `done`** | Inspect `herdr agent list` before and after tapping a green `done` agent, then return to list and wait 6 s | `herdr` status transitions `done -> idle` immediately, detail bar + active switcher dot + list row turn gray, and stays `idle` after next poll |
| **Composer `+` menu & SFTP** | Open composer → tap `+` → test `拍照`, `从相册选择` (Android 15 Photo Picker), `上传文件`, `常用片段`, `Skills`, `控制键`; tap thumbnail pill for preview; remove pill | Real files upload to `~/.heeler-uploads/`, thumbnail + dimensions + HD preview sheet render cleanly, cancel leaves no error/orphan file; delete test uploads from `~/.heeler-uploads/` |
| **Agent list fields** | `设置 → Agent 列表字段 → <host>`: add/reorder/move-across/dim/remove chips on Rows 1–3 (left & right), adjust `条目间距`, test custom `$field`, return to `Agent` list | Top live preview and real `Agent` list update immediately; no horizontal overflow (`scrollWidth === clientWidth`) |

> Safety rule: perform terminal attach, scroll, and composer checks on an **idle** pane (never send prompts into the user's active working panes).

---

## 6. Bot and Update Suites

Both run by themselves on `emulator-5554`, start it when needed, bring their own `sshd`, service and data, and remove them again. They write screenshots to `build/ui-review/` and their cases to the path in `RESULT`.

```bash
bash tests/device/bot-e2e.sh      # real APK, SSH, service, Herdr and Pi; scripted models
bash tests/device/update-e2e.sh   # a fake GitHub Release, real packages, the real installer
node tests/device/film.mjs        # films and stills of the face, progress and cards, in dark, light and small
```

The Bot suite needs a pi-toolkit checkout: `PI_BOT_DIR` names its `packages/pi-bot`, by default `../pi-toolkit-bot/packages/pi-bot`. Their `sshd` sets another `HOME`, and they refuse to go on when that does not work: otherwise the app would reach your own Bot. Use one `adb` for everything; a client and a server of different versions lose the serial in `adb forward`. The emulator cannot show what a vendor such as Xiaomi adds to the installer.

---

## 7. Automated Regression Gate

Run affected Playwright suites against local Chrome before reporting done:

```bash
CHROMIUM=/usr/bin/google-chrome
for t in \
  tests/host-plugin-ui.cjs \
  tests/pages/attach034.cjs \
  tests/pages/settings024.cjs \
  tests/pages/settings029.cjs \
  tests/pages/layout030.cjs \
  tests/pages/home030.cjs \
  tests/pages/workspaces031.cjs \
  tests/pages/notification-open.cjs \
  tests/pages/stop029.cjs \
  tests/pages/terminal030.cjs \
  tests/pages/gestures.cjs; do
  CHROMIUM="$CHROMIUM" node "$t" >/dev/null && echo "ok $t" || { echo "FAIL $t"; exit 1; }
done
```

For full standalone page regression (excluding `catalog030`, `reference025`, `screens032`, `approval-corpus` which require an external `upstream` checkout):

```bash
CHROMIUM=/usr/bin/google-chrome
for f in tests/pages/*.cjs; do
  case "$(basename "$f")" in
    capture.cjs|click-video.cjs|compare024.cjs|catalog030.cjs|reference025.cjs|screens032.cjs|approval-corpus.cjs|approval-vectors.cjs) continue;;
  esac
  CHROMIUM="$CHROMIUM" node "$f" >/dev/null && echo "ok $(basename "$f")" || { echo "FAIL $(basename "$f")"; exit 1; }
done
```

**Final report must include**: exact commands run and outcomes, links to captured emulator screenshots, the rebuilt APK path (`build/outputs/apk/debug/HeelerAndroid-debug.apk`), and any skipped checks (such as `tests/device/run.sh`).
