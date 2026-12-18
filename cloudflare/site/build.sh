# Copy only the game's public files into public/ (no server code or README).
cd "$(dirname "$0")" && rm -rf public && mkdir public && cp -R ../../index.html ../../css ../../js ../../vendor public/
