#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${JSON_JAR:?Set external JSON_JAR for desktop JVM}"
d=$(mktemp -d "$PWD/fixture.XXXXXX")
cleanup(){
  if [ -n "${pid:-}" ];then kill "$pid" 2>/dev/null || true;fi
  python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$d"
}
trap cleanup EXIT
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/host"
fp=$(ssh-keygen -lf "$d/host.pub"|cut -d' ' -f2)
cat > "$d/receive" <<'SH'
#!/bin/sh
stty -echo
printf 'PTY ready\n'
while IFS= read -r line; do printf 'ECHO>%s\n' "$line";done
SH
chmod 700 "$d/receive"
printf '%s\n' "ListenAddress 127.0.0.1" "Port $port" "PidFile $d/pid" "HostKey $d/host" "AuthorizedKeysFile $d/authorized_keys" "AllowUsers $(id -un)" "ForceCommand $d/receive" "DisableForwarding yes" "PasswordAuthentication no" "KbdInteractiveAuthentication no" "UsePAM no" > "$d/sshd"
source tests/kotlin-env.sh
compile_jvm "$d" "libs/*:$JSON_JAR" src/dev/heeler/Remote.kt src/dev/heeler/Jump.kt tests/keyfeed/KeyFeed.java
/usr/sbin/sshd -D -e -f "$d/sshd" &
pid=$!
timeout 45 node tests/keyfeed/check.cjs "$d" "$port" "$fp"
