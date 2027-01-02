#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export WORLD_CACHE=${WORLD_CACHE:-/tmp/stillfall-cache}
bash tools/bpy-setup.sh > /tmp/bpy-setup.log 2>&1 || { tail -20 /tmp/bpy-setup.log; exit 1; }
if [ ! -d /tmp/mo/node_modules/meshoptimizer ]; then
  mkdir -p /tmp/mo && (cd /tmp/mo && npm init -y > /dev/null && npm install --silent meshoptimizer@1.1.1)
fi
export MESHOPT=/tmp/mo/node_modules/meshoptimizer/meshopt_simplifier.js
PY=/tmp/bake/bin/python
mkdir -p public/world work
python3 tools/world/fetch.py
what=${*:-sky surfaces props}
for step in $what; do
  $PY tools/world/$step.py
done
$PY tools/halves.py $(cd public/world && ls surfaces props | sed -n 's/\.[a-z]*$//p')
cp "$WORLD_CACHE"/*-preview.jpg work/ 2>/dev/null || true
cp "$WORLD_CACHE"/credits.json work/credits.json
du -sh public/world public/world/*
