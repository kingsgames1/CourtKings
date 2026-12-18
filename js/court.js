// Courts, hoops and environments. Half court: one hoop on the +x side.
// Full court: a second hoop mirrored across the half-court line (x = HALF_X).
import * as THREE from '../vendor/three.module.min.js';
import { mergeStatic } from './player.js';
import { drawLogo } from './paint.js';

export const BASELINE_X = 7.275;
export const HALF_X = BASELINE_X - 14;          // half-court line
export const HOOP = new THREE.Vector3(BASELINE_X - 1.575, 3.05, 0);
export const RIM_R = 0.229;
export const BOARD = { x0: BASELINE_X - 1.2, x1: BASELINE_X - 1.17, y0: 2.9, y1: 3.95, z0: -0.915, z1: 0.915 };
export const MID_X = HALF_X;
export const mirrorX = x => 2 * MID_X - x;
export const BASELINE2_X = mirrorX(BASELINE_X);
export const HOOP2 = new THREE.Vector3(mirrorX(HOOP.x), HOOP.y, 0);
export const BOARD2 = { x0: mirrorX(BOARD.x1), x1: mirrorX(BOARD.x0), y0: BOARD.y0, y1: BOARD.y1, z0: BOARD.z0, z1: BOARD.z1 };
// current layout (set when a match or court is built)
export const LAYOUT = { full: false };
// players can step a little past the lines (and get called out of bounds with the ball)
export const BOUNDS = { x0: HALF_X - 1.2, x1: BASELINE_X + 0.7, z0: -8.1, z1: 8.1 };
export function setLayout(full) {
  LAYOUT.full = !!full;
  BOUNDS.x0 = full ? BASELINE2_X - 0.7 : HALF_X - 1.2;
}
export function hoopList() { return LAYOUT.full ? [HOOP, HOOP2] : [HOOP]; }
export function boardFor(h) { return h === HOOP2 ? BOARD2 : BOARD; }
export function inBounds(x, z) { return x >= (LAYOUT.full ? BASELINE2_X : HALF_X) && x <= BASELINE_X && Math.abs(z) <= 7.5; }
// x as seen from the given hoop's half (so every rule can be written for the +x hoop)
// shooting range: no shots from past the half-court line; from DEEP_D out the green is tiny
export const DEEP_D = 10;
export const DEEP_GREEN = 0.04;
export function pastHalf(x, hoop) { return toFrame(x, hoop) < HALF_X; }

export function toFrame(x, hoop = HOOP) { return hoop.x < MID_X ? mirrorX(x) : x; }
export const THREE_R = 6.75, CORNER_Z = 6.6;
export const CHECK_SPOT = new THREE.Vector3(HOOP.x - 7.9, 0, 0);

export function isThree(x, z, hoop = HOOP) {
  if (Math.abs(z) >= CORNER_Z) return true;
  return Math.hypot(toFrame(x, hoop) - HOOP.x, z) >= THREE_R;
}
export function distToHoop(x, z, hoop = HOOP) { return Math.hypot(x - hoop.x, z - hoop.z); }

const FZ0 = -9.5, FZ1 = 9.5;

const STYLES = {
  arena:  { floor: 'wood', wood: '#d9a45f', paint: '#7a1fd6', lines: '#ffffff', apron: '#5a2a9e', bg: 0x0b0620, fog: [0x0b0620, 28, 70], sun: 0xfff2dd, hemi: [0xbfd4ff, 0x3a2a1a, 0.8], sunI: 1.6 },
  street: { floor: 'asphalt', base: '#3b3f46', paint: '#2b6e3a', lines: '#f2f2f2', apron: '#2a2d33', bg: 0x0d1630, fog: [0x0d1630, 25, 60], sun: 0xffe0b0, hemi: [0x7f95c8, 0x202020, 0.7], sunI: 1.3 },
  beach:  { floor: 'concrete', base: '#2f8fa8', paint: '#e06a1f', lines: '#ffffff', apron: '#d8c08a', bg: 0xff9d6c, fog: [0xffb38a, 35, 110], sun: 0xffd0a0, hemi: [0xffd7b0, 0xc9a26a, 0.9], sunI: 1.7 },
  playground: { floor: 'asphalt', base: '#4a4f57', paint: '#2f6fd0', lines: '#ffd23f', apron: '#3d4148', bg: 0x9fd4ff, fog: [0xbfe2ff, 40, 120], sun: 0xfff6e0, hemi: [0xd8ecff, 0x5a7a3a, 1.0], sunI: 1.8 },
};

