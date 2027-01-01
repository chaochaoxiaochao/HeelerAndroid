#!/usr/bin/env bash
# What is told, when and by whom: JVM tests of NoticeRules, without Android.
set -euo pipefail
cd "$(dirname "$0")/../.."
KOTLIN_LIB="${KOTLIN_LIB:-$(echo "${GRADLE_USER_HOME:-$HOME/.gradle}"/wrapper/dists/gradle-8.9-bin/*/gradle-8.9/lib)}"
[[ -d "$KOTLIN_LIB" ]] || { echo "Set KOTLIN_LIB to the Kotlin or Gradle lib directory" >&2; exit 2; }
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
stdlib=$(find "$KOTLIN_LIB" -maxdepth 1 -name 'kotlin-stdlib*.jar' ! -name '*-jdk*' ! -name '*-sources*' ! -name '*-js*' | head -1)
java -Xmx256m -cp "$KOTLIN_LIB/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -no-stdlib -no-reflect -jvm-target 11 -classpath "$stdlib" -d "$d" \
  src/dev/heeler/NoticeRules.kt tests/functional/notice-rules-test.kt
java -ea -cp "$d:$stdlib" dev.heeler.NoticeRulesTest
