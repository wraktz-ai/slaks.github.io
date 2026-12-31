#!/bin/bash
# Lets the app test itself in the simulator and collects what it says and shows. Needs a Mac with Xcode and a debug build in build/.
# tools/simtest.sh "<part of the device name>" <folder for the results>
set -euo pipefail
cd "$(dirname "$0")/.."
WANT="$1"; OUT="$2"; ID=io.github.wraktz-ai.fulllock; APP=build/Build/Products/Debug-iphonesimulator/FullLock.app
mkdir -p "$OUT"
DEV=$(xcrun simctl list devices available -j | WANT="$WANT" python3 -c '
import json, os, sys
w = os.environ["WANT"].lower(); L = [(r, d) for r, ds in json.load(sys.stdin)["devices"].items() if "iOS" in r for d in ds if w in d["name"].lower()]
L.sort(key=lambda x: [int(n) for n in x[0].split("iOS-")[1].split("-")]); print(L[-1][1]["udid"] + " " + L[-1][1]["name"] + " " + L[-1][0].split(".")[-1] if L else "")')
[ -n "$DEV" ] || { echo "No simulator called $WANT"; xcrun simctl list devices available; exit 1; }
echo "Using $DEV"; DEV=${DEV%% *}
xcrun simctl boot "$DEV" 2>/dev/null || true
xcrun simctl bootstatus "$DEV" -b >/dev/null
xcrun simctl install "$DEV" "$APP"
DATA=$(xcrun simctl get_app_container "$DEV" "$ID" data); mkdir -p "$DATA/Documents"
xcrun simctl launch --console-pty --terminate-running-process "$DEV" "$ID" -selftest 2>&1 | while IFS= read -r line; do
  line=${line%$'\r'}
  case "$line" in FLTEST*) echo "$line" | tee -a "$OUT/log.txt" ;; *) echo "$line" >> "$OUT/console.txt" ;; esac
  case "$line" in
    "FLTEST shot "*) sleep 1.5; N=${line#FLTEST shot }; perl -e 'alarm 75; exec @ARGV' xcrun simctl io "$DEV" screenshot "$OUT/$N.png" >/dev/null 2>&1 || true; touch "$DATA/Documents/shot-$N" ;;
    # the console stays open for as long as the app runs, so the app has to go first
    "FLTEST done"*) xcrun simctl terminate "$DEV" "$ID" >/dev/null 2>&1 || true; break ;;
  esac
done || true
xcrun simctl terminate "$DEV" "$ID" || true
# If the page went down, the system knows why.
if grep -q "FLTEST NOTE\|ERROR" "$OUT/log.txt"; then
  xcrun simctl spawn "$DEV" log show --style compact --last 40m --predicate '(process BEGINSWITH "com.apple.WebKit" OR process == "FullLock") AND (messageType == error OR messageType == fault OR eventMessage CONTAINS[c] "terminat" OR eventMessage CONTAINS[c] "memory pressure" OR eventMessage CONTAINS[c] "unresponsive")' 2>/dev/null | tail -n 4000 > "$OUT/system.txt" || true
  sleep 5; mkdir -p "$OUT/crashes"; find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -mmin -60 -exec cp {} "$OUT/crashes/" \; 2>/dev/null || true
  python3 tools/crashes.py "$OUT/crashes" || true
fi
xcrun simctl shutdown "$DEV" || true
grep -q "FLTEST done" "$OUT/log.txt" || { echo "The test did not reach its end"; tail -40 "$OUT/console.txt" || true; exit 1; }
grep -q '^FLTEST errors \[\]' "$OUT/log.txt" || { echo "The game reported errors"; exit 1; }
A=$(sed -n 's/^FLTEST kept .*"cash":\([0-9]*\).*/\1/p' "$OUT/log.txt"); B=$(sed -n 's/^FLTEST restored .*"cash":\([0-9]*\).*/\1/p' "$OUT/log.txt")
[ -n "$A" ] && [ "$A" = "$B" ] || { echo "The garage did not come back: $A, then $B"; exit 1; }
