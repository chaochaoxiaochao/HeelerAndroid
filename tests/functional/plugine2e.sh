#!/usr/bin/env bash
# Run from a short, trusted checkout. No remote installation or user SSH files.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${JSON_JAR:?Set JSON_JAR to an absolute org.json jar path}"
kit=${HEELER_HOST_KIT:-"$PWD/../Heeler-Host-Kit"}
unset HERDR_SESSION HERDR_SOCKET_PATH HERDR_CONFIG_PATH TMUX TMUX_PANE
umask 077
for tool in node npm javac java gcc python3 ssh-keygen; do command -v "$tool" >/dev/null; done
sshd=$(command -v sshd)
herdr=$(command -v herdr)
root=${PLUGIN_TMPROOT:-"$PWD"}
[[ "$root" =~ ^/[a-zA-Z0-9_./-]+$ && ${#root} -le 52 ]] || {
  echo "Use a short absolute fixture path without whitespace for sshd and sockets" >&2
  exit 2
}
d=$(mktemp -d "$root/fixture.XXXXXX")
cleanup() {
  if [[ -n "${sshpid:-}" ]]; then
    kill "$sshpid" 2>/dev/null || :
    wait "$sshpid" 2>/dev/null || :
  fi
  if [[ -S "$d/.config/herdr/herdr.sock" ]]; then
    env -i PATH="/usr/bin:/bin" HOME="$d" "$herdr" server stop >/dev/null 2>&1 || :
  fi
  python3 -c 'import shutil,sys;shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
mkdir "$d/bin"
for tool in node npm herdr; do ln -s "$(command -v "$tool")" "$d/bin/$tool"; done
cp -R "$kit/plugin" "$d/plugin"
if [[ ! -e "$d/plugin/node_modules" ]]; then
  cp -R "$kit/heeler-pair/node_modules" "$d/plugin/"
fi
# Optional managed-install test. No external Git transport or npm access is allowed.
if [[ -n "${PLUGIN_OFFLINE_CACHE:-}" ]]; then
  test -d "$PLUGIN_OFFLINE_CACHE/_cacache"
  mkdir -p "$d/.npm" "$d/mirror/ZingerLittleBee"
  cp -R "$PLUGIN_OFFLINE_CACHE/_cacache" "$d/.npm/"
  printf 'offline=true\nomit=dev\naudit=false\nfund=false\n' >"$d/.npmrc"
  printf '[url "file://%s/mirror/"]\n  insteadOf = https://github.com/\n[protocol]\n  allow = never\n[protocol "file"]\n  allow = always\n' "$d" >"$d/.gitconfig"
  # Construct the release ref only in the disposable mirror, excluding installed dependencies.
  (
    export HOME="$d" GIT_CONFIG_NOSYSTEM=1 GIT_ALLOW_PROTOCOL=file
    unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_CONFIG_GLOBAL
    r="$d/mirror/ZingerLittleBee/Heeler.git"
    mkdir "$r"
    cp -R "$d/plugin"/{src,helper,herdr-plugin.toml,package.json,package-lock.json} "$r/"
    git -C "$r" init -q -b plugin
    git -C "$r" add .
    git -C "$r" -c user.name=Test -c user.email=test@example.invalid commit -q -m fixture
    ln -s Heeler.git "$d/mirror/ZingerLittleBee/Heeler"
  )
fi
# This process only becomes visible on the isolated PATH during the event test.
gcc -x c -o "$d/echo-agent" - <<'C'
#include <stdio.h>
int main(void) {
  char text[1024];
  puts("Waiting for input");
  while (fgets(text, sizeof text, stdin)) printf("echo=%s", text);
  return 0;
}
C
source tests/kotlin-env.sh
compile_jvm "$d" "libs/*:$JSON_JAR" src/dev/heeler/Remote.kt src/dev/heeler/Jump.kt tests/functional/Bridge.java
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
fp=$(ssh-keygen -lf "$d/key.pub" | awk '{print $2}')
cat >"$d/sshd.conf" <<EOF
ListenAddress 127.0.0.1
AddressFamily inet
Port $port
PidFile $d/pid
HostKey $d/key
AuthorizedKeysFile $d/.ssh/authorized_keys
AllowUsers $(id -un)
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes yes
AllowStreamLocalForwarding yes
SetEnv HOME=$d PATH=$d/bin:/usr/bin:/bin TMUX_TMPDIR=$d LC_ALL=C.UTF-8 GIT_ALLOW_PROTOCOL=file GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 npm_config_offline=true
EOF
"$sshd" -D -e -f "$d/sshd.conf" 2>"$d/sshd.log" &
sshpid=$!
for i in {1..100}; do [[ -e "$d/pid" ]] && break; sleep .05; done
if [[ ! -e "$d/pid" ]]; then cat "$d/sshd.log" >&2; exit 1; fi
"$herdr" --version
"$sshd" -V 2>&1
node --version
export JSON_JAR
TZ=UTC timeout 90 node tests/functional/plugine2e.cjs "$d" "$port" "$fp"
