#!/usr/bin/env bash
# A second, real NeuralAgent next to the installed one: "NeuralAgent Test" (identifier
# dev.neuralhub.neuralagent.test), its own home under /tmp, its own service and agents. It leaves
# the installed app, its service, LaunchAgents, hotkey and updates alone (guards in
# apps/desktop/src-tauri/src/test_instance.rs; audit in research-local/round-2026-12-10/T-audit.md).
#
#   scripts/dev/test-app.sh build    debug bundle + service snapshot (shared target/, ~2-10 min)
#   scripts/dev/test-app.sh start    open it (clean environment, dictation off)
#   scripts/dev/test-app.sh stop     end only what it started: window, host, service (by pid)
#   scripts/dev/test-app.sh status
#
# NA_TESTAPP_HOME (default /tmp/na-testapp, must be under /tmp). NA_TESTAPP_RELAY: the relay its
# service may sign in to (default: none, so remote sign-in cannot add a device to the account).
# NEURALAGENT_GLASS=1: start with the system's glass, off by default (src/glass.rs).
# NA_TESTAPP_NEVER: more pids that must never be signalled (space separated).
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd -P)"
TEST_ID="dev.neuralhub.neuralagent.test"
PRODUCT="NeuralAgent Test"
WORK="$REPO/target/na-testapp"
BUNDLE="$REPO/target/debug/bundle/macos/$PRODUCT.app"
# Outside ~/Documents: macOS asks "NeuralAgent Test wants to access Documents" when the host starts
# a binary in there, and after each rebuild (ad-hoc signature) it asks again; unanswered, the
# service hangs in dyld's open() and never comes up (seen 2026-12-11).
DAEMON="$HOME/Library/Caches/$TEST_ID/neuralagentd"
TEST_HOME="${NA_TESTAPP_HOME:-/tmp/na-testapp}"
REAL_HOME="$HOME/Library/Application Support/dev.neuralhub.neuralagent"
RELAY="${NA_TESTAPP_RELAY:-http://127.0.0.1:9}"
# The installed service and processes that ran next to this script when it was written.
NEVER=(348 68771 68785 14087 92860 92866 ${NA_TESTAPP_NEVER:-})

die() { echo "test-app: $*" >&2; exit 1; }
say() { echo "test-app: $*"; }

[ "$(uname)" = Darwin ] || die "macOS only"

# The home: under /tmp, never the installed app's data dir (the app refuses that too).
case "$TEST_HOME" in
  /tmp/?*|/private/tmp/?*) ;;
  *) die "NA_TESTAPP_HOME must be a folder under /tmp, not $TEST_HOME" ;;
esac
case "$TEST_HOME" in *"dev.neuralhub.neuralagent"*) die "refusing $TEST_HOME" ;; esac

# A number from a JSON file (plutil reads JSON), or nothing.
json() { [ -f "$1" ] && /usr/bin/plutil -extract "$2" raw -o - "$1" 2>/dev/null || true; }
# The executable of a pid (full path), or nothing.
comm_of() { /bin/ps -o comm= -p "$1" 2>/dev/null | sed 's/^ *//' || true; }
alive() { [ -n "$1" ] && /bin/ps -p "$1" >/dev/null 2>&1; }

protected() {
  local p
  for p in "${NEVER[@]}" "$(json "$REAL_HOME/daemon.json" pid)" "$(json "$REAL_HOME/host.json" pid)"; do
    [ -n "$p" ] && [ "$p" = "$1" ] && return 0
  done
  [ "$1" -le 1 ]
}

app_exe() {
  local exe
  exe="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$BUNDLE/Contents/Info.plist" 2>/dev/null || true)"
  [ -n "$exe" ] || die "no bundle at $BUNDLE: run '$0 build'"
  echo "$BUNDLE/Contents/MacOS/$exe"
}

# The bundle must carry the test identifier, in Info.plist and compiled in: another lane's cargo
# build in the shared target/ could otherwise have put a release-identifier binary in it.
verify() {
  [ -d "$BUNDLE" ] || die "no bundle at $BUNDLE: run '$0 build'"
  local id exe
  id="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$BUNDLE/Contents/Info.plist" 2>/dev/null || true)"
  [ "$id" = "$TEST_ID" ] || die "bundle identifier is '$id', not $TEST_ID: run '$0 build'"
  exe="$(app_exe)"
  LC_ALL=C grep -q -a -F "$TEST_ID" "$exe" || die "the bundled binary was not built with $TEST_ID: run '$0 build'"
  [ -x "$DAEMON" ] || die "no service snapshot at $DAEMON: run '$0 build'"
}

# Sends TERM to pid $1 only when it runs $2 (exact executable) and is not protected; waits $3 s.
term() {
  local pid="$1" want="$2" wait="$3" what="$4" got
  [ -n "$pid" ] || return 0
  alive "$pid" || return 0
  got="$(comm_of "$pid")"
  if [ "$got" != "$want" ]; then say "$what pid $pid runs '$got', not ours: left alone"; return 0; fi
  if protected "$pid"; then say "$what pid $pid is protected: left alone"; return 0; fi
  kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 $((wait * 5))); do alive "$pid" || { say "$what $pid stopped"; return 0; }; sleep 0.2; done
  say "$what $pid still runs after ${wait}s"
}

app_pid() {
  local pid exe
  pid="$(json "$TEST_HOME/testapp.json" pid)"
  exe="$(app_exe 2>/dev/null || true)"
  if [ -n "$pid" ] && alive "$pid" && [ -n "$exe" ] && [ "$(comm_of "$pid")" = "$exe" ]; then echo "$pid"; fi
}

