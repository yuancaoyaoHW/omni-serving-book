#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8765}"
URL="http://127.0.0.1:${PORT}/index.html"
echo "Starting Omni-Serving Interactive Reader (vLLM-Omni × SGLang-Omni) at ${URL}"
echo "Online GitHub Pages: https://yuancaoyaohw.github.io/omni-serving-book/"
echo "Tip: You can also open file://${ROOT}/docs/index.html directly (100% offline, zero CORS!)."
if command -v open >/dev/null 2>&1; then
  (sleep 0.6 && open "${URL}") &
fi
cd "${ROOT}/docs"
exec python3 -m http.server "${PORT}" --bind 127.0.0.1
