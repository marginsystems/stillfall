#!/usr/bin/env bash
set -e
bash tools/bpy-setup.sh > /dev/null 2>&1
bash tools/world/assets.sh sky surfaces > /tmp/a.log 2>&1 || { tail /tmp/a.log; exit 1; }
grep measured /tmp/a.log
REPAINT=1 bash tools/world/make.sh "$@"
mkdir -p work/out && tar cf work/out/world.tar --exclude=public/world/props --exclude=public/world/props.bin public/world
