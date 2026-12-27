#!/usr/bin/env bash
set -euo pipefail

DEST="org.dynamicisland.Control"
OBJECT="/org/dynamicisland/Control"
IFACE="org.dynamicisland.Control"

usage() {
  echo "Usage: islandctl.sh state | timer start <min> | timer stop | signal <json> | gesture <json> | reset" >&2
}

call() {
  local method="$1"
  shift
  gdbus call --session --dest "$DEST" --object-path "$OBJECT" --method "$IFACE.$method" "$@"
}

gvariant_string() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\'/\\\'}"
  printf "'%s'" "$value"
}

if [[ $# -lt 1 ]]; then
  usage
  exit 2
fi

cmd="$1"
shift

case "$cmd" in
  state)
    call GetState
    ;;
  timer)
    if [[ $# -lt 1 ]]; then
      usage
      exit 2
    fi
    case "$1" in
      start)
        if [[ $# -ne 2 ]]; then
          usage
          exit 2
        fi
        call StartTimer "$2"
        ;;
      stop)
        call StopTimer
        ;;
      *)
        usage
        exit 2
        ;;
    esac
    ;;
  signal)
    if [[ $# -ne 1 ]]; then
      usage
      exit 2
    fi
    call EmitSignal "$(gvariant_string "$1")"
    ;;
  gesture)
    if [[ $# -ne 1 ]]; then
      usage
      exit 2
    fi
    call SendGesture "$(gvariant_string "$1")"
    ;;
  reset)
    call Reset
    ;;
  *)
    usage
    exit 2
    ;;
esac
