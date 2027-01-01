#!/usr/bin/env bash
set -euo pipefail
if [ "$(uname)" = "Linux" ]; then
  npx playwright-core install --with-deps chromium > /tmp/pw-setup.log 2>&1 || { tail -20 /tmp/pw-setup.log; exit 1; }
fi
