// Water splash out of the net on a clean make. One small pooled Points object (a single draw call),
// so it stays cheap on Chromebooks.
import * as THREE from '../vendor/three.module.min.js';

const MAX = 90;
export class Splash {
  constructor(scene) {
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({ color: 0xbfe6ff, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false; this.points.visible = false;
    scene.add(this.points);
    this.t = 0; this.next = 0;
  }
  setScene(scene) { if (this.points.parent !== scene) scene.add(this.points); }
  // x,y,z = bottom of the net; n = droplets
  burst(x, y, z, n = 60) {
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.12;
      const up = k < n * 0.25; // a few drops kick up through the rim, the rest pour out of the bottom
      this.pos[i * 3] = x + Math.cos(a) * r;
      this.pos[i * 3 + 1] = up ? y + 0.35 : y + Math.random() * 0.15;
      this.pos[i * 3 + 2] = z + Math.sin(a) * r;
      const out = up ? 0.6 + Math.random() * 0.8 : 0.4 + Math.random() * 1.4;
      this.vel[i * 3] = Math.cos(a) * out;
      this.vel[i * 3 + 1] = up ? 1.6 + Math.random() * 1.6 : -0.6 - Math.random() * 2.2;
      this.vel[i * 3 + 2] = Math.sin(a) * out;
      this.life[i] = 0.7 + Math.random() * 0.5;
    }
    this.points.visible = true; this.t = 1.3;
  }
  update(dt) {
    if (this.t <= 0) return;
    this.t -= dt;
    const P = this.pos, V = this.vel, L = this.life;
    for (let i = 0; i < MAX; i++) {
      if (L[i] <= 0) { P[i * 3 + 1] = -50; continue; }
      L[i] -= dt;
      V[i * 3 + 1] -= 9.8 * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (P[i * 3 + 1] < 0.02) { P[i * 3 + 1] = 0.02; V[i * 3] *= 0.3; V[i * 3 + 2] *= 0.3; V[i * 3 + 1] = 0; L[i] = Math.min(L[i], 0.25); }
    }
    this.mat.opacity = Math.min(0.9, this.t * 1.5);
    this.points.geometry.attributes.position.needsUpdate = true;
    if (this.t <= 0) this.points.visible = false;
  }
}
