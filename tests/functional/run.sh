#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${JSON_JAR:?Set JSON_JAR to the org.json jar}"
: "${HEELER_IOS:?Set HEELER_IOS to an upstream checkout}"
unset TMUX TMUX_PANE HERDR_SESSION HERDR_SOCKET_PATH HERDR_CONFIG_PATH
if [[ ! "$PWD" =~ ^/[A-Za-z0-9._/-]+$ ]] || ((${#PWD} > 58)); then
  echo "Use a short absolute UTF-8/ASCII test checkout path without spaces for SSH and Unix sockets." >&2
  exit 2
fi
tmux_bin=$(command -v tmux)
herdr_bin=$(command -v herdr)
sshd=$(command -v sshd)
for tool in gcc git node javac java python3 ssh-keygen;do command -v "$tool" >/dev/null;done
node tests/protocol.cjs
bash tests/test.sh
d=$(mktemp -d "$PWD/fixture.XXXXXX")
cleanup(){
  if [[ -n "${sshpid:-}" ]];then kill "$sshpid" 2>/dev/null || :;wait "$sshpid" 2>/dev/null || :;fi
  if [[ -n "${herdrpid:-}" ]];then kill "$herdrpid" 2>/dev/null || :;wait "$herdrpid" 2>/dev/null || :;fi
  HOME="$d" TMUX_TMPDIR="$d" "$tmux_bin" kill-server 2>/dev/null || :
  python3 -c 'import sys,shutil;shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
mkdir "$d/bin" "$d/work space"
ln -s "$tmux_bin" "$d/bin/tmux"
ln -s "$herdr_bin" "$d/bin/herdr"
# A minimal interactive local echo program. No live coding assistant is launched.
gcc -x c -o "$d/bin/codex" - <<'C'
#include <stdio.h>
int main(void){char s[4096];puts("Waiting for input");while(fgets(s,sizeof s,stdin))printf("agent-response=%s",s);}
C
source tests/kotlin-env.sh
compile_jvm "$d" "libs/*:$JSON_JAR" src/dev/heeler/Remote.kt src/dev/heeler/Jump.kt tests/functional/Bridge.java
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
fp=$(ssh-keygen -lf "$d/key.pub" | awk '{print $2}')
binpath="$d/bin:/usr/bin:/bin"
config="$d/sshd.conf"
cat >"$config" <<EOF
ListenAddress 127.0.0.1
Port $port
PidFile $d/pid
HostKey $d/key
AuthorizedKeysFile $d/.ssh/authorized_keys
AllowUsers $(id -un)
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes yes
AllowStreamLocalForwarding yes
Subsystem sftp internal-sftp -d $d
SetEnv HOME=$d PATH=$binpath TMUX_TMPDIR=$d LC_ALL=C.UTF-8
EOF
"$sshd" -D -e -f "$config" 2>"$d/sshd.log" &
sshpid=$!
(
  cd "$d"
  exec env -i PATH="$binpath" HOME="$d" TERM=xterm-256color SHELL=/bin/bash USER="$(id -un)" LC_ALL=C.UTF-8 "$herdr_bin" server
) >"$d/herdr.log" 2>&1 &
herdrpid=$!
for i in $(seq 1 100); do
  if [[ -S "$d/.config/herdr/herdr.sock" && -e "$d/pid" ]]; then break;fi
  sleep .1
done
if [[ ! -S "$d/.config/herdr/herdr.sock" || ! -e "$d/pid" ]];then cat "$d"/{herdr,sshd}.log;exit 1;fi
echo "Backend versions:"
"$tmux_bin" -V
"$herdr_bin" --version
"$sshd" -V 2>&1
git -C "$HEELER_IOS" rev-parse HEAD
export HEELER_IOS JSON_JAR
timeout 100 node tests/functional/flow.cjs "$d" "$port" "$fp"

