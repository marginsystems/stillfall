#!/usr/bin/env bash
rc=0
npm run types || rc=1
npx eslint src/view/world src/lab/world.ts tools/world test/world-level.test.ts || rc=1
npm run sources || rc=1
npm run copies || rc=1
npx prettier --check 'src/view/world/*.ts' 'tools/world/*.ts' src/lab/world.ts test/world-level.test.ts || rc=1
node --test test/world-level.test.ts || rc=1
npx knip || true
exit $rc
