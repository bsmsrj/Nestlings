#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/Nestlings-Studio/runtime/bin:$HOME/Library/Caches/hermit/pkg/node-24.15.0/bin:$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
url=http://127.0.0.1:5173/
if /usr/bin/curl -fsS --max-time 2 "$url" 2>/dev/null | /usr/bin/grep -q '<title>Nestlings</title>'; then
  /usr/bin/open "$url"
  exit
fi
echo "Starting Nestlings. Keep this window open while playing. Press Control-C to stop."
exec node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort --open
