#!/bin/bash
# Double-click to play. Starts a small local server and opens the game in your browser.
cd "$(dirname "$0")"
PORT=8080
if command -v deno >/dev/null 2>&1 || [ -x /opt/homebrew/bin/deno ]; then
  DENO=$(command -v deno || echo /opt/homebrew/bin/deno)
  echo "Starting Court Kings with Deno (bots, practice and parties) on http://localhost:$PORT"
  (sleep 1.5; open "http://localhost:$PORT") &
  "$DENO" run --allow-net --allow-read server.ts $PORT
elif command -v python3 >/dev/null 2>&1; then
  echo "Deno not found: starting with Python (bots and practice work; parties need Deno, see README)"
  (sleep 1.5; open "http://localhost:$PORT") &
  python3 -m http.server $PORT
else
  echo "Install Deno (https://deno.com) or Python 3 to run the game. See README.md."
  read -n 1 -s -r -p "Press any key to close"
fi
