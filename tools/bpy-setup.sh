#!/usr/bin/env bash
set -euo pipefail
if [ -x /tmp/bake/bin/python ] && /tmp/bake/bin/python -c "import bpy, scipy, PIL" >/dev/null 2>&1; then
  echo "bake environment ready"
  exit 0
fi
if [ ! -x "$HOME/.local/bin/uv" ]; then
  curl -LsSf https://astral.sh/uv/install.sh -o /tmp/uv.sh && sh /tmp/uv.sh
fi
sudo apt-get install -y -qq libxi6 libxkbcommon0 libsm6 libice6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libegl1 libgomp1 >/dev/null 2>&1 || true
"$HOME/.local/bin/uv" venv --allow-existing --python 3.11 /tmp/bake
"$HOME/.local/bin/uv" pip install --python /tmp/bake/bin/python --extra-index-url https://download.blender.org/pypi/ 'bpy==4.4.0' 'numpy<2' scipy pillow
/tmp/bake/bin/python -c "import bpy; print('bpy', bpy.app.version_string)"
