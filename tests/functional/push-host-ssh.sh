#!/usr/bin/env bash
# Linux integration test. All keys, authorization files, sockets, and event
# records are local to this disposable HOME. No app or emulator required.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${KOTLIN_LIB:?Set KOTLIN_LIB to the Kotlin or Gradle lib directory}"
json=${JSON_JAR:-"$PWD/build/host/json-20250517.jar"}
root=${PUSH_TEST_ROOT:-"$PWD/build"}
[[ "$root" =~ ^/[a-zA-Z0-9_./-]+$ && ${#root} -le 53 ]] || {
  echo 'Set PUSH_TEST_ROOT to a short private path, such as "$HOME"' >&2
  exit 2
}
umask 077
sshd=$(command -v sshd)
herdr=$(command -v herdr)
d=$(mktemp -d "$root/push-host.XXXXXX")
cleanup() {
  for pid in "${sshpid:-}" "${herdrpid:-}"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; fi
  done
  python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir "$d"/{bin,classes}
stdlib=$(find "$KOTLIN_LIB" -maxdepth 1 -name 'kotlin-stdlib*.jar' ! -name '*-jdk*' ! -name '*-sources*' ! -name '*-js*' | head -1)
classpath="$d/classes:$stdlib:$json"
for jar in libs/*.jar; do classpath="$classpath:$jar"; done
javac --release 11 -cp "$classpath" -d "$d/classes" src/dev/heeler/Remote.java
java -Xmx256m -cp "$KOTLIN_LIB/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -no-stdlib -no-reflect -jvm-target 11 -classpath "$classpath" -d "$d/test" \
  src/dev/heeler/PushTransport.kt tests/functional/push-host-ssh.kt

ln -s "$herdr" "$d/bin/herdr"
ln -s "$(command -v node)" "$d/runtime"
# Observe the real channel's heartbeat bytes and PID. The Java client sends
# the unmodified production asset. Installation and event hooks have no probe.
cat >"$d/bin/node" <<'NODE'
#!/bin/sh
if [ "$2" = "-e" ] && [ "$5" = "watch" ]; then
  exec "$HOME/runtime" --require "$HOME/observe.cjs" "$@"
fi
exec "$HOME/runtime" "$@"
NODE
chmod 700 "$d/bin/node"
cat >"$d/observe.cjs" <<'NODE'
const fs = require("node:fs");
fs.writeFileSync(process.env.HOME + "/pid.watch", String(process.pid));
process.stdin.on("data", bytes => fs.appendFileSync(process.env.HOME + "/acks", bytes));
NODE

port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
fp=$(ssh-keygen -lf "$d/key.pub" | awk '{print $2}')
cat >"$d/sshd.conf" <<CONF
ListenAddress 127.0.0.1
AddressFamily inet
Port $port
PidFile $d/pid.ssh
HostKey $d/key
AuthorizedKeysFile $d/authorized_keys
AllowUsers $(id -un)
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes yes
DisableForwarding yes
SetEnv HOME=$d PATH=$d/bin:/usr/bin:/bin LC_ALL=C.UTF-8
CONF
# Some CI containers use a PID 1 that never reaps orphans. Reap descendants
# of this test sshd too, so a disconnected exec can be checked by PID.
python3 - "$sshd" "$d/sshd.conf" 2>"$d/sshd.log" <<'PY' &
import ctypes, os, signal, subprocess, sys
if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:  # PR_SET_CHILD_SUBREAPER
    sys.exit("Could not enable test child cleanup")
server = subprocess.Popen([sys.argv[1], "-D", "-e", "-f", sys.argv[2]], stdin=subprocess.DEVNULL)
def stop(*_):
    if server.returncode is None:
        server.terminate()
signal.signal(signal.SIGTERM, stop)
while True:
    try:
        pid, status = os.wait()
    except ChildProcessError:
        break
    if pid == server.pid:
        server.returncode = os.waitstatus_to_exitcode(status)
PY
sshpid=$!
(cd "$d" && exec env -i HOME="$d" USER="$(id -un)" PATH="$d/bin:/usr/bin:/bin" \
  SHELL=/bin/sh TERM=xterm LC_ALL=C.UTF-8 "$herdr" server) >"$d/herdr.log" 2>&1 &
herdrpid=$!
for i in {1..100}; do
  if [[ -s "$d/pid.ssh" && -S "$d/.config/herdr/herdr.sock" ]]; then break; fi
  sleep .05
done
if [[ ! -s "$d/pid.ssh" || ! -S "$d/.config/herdr/herdr.sock" ]]; then
  cat "$d"/{sshd,herdr}.log >&2
  exit 1
fi
timeout 105 java -ea -cp "$d/test:$classpath" dev.heeler.PushHostSsh "$d" "$(id -un)" "$port" "$fp"
