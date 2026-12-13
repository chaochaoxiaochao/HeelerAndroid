#!/usr/bin/env bash
# Disposable GitHub-hosted emulator only. Nothing in the server home is archived.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && "${RUNNER_ENVIRONMENT:-}" = github-hosted && "$ANDROID_SERIAL" = emulator-5554 ]]
umask 077
d=$(mktemp -d "$HOME/hpush.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
cleanup() {
  adb reverse --remove "tcp:$port" >/dev/null 2>&1 || :
  for pid in "${ptypid:-}" "${omppid:-}" "${clipid:-}" "${keypid:-}" "${sshpid:-}" "${herdrpid:-}"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; fi
  done
  if [[ -d "$d/mobile" ]]; then TMUX_TMPDIR="$d/mobile" tmux -N kill-server 2>/dev/null || :; fi
  python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
mkdir "$d/bin"
ln -s "$(command -v node)" "$d/bin/node"
curl -fsSL --retry 3 --max-time 90 https://github.com/herdrdev/herdr/releases/download/v0.9.5/herdr-linux-x86_64 -o "$d/bin/herdr"
echo "14d9e8bc8b4a9e0118d77c32266f76d461f09b40342eb23752960bd89f59929d  $d/bin/herdr" | sha256sum -c -
chmod +x "$d/bin/herdr"
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
fp=$(ssh-keygen -lf "$d/key.pub" | awk '{print $2}')
cat > "$d/sshd.conf" <<CONF
ListenAddress 127.0.0.1
AddressFamily inet
Port $port
PidFile $d/pid
HostKey $d/key
AuthorizedKeysFile $d/authorized_keys
AllowUsers $(id -un)
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes yes
AllowStreamLocalForwarding yes
SetEnv HOME=$d PATH=$d/bin:/usr/bin:/bin TMUX_TMPDIR=$d/mobile LC_ALL=C.UTF-8
CONF
/usr/sbin/sshd -D -e -f "$d/sshd.conf" 2>"$d/log" &
sshpid=$!
(cd "$d";exec env -i HOME="$d" PATH="$d/bin:/usr/bin:/bin" TERM=xterm-256color USER="$(id -un)" SHELL=/bin/bash LC_ALL=C.UTF-8 "$d/bin/herdr" server) >/dev/null 2>&1 &
herdrpid=$!
for step in {1..100};do
  if [[ -s "$d/pid" && -S "$d/.config/herdr/herdr.sock" ]];then break;fi
  sleep .1
done
[[ -s "$d/pid" && -S "$d/.config/herdr/herdr.sock" ]]
idle=${TEST_PUSH_IDLE:-0}
if [[ $idle != 1 ]]; then
  adb reverse "tcp:$port" "tcp:$port"
  curl -fsSL --retry 3 --max-time 100 'https://registry.npmjs.org/@opencode/cli-linux-x64/-/cli-linux-x64-2.5.1.tgz' -o "$d/open.tgz"
  [[ "$(openssl dgst -sha512 -binary "$d/open.tgz" | openssl base64 -A)" = 'U0NG5ofVscMnoZoDas9NUfZ+6dDc26Tm1yhBBpcR2LioteLzy4dyKjxYVFTFjS0UinqiKLn0iJfbDzG4XUONjg==' ]]
  tar -xzf "$d/open.tgz" -C "$d" package/bin/opencode
  bash ci/omp-fixture/install.sh "$d/omp"
  OPENCODE_BIN="$d/package/bin/opencode" HEELER_IOS="$PWD/fixture-helper" node tests/functional/opencode.cjs --android-ci "$d" &
  clipid=$!
  for step in {1..100};do
    if [[ -d "$d/mobile" ]];then break;fi
    sleep .1
  done
  [[ -d "$d/mobile" ]]
  PATH="$d/omp/runtime/bin:$PATH" OMP_CLI="$d/omp/package/dist/cli.js" HEELER_IOS="$PWD/fixture-helper" node tests/functional/omp.cjs --android-ci "$d" &
  omppid=$!
  HEELER_IOS="$PWD/fixture-helper" node tests/functional/droid-devin-pty.cjs --android-ci "$d" &
  ptypid=$!
fi
(
  for i in {1..180}; do
    if adb exec-out run-as dev.heeler cat files/push.pub >"$d/pub" 2>/dev/null &&
        grep -Exq 'ssh-ed25519 [a-zA-Z0-9+/=]+ Heeler-Android' "$d/pub"; then
      mv "$d/pub" "$d/authorized_keys"
      adb shell run-as dev.heeler touch files/push.ready
      exit 0
    fi
    sleep .5
  done
  exit 1
) &
keypid=$!
adb shell am instrument -w -r -e direct 1 -e prepareIdle "$idle" -e pushPort "$port" -e pushUser "$(id -un)" -e pushPin "$fp" \
  dev.heeler.test/dev.heeler.DeviceChecks | tr -d '\r' | tee "$OUT/push.log"
grep -Fxq 'INSTRUMENTATION_CODE: -1' "$OUT/push.log"
if grep -Fq 'FAIL ' "$OUT/push.log"; then exit 1; fi
if [[ $idle = 1 ]]; then
  grep -Fq 'PASS Subscription ready for cold start' "$OUT/push.log"
  bash ci/push-idle.sh "$d" | tee "$OUT/idle.log"
  exit 0
fi
grep -Fq 'PASS Remote notification reopened app' "$OUT/push.log"
grep -Fq 'PASS Android and SSH OpenCode write-reject' "$OUT/push.log"
grep -Fq 'PASS Android and SSH OMP write-deny' "$OUT/push.log"
grep -Fq 'PASS Android and SSH droid-create-esc checked against PTY recorder only' "$OUT/push.log"
wait "$clipid"
clipid=
wait "$omppid"
omppid=
wait "$ptypid"
ptypid=
