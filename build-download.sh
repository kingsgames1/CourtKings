#!/bin/bash
# Builds "download/Court Kings.html": the whole game in one file.
# Double-click that file and the game opens in the browser, no server needed.
# Usage: sh build-download.sh   (needs Deno)
set -e
cd "$(dirname "$0")"
DENO=$(command -v deno || echo /opt/homebrew/bin/deno)
mkdir -p download
TMP=$(mktemp -d)
"$DENO" bundle --quiet --platform browser --minify -o "$TMP/game.js" js/main.js
"$DENO" run --allow-read --allow-write - "$TMP/game.js" <<'EOF'
const [jsPath] = Deno.args;
let html = Deno.readTextFileSync('index.html');
const css = Deno.readTextFileSync('css/style.css');
const js = Deno.readTextFileSync(jsPath).replace(/<\/script/gi, '<\\/script');
const link = '<link rel="stylesheet" href="css/style.css">';
const tag = '<script type="module" src="js/main.js"></script>';
if (!html.includes(link) || !html.includes(tag)) throw new Error('index.html changed: update build-download.sh');
html = html.replace(link, () => `<style>\n${css}\n</style>`)
           .replace(tag, () => `<script type="module">\n${js}\n</script>`);
Deno.writeTextFileSync('download/Court Kings.html', html);
console.log(`Built download/Court Kings.html (${(html.length / 1024).toFixed(0)} KB)`);
EOF
rm -rf "$TMP"
