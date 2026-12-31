#!/bin/bash
# Lets the app test itself in the simulator and collects what it says and shows. Needs a Mac with Xcode and a debug build in build/.
# tools/simtest.sh "<part of the device name>" <folder for the results> [only these parts, such as bay,ride]
# tools/simtest.sh "<part of the device name>" <folder for the results> start    starts the simulator, puts the app on it and waits until it is calm
# KEEP=1 leaves the simulator running for the next call. CALM=1 draws fewer pictures, for a computer that cannot keep up.
set -euo pipefail
cd "$(dirname "$0")/.."
WANT="$1"; OUT="$2"; ONLY="${3:-}"; QUIET=300; ID=io.github.wraktz-ai.fulllock; APP=build/Build/Products/Debug-iphonesimulator/FullLock.app
mkdir -p "$OUT"
# Apple's tool can hang for good on a computer that is too busy, so every call gets a limit: sim <seconds> <what to do>
sim() { perl -e 'alarm shift; exec @ARGV' "$1" xcrun simctl "${@:2}"; }
# How the computer itself is doing. A simulator can eat all of it.
host() {
  echo "$(date +%T) idle $(top -l 2 -n 0 -s 3 2>/dev/null | sed -n 's/^CPU usage.* \([0-9.]*\)% idle.*/\1/p' | tail -1) %, memory left $(vm_stat | awk '/page size of/ {p = $8} /^Pages (free|inactive|speculative|purgeable)/ {s += $NF} END {printf "%d", s * p / 1048576}') MB, swap $(sysctl -n vm.swapusage | awk '{print $6}'), load$(sysctl -n vm.loadavg | tr -d '{}')| $(ps -A -o pcpu=,rss=,comm= -r | head -6 | awk '{c = $1; m = $2; $1 = $2 = ""; n = split($0, a, "/"); printf "%s %d %% %d MB, ", a[n], c, m / 1024}')"
}
# Nothing heard for a long time: what are the page and the graphics process doing?
stuck() {
  echo "Nothing heard for $QUIET s"; for P in $(pgrep -f 'com.apple.WebKit.(WebContent|GPU)|FullLock.app/FullLock' | head -6); do perl -e 'alarm 40; exec @ARGV' sample "$P" 3 -mayDie -file "$OUT/stuck-$P.txt" >/dev/null 2>&1 || true; done
  for F in "$OUT"/stuck-*.txt; do [ -f "$F" ] && { echo "== $F"; grep -m1 '^Process:' "$F"; sed -n '/^Call graph/,/^Total number/p' "$F" | head -45 | cut -c1-150; }; done
}
DEV=$(sim 180 list devices available -j | WANT="$WANT" python3 -c '
import json, os, sys
w = os.environ["WANT"].lower(); L = [(r, d) for r, ds in json.load(sys.stdin)["devices"].items() if "iOS" in r for d in ds if w in d["name"].lower()]
L.sort(key=lambda x: [int(n) for n in x[0].split("iOS-")[1].split("-")]); print(L[-1][1]["udid"] + " " + L[-1][1]["name"] + " " + L[-1][0].split(".")[-1] if L else "")')
[ -n "$DEV" ] || { echo "No simulator called $WANT"; sim 60 list devices available; exit 1; }
echo "Using $DEV"; DEV=${DEV%% *}
# The first start of a simulator keeps the whole computer busy for minutes, with an index of this and a database of that. The app comes after that.
if [ "$ONLY" = start ]; then
  T=$SECONDS; UP=; CALMED=0; ( sim 600 boot "$DEV" 2>/dev/null || true; sim 780 bootstatus "$DEV" -b >/dev/null; sim 780 install "$DEV" "$APP" ) & BOOT=$!
  while [ $((SECONDS - T)) -lt 780 ]; do
    L=$(host) || true; echo "$L" | tee -a "$OUT/start.txt" | cut -c1-330; I=${L#* idle }; I=${I%%[!0-9]*}
    [ -n "$UP" ] || kill -0 $BOOT 2>/dev/null || { UP=$SECONDS; echo "The app is on it after $((SECONDS - T)) s"; }
    if [ -n "$UP" ]; then [ "${I:-0}" -ge 55 ] && CALMED=$((CALMED + 1)) || CALMED=0; [ $CALMED -ge 2 ] || [ $((SECONDS - UP)) -ge 300 ] && break; fi; sleep 8
  done
  [ -n "$UP" ] && wait $BOOT || { echo "The simulator did not start"; exit 1; }
  echo "Ready after $((SECONDS - T)) s"; exit 0
fi
( while sleep 25; do host; done >> "$OUT/machine.txt" ) 2>/dev/null & HOST=$!
PIPE=$(mktemp -d)/console; mkfifo "$PIPE"; LAUNCH=
trap 'kill $HOST $LAUNCH 2>/dev/null || true; rm -rf "$(dirname "$PIPE")"' EXIT
sim 240 boot "$DEV" 2>/dev/null || true
sim 300 bootstatus "$DEV" -b >/dev/null
[ -n "${KEEP:-}" ] && sim 90 get_app_container "$DEV" "$ID" data >/dev/null 2>&1 || sim 300 install "$DEV" "$APP"
DATA=$(sim 90 get_app_container "$DEV" "$ID" data); mkdir -p "$DATA/Documents"
xcrun simctl launch --console-pty --terminate-running-process "$DEV" "$ID" -selftest ${ONLY:+-only "$ONLY"} ${CALM:+-calm YES} >"$PIPE" 2>&1 & LAUNCH=$!
while true; do
  T=$SECONDS; IFS= read -r -t $QUIET line <&3 || { [ $((SECONDS - T)) -lt $((QUIET - 5)) ] || stuck || true; break; }
  line=${line%$'\r'}
  case "$line" in FLTEST*) echo "$line" | tee -a "$OUT/log.txt" ;; *) echo "$line" >> "$OUT/console.txt" ;; esac
  case "$line" in
    "FLTEST shot "*) sleep 1.5; N=${line#FLTEST shot }; sim 75 io "$DEV" screenshot "$OUT/$N.png" >/dev/null 2>&1 || true; touch "$DATA/Documents/shot-$N" ;;
    "FLTEST done"*) break ;;
  esac