cmd_build() {
  [ -z "$(app_pid)" ] || die "the test app runs: '$0 stop' first"
  local avail
  avail="$(df -g / | awk 'NR==2 {print $4}')"
  [ "${avail:-0}" -ge 10 ] || die "only ${avail} GB free on /; need 10"
  mkdir -p "$WORK"
  say "building the service (debug; log $WORK/build-daemon.log)"
  (cd "$REPO" && cargo build -p na-daemon --bin neuralagentd) >"$WORK/build-daemon.log" 2>&1 \
    || { tail -30 "$WORK/build-daemon.log"; die "service build failed"; }
  # A private copy: other lanes rebuild target/debug/neuralagentd, and `stop` recognises the
  # service by this exact path.
  mkdir -p "$(dirname "$DAEMON")"
  cp "$REPO/target/debug/neuralagentd" "$DAEMON.partial"
  mv -f "$DAEMON.partial" "$DAEMON"
  # Frontend into a private folder (not apps/desktop/dist), identifier and name of the test app.
  local conf
  conf="$(printf '{"identifier":"%s","productName":"%s","build":{"beforeBuildCommand":"pnpm exec vite build --outDir %s --emptyOutDir","frontendDist":"%s"}}' \
    "$TEST_ID" "$PRODUCT" "$WORK/dist" "$WORK/dist")"
  say "building the app bundle (debug; log $WORK/build-app.log)"
  (cd "$REPO/apps/desktop" && pnpm tauri build --debug --bundles app --config "$conf") >"$WORK/build-app.log" 2>&1 \
    || { grep -E "error|Error" "$WORK/build-app.log" | tail -30; die "app build failed"; }
  verify
  say "built: $BUNDLE ($(du -sh "$BUNDLE" | cut -f1)), service snapshot $DAEMON ($(du -sh "$DAEMON" | cut -f1))"
}

cmd_start() {
  verify
  local pid
  pid="$(app_pid)"
  [ -z "$pid" ] || { say "already running (pid $pid)"; return 0; }
  mkdir -p "$TEST_HOME/logs"
  # Dictation, wake word and ducking off before the first start (the app also never registers
  # them as a test app).
  [ -f "$TEST_HOME/voice.json" ] || printf '{"dictation":false,"wake_word":false,"duck":false}\n' >"$TEST_HOME/voice.json"
  rm -f "$TEST_HOME/testapp.json"
  # Launch Services start (own app identity for macOS permissions), nothing from this shell: no
  # ANTHROPIC_*, CLAUDE_CODE_* or the installed service's NEURALAGENT_* variables.
  env -i HOME="$HOME" USER="$(id -un)" LOGNAME="$(id -un)" SHELL=/bin/zsh PATH="$PATH" LANG=en_US.UTF-8 TMPDIR="${TMPDIR:-/tmp}" \
    /usr/bin/open -a "$BUNDLE" \
    --env "NEURALAGENT_HOME=$TEST_HOME" \
    --env "NEURALAGENT_TEST_INSTANCE=1" \
    --env "NEURALAGENT_DAEMON_BIN=$DAEMON" \
    --env "NEURALAGENT_TELEMETRY=0" \
    --env "NEURALAGENT_RELAY=$RELAY" \
    --env "NEURALAGENT_GLASS=${NEURALAGENT_GLASS:-0}" \
    --stdout "$TEST_HOME/logs/app.out.log" --stderr "$TEST_HOME/logs/app.err.log"
  for _ in $(seq 1 150); do [ -s "$TEST_HOME/testapp.json" ] && break; sleep 0.2; done
  [ -s "$TEST_HOME/testapp.json" ] || die "no testapp.json after 30 s; see $TEST_HOME/logs/app.err.log"
  local id home exe
  pid="$(json "$TEST_HOME/testapp.json" pid)"
  id="$(json "$TEST_HOME/testapp.json" identifier)"
  home="$(json "$TEST_HOME/testapp.json" home)"
  exe="$(app_exe)"
  if [ "$id" != "$TEST_ID" ] || [ "$home" != "$TEST_HOME" ]; then
    term "$pid" "$exe" 10 "app"
    die "the app reported identifier '$id' and home '$home'; stopped it"
  fi
  [ "$(comm_of "$pid")" = "$exe" ] || die "pid $pid is not the test app"
  say "running: pid $pid, home $TEST_HOME (logs in $TEST_HOME/logs)"
}

cmd_stop() {
  local exe
  exe="$(app_exe)"
  # 1. The window first: while it runs it would start the service again.
  term "$(json "$TEST_HOME/testapp.json" pid)" "$exe" 10 "app"
  # 2. The service, with host.stop so its host (mode app) ends instead of restarting it.
  if [ -d "$TEST_HOME" ]; then : >"$TEST_HOME/host.stop"; fi
  term "$(json "$TEST_HOME/daemon.json" pid)" "$DAEMON" 10 "service"
  # 3. The host ends by itself after host.stop; TERM only if it does not.
  local host
  host="$(json "$TEST_HOME/host.json" pid)"
  if [ -n "$host" ]; then
    for _ in $(seq 1 25); do alive "$host" || break; sleep 0.2; done
    term "$host" "$exe" 5 "host"
  fi
  say "stopped"
}

show() {
  local p
  p="$(json "$TEST_HOME/$1" pid)"
  if [ -n "$p" ] && alive "$p" && [ "$(comm_of "$p")" = "$3" ]; then say "$2: running (pid $p)"; else say "$2: not running"; fi
}

cmd_status() {
  local exe
  exe="$(app_exe 2>/dev/null || echo '-')"
  say "bundle $BUNDLE"
  say "home   $TEST_HOME"
  show testapp.json app "$exe"
  show host.json host "$exe"
  show daemon.json service "$DAEMON"
}

case "${1:-}" in
  build) cmd_build ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  *) echo "usage: $0 build|start|stop|status" >&2; exit 2 ;;
esac
