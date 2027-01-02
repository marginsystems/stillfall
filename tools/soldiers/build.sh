#!/usr/bin/env bash
# Rebuild soldier assets. Sources are cached outside the repository.
#   bash tools/soldiers/build.sh [bodies] [guns] [motion] [private]
set -euo pipefail
CACHE=${SOLDIERS_CACHE:-/tmp/soldiers-cache}
PY=${PY:-/tmp/bake/bin/python}
T=tools/soldiers
OUT=public/soldiers
OBJ=https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs
DROWNED=https://raw.githubusercontent.com/marginsystems/drowned-shift/4463f564735ec50eb9d4a357cc4258814a437878/public/weapons
M2M=https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/342da14956893dab0d2a4687588c2ce09f423e01/static/assets/human/animations
mkdir -p "$CACHE/src" "$CACHE/m2m" "$OUT"

get() { [ -s "$2" ] || { curl -fsSL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }; }

bodies() {
  get $OBJ/000-045/2e815542505d48d8be91e9f7dbebfd0a.glb "$CACHE/src/ozk.glb"
  get $OBJ/000-090/e92cf8059df143f4b41d90bc751b5605.glb "$CACHE/src/heavy.glb"
  get $OBJ/000-119/911961c499f04440a1ad9a953df282ff.glb "$CACHE/src/sniper.glb"
  $PY $T/bodies.py "$CACHE/src" $OUT
  $PY $T/repaint.py $OUT $OUT
  $PY $T/slim.py $OUT/warden.glb tanks coolant lens
}

guns() {
  for g in boards lmg sidearm; do get $DROWNED/$g.glb "$CACHE/src/$g.glb"; done
  node $T/inflate.ts "$CACHE/flat" "$CACHE/src/boards.glb"
  $PY $T/guns.py "$CACHE/src" "$CACHE/flat/boards.glb" "${ARMS_DIR:-public/arms}" $OUT/guns.glb
}

motion() {
  for c in turn-left-90 turn-right-90 rifle-reload; do get $M2M/$c.glb "$CACHE/m2m/$c.glb"; done
  node $T/inflate.ts "$CACHE/open/m2m" "$CACHE"/m2m/*.glb
  $PY $T/set_b.py "$CACHE/open" "$CACHE/src" "$CACHE/base-b.bin"
  $PY $T/extra.py "$CACHE/base-b.bin" "$CACHE/open/kimodo" "$CACHE/more-b.bin"
  $PY $T/falls.py "$CACHE/more-b.bin" "$CACHE/open/kimodo" $OUT/motion.bin
}

private() {
  $PY $T/read_fbx.py "$CACHE/fbx" "$CACHE/raw"
  mkdir -p private/soldiers
  $PY $T/set_a.py "$CACHE/raw" "$CACHE/base-a.bin"
  $PY $T/extra.py "$CACHE/base-a.bin" "$CACHE/open/kimodo" "$CACHE/more-a.bin" "$CACHE/raw"
  $PY $T/falls.py "$CACHE/more-a.bin" "$CACHE/open/kimodo" private/soldiers/motion.bin
}

[ $# -gt 0 ] || set -- bodies guns
for step in "$@"; do "$step"; done
$PY tools/halves.py