done 3<"$PIPE"
# The console stays open for as long as the app runs, so the app goes first. If it will not, the next start replaces it.
sim 45 terminate "$DEV" "$ID" >/dev/null 2>&1 || echo "The app did not close in time"
kill $LAUNCH 2>/dev/null && { sleep 2; kill -9 $LAUNCH 2>/dev/null; } || true
# If the page went down, the system knows why.
if grep -q "FLTEST NOTE\|ERROR" "$OUT/log.txt"; then
  sim 240 spawn "$DEV" log show --style compact --last 40m --predicate '(process BEGINSWITH "com.apple.WebKit" OR process == "FullLock") AND (messageType == error OR messageType == fault OR eventMessage CONTAINS[c] "terminat" OR eventMessage CONTAINS[c] "memory pressure" OR eventMessage CONTAINS[c] "unresponsive")' 2>/dev/null | tail -n 4000 > "$OUT/system.txt" || true
  sleep 5; mkdir -p "$OUT/crashes"; find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -mmin -60 -exec cp {} "$OUT/crashes/" \; 2>/dev/null || true
  python3 tools/crashes.py "$OUT/crashes" || true
fi
[ -n "${KEEP:-}" ] || sim 90 shutdown "$DEV" || true
echo "The computer meanwhile:"; tail -n 8 "$OUT/machine.txt" 2>/dev/null | cut -c1-330 || true
grep -q "FLTEST done" "$OUT/log.txt" || { echo "The test did not reach its end"; tail -40 "$OUT/console.txt" || true; exit 1; }
grep -q '^FLTEST errors \[\]' "$OUT/log.txt" || { echo "The game reported errors"; exit 1; }
A=$(sed -n 's/^FLTEST kept .*"cash":\([0-9]*\).*/\1/p' "$OUT/log.txt"); B=$(sed -n 's/^FLTEST restored .*"cash":\([0-9]*\).*/\1/p' "$OUT/log.txt")
[ -n "$A" ] && [ "$A" = "$B" ] || { echo "The garage did not come back: $A, then $B"; exit 1; }
