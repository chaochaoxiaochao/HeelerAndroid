#!/usr/bin/env bash
# Four real JSch connections to one disposable loopback sshd. Never reuse a
# host key, authorized_keys, user tmux socket, transcript, or installed agent.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../../.."
apk="${1:-build/outputs/apk/debug/HeelerAndroid-debug.apk}"
[[ "$PWD" =~ ^/[a-zA-Z0-9_./-]+$ && ${#PWD} -le 60 ]] || { echo "Use a short project path without spaces"; exit 2; }
d=$(mktemp -d "$PWD/fixture.XXXXXX")
cleanup() {
  if [[ -n "${server:-}" ]];then kill "$server" 2>/dev/null || :; wait "$server" 2>/dev/null || :;fi
  if [[ -S "$d/tmux-$(id -u)/default" ]];then tmux -S "$d/tmux-$(id -u)/default" -N kill-server 2>/dev/null || :;fi
  python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
mkdir "$d/bin" "$d/classes"
unzip -qo "$apk" assets/remote.js assets/history.js -d "$d"
cmp "$d/assets/history.js" assets/history.js
cmp "$d/assets/remote.js" assets/remote.js
cat > "$d/bin/claude" <<'CLI'
#!/bin/sh
echo "$*" >> "$HOME/started"
exec /bin/cat
CLI
chmod +x "$d/bin/claude"
printf '#!/bin/sh\nexec "%s" -f /dev/null "$@"\n' "$(command -v tmux)" > "$d/bin/tmux"
chmod +x "$d/bin/tmux"
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/host"
pin=$(ssh-keygen -lf "$d/host.pub"|awk '{print $2}')
cat > "$d/sshd.conf" <<CONF
ListenAddress 127.0.0.1
Port $port
PidFile $d/pid
HostKey $d/host
AuthorizedKeysFile $d/authorized_keys
AllowUsers $(id -un)
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitTTY no
DisableForwarding yes
UsePAM no
StrictModes yes
SetEnv HOME=$d PATH=$d/bin:/usr/bin:/bin TMUX_TMPDIR=$d LC_ALL=C.UTF-8
CONF
source tests/kotlin-env.sh
classpath="$d/classes:libs/*:${JSON_JAR:-build/host/json-20250517.jar}:$KOTLIN_STDLIB"
compile_jvm "$d/classes" "$classpath" src/dev/heeler/Remote.kt "$here/ResumeBridge.java"
/usr/sbin/sshd -D -e -f "$d/sshd.conf" 2>"$d/sshd.log" &
server=$!
timeout 60 node "$here/exercise.cjs" "$d" "$port" "$pin" "$classpath"
