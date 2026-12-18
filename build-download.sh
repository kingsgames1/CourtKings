#!/bin/bash
# Builds "download/Court Kings.html": the whole game in one file, plus download/version.json.
# Double-click that file and the game opens in the browser, no server needed.
# A downloaded copy updates itself: when it's online it checks UPDATE_BASE for a newer
# version.json, downloads that index.html in the background and runs it from then on
# (saves are kept, since it stays the same file). Offline it just plays what it has.
# Usage: sh build-download.sh   (needs Deno)
set -e
cd "$(dirname "$0")"
DENO=$(command -v deno || echo /opt/homebrew/bin/deno)
UPDATE_BASE=${UPDATE_BASE:-'https://kingsgames1.github.io/courtkings-game/'}
VERSION=${VERSION:-$(date +%s)}
mkdir -p download
TMP=$(mktemp -d)
"$DENO" bundle --quiet --platform browser --minify -o "$TMP/game.js" js/main.js
"$DENO" run --allow-read --allow-write - "$TMP/game.js" "$VERSION" "$UPDATE_BASE" <<'EOF'
const [jsPath, version, base] = Deno.args;
let html = Deno.readTextFileSync('index.html');
const css = Deno.readTextFileSync('css/style.css');
const js = Deno.readTextFileSync(jsPath).replace(/<\/script/gi, '<\\/script');
const link = '<link rel="stylesheet" href="css/style.css">';
const tag = '<script type="module" src="js/main.js"></script>';
if (!html.includes(link) || !html.includes(tag)) throw new Error('index.html changed: update build-download.sh');

// The game is stored as text and started by the updater, which first checks for a newer saved copy.
const updater = `
(function () {
  var BUILD = ${Number(version)}, BASE = ${JSON.stringify(base)}, KEY = 'courtkings_update';
  function runGame() {
    var s = document.createElement('script'); s.type = 'module';
    s.textContent = document.getElementById('ckGame').textContent;
    document.body.appendChild(s);
  }
  function whenReady(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else setTimeout(f, 0); }
  // only downloaded copies update themselves; the website is always the newest version
  if (location.protocol !== 'file:') { runGame(); return; }
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (saved && saved.v > BUILD && saved.html) {
    // swap this page for the newer version (same file, so saves and settings carry over)
    whenReady(function () {
      document.open(); document.write(saved.html); document.close();
    });
    return;
  }
  runGame();
  setTimeout(function () {
    fetch(BASE + 'version.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (info) {
      var v = Number(info.v);
      if (!(v > BUILD) || (saved && saved.v >= v)) return;
      return fetch(BASE + 'index.html', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (page) {
        if (page.indexOf('var BUILD = ' + v + ',') < 0) return; // not the version we expected: try again next time
        try { localStorage.setItem(KEY, JSON.stringify({ v: v, html: page })); }
        catch (e) { return banner('A new version of Court Kings is out.', 'Get it', BASE); }
        banner('Court Kings updated! Restart to play the new version.', 'Restart now');
      });
    }).catch(function () {}); // offline or blocked: play what we have
  }, 3000);
  function banner(text, label, href) {
    var b = document.createElement('div');
    b.id = 'ckUpdate';
    b.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-radius:10px;background:#14161c;border:1px solid rgba(255,255,255,.18);color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)';
    b.innerHTML = '<span></span><button style="padding:7px 12px;border-radius:7px;border:0;background:#ffa21f;color:#111;font:700 12px system-ui,sans-serif;cursor:pointer"></button><button aria-label="Later" style="background:none;border:0;color:#aaa;font-size:16px;cursor:pointer">×</button>';
    b.children[0].textContent = text; b.children[1].textContent = label;
    b.children[1].onclick = function () { if (href) window.open(href, '_blank'); else location.reload(); };
    b.children[2].onclick = function () { b.remove(); };
    document.body.appendChild(b);
  }
})();`;

html = html.replace(link, () => `<style>\n${css}\n</style>`)
           .replace(tag, () => `<script type="text/plain" id="ckGame">\n${js}\n</script>\n<script>${updater}</script>`);
Deno.writeTextFileSync('download/Court Kings.html', html);
Deno.writeTextFileSync('download/version.json', JSON.stringify({ v: Number(version) }) + '\n');
console.log(`Built download/Court Kings.html (${(html.length / 1024).toFixed(0)} KB), version ${version}`);
EOF
rm -rf "$TMP"
