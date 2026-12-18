// Touch controls and gamepad support. Both feed the same key/edge sets the keyboard uses,
// plus an analog stick value (virt) that overrides the digital WASD direction.

export const virt = { mx: 0, mz: 0, touch: false, pad: false };

// on-screen controls: joystick (left) + action buttons (right). Shown once a touch happens.
export function initTouch(keys, edges, unlock) {
  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `
    <div class="tj" id="tJoy"><div class="tj-knob" id="tKnob"></div></div>
    <div class="tb-wrap">
      <button class="tb big" data-k="KeyE">Shoot</button>
      <button class="tb" data-k="Space">Jump</button>
      <button class="tb" data-k="KeyQ">Move</button>
      <button class="tb" data-k="KeyF KeyL">Steal</button>
      <button class="tb twos-only" data-k="Digit1">Pass</button>
      <button class="tb small practice-only" data-k="KeyR">Ball</button>
    </div>`;
  document.getElementById('hud').appendChild(root);

  const enable = () => { if (!virt.touch) { virt.touch = true; document.body.classList.add('touch'); } };
  window.addEventListener('touchstart', enable, { passive: true, once: true });
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) enable();

  // buttons: hold = key down
  for (const b of root.querySelectorAll('.tb')) {
    const codes = b.dataset.k.split(' ');
    const down = e => { e.preventDefault(); unlock && unlock(); try { b.setPointerCapture(e.pointerId); } catch (_) {} b.classList.add('on'); for (const c of codes) { keys.add(c); edges.add(c); } };
    const up = e => { e.preventDefault(); b.classList.remove('on'); for (const c of codes) keys.delete(c); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }

  // joystick
  const joy = root.querySelector('#tJoy'), knob = root.querySelector('#tKnob');
  let id = null, cx = 0, cy = 0;
  const R = 52;
  const move = e => {
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = Math.hypot(dx, dy) / R < 0.18 ? 0 : 1;
    virt.mx = (dx / R) * k; virt.mz = (dy / R) * k;
  };
  joy.addEventListener('pointerdown', e => {
    e.preventDefault(); try { unlock && unlock(); } catch (_) {} id = e.pointerId; try { joy.setPointerCapture(id); } catch (_) {}
    const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e);
  });
  joy.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; virt.mx = virt.mz = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end); joy.addEventListener('lostpointercapture', end);
  return root;
}

// standard-mapping gamepad: left stick / d-pad move, A jump, X shoot, B dribble move, Y steal, Start pause
const PAD = { 0: ['Space'], 1: ['KeyQ'], 2: ['KeyE'], 3: ['KeyF', 'KeyL'], 4: ['Digit1'], 5: ['KeyE'], 7: ['KeyE'], 12: ['ArrowUp'], 13: ['ArrowDown'], 14: ['ArrowLeft'], 15: ['ArrowRight'] };
const prev = {};
export function pollGamepad(keys, edges, onPause) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
  if (!gp) { if (virt.pad) { virt.pad = false; if (!virt.touch) virt.mx = virt.mz = 0; } return; }
  virt.pad = true;
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, mag = Math.hypot(ax, ay);
  if (!virt.touch || mag > 0.25) { virt.mx = mag > 0.25 ? ax : 0; virt.mz = mag > 0.25 ? ay : 0; }
  for (const i in PAD) {
    const on = !!(gp.buttons[i] && gp.buttons[i].pressed);
    if (on && !prev[i]) for (const c of PAD[i]) { keys.add(c); edges.add(c); }
    if (!on && prev[i]) for (const c of PAD[i]) keys.delete(c);
    prev[i] = on;
  }
  const start = !!(gp.buttons[9] && gp.buttons[9].pressed);
  if (start && !prev.start) onPause();
  prev.start = start;
}
