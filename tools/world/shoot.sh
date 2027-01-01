#!/usr/bin/env bash
filter=$(echo "${1:-}" | tr '+' ',')
node tools/bench.ts world "$filter" "${2:-960x540}" "${3:-}"
