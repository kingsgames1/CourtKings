// App shell: renderer, menus, input, HUD, match lifecycle, online play.
import * as THREE from '../vendor/three.module.min.js';
import { CATALOG, SLOTS, RARITY, COURTS, BOTS, BOT_LOOKS, LOGO_SHAPES, LOGO_ICONS, JERSEY_DESIGNS, Save, findItem } from './data.js';
import { buildCourt, HOOP, BASELINE2_X, pastHalf, DEEP_D, DEEP_GREEN } from './court.js';
import { itemThumb } from './thumbs.js';
import { virt, initTouch, pollGamepad } from './input.js';
import { Splash } from './splash.js';
import { GreenFx } from './fx.js';
import { Match, Athlete, newCtrl } from './game.js';
import { Bot } from './ai.js';
import { Net } from './net.js';
import { SFX, unlockAudio, setVolume } from './audio.js';
import { logoDataURL, drawLogo } from './paint.js';

const save = Save.load();
save.look.number = save.team.number; // your jersey shows your team number
const S = save.settings;
setVolume(S.volume);

// ---------------- renderer / scene ----------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: S.quality !== 'low', powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
let court = null;
const splash = new Splash(scene);
const greenFx = new GreenFx(scene);

let lowScale = 0.7; // render scale on Low; auto quality can lower it further
function shadowsOn() { return S.shadows && S.quality !== 'low'; }
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  const pr = S.quality === 'low' ? Math.min(dpr, 1) * lowScale : S.quality === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = shadowsOn();
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1.3 ? 52 : 42;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function loadCourt(id, full = false) {
  if (court) { scene.remove(court.root); court.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); }); }
  court = buildCourt(id, save.team, S.quality, full);
  court.sun.castShadow = shadowsOn();
  scene.add(court.root);
  scene.background = court.background;
  scene.fog = court.fog;
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}

// ---------------- helpers ----------------
const $ = id => document.getElementById(id);
const fmtClock = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return t < 10 ? t.toFixed(1) : `${m}:${String(s).padStart(2, '0')}`; };
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms); }
function persist() { Save.save(); refreshMenu(); }
function refreshMenu() {
  $('mName').textContent = save.name;
  $('mRecord').textContent = `Record ${save.stats.wins} – ${save.stats.losses}`;
}
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function teamUniform(team, kind) {
  const home = kind !== 'away';
  return {
    color: home ? team.primary : team.secondary, trim: home ? team.secondary : team.primary, accent: team.accent,
    design: team.design, number: team.number, shorts: home ? team.primary : team.secondary, shortsTrim: home ? team.secondary : team.primary,
  };
}
function myUniform() { return save.team.useUniform ? teamUniform(save.team, save.team.uniform) : null; }
function myProfile() { return { name: save.name, look: save.look, team: save.team, uniform: myUniform(), game: { court: save.court, full: !!S.full, minutes: S.minutes, size: app.partySize || 1 } }; }

const BOT_TEAMS = {
  easy:   { name: 'Rookies', abbr: 'ROO', primary: '#18804a', secondary: '#ffffff', accent: '#ffd23f', shape: 'circle', icon: 'ball', letter: 'R', design: 'solid', number: 4 },
  medium: { name: 'Slicks', abbr: 'SLK', primary: '#1f4fd6', secondary: '#ffffff', accent: '#29d9ff', shape: 'diamond', icon: 'bolt', letter: 'S', design: 'panels', number: 11 },
  hard:   { name: 'Aces', abbr: 'ACE', primary: '#121212', secondary: '#ffc93c', accent: '#e0433a', shape: 'star', icon: 'flame', letter: 'A', design: 'stripes', number: 1 },
};

// ---------------- input ----------------
const keys = new Set();
const edges = new Set();
// Rebindable keys. The game reads each action's built-in code (the default key); the key you
// picked in Settings is translated to it here, so touch, gamepad and online play are unchanged.
const ACTIONS = [
  ['up', 'KeyW', 'Move up'], ['down', 'KeyS', 'Move down'], ['left', 'KeyA', 'Move left'], ['right', 'KeyD', 'Move right'],
  ['shoot', 'KeyE', 'Shoot (hold)'], ['jump', 'Space', 'Jump · block · dunk'], ['move', 'KeyQ', 'Dribble move'],
  ['slapO', 'KeyL', 'Slap defender (with ball)'], ['slapD', 'KeyF', 'Slap / steal (defense)'],
  ['pass', 'Digit1', 'Pass / call for ball (2v2)'], ['reset', 'KeyR', 'Reset ball (practice)'],
];
const EXTRA_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Numpad1']; // keep working unless you bind them to something
const RESERVED_KEYS = new Set(['Escape', 'KeyH']); // pause and hide controls
const keyMap = new Map(); // key you press -> built-in code
function keyOf(id) { const a = ACTIONS.find(x => x[0] === id); return (S.keys && S.keys[id]) || a[1]; }
function rebuildKeyMap() {
  keyMap.clear();
  for (const c of EXTRA_KEYS) keyMap.set(c, c);
  for (const [id, def] of ACTIONS) keyMap.set(keyOf(id), def);
  keys.clear(); edges.clear();
}
function keyName(code) {
  const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  if (arrows[code]) return arrows[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
  return code.replace(/(Left|Right)$/, m => m === 'Left' ? ' (L)' : ' (R)');
}
const kb = id => `<kbd>${keyName(keyOf(id))}</kbd>`;
let rebinding = null; // action id waiting for a key in Settings
window.addEventListener('keydown', e => {
  unlockAudio();
  if (rebinding) { e.preventDefault(); finishRebind(e.code); return; }
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.code === 'Escape' && app.state === 'game') { togglePause(); return; }
  if (e.code === 'KeyH' && app.state === 'game') { guideHidden = !guideHidden; guideAuto = 0; return; } // your choice sticks
  const code = keyMap.get(e.code);
  if (!code) return;
  if (app.state === 'game') e.preventDefault();
  if (!e.repeat) edges.add(code);
  keys.add(code);
});
window.addEventListener('keyup', e => { const code = keyMap.get(e.code); if (code) keys.delete(code); });
rebuildKeyMap();
// analog stick (touch joystick or gamepad) overrides the digital direction when it's in use
function stick(c) { if (Math.hypot(virt.mx, virt.mz) > 0.01) { c.mx = virt.mx; c.mz = virt.mz; } }
window.addEventListener('blur', () => keys.clear());
window.addEventListener('pointerdown', unlockAudio);

// Fills a ctrl object from the keyboard. Controls depend on whether we hold the ball.
function readKeyboard(a, c) {
  const k = code => keys.has(code) ? 1 : 0;
  c.mx = Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft'));
  c.mz = Math.max(k('KeyS'), k('ArrowDown')) - Math.max(k('KeyW'), k('ArrowUp'));
  stick(c);
  const shooting = a.action === 'shoot' || a.action === 'layup';
  c.shoot = shooting ? keys.has('KeyE') : (edges.has('KeyE') && a.hasBall);
  if (edges.has('Space')) c.jump = true;
  if (edges.has('Digit1') || edges.has('Numpad1')) c.pass = true;
  if (a.hasBall) {
    if (edges.has('KeyQ')) c.dribble = true;
    if (edges.has('KeyL')) c.slap = true;
  } else if (edges.has('KeyF')) c.slap = true;
}

// ---------------- app state ----------------
const app = { partySize: 1, state: 'menu', match: null, local: null, bot: null, paused: false, mode: null, diff: null, net: null, role: null, opp: null, rematch: { me: false, them: false }, startOffense: 0, party: null };
let guideHidden = false;
let guideAuto = 0; // seconds left before the controls guide hides itself
let netAnim = 0;
let rimAnim = 0;
let animHoop = 0;

// menu preview: a practice match with a lone player dribbling
let preview = null;
function buildPreview() {
  if (preview) preview.dispose();
  preview = new Match(scene, { mode: 'practice', ballDesign: save.look.ball });
  const a = preview.addAthlete(new Athlete(0, save.name, true));
  a.model.applyLook(save.look, myUniform(), '#ffa21f');
  a.model.setShadows(shadowsOn());
  preview.start();
  a.pos.set(-1.5, 0, 2.2);
  a.lockFacing = 0.35; a.lobby = true;
  preview.ball.mesh.castShadow = shadowsOn();
  setLineup(partyFriend());
}
// party lineup: your friend stands next to you on the menu court
function partyFriend() { const p = app.party; return p ? p.members[1 - p.you] : null; }
function setLineup(profile) {
  if (!preview) return;
  const old = preview.athletes[1];
  if (old) { preview.scene.remove(old.model.root, old.model.decals); preview.athletes.length = 1; }
  if (!profile) return;
  const me = preview.athletes[0];
  const f = new Athlete(1, profile.name || 'Friend', false);
  f.model.applyLook(profile.look || BOT_LOOKS.medium, profile.uniform || null, '#29d9ff');
  f.model.setShadows(shadowsOn());
  f.lobby = true;
  preview.addAthlete(f);
  f.pos.set(me.pos.x + 1.4, 0, me.pos.z - 0.35);
  f.lockFacing = -0.15;
}
function previewLook(look, uniform) {
  if (!preview) return;
  preview.athletes[0].model.applyLook(look, uniform === undefined ? myUniform() : uniform, '#ffa21f');
  preview.ball.setDesign(look.ball);
}

