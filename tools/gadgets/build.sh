#!/usr/bin/env bash
set -uo pipefail
PY=${PY:-/tmp/bake/bin/python}
[ -d /tmp/usd/pxr ] || "$HOME/.local/bin/uv" pip install -q --python "$PY" --target /tmp/usd usd-core
mkdir -p public/gadgets work/gadgets-look
parts=${*:-wrench sledge cutters pliers pan driver gear}
pids=()
for p in $parts; do
  "$PY" -B tools/gadgets/convert_warehouse.py "$p" > "work/gadgets-look/$p.log" 2>&1 &
  pids+=($!)
done
fail=0
for pid in "${pids[@]}"; do wait "$pid" || fail=1; done
for p in $parts; do echo "== $p"; cat "work/gadgets-look/$p.log"; done
grep -q FAILED work/gadgets-look/*.log && exit 1
[ "$fail" -eq 0 ] || exit 1
"$PY" -B tools/gadgets/repaint.py $parts || exit 1
"$PY" -B tools/gadgets/ripper.py || exit 1
node tools/gadgets/bake.ts || exit 1
"$PY" -B tools/halves.py || exit 1
du -sh public/gadgets
