// Basketball: free-flight physics with floor, rim, backboard and wall collisions.
import * as THREE from '../vendor/three.module.min.js';
import { HOOP, RIM_R, LAYOUT, hoopList, boardFor, BASELINE2_X } from './court.js';
import { ballTexture } from './paint.js';
import { findItem } from './data.js';

export const BALL_R = 0.12;
export const GRAVITY = -9.8;
const WALL = { x0: -10.5, x1: 9.2, z0: -9.0, z1: 9.0 };
const wallX0 = () => LAYOUT.full ? BASELINE2_X - 1.9 : WALL.x0;

export class Ball {
  constructor() {
    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), this.mat);
    this.mesh.castShadow = true;
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; this.shadow = sh;
    this.pos = new THREE.Vector3(0, 1, 0);
    this.vel = new THREE.Vector3();
    this.spin = new THREE.Vector3();
    this.owner = null;       // Athlete holding it, or null when free
    this.denyScore = false;  // true for a timed miss
    this.ghost = false;      // true for a guaranteed make: passes rim/board until it drops through
    this.events = [];        // collisions this frame: 'floor','rim','board','score'
    this.prevY = 1;
    this.scoredHoop = HOOP;  // which hoop the last 'score' event was in
  }

  setDesign(id) {
    const item = findItem('ball', id);
    if (this.mat.map) this.mat.map.dispose();
    this.mat.map = ballTexture(item);
    this.mat.emissive.set(item.glow || 0x000000);
    this.mat.emissiveIntensity = item.glow ? 0.25 : 0;
    this.mat.needsUpdate = true;
  }

  // integrate a free ball; returns list of events
  step(dt) {
    this.events.length = 0;
    if (this.owner) return this.events;
    const sub = 4, h = dt / sub;
    for (let i = 0; i < sub; i++) this._sub(h);
    // roll spin visual
    this.mesh.rotation.x += this.vel.z * dt / BALL_R * 0.5;
    this.mesh.rotation.z -= this.vel.x * dt / BALL_R * 0.5;
    return this.events;
  }

  _sub(h) {
    const p = this.pos, v = this.vel;
    this.prevY = p.y;
    v.y += GRAVITY * h;
    p.addScaledVector(v, h);

    const hoops = hoopList();
    // scoring: crossing the rim plane downward inside a ring
    if (this.prevY >= HOOP.y && p.y < HOOP.y && v.y < 0) {
      for (const H of hoops) {
        const d = Math.hypot(p.x - H.x, p.z - H.z);
        if (d >= RIM_R - BALL_R * 0.35) continue;
        if (this.denyScore) {
          // a timed miss that found its way in: it spins back out
          let ox = p.x - H.x, oz = p.z - H.z; const ol = Math.hypot(ox, oz) || 1; if (ol < 0.02) { ox = -1; oz = 0; }
          p.y = H.y + 0.02; v.y = 1.6; v.x = ox / (ol || 1) * 1.6; v.z = oz / (ol || 1) * 1.6;
          this.events.push('rim');
        } else { this.scoredHoop = H; this.events.push('score'); v.x *= 0.25; v.z *= 0.25; v.y *= 0.45; this.ghost = false; }
      }
    }
    if (this.ghost && v.y < 0 && p.y < HOOP.y - 0.05) this.ghost = false;
    if (this.ghost) { this._floor(h); return; }

    for (const H of hoops) {
      // rim (circle of radius RIM_R in the plane y = H.y)
      const dx = p.x - H.x, dz = p.z - H.z;
      const dh = Math.hypot(dx, dz) || 1e-6;
      if (dh < 1.2) {
        const cx = H.x + dx / dh * RIM_R, cz = H.z + dz / dh * RIM_R;
        const nx = p.x - cx, ny = p.y - H.y, nz = p.z - cz;
        const nd = Math.hypot(nx, ny, nz);
        const minD = BALL_R + 0.012;
        if (nd < minD && nd > 1e-6) {
          const ux = nx / nd, uy = ny / nd, uz = nz / nd;
          p.x += ux * (minD - nd); p.y += uy * (minD - nd); p.z += uz * (minD - nd);
          const vn = v.x * ux + v.y * uy + v.z * uz;
          if (vn < 0) {
            const e = 0.55;
            v.x -= (1 + e) * vn * ux; v.y -= (1 + e) * vn * uy; v.z -= (1 + e) * vn * uz;
            v.multiplyScalar(0.9);
            v.x *= 0.8; v.z *= 0.8; // rebounds stay near the rim instead of flying out of bounds
            if (-vn > 0.6) this.events.push('rim');
          }
        }
      }
      // backboard (AABB)
      const B = boardFor(H);
      const qx = Math.max(B.x0, Math.min(p.x, B.x1));
      const qy = Math.max(B.y0, Math.min(p.y, B.y1));
      const qz = Math.max(B.z0, Math.min(p.z, B.z1));
      const bx = p.x - qx, by = p.y - qy, bz = p.z - qz;
      const bd = Math.hypot(bx, by, bz);
      if (bd < BALL_R && bd > 1e-6) {
        const ux = bx / bd, uy = by / bd, uz = bz / bd;
        p.x += ux * (BALL_R - bd); p.y += uy * (BALL_R - bd); p.z += uz * (BALL_R - bd);
        const vn = v.x * ux + v.y * uy + v.z * uz;
        if (vn < 0) { v.x -= 1.6 * vn * ux; v.y -= 1.6 * vn * uy; v.z -= 1.6 * vn * uz; if (-vn > 0.8) this.events.push('board'); }
      }
    }

    this._floor(h);
  }

  _floor(h) {
    const p = this.pos, v = this.vel;
    if (p.y < BALL_R) {
      p.y = BALL_R;
      this.denyScore = false;
      if (v.y < -0.4) { this.events.push('floor:' + (-v.y).toFixed(2)); v.y = -v.y * 0.76; v.x *= 0.85; v.z *= 0.85; }
      else { v.y = 0; v.x *= 1 - 1.2 * h; v.z *= 1 - 1.2 * h; }
    }
    // invisible arena walls
    const x0 = wallX0();
    let wall = false;
    if (p.x < x0) { p.x = x0; v.x = Math.abs(v.x) * 0.5; wall = true; }
    if (p.x > WALL.x1) { p.x = WALL.x1; v.x = -Math.abs(v.x) * 0.5; wall = true; }
    if (p.z < WALL.z0) { p.z = WALL.z0; v.z = Math.abs(v.z) * 0.5; wall = true; }
    if (p.z > WALL.z1) { p.z = WALL.z1; v.z = -Math.abs(v.z) * 0.5; wall = true; }
    if (wall && !this.events.includes('wall')) this.events.push('wall'); // hit the stands / fence: out of play
  }

  sync() {
    this.mesh.position.copy(this.pos);
    this.shadow.position.set(this.pos.x, 0.013, this.pos.z);
    const s = Math.max(0.3, 1 - this.pos.y * 0.15);
    this.shadow.scale.set(s, s, s);
    this.shadow.material.opacity = 0.35 * s;
  }
}

// Velocity to fly from p0 to target in time T under gravity.
export function launchVelocity(p0, target, T) {
  return new THREE.Vector3(
    (target.x - p0.x) / T,
    (target.y - p0.y - 0.5 * GRAVITY * T * T) / T,
    (target.z - p0.z) / T,
  );
}
