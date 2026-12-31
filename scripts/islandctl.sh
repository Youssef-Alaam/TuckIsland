#!/usr/bin/env bash
set -euo pipefail

DEST="org.tuckisland.Control"
OBJECT="/org/tuckisland/Control"
IFACE="org.tuckisland.Control"

usage() {
  echo "Usage: islandctl.sh state | hover enter|leave | open PAGE | go PAGE | swipe left|right | floor time|actions | skip SECONDS | pin add|remove|move ID [INDEX] | drag [ID] | timer start <min> | timer stop | tuck ANIMATION | signal <json> | gesture <json> | reset" >&2
  echo "PAGE is calendar, apps, home, media, notifications, utility or settings" >&2
  echo "ANIMATION is sleep, listen, read, dance, smile, wink, knock, sneak, popper, sparkler, firework or auto" >&2
  echo "state reports the current face, activity flags, timer and counts without private content" >&2
}

PAGE_NAMES='^(calendar|apps|home|media|notifications|utility|settings)$'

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
  pin)
    [[ $# -ge 2 && "$1" =~ ^(add|remove|move)$ ]] || { usage; exit 2; }
    call Pin "$1" "$(gvariant_string "$2")" "${3:-0}"
    ;;
  drag)
    call Pin preview "$(gvariant_string "${1:-}")" 0
    ;;
  hover)
    [[ $# -eq 1 && "$1" =~ ^(enter|leave)$ ]] || { usage; exit 2; }
    call SendGesture "$(gvariant_string "{\"tag\":\"$1\"}")"
    ;;
  open)
    [[ $# -eq 1 && "$1" =~ $PAGE_NAMES ]] || { usage; exit 2; }
    call SendGesture "$(gvariant_string "{\"tag\":\"open\",\"kind\":\"$1\"}")"
    ;;
  go)
    [[ $# -eq 1 && "$1" =~ $PAGE_NAMES ]] || { usage; exit 2; }
    call SendGesture "$(gvariant_string "{\"tag\":\"go\",\"page\":\"$1\"}")"
    ;;
  floor)
    [[ $# -eq 1 && "$1" =~ ^(time|actions)$ ]] || { usage; exit 2; }
    FLOOR=0
    [[ "$1" == actions ]] && FLOOR=1
    call SendGesture "$(gvariant_string "{\"tag\":\"floor\",\"floor\":$FLOOR}")"
    ;;
  skip)
    [[ $# -eq 1 && "$1" =~ ^-?[1-9][0-9]*$ ]] || { usage; exit 2; }
    call SendGesture "$(gvariant_string "{\"tag\":\"skip\",\"seconds\":$1}")"
    ;;
  swipe)
    [[ $# -eq 1 && "$1" =~ ^(left|right)$ ]] || { usage; exit 2; }
    STEP=1
    [[ "$1" == left ]] && STEP=-1
    call SendGesture "$(gvariant_string "{\"tag\":\"swipe\",\"step\":$STEP}")"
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
  tuck)
    [[ $# -eq 1 && "$1" =~ ^(sleep|listen|read|dance|smile|wink|knock|sneak|popper|sparkler|firework|auto)$ ]] || { usage; exit 2; }
    call SetTuck "$1"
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
