#!/usr/bin/env bash
# Shared JVM Kotlin/Java compiler helper for standalone host tests.
KOTLIN_LIB="${KOTLIN_LIB:-$(echo "${GRADLE_USER_HOME:-$HOME/.gradle}"/wrapper/dists/gradle-8.9-bin/*/gradle-8.9/lib)}"
[[ -d "$KOTLIN_LIB" ]] || { echo "Set KOTLIN_LIB to the Kotlin or Gradle lib directory" >&2; return 2 2>/dev/null || exit 2; }
KOTLIN_STDLIB=$(find "$KOTLIN_LIB" -maxdepth 1 -type f -name 'kotlin-stdlib*.jar' ! -name '*-jdk*' ! -name '*-sources*' ! -name '*-js*' | head -1)
export KOTLIN_LIB KOTLIN_STDLIB

# Expand colon-separated classpath entries containing /* (kotlinc does not expand wildcards).
_expand_cp() {
  local raw=$1 out="" item dir jar
  IFS=':' read -ra items <<< "$raw"
  for item in "${items[@]}"; do
    [[ -n "$item" ]] || continue
    if [[ "$item" == *"/*" ]]; then
      dir="${item%/*}"
      for jar in "$dir"/*.jar; do
        [[ -f "$jar" ]] && out="${out:+$out:}$jar"
      done
    else
      out="${out:+$out:}$item"
    fi
  done
  printf '%s' "$out"
}

# compile_jvm <out_dir> <classpath> <source_files...>
compile_jvm() {
  local out=$1 cp f
  cp=$(_expand_cp "$2")
  shift 2
  local kt=() jv=()
  for f in "$@"; do
    case "$f" in
      *.kt) kt+=("$f") ;;
      *.java) jv+=("$f") ;;
    esac
  done
  mkdir -p "$out"
  if (( ${#kt[@]} )); then
    java -Xmx256m -cp "$KOTLIN_LIB/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
      -no-stdlib -no-reflect -jvm-target 11 -classpath "$cp:$KOTLIN_STDLIB" -d "$out" "${kt[@]}"
  fi
  if (( ${#jv[@]} )); then
    javac --release 11 -cp "$out:$cp:$KOTLIN_STDLIB" -d "$out" "${jv[@]}"
  fi
}
