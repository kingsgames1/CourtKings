@echo off
rem Double-click to play. Starts a small local server and opens the game in your browser.
cd /d "%~dp0"
set PORT=8080
where deno >nul 2>nul
if %errorlevel%==0 (
  echo Starting Court Kings with Deno ^(bots, practice and parties^) on http://localhost:%PORT%
  start "" http://localhost:%PORT%
  deno run --allow-net --allow-read server.ts %PORT%
  goto :eof
)
where python >nul 2>nul
if %errorlevel%==0 (
  echo Deno not found: starting with Python ^(bots and practice work; parties need Deno, see README^)
  start "" http://localhost:%PORT%
  python -m http.server %PORT%
  goto :eof
)
echo Install Deno (https://deno.com) or Python 3 to run the game. See README.md.
pause
