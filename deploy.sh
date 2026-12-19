#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node_bin="${FN27_NODE:-node}"
python_bin="${FN27_PYTHON:-python3}"
"$node_bin" -e 'require("node:sqlite")'
"$python_bin" -c 'import zipfile, xml.etree.ElementTree'
if [[ "${1:-}" == "--check" ]]; then
  "$node_bin" --check backend/server.cjs
  "$node_bin" --check shared/quote-engine.js
  printf '%s\n' "依赖和源码检查通过"
  exit 0
fi
exec "$node_bin" backend/server.cjs
