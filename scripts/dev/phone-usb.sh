#!/usr/bin/env bash
# The phone UI of a test instance on a real Android phone over USB, without the relay: the phone's
# browser opens the dev page from this Mac (Vite) and talks to the test daemon directly, both
# through `adb reverse`, so the phone's 127.0.0.1 is this Mac. The page URL carries the daemon's
# token; it goes to the phone with `adb shell am start` and is never printed.
#
#   scripts/dev/phone-usb.sh start [home]   # default home /tmp/na-testapp (the test app's daemon)
#   scripts/dev/phone-usb.sh stop  [home]
#
# Needs: the phone on USB with USB debugging allowed. Vite runs on :1420, the one dev origin every
# debug daemon accepts (server.rs), so it works for the test app's service too. Not the real path:
# no relay, no end-to-end encryption, no push. For those, deploy and use the real remote.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HOME_DIR="${2:-/tmp/na-testapp}"
PORT=1420
ADB="${ADB:-/opt/homebrew/share/android-commandlinetools/platform-tools/adb}"
[ -x "$ADB" ] || ADB="$(command -v adb || true)"
STATE="$HOME_DIR/phone-usb.json"

say() { echo "phone-usb: $*"; }
die() { echo "phone-usb: $*" >&2; exit 1; }
json() { python3 -I -c "import json,sys;print(json.load(open(sys.argv[1])).get(sys.argv[2],''))" "$1" "$2"; }
up() { curl -fsS -o /dev/null "http://127.0.0.1:$PORT/dev.html"; }

case "$HOME_DIR" in /tmp/*|/private/tmp/*) ;; *) die "home must be under /tmp, not $HOME_DIR" ;; esac
[ -n "$ADB" ] || die "adb not found"

start() {
  [ -f "$HOME_DIR/daemon.json" ] || die "no daemon in $HOME_DIR (start the test instance first)"
  local n
  n="$("$ADB" devices | awk 'NR>1 && $2=="device"' | wc -l | tr -d ' ')"
  [ "$n" = "1" ] || die "need exactly one phone with USB debugging allowed ($n found; check the phone for the prompt)"

  if up; then
    say "vite already on :$PORT"
  else
    (cd "$ROOT/apps/desktop" && node_modules/.bin/vite --port "$PORT" --strictPort --host 127.0.0.1 </dev/null \
      >"$HOME_DIR/phone-vite.log" 2>&1 & echo $! >"$HOME_DIR/phone-vite.pid")
    for _ in $(seq 1 50); do up && break; sleep 0.2; done
    up || die "vite did not come up; see $HOME_DIR/phone-vite.log"
    say "vite started on :$PORT (pid $(cat "$HOME_DIR/phone-vite.pid"))"
  fi

  local dport token
  dport="$(json "$HOME_DIR/daemon.json" port)"
  token="$(json "$HOME_DIR/daemon.json" token)"
  "$ADB" reverse "tcp:$PORT" "tcp:$PORT" >/dev/null
  "$ADB" reverse "tcp:$dport" "tcp:$dport" >/dev/null
  printf '{"vite": %s, "daemon": %s}\n' "$PORT" "$dport" >"$STATE"
  "$ADB" shell am start -a android.intent.action.VIEW \
    -d "'http://127.0.0.1:$PORT/dev.html#port=$dport&token=$token'" >/dev/null
  say "opened on the phone (vite :$PORT, daemon :$dport via adb reverse)"
}

stop() {
  if [ -f "$STATE" ]; then
    "$ADB" reverse --remove "tcp:$(json "$STATE" vite)" 2>/dev/null || true
    "$ADB" reverse --remove "tcp:$(json "$STATE" daemon)" 2>/dev/null || true
    rm -f "$STATE"
  fi
  if [ -f "$HOME_DIR/phone-vite.pid" ]; then
    local pid
    pid="$(cat "$HOME_DIR/phone-vite.pid")"
    if ps -o command= -p "$pid" 2>/dev/null | grep -q "vite --port $PORT"; then kill "$pid" && say "vite $pid stopped"; fi
    rm -f "$HOME_DIR/phone-vite.pid"
  fi
  say "stopped"
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  *) die "usage: $0 start|stop [home]" ;;
esac
