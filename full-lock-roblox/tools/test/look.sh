#!/bin/sh
# look.sh <sheet name> <columns> "<name> <track> <cars> <fraction> <camera>" … : builds scenes side by side and puts the pictures on one sheet
R=${RBX:?folder with tools/c/bin (lune, rojo), dump/api.json and snap/}; G=${SHOTS:-$R/snap}; D=$(dirname "$(readlink -f "$0")"); P=$D/../..; O=$1; C=$2; shift 2; cd "$D"; V=""; N=""
for s in "$@"; do set -- $s; n=$1; "$R/tools/c/bin/lune" run scene.luau "$P" "$R/snap/$n.json" "$2" "$3" "$4" "$5" $6 > "$R/snap/$n.txt" 2>&1 & V="$V $R/snap/$n.json $G/rb_$n.png"; N="$N rb_$n"; done; wait
for n in $N; do sed "s#^#${n#rb_}: #" "$R/snap/${n#rb_}.txt" | cut -c1-260 | head -${LINES_MAX:-5}; done
W=${W:-960} H=${H:-540} node view.mjs $V 2>&1 | cut -c1-200; python3 -I "$R/sheet.py" "$O" "$C" ${CW:-960} png $N
