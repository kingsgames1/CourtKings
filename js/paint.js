// Canvas painting helpers: team logos, jersey textures, ball textures.
import * as THREE from '../vendor/three.module.min.js';

function shapePath(ctx, shape, cx, cy, s) {
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(cx, cy, s, 0, Math.PI * 2);
  else if (shape === 'diamond') { ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy); }
  else if (shape === 'hexagon') { for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; ctx.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s); } }
  else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? s * 0.5 : s; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } }
  else { // shield
    ctx.moveTo(cx - s * 0.85, cy - s * 0.8); ctx.lineTo(cx + s * 0.85, cy - s * 0.8);
    ctx.lineTo(cx + s * 0.85, cy + s * 0.05);
    ctx.quadraticCurveTo(cx + s * 0.8, cy + s * 0.7, cx, cy + s);
    ctx.quadraticCurveTo(cx - s * 0.8, cy + s * 0.7, cx - s * 0.85, cy + s * 0.05);
  }
  ctx.closePath();
}

function iconPath(ctx, icon, cx, cy, s, team) {
  ctx.save();
  ctx.fillStyle = team.secondary; ctx.strokeStyle = team.secondary; ctx.lineWidth = s * 0.08;
  if (icon === 'ball') {
    ctx.fillStyle = team.accent; ctx.beginPath(); ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = s * 0.05;
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - s * 0.42, cy); ctx.lineTo(cx + s * 0.42, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.42); ctx.lineTo(cx, cy + s * 0.42); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - s * 0.62, cy, s * 0.45, -0.75, 0.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * 0.62, cy, s * 0.45, Math.PI - 0.75, Math.PI + 0.75); ctx.stroke();
  } else if (icon === 'crown') {
    ctx.fillStyle = team.accent; ctx.beginPath();
    ctx.moveTo(cx - s * 0.5, cy + s * 0.3); ctx.lineTo(cx - s * 0.55, cy - s * 0.3); ctx.lineTo(cx - s * 0.25, cy - s * 0.02);
    ctx.lineTo(cx, cy - s * 0.42); ctx.lineTo(cx + s * 0.25, cy - s * 0.02); ctx.lineTo(cx + s * 0.55, cy - s * 0.3);
    ctx.lineTo(cx + s * 0.5, cy + s * 0.3); ctx.closePath(); ctx.fill();
    ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#111'; ctx.stroke();
  } else if (icon === 'bolt') {
    ctx.fillStyle = team.accent; ctx.beginPath();
    ctx.moveTo(cx + s * 0.1, cy - s * 0.55); ctx.lineTo(cx - s * 0.32, cy + s * 0.08); ctx.lineTo(cx - s * 0.02, cy + s * 0.08);
    ctx.lineTo(cx - s * 0.12, cy + s * 0.55); ctx.lineTo(cx + s * 0.32, cy - s * 0.1); ctx.lineTo(cx + s * 0.02, cy - s * 0.1);
    ctx.closePath(); ctx.fill(); ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#111'; ctx.stroke();
  } else if (icon === 'flame') {
    ctx.fillStyle = team.accent; ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.5);
    ctx.bezierCurveTo(cx - s * 0.5, cy + s * 0.45, cx - s * 0.45, cy - s * 0.1, cx - s * 0.1, cy - s * 0.55);
    ctx.bezierCurveTo(cx - s * 0.05, cy - s * 0.2, cx + s * 0.15, cy - s * 0.2, cx + s * 0.15, cy - s * 0.35);
    ctx.bezierCurveTo(cx + s * 0.5, cy - s * 0.05, cx + s * 0.5, cy + s * 0.45, cx, cy + s * 0.5);
    ctx.fill(); ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#111'; ctx.stroke();
  } else if (icon === 'star') {
    ctx.fillStyle = team.accent; shapePath(ctx, 'star', cx, cy, s * 0.5); ctx.fill();
    ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#111'; ctx.stroke();
  } else {
    ctx.font = `900 ${Math.round(s * 1.0)}px "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = s * 0.1; ctx.strokeStyle = '#111';
    const L = (team.letter || 'K').slice(0, 2).toUpperCase();
    ctx.strokeText(L, cx, cy + s * 0.05); ctx.fillText(L, cx, cy + s * 0.05);
  }
  ctx.restore();
}

export function drawLogo(ctx, team, cx, cy, s) {
  ctx.save();
  shapePath(ctx, team.shape, cx, cy, s);
  ctx.fillStyle = team.primary; ctx.fill();
  ctx.lineWidth = s * 0.12; ctx.strokeStyle = team.secondary; ctx.stroke();
  ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#111'; ctx.stroke();
  iconPath(ctx, team.icon, cx, cy, s, team);
  ctx.restore();
}

export function logoDataURL(team, size = 96) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  drawLogo(c.getContext('2d'), team, size / 2, size / 2, size * 0.42);
  return c.toDataURL();
}

// Jersey texture for a CylinderGeometry with thetaStart = PI: u=0.5 is the front, u=0/1 the back.
export function jerseyTexture(opts) {
  const { color, trim, design, number = 0, accent } = opts;
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  if (design === 'stripes') {
    g.fillStyle = trim; g.fillRect(0, H * 0.62, W, H * 0.08); g.fillRect(0, H * 0.76, W, H * 0.04);
  } else if (design === 'panels') {
    g.fillStyle = trim; g.fillRect(W * 0.2, 0, W * 0.07, H); g.fillRect(W * 0.73, 0, W * 0.07, H);
  } else if (design === 'gradient') {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, color); gr.addColorStop(1, trim);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  } else if (design === 'side') { // contrast side panels under the arms
    g.fillStyle = trim; g.fillRect(W * 0.21, 0, W * 0.08, H); g.fillRect(W * 0.71, 0, W * 0.08, H);
  } else if (design === 'sash') { // diagonal band across the front
    g.fillStyle = trim; g.beginPath();
    g.moveTo(W * 0.3, 0); g.lineTo(W * 0.4, 0); g.lineTo(W * 0.72, H); g.lineTo(W * 0.62, H); g.closePath(); g.fill();
  } else if (design === 'yoke') { // contrast shoulders
    g.fillStyle = trim; g.fillRect(0, 0, W, H * 0.2);
    g.fillStyle = color; g.fillRect(0, H * 0.2, W, H * 0.025);
  } else if (design === 'chevron') { // V on the chest
    g.strokeStyle = trim; g.lineWidth = 9; g.beginPath();
    g.moveTo(W * 0.3, H * 0.08); g.lineTo(W * 0.5, H * 0.3); g.lineTo(W * 0.7, H * 0.08); g.stroke();
    g.fillStyle = trim; g.fillRect(0, H * 0.86, W, H * 0.05);
  } else if (design === 'ref') { // referee: black and white vertical stripes
    g.fillStyle = trim;
    for (let x = 0; x < W; x += 24) g.fillRect(x, 0, 12, H);
  } else if (design === 'pinstripe') {
    g.fillStyle = trim; g.globalAlpha = 0.55;
    for (let x = 0; x < W; x += 9) g.fillRect(x, 0, 1.5, H);
    g.globalAlpha = 1;
  }
  // collar & arm-hole trim
  g.fillStyle = trim; g.fillRect(0, 0, W, 6);
  g.fillStyle = accent || trim;
  g.fillRect(W * 0.23, 0, W * 0.04, 10); g.fillRect(W * 0.73, 0, W * 0.04, 10);
  const num = String(number);
  g.font = '900 48px "Arial Black", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = trim; g.fillStyle = design === 'gradient' ? '#ffffff' : (accent && accent !== color ? accent : '#111');
  if (g.fillStyle === color.toLowerCase()) g.fillStyle = '#111';
  const drawNum = (x, size) => { g.font = `900 ${size}px "Arial Black", Impact, sans-serif`; g.strokeText(num, x, H * 0.45); g.fillText(num, x, H * 0.45); };
  if (num) {
    drawNum(W * 0.5, 50);
    drawNum(0, 56); drawNum(W, 56); // back number across the seam
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function ballTexture(item) {
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (item.panels) {
    const p = item.panels;
    for (let i = 0; i < 8; i++) { g.fillStyle = p[i % p.length]; g.fillRect(i * W / 8, 0, W / 8 + 1, H); }
  } else {
    g.fillStyle = item.base; g.fillRect(0, 0, W, H);
    // pebble grain
    g.globalAlpha = 0.12;
    for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5); }
    g.globalAlpha = 1;
  }
  g.strokeStyle = item.seam; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  for (const x of [W * 0.25, W * 0.75]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (const x0 of [0, W * 0.5]) {
    g.beginPath();
    for (let y = 0; y <= H; y += 4) { const x = x0 + W * 0.125 + Math.sin((y / H) * Math.PI) * W * 0.09 * (x0 ? 1 : -1); y ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
