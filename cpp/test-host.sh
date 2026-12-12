#!/usr/bin/env bash
# Linux x86_64 with JDK 21 and Kotlin. KOTLIN_LIB should name the directory
# containing kotlin-compiler(-embeddable), kotlin-stdlib and compiler dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${KOTLIN_LIB:?Set KOTLIN_LIB to the Kotlin or Gradle lib directory}"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
stdlib=$(find "$KOTLIN_LIB" -maxdepth 1 -type f -name 'kotlin-stdlib*.jar' ! -name '*-jdk*' ! -name '*-sources*' ! -name '*-js*' | head -1)
java -version
java -Xmx256m -cp "$KOTLIN_LIB/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
    -no-stdlib -no-reflect -jvm-target 11 -classpath "$stdlib" src/dev/heeler/NativePty.kt -d "$temp"
javac --release 11 -cp "$temp:$stdlib" -d "$temp" tests/device/NativePtyBench.java
run_bench() {
  java -Xms128m -Xmx128m -Djava.library.path=jniLibs/x86_64 "$@" -cp "$temp:$stdlib" dev.heeler.NativePtyBench
}
echo 'OpenJDK on Linux x86_64, default VM flags'
run_bench
echo 'OpenJDK on Linux x86_64, Base64 intrinsics disabled. This is not an Android measurement.'
run_bench -XX:+UnlockDiagnosticVMOptions -XX:-UseBASE64Intrinsics
echo 'Library absent'
java -Xmx128m -Djava.library.path="$temp" -cp "$temp:$stdlib" dev.heeler.NativePtyBench fallback
