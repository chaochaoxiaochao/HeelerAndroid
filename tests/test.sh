#!/bin/bash
set -eu
cd "$(dirname "$0")"/..
d=$(mktemp -d "$PWD/fixture.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
printf '%s\n' "ListenAddress 127.0.0.1" "Port $port" "PidFile $d/pid" "HostKey $d/key" "AuthorizedKeysFile $d/authorized_keys" "AllowUsers $(id -un)" "PasswordAuthentication no" "KbdInteractiveAuthentication no" "UsePAM no" "StrictModes yes" "AllowStreamLocalForwarding yes" > "$d/config"
/usr/sbin/sshd -D -e -f "$d/config" &
server=$!
python3 - "$d" <<'PY' &
import socket,sys,json
s=socket.socket(socket.AF_UNIX)
s.bind(sys.argv[1]+"/herdr.sock")
s.listen()
c,_=s.accept()
req=json.loads(c.makefile().readline())
assert req["method"]=="session.snapshot"
c.sendall((json.dumps({"id":req["id"],"result":{"snapshot":{"agents":[]}}})+"\n").encode())
PY
fake=$!
trap 'kill "$server" "$fake" 2>/dev/null || true; python3 -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$d"' EXIT
source tests/kotlin-env.sh
compile_jvm "$d" "libs/*:$JSON_JAR" src/dev/heeler/Remote.kt src/dev/heeler/Jump.kt tests/Smoke.java
timeout 40 java -ea -cp "$d:libs/*:$JSON_JAR:$KOTLIN_STDLIB" dev.heeler.Smoke "$d" "$port"
