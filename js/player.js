// Stylized 3D basketball player: jointed model + procedural animation.
// The model faces +Z in local space; root.rotation.y = facing.
import * as THREE from '../vendor/three.module.min.js';
import { findItem } from './data.js';
import { jerseyTexture } from './paint.js';

// head profile (radius, height) from chin to crown, revolved around Y; X is squeezed by HEAD_SX
const HEAD_PROFILE = [[0, -0.158], [0.05, -0.153], [0.094, -0.137], [0.121, -0.108], [0.137, -0.062], [0.149, -0.01],
  [0.156, 0.04], [0.155, 0.085], [0.145, 0.125], [0.122, 0.16], [0.085, 0.183], [0.042, 0.194], [0, 0.197]];
const HEAD_SX = 0.9;
// smoothed version of the profile (no visible bands on the jaw)
const HEAD_SMOOTH = new THREE.SplineCurve(HEAD_PROFILE.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(34).map(v => [Math.max(0, v.x), v.y]);
HEAD_SMOOTH[0][0] = 0; HEAD_SMOOTH[HEAD_SMOOTH.length - 1][0] = 0;
function headR(y) { // head radius at height y
  const P = HEAD_SMOOTH;
  if (y <= P[0][1]) return 0; if (y >= P[P.length - 1][1]) return 0;
  for (let i = 1; i < P.length; i++) if (y <= P[i][1]) { const t = (y - P[i - 1][1]) / (P[i][1] - P[i - 1][1]); return P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t; }
  return 0;
}
// small deterministic bumps so hair has texture; same position = same bump, so seams stay closed
function bumpy(geo, amp, freq = 60) {
  const p = geo.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); n.copy(v).normalize();
    const h = Math.sin(v.x * freq * 1.3 + Math.sin(v.z * freq)) * Math.cos(v.y * freq * 1.1 + v.x * freq * 0.7);
    v.addScaledVector(n, h * amp); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals(); return geo;
}
// hair shell that hugs the scalp: off = thickness, hairline heights at the front, sides and back
function scalpGeo(off, front = 0.112, side = 0.03, back = -0.065, segs = 26, rows = 9) {
  const pos = [], idx = [];
  const top = HEAD_PROFILE[HEAD_PROFILE.length - 1][1];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= segs; i++) {
      const phi = (i / segs) * Math.PI * 2, c = Math.cos(phi);
      const line = side + (front - side) * Math.max(0, c) ** 1.5 + (back - side) * Math.max(0, -c) ** 1.2;
      const t = j / rows, y = line + (top - line) * (1 - (1 - t) * (1 - t));
      const r = j === rows ? 0 : headR(y) + off;
      pos.push(Math.sin(phi) * r * HEAD_SX, j === rows ? top + off : y + off * 0.3, Math.cos(phi) * r);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i, b = a + segs + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const BIG_HAIR = ['flattop', 'afro', 'puff', 'mohawk', 'twists', 'curls', 'spikes', 'bun', 'crop'];

const damp = (cur, target, k, dt) => cur + (target - cur) * Math.min(1, k * dt);

let blobTex = null;
function blobTexture() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

function mesh(geo, mat, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
}
// Merge the meshes under each joint that share a material into one mesh: same look, far fewer
// draw calls (weak laptop GPUs are limited by draw calls much more than by triangles).
// Meshes marked userData.keep, accessories and gear stay separate.
export function mergeStatic(root, deep = true) {
  const nodes = []; if (deep) root.traverse(o => nodes.push(o)); else nodes.push(root);
  for (const node of nodes) {
    const groups = new Map();
    for (const c of node.children) {
      if (!c.isMesh || c.children.length || c.userData.keep || c.userData.acc || c.userData.gear) continue;
      if (!groups.has(c.material)) groups.set(c.material, []);
      groups.get(c.material).push(c);
    }
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const pos = [], nor = [], uv = [];
      let shadow = false;
      for (const m of list) {
        m.updateMatrix();
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
        for (let i = 0; i < P.count; i++) {
          pos.push(P.getX(i), P.getY(i), P.getZ(i));
          if (N) nor.push(N.getX(i), N.getY(i), N.getZ(i)); else nor.push(0, 1, 0);
          if (U) uv.push(U.getX(i), U.getY(i)); else uv.push(0, 0);
        }
        shadow = shadow || m.castShadow;
        g.dispose(); m.geometry.dispose(); node.remove(m);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const merged = new THREE.Mesh(geo, mat); merged.castShadow = shadow; merged.receiveShadow = list.some(m => m.receiveShadow); node.add(merged);
    }
  }
}

function joint(parent, x = 0, y = 0, z = 0) { const j = new THREE.Object3D(); j.position.set(x, y, z); parent.add(j); return j; }

// One smooth limb segment hanging from its joint (y = 0 down to -len) with rounded ends.
// prof(t) is the base radius (t: 0 at the top, 1 at the bottom). Each muscle pushes the surface
// out around angle a (0 = front/+Z, PI/2 = +X) near t, so bulges flow into the limb
// instead of being separate balls stuck on top of it.
function limbGeo(len, prof, muscles = [], segs = 18, rings = 18) {
  const rad = (t, a) => {
    let r = prof(t);
    for (const m of muscles) {
      const d = Math.cos(a - m.a);
      if (d > 0) r += m.amp * Math.exp(-(((t - m.t) / m.w) ** 2)) * d ** (m.p || 1.6);
    }
    return r;
  };
  const c0 = prof(0) * 0.85, c1 = prof(1) * 0.85, capN = 4, rows = [];
  for (let i = 1; i <= capN; i++) { const th = (i / capN) * Math.PI / 2; rows.push({ y: c0 * Math.cos(th), k: Math.sin(th), t: 0 }); }
  for (let i = 1; i < rings; i++) rows.push({ y: -len * i / rings, k: 1, t: i / rings });
  for (let i = 0; i < capN; i++) { const th = (i / capN) * Math.PI / 2; rows.push({ y: -len - c1 * Math.sin(th), k: Math.cos(th), t: 1 }); }
  const pos = [0, c0, 0], uv = [0.5, 1], idx = [];
  rows.forEach((row, ri) => {
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2, r = rad(row.t, a) * row.k;
      pos.push(Math.sin(a) * r, row.y, Math.cos(a) * r); uv.push(j / segs, 1 - ri / rows.length);
    }
  });
  const bottom = pos.length / 3; pos.push(0, -len - c1, 0); uv.push(0.5, 0);
  const at = (ri, j) => 1 + ri * segs + (j % segs);
  for (let j = 0; j < segs; j++) idx.push(0, at(0, j), at(0, j + 1));
  for (let ri = 0; ri < rows.length - 1; ri++) for (let j = 0; j < segs; j++) {
    idx.push(at(ri, j), at(ri + 1, j), at(ri + 1, j + 1), at(ri, j), at(ri + 1, j + 1), at(ri, j + 1));
  }
  const last = rows.length - 1;
  for (let j = 0; j < segs; j++) idx.push(at(last, j), bottom, at(last, j + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Tank-top jersey: a shaped body (waist, chest, back) whose top rounds over the shoulders and
// stops at a scooped neckline. Same UV layout as the old cylinder: u = 0.5 is the front
// center, v = 1 the collar, so the painted number and trim land in the same place.
function jerseyGeo() {
  const segs = 36, H = 0.5, rowsBody = 14, rowsTop = 8, n = 2.7;
  const rows = [];
  for (let i = 0; i <= rowsBody; i++) {
    const t = i / rowsBody, y = t * H;
    rows.push({
      y,
      w: 0.198 + 0.008 * Math.sin(t * Math.PI * 0.5) + 0.018 * smooth(0.35, 0.85, t), // waist -> chest, a gentle taper
      df: 0.132 + 0.008 * smooth(0.4, 0.85, t),  // chest, only slightly fuller than the waist
      db: 0.128 + 0.01 * smooth(0.45, 0.95, t),  // upper back
      k: 1,
    });
  }
  // over the shoulders: the section slopes in toward the neck, ending at the neckline opening
  for (let i = 1; i <= rowsTop; i++) {
    const s = i / rowsTop, th = s * Math.PI * 0.36;
    const top = rows[rowsBody];
    rows.push({ y: H + 0.105 * Math.sin(th / 0.72), w: top.w * Math.cos(th) ** 0.6, df: top.df * Math.cos(th) ** 2.2, db: top.db * Math.cos(th) ** 1.6, k: 1, neck: s });
  }
  const pos = [], uv = [], idx = [];
  rows.forEach((r, ri) => {
    for (let j = 0; j <= segs; j++) {
      const u = j / segs, a = Math.PI + u * Math.PI * 2, sn = Math.sin(a), cs = Math.cos(a);
      let x = Math.sign(sn) * Math.abs(sn) ** (2 / n) * r.w;
      let z = Math.sign(cs) * Math.abs(cs) ** (2 / n) * (cs > 0 ? r.df : r.db);
      let y = r.y;
      // scoop the neckline: the front and back of the top edge dip, the shoulder straps stay high
      if (r.neck) y -= (Math.abs(cs) ** 3) * (cs > 0 ? 0.045 : 0.02) * r.neck;
      pos.push(x, y, z); uv.push(u, ri / (rows.length - 1));
    }
  });
  for (let ri = 0; ri < rows.length - 1; ri++) for (let j = 0; j < segs; j++) {
    const a = ri * (segs + 1) + j, b = a + segs + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // the UV seam at the back duplicates a column: average its normals so no crease shows
  const N = g.attributes.normal;
  for (let ri = 0; ri < rows.length; ri++) {
    const a = ri * (segs + 1), b = a + segs;
    const nx = N.getX(a) + N.getX(b), ny = N.getY(a) + N.getY(b), nz = N.getZ(a) + N.getZ(b), l = Math.hypot(nx, ny, nz) || 1;
    N.setXYZ(a, nx / l, ny / l, nz / l); N.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

// Sneaker footprint: half-width at z (heel at Z0, toe at Z1), narrow heel, wide forefoot, round ends.
const SHOE_Z0 = -0.105, SHOE_Z1 = 0.2;
function footW(z) {
  const u = (z - SHOE_Z0) / (SHOE_Z1 - SHOE_Z0);
  let w = 0.05 + 0.018 * smooth(0.25, 0.7, u) - 0.006 * smooth(0.85, 1, u);
  if (u < 0.16) w *= Math.sqrt(Math.max(0, 1 - ((0.16 - u) / 0.16) ** 2));
  if (u > 0.78) w *= Math.sqrt(Math.max(0, 1 - ((u - 0.78) / 0.22) ** 2));
  return w;
}
// sole: the footprint with straight sides from y0 to y1, closed top and bottom
function soleGeo(y0, y1, grow = 0, n = 28) {
  const shape = new THREE.Shape();
  const pts = [];
  for (let i = 0; i <= n; i++) { const z = SHOE_Z0 + (SHOE_Z1 - SHOE_Z0) * (i / n); pts.push([footW(z) + grow, z]); }
  shape.moveTo(0, -(SHOE_Z0 - grow));
  for (const [w, z] of pts) shape.lineTo(w, -z);
  shape.lineTo(0, -(SHOE_Z1 + grow));
  for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(-pts[i][0], -pts[i][1]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return g;
}
// upper: a smooth dome over the footprint. h(z) is its height; phi runs over the top from one side
// to the other, so a band of it (phi0..phi1, z0..z1) makes a side panel that sits on the upper.
function upperGeo(base, h, { grow = 1, z0 = SHOE_Z0, z1 = SHOE_Z1, phi0 = 0, phi1 = Math.PI, rows = 26, segs = 20 } = {}) {
  const pos = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const z = z0 + (z1 - z0) * (i / rows), w = footW(z) * grow, hz = h(z) * (0.5 + 0.5 * grow);
    for (let j = 0; j <= segs; j++) {
      const ph = phi0 + (phi1 - phi0) * (j / segs);
      pos.push(Math.cos(ph) * w, base + Math.sin(ph) * hz, z);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + segs + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b); // outward-facing
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class PlayerModel {
  constructor() {
    this.root = new THREE.Group();
    this.mats = {
      skin: new THREE.MeshLambertMaterial({ color: 0xc68a5e }),
      hair: new THREE.MeshLambertMaterial({ color: 0x1b1410 }),
      jersey: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      shorts: new THREE.MeshLambertMaterial({ color: 0xd42a2a }),
      shortsTrim: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      shoe: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      sole: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      accent: new THREE.MeshLambertMaterial({ color: 0x222222 }),
      eye: new THREE.MeshBasicMaterial({ color: 0x24170f }),
      lip: new THREE.MeshLambertMaterial({ color: 0x8a5040 }),
      brow: new THREE.MeshLambertMaterial({ color: 0x1b1410 }),
      stubble: new THREE.MeshLambertMaterial({ color: 0x1b1410, transparent: true, opacity: 0.5, depthWrite: false }),
      tights: new THREE.MeshLambertMaterial({ color: 0x151515 }),
      silver: new THREE.MeshLambertMaterial({ color: 0xe8eef5, emissive: 0x303540 }),
      dark: new THREE.MeshLambertMaterial({ color: 0x15181d }),
      white: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      acc: new THREE.MeshLambertMaterial({ color: 0xffffff }),
      gold: new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x3a2400 }),
      lens: new THREE.MeshLambertMaterial({ color: 0x2ad4ff, transparent: true, opacity: 0.55 }),
    };
    const M = this.mats;
    const body = this.body = joint(this.root, 0, 0, 0);
    const hips = this.hips = joint(body, 0, 0.98, 0);
    const cap = (r, len, seg = 10) => new THREE.CapsuleGeometry(r, len, 3, seg);

    // shorts: waist + two long, loose legs (modern knee-length cut)
    const waist = mesh(new THREE.CylinderGeometry(0.205, 0.226, 0.22, 18), M.shorts, hips, 0, -0.03, 0); waist.scale.z = 0.74;
    mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.045, 18), M.shortsTrim, hips, 0, 0.075, 0).scale.z = 0.74;

    // each limb has its own skin material so sleeves/tights recolor it instead of layering on top
    this.limbMat = {};
    for (const k of ['legL', 'legR', 'armL', 'armR']) this.limbMat[k] = new THREE.MeshLambertMaterial({ color: 0xc68a5e });
    this.legs = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 0.11 : -0.11;
      const LM = this.limbMat['leg' + side];
      const thigh = joint(hips, sx, -0.04, 0);
      mesh(new THREE.CylinderGeometry(0.121, 0.117, 0.36, 14), M.shorts, thigh, 0, -0.15, 0);
      mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.034, 14), M.shortsTrim, thigh, 0, -0.325, 0);
      const stripe = mesh(new THREE.BoxGeometry(0.014, 0.33, 0.05), M.shortsTrim, thigh, (side === 'L' ? 1 : -1) * 0.118, -0.15, 0);
      stripe.userData.keep = true; (this.stripes = this.stripes || []).push(stripe);
      const o = side === 'L' ? 1 : -1; // +1 when this leg's outside is +X
      // lower thigh below the shorts: quads in front, the teardrop just above the inner knee
      mesh(limbGeo(0.17, t => lerp(0.08, 0.056, t ** 0.8), [
        { t: 0.3, w: 0.35, a: 0, amp: 0.014 },
        { t: 0.74, w: 0.18, a: -o * 0.75, amp: 0.015 },
        { t: 0.4, w: 0.3, a: o * 1.2, amp: 0.007 },
      ]), LM, thigh, 0, -0.29, 0);
      const knee = joint(thigh, 0, -0.44, 0);
      mesh(new THREE.SphereGeometry(0.03, 10, 8), LM, knee, 0, 0.004, 0.034).scale.set(1.1, 1.2, 0.8); // kneecap
      // chunky muscle lumps on top of the smooth leg (low-poly on purpose, for a blocky, muscular look)
      mesh(new THREE.SphereGeometry(0.066, 8, 6), LM, knee, 0, -0.115, -0.026).scale.set(0.88, 1.45, 0.92);      // calf
      mesh(new THREE.SphereGeometry(0.068, 8, 6), LM, thigh, -o * 0.008, -0.36, 0.022).scale.set(0.95, 1.2, 0.85); // quad above the knee
      // shin + calf: two calf heads (inner one bigger and lower), a lean shin, slim ankle
      mesh(limbGeo(0.44, t => 0.055 - 0.017 * t ** 1.2, [
        { t: 0.3, w: 0.16, a: Math.PI - o * 0.5, amp: 0.028 },
        { t: 0.26, w: 0.14, a: Math.PI + o * 0.5, amp: 0.021 },
        { t: 0.32, w: 0.3, a: o * 0.45, amp: 0.006 },
      ]), LM, knee, 0, 0.03, 0); // starts inside the thigh so the knee has no seam
      mesh(new THREE.CylinderGeometry(0.061, 0.057, 0.17, 12), M.white, knee, 0, -0.33, 0);            // crew sock
      mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.022, 12), M.acc, knee, 0, -0.275, 0);             // sock stripe
      const ankle = joint(knee, 0, -0.43, 0);
      // high-top sneaker: outsole, midsole, a smooth upper that rises to the ankle, a contrast
      // side panel and heel, padded collar and laces
      const SOLE_TOP = -0.048;
      const shoeH = z => 0.044 + 0.086 * (1 - smooth(-0.05, 0.16, z)) - 0.008 * smooth(0.15, 0.2, z); // high at the ankle, sloping down to the toe
      mesh(soleGeo(-0.084, -0.077, 0.004), M.dark, ankle);                    // rubber outsole
      mesh(soleGeo(-0.077, SOLE_TOP - 0.004, 0.002), M.sole, ankle);          // midsole
      mesh(upperGeo(SOLE_TOP, shoeH), M.shoe, ankle);                          // upper
      for (const [p0, p1] of [[0.3, 0.52], [Math.PI - 0.52, Math.PI - 0.3]]) // side stripes
        mesh(upperGeo(SOLE_TOP, shoeH, { grow: 1.07, z0: -0.07, z1: 0.12, phi0: p0, phi1: p1, rows: 20, segs: 4 }), M.accent, ankle);
      mesh(upperGeo(SOLE_TOP, z => shoeH(z) * 0.5, { grow: 1.08, z0: SHOE_Z0 - 0.002, z1: -0.05, phi0: 0.02, phi1: Math.PI - 0.02, rows: 8, segs: 16 }), M.accent, ankle); // heel counter
      mesh(new THREE.CylinderGeometry(0.064, 0.068, 0.05, 18), M.shoe, ankle, 0, 0.065, -0.004); // padded ankle collar
      for (let k = 0; k < 4; k++) {                                            // laces
        const z = 0.0 + k * 0.03, lace = mesh(new THREE.BoxGeometry(0.046, 0.007, 0.011), M.white, ankle, 0, SOLE_TOP + shoeH(z) + 0.002, z);
        lace.rotation.x = -0.25 - k * 0.12; lace.castShadow = false;
      }
      this.legs[side] = { thigh, knee, ankle };
    }

    // torso: a little V-shaped
    const spine = this.spine = joint(hips, 0, 0.05, 0);
    this.torso = mesh(jerseyGeo(), M.jersey, spine, 0, 0, 0);
    mesh(new THREE.SphereGeometry(0.12, 16, 10), M.skin, spine, 0, 0.545, 0.0).scale.set(1.0, 0.45, 0.85); // upper chest / traps in the neckline
    const neck = this.neck = joint(spine, 0, 0.58, 0);
    mesh(new THREE.CylinderGeometry(0.068, 0.08, 0.12, 10), M.skin, neck, 0, 0.02, 0);
    const head = this.head = joint(neck, 0, 0.2, 0.01);
    // head: one smooth lathe (skull, cheeks and jaw), a bit narrower than it is deep
    const skull = mesh(new THREE.LatheGeometry(HEAD_SMOOTH.map(([r, y]) => new THREE.Vector2(r, y)), 24), M.skin, head);
    skull.scale.x = HEAD_SX;
    // ears
    for (const sd of [1, -1]) {
      const ear = mesh(new THREE.SphereGeometry(0.036, 10, 8), M.skin, head, sd * 0.136, -0.005, -0.004); ear.scale.set(0.42, 1.05, 0.72);
      const inner = mesh(new THREE.SphereGeometry(0.02, 8, 6), M.lip, head, sd * 0.148, -0.005, 0.002); inner.scale.set(0.3, 1.0, 0.6); inner.castShadow = false;
    }
    // nose: bridge, tip and wings
    const bridge = mesh(new THREE.BoxGeometry(0.024, 0.062, 0.03), M.skin, head, 0, 0.005, 0.15); bridge.rotation.x = -0.22;
    mesh(new THREE.SphereGeometry(0.02, 10, 8), M.skin, head, 0, -0.028, 0.161).scale.set(1.05, 0.9, 0.9);
    for (const sd of [1, -1]) mesh(new THREE.SphereGeometry(0.0105, 8, 6), M.skin, head, sd * 0.017, -0.036, 0.15).castShadow = false;
    // eyes: white, iris, upper lid
    for (const ex of [0.052, -0.052]) {
      const w = mesh(new THREE.SphereGeometry(0.023, 12, 8), M.white, head, ex, 0.03, 0.137); w.scale.set(1.25, 0.82, 0.62); w.castShadow = false;
      mesh(new THREE.SphereGeometry(0.0125, 10, 8), M.eye, head, ex, 0.029, 0.147).castShadow = false;
      const lid = mesh(new THREE.SphereGeometry(0.025, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), M.skin, head, ex, 0.032, 0.137);
      lid.scale.set(1.3, 0.85, 0.68); lid.rotation.x = 0.5; lid.castShadow = false;
    }
    this.brows = [];
    for (const sd of [1, -1]) {
      const br = mesh(new THREE.BoxGeometry(0.058, 0.013, 0.018), M.brow, head, sd * 0.054, 0.071, 0.146);
      br.rotation.z = -sd * 0.12; br.rotation.y = sd * 0.28; br.castShadow = false; this.brows.push(br);
    }
    // lips
    const ul = mesh(new THREE.CapsuleGeometry(0.0075, 0.034, 2, 8), M.lip, head, 0, -0.075, 0.131); ul.rotation.z = Math.PI / 2; ul.scale.set(0.8, 1, 0.65); ul.castShadow = false;
    const ll = mesh(new THREE.CapsuleGeometry(0.0085, 0.028, 2, 8), M.lip, head, 0, -0.088, 0.127); ll.rotation.z = Math.PI / 2; ll.scale.set(0.85, 1, 0.65); ll.castShadow = false;
    this.hairGroup = joint(head);
    this.beardGroup = joint(head);
    this.accGroup = joint(this.root);

    this.arms = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 0.268 : -0.268;
      const inward = side === 'L' ? -1 : 1;
      const shoulder = joint(spine, sx, 0.5, 0);
      const AM = this.limbMat['arm' + side];
      const o = side === 'L' ? 1 : -1; // +1 when this arm's outside is +X
      mesh(new THREE.SphereGeometry(0.081, 10, 8), M.skin, shoulder, 0, 0.002, 0).scale.set(1.0, 0.98, 0.95); // deltoid (low-poly, chunky)
      // upper arm: deltoid flowing down the outside, biceps in front, triceps behind
      mesh(limbGeo(0.31, t => lerp(0.058, 0.042, t ** 0.9), [
        { t: 0.08, w: 0.24, a: o * Math.PI / 2, amp: 0.024, p: 0.8 }, // deltoid
        { t: 0.5, w: 0.19, a: 0, amp: 0.027, p: 2.2 },                 // biceps peak
        { t: 0.36, w: 0.25, a: Math.PI - o * 0.4, amp: 0.021 },        // triceps
      ]), AM, shoulder, 0, 0, 0);
      const elbow = joint(shoulder, 0, -0.3, 0);
      // chunky muscle lumps on the upper arm
      mesh(new THREE.SphereGeometry(0.058, 8, 6), AM, shoulder, 0, -0.145, 0.026).scale.set(0.92, 1.35, 1.0);       // biceps
      mesh(new THREE.SphereGeometry(0.052, 8, 6), AM, shoulder, o * 0.008, -0.12, -0.026).scale.set(0.9, 1.4, 0.92); // triceps
      mesh(new THREE.SphereGeometry(0.044, 12, 10), AM, elbow); // fills the bend
      // forearm: thick just below the elbow, tapering to a slim wrist
      mesh(limbGeo(0.27, t => 0.043 - 0.014 * t ** 1.2, [
        { t: 0.18, w: 0.19, a: o * 0.6, amp: 0.018 },  // brachioradialis
        { t: 0.25, w: 0.22, a: -o * 0.9, amp: 0.011 }, // flexors
      ]), AM, elbow, 0, 0.02, 0);
      mesh(new THREE.SphereGeometry(0.046, 8, 6), AM, elbow, o * 0.012, -0.07, 0.01).scale.set(0.95, 1.5, 1.0); // forearm
      const hand = joint(elbow, 0, -0.29, 0);
      mesh(new THREE.SphereGeometry(0.056, 10, 8), M.skin, hand).scale.set(0.72, 1.15, 1.0);
      const thumb = mesh(cap(0.017, 0.04, 6), M.skin, hand, inward * 0.028, -0.005, 0.035); thumb.rotation.z = inward * 0.5;
      this.arms[side] = { shoulder, elbow, hand };
    }

    // stun stars
    this.stars = new THREE.Group();
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), starMat);
      const a = (i / 4) * Math.PI * 2; s.position.set(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26);
      this.stars.add(s);
    }
    this.stars.position.y = 2.25; this.stars.visible = false; this.root.add(this.stars);

    // blob shadow + possession ring (floor decals, not parented to the jumping body)
    this.decals = new THREE.Group();
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.012; this.decals.add(blob); this.blob = blob;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 28), new THREE.MeshBasicMaterial({ color: 0xffa21f, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015; this.decals.add(ring); this.ring = ring; ring.visible = false;

    // decals/stars/ring stay separate; everything else under each joint is merged by material
    mergeStatic(this.body);
    this.pose = {}; // current angles
    this.runPhase = 0;
    this.ikState = { L: { w: 0, q: new THREE.Quaternion(), e: 0 }, R: { w: 0, q: new THREE.Quaternion(), e: 0 } };
  }

  setShadows(on) { this.root.traverse(o => { if (o.isMesh) o.castShadow = on; }); }

  // look: cosmetic ids; uniform: optional {color, trim, design, number, accent, shorts, shortsTrim}
  applyLook(look, uniform, ringColor) {
    const M = this.mats;
    const skin = findItem('skin', look.skin);
    M.skin.color.set(skin.color);
    for (const k in this.limbMat) this.limbMat[k].color.set(skin.color);
    M.lip.color.set(skin.color).lerp(new THREE.Color('#7a2e2a'), 0.32).multiplyScalar(0.82);
    const hc = findItem('hairColor', look.hairColor);
    M.hair.color.set(hc.color); M.stubble.color.set(hc.color);
    M.brow.color.set(hc.color).lerp(new THREE.Color('#120c08'), 0.35);
    const jersey = findItem('jersey', look.jersey);
    const shorts = findItem('shorts', look.shorts);
    const u = uniform || { color: jersey.color, trim: jersey.trim, design: jersey.design, number: look.number ?? 7, accent: jersey.trim, shorts: shorts.color, shortsTrim: shorts.trim, stripe: !!shorts.stripe };
    if (M.jersey.map) M.jersey.map.dispose();
    M.jersey.map = jerseyTexture({ color: u.color, trim: u.trim, design: u.design, number: u.number, accent: u.accent });
    M.jersey.color.set(0xffffff); M.jersey.needsUpdate = true;
    M.shorts.color.set(u.shorts); M.shortsTrim.color.set(u.shortsTrim);
    for (const st of this.stripes) st.visible = u.stripe !== false && (u.stripe || !!uniform);
    const shoe = findItem('shoes', look.shoes);
    M.shoe.color.set(shoe.color); M.sole.color.set(shoe.sole); M.accent.color.set(shoe.accent);
    M.acc.color.set(u.trim.toLowerCase() === '#ffffff' ? u.color : u.trim);
    if (ringColor) this.ring.material.color.set(ringColor);
    const acc = findItem('accessory', look.accessory).id;
    this.buildHair(acc === 'cap' && BIG_HAIR.includes(look.hair) ? 'buzz' : look.hair);
    this.buildBeard(findItem('beard', look.beard || 'none').id);
    mergeStatic(this.hairGroup); mergeStatic(this.beardGroup);
    this.buildAccessory(acc);
    this.buildGear(findItem('gear', look.gear || 'none').id);
  }

  // hair cap following the head: thick = distance off the scalp, theta = coverage from the crown,
  // tilt = how far the hairline rises at the forehead and drops at the nape
  hairCap(thick, front, side, back, bump = 0) {
    const geo = scalpGeo(thick, front, side, back);
    if (bump) bumpy(geo, bump, 55);
    const m = mesh(geo, this.mats.hair, this.hairGroup); m.material.side = THREE.DoubleSide; return m;
  }

  buildHair(id) {
    const g = this.hairGroup, M = this.mats;
    while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); }
    // headwear fit: band = extra radius over the scalp at headband height, crown = height a crown rests at
    const FIT = { bald: [0.004, 0.172], buzz: [0.007, 0.176], fadeLow: [0.008, 0.18], fade: [0.009, 0.19], crop: [0.012, 0.2],
      waves: [0.013, 0.18], flattop: [0.007, 0.255], curls: [0.01, 0.23], cornrows: [0.015, 0.18], spikes: [0.01, 0.2],
      afro: [0.062, 0.335], puff: [0.007, 0.35], mohawk: [0.007, 0.2], twists: [0.015, 0.215], bun: [0.01, 0.18], locks: [0.016, 0.18] };
    const f = FIT[id] || FIT.bald;
    this.hairR = headR(0.095) + f[0]; this.hairTop = f[1];
    // hairTop / hairR are used by headwear so it sits on the hair instead of inside it
    const onTop = (n, fn) => { for (let i = 0; i < n; i++) fn(i); };
    if (id === 'bald') return;
    if (id === 'buzz') { this.hairCap(0.004); return; }
    if (id === 'fadeLow') { this.hairCap(0.004); this.hairCap(0.011, 0.13, 0.1, 0.06); return; }
    if (id === 'fade') { this.hairCap(0.004); this.hairCap(0.02, 0.125, 0.1, 0.05); return; }
    if (id === 'crop') {
      this.hairCap(0.004); this.hairCap(0.024, 0.118, 0.085, 0.04, 0.009);
      return;
    }
    if (id === 'waves') {
      this.hairCap(0.007); onTop(4, i => {
        const ang = 0.35 + i * 0.27, r = 0.168 * Math.sin(ang);
        const t = mesh(new THREE.TorusGeometry(r, 0.0045, 4, 28), M.hair, g, 0, 0.036 + 0.168 * Math.cos(ang), -0.004 - 0.03 * i);
        t.rotation.x = Math.PI / 2 - 0.25; t.scale.set(HEAD_SX, 1, 1); t.castShadow = false;
      });
      return;
    }
    if (id === 'flattop') {
      this.hairCap(0.004);
      const ft = mesh(new THREE.CylinderGeometry(0.135, 0.15, 0.14, 18), M.hair, g, 0, 0.2, -0.012); ft.scale.x = HEAD_SX;
      return;
    }
    if (id === 'curls') {
      this.hairCap(0.004);
      const c = mesh(bumpy(new THREE.SphereGeometry(0.155, 18, 12), 0.02, 48), M.hair, g, 0, 0.13, -0.02); c.scale.set(0.95, 0.7, 1.0);
      return;
    }
    if (id === 'cornrows') {
      this.hairCap(0.004); onTop(7, i => {
        const dx = (i - 3) * 0.032, rr = Math.sqrt(Math.max(0.001, 0.166 ** 2 - (dx / HEAD_SX) ** 2));
        const holder = joint(g, dx, 0.036, -0.004); holder.rotation.y = -Math.PI / 2;
        const t = mesh(new THREE.TorusGeometry(rr, 0.0095, 4, 18, 3.2), M.hair, holder); t.rotation.z = 0.5; t.castShadow = false;
      });
      return;
    }
    if (id === 'spikes') {
      this.hairCap(0.007); onTop(13, i => {
        const ang = i === 0 ? 0 : 0.42 + (i > 6 ? 0.4 : 0), az = (i % 6) / 6 * Math.PI * 2 + (i > 6 ? 0.5 : 0);
        const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(az) * HEAD_SX, Math.cos(ang), Math.sin(ang) * Math.cos(az));
        const c = mesh(new THREE.ConeGeometry(0.03, 0.08, 5), M.hair, g, dir.x * 0.165, 0.036 + dir.y * 0.165, -0.004 + dir.z * 0.165 - 0.02);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      });
      return;
    }
    if (id === 'afro') {
      const af = mesh(bumpy(new THREE.SphereGeometry(0.22, 20, 14), 0.016, 40), M.hair, g, 0, 0.165, -0.075); af.scale.set(0.97, 0.9, 1.0);
      this.hairCap(0.004);
      return;
    }
    if (id === 'puff') {
      this.hairCap(0.004);
      const pf = mesh(bumpy(new THREE.CylinderGeometry(0.135, 0.148, 0.2, 18, 3), 0.012, 50), M.hair, g, 0, 0.225, -0.018); pf.scale.x = HEAD_SX;
      mesh(new THREE.SphereGeometry(0.135, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.hair, g, 0, 0.325, -0.018).scale.set(HEAD_SX, 0.35, 1);
      return;
    }
    if (id === 'mohawk') {
      this.hairCap(0.004);
      onTop(7, i => {
        const ang = -0.95 + i * 0.38;
        const f = mesh(new THREE.BoxGeometry(0.04, 0.075 - Math.abs(i - 2.5) * 0.007, 0.065), M.hair, g, 0, 0.036 + Math.cos(ang) * 0.178, -0.004 + Math.sin(-ang) * 0.178);
        f.rotation.x = ang;
      });
      return;
    }
    if (id === 'twists') {
      this.hairCap(0.009);
      onTop(24, i => {
        const k = (i + 0.5) / 24, ang = Math.acos(1 - k * 0.6), az = i * 2.39996;
        const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(az), Math.cos(ang), Math.sin(ang) * Math.cos(az));
        const y = 0.036 + dir.y * 0.16, r = headR(y) + 0.005;
        const t = mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.075, 5), M.hair, g, Math.sin(az) * r * HEAD_SX * Math.min(1, Math.sin(ang) * 1.6), y, Math.cos(az) * r * Math.min(1, Math.sin(ang) * 1.6) - 0.01);
        t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().add(new THREE.Vector3(0, 0.7, 0)).normalize());
        t.castShadow = false;
      });
      return;
    }
    if (id === 'bun') {
      this.hairCap(0.007);
      mesh(bumpy(new THREE.SphereGeometry(0.062, 12, 10), 0.006, 70), M.hair, g, 0, 0.17, -0.11);
      const tie = mesh(new THREE.TorusGeometry(0.04, 0.008, 4, 12), M.dark, g, 0, 0.15, -0.095); tie.rotation.x = 0.9;
      return;
    }
    if (id === 'locks') {
      this.hairCap(0.01); onTop(17, i => {
        const az = Math.PI * 0.42 + (i / 16) * Math.PI * 1.16; // sides and back, not the face
        const x = Math.sin(az) * 0.15 * HEAD_SX, z = Math.cos(az) * 0.15 - 0.01;
        const len = 0.26 + (i % 3) * 0.05;
        const l = mesh(new THREE.CylinderGeometry(0.019, 0.016, len, 5), M.hair, g, x * 1.05, 0.02 - len / 2, z * 1.05);
        l.rotation.set(-Math.cos(az) * 0.18, 0, Math.sin(az) * 0.18);
      });
      return;
    }
  }

  buildBeard(id) {
    const g = this.beardGroup, M = this.mats;
    while (g.children.length) { const c = g.children.pop(); c.geometry && c.geometry.dispose(); }
    if (id === 'none') return;
    // one shell over the jaw; top(phi) is the beard line (phi 0 = chin front, +-PI/2 = ears)
    const shell = (off, phiMax, top, mat) => {
      const segs = 22, rows = 7, pos = [], idx = [], bottom = HEAD_PROFILE[0][1] + 0.002;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= segs; i++) {
        const phi = -phiMax + (2 * phiMax) * i / segs, t = j / rows;
        const y = bottom + (top(Math.abs(phi)) - bottom) * t;
        const r = Math.max(0.03, headR(y)) + off;
        pos.push(Math.sin(phi) * r * HEAD_SX, y, Math.cos(phi) * r);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) { const a = j * (segs + 1) + i, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = mesh(geo, mat, g); m.castShadow = false; mat.side = THREE.DoubleSide; return m;
    };
    const P = Math.PI;
    const ramp = (p, p0, p1, y0, y1) => p <= p0 ? y0 : p >= p1 ? y1 : y0 + (y1 - y0) * (p - p0) / (p1 - p0);
    // beard line: under the lower lip at the center, up the mouth corners, rising to the sideburns
    const beardLine = p => p < 0.1 * P ? -0.1 : ramp(p, 0.1 * P, 0.46 * P, -0.066, 0.025);
    const stache = (mat) => { const m = mesh(new THREE.CapsuleGeometry(0.01, 0.044, 2, 8), mat, g, 0, -0.061, 0.141); m.rotation.z = Math.PI / 2; m.scale.set(1, 1, 0.7); m.castShadow = false; };
    if (id === 'stubble') { shell(0.002, 0.47 * P, beardLine, M.stubble); stache(M.stubble); }
    else if (id === 'full') { shell(0.011, 0.47 * P, beardLine, M.hair); stache(M.hair); }
    else if (id === 'mustache') stache(M.hair);
    else if (id === 'goatee') { stache(M.hair); shell(0.009, 0.14 * P, p => ramp(p, 0.08 * P, 0.14 * P, -0.1, -0.066), M.hair); }
    else if (id === 'strap') shell(0.007, 0.47 * P, p => ramp(p, 0.36 * P, 0.44 * P, -0.122, 0.025), M.hair);
  }

  clearTagged(tagName) {
    const rm = []; this.root.traverse(o => { if (o.userData[tagName]) rm.push(o); });
    rm.forEach(o => { o.parent.remove(o); o.geometry && o.geometry.dispose(); });
  }

  // head slot: sized from the current hair so nothing clips through it
  buildAccessory(id) {
    const M = this.mats, h = this.head;
    this.clearTagged('acc');
    const tag = m => { m.userData.acc = true; return m; };
    const R = this.hairR || 0.16;
    if (id === 'headband' || id === 'thinband') {
      const thin = id === 'thinband';
      const hb = tag(mesh(new THREE.TorusGeometry(R + (thin ? 0.004 : 0.01), thin ? 0.007 : 0.018, 6, 30), M.acc, h, 0, 0.085, -0.004));
      hb.rotation.x = Math.PI / 2 - 0.2; hb.scale.set(HEAD_SX, 1, thin ? 1 : 1.5);
    } else if (id === 'shades') {
      for (const sd of [1, -1]) {
        const l = tag(mesh(new THREE.BoxGeometry(0.066, 0.038, 0.01), M.dark, h, sd * 0.049, 0.032, 0.166)); l.rotation.y = sd * 0.2;
        const hinge = tag(mesh(new THREE.BoxGeometry(0.05, 0.01, 0.008), M.dark, h, sd * 0.1, 0.042, 0.145)); hinge.rotation.y = sd * 0.75;
        const arm = tag(mesh(new THREE.BoxGeometry(0.007, 0.01, 0.13), M.dark, h, sd * 0.136, 0.04, 0.065)); arm.rotation.y = sd * 0.06;
      }
      tag(mesh(new THREE.BoxGeometry(0.03, 0.008, 0.01), M.dark, h, 0, 0.045, 0.172));
    } else if (id === 'goggles') {
      const lens = tag(mesh(new THREE.CylinderGeometry(0.178, 0.178, 0.05, 18, 1, true, -0.75, 1.5), M.lens, h, 0, 0.033, -0.004));
      lens.scale.x = HEAD_SX; lens.material.side = THREE.DoubleSide;
      const band = tag(mesh(new THREE.CylinderGeometry(0.163, 0.163, 0.022, 20, 1, true, 0.75, Math.PI * 2 - 1.5), M.dark, h, 0, 0.033, -0.004));
      band.scale.x = HEAD_SX; band.material.side = THREE.DoubleSide;
      const rimT = tag(mesh(new THREE.TorusGeometry(0.178, 0.006, 4, 18, 1.5), M.dark, h, 0, 0.058, -0.004)); rimT.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 0.75 + Math.PI); rimT.scale.set(1, HEAD_SX, 1);
    } else if (id === 'cap') {
      const R0 = Math.max(0.016, (this.hairR || 0.16) - headR(0.095) + 0.008);
      const crown = tag(mesh(scalpGeo(R0, 0.105, 0.07, 0.02), M.acc, h)); crown.material.side = THREE.DoubleSide;
      // brim at the back (worn backwards): a flat half disc
      const brim = tag(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 16, 1, false, Math.PI / 2, Math.PI), M.acc, h, 0, 0.035, -0.135));
      brim.scale.set(1.15, 1, 0.75); brim.rotation.x = 0.12;
      tag(mesh(new THREE.SphereGeometry(0.013, 8, 6), M.acc, h, 0, 0.197 + R0 + 0.004, 0));
    } else if (id === 'earrings') {
      for (const sd of [1, -1]) tag(mesh(new THREE.OctahedronGeometry(0.011), M.silver, h, sd * 0.142, -0.032, 0.008));
    } else if (id === 'crown') {
      const top = this.hairTop || 0.172, cr = 0.088;
      const crown = tag(mesh(new THREE.CylinderGeometry(cr, cr * 0.94, 0.07, 12, 1, true), M.gold, h, 0, top + 0.03, -0.015));
      crown.material.side = THREE.DoubleSide;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; tag(mesh(new THREE.ConeGeometry(0.02, 0.055, 4), M.gold, h, Math.cos(a) * cr, top + 0.092, Math.sin(a) * cr - 0.015)); }
    }
  }

  // arm, leg and neck gear
  buildGear(id) {
    const M = this.mats;
    this.clearTagged('gear');
    const tag = m => { m.userData.gear = true; return m; };
    if (id === 'wristbands') {
      for (const s of ['L', 'R']) tag(mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.075, 12), M.acc, this.arms[s].elbow, 0, -0.225, 0));
    } else if (id === 'sleeve') {
      this.limbMat.armR.color.copy(M.acc.color);
    } else if (id === 'legsleeve') {
      this.limbMat.legL.color.copy(M.acc.color);
    } else if (id === 'kneepads') {
      for (const s of ['L', 'R']) tag(mesh(new THREE.CylinderGeometry(0.08, 0.077, 0.13, 12), M.dark, this.legs[s].knee, 0, -0.02, 0.003));
    } else if (id === 'tape') {
      for (const s of ['L', 'R']) {
        tag(mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.018, 8), M.white, this.arms[s].hand, 0, -0.045, 0.004));
        tag(mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 10), M.white, this.arms[s].elbow, 0, -0.255, 0));
      }
    } else if (id === 'chain') {
      const c = tag(mesh(new THREE.TorusGeometry(0.104, 0.011, 5, 22), M.gold, this.neck, 0, -0.045, 0.038)); c.rotation.x = Math.PI / 2 - 0.55;
      tag(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10), M.gold, this.spine, 0, 0.445, 0.163)).rotation.x = Math.PI / 2;
    } else if (id === 'tights') {
      this.limbMat.legL.color.copy(M.tights.color); this.limbMat.legR.color.copy(M.tights.color);
    }
  }

  // s: simulation state of the athlete (see game.js Athlete). s.ik holds world hand targets.
  animate(s, dt, time) {
    const P = this.pose;
    const speed = Math.hypot(s.vel.x, s.vel.z);
    const air = s.pos.y > 0.02;
    const a = s.action;
    let crouch = 0.12 + Math.sin(time * 2.2) * 0.015, lean = 0.05, twist = 0, sideLean = 0, headUp = 0;
    const L = { sx: 0.05, sz: 0.2, ex: -0.2 }, R = { sx: 0.05, sz: -0.2, ex: -0.2 };
    const legL = { tx: 0, tz: 0.05, kx: 0.08 }, legR = { tx: 0, tz: -0.05, kx: 0.08 };

    // ---- locomotion ----
    // each foot is planted for half the cycle and slides back under the body in a straight line at
    // exactly ground speed, then swings forward; the phase advances by distance, so feet never skate
    const runAmp = Math.min(1, speed / 5.5);
    const fwdDot = speed > 0.01 ? (Math.sin(s.facing) * s.vel.x + Math.cos(s.facing) * s.vel.z) / speed : 1;
    const latV = Math.cos(s.facing) * s.vel.x - Math.sin(s.facing) * s.vel.z; // velocity toward the model's left (+x)
    const gait = fwdDot > 0.35 ? 'run' : fwdDot < -0.35 ? 'back' : 'shuffle';
    const LEG = 0.8;
    const half = gait === 'run' ? 0.24 + 0.4 * runAmp : gait === 'back' ? 0.2 + 0.18 * runAmp : 0.14 + 0.12 * runAmp; // half a stride, metres
    const omega = speed > 0.35 && !air ? Math.min(gait === 'shuffle' ? 30 : 18, speed * Math.PI / (2 * half)) : 0;
    this.runPhase += dt * omega;
    this.gaitW = damp(this.gaitW || 0, omega > 0 ? 1 : 0, 10, dt); // ease into and out of the stride
    const ph = this.runPhase, gw = this.gaitW;
    // pos: +1 front -> -1 back in a straight line while planted, smooth swing back to the front; lift while swinging
    const foot = off => { const p = ((ph / (2 * Math.PI) + off) % 1 + 1) % 1; if (p < 0.5) return { pos: 1 - 4 * p, lift: 0 }; const q = (p - 0.5) * 2; return { pos: -Math.cos(Math.PI * q), lift: Math.sin(Math.PI * q) }; };
    const legLen = gait === 'shuffle' ? 0.65 : LEG; // effective leg length (bent knees), tuned so planted feet hold still
    const ang = d => Math.asin(Math.max(-0.95, Math.min(0.95, d / legLen)));
    const fL = foot(0), fR = foot(0.5);
    if (gw > 0.02 && !air) {
      if (gait === 'run') {
        legL.tx = -ang(fL.pos * half) * gw; legR.tx = -ang(fR.pos * half) * gw;
        legL.kx = 0.15 + fL.lift * (0.6 + 0.9 * runAmp) * gw;
        legR.kx = 0.15 + fR.lift * (0.6 + 0.9 * runAmp) * gw;
        L.sx = -0.85 * legL.tx; R.sx = -0.85 * legR.tx; L.ex = -0.7 - 0.5 * runAmp; R.ex = L.ex; L.sz = 0.17; R.sz = -0.17;
        lean = 0.1 + 0.2 * runAmp;
        crouch = 0.16 + (1 - Math.abs(fL.lift - fR.lift)) * 0.08 * runAmp; // body dips as each foot lands
      } else if (gait === 'back') {
        legL.tx = ang(fL.pos * half) * gw; legR.tx = ang(fR.pos * half) * gw;
        legL.kx = 0.3 + fL.lift * 0.6 * gw; legR.kx = 0.3 + fR.lift * 0.6 * gw;
        crouch = 0.35; lean = 0.1;
      } else { // side shuffle: lead foot steps out, trail foot gathers, feet never cross
        const sg = latV >= 0 ? 1 : -1, base = s.defending ? 0.36 : 0.22;
        legL.tz = base + ang(sg * fL.pos * half) * gw; legR.tz = -base + ang(sg * fR.pos * half) * gw;
        legL.kx = 0.35 + fL.lift * 0.3 * gw; legR.kx = 0.35 + fR.lift * 0.3 * gw;
        crouch = 0.42 + (1 - Math.abs(fL.lift - fR.lift)) * 0.05;
      }
    }

    // ---- plant-and-cut: lean into sharp direction changes and sink a little on the plant ----
    if (this.pvx === undefined) { this.pvx = s.vel.x; this.pvz = s.vel.z; }
    const ddt = Math.max(dt, 1e-3), cax = (s.vel.x - this.pvx) / ddt, caz = (s.vel.z - this.pvz) / ddt;
    this.pvx = s.vel.x; this.pvz = s.vel.z;
    const cutSide = Math.cos(s.facing) * cax - Math.sin(s.facing) * caz; // push toward the body's +X
    const fwdAcc = Math.sin(s.facing) * cax + Math.cos(s.facing) * caz;
    this.cut = damp(this.cut || 0, air ? 0 : Math.max(-1, Math.min(1, cutSide / 45)), 12, dt);
    this.plant = damp(this.plant || 0, air ? 0 : Math.min(1, Math.hypot(cax, caz) / 50), 12, dt);
    // burst: lean into the first steps; stop: sit back on a staggered jump-stop
    this.burst = damp(this.burst || 0, air ? 0 : Math.max(0, Math.min(1, fwdAcc / 30)), 9, dt);
    const braking = speed > 0.01 ? -(s.vel.x * cax + s.vel.z * caz) / speed : 0;
    this.stopK = damp(this.stopK || 0, air || speed > 3 ? 0 : Math.max(0, Math.min(1, braking / 25)), 14, dt);
    sideLean -= this.cut * 0.4; twist += this.cut * 0.15; crouch += this.plant * 0.12;
    lean += this.burst * 0.28;
    if (this.stopK > 0.05) {
      const st = this.stopK;
      legL.tx += -0.35 * st; legR.tx += 0.25 * st; legL.kx += 0.25 * st; legR.kx += 0.35 * st;
      crouch += 0.2 * st; lean -= 0.12 * st;
    }

    // ---- defense stance ----
    if (s.defending && !air && !s.stun) {
      crouch = 0.78; lean = 0.38; headUp = 0.25;
      if (!(gait === 'shuffle' && gw > 0.3)) { legL.tz = Math.max(legL.tz, 0.32); legR.tz = Math.min(legR.tz, -0.32); } // the shuffle already set wide, planted feet
      L.sz = 1.05; R.sz = -1.05; L.sx = -0.55; R.sx = -0.55; L.ex = -0.55; R.ex = -0.55;
      if (gw > 0.3) { const k = Math.sin(ph); L.sz += k * 0.08; R.sz += k * 0.08; }
    }

    // ---- dribbling ----
    const low = s.dribbleLow || 0;
    if (s.hasBall && !a && !s.stun) {
      crouch = Math.max(crouch, 0.45 + low * 0.32);
      lean = Math.max(lean, 0.28 + low * 0.15); headUp = 0.35;
      const right = s.ballHand === 'R';
      const o = right ? L : R;
      // off arm: relaxed at speed, an arm-bar shield when the defender is close
      o.sx = -0.55 - low * 0.55; o.sz = (right ? 1 : -1) * (0.35 + low * 0.35); o.ex = -0.9 + low * 0.5;
      twist = (right ? -1 : 1) * (0.12 + low * 0.18);
      // staggered stance: ball-side foot back
      if (speed < 0.35) { (right ? legR : legL).tx = 0.25; (right ? legL : legR).tx = -0.2; }
      // ball hand guide pose (IK overrides it while it reaches the ball)
      const b = right ? R : L; b.sx = -0.45; b.sz = right ? -0.3 : 0.3; b.ex = -0.7;
    }

    if (air && !a) {
      legL.tx = -0.55; legR.tx = -0.15; legL.kx = 1.05; legR.kx = 0.55; crouch = 0;
      if (!s.hasBall) { L.sx = -2.95; R.sx = -2.95; L.sz = 0.2; R.sz = -0.2; L.ex = -0.05; R.ex = -0.05; }
      else { L.sx = -1.0; R.sx = -1.0; L.ex = -1.0; R.ex = -1.0; }
    }

    // ---- actions ----
    if (a === 'shoot' || a === 'layup') {
      const sh = s.shot; const released = sh && sh.released;
      const jumpAt = (sh && sh.jumpAt) || 0.18;
      const dip = Math.min(1, (s.actionT || 0) / Math.max(0.05, jumpAt));
      crouch = air ? 0 : (released ? 0.08 : 0.2 + 0.45 * dip * dip);  // sink into the legs, then explode up
      if (air) {
        const vyUp = Math.max(0, Math.min(1, (s.vy || 0) / 3.5));
        legL.tx = -0.12 - 0.1 * (1 - vyUp); legR.tx = -0.05; legL.kx = 0.1 + 0.3 * (1 - vyUp); legR.kx = 0.08 + 0.2 * (1 - vyUp);
      }
      if (a === 'layup') { legL.tx = -1.15; legL.kx = 1.45; legR.tx = 0.15; legR.kx = 0.25; }
      // follow-through when the ball is gone: shooting arm up, wrist down
      R.sx = released ? -3.0 : -2.5; R.sz = -0.12; R.ex = released ? -0.05 : -1.3;
      L.sx = released ? -2.0 : -2.3; L.sz = released ? 0.6 : 0.45; L.ex = released ? -0.35 : -1.0; // guide hand falls away
      if (a === 'layup') { R.sx = -3.05; R.ex = -0.05; L.sx = -0.9; L.ex = -0.5; L.sz = 0.3; }
      lean = -0.04; headUp = 0.3;
    } else if (a === 'dunk' && s.dunk) {
      crouch = 0;
      if (s.dunk.phase === 'rise') {
        const u = s.dunk.u || 0, ty = s.dunk.type;
        legL.tx = -1.3; legL.kx = 1.6; legR.tx = 0.35; legR.kx = 0.7; lean = -0.1; headUp = 0.35;
        R.sx = -2.9; L.sx = -2.9; R.ex = -0.6; L.ex = -0.6;
        if (ty === 'windmill') {
          // free arm up for balance, body arches as the ball comes over the top
          L.sx = -2.4; L.sz = 0.5; L.ex = -0.3; lean = -0.25 + u * 0.3;
          legR.tx = 0.5; legR.kx = 1.1;
        } else if (ty === 'legs') {
          // both knees pulled up and apart so the ball can pass under
          const k = Math.sin(Math.min(1, u / 0.75) * Math.PI);
          legL.tx = -0.6 - 1.0 * k; legR.tx = -0.5 - 1.0 * k; legL.kx = 1.0 + 0.9 * k; legR.kx = 1.0 + 0.9 * k;
          legL.tz = 0.1 + 0.32 * k; legR.tz = -0.1 - 0.32 * k; lean = 0.25 * k - 0.1;
          L.sx = -1.2; R.sx = -1.2; L.ex = -0.5; R.ex = -0.5;
        } else if (ty === 'spin') {
          // tucked spin
          legL.tx = -1.0; legL.kx = 1.5; legR.tx = -0.6; legR.kx = 1.3; lean = 0.05;
        }
      } else { // hanging on the rim
        legL.tx = -0.35; legR.tx = -0.15; legL.kx = 0.5; legR.kx = 0.35; lean = -0.25; headUp = 0.2;
        R.sx = -3.0; L.sx = -3.0; R.ex = -0.1; L.ex = -0.1;
      }
    } else if (a === 'move' && s.move) {
      const mv = s.move, u = Math.min(1, mv.t / mv.dur);
      // chained moves start from the previous move's depth instead of popping back up to neutral
      if (this.lastMove !== mv) { this.moveCarry = this.moveK || 0; this.lastMove = mv; }
      const k = Math.max(Math.sin(u * Math.PI), this.moveCarry * (1 - u * 2.2));
      this.moveK = k;
      const dir = mv.side; // +1 = toward model's left
      crouch = 0.72 + k * 0.12; lean = 0.38; headUp = 0.35;
      sideLean = -dir * 0.3 * k;
      if (mv.type === 'between') {
        // wide split stance, ball goes through the legs
        legL.tx = -0.75 * k; legR.tx = 0.55 * k; legL.kx = 1.0; legR.kx = 0.7; legL.tz = 0.18; legR.tz = -0.18;
        lean = 0.5;
      } else if (mv.type === 'behind') {
        twist = 0.55 * k * dir; sideLean = -dir * 0.2 * k;
        legL.tz = 0.3 * k; legR.tz = -0.3 * k;
      } else if (mv.type === 'stand') { // crossover in place: sit low and switch hands, feet stay put
        legL.tz = 0.28; legR.tz = -0.28; legL.kx = legR.kx = 0.8; twist = 0.15 * k * (mv.to === 'L' ? 1 : -1); sideLean = 0;
      } else { // crossovers / directional: plant the outside foot and push off
        const plant = dir > 0 ? legR : legL, drive = dir > 0 ? legL : legR;
        plant.tz = -dir * 0.42 * k; plant.kx = 0.9;
        drive.tz = dir * 0.18 * k; drive.tx = -0.4 * k; drive.kx = 0.7;
        twist = dir * 0.2 * k;
      }
      // off arm swings for balance
      const right = (u < 0.5 ? mv.from : mv.to) === 'R';
      const o = right ? L : R; o.sx = -0.7; o.sz = (right ? 1 : -1) * 0.7; o.ex = -0.6;
    } else if (a === 'slap') {
      this.moveK = 0;
      const k = Math.min(1, s.actionT / 0.26);
      R.sx = -1.4; R.sz = -1.55 + k * 2.3; R.ex = -0.12;
      twist = 0.55 - k * 1.0; lean = 0.4; crouch = Math.max(crouch, 0.45);
    }

    if (s.stun > 0) {
      const w = Math.sin(time * 9);
      crouch = 0.3; sideLean = w * 0.2; twist = Math.sin(time * 5) * 0.3; headUp = 0;
      L.sx = 0.1; R.sx = 0.1; L.sz = 0.35 + w * 0.2; R.sz = -0.35 + w * 0.2; L.ex = -0.2; R.ex = -0.2;
    }
    // ankles broken: flailing on the way down, sprawled, then scrambling up
    let fallK = 0;
    if (s.fall > 0) {
      const el = 1.8 - s.fall;
      fallK = el < 0.28 ? el / 0.28 : s.fall < 0.45 ? s.fall / 0.45 : 1;
      fallK = fallK * fallK * (3 - 2 * fallK);
      crouch = 0.2; lean = -0.2; twist = 0; sideLean = 0; headUp = 0.6;
      legL.tx = -0.9; legL.kx = 0.5; legR.tx = -0.4; legR.kx = 1.1; legL.tz = 0.25; legR.tz = -0.2;
      const flail = el < 0.4 ? Math.sin(time * 30) * 0.4 : 0;
      L.sx = -1.6 + flail; R.sx = -1.4 - flail; L.sz = 1.2; R.sz = -1.2; L.ex = -0.3; R.ex = -0.3;
    }
    this.stars.visible = s.stun > 0;
    if (this.stars.visible) { this.stars.rotation.y = time * 6; this.stars.position.y = 2.2 - crouch * 0.15; }
    if (s.landT > 0) crouch = Math.max(crouch, s.landT * 2.4);
    if (air) { this.airT = (this.airT || 0) + dt; this.peakY = Math.max(this.peakY || 0, s.pos.y); this.landAge = 9; }
    else if (this.airT > 0) { this.landHit = Math.min(1, 0.35 + (this.peakY || 0) * 1.1); this.airT = 0; this.peakY = 0; this.landAge = 0; }
    else this.landAge = (this.landAge ?? 9) + dt;
    if (this.landAge < 0.4 && s.fall <= 0) {
      const t = this.landAge, k = t < 0.05 ? t / 0.05 : Math.exp(-(t - 0.05) * 8);
      crouch += 0.5 * this.landHit * k; lean += 0.12 * this.landHit * k;
      if (!s.hasBall && !a) { L.sz += 0.35 * k; R.sz -= 0.35 * k; L.sx -= 0.3 * k; R.sx -= 0.3 * k; }
    }
    crouch = Math.min(crouch, 1.05);

    // ---- apply FK with damping ----
    const k = 16;
    const set = (key, v, kk = k) => { P[key] = damp(P[key] ?? v, v, kk, dt); return P[key]; };
    this.hips.position.y = 0.98 - set('crouch', crouch, this.landAge < 0.1 ? 30 : 14) * 0.2;
    this.spine.rotation.x = set('lean', lean + P.crouch * 0.22);
    this.spine.rotation.y = set('twist', twist, 14);
    this.spine.rotation.z = set('slean', sideLean, 14);
    const c = P.crouch;
    const toe = set('toe', air && s.fall <= 0 ? 0.45 : 0, 12);
    if (a !== 'move') this.moveK = damp(this.moveK || 0, 0, 8, dt);
    for (const [side, lg] of [['L', legL], ['R', legR]]) {
      const leg = this.legs[side];
      // while striding the legs track the gait almost exactly (heavy smoothing would shrink the step and make the feet skate)
      const lk = this.gaitW > 0.5 && !a ? 70 : 20;
      leg.thigh.rotation.x = set('t' + side, lg.tx - c * 0.75, lk);
      leg.thigh.rotation.z = set('tz' + side, lg.tz, lk);
      leg.knee.rotation.x = set('k' + side, lg.kx + c * 1.35, lk);
      leg.ankle.rotation.x = -leg.thigh.rotation.x - leg.knee.rotation.x + toe; // flat on the floor, pointed in the air
    }
    const ak = a === 'slap' ? 40 : 22;
    for (const [side, ar] of [['L', L], ['R', R]]) {
      const arm = this.arms[side];
      arm.shoulder.rotation.set(set('sx' + side, ar.sx, ak), 0, set('sz' + side, ar.sz, ak));
      arm.elbow.rotation.x = set('ex' + side, ar.ex, ak);
    }
    this.head.rotation.x = set('hx', -P.lean * 0.6 - headUp * 0.5);
    this.head.rotation.y = -P.twist * 0.6;
    this.head.rotation.z = s.stun > 0 ? Math.sin(time * 7) * 0.25 : 0;

    this.root.position.set(s.pos.x, s.pos.y, s.pos.z);
    this.body.position.y = -c * 0.06;
    // fall over backwards from the feet
    P.fall = damp(P.fall ?? 0, fallK, 25, dt);
    this.body.rotation.x = -1.42 * P.fall;
    this.body.position.y += 0.16 * P.fall;
    this.body.position.z = 0.25 * P.fall;
    this.root.rotation.y = s.facing;

    // ---- arm IK: hands go to the ball (dribble, shot set, dunk) or the rim ----
    const ik = s.ik || {};
    const ikk = ik.rim ? 30 : ik.fast ? 45 : 26;
    if (ik.R || ik.L) this.root.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const st = this.ikState[side];
      const target = ik[side];
      st.w = damp(st.w, target ? 1 : 0, target ? 20 : 10, dt);
      if (target) this.solveArm(side, target, dt, ikk);
      if (st.w > 0.001) {
        const arm = this.arms[side];
        _q.copy(arm.shoulder.quaternion).slerp(st.q, st.w);
        arm.shoulder.quaternion.copy(_q);
        arm.elbow.rotation.x = arm.elbow.rotation.x + (st.e - arm.elbow.rotation.x) * st.w;
      }
    }

    this.decals.position.set(s.pos.x, 0, s.pos.z);
    const sc = Math.max(0.45, 1 - s.pos.y * 0.35);
    this.blob.scale.set(sc, sc, sc);
    this.ring.visible = !!s.hasBall;
  }

  // two-bone IK in the spine's space: upper arm 0.30, forearm+hand 0.31
  solveArm(side, targetWorld, dt, kk) {
    const st = this.ikState[side];
    const arm = this.arms[side];
    _t.copy(targetWorld); this.spine.worldToLocal(_t);
    _d.copy(_t).sub(arm.shoulder.position);
    const L1 = 0.3, L2 = 0.31;
    let D = _d.length();
    if (D < 1e-4) return;
    _d.divideScalar(D);
    D = Math.min(Math.max(D, 0.12), L1 + L2 - 0.002);
    const a1 = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    const C = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2))));
    const bend = Math.PI - C;
    // elbow points out to the side and back
    _p.set(side === 'L' ? 0.75 : -0.75, -0.35, -0.55).normalize();
    _p.addScaledVector(_d, -_p.dot(_d));
    if (_p.lengthSq() < 1e-6) _p.set(0, 0, -1);
    _p.normalize();
    _u.copy(_d).multiplyScalar(Math.cos(a1)).addScaledVector(_p, Math.sin(a1)).normalize();
    _q1.setFromUnitVectors(_down, _u);
    // twist so the elbow's bend plane points at the target
    _b.copy(_d).addScaledVector(_u, -_d.dot(_u));
    if (_b.lengthSq() > 1e-8) {
      _b.normalize();
      _z.set(0, 0, 1).applyQuaternion(_q1);
      const ang = Math.atan2(_cr.crossVectors(_z, _b).dot(_u), _z.dot(_b));
      _q2.setFromAxisAngle(_u, ang);
      _q1.premultiply(_q2);
    }
    if (st.w < 0.05) { st.q.copy(_q1); st.e = -bend; }
    else { st.q.slerp(_q1, Math.min(1, kk * dt)); st.e += (-bend - st.e) * Math.min(1, kk * dt); }
  }
}

const _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _u = new THREE.Vector3();
const _b = new THREE.Vector3(), _z = new THREE.Vector3(), _cr = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
