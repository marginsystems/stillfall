#!/usr/bin/env bash
set -euo pipefail
if ! command -v ffmpeg >/dev/null; then
  sudo apt-get update -qq >/dev/null 2>&1 || true
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg >/dev/null 2>&1
fi
if ! /tmp/audio-env/bin/python -c 'import numpy, scipy' 2>/dev/null; then
  if [ ! -x "$HOME/.local/bin/uv" ]; then
    curl -LsSf https://astral.sh/uv/install.sh -o /tmp/uv.sh && sh /tmp/uv.sh >/dev/null 2>&1
  fi
  "$HOME/.local/bin/uv" venv -q --allow-existing --python 3.11 /tmp/audio-env
  "$HOME/.local/bin/uv" pip install -q --python /tmp/audio-env/bin/python numpy scipy
fi
echo "audio environment ready"