function floorTexture(style, team, size, full, FX0, FX1) {
  const c = document.createElement('canvas');
  c.width = Math.round(size * (FX1 - FX0) / (FZ1 - FZ0)); c.height = size;
  const g = c.getContext('2d');
  const sx = c.width / (FX1 - FX0), sz = size / (FZ1 - FZ0);
  const X = x => (x - FX0) * sx, Z = z => (z - FZ0) * sz;
  const LX = full ? BASELINE2_X : HALF_X - 1; // left edge of the playing surface
  // apron / out of bounds
  g.fillStyle = style.apron; g.fillRect(0, 0, c.width, size);
  // playing surface
  const px0 = X(LX), px1 = X(BASELINE_X), pz0 = Z(-7.5), pz1 = Z(7.5);
  if (style.floor === 'wood') {
    for (let z = -7.5, i = 0; z < 7.5; z += 0.18, i++) {
      const shade = 0.88 + ((i * 37) % 11) / 60;
      const col = new THREE.Color(style.wood).multiplyScalar(shade);
      g.fillStyle = '#' + col.getHexString();
      g.fillRect(px0, Z(z), px1 - px0, 0.18 * sz + 1);
      // plank joints
      g.fillStyle = 'rgba(60,30,10,0.25)';
      for (let x = LX + ((i * 1.7) % 3); x < BASELINE_X; x += 3.1) g.fillRect(X(x), Z(z), 1, 0.18 * sz);
    }
    g.fillStyle = 'rgba(60,30,10,0.18)';
    for (let z = -7.5; z < 7.5; z += 0.18) g.fillRect(px0, Z(z), px1 - px0, 1);
  } else {
    g.fillStyle = style.base; g.fillRect(px0, pz0, px1 - px0, pz1 - pz0);
    const n = style.floor === 'glass' ? 0 : 7000 * (size / 1024);
    for (let i = 0; i < n; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
      g.fillRect(px0 + Math.random() * (px1 - px0), pz0 + Math.random() * (pz1 - pz0), 2, 2);
    }
  }
  // mirror the drawing across half court for the second basket
  const mirrored = fn => { g.save(); g.translate(2 * X(MID_X), 0); g.scale(-1, 1); fn(); g.restore(); };
  const halves = fn => { fn(); if (full) mirrored(fn); };
  // paint (key)
  halves(() => {
    g.fillStyle = style.paint; g.globalAlpha = style.floor === 'wood' ? 0.85 : 1;
    g.fillRect(X(BASELINE_X - 5.8), Z(-2.45), X(BASELINE_X) - X(BASELINE_X - 5.8), Z(2.45) - Z(-2.45));
    g.globalAlpha = 1;
  });
  // team logo at center court
  if (team) {
    g.globalAlpha = style.floor === 'glass' ? 0.9 : 0.8;
    drawLogo(g, team, X(HALF_X), Z(0), 1.6 * sx);
    g.globalAlpha = 1;
  }
  // lines
  const lw = Math.max(2, 0.06 * sx);
  g.strokeStyle = style.lines; g.lineWidth = lw;
  if (style.floor === 'glass') { g.shadowColor = style.lines; g.shadowBlur = 12; }
  const left = full ? BASELINE2_X : HALF_X;
  g.strokeRect(X(left), Z(-7.5), X(BASELINE_X) - X(left), Z(7.5) - Z(-7.5));
  if (full) { g.beginPath(); g.moveTo(X(MID_X), Z(-7.5)); g.lineTo(X(MID_X), Z(7.5)); g.stroke(); }
  // center circle
  g.beginPath(); g.ellipse(X(HALF_X), Z(0), 1.8 * sx, 1.8 * sz, 0, 0, Math.PI * 2); g.stroke();
  halves(() => {
    g.strokeStyle = style.lines;
    if (style.floor === 'glass') g.shadowColor = style.lines;
    g.strokeRect(X(BASELINE_X - 5.8), Z(-2.45), X(BASELINE_X) - X(BASELINE_X - 5.8), Z(2.45) - Z(-2.45));
    // free-throw circle
    g.beginPath(); g.ellipse(X(BASELINE_X - 5.8), Z(0), 1.8 * sx, 1.8 * sz, 0, 0, Math.PI * 2); g.stroke();
    // restricted arc
    g.beginPath(); g.ellipse(X(HOOP.x), Z(0), 1.25 * sx, 1.25 * sz, 0, Math.PI / 2, Math.PI * 1.5); g.stroke();
    // three point line
    const cornerX = HOOP.x - Math.sqrt(THREE_R * THREE_R - CORNER_Z * CORNER_Z);
    const a = Math.asin(CORNER_Z / THREE_R);
    g.strokeStyle = style.floor === 'glass' ? '#ff3df5' : style.lines;
    if (style.floor === 'glass') g.shadowColor = '#ff3df5';
    g.beginPath();
    g.moveTo(X(BASELINE_X), Z(-CORNER_Z)); g.lineTo(X(cornerX), Z(-CORNER_Z));
    g.ellipse(X(HOOP.x), Z(0), THREE_R * sx, THREE_R * sz, 0, Math.PI + a, Math.PI - a, true);
    g.lineTo(X(BASELINE_X), Z(CORNER_Z));
    g.stroke();
  });
  g.shadowBlur = 0;
  // baseline team text
  if (team) {
    const text = (x, rot) => {
      g.save(); g.translate(X(x), Z(0)); g.rotate(rot);
      g.font = `900 ${Math.round(0.9 * sx)}px "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = style.floor === 'glass' ? '#29f0ff' : '#ffffff'; g.globalAlpha = 0.85;
      g.fillText(team.name.toUpperCase(), 0, 0); g.restore();
    };
    text(BASELINE_X + 1.2, -Math.PI / 2);
    if (full) text(BASELINE2_X - 1.2, Math.PI / 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildHoop(neon) {
  const grp = new THREE.Group();
  const metal = new THREE.MeshLambertMaterial({ color: neon ? 0x222233 : 0x23252b });
  const padMat = new THREE.MeshLambertMaterial({ color: neon ? 0xff3df5 : 0x1f4fd6 });
  // stanchion base + pole + arm
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.4), padMat);
  base.position.set(BASELINE_X + 1.6, 0.45, 0); base.castShadow = true; grp.add(base);
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), metal);
  pole.position.set(BASELINE_X + 1.5, 2.4, 0); pole.castShadow = true; grp.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.2), metal);
  arm.position.set(BASELINE_X + 0.75, 3.55, 0); arm.rotation.z = 0.12; arm.castShadow = true; grp.add(arm);
  // backboard
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.03, BOARD.y1 - BOARD.y0, BOARD.z1 - BOARD.z0),
    new THREE.MeshLambertMaterial({ color: 0xddeeff, transparent: true, opacity: 0.35 }));
  glass.position.set((BOARD.x0 + BOARD.x1) / 2, (BOARD.y0 + BOARD.y1) / 2, 0); grp.add(glass);
  const frameMat = new THREE.MeshBasicMaterial({ color: neon ? 0x29f0ff : 0xffffff });
  const fw = 0.05, bh = BOARD.y1 - BOARD.y0, bw = BOARD.z1 - BOARD.z0, fx = BOARD.x0 - 0.005;
  const addBar = (h, w, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, h, w), frameMat); m.position.set(fx, y, z); grp.add(m); };
  addBar(fw, bw, BOARD.y1 - fw / 2, 0); addBar(fw, bw, BOARD.y0 + fw / 2, 0);
  addBar(bh, fw, (BOARD.y0 + BOARD.y1) / 2, BOARD.z0 + fw / 2); addBar(bh, fw, (BOARD.y0 + BOARD.y1) / 2, BOARD.z1 - fw / 2);
  // shooter's square
  const sqY0 = 3.05 + 0.0, sqH = 0.45, sqW = 0.59;
  addBar(0.04, sqW, sqY0 + sqH, 0); addBar(0.04, sqW, sqY0 + 0.02, 0);
  addBar(sqH, 0.04, sqY0 + sqH / 2, -sqW / 2); addBar(sqH, 0.04, sqY0 + sqH / 2, sqW / 2);
  // rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RIM_R, 0.012, 6, 24), new THREE.MeshLambertMaterial({ color: 0xff5a1f, emissive: neon ? 0x661800 : 0x220800 }));
  rim.rotation.x = Math.PI / 2; rim.position.copy(HOOP); grp.add(rim);
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.12), rim.material);
  bracket.position.set(HOOP.x + RIM_R + 0.07, HOOP.y, 0); grp.add(bracket);
  // net: tapered open cylinder, wireframe
  const netGeo = new THREE.CylinderGeometry(RIM_R, 0.13, 0.42, 12, 3, true);
  const net = new THREE.Mesh(netGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.85 }));
  net.position.set(HOOP.x, HOOP.y - 0.21, 0);
  grp.add(net);
  return { grp, net, rim };
}

function crowd(count, area, colors) {
  // two boxes per fan: body + head, via InstancedMesh
  const bodyGeo = new THREE.BoxGeometry(0.42, 0.55, 0.3);
  const headGeo = new THREE.BoxGeometry(0.24, 0.26, 0.24);
  const body = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), count);
  const head = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial(), count);
  const skins = ['#f6d3b8', '#e8b98f', '#c68a5e', '#9c6640', '#6e4428', '#4a2c1a'];
  const m = new THREE.Matrix4(), col = new THREE.Color();
  const seats = [];
  for (let i = 0; i < count; i++) {
    const s = area(i, count);
    seats.push(s);
    m.makeTranslation(s.x, s.y + 0.28, s.z); body.setMatrixAt(i, m);
    m.makeTranslation(s.x, s.y + 0.7, s.z); head.setMatrixAt(i, m);
    body.setColorAt(i, col.set(colors[(i * 7) % colors.length]));
    head.setColorAt(i, col.set(skins[(i * 13) % skins.length]));
  }
  const grp = new THREE.Group(); grp.add(body, head);
  let t = 0, frame = 0;
  grp.userData.update = (dt, excite) => {
    t += dt; frame++;
    if (frame % 3) return; // update every 3rd frame (cheap)
    for (let i = 0; i < count; i++) {
      const s = seats[i];
      const bob = Math.max(0, Math.sin(t * (6 + (i % 5)) * (excite > 1 ? 1.6 : 1) + i)) * (0.05 + excite * (excite > 1 ? 0.55 : 0.35));
      m.makeTranslation(s.x, s.y + 0.28 + bob, s.z); body.setMatrixAt(i, m);
      m.makeTranslation(s.x, s.y + 0.7 + bob, s.z); head.setMatrixAt(i, m);
    }
    body.instanceMatrix.needsUpdate = true; head.instanceMatrix.needsUpdate = true;
  };
  return grp;
}

// sunny schoolyard: low fence, trees, a slide, swings and benches (plain shapes, shared materials)
function playground(root, CX, W, full) {
  const L = c => new THREE.MeshLambertMaterial({ color: c });
  const metal = L(0x9aa3ad), red = L(0xd8382f), yellow = L(0xf2c230), blue = L(0x2f6fd0), wood = L(0x8a6036), leaf = L(0x3f8f3a), leaf2 = L(0x2f7a32);
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; root.add(m); return m; };
  // low fence behind the court and down the sides
  const fz = -10.2, x0 = CX - W / 2 + 2, x1 = CX + W / 2 - 2;
  add(new THREE.BoxGeometry(x1 - x0, 0.06, 0.06), metal, CX, 1.2, fz);
  add(new THREE.BoxGeometry(x1 - x0, 0.05, 0.05), metal, CX, 0.6, fz);
  for (let x = x0; x <= x1 + 0.01; x += 2.5) add(new THREE.CylinderGeometry(0.04, 0.04, 1.25, 5), metal, x, 0.62, fz);
  // trees (trunk + two blobs)
  const tGeo = new THREE.CylinderGeometry(0.18, 0.25, 2.4, 6), bGeo = new THREE.IcosahedronGeometry(1.5, 0), sGeo = new THREE.IcosahedronGeometry(1.05, 0);
  const trees = [[-12, -15], [-4, -17], [6, -16], [13, -13], [15, 6]];
  if (full) trees.push([-20, -15], [-27, -13], [mirrorX(15), 6]);
  trees.forEach(([x, z], i) => {
    add(tGeo, wood, x, 1.2, z);
    add(bGeo, i % 2 ? leaf : leaf2, x, 3.0, z, i);
    add(sGeo, i % 2 ? leaf2 : leaf, x + 0.7, 3.8, z + 0.3, i * 2);
  });
  // slide: ladder tower + chute
  const sx = CX + (full ? 4 : 1), sz = -13.5;
  for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) add(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), red, sx + dx, 1.3, sz + dz);
  add(new THREE.BoxGeometry(1.4, 0.1, 1.4), yellow, sx, 1.8, sz);
  add(new THREE.ConeGeometry(1.05, 0.8, 4), blue, sx, 3.0, sz, Math.PI / 4);
  // chute runs from the platform edge (y 1.8) down to the ground
  const run = 2.4, rise = 1.75, ang = Math.atan2(rise, run);
  const chute = add(new THREE.BoxGeometry(Math.hypot(run, rise), 0.08, 0.7), yellow, sx + 0.7 + run / 2, 0.05 + rise / 2, sz);
  chute.rotation.z = -ang;
  for (const dz of [-0.36, 0.36]) { const rail = add(new THREE.BoxGeometry(Math.hypot(run, rise), 0.18, 0.05), red, sx + 0.7 + run / 2, 0.14 + rise / 2, sz + dz); rail.rotation.z = -ang; }
  // swings: A-frame + bar + two seats on chains
  const wx = CX - (full ? 14 : 8), wz = -13;
  for (const dx of [-1.6, 1.6]) for (const dz of [-0.6, 0.6]) { const p = add(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), metal, wx + dx, 1.3, wz + dz * 0.5); p.rotation.x = dz > 0 ? -0.35 : 0.35; }
  add(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6), metal, wx, 2.6, wz).rotation.z = Math.PI / 2;
  const seats = [];
  for (const dx of [-0.7, 0.7]) {
    const sw = new THREE.Group(); sw.position.set(wx + dx, 2.6, wz); root.add(sw);
    for (const cx of [-0.22, 0.22]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.0, 4), metal); c.position.set(cx, -1.0, 0); c.userData.keep = true; sw.add(c); }
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.22), red); st.position.y = -2.0; st.userData.keep = true; sw.add(st);
    seats.push(sw);
  }
  // benches along the side
  for (const x of full ? [-16, -6, 3] : [-4, 3]) { add(new THREE.BoxGeometry(2.2, 0.08, 0.45), wood, x, 0.48, -9.4); for (const d of [-0.9, 0.9]) add(new THREE.BoxGeometry(0.08, 0.46, 0.4), metal, x + d, 0.23, -9.4); }
  return seats;
}

function palm(x, z, h) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8a6036 });
  let y = 0, lean = 0;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - i * 0.012, 0.2 - i * 0.012, h / 6, 7), trunkMat);
    lean += 0.06; seg.position.set(lean * i * 0.3, y + h / 12, 0); seg.rotation.z = -lean * 0.4; g.add(seg); y += h / 6;
  }
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2f8a3a, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4, 1, true), leafMat);
    leaf.position.set(lean * 1.8, y, 0);
    leaf.rotation.set(0, (i / 7) * Math.PI * 2, Math.PI / 2 + 0.5);
    leaf.translateY(-1.0);
    g.add(leaf);
  }
  g.position.set(x, 0, z);
  return g;
}

export function buildCourt(id, team, quality, full = false) {
  setLayout(full);
  const style = STYLES[id] || STYLES.arena;
  const FX0 = (full ? BASELINE2_X : HALF_X) - 2.5, FX1 = BASELINE_X + 2.5;
  const CX = full ? MID_X : 0, W = full ? 46 : 30; // span of the stands
  const root = new THREE.Group();
  const updaters = [];
  const texSize = quality === 'low' ? 512 : quality === 'high' ? 2048 : 1024;
  const crowdN = quality === 'low' ? 140 : quality === 'high' ? 700 : 360;

  // floor
  const floorMat = (style.floor === 'wood' || style.floor === 'glass') && quality !== 'low'
    ? new THREE.MeshStandardMaterial({ map: floorTexture(style, team, texSize, full, FX0, FX1), roughness: style.floor === 'glass' ? 0.15 : 0.42, metalness: style.floor === 'glass' ? 0.3 : 0.0 })
    : new THREE.MeshLambertMaterial({ map: floorTexture(style, team, texSize, full, FX0, FX1) });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FX1 - FX0, FZ1 - FZ0), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set((FX0 + FX1) / 2, 0, (FZ0 + FZ1) / 2);
  floor.receiveShadow = true; root.add(floor);

  // ground around the floor
  const groundCol = { arena: 0x140c24, street: 0x24262b, beach: 0xe2c48c, playground: 0x5f9a3c }[id];
  // on the beach the sand stops where the sea starts, so the two never overlap (overlap = flicker)
  const gz0 = id === 'beach' ? -16 : -80;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 80 - gz0), new THREE.MeshLambertMaterial({ color: groundCol }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.04, (gz0 + 80) / 2); ground.receiveShadow = true; root.add(ground);

  const hoop = buildHoop(false);
  hoop.grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.add(hoop.grp);
  const hoops = [hoop];
  if (full) {
    const h2 = buildHoop(false);
    h2.grp.scale.x = -1; h2.grp.position.x = 2 * MID_X; // mirror image across half court
    h2.grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
    root.add(h2.grp); hoops.push(h2);
  }

  // environment dressing
  if (id === 'arena') {
    const standMat = new THREE.MeshLambertMaterial({ color: 0x2a1650 });
    const tiers = [];
    // far side stands (behind the court from the camera), and behind the baseline
    for (let r = 0; r < 6; r++) {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(W, 0.6, 1.0), standMat); s1.position.set(CX, 0.3 + r * 0.6, -10.5 - r * 1.0); root.add(s1);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 26), standMat); s2.position.set(BASELINE_X + 4 + r * 1.0, 0.3 + r * 0.6, 0); root.add(s2);
      if (full) { const s3 = s2.clone(); s3.position.x = mirrorX(s2.position.x); root.add(s3); }
      tiers.push(r);
    }
    const colors = ['#d42a2a', '#ffffff', '#7a1fd6', '#ffc93c', '#1f4fd6', '#222222'];
    const cr = crowd(full ? Math.round(crowdN * 1.4) : crowdN, (i, n) => {
      const side = i < n * (full ? 0.6 : 0.62);
      const r = i % 6;
      if (side) return { x: CX - W / 2 + 1 + ((i * 2.17) % (W - 2)), y: 0.6 + r * 0.6, z: -10.5 - r * 1.0 };
      const bx = BASELINE_X + 4 + r * 1.0;
      return { x: full && i % 2 ? mirrorX(bx) : bx, y: 0.6 + r * 0.6, z: -12 + ((i * 1.91) % 24) };
    }, colors);
    root.add(cr); updaters.push(cr.userData.update);
    // jumbotron
    const jumbo = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 3), new THREE.MeshLambertMaterial({ color: 0x111111, emissive: 0x1a1030 }));
    jumbo.position.set(full ? MID_X : -1, 12, -3); root.add(jumbo);
    // light banks
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff6d0 });
    const nl = full ? 10 : 6;
    for (let i = 0; i < nl; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.6), lightMat); l.position.set(CX - (nl - 1) * 2 + i * 4, 14, -12); root.add(l); }
    // court-side banner (team colors)
    if (team) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.9, 0.1), new THREE.MeshLambertMaterial({ color: team.primary, emissive: new THREE.Color(team.primary).multiplyScalar(0.3) }));
      b.position.set(CX, 0.45, -9.8); root.add(b);
    }
  } else if (id === 'street') {
    // chain-link fence (transparent grid texture)
    const fc = document.createElement('canvas'); fc.width = fc.height = 64;
    const fg = fc.getContext('2d'); fg.strokeStyle = '#b8c0c8'; fg.lineWidth = 3;
    fg.beginPath(); fg.moveTo(0, 0); fg.lineTo(64, 64); fg.moveTo(64, 0); fg.lineTo(0, 64); fg.stroke();
    const ft = new THREE.CanvasTexture(fc); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(40, 5);
    const fenceMat = new THREE.MeshLambertMaterial({ map: ft, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, 4), fenceMat); f1.position.set(CX, 2, -9.6); root.add(f1);
    const f2 = new THREE.Mesh(new THREE.PlaneGeometry(20, 4), fenceMat); f2.rotation.y = -Math.PI / 2; f2.position.set(BASELINE_X + 3, 2, 0); root.add(f2);
    if (full) { const f3 = f2.clone(); f3.position.x = mirrorX(f2.position.x); root.add(f3); }
    // buildings with lit windows
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 128;
    const wg = wc.getContext('2d'); wg.fillStyle = '#1c1f2a'; wg.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 12) for (let x = 4; x < 64; x += 12) { wg.fillStyle = Math.random() < 0.45 ? '#ffd98a' : '#2a2f40'; wg.fillRect(x, y, 7, 8); }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
    const nb = full ? 12 : 9;
    for (let i = 0; i < nb; i++) {
      const h = 10 + ((i * 7) % 5) * 4;
      const b = new THREE.Mesh(new THREE.BoxGeometry(6, h, 6), new THREE.MeshBasicMaterial({ map: wt }));
      b.position.set(CX - 22 - (full ? 9 : 0) + i * 6.5, h / 2, -20 - (i % 3) * 3); root.add(b);
    }
    // street lamps
    for (const x of full ? [-18, -6, 4] : [-6, 4]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 6), new THREE.MeshLambertMaterial({ color: 0x333333 }));
      p.position.set(x, 3, -9.2); root.add(p);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }));
      bulb.position.set(x, 6.1, -9.0); root.add(bulb);
    }
  } else if (id === 'beach') {
    // the sea starts just past the sand's edge and bobs gently, always above the sand level
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 70), new THREE.MeshLambertMaterial({ color: 0x2f7fb8, emissive: 0x10304a }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.14, -16 - 35 + 0.5); root.add(sea);
    const shore = new THREE.Mesh(new THREE.PlaneGeometry(200, 1.2), new THREE.MeshLambertMaterial({ color: 0xf4ead2, emissive: 0x2a2620 }));
    shore.rotation.x = -Math.PI / 2; shore.position.set(0, -0.09, -16.1); root.add(shore);
    updaters.push(() => { const k = Math.sin(performance.now() / 900); sea.position.y = -0.14 + k * 0.02; shore.position.z = -16.1 + k * 0.25; });
    const sun = new THREE.Mesh(new THREE.CircleGeometry(6, 24), new THREE.MeshBasicMaterial({ color: 0xffe08a, fog: false }));
    sun.position.set(-10, 8, -70); root.add(sun);
    const palms = [[-9, -11, 6], [-3, -12.5, 7], [4, -11, 6.5], [11, -9, 6], [12, 4, 7]];
    if (full) palms.push([-16, -11.5, 6.5], [-22, -10, 7], [mirrorX(12), 4, 7]);
    for (const [x, z, h] of palms) root.add(palm(x, z, h));
  } else if (id === 'playground') {
    const seats = playground(root, CX, W, full);
    updaters.push(() => { const t = performance.now() / 1000; seats.forEach((s, i) => { s.rotation.x = Math.sin(t * 1.6 + i * 2.1) * 0.22; }); });
  }

  // lights
  const hemi = new THREE.HemisphereLight(style.hemi[0], style.hemi[1], style.hemi[2]);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(style.sun, style.sunI);
  sun.position.set(CX - 4, 14, 8);
  sun.target.position.set(CX, 0, 0);
  root.add(sun, sun.target);
  sun.castShadow = quality !== 'low';
  if (sun.castShadow) {
    const s = quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(s, s);
    const e = full ? 19 : 12;
    const cam = sun.shadow.camera; cam.left = -e; cam.right = e; cam.top = 12; cam.bottom = -12; cam.near = 1; cam.far = 40;
    sun.shadow.bias = -0.0008;
  }

  mergeStatic(root, false); // stands rows, light rigs etc. share materials: fewer draw calls
  return {
    id, root, hoop, hoops, full, style, sun,
    background: new THREE.Color(style.bg),
    fog: new THREE.Fog(style.fog[0], style.fog[1], style.fog[2]),
    update(dt, excite = 0) { for (const u of updaters) u(dt, excite); },
  };
}
