#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
: "$JSON_JAR"
core=$(command -v herdr-core)
d=$(mktemp -d "$PWD/fixture.XXXXXX")
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
ssh-keygen -q -t ed25519 -N '' -f "$d/key"
fp=$(ssh-keygen -lf "$d/key.pub"|cut -d' ' -f2)
export HOME="$d" XDG_RUNTIME_DIR="$d/run" XDG_STATE_HOME="$d/state" HC_SESSION=heeler-test SHELL=/bin/bash
mkdir "$d/run" "$d/bin"
ln -s /bin/cat "$d/bin/codex"
export PATH="$d/bin:$PATH"
printf '%s\n' "ListenAddress 127.0.0.1" "Port $port" "PidFile $d/pid" "HostKey $d/key" "AuthorizedKeysFile $d/authorized_keys" "AllowUsers $(id -un)" "PasswordAuthentication no" "KbdInteractiveAuthentication no" "UsePAM no" "StrictModes yes" "AllowStreamLocalForwarding yes" "SetEnv XDG_RUNTIME_DIR=$d/run XDG_STATE_HOME=$d/state PATH=$(dirname "$core"):/usr/bin:/bin" > "$d/config"
/usr/sbin/sshd -D -e -f "$d/config" &
server=$!
trap '"$core" server stop >/dev/null || true; kill "$server" 2>/dev/null || true; python3 -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$d"' EXIT
"$core" server start
source tests/kotlin-env.sh
compile_jvm "$d" "libs/*:$JSON_JAR" src/dev/heeler/Remote.kt src/dev/heeler/Jump.kt tests/core/CoreTest.java
mkfifo "$d/requests"
timeout 45 java -ea -cp "$d:libs/*:$JSON_JAR:$KOTLIN_STDLIB" dev.heeler.CoreTest "$d" "$port" "$fp" <"$d/requests" | CORE_E2E=1 timeout 40 node tests/core/test.cjs 3>"$d/requests"

