#!/usr/bin/env bash
set -euo pipefail
PY=${PY:-/tmp/bake/bin/python}
mkdir -p public/arms work/look
parts=${*:-sniper carbine pistol suit}
pids=()
for p in $parts; do
  "$PY" -B "tools/arms/$p.py" > "work/look/$p.log" 2>&1 &
  pids+=($!)
done
code=0
for pid in "${pids[@]}"; do wait "$pid" || code=1; done
for p in $parts; do echo "== $p"; cat "work/look/$p.log"; done
[ $code = 0 ] || exit $code
"$PY" -B tools/arms/chrono.py
[ -f public/arms/room.webp ] || "$PY" -B tools/arms/room.py
node tools/arms/bake.ts
"$PY" -B tools/arms/cast.py
"$PY" -B tools/halves.py
du -sh public/arms
