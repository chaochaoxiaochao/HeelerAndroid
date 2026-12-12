#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${ANDROID_SERIAL:?Use a clean test AVD with both debug APKs installed}"
[[ "$ANDROID_SERIAL" == emulator-* ]] || exit 2
d=$(mktemp -d "$PWD/fixture.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
cleanup(){
  adb reverse --remove "tcp:$port" || true
  if [ -n "${pid:-}" ]; then kill "$pid" 2>/dev/null || true;fi
  python3 -c 'import sys,shutil;shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
ssh-keygen -q -t ed25519 -N '' -f "$d/host"
fp=$(ssh-keygen -lf "$d/host.pub"|cut -d' ' -f2)
cat >"$d/echo" <<'SH'
#!/bin/sh
printf 'READY\n'
while IFS= read -r line; do
  printf 'ECHO=%s\n' "$line"
  [ "$line" != 'Device-中文-test' ] || break
done
SH
chmod 700 "$d/echo"
printf '%s\n' "ListenAddress 127.0.0.1" "Port $port" "HostKey $d/host" "PidFile $d/pid" "AuthorizedKeysFile $d/allowed" "AllowUsers $(id -un)" "ForceCommand $d/echo" "DisableForwarding yes" "PasswordAuthentication no" "KbdInteractiveAuthentication no" "UsePAM no" > "$d/sshd"
adb reverse "tcp:$port" "tcp:$port"
/usr/sbin/sshd -D -e -f "$d/sshd" 2>"$d/log" &
pid=$!
: > "$d/out"
adb shell am instrument -w -r -e webEcho "${WEB_ECHO:-0}" -e port "$port" -e fingerprint "$fp" -e user "$(id -un)" dev.heeler.test/dev.heeler.DeviceChecks > "$d/out" &
testpid=$!
until grep -q 'Temporary public key ready' "$d/out"; do
  if ! kill -0 "$testpid" 2>/dev/null;then cat "$d/out";exit 1;fi
  sleep 1
done
adb exec-out run-as dev.heeler cat files/test.pub > "$d/allowed"
ssh-keygen -lf "$d/allowed" >/dev/null
adb shell run-as dev.heeler touch files/host-ready
wait "$testpid"
cat "$d/out"
grep -q 'PASS Android SSH PTY' "$d/out"

if [ "${WEB_ECHO:-0}" = 1 ]; then
  grep -q 'PASS Android WebView restored multiline draft' "$d/out"
  out="${OUT:-build/device-checks}"
  mkdir -p "$out"
  adb exec-out run-as dev.heeler cat files/11-ssh-echo.png >"$out/11-ssh-echo.png"
fi
grep -q 'INSTRUMENTATION_CODE: -1' "$d/out"
