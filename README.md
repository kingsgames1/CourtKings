# Court Kings 3D

An original 3D 1v1 browser basketball game built with Three.js (r160, bundled in `vendor/`). Big-head arcade style, sideline camera, real ball physics.

## Run it

**Easiest:** double-click `Start Court Kings (Mac).command` or `Start Court Kings (Windows).bat`. It starts a small local server and opens the game. It uses Deno if installed (everything works, including parties), otherwise Python (bots, Quick Match and practice). Opening `index.html` directly doesn't work, because browsers block the game's code files when opened from disk.

Or by hand:

The game and the online server run from one small Deno program:

```bash
deno run --allow-net --allow-read server.ts 8080
```

Open http://localhost:8080. Other computers on the same network (e.g. Chromebooks) can open `http://<this-computer's-IP>:8080`.

**Downloaded copies update themselves:** `build-download.sh` puts a small updater in the file. When it's online it checks `version.json` on https://kingsgames1.github.io/courtkings-game/, downloads the newer `index.html` in the background and offers a restart (saves are kept). To ship an update, run `sh build-download.sh` and copy `download/Court Kings.html` (as `index.html`) and `download/version.json` into the courtkings-game repo, then push.

Bots, Practice, Customize and My Team work without internet. Only **Parties** need the server. Quick Match works offline too (see below).

### Live online: https://courtkings.pages.dev

The game is hosted for free on Cloudflare, parties included. Everything for it is in `cloudflare/`:
- `cloudflare/server/`: the party server (`worker.js`, the same room logic as `server.ts`), as a Cloudflare Worker with a Durable Object. It has no public address of its own.
- `cloudflare/site/`: the website, courtkings.pages.dev (Cloudflare Pages). `functions/ws.js` forwards the game's `/ws` connection to the party server, and `build.sh` copies the game files into `public/`.

To publish changes to the game (you need to be signed in with `deno run -A npm:wrangler@4 login`):

```bash
cd cloudflare/site && sh build.sh && deno run -A npm:wrangler@4 pages deploy --branch main --commit-dirty=true
```

If you change the party server, also run `cd cloudflare/server && deno run -A npm:wrangler@4 deploy`, and copy any room-logic change into `server.ts` too.

Free-plan limits: bots, Quick Match and practice run on each player's own computer and cost nothing. Party games send about 50 messages a second, and the free plan allows roughly 10 hours of party play a day across all players combined. Past that, parties stop working until 00:00 UTC (nothing is charged; there's no card on the account).

There is also an older copy on a claude.ai link without parties.

Note: some school networks block WebSockets or unknown sites; if parties can't connect, Quick Match, bots and practice still work.

## How online play works
- `server.ts` keeps a matchmaking queue and a map of rooms. Each room has exactly two players; any number of rooms run at once.
- **Quick Match does not use the server.** It shows a search that lasts a random 5–15 seconds, then starts a game against a bot with a generated gamer tag, outfit, team and skill level. The skill is centred on your own win rate with random spread, so every opponent plays a little differently. Rematch plays the same opponent again. Only parties are real online games.
- **2v2 is party only, and it's real online play.** In the party lobby the host picks *1v1 each other* or *2v2 together*. In 2v2 you and your friend are teammates (both in the host's jersey) against two generated bot opponents in a team kit. The host's game runs the bots and streams everything to the friend, just like 1v1. Rematch keeps the same two bots, and going back to the lobby brings new ones.
- **Party:** *Create party* gives you a 5-character code. When a friend types it into *Join*, their player (with their own outfit) appears next to yours in the lobby. The host presses *Start match*. After the match, or if someone quits, both of you go back to the party. If the friend leaves, the party stays open; if the host leaves, it closes.
- The room creator is the **host**: their browser runs that room's simulation (score, timer, ball physics) and streams snapshots 20×/second. The other player sends inputs 30×/second. Because each room runs on its own host, scores and timers are fully independent.
- The guest's shot meter runs locally and sends the exact release value, so lag doesn't ruin shot timing.
- Limitation: the host's browser is trusted (no anti-cheat), and if the host leaves the match ends.

## Controls
**Offense (you have the ball)**: `W` `A` `S` `D` move · `Space` jump · `Space` twice near the rim = **dunk** · `E` hold & release to shoot · `Q` dribble move · `L` slap
**Defense (no ball)**: arrow keys or WASD move · `Space` jump (block / rebound) · `F` slap / steal
`Esc` pause · `H` hide controls · `R` reset ball (practice)
**Keybinds:** every keyboard key above (except `Esc` and `H`) can be changed in *Settings → Controls*. Picking a key that's already used swaps the two.
**2v2:** `1` with the ball passes to your teammate (the shot clock keeps running). `1` without the ball calls for it: your friend sees "wants the ball" and a 1 over your head.

**Touchscreen:** after the first touch, an on-screen stick (move) and buttons (Shoot, Jump, Move, Steal, Pass in 2v2, and Ball in practice) appear. **Gamepad:** left stick or d-pad move, A jump, X or RB/RT shoot, B dribble move, Y steal, LB pass (2v2), Start pause.

**Tutorial:** the first time you press Play or Practice, the game offers a one-minute hands-on tutorial (Skip is always there). Replay it any time from *How to play* on the main menu.

