#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
bash tools/bpy-setup.sh > /tmp/bpy-setup.log 2>&1 || { tail -20 /tmp/bpy-setup.log; exit 1; }
if [ ! -f public/world/decals.webp ] || [ -n "${REPAINT:-}" ]; then
  [ -d /usr/share/fonts/truetype/dejavu ] || { sudo apt-get update -qq; sudo apt-get install -y -qq fonts-dejavu-core; } > /dev/null 2>&1 || true
  /tmp/bake/bin/python tools/world/paint.py
fi
node tools/world/build.ts
/tmp/bake/bin/python -u tools/world/bake.py "$@" 2>&1 | tee work/bake.log | grep --line-buffered '^\[' || { grep -v '^Fra:' work/bake.log | tail -40; exit 1; }
