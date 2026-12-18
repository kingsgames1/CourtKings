// Green-release fire: after a perfect (green) release, the ball is wrapped in green flames,
// sparks pour off it and a glowing trail follows it to the rim. Two Points objects and one
// sprite, all additive, so it costs three draw calls and stays cheap on Chromebooks.
import * as THREE from '../vendor/three.module.min.js';
import { BALL_R } from './ball.js';

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const SPARKS = 220, TRAIL = 70;
const HOT = new THREE.Color(0xeaffd8), GREEN = new THREE.Color(0x39ff6a), DEEP = new THREE.Color(0x0b8f3a);

export class GreenFx {
  constructor(scene) {
    const tex = glowTexture();
    const pts = (n, size) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
      p.frustumCulled = false; p.visible = false; p.renderOrder = 5; return p;
    };
    this.sparks = pts(SPARKS, 0.13);
    this.trail = pts(TRAIL, 0.26);
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x39ff6a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.aura.visible = false; this.aura.renderOrder = 4;
    // flame shell hugging the ball, so the ball itself reads as green fire
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.16, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x39ff6a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.shell.visible = false; this.shell.renderOrder = 6;
    this.sv = new Float32Array(SPARKS * 3); this.sl = new Float32Array(SPARKS); this.sm = new Float32Array(SPARKS);
    this.tp = []; // recent ball positions, newest first
    this.next = 0; this.on = 0; this.fade = 0; this.ball = null; this.emitAcc = 0;
    this.setScene(scene);
  }
  setScene(scene) { for (const o of [this.sparks, this.trail, this.aura, this.shell]) if (o.parent !== scene) scene.add(o); }
  // ball: the Ball (has .mesh). Burns for up to `dur` seconds or until stop().
  start(ball, dur = 2.6) {
    this.restoreBall();
    this.ball = ball; this.on = dur; this.fade = 1; this.tp.length = 0;
    const m = ball.mat; // the ball glows green while it burns
    if (m && m.emissive) this.saved = { mat: m, e: m.emissive.getHex(), i: m.emissiveIntensity };
    this.sparks.visible = this.trail.visible = this.aura.visible = this.shell.visible = true;
  }
  stop() { this.on = Math.min(this.on, 0.35); } // let it burn out quickly (scored, blocked, picked up)
  restoreBall() { if (this.saved) { this.saved.mat.emissive.setHex(this.saved.e); this.saved.mat.emissiveIntensity = this.saved.i; this.saved = null; } }
  update(dt) {
    if (!this.sparks.visible) return;
    const b = this.ball && this.ball.mesh.position;
    if (this.on > 0) this.on -= dt; else this.fade = Math.max(0, this.fade - dt * 2.5);
    const live = this.on > 0 && b;

    // sparks: born all over the ball's surface, licking up and back like flames
    if (live) {
      this.emitAcc += dt * 650;
      while (this.emitAcc >= 1) {
        this.emitAcc--;
        const i = this.next; this.next = (this.next + 1) % SPARKS;
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const nx = s * Math.cos(a), ny = u, nz = s * Math.sin(a), r = BALL_R * (1.0 + Math.random() * 0.3);
        const P = this.sparks.geometry.attributes.position.array;
        P[i * 3] = b.x + nx * r; P[i * 3 + 1] = b.y + ny * r; P[i * 3 + 2] = b.z + nz * r;
        const out = 0.25 + Math.random() * 0.5;
        this.sv[i * 3] = nx * out; this.sv[i * 3 + 1] = ny * out + 0.6 + Math.random() * 0.6; this.sv[i * 3 + 2] = nz * out;
        this.sm[i] = this.sl[i] = 0.25 + Math.random() * 0.3;
      }
    }
    const P = this.sparks.geometry.attributes.position.array, C = this.sparks.geometry.attributes.color.array, c = new THREE.Color();
    for (let i = 0; i < SPARKS; i++) {
      if (this.sl[i] <= 0) { C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = 0; continue; }
      this.sl[i] -= dt;
      const k = Math.max(0, this.sl[i] / this.sm[i]); // 1 = just born
      P[i * 3] += this.sv[i * 3] * dt; P[i * 3 + 1] += this.sv[i * 3 + 1] * dt; P[i * 3 + 2] += this.sv[i * 3 + 2] * dt;
      c.copy(DEEP).lerp(GREEN, Math.min(1, k * 1.6)).lerp(HOT, Math.max(0, k - 0.6) * 2).multiplyScalar(k * this.fade);
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true; this.sparks.geometry.attributes.color.needsUpdate = true;

    // trail: the ball's recent path, filled in between frames so it's a solid streak
    if (live) {
      const last = this.tp[0];
      if (last) {
        const d = last.distanceTo(b), steps = Math.min(6, Math.floor(d / 0.05));
        for (let s = 1; s <= steps; s++) this.tp.unshift(last.clone().lerp(b, s / (steps + 1)));
      }
      this.tp.unshift(b.clone());
    } else if (this.tp.length) this.tp.pop();
    this.tp.length = Math.min(this.tp.length, TRAIL);
    const TP = this.trail.geometry.attributes.position.array, TC = this.trail.geometry.attributes.color.array;
    for (let i = 0; i < TRAIL; i++) {
      const p = this.tp[i];
      if (!p) { TC[i * 3] = TC[i * 3 + 1] = TC[i * 3 + 2] = 0; continue; }
      TP[i * 3] = p.x; TP[i * 3 + 1] = p.y; TP[i * 3 + 2] = p.z;
      const k = (1 - i / TRAIL) ** 1.6 * this.fade;
      c.copy(DEEP).lerp(GREEN, k).multiplyScalar(k * 0.9);
      TC[i * 3] = c.r; TC[i * 3 + 1] = c.g; TC[i * 3 + 2] = c.b;
    }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.color.needsUpdate = true;

    // aura: a flickering green glow that swallows the ball
    if (b) this.aura.position.copy(b);
    const fl = 0.85 + Math.sin(performance.now() * 0.03) * 0.08 + Math.random() * 0.07;
    this.aura.scale.setScalar(BALL_R * 6.2 * fl);
    this.aura.material.opacity = 0.75 * this.fade * (live ? 1 : 0.6);
    if (b) { this.shell.position.copy(b); this.shell.scale.setScalar(0.94 + Math.random() * 0.12); this.shell.rotation.set(Math.random() * 6, Math.random() * 6, 0); }
    this.shell.material.opacity = 0.6 * this.fade * (live ? 1 : 0.5);
    if (this.saved) { this.saved.mat.emissive.setHex(0x2bff5e); this.saved.mat.emissiveIntensity = 0.85 * this.fade * fl; }
    if (this.fade <= 0 && !this.tp.length && !live) {
      this.sparks.visible = this.trail.visible = this.aura.visible = this.shell.visible = false; this.sl.fill(0);
      this.restoreBall();
    }
  }
}
