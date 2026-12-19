// Tiny synthesized sound effects (no audio files to download).
let ctx = null, master = null, noiseBuf = null;
let volume = 0.7;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

export function unlockAudio() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); }
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }

function tone(freq, dur, type = 'sine', gain = 0.3, slideTo = null, delay = 0) {
  const c = ensure(); if (!c || volume <= 0) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, filterFreq, gain = 0.3, type = 'bandpass', q = 1, delay = 0, attack = 0.005) {
  const c = ensure(); if (!c || volume <= 0) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const SFX = {
  bounce(strength = 1) { tone(95, 0.12, 'sine', 0.35 * Math.min(1, strength), 55); noise(0.05, 400, 0.12 * Math.min(1, strength)); },
  dribble() { tone(90, 0.09, 'sine', 0.22, 60); },
  // net sound: the "swish" of the ball ripping through the net. clean = nothing but net
  swish(clean = true) {
    const c = ensure(); if (!c || volume <= 0) return;
    const t = c.currentTime;
    // airy noise burst through a filter that sweeps down, with a fast flutter from the net strings
    const rip = (dur, f0, f1, gain, q, delay = 0, flutter = 0) => {
      const s = c.createBufferSource(); s.buffer = noiseBuf;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t + delay); f.frequency.exponentialRampToValueAtTime(f1, t + delay + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(gain, t + delay + 0.018);
      g.gain.setValueAtTime(gain, t + delay + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      s.connect(hp); hp.connect(f); f.connect(g);
      if (flutter) {
        const trem = c.createGain(); trem.gain.value = 1 - flutter / 2;
        const lfo = c.createOscillator(), depth = c.createGain();
        lfo.frequency.setValueAtTime(34, t + delay); lfo.frequency.linearRampToValueAtTime(18, t + delay + dur);
        depth.gain.value = flutter / 2; lfo.connect(depth); depth.connect(trem.gain);
        g.connect(trem); trem.connect(master); lfo.start(t + delay); lfo.stop(t + delay + dur + 0.05);
      } else g.connect(master);
      s.start(t + delay, Math.random()); s.stop(t + delay + dur + 0.05);
    };
    if (!clean) { // off the rim and in: a shorter, duller swish
      rip(0.22, 3800, 1800, 0.3, 0.9, 0, 0.5);
      return;
    }
    rip(0.3, 6200, 2600, 0.55, 0.8, 0, 0.7);     // "sshhh": the net ripping
    rip(0.16, 9500, 5500, 0.22, 1.1, 0.01);       // crisp top end
    noise(0.07, 700, 0.18, 'lowpass', 0.8, 0.025, 0.01); // the ball stretching the net: a soft thump
  },
  // the old wet "splash": bright noise sweeps plus droplet chirps
  splash() {
    const c = ensure(); if (!c || volume <= 0) return;
    const t = c.currentTime;
    const sweep = (dur, f0, f1, gain, q, delay = 0) => {
      const s = c.createBufferSource(); s.buffer = noiseBuf;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t + delay); f.frequency.exponentialRampToValueAtTime(f1, t + delay + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + delay); g.gain.exponentialRampToValueAtTime(gain, t + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t + delay, Math.random()); s.stop(t + delay + dur + 0.05);
    };
    sweep(0.42, 6500, 1400, 0.34, 0.6);
    sweep(0.3, 2400, 500, 0.22, 0.9, 0.02);
    sweep(0.12, 9000, 6000, 0.12, 1.2);
    for (let i = 0; i < 7; i++) {
      const d = 0.03 + Math.random() * 0.22, f = 900 + Math.random() * 900;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f * 2.1, t + d + 0.035);
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.05, t + d + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.05);
      o.connect(g); g.connect(master); o.start(t + d); o.stop(t + d + 0.07);
    }
  },
  rim() { tone(620, 0.25, 'triangle', 0.18); tone(910, 0.18, 'sine', 0.08); },
  board() { tone(140, 0.15, 'square', 0.12, 80); noise(0.08, 900, 0.15); },
  slap() { noise(0.09, 2200, 0.35, 'bandpass', 0.8); },
  whiff() { noise(0.15, 1200, 0.08, 'bandpass', 2, 0, 0.03); },
  stun() { tone(880, 0.12, 'square', 0.08, 440); tone(660, 0.12, 'square', 0.08, 330, 0.12); },
  jump() { tone(220, 0.1, 'sine', 0.06, 320); },
  release(q) { tone(q === 'green' ? 1046 : q === 'yellow' ? 660 : 330, 0.12, 'sine', 0.12); },
  move() { noise(0.12, 600, 0.1, 'lowpass', 1, 0, 0.02); },
  whistle() { tone(2100, 0.5, 'square', 0.06); tone(2300, 0.5, 'square', 0.04); },
  buzzer() { tone(180, 0.9, 'sawtooth', 0.18); tone(184, 0.9, 'square', 0.1); },
  beep(hi) { tone(hi ? 1320 : 880, 0.15, 'square', 0.1); },
  cheer(big = 1, delay = 0) { noise(1.4, 1500, 0.12 * big, 'bandpass', 0.4, delay, 0.25); noise(1.1, 3000, 0.06 * big, 'bandpass', 0.6, delay + 0.1, 0.3); },
  crack() { // bone-crunching ankle breaker
    noise(0.04, 3800, 0.5, 'highpass', 0.7);
    noise(0.05, 2600, 0.45, 'highpass', 0.7, 0.05);
    noise(0.06, 1800, 0.4, 'bandpass', 1.5, 0.09);
    tone(140, 0.25, 'triangle', 0.3, 60, 0.02);
  },
  roar() { // crowd erupts: "OHHH" then cheering
    const c = ensure(); if (!c || volume <= 0) return;
    for (const [f, d] of [[180, 0], [240, 0.05], [300, 0.1]]) {
      const t = c.currentTime + d, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.45, t + 0.5); o.frequency.linearRampToValueAtTime(f * 1.2, t + 1.3);
      fl.type = 'bandpass'; fl.frequency.value = 700; fl.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(fl); fl.connect(g); g.connect(master); o.start(t); o.stop(t + 1.5);
    }
    noise(2.4, 1400, 0.3, 'bandpass', 0.35, 0.05, 0.3);
    noise(2.0, 2800, 0.16, 'bandpass', 0.5, 0.3, 0.4);
  },
  click() { tone(700, 0.05, 'square', 0.06); },
  coin() { tone(988, 0.08, 'square', 0.08); tone(1318, 0.2, 'square', 0.08, null, 0.08); },
};