// ---------------- screens ----------------
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('on'));
  if (id) $('scr-' + id).classList.add('on');
  app.screen = id;
}
// Download: saves the one-file build (from GitHub Pages) as "Court Kings.html",
// which opens with a double-click. Hidden when already playing from that file.
const DOWNLOAD_URL = 'https://kingsgames1.github.io/courtkings-game/index.html';
const dlBtn = $('mDownload');
if (location.protocol === 'file:') dlBtn.hidden = true;
dlBtn.addEventListener('click', async () => {
  SFX.click();
  const label = dlBtn.textContent;
  dlBtn.textContent = 'Downloading…';
  try {
    const res = await fetch(DOWNLOAD_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: 'Court Kings.html' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    window.open(DOWNLOAD_URL, '_blank');
  }
  dlBtn.textContent = label;
});
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
  SFX.click();
  const go = b.dataset.go;
  if (go === 'tutorial') return startTutorial();
  if ((go === 'practice' || go === 'play') && !S.tutorialDone) return askTutorial(go);
  if (go === 'practice') return startPractice();
  if (app.screen === 'team') previewLook(save.look);
  if (app.screen === 'team' && teamDirty) { teamDirty = false; loadCourt(save.court); }
  if (go === 'customize') openCustomize('main');
  if (go === 'team') openTeam();
  if (go === 'settings') openSettings();
  if (go === 'play') openPlay();
  show(go);
}));

