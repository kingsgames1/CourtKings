// Item thumbnails for the customize grid, rendered from the real 3D model
// with a small second renderer (so they match what you see in game).
import * as THREE from '../vendor/three.module.min.js';
import { PlayerModel } from './player.js';
import { Ball } from './ball.js';

const SIZE = 128;
let R = null, scene, model, ball, cam;
const cache = new Map();

function setup() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.setSize(SIZE, SIZE, false);
  R.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3028, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(1.2, 2.5, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffb070, 0.6); rim.position.set(-2, 1.5, -2); scene.add(rim);
  model = new PlayerModel();
  model.decals.visible = false;
  // relaxed stance: arms a little away from the body
  model.arms.L.shoulder.rotation.z = 0.18; model.arms.R.shoulder.rotation.z = -0.18;
  model.arms.L.elbow.rotation.x = -0.25; model.arms.R.elbow.rotation.x = -0.25;
  model.head.rotation.y = 0.25;
  scene.add(model.root);
  ball = new Ball();
  scene.add(ball.mesh);
  cam = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
}

// framing per slot: [target y, distance, horizontal angle, height offset]
const FRAME = {
  skin: [1.8, 0.85, 0.4, 0.04], hair: [1.86, 1.15, 0.6, 0.16], hairColor: [1.86, 1.05, 0.6, 0.14],
  beard: [1.76, 0.7, 0.45, 0.02], accessory: [1.86, 1.1, 0.5, 0.1], gear: [1.0, 2.9, 0.6, 0.25],
  jersey: [1.32, 1.75, 0.3, 0.1], shorts: [0.86, 1.45, 0.3, 0.1],
  shoes: [0.1, 0.95, 0.9, 0.3],
};

export function itemThumb(slot, itemId, look) {
  const key = slot + '|' + itemId + '|' + (slot === 'ball' ? '' : JSON.stringify(look));
  if (cache.has(key)) return cache.get(key);
  if (!R) setup();
  if (slot === 'ball') {
    model.root.visible = false; ball.mesh.visible = true;
    ball.setDesign(itemId);
    ball.mesh.position.set(0, 0, 0); ball.mesh.rotation.set(0.5, 0.6, 0.2);
    cam.position.set(0.12, 0.08, 0.62); cam.lookAt(0, 0, 0);
  } else {
    model.root.visible = true; ball.mesh.visible = false;
    model.applyLook(Object.assign({}, look, { [slot]: itemId }), null);
    const [ty, d, ang, h] = FRAME[slot] || FRAME.jersey;
    cam.position.set(Math.sin(ang) * d, ty + h, Math.cos(ang) * d);
    cam.lookAt(0, ty, 0);
  }
  R.render(scene, cam);
  const url = R.domElement.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