Dribble moves: `Q` alone = crossover in place (you don't move), `Q`+`A`/`D` = crossover (chain within ~0.6 s for a quick crossover), `Q`+`S` = between the legs (step back), `Q`+`W` = behind the back, `Q`+diagonal = directional burst. Between-the-legs and behind-the-back shield the ball from steals. Chaining 3+ moves next to a defender can break their ankles. With a defender close, your player drops into a low, quick protective dribble.

Dunks: drive inside about 3 m of the rim (not behind the backboard) and press `Space` twice quickly. Each dunk is randomly a power slam, **windmill**, **between the legs** or **360**. A defender in the air at the rim stuffs it half the time; otherwise they get **posterized** and knocked to the floor.

## Rules
- **Jump ball:** every game starts with the referee tossing the ball up between the players. Jump (`Space`) to grab it; whoever gets it first has the ball. The referee then stays on the sideline for the whole game, following the ball and raising his arm on whistles.
- **Half court** (default): one basket, 2s and 3s. After a make, the ball goes straight to the other player, both jog to their spots about 3 m apart, and play resumes 2 seconds after both are set. Nobody can slap during the check.
- **Full court** (pick it on the Play screen): two baskets. You (or the host, online) attack the right basket and the opponent attacks the left one. After a make, the other player inbounds under their own basket and brings it up; there is no take-back rule. Works vs bots and online (the host's choice is used).
- Half court only: after a steal, block or defensive rebound you must **clear** the ball past the three-point line before a basket counts. In 2v2 the whole team must clear: dribble it out or pass to a teammate standing past the arc.
- **Bots act like people:** they jog when nothing's happening and sprint when it matters, take a beat to react to loose balls, sometimes stop and size up their defender, and sometimes hop to celebrate a make.
- **2v2:** the jumpers take the jump ball while teammates wait a few steps back. At checks, the other two set up on a wing with their defender between them and the rim. The bot opponents space the floor, cut to the rim, pass when pressured, guard their own player and help on drives.
- Slaps that connect stun for exactly 1.5 s. A slap that reaches the ball knocks it loose about half the time (otherwise it counts as a whiff), and the ball pops up near the players instead of flying out of bounds. A hand near a rising shot blocks it about half the time.
- Tie at the buzzer → overtime, next basket wins.
- **Shot clock: 12 seconds** (20 on full court). Players also run 30% faster on full court. It resets whenever someone gains the ball and pauses while a shot is in the air. If it hits 0, the other player gets the ball.
- **Out of bounds:** sidelines, baselines, and on half court the half-court line. Step out with the ball, or let the ball bounce, roll or come to rest outside the lines, or hit the stands, fence or wall (even if it bounces back in), and the player who didn't touch it last gets it at the top. A ball flying over the line in the air is still live.
- **Missed slap/steal:** the slapper is slowed for 1.5 s.
- **Ankle breakers:** reach for a steal while the ball handler is doing any dribble move and there's an 8% chance the defender hits the floor for about 1.8 s (bone-crack sound, crowd erupts and jumps).

## Customize
Everything is free. Slots: skin (10 realistic tones), hair (15 styles), hair color, facial hair, jersey, shorts, shoes, **Head** (headbands, shades, goggles, backwards cap, studs, crown) and **Gear** (wristbands, arm or leg sleeve, knee pads, finger tape, gold chain, tights). Head items are sized to your hairstyle so they don't clip. Sleeves and tights recolor the limb instead of adding extra geometry, which keeps the game light on school laptops.

Your jersey and shorts are what you wear in matches. *My Team → Wear team uniform* is off by default; turn it on to wear your team colors instead.

## Shooting
Hold `E`: the meter rises from **red** (bottom) through **yellow** (middle) to **green** (top), then falls back down if you keep holding. Release in green = always goes in (unless blocked), yellow = 25% chance, red = always misses. The green zone is biggest on layups and close shots and shrinks with distance. A defender close to you shrinks it a lot, and so does shooting on the run, so getting open matters. From 10 m out (around half court) the green is a tiny 4% sliver, and on the full court you can't shoot at all from past the half-court line.

## Chromebooks and performance
- Chromebooks and low-core / low-memory devices start on **Low** graphics automatically.
- **Auto-adjust graphics** (on by default) lowers quality and then resolution if a match runs under ~40 FPS for a few seconds.
- **FPS cap** (Settings): Unlimited, 30, 60, 90, 120 or 144. A lower cap saves battery and keeps a weak laptop cooler. Auto-adjust takes the cap into account, so a 30 FPS cap doesn't count as "slow".
- Low turns off real-time shadows and uses a smaller crowd and floor texture.
- Each player's body parts and the court's repeated pieces are merged at load, which cut a match from ~257 draw calls to ~162.
- There is no camera shake.

## Files
- `js/court.js` – courts, hoop, environments (Pro Arena, Street Park, Beach Court, Playground)
- `js/player.js` – jointed 3D player model, cosmetics, procedural animation
- `js/ball.js` – ball physics (floor, rim, backboard, walls, scoring)
- `js/game.js` – match rules, possession, shooting, dribble moves, slaps, blocks, snapshots
- `js/ai.js` – bot AI (Easy / Medium / Hard)
- `js/main.js` – menus, HUD, input, camera, tutorial, auto quality, online flow
- `js/input.js` – touch controls and gamepad support
- `js/splash.js` – water splash out of the net on made threes (one pooled particle object)
- `js/data.js` – cosmetics catalog, rarities, save data (localStorage)
- `js/thumbs.js` – item thumbnails rendered from the 3D model
- `server.ts` – static file server + room matchmaking

There is no currency: every skin, item and court is free. Your outfit, team, settings and record are saved in the browser's localStorage.