// ---------------- play screen ----------------
document.querySelectorAll('.diffb').forEach(b => b.addEventListener('click', () => { SFX.click(); startBotMatch(b.dataset.diff); }));
document.querySelectorAll('#sizeSeg button').forEach(b => b.addEventListener('click', () => { SFX.click(); S.full = b.dataset.v === 'full'; persist(); openPlay(); }));
function openPlay() {
  const list = $('courtList'); list.innerHTML = '';
  for (const c of COURTS) {
    const el = document.createElement('button');
    el.className = 'court' + (save.court === c.id ? ' sel' : '');
    el.innerHTML = `<div><b>${c.name}</b><small>${c.desc}</small></div><span class="chk"></span>`;
    el.onclick = () => { SFX.click(); save.court = c.id; persist(); loadCourt(c.id); openPlay(); };
    list.appendChild(el);
  }
  document.querySelectorAll('#sizeSeg button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'full') === !!S.full));
  $('sizeNote').textContent = S.full
    ? 'Two baskets. Bring the ball up and score at your end. 20-second shot clock.'
    : 'One basket. Take it back past the arc after a change of possession. 12-second shot clock.';
  $('netHint').textContent = location.protocol === 'file:' ? 'Online play needs the game server running (see README).' : '';
}

// ---------------- customize ----------------
let curSlot = 'skin', custReturn = 'main';
function openCustomize(ret = 'main') { custReturn = ret; renderSlots(); renderItems(); }
$('bCustBack').addEventListener('click', () => {
  SFX.click(); previewLook(save.look, null);
  if (custReturn === 'party' && app.party) { sendProfile(); return show('party'); }
  show('main');
});
function renderSlots() {
  const t = $('slotTabs'); t.innerHTML = '';
  for (const [id, name] of SLOTS) {
    const b = document.createElement('button'); b.textContent = name; if (id === curSlot) b.className = 'on';
    b.onclick = () => { SFX.click(); curSlot = id; renderSlots(); renderItems(); };
    t.appendChild(b);
  }
}
function renderItems() {
  const g = $('itemGrid'); g.innerHTML = '';
  for (const item of CATALOG[curSlot]) {
    const eq = save.look[curSlot] === item.id;
    const el = document.createElement('button');
    el.className = 'item' + (eq ? ' eq' : '');
    el.style.setProperty('--rc', RARITY[item.rarity].color);
    el.title = `${item.name} · ${RARITY[item.rarity].name}`;
    el.innerHTML = `<img class="th" alt=""><b>${item.name}</b>${eq ? '<span class="eqmark"></span>' : ''}`;
    el.onclick = () => { SFX.click(); save.look[curSlot] = item.id; persist(); previewLook(save.look, null); renderItems(); };
    g.appendChild(el);
  }
  // thumbnails render in small batches so the panel opens instantly
  const imgs = [...g.querySelectorAll('img.th')], items = CATALOG[curSlot], slot = curSlot;
  let i = 0;
  const step = () => {
    if (slot !== curSlot || !imgs[i] || !imgs[i].isConnected) return;
    for (let n = 0; n < 4 && i < imgs.length; n++, i++) imgs[i].src = itemThumb(slot, items[i].id, save.look);
    if (i < imgs.length) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  renderInfo();
}
function renderInfo() {
  const item = findItem(curSlot, save.look[curSlot]);
  const r = RARITY[item.rarity];
  const uniNote = (curSlot === 'jersey' || curSlot === 'shorts') && save.team.useUniform ? '<div class="muted small">"Wear team uniform" is on in My Team, so matches use your team colors instead of this. Turn it off there to wear this in matches.</div>' : '';
  $('itemInfo').innerHTML = `<div class="meta"><b>${item.name}</b><div class="rar" style="color:${r.color}">${r.name}</div>${uniNote}</div>`;
}

// ---------------- team ----------------
let teamDirty = false;
function openTeam() {
  const T = save.team;
  $('tName').value = T.name; $('tAbbr').value = T.abbr; $('tNum').value = T.number;
  $('tPri').value = T.primary; $('tSec').value = T.secondary; $('tAcc').value = T.accent;
  $('tLetter').value = T.letter; $('tUse').checked = T.useUniform;
  chips('tShape', LOGO_SHAPES, T.shape, v => { T.shape = v; teamChanged(); });
  chips('tIcon', LOGO_ICONS, T.icon, v => { T.icon = v; teamChanged(); });
  chips('tDesign', JERSEY_DESIGNS, T.design, v => { T.design = v; teamChanged(); });
  chips('tUni', ['home', 'away'], T.uniform, v => { T.uniform = v; teamChanged(); });
  drawTeamLogo();
  previewLook(save.look, teamUniform(T, T.uniform));
}
function chips(id, values, cur, onPick) {
  const el = $(id); el.innerHTML = '';
  for (const v of values) {
    const b = document.createElement('button'); b.textContent = v.toUpperCase(); if (v === cur) b.className = 'on';
    b.onclick = () => { SFX.click(); el.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); onPick(v); };
    el.appendChild(b);
  }
}
function drawTeamLogo() {
  const c = $('logoCanvas'), g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  drawLogo(g, save.team, 80, 80, 66);
  $('tLetterWrap').style.display = save.team.icon === 'letter' ? '' : 'none';
}
function teamChanged() {
  save.look.number = save.team.number;
  const T = save.team;
  T.name = $('tName').value.trim() || 'Team'; T.abbr = ($('tAbbr').value.trim() || T.name.slice(0, 3)).toUpperCase();
  T.number = Math.max(0, Math.min(99, parseInt($('tNum').value, 10) || 0));
  T.primary = $('tPri').value; T.secondary = $('tSec').value; T.accent = $('tAcc').value;
  T.letter = ($('tLetter').value.trim() || T.name[0] || 'K').toUpperCase(); T.useUniform = $('tUse').checked;
  teamDirty = true; persist(); drawTeamLogo();
  previewLook(save.look, teamUniform(T, T.uniform));
}
['tName', 'tAbbr', 'tNum', 'tPri', 'tSec', 'tAcc', 'tLetter', 'tUse'].forEach(id => $(id).addEventListener('input', teamChanged));

// ---------------- settings ----------------
function openSettings() {
  $('sName').value = save.name; $('sQuality').value = S.quality; $('sShadows').checked = S.shadows;
  $('sFps').checked = S.fps; $('sFpsCap').value = String(S.fpsCap || 0); $('sAuto').checked = S.autoQ; $('sMinutes').value = String(S.minutes); $('sVol').value = S.volume;
  rebinding = null; renderKeys();
}
$('sName').addEventListener('input', () => { save.name = $('sName').value.trim().slice(0, 14) || 'Player'; persist(); });
$('sQuality').addEventListener('change', () => { S.quality = $('sQuality').value; S.autoQ = false; $('sAuto').checked = false; persist(); // your pick sticks: no more auto-adjusting
  applyQuality(); loadCourt(save.court); buildPreview(); toast('Graphics updated'); });
$('sShadows').addEventListener('change', () => { S.shadows = $('sShadows').checked; persist(); applyQuality(); loadCourt(save.court); buildPreview(); });
$('sFps').addEventListener('change', () => { S.fps = $('sFps').checked; persist(); });
$('sFpsCap').addEventListener('change', () => { S.fpsCap = +$('sFpsCap').value; persist(); });
$('sAuto').addEventListener('change', () => { S.autoQ = $('sAuto').checked; persist(); });
$('sMinutes').addEventListener('change', () => { S.minutes = Number($('sMinutes').value); persist(); });
// keybinds: click a key, then press the new one. A key already in use swaps with it.
function renderKeys() {
  $('sKeys').innerHTML = ACTIONS.map(([id, def, label]) =>
    `<div class="keyrow"><span>${label}</span><button class="keybtn${rebinding === id ? ' wait' : ''}${keyOf(id) !== def ? ' changed' : ''}" data-act="${id}">${rebinding === id ? 'Press a key…' : keyName(keyOf(id))}</button></div>`).join('');
}
$('sKeys').addEventListener('click', e => {
  const b = e.target.closest('.keybtn'); if (!b) return; b.blur(); // so Space/Enter can be picked as a key
  rebinding = rebinding === b.dataset.act ? null : b.dataset.act; renderKeys();
});
function finishRebind(code) {
  const id = rebinding; rebinding = null;
  if (code === 'Escape') { renderKeys(); return; } // cancel
  if (RESERVED_KEYS.has(code)) { toast(`${keyName(code)} is used for ${code === 'Escape' ? 'pause' : 'hide controls'}`); renderKeys(); return; }
  const old = keyOf(id);
  const other = ACTIONS.find(([o]) => o !== id && keyOf(o) === code);
  const set = (a, c) => { const def = ACTIONS.find(x => x[0] === a)[1]; if (c === def) delete S.keys[a]; else S.keys[a] = c; };
  set(id, code);
  if (other) { set(other[0], old); toast(`Swapped with ${other[2]}`); }
  persist(); rebuildKeyMap(); renderKeys();
}
$('bKeysReset').addEventListener('click', () => { S.keys = {}; rebinding = null; persist(); rebuildKeyMap(); renderKeys(); toast('Keys reset'); });
$('sVol').addEventListener('input', () => { S.volume = Number($('sVol').value); setVolume(S.volume); persist(); });
// two-click confirm (browser confirm() popups are blocked on some hosts)
let resetArm = 0;
$('bResetSave').addEventListener('click', e => {
  const b = e.currentTarget;
  if (performance.now() - resetArm < 4000) { try { localStorage.removeItem('courtkings_save_v1'); } catch (er) {} location.reload(); return; }
  resetArm = performance.now(); const was = b.textContent; b.textContent = 'Click again to reset everything';
  setTimeout(() => { b.textContent = was; resetArm = 0; }, 4000);
});

// ---------------- matches ----------------
function clearMatch() {
  if (app.match) app.match.dispose();
  app.match = null; app.local = null; app.bot = null; app.bots = null; app.paused = false;
  $('hud').hidden = true; $('meter').hidden = true; $('labels').innerHTML = '';
}

function makeAthlete(id, name, look, uniform, ring) {
  const a = new Athlete(id, name, id === 0);
  a.model.applyLook(look, uniform, ring);
  a.model.setShadows(shadowsOn());
  return a;
}

function enterGame(match, mode) {
  if (preview) { preview.dispose(); preview = null; }
  if (!court || court.full !== match.full || court.id !== (match.courtId || save.court)) loadCourt(match.courtId || save.court, match.full);
  app.match = match; app.mode = mode; app.state = 'game'; app.paused = false;
  match.ball.mesh.castShadow = shadowsOn();
  show(null);
  $('hud').hidden = false;
  $('practiceStats').hidden = mode !== 'practice';
  document.body.classList.toggle('practice', mode === 'practice');
  guideHidden = false; guideAuto = 15; // show the controls at the start of each match, then get out of the way
  document.body.classList.toggle('twos', (match.size || 1) > 1);
  $('scoreboard').style.display = mode === 'practice' ? 'none' : '';
  edges.clear();
}

function setupScoreboard(names, teams) {
  for (let i = 0; i < 2; i++) {
    $('sbName' + i).textContent = names[i];
    $('sbTeam' + i).textContent = teams[i] ? teams[i].name : '';
    $('sbLogo' + i).src = teams[i] ? logoDataURL(teams[i], 80) : '';
    $('sbLogo' + i).hidden = !teams[i];
    $('sbBar' + i).style.background = teams[i] ? teams[i].primary : (i ? '#29d9ff' : '#ff7a1a');
  }
}

function startBotMatch(diff) {
  clearMatch(); app.qOpp = null;
  app.diff = diff; app.mode = 'bot';
  const m = new Match(scene, { mode: 'bot', minutes: S.minutes, ballDesign: save.look.ball, startOffense: app.startOffense, full: S.full });
  const me = m.addAthlete(makeAthlete(0, save.name, save.look, myUniform(), '#ffa21f'));
  const bt = BOT_TEAMS[diff];
  const botUni = teamUniform(bt, save.team.useUniform && save.team.uniform === 'away' ? 'home' : 'away');
  const bot = m.addAthlete(makeAthlete(1, BOTS[diff].name, BOT_LOOKS[diff], botUni, '#29d9ff'));
  app.local = me; app.bot = new Bot(m, bot, diff);
  setupScoreboard([save.name, BOTS[diff].name], [save.team, bt]);
  m.start();
  enterGame(m, 'bot');
}

// ---------------- Quick Match: a random 5-15 s search, then an opponent with a generated
// name, outfit, team and skill level. Opponents are bots; there is no real queue.
const TAG_A = ['Swish', 'Hoop', 'Dime', 'Court', 'Clutch', 'Ankle', 'Buckets', 'Splash', 'Rim', 'Fade', 'Glass', 'Board', 'Handles', 'Crossover', 'Downtown', 'Paint', 'Brick', 'Euro', 'Jelly', 'Posterz'];
const TAG_B = ['King', 'God', 'Lord', 'Boy', 'Kid', 'Goat', 'Wizard', 'Machine', 'Master', 'Demon', 'Bandit', 'Ghost', 'Hunter', 'Breaker', 'Szn', 'Mamba', 'Jr', 'Baby', 'Chef', 'Legend'];
const FIRST = ['jay', 'marco', 'deon', 'tyler', 'luis', 'kev', 'andre', 'mason', 'omar', 'jalen', 'nico', 'drew', 'isaiah', 'leo', 'trey', 'sam', 'malik', 'eli', 'zion', 'chris'];
const TEAM_NAMES = [['Hawks', 'HWK'], ['Vipers', 'VIP'], ['Storm', 'STM'], ['Ballers', 'BLR'], ['Titans', 'TTN'], ['Blaze', 'BLZ'], ['Wolves', 'WLF'], ['Rockets', 'RKT'], ['Ghosts', 'GHO'], ['Kings', 'KNG'], ['Sharks', 'SHK'], ['Hornets', 'HRN']];
const TEAM_COLORS = [['#c8242a', '#ffffff'], ['#1f4fd6', '#ffffff'], ['#16784a', '#f2d04b'], ['#121212', '#ffc93c'], ['#6b2fb3', '#ffd23f'], ['#0f8f8a', '#ffffff'], ['#ff7a1a', '#1a1a1a'], ['#6e1a2b', '#e8c36a'], ['#6cb8f0', '#0d2a52']];
const pick = a => a[Math.floor(Math.random() * a.length)];
function randomTag() {
  const r = Math.random(), n = Math.random() < 0.5 ? String(Math.floor(Math.random() * 99) + 1) : '';
  if (r < 0.4) return (pick(TAG_A) + pick(TAG_B) + n).slice(0, 14);
  if (r < 0.75) return (pick(FIRST) + (Math.random() < 0.5 ? '_' : '') + (n || String(Math.floor(Math.random() * 999)))).slice(0, 14);
  return (pick(FIRST) + pick(TAG_B).toLowerCase() + n).slice(0, 14);
}
function randomOpponent() {
  const look = {};
  for (const slot of Object.keys(CATALOG)) {
    const items = CATALOG[slot];
    // most people wear no head item or gear; keep it believable
    if ((slot === 'accessory' || slot === 'gear' || slot === 'beard') && Math.random() < 0.55) { look[slot] = 'none'; continue; }
    look[slot] = pick(items).id;
  }
  const [tn, ab] = pick(TEAM_NAMES), [pc, sc] = pick(TEAM_COLORS);
  const team = { name: tn, abbr: ab, primary: pc, secondary: sc, accent: sc, shape: pick(LOGO_SHAPES), icon: pick(LOGO_ICONS), letter: tn[0], design: pick(JERSEY_DESIGNS), number: Math.floor(Math.random() * 99) };
  look.number = team.number;
  // skill: centred on your own win rate, with a random spread so every opponent plays a bit differently
  const st = save.stats, games = st.wins + st.losses;
  const rate = games ? st.wins / games : 0.5;
  const skill = Math.max(0, Math.min(1, 0.25 + rate * 0.5 + (Math.random() - 0.5) * 0.45));
  const lerp = (k, a, b) => a + (b - a) * k;
  const E = BOTS.easy, H = BOTS.hard, jit = () => 1 + (Math.random() - 0.5) * 0.16;
  const P = {
    name: '', react: lerp(skill, E.react, H.react) * jit(), err: lerp(skill, E.err, H.err) * jit(), speed: Math.min(1, lerp(skill, E.speed, H.speed) * jit()),
    stealRate: lerp(skill, E.stealRate, H.stealRate) * jit(), contest: Math.min(1, lerp(skill, E.contest, H.contest) * jit()),
    moveRate: lerp(skill, E.moveRate, H.moveRate) * jit(), guard: lerp(skill, E.guard, H.guard) * jit(),
  };
  return { name: randomTag(), look, team, P, diff: skill < 0.35 ? 'easy' : skill < 0.7 ? 'medium' : 'hard' };
}
const search = { timer: null, tick: null };
function stopSearch() { clearTimeout(search.timer); clearInterval(search.tick); search.timer = search.tick = null; }
function startSearch() {
  stopSearch();
  show('wait');
  $('waitTitle').textContent = 'Finding a match';
  const t0 = performance.now(), wait = 5000 + Math.random() * 10000; // always random, 5-15 s
  const upd = () => { const s = Math.floor((performance.now() - t0) / 1000); $('waitMsg').textContent = `Searching for players…  0:${String(s).padStart(2, '0')}`; };
  upd(); search.tick = setInterval(upd, 250);
  search.timer = setTimeout(() => {
    clearInterval(search.tick);
    $('waitTitle').textContent = 'Match found';
    SFX.whistle && SFX.whistle();
    const opp = randomOpponent();
    $('waitMsg').textContent = `vs ${opp.name}`;
    search.timer = setTimeout(() => { search.timer = null; startQuickMatch(opp); }, 1200);
  }, wait);
}
function startQuickMatch(opp) {
  clearMatch();
  app.diff = opp.diff; app.mode = 'bot'; app.qOpp = opp;
  const m = new Match(scene, { mode: 'bot', minutes: S.minutes, ballDesign: save.look.ball, startOffense: app.startOffense, full: S.full });
  const me = m.addAthlete(makeAthlete(0, save.name, save.look, myUniform(), '#ffa21f'));
  const uni = save.team.useUniform ? teamUniform(opp.team, save.team.uniform === 'away' ? 'home' : 'away') : null;
  const bot = m.addAthlete(makeAthlete(1, opp.name, opp.look, uni, '#29d9ff'));
  app.local = me; app.bot = new Bot(m, bot, opp.diff, opp.P);
  setupScoreboard([save.name, opp.name], [save.team, opp.team]);
  m.start();
  enterGame(m, 'bot');
}

function startPractice(quiet) {
  clearMatch();
  const m = new Match(scene, { mode: 'practice', ballDesign: save.look.ball });
  const me = m.addAthlete(makeAthlete(0, save.name, save.look, myUniform(), '#ffa21f'));
  app.local = me;
  m.start();
  enterGame(m, 'practice');
  if (!quiet) toast(virt.touch ? 'Practice: no clock, no defender. Tap Ball to get it back.' : `Practice: no clock, no defender. Press ${keyName(keyOf('reset'))} to get the ball back.`);
}

// ---------------- tutorial: a short hands-on walkthrough in practice mode, skippable any time ----------------
const tut = { on: false, step: 0, t: 0, prog: 0, done: false };
const TUT = [
  { kb: () => `Move with ${kb('up')}${kb('left')}${kb('down')}${kb('right')} or the arrow keys.`, touch: 'Drag the stick on the left to move.' },
  { kb: () => `Press ${kb('move')} for a dribble move. Hold ${kb('left')} or ${kb('right')} with it to cross over. Chain different moves back to back for a combo.`, touch: 'Tap <b>Move</b> for a dribble move. Push the stick sideways with it to cross over. Chain different moves back to back for a combo.' },
  { kb: () => `Hold ${kb('shoot')} to shoot and let go when the meter is at the top, in the <b style="color:#38d878">green</b>.`, touch: 'Hold <b>Shoot</b> and let go when the meter is at the top, in the <b style="color:#38d878">green</b>.' },
  { kb: () => `Run at the rim and press ${kb('jump')} twice quickly to dunk. ${kb('reset')} gets the ball back.`, touch: 'Run at the rim and tap <b>Jump</b> twice quickly to dunk. <b>Ball</b> gets the ball back.' },
  { kb: () => `On defense, stay in front to cut off the drive. Jump with the shooter to contest or block, and ${kb('slapD')} reaches for a steal (go for the ball side). A missed slap slows you down, and biting on a combo can put you on the floor.`,
    touch: 'On defense, stay in front to cut off the drive. <b>Jump</b> with the shooter to contest or block, and <b>Steal</b> reaches for the ball (go for the ball side). A missed slap slows you down, and biting on a combo can put you on the floor.', card: true },
];
function askTutorial(next) { tut.next = next; show('tutask'); }
function finishTutorial(skipped) {
  S.tutorialDone = true; persist();
  tut.on = false; $('tut').hidden = true;
  if (!skipped) toast("Tutorial done. You're ready!");
}
function startTutorial() {
  startPractice(true);
  tut.on = true; tut.step = 0; tut.t = 0; tut.prog = 0; tut.done = false;
  renderTut();
}
function renderTut() {
  const st = TUT[tut.step], last = tut.step === TUT.length - 1;
  $('tut').hidden = false;
  $('tutStep').textContent = `${tut.step + 1} / ${TUT.length}`;
  $('tutText').innerHTML = virt.touch ? st.touch : st.kb();
  $('tutBar').style.width = (tut.done || st.card ? 100 : Math.round(tut.prog * 100)) + '%';
  $('tutNext').hidden = !(tut.done || st.card || tut.t > 15);
  $('tutNext').textContent = last ? 'Finish' : (tut.done ? 'Next' : 'Skip step');
  $('tutNext').classList.toggle('primary', tut.done || !!st.card);
}
function tutAdvance() {
  if (tut.step >= TUT.length - 1) { finishTutorial(false); return; }
  tut.step++; tut.t = 0; tut.prog = 0; tut.done = false; renderTut();
}
function tutDone() { if (!tut.done) { tut.done = true; SFX.click(); renderTut(); setTimeout(() => { if (tut.on && tut.done) tutAdvance(); }, 1100); } }
function tutUpdate(dt, evs) {
  if (!tut.on || app.mode !== 'practice') return;
  const a = app.local, before = tut.t > 15;
  tut.t += dt;
  if (tut.step === 0 && !tut.done) {
    if (Math.hypot(a.vel.x, a.vel.z) > 1.5) tut.prog = Math.min(1, tut.prog + dt / 1.2);
    if (tut.prog >= 1) tutDone(); else renderTut();
  }
  for (const e of evs) {
    if (e.id !== undefined && e.id !== a.id) continue;
    if (tut.step === 1 && e.type === 'move') tutDone();
    if (tut.step === 2 && e.type === 'release') tutDone();
    if (tut.step === 3 && (e.type === 'dunkStart' || (e.type === 'score' && e.quality === 'dunk'))) tutDone();
  }
  if (!before && tut.t > 15) renderTut();
}
$('tutNext').addEventListener('click', () => { SFX.click(); tutAdvance(); });
$('tutSkip').addEventListener('click', () => { SFX.click(); finishTutorial(true); });
$('bTutStart').addEventListener('click', () => { SFX.click(); startTutorial(); });
$('bTutSkip').addEventListener('click', () => {
  SFX.click(); S.tutorialDone = true; persist();
  if (tut.next === 'practice') startPractice(); else { show('main'); openPlay(); }
});

function backToMenu() {
  if (tut.on) { tut.on = false; $('tut').hidden = true; }
  if (app.net && (app.role || app.party)) { app.net.send({ t: 'leave' }); }
  app.role = null; app.opp = null; app.party = null;
  toMenuScene();
  show('main');
}
function toMenuScene() {
  clearMatch();
  app.state = 'menu';
  if (!court || court.full || court.id !== save.court) loadCourt(save.court, false);
  buildPreview();
  refreshMenu();
}
// party matches end back in the party lobby (the room stays open)
function backToParty() {
  app.role = null; app.opp = null; app.pbots = null;
  toMenuScene();
  renderParty();
  show('party');
}

function togglePause() {
  if (app.state !== 'game') return;
  if (app.screen === 'over') return;
  if (app.screen === 'pause') { show(null); app.paused = false; return; }
  show('pause');
  const online = app.mode === 'host' || app.mode === 'guest';
  app.paused = !online;
  $('pauseNote').textContent = online ? 'Online matches keep running while this menu is open.' : '';
}
$('pauseBtn').addEventListener('click', togglePause);
$('bResume').addEventListener('click', togglePause);
$('bQuit').addEventListener('click', () => {
  if (app.mode === 'practice') {
    const p = app.match.practice;
    save.stats.practiceMakes += p.made; save.stats.practiceAttempts += p.att;
    if (p.att) toast(`Practice: ${p.made}/${p.att} made`);
    persist();
  }
  if (app.party && (app.mode === 'host' || app.mode === 'guest')) { app.net.relay({ k: 'quit' }); return backToParty(); }
  backToMenu();
});

// ---------------- events -> feedback ----------------
function popup(text, color = '#ffffff') {
  const p = $('popup'); p.textContent = text; p.style.color = color;
  p.classList.remove('show'); void p.offsetWidth; p.classList.add('show');
}
function feed(text, color = '#fff') {
  const f = $('feed'); const d = document.createElement('div'); d.className = 'fd'; d.textContent = text; d.style.color = color;
  f.appendChild(d); setTimeout(() => d.remove(), 1600);
  while (f.children.length > 3) f.firstChild.remove();
}
function moveFeed(text, color) { // dribble move names go in the corner, not the middle of the screen
  const f = $('moveFeed'); const d = document.createElement('div'); d.className = 'mf'; d.textContent = text; if (color) d.style.color = color;
  f.appendChild(d); setTimeout(() => d.remove(), 1300);
  while (f.children.length > 3) f.firstChild.remove();
}
function tooFarHint() {
  const now = performance.now();
  if (now - (tooFarHint.t || 0) < 1200) return; tooFarHint.t = now;
  popup('Too far. Cross half court to shoot', '#ff4a3a');
}
function countdownShow(text) { const c = $('countdown'); c.textContent = text; c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick'); clearTimeout(countdownShow.h); countdownShow.h = setTimeout(() => c.textContent = '', 900); }

function handleEvents(list, localId) {
  const m = app.match;
  const nameOf = id => (m.athletes[id] ? m.athletes[id].name : '');
  const mine = id => id === localId;
  const myTeam = m.athletes[localId] ? m.athletes[localId].team : localId;
  const ours = id => (m.athletes[id] ? m.athletes[id].team : id) === myTeam;
  for (const e of list) {
    switch (e.type) {
      case 'countdown': countdownShow(String(e.n)); SFX.beep(false); break;
      case 'tooFar': if (mine(e.id)) tooFarHint(); break;
      case 'toss': SFX.whistle(); feed('Jump ball!', '#fff'); break;
      case 'tipWon': feed(mine(e.id) ? 'You won the tip' : `${nameOf(e.id)} won the tip`, mine(e.id) ? '#38d878' : '#bbb'); break;
      case 'checkHold': feed('Ball checked', '#fff'); break;
      case 'posterized': SFX.roar(); SFX.board(); m.excite = 2.4; break;
      case 'go': countdownShow('GO'); SFX.whistle(); break;
      case 'release':
        SFX.release(e.quality);
        if (e.quality === 'green') greenFx.start(m.ball); // green flames wrap the ball on a perfect release
        if (mine(e.id)) popup(e.quality === 'green' ? 'PERFECT!' : e.quality === 'yellow' ? 'GOOD' : (e.late ? 'TOO LATE' : 'TOO EARLY'), e.quality === 'green' ? '#39ff6a' : e.quality === 'yellow' ? '#ffd23f' : '#ff4a3a');
        break;
      case 'swish': {
        netAnim = 1; animHoop = e.hoop || 0;
        if (e.clean) { SFX.swish(true); SFX.splash(); }                     // nothing but net: swish + splash
        else if (e.rattle) { SFX.rim(); rimAnim = 0.6; setTimeout(() => SFX.swish(false), 110); } // off the rim and in
        else SFX.swish(false);
        const H = court && (court.hoops[animHoop] || court.hoop);
        if (H && e.three) { // water only on made threes
          const p = H.net.getWorldPosition(new THREE.Vector3());
          splash.setScene(scene);
          splash.burst(p.x, p.y - 0.22, p.z, (e.clean !== false ? 60 : 24) * (S.quality === 'low' ? 0.6 : 1) | 0);
        }
        break;
      }
      case 'score':
        SFX.cheer(e.pts === 3 ? 1.3 : 1, e.quality === 'dunk' ? 0 : 0.28); // let the swish be heard first
        if (e.quality === 'dunk') {
          const DUNKS = { windmill: 'Windmill!', legs: 'Between the legs!', spin: '360 slam!', power: 'Slam dunk!' };
          popup(e.poster ? 'Posterized!' : (DUNKS[e.dunkType] || 'Slam dunk!'), ours(e.id) ? '#ff8a1f' : '#29d9ff');
          feed(e.poster ? `${DUNKS[e.dunkType] || 'Slam dunk'} +2` : '+2', '#fff');
        }
        else if (e.practice) feed(e.clean ? `SWISH! +${e.pts}` : `+${e.pts}`, '#39ff6a');
        else popup(`+${e.pts}`, ours(e.id) ? '#ffd23f' : '#29d9ff');
        if (!mine(e.id) && ours(e.id)) feed(`${nameOf(e.id)} scores`, '#38d878');
        if (e.clean && e.quality !== 'dunk' && !e.practice) feed('SWISH!', '#38d878');
        break;
      case 'rim': SFX.rim(); break;
      case 'dunk': SFX.board(); SFX.rim(); SFX.cheer(1.5); rimAnim = 1; netAnim = 1; animHoop = e.hoop || 0; break;
      case 'dunkStart': SFX.jump(); break;
      case 'board': SFX.board(); break;
      case 'bounce': SFX.bounce(e.s / 5); break;
      case 'dribble': SFX.dribble(); break;
      case 'miss': if (e.airball) feed('AIRBALL!', '#ff8a8a'); break;
      case 'block': SFX.slap(); popup(e.dunk ? 'STUFFED!' : 'BLOCKED!', ours(e.id) ? '#39ff6a' : '#ff4a3a'); break;
      case 'steal': SFX.slap(); SFX.stun(); popup(ours(e.id) ? 'STOLEN!' : 'STRIPPED!', ours(e.id) ? '#39ff6a' : '#ff4a3a'); break;
      case 'pass': SFX.dribble(); break;
      case 'call': if (mine(e.id)) feed('Calling for the ball', '#29d9ff'); else if (ours(e.id)) feed(`${nameOf(e.id)} wants the ball. Press 1`, '#29d9ff'); break;
      case 'slapHit': SFX.slap(); SFX.stun(); feed(`${nameOf(e.victim)} STUNNED!`, '#ffd23f'); break;
      case 'whiff': SFX.whiff(); if (mine(e.id)) feed('MISSED THE SLAP – slowed!', '#ff8a8a'); break;
      case 'anklesBroken':
        SFX.crack(); SFX.roar(); m.excite = 2.2;
        moveFeed(ours(e.by) ? `ANKLES BROKEN! ${nameOf(e.id)} hit the floor` : 'Your ankles got broken', ours(e.by) ? '#ff8a1f' : '#ff4a3a');
        break;
      case 'out':
        SFX.whistle();
        if (e.practice) { feed('Out of bounds', '#ff8a8a'); break; }
        popup(e.reason === 'shotclock' ? 'SHOT CLOCK!' : 'OUT OF BOUNDS', '#ff4a3a');
        if (e.reason === 'shotclock') SFX.buzzer();
        feed(`${nameOf(e.to)}'s ball`, '#fff');
        break;
      case 'move':
        SFX.move();
        if (mine(e.id)) {
          moveFeed(e.combo > 1 ? `${e.name} ×${e.combo}${e.smooth ? ' · SMOOTH' : ''}` : e.name, e.smooth && e.combo > 1 ? '#39ff6a' : '#fff');
          if (e.sloppy) moveFeed('Same move again: loose handle!', '#ff8a8a');
          else if (e.combo === 5) moveFeed('COMBO FINISHER', '#ff8a1f');
        }
        break;
      case 'bump': SFX.slap(); if (ours(e.id)) moveFeed('Cut him off', '#39ff6a'); else if (mine(e.victim)) moveFeed('Bumped. Use a move to get by', '#ff8a8a'); break;
      case 'contest':
        if (mine(e.id)) feed(e.level >= 3 ? 'SMOTHERED' : e.level === 2 ? 'Heavily contested' : 'Contested', '#ff8a8a');
        else if (ours(e.id) === false && e.level >= 2) feed(e.level >= 3 ? 'Hand in his face!' : 'Good contest', '#39ff6a');
        break;
      case 'ankles': SFX.cheer(1.2); moveFeed(ours(e.id) ? 'Your ankles got shook' : 'ANKLES!', ours(e.id) ? '#ff4a3a' : '#ff8a1f'); break;
      case 'clear': if (mine(e.id)) feed('TAKE IT BACK! Clear past the arc', '#ff8a8a'); break;
      case 'cleared': if (mine(e.id)) feed('CLEARED – you can score', '#39ff6a'); break;
      case 'noClear': popup('NO CLEAR – NO BASKET', '#ff4a3a'); break;
      case 'check': feed('CHECK BALL', '#fff'); break;
      case 'tenSeconds': SFX.beep(true); break;
      case 'buzzer': SFX.buzzer(); break;
      case 'overtime': popup('OVERTIME!', '#ff8a1f'); feed('Next basket wins', '#fff'); break;
      case 'pickup': if (e.rebound && e.change !== undefined) feed(mine(e.id) ? 'REBOUND' : `${nameOf(e.id)} rebound`, mine(e.id) ? '#39ff6a' : '#bbb'); break;
      case 'jump': SFX.jump(); break;
      case 'gameover': setTimeout(() => showGameOver(e.winner), 1400); break;
    }
  }
}

function showGameOver(winner) {
  if (app.state !== 'game' || !app.match) return;
  const m = app.match, localId = app.local.id;
  const won = winner === (app.local.team ?? localId);
  $('overBanner').textContent = won ? 'Victory' : 'Defeat';
  $('overBanner').className = 'banner' + (won ? '' : ' lose');
  $('overScore').textContent = (m.size || 1) > 1
    ? `${$('sbName0').textContent} ${m.score[0]} – ${m.score[1]} ${$('sbName1').textContent}`
    : `${m.athletes[0].name} ${m.score[0]} – ${m.score[1]} ${m.athletes[1].name}`;
  const rows = [['', ...m.athletes.map(a => a.name)]];
  const st = m.athletes.map(a => a.stats);
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
  rows.push(['Points', ...st.map(s => s.pts)]);
  rows.push(['FG', ...st.map(s => `${s.fgm}/${s.fga} (${pct(s.fgm, s.fga)})`)]);
  rows.push(['3PT', ...st.map(s => `${s.tpm}/${s.tpa}`)]);
  rows.push(['Perfect releases', ...st.map(s => s.perfect)]);
  rows.push(['Steals', ...st.map(s => s.steals)]);
  rows.push(['Blocks', ...st.map(s => s.blocks)]);
  $('overStats').innerHTML = rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('');
  if (won) save.stats.wins++; else save.stats.losses++;
  save.stats.makes += st[localId].fgm; save.stats.attempts += st[localId].fga;
  persist();
  $('bMenu').textContent = app.party ? 'Back to party' : 'Main menu';
  app.rematch = { me: false, them: false };
  $('rematchNote').textContent = '';
  $('bRematch').disabled = false;
  show('over');
}

$('bMenu').addEventListener('click', () => { SFX.click(); if (app.party) backToParty(); else backToMenu(); });
$('bRematch').addEventListener('click', () => {
  SFX.click();
  app.startOffense = 1 - app.startOffense;
  if (app.mode === 'bot') return app.qOpp ? startQuickMatch(app.qOpp) : startBotMatch(app.diff);
  if (app.mode === 'host' || app.mode === 'guest') {
    app.rematch.me = true; app.net.relay({ k: 'rematch' });
    $('bRematch').disabled = true;
    $('rematchNote').textContent = app.rematch.them ? 'Starting…' : 'Waiting for opponent to accept rematch…';
    if (app.role === 'host' && app.rematch.them) hostStartOnline();
  }
});

// ---------------- online ----------------
function net() {
  if (!app.net) {
    app.net = new Net();
    app.net.on('closed', () => { if (app.role || app.party || app.screen === 'wait') { toast('Lost connection to the game server.'); backToMenu(); } });
    app.net.on('queued', () => { $('waitMsg').textContent = 'Waiting for another player to search…'; });
    app.net.on('party', m => {
      const wasFriend = partyFriend();
      app.party = { code: m.code, members: m.members, you: m.you };
      const friend = partyFriend();
      if (friend && !wasFriend) { toast(`${friend.name} joined the party`); SFX.cheer(0.5); }
      if (app.state !== 'game') {
        setLineup(friend);
        if (app.screen === 'wait' || app.screen === 'play' || app.screen === 'main') show('party');
        renderParty();
      }
    });
    app.net.on('error', m => { toast(m.msg); if (app.screen === 'wait') show('play'); });
    app.net.on('start', m => {
      app.role = m.role; app.opp = m.opp || { name: 'Opponent', look: BOT_LOOKS.medium, team: BOT_TEAMS.medium };
      app.startOffense = 0;
      if (!app.party) toast(`Matched with ${app.opp.name}`);
      if (m.role === 'host') hostStartOnline();
      else if (app.screen === 'wait') { $('waitTitle').textContent = 'Match found'; $('waitMsg').textContent = 'Loading court…'; }
      else $('partyNote').textContent = 'Starting…';
    });
    app.net.on('opp_left', m => {
      if (m.closed || !app.party) {
        toast(app.party ? 'The host closed the party.' : 'Your opponent left the match.');
        app.party = null;
        if (app.state === 'game' || app.screen === 'wait' || app.screen === 'party' || app.screen === 'customize') backToMenu();
        return;
      }
      // a friend left our party: back to the lobby, which stays open
      toast('Your friend left the party.');
      if (app.state === 'game') backToParty();
    });
    app.net.on('relay', m => onRelay(m.d));
  }
  return app.net;
}

function sendProfile() { if (app.net && app.party) app.net.send({ t: 'profile', profile: myProfile() }); }

function renderParty() {
  const P = app.party; if (!P) return;
  $('partyCode').textContent = P.code;
  const host = P.you === 0;
  const row = (p, i) => {
    if (!p) return `<div class="member empty"><span class="av"></span><div class="meta"><b>Open slot</b><small>Share the code to invite a friend</small></div></div>`;
    const jersey = findItem('jersey', (p.look || {}).jersey);
    const col = p.uniform ? p.uniform.color : jersey.color;
    const tags = (i === 0 ? '<span class="badge">Host</span>' : '') + (i === P.you ? ' <span class="badge you">You</span>' : '');
    return `<div class="member"><span class="av" style="background:${esc(col)}"></span><div class="meta"><b>${esc(p.name)}</b><small>${esc(p.team ? p.team.name : '')}</small></div>${tags}</div>`;
  };
  $('partyMembers').innerHTML = row(P.members[0], 0) + row(P.members[1], 1);
  const g = (P.members[0] && P.members[0].game) || {};
  const courtName = (COURTS.find(c => c.id === g.court) || COURTS[0]).name;
  if (host) {
    $('partyInfo').innerHTML = `Match: <b>${courtName}</b> · <b>${g.full ? 'Full court' : 'Half court'}</b> · <b>${g.minutes || 2} min</b><br>Change these on the Play screen before creating a party, or in Settings for the length.`;
  } else $('partyInfo').innerHTML = `Host's match: <b>${courtName}</b> · <b>${g.full ? 'Full court' : 'Half court'}</b> · <b>${g.minutes || 2} min</b>`;
  const size = g.size || 1;
  document.querySelectorAll('#partyMode button').forEach(b => { b.classList.toggle('on', +b.dataset.v === size); b.disabled = !host; });
  $('partyModeNote').textContent = size > 1
    ? 'You two are teammates against two bots. Press 1 to pass.'
    : 'Play against each other.';
  const ready = !!P.members[1];
  const b = $('bPartyStart');
  b.hidden = !host; b.disabled = !ready;
  $('partyNote').textContent = host ? (ready ? 'Ready when you are.' : 'Waiting for a friend to join…') : 'Waiting for the host to start the match…';
}
$('bLeaveParty').addEventListener('click', () => { SFX.click(); backToMenu(); });
document.querySelectorAll('#partyMode button').forEach(b => b.addEventListener('click', () => {
  if (!app.party || app.party.you !== 0) return;
  SFX.click(); app.partySize = +b.dataset.v; app.pbots = null;
  if (app.party.members[0]) app.party.members[0].game = myProfile().game; // show it right away
  sendProfile(); renderParty();
}));
$('bPartyStart').addEventListener('click', () => { SFX.click(); if (app.party && app.party.you === 0 && app.party.members[1]) { app.net.send({ t: 'begin' }); $('partyNote').textContent = 'Starting…'; } });
$('bPartyOutfit').addEventListener('click', () => { SFX.click(); openCustomize('party'); show('customize'); });
$('bCopyCode').addEventListener('click', async () => {
  SFX.click();
  try { await navigator.clipboard.writeText(app.party ? app.party.code : ''); toast('Code copied'); }
  catch (e) { toast('Copy failed – the code is ' + (app.party ? app.party.code : '')); }
});

async function goOnline(action, code) {
  show('wait');
  $('waitTitle').textContent = action === 'quick' ? 'Finding a match' : action === 'create' ? 'Creating party' : 'Joining party';
  $('waitMsg').textContent = 'Connecting to the game server…';
  try {
    await net().connect();
  } catch (e) {
    show('play');
    $('netHint').textContent = 'Could not reach the game server. Online play needs server.ts running (see README). Bots and practice work without it.';
    toast('Game server not reachable.');
    return;
  }
  app.net.send({ t: 'hello', profile: myProfile() });
  if (action === 'quick') app.net.send({ t: 'quick' });
  else if (action === 'create') app.net.send({ t: 'create' });
  else app.net.send({ t: 'join', code });
}
$('bQuick').addEventListener('click', () => { SFX.click(); startSearch(); });
$('bCreate').addEventListener('click', () => { SFX.click(); goOnline('create'); });
$('bJoin').addEventListener('click', () => {
  SFX.click(); const code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 5) return toast('Room codes are 5 characters.');
  goOnline('join', code);
});
$('bCancelWait').addEventListener('click', () => { SFX.click(); stopSearch(); if (app.net) app.net.send({ t: 'cancel' }); app.party = null; setLineup(null); show('play'); });

function oppUniform(opp, mineKind) {
  if (opp.uniform) return opp.uniform;
  return null;
}

function buildOnlineMatch(mode, setup) {
  clearMatch();
  const size = setup.size || 1;
  const m = new Match(scene, { mode, size, minutes: setup.minutes, ballDesign: setup.ball, startOffense: setup.startOffense, full: !!setup.full });
  m.courtId = setup.court;
  const hostP = mode === 'host' ? myProfile() : app.opp;
  const guestP = mode === 'host' ? app.opp : myProfile();
  if (size > 1) return buildPartyTwos(m, mode, setup, hostP, guestP);
  const a0 = m.addAthlete(makeAthlete(0, hostP.name, hostP.look, hostP.uniform || null, mode === 'host' ? '#ffa21f' : '#29d9ff'));
  const a1 = m.addAthlete(makeAthlete(1, guestP.name, guestP.look, guestP.uniform || null, mode === 'guest' ? '#ffa21f' : '#29d9ff'));
  if (mode === 'host') a1.remote = true;
  app.local = mode === 'host' ? a0 : a1;
  setupScoreboard([hostP.name, guestP.name], [hostP.team, guestP.team]);
  return m;
}

// party 2v2: host + guest on one team (same jersey: the host's), two bots on the other. The host runs the bots.
function buildPartyTwos(m, mode, setup, hostP, guestP) {
  const B = setup.bots;
  const add = (id, team, slot, name, look, uni, ring) => {
    const a = makeAthlete(id, name, look, uni, ring); a.team = team; a.slot = slot; a.isHome = team === 0;
    return m.addAthlete(a);
  };
  const hostUni = hostP.uniform || null;
  const guestLook = Object.assign({}, guestP.look, { jersey: hostP.look.jersey, shorts: hostP.look.shorts });
  const guestUni = hostUni ? Object.assign({}, hostUni, { number: (guestP.team && guestP.team.number) ?? guestP.look.number }) : null;
  const a0 = add(0, 0, 0, hostP.name, hostP.look, hostUni, mode === 'host' ? '#ffa21f' : '#38d878');
  const a1 = add(1, 0, 1, guestP.name, guestLook, guestUni, mode === 'guest' ? '#ffa21f' : '#38d878');
  const oppUni = teamUniform(B.team, 'away');
  const o1 = add(2, 1, 0, B.opps[0].name, B.opps[0].look, oppUni, '#29d9ff');
  const o2 = add(3, 1, 1, B.opps[1].name, B.opps[1].look, oppUni, '#29d9ff');
  if (mode === 'host') {
    a1.remote = true;
    app.bots = [new Bot(m, o1, B.opps[0].diff, B.opps[0].P), new Bot(m, o2, B.opps[1].diff, B.opps[1].P)];
  }
  app.local = mode === 'host' ? a0 : a1;
  setupScoreboard([`${hostP.name} & ${guestP.name}`, `${o1.name} & ${o2.name}`], [hostP.team, B.team]);
  return m;
}

function hostStartOnline() {
  const setup = { court: save.court, minutes: S.minutes, ball: save.look.ball, startOffense: app.startOffense, full: !!S.full, size: app.party ? app.partySize || 1 : 1 };
  if (setup.size > 1) {
    // two generated bot opponents; kept for rematches, new ones after going back to the lobby
    if (!app.pbots) { const o1 = randomOpponent(), o2 = randomOpponent(); app.pbots = { team: o1.team, opps: [o1, o2] }; }
    setup.bots = app.pbots;
  }
  app.net.relay({ k: 'setup', setup });
  const m = buildOnlineMatch('host', setup);
  m.start();
  app.remoteSeq = { j: 0, d: 0, s: 0 };
  app.pendingEvents = [];
  app.sendT = 0;
  enterGame(m, 'host');
}

function onRelay(d) {
  if (!d) return;
  if (d.k === 'setup' && app.role === 'guest') {
    const m = buildOnlineMatch('guest', d.setup);
    app.snap = null; app.snapAge = 0;
    app.guestCtrl = { mx: 0, mz: 0, sh: false, j: 0, d: 0, s: 0, rel: null };
    app.localShot = null; app.sendT = 0;
    enterGame(m, 'guest');
    m.phase = 'tip';
  } else if (d.k === 'snap' && app.mode === 'guest' && app.match) {
    app.snap = d.s; app.snapAge = 0;
    if (d.ev && d.ev.length) handleEvents(d.ev, app.local.id);
  } else if (d.k === 'in' && app.mode === 'host' && app.match) {
    const a = app.match.athletes[1], c = a.ctrl, q = app.remoteSeq;
    c.mx = Math.max(-1, Math.min(1, +d.mx || 0)); c.mz = Math.max(-1, Math.min(1, +d.mz || 0));
    if (d.j > q.j) { c.jump = true; q.j = d.j; }
    if (d.d > q.d) { c.dribble = true; q.d = d.d; }
    if (d.s > q.s) { c.slap = true; q.s = d.s; }
    if ((d.p || 0) > (q.p || 0)) { c.pass = true; q.p = d.p; }
    if (typeof d.rel === 'number') { c.rel = d.rel; c.late = !!d.late; c.shoot = false; }
    else c.shoot = !!d.sh;
  } else if (d.k === 'quit') {
    if (app.state === 'game') { toast(`${app.opp ? app.opp.name : 'Your friend'} left the match.`); backToParty(); }
  } else if (d.k === 'rematch') {
    app.rematch.them = true;
    if (app.screen === 'over') $('rematchNote').textContent = app.rematch.me ? 'Starting…' : `${app.opp.name} wants a rematch!`;
    if (app.role === 'host' && app.rematch.me) hostStartOnline();
  }
}

// guest: keyboard -> network input, plus a local shot meter so timing is not affected by lag
function guestInput(dt) {
  const a = app.local, g = app.guestCtrl;
  const k = code => keys.has(code) ? 1 : 0;
  g.mx = Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft'));
  g.mz = Math.max(k('KeyS'), k('ArrowDown')) - Math.max(k('KeyW'), k('ArrowUp'));
  stick(g);
  if (edges.has('Space')) g.j++;
  if (a.hasBall && edges.has('KeyQ')) g.d++;
  if ((a.hasBall && edges.has('KeyL')) || (!a.hasBall && edges.has('KeyF'))) g.s++;
  if (edges.has('Digit1') || edges.has('Numpad1')) g.p = (g.p || 0) + 1;
  g.rel = null;
  const ls = app.localShot;
  if (!ls && edges.has('KeyE') && a.hasBall && a.stun <= 0 && app.match.phase === 'live') {
    const d = Math.hypot(a.hoop.x - a.pos.x, a.hoop.z - a.pos.z);
    if (pastHalf(a.pos.x, a.hoop)) { tooFarHint(); }
    else { app.localShot = { t: 0, time: d < 2.2 ? 0.6 : 0.85, released: false, hold: 0, deep: d >= DEEP_D }; g.sh = true; }
  } else if (ls) {
    if (!ls.released) {
      ls.t += dt;
      const ph = ls.t / ls.time, m = ph <= 1 ? ph : Math.max(0, 2 - ph);
      ls.m = m;
      if (!keys.has('KeyE') || ph >= 2) { ls.released = true; g.rel = m; g.late = ph > 1; g.sh = false; }
    } else { ls.hold += dt; if (ls.hold > 0.6) app.localShot = null; }
  }
  app.sendT -= dt;
  if (app.sendT <= 0 || g.rel !== null) {
    app.sendT = 1 / 30;
    app.net.relay({ k: 'in', mx: g.mx, mz: g.mz, sh: g.sh, j: g.j, d: g.d, s: g.s, p: g.p || 0, rel: g.rel, late: !!g.late });
  }
}

// ---------------- HUD ----------------
const v3 = new THREE.Vector3();
function toScreen(p) {
  v3.copy(p).project(camera);
  return { x: (v3.x * 0.5 + 0.5) * window.innerWidth, y: (-v3.y * 0.5 + 0.5) * window.innerHeight, vis: v3.z < 1 };
}
const labelEls = [];
function updateHUD(dt) {
  const m = app.match; if (!m) return;
  if (guideAuto > 0 && !app.paused && app.screen !== 'over') { guideAuto -= dt; if (guideAuto <= 0) guideHidden = true; }
  const local = app.local;
  // scoreboard
  $('sbScore0').textContent = m.score[0]; $('sbScore1').textContent = m.score[1];
  const clock = $('sbClock');
  clock.textContent = m.overtime ? 'OT' : fmtClock(m.timeLeft);
  clock.classList.toggle('low', !m.overtime && m.timeLeft <= 10);
  const scEl = $('sbShot');
  scEl.hidden = m.mode === 'practice';
  const sc = Math.ceil(m.shotClock);
  scEl.textContent = sc;
  scEl.classList.toggle('low', sc <= 5 && m.phase === 'live');
  $('sbPhase').textContent = m.phase === 'dead' ? 'WHISTLE' : m.phase === 'check' ? (m.full ? 'INBOUND' : 'CHECK') : m.phase === 'tip' ? 'JUMP BALL' : m.phase === 'checkhold' ? 'CHECK' : m.phase === 'over' ? 'FINAL' : m.overtime ? 'NEXT SCORE WINS' : 'LIVE';
  const own = m.ball.owner ? m.ball.owner.team : (m.offense ? m.offense.team : -1);
  $('poss0').classList.toggle('on', own === 0); $('poss1').classList.toggle('on', own === 1);

  // labels
  const lab = $('labels');
  m.athletes.forEach((a, i) => {
    let el = labelEls[i];
    if (!el || !el.isConnected) { el = labelEls[i] = document.createElement('div'); el.className = 'plabel'; lab.appendChild(el); }
    const s = toScreen(v3.set(a.pos.x, a.pos.y + 2.45, a.pos.z));
    el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
    const passTo = (m.size || 1) > 1 && local.hasBall && a !== local && a.team === local.team; // press 1 to pass here
    const html = `${passTo ? '<span class="passkey">1</span>' : ''}${a === local && m.athletes.length > 1 ? '<span class="you">YOU</span>' : ''}${a.name}${a.needsClear && a.hasBall ? '<span class="clr">CLEAR IT!</span>' : ''}${a === local ? '<span class="arrow"></span>' : ''}`;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
  });
  while (lab.children.length > m.athletes.length) lab.lastChild.remove();

  // shooting meter
  let meter = null;
  if (app.mode === 'guest') {
    const ls = app.localShot;
    if (ls) {
      const sh = local.shot;
      const lay = ls.time < 0.8;
      const ph = ls.t / ls.time;
      meter = { m: ls.released ? ls.m : (ph <= 1 ? ph : Math.max(0, 2 - ph)), g0: sh && sh.g0 ? sh.g0 : (lay ? 0.58 : ls.deep ? 1 - DEEP_GREEN : 0.7), y0: sh && sh.y0 ? sh.y0 : (lay ? 0.28 : 0.4), done: ls.released };
    }
  } else if (local.shot) {
    const sh = local.shot;
    meter = { m: sh.released ? sh.releaseM : sh.meter, g0: sh.g0, y0: sh.y0, done: sh.released };
  }
  const me = $('meter');
  if (meter) {
    me.hidden = false;
    const s = toScreen(v3.set(local.pos.x, local.pos.y + 1.7, local.pos.z));
    me.style.left = (s.x + 46) + 'px'; me.style.top = (s.y - 60) + 'px';
    const p = x => (Math.max(0, Math.min(1, x)) * 100).toFixed(1) + '%';
    // red at the bottom, yellow in the middle, green at the top
    const g0 = meter.g0, y0 = meter.y0;
    const key = g0.toFixed(3) + y0.toFixed(3);
    if (me._key !== key) {
      me._key = key;
      $('meterZones').style.background = `linear-gradient(to top, #e5484d 0%, #e5484d ${p(y0)}, #ffc53d ${p(y0)}, #ffc53d ${p(g0)}, #38d878 ${p(g0)}, #38d878 100%)`;
    }
    $('meterTick').style.bottom = `calc(${p(meter.m)} - 2px)`;
    $('meterTick').style.background = '#fff';
  } else me.hidden = true;

  // controls guide
  const off = local.hasBall;
  const twos = (m.size || 1) > 1;
  const gkey = (guideHidden ? 'h' : off ? 'o' : 'd') + app.mode + twos;
  const gd = $('guide');
  if (gd._k !== gkey) {
    gd._k = gkey;
    if (guideHidden) gd.innerHTML = '<span class="hide"><kbd>H</kbd>show controls</span>';
    else if (off) gd.innerHTML = `<h5>OFFENSE · YOU HAVE THE BALL</h5>
      <div>${kb('up')}${kb('left')}${kb('down')}${kb('right')}move · ${kb('jump')}jump · ${kb('jump')}×2 near rim = DUNK</div>
      <div>${kb('shoot')}hold, release in the <b style="color:#38d878">green</b> at the top to shoot</div>
      <div>${kb('move')}dribble move: alone=crossover in place · +${keyName(keyOf('left'))}/${keyName(keyOf('right'))}=crossover · +${keyName(keyOf('down'))}=between legs · +${keyName(keyOf('up'))}=behind back · diagonal=burst</div>
      <div>chain <b>different</b> moves back to back for a combo: faster, longer bursts, ankle breakers</div>
      <div>${twos ? kb('pass') + 'pass to teammate · ' : ''}${kb('slapO')}slap defender${app.mode === 'practice' ? ' · ' + kb('reset') + 'reset ball' : ''} · <span class="hide"><kbd>H</kbd>hide <kbd>Esc</kbd>pause</span></div>`;
    else gd.innerHTML = `<h5>DEFENSE · NO BALL</h5>
      <div>${kb('up')}${kb('left')}${kb('down')}${kb('right')}slide: stay in front to cut off the drive</div>
      <div>${kb('jump')}contest / block (jump with the shooter) · ${kb('slapD')}steal: reach at the ball side${twos ? ' · ' + kb('pass') + 'call for the ball' : ''}</div>
      <div>${app.mode === 'practice' ? kb('reset') + 'reset ball · ' : ''}<span class="hide"><kbd>H</kbd>hide <kbd>Esc</kbd>pause</span></div>`;
  }

  // practice stats
  if (app.mode === 'practice') {
    const P = m.practice;
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
    const html = `<h4>PRACTICE · FG%</h4><div class="big">${pct(P.made, P.att)}</div>
      <div class="k"><span>Makes</span><b>${P.made} / ${P.att}</b></div>
      <div class="k"><span>2PT</span><b>${P.m2}/${P.a2} (${pct(P.m2, P.a2)})</b></div>
      <div class="k"><span>3PT</span><b>${P.m3}/${P.a3} (${pct(P.m3, P.a3)})</b></div>
      <div class="k"><span>Perfect releases</span><b>${P.perfect}</b></div>
      <div class="k"><span>Streak / Best</span><b>${P.streak} / ${P.best}</b></div>
      <div class="k"><span>Distance</span><b>${Math.hypot(HOOP.x - local.pos.x, local.pos.z).toFixed(1)} m</b></div>`;
    const ps = $('practiceStats'); if (ps._h !== html) { ps.innerHTML = html; ps._h = html; }
  }
}

// ---------------- camera ----------------
const camPos = new THREE.Vector3(0, 6, 13), camLook = new THREE.Vector3(1, 1, 0);
function updateCamera(dt) {
  const tp = new THREE.Vector3(), tl = new THREE.Vector3();
  if (app.state === 'game' && app.match) {
    const m = app.match;
    let fx = m.ball.pos.x;
    if ((m.size || 1) > 1) fx = fx * 0.55 + app.local.pos.x * 0.45;
    else if (m.athletes.length > 1) fx = fx * 0.5 + (m.athletes[0].pos.x + m.athletes[1].pos.x) * 0.25;
    else fx = fx * 0.4 + app.local.pos.x * 0.6;
    if (m.full) {
      // follow the play up and down the floor, leaning toward the basket being attacked
      const att = m.ball.owner || m.offense;
      if (att) fx += Math.sign(att.hoop.x - (BASELINE2_X + HOOP.x) / 2) * 1.2;
      fx = Math.max(BASELINE2_X + 2.4, Math.min(3.0, fx));
    } else fx = Math.max(-2.6, Math.min(3.0, fx * 0.8 + 0.8));
    const fz = Math.max(-2, Math.min(2.5, (app.local.pos.z + m.ball.pos.z) * 0.25));
    const aspectAdj = Math.max(0, 1.6 - camera.aspect) * 3.5;
    // always keep the hoop in frame
    const halfW = (11.2 + aspectAdj) * Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
    if (!m.full) fx = Math.max(fx, HOOP.x + 1.6 - halfW * 0.95 - 0.9);
    else {
      const att = m.ball.owner || (m.ball.shot && m.ball.shot.shooter) || m.offense;
      if (att && Math.abs(m.ball.pos.x - att.hoop.x) < 9) {
        if (att.hoop.x > 0) fx = Math.max(fx, att.hoop.x + 0.7 - halfW * 0.95);
        else fx = Math.min(fx, att.hoop.x - 2.5 + halfW * 0.95);
      }
    }
    tp.set(fx - 0.2, 4.9 + aspectAdj * 0.3, 11.2 + fz * 0.5 + aspectAdj);
    tl.set(fx + 0.9, 1.7, -0.6 + fz * 0.4);
  } else {
    const P = preview ? preview.athletes[0].pos.clone() : new THREE.Vector3(-1.5, 0, 2.2);
    const lineup = preview && preview.athletes.length > 1;
    if (lineup) P.lerp(preview.athletes[1].pos, 0.5);
    const side = app.screen === 'customize' || app.screen === 'team' || app.screen === 'party';
    const dist = (side ? 3.6 : 5.2) + (lineup ? 1.3 : 0), off = side ? -1.25 : -1.7;
    const d = dist + (camera.aspect < 1.3 ? 1.5 : 0);
    // shift the view so the player sits in the right part of the screen, clear of the menus
    const halfW = d * Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
    const shift = Math.max(-off, halfW * (side ? 0.42 : 0.38));
    tp.set(P.x - shift + 0.3, 1.45, P.z + d);
    tl.set(P.x - shift, 1.05, P.z);
  }
  const k = Math.min(1, dt * 4);
  camPos.lerp(tp, k); camLook.lerp(tl, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// ---------------- loop ----------------
let last = performance.now(), fpsAcc = 0, fpsN = 0;
// auto quality: if a match runs slowly for a few seconds, step the graphics down
const autoQ = { t: 0, n: 0, warm: 0 };
function autoQuality(raw) {
  if (!S.autoQ || app.state !== 'game' || app.paused || document.hidden || raw > 0.5) { autoQ.t = autoQ.n = 0; autoQ.warm = 0; return; }
  autoQ.warm += raw; if (autoQ.warm < 3) return; // ignore loading hitches
  autoQ.t += raw; autoQ.n++;
  if (autoQ.t < 4) return;
  const fps = autoQ.n / autoQ.t; autoQ.t = autoQ.n = 0;
  if (fps >= Math.min(40, (S.fpsCap || 999) * 0.85)) return; // a low FPS cap isn't "slow"
  if (S.quality === 'high') S.quality = 'medium';
  else if (S.quality === 'medium') S.quality = 'low';
  else if (lowScale > 0.5) lowScale = Math.max(0.5, lowScale - 0.1);
  else return;
  persist(); applyQuality();
  toast('Graphics lowered for smoother play');
}
function frame(now) {
  requestAnimationFrame(frame);
  // FPS cap: skip display frames until enough time has passed (1 ms slack for timer jitter)
  if (S.fpsCap && now - last < 1000 / S.fpsCap - 1) return;
  let dt = (now - last) / 1000; last = now;
  autoQuality(dt);
  pollGamepad(keys, edges, () => { if (app.state === 'game') togglePause(); });
  if (dt > 0.05) dt = 0.05;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
  $('fps').hidden = !S.fps || app.state !== 'game';

  if (app.state === 'game' && app.match) {
    const m = app.match;
    if (app.mode === 'guest') {
      if (app.screen !== 'over') guestInput(dt);
      if (app.snap) { app.snapAge += dt; m.applySnapshot(app.snap, dt, app.snapAge); }
      m.guestStep(dt);
    } else if (!app.paused) {
      if (app.screen !== 'over') readKeyboard(app.local, app.local.ctrl);
      if (app.mode === 'practice' && edges.has('KeyR')) m.resetBall();
      if (app.bots) for (const b of app.bots) b.update(dt);
      else if (app.bot) app.bot.update(dt);
      m.update(dt);
      const evs = m.events.splice(0);
      handleEvents(evs, app.local.id);
      tutUpdate(dt, evs);
      if (app.mode === 'host') {
        app.pendingEvents.push(...evs.map(e => { const o = Object.assign({}, e); return o; }));
        app.sendT -= dt;
        if (app.sendT <= 0) {
          app.sendT = 1 / 20;
          app.net.relay({ k: 'snap', s: m.snapshot(), ev: app.pendingEvents.splice(0) });
        }
      }
    }
    updateHUD(dt);
  } else if (preview) {
    preview.athletes[0].ctrl = newCtrl();
    preview.update(dt);
    preview.events.length = 0;
  }
  edges.clear();

  splash.update(dt);
  // green fire burns out once the shot is over (made, blocked, rebounded or picked up)
  if (greenFx.on > 0 && (!app.match || greenFx.ball !== app.match.ball || app.match.ball.owner || !app.match.ball.shot || app.match.ball.shot.touched)) greenFx.stop();
  greenFx.update(dt);
  // net animation
  if (court) {
    court.update(dt, app.match ? app.match.excite : 0);
    const H = court.hoops[animHoop] || court.hoop;
    const net = H.net;
    if (netAnim > 0) { netAnim = Math.max(0, netAnim - dt * 1.6); }
    const t = performance.now() / 1000;
    net.scale.set(1 - netAnim * 0.18, 1 + netAnim * 0.35 * Math.abs(Math.sin(t * 14)), 1 - netAnim * 0.18);
    net.position.y = HOOP.y - 0.21 - netAnim * 0.06;
    net.rotation.y += dt * netAnim * 4;
    rimAnim = Math.max(0, rimAnim - dt * 2.2);
    const rimDip = rimAnim * 0.09 * Math.abs(Math.cos(t * 18 * (1 - rimAnim) + 0.5));
    H.rim.position.y = HOOP.y - rimDip;
    net.position.y -= rimDip;
  }
  updateCamera(dt);
  renderer.render(scene, camera);
}

// ---------------- boot ----------------
applyQuality();
if (save.court === 'neon') { save.court = 'playground'; persist(); }
if (!COURTS.some(c => c.id === save.court)) save.court = 'arena';
loadCourt(save.court);
buildPreview();
initTouch(keys, edges, unlockAudio);
refreshMenu();
show('main');
requestAnimationFrame(t => { last = t; frame(t); });
setTimeout(() => { $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 400); }, 200);
window.__ck = app; // debug handle
