#!/bin/bash
# Installed as adb only in device_gate.py's isolated PATH.
set -euo pipefail

unexpected() {
  echo "Unexpected adb invocation: $*" >> "$TRACE"
  exit 90
}

record() {
  echo "$1" >> "$TRACE"
  if [[ $1 == "$FAULT_STAGE" && $FAULT == command-error ]]; then exit 1; fi
}

instrument() {
  # Verify each suite's flags including the seed/verify boundary. Don't
  # constrain the order in which am receives the instrumentation extras.
  local -A extra=()
  local suite
  while [[ $1 == -e ]]; do
    extra[$2]=$3
    shift 3
  done
  [[ $* == dev.heeler.test/dev.heeler.DeviceChecks ]] || unexpected "$@"
  case "${extra[direct]} ${extra[pages]} ${extra[ime]} ${extra[appearance]} ${extra[extensions]} ${extra[cold]:-none}" in
    '1 0 0 1 1 none') suite=direct ;;
    '0 1 0 0 0 seed') suite=pages ;;
    '0 0 1 0 0 verify') suite=full ;;
    *) unexpected "${extra[@]}" ;;
  esac
  record "$suite"
  echo "$suite" > "$HOME/current"
  cat "$HOME/$suite.log"
  if [[ $suite == "$FAULT_STAGE" && $FAULT == adb-error ]]; then exit 17; fi
}

case "$*" in
  start-server|wait-for-device|install\ *|'shell input '*|'shell wm '*|'shell settings '*|\
  'shell cmd '*|'shell dumpsys webviewupdate'|'shell getprop ro.build.fingerprint') : ;;
  'shell getprop sys.boot_completed') echo 1 ;;
  'shell service check '*) echo "$4: found" ;;
  'shell am instrument -w -r '*) shift 5; instrument "$@" ;;
  'shell am force-stop dev.heeler') record force-stop ;;
  'shell if pidof dev.heeler; then exit 1; fi') record pid-check ;;
  'shell run-as dev.heeler ls files')
    suite=$(<"$HOME/current")
    if [[ $suite == "$FAULT_STAGE" && $FAULT == list-error ]]; then exit 16; fi
    cat "$HOME/$suite.files"
    ;;
  'exec-out run-as dev.heeler cat files/'*.png) printf 'stub png' ;;
  *) unexpected "$@" ;;
esac
