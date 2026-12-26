#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[ -f node_modules/@mediabunny/aac-encoder/package.json ] || npm ci --ignore-scripts
npm start
