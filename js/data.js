// Catalog of cosmetics, courts, bot settings, and the local save (localStorage).

export const RARITY = {
  common:    { name: 'Common',    color: '#9aa7b8' },
  rare:      { name: 'Rare',      color: '#3fa9ff' },
  epic:      { name: 'Epic',      color: '#b65cff' },
  legendary: { name: 'Legendary', color: '#ffb52e' },
};

// Every item: id, name, rarity and the values the model reads. Everything is free to use.
export const CATALOG = {
  skin: [
    { id: 'skin1', name: 'Fair',       rarity: 'common', color: '#f3d2bb' },
    { id: 'skin9', name: 'Light',      rarity: 'common', color: '#eac2a2' },
    { id: 'skin2', name: 'Sand',       rarity: 'common', color: '#ddae86' },
    { id: 'skin10', name: 'Olive',     rarity: 'common', color: '#c49a6c' },
    { id: 'skin3', name: 'Caramel',    rarity: 'common', color: '#b87d52' },
    { id: 'skin11', name: 'Tan',       rarity: 'common', color: '#a06a43' },
    { id: 'skin4', name: 'Bronze',     rarity: 'common', color: '#8a5634' },
    { id: 'skin5', name: 'Cocoa',      rarity: 'common', color: '#6b4127' },
    { id: 'skin12', name: 'Mahogany',  rarity: 'common', color: '#57331e' },
    { id: 'skin6', name: 'Espresso',   rarity: 'common', color: '#432716' },
  ],
  hair: [
    { id: 'bald',     name: 'Clean Shave', rarity: 'common' },
    { id: 'buzz',     name: 'Buzz Cut',    rarity: 'common' },
    { id: 'fade',     name: 'Taper Fade',  rarity: 'common' },
    { id: 'crop',     name: 'Textured Crop', rarity: 'common' },
    { id: 'waves',    name: '360 Waves',   rarity: 'rare' },
    { id: 'flattop',  name: 'Flat Top',    rarity: 'rare' },
    { id: 'curls',    name: 'Curly Top',   rarity: 'rare' },
    { id: 'cornrows', name: 'Cornrows',    rarity: 'rare' },
    { id: 'spikes',   name: 'Spiky',       rarity: 'rare' },
    { id: 'afro',     name: 'Afro',        rarity: 'epic' },
    { id: 'puff',     name: 'High Top',    rarity: 'epic' },
    { id: 'mohawk',   name: 'Mohawk',      rarity: 'epic' },
    { id: 'twists',   name: 'Twists',      rarity: 'epic' },
    { id: 'bun',      name: 'Man Bun',     rarity: 'epic' },
    { id: 'locks',    name: 'Locs',        rarity: 'legendary' },
  ],
  hairColor: [
    { id: 'hc1', name: 'Black', rarity: 'common', color: '#17110d' },
    { id: 'hc2', name: 'Dark Brown', rarity: 'common', color: '#3b2516' },
    { id: 'hc7', name: 'Brown', rarity: 'common', color: '#6a4426' },
    { id: 'hc3', name: 'Blonde', rarity: 'common', color: '#d5b46a' },
    { id: 'hc8', name: 'Auburn', rarity: 'rare', color: '#8c3a1e' },
    { id: 'hc4', name: 'Fire Red', rarity: 'rare', color: '#c92f25' },
    { id: 'hc9', name: 'Gray', rarity: 'rare', color: '#9a9a9a' },
    { id: 'hc5', name: 'Ice Blue', rarity: 'epic', color: '#5fc4ef' },
    { id: 'hc6', name: 'Platinum', rarity: 'legendary', color: '#eeeeea' },
  ],
  beard: [
    { id: 'none',     name: 'None',       rarity: 'common' },
    { id: 'stubble',  name: 'Stubble',    rarity: 'common' },
    { id: 'mustache', name: 'Mustache',   rarity: 'common' },
    { id: 'goatee',   name: 'Goatee',     rarity: 'rare' },
    { id: 'strap',    name: 'Chin Strap', rarity: 'rare' },
    { id: 'full',     name: 'Full Beard', rarity: 'epic' },
  ],
  jersey: [
    { id: 'j1', name: 'Classic Red',   rarity: 'common', color: '#c8242a', trim: '#ffffff', design: 'solid' },
    { id: 'j2', name: 'Royal Blue',    rarity: 'common', color: '#1f4fd6', trim: '#ffffff', design: 'solid' },
    { id: 'j3', name: 'Forest',        rarity: 'common', color: '#16784a', trim: '#f2d04b', design: 'solid' },
    { id: 'j8', name: 'Home White',    rarity: 'common', color: '#f4f4f2', trim: '#1b2a4a', design: 'solid' },
    { id: 'j9', name: 'Charcoal',      rarity: 'common', color: '#2b2d31', trim: '#ff7a1a', design: 'side' },
    { id: 'j4', name: 'Pinstripe',     rarity: 'rare', color: '#f2f2f2', trim: '#20305e', design: 'pinstripe' },
    { id: 'j10', name: 'Sky Sash',     rarity: 'rare', color: '#6cb8f0', trim: '#0d2a52', design: 'sash' },
    { id: 'j11', name: 'Maroon Yoke',  rarity: 'rare', color: '#6e1a2b', trim: '#e8c36a', design: 'yoke' },
    { id: 'j5', name: 'Sunset Fade',   rarity: 'epic', color: '#ff7a1a', trim: '#7a1fd6', design: 'gradient' },
    { id: 'j6', name: 'Throwback',     rarity: 'epic', color: '#ffd23f', trim: '#6b2fb3', design: 'panels' },
    { id: 'j12', name: 'Teal Chevron', rarity: 'epic', color: '#0f8f8a', trim: '#f4f4f2', design: 'chevron' },
    { id: 'j7', name: 'Midnight Gold', rarity: 'legendary', color: '#121212', trim: '#ffc93c', design: 'stripes' },
  ],
  shorts: [
    { id: 's1', name: 'Red',    rarity: 'common', color: '#c8242a', trim: '#ffffff' },
    { id: 's2', name: 'Blue',   rarity: 'common', color: '#1f4fd6', trim: '#ffffff' },
    { id: 's3', name: 'Black',  rarity: 'common', color: '#1a1a1a', trim: '#e0e0e0' },
    { id: 's4', name: 'White',  rarity: 'common', color: '#f2f2f2', trim: '#20305e' },
    { id: 's7', name: 'Forest', rarity: 'common', color: '#16784a', trim: '#f2d04b' },
    { id: 's8', name: 'Charcoal', rarity: 'common', color: '#2b2d31', trim: '#ff7a1a', stripe: true },
    { id: 's9', name: 'Sky',    rarity: 'rare', color: '#6cb8f0', trim: '#0d2a52', stripe: true },
    { id: 's5', name: 'Purple Haze', rarity: 'rare', color: '#6b2fb3', trim: '#ffd23f', stripe: true },
    { id: 's10', name: 'Maroon', rarity: 'rare', color: '#6e1a2b', trim: '#e8c36a', stripe: true },
    { id: 's6', name: 'Gold Rush',   rarity: 'legendary', color: '#ffc93c', trim: '#121212', stripe: true },
  ],
  shoes: [
    { id: 'sh1', name: 'Court White', rarity: 'common', color: '#f4f4f4', sole: '#ffffff', accent: '#222222' },
    { id: 'sh2', name: 'Blackout',    rarity: 'common', color: '#1a1a1a', sole: '#ffffff', accent: '#d42a2a' },
    { id: 'sh6', name: 'Royal',       rarity: 'common', color: '#1f4fd6', sole: '#ffffff', accent: '#ffffff' },
    { id: 'sh3', name: 'Volt',        rarity: 'rare', color: '#c9ff2e', sole: '#222222', accent: '#111111' },
    { id: 'sh7', name: 'Panda',       rarity: 'rare', color: '#f4f4f4', sole: '#f4f4f4', accent: '#111111' },
    { id: 'sh4', name: 'Infrared',    rarity: 'epic', color: '#ff3b3b', sole: '#ffffff', accent: '#111111' },
    { id: 'sh5', name: 'Galaxy',      rarity: 'legendary', color: '#2a1a6e', sole: '#7df9ff', accent: '#ff5ce1' },
  ],
  accessory: [
    { id: 'none',      name: 'None',          rarity: 'common' },
    { id: 'headband',  name: 'Headband',      rarity: 'common' },
    { id: 'thinband',  name: 'Thin Headband', rarity: 'common' },
    { id: 'shades',    name: 'Shades',        rarity: 'rare' },
    { id: 'goggles',   name: 'Sport Goggles', rarity: 'rare' },
    { id: 'cap',       name: 'Backwards Cap', rarity: 'epic' },
    { id: 'earrings',  name: 'Studs',         rarity: 'epic' },
    { id: 'crown',     name: 'Crown',         rarity: 'legendary' },
  ],
  gear: [
    { id: 'none',       name: 'None',         rarity: 'common' },
    { id: 'wristbands', name: 'Wristbands',   rarity: 'common' },
    { id: 'sleeve',     name: 'Arm Sleeve',   rarity: 'common' },
    { id: 'legsleeve',  name: 'Leg Sleeve',   rarity: 'rare' },
    { id: 'kneepads',   name: 'Knee Pads',    rarity: 'rare' },
    { id: 'tape',       name: 'Finger Tape',  rarity: 'rare' },
    { id: 'chain',      name: 'Gold Chain',   rarity: 'epic' },
    { id: 'tights',     name: 'Tights',       rarity: 'epic' },
  ],
  ball: [
    { id: 'b1', name: 'Classic',    rarity: 'common',   base: '#e06a1f', seam: '#1a0d05' },
    { id: 'b2', name: 'Stars & Stripes', rarity: 'rare', base: '#e0e0e0', seam: '#1a1a1a', panels: ['#d42a2a', '#ffffff', '#1f4fd6'] },
    { id: 'b3', name: 'Midnight',   rarity: 'rare', base: '#202024', seam: '#ff7a1a' },
    { id: 'b4', name: 'Neon',       rarity: 'epic', base: '#1a1a1a', seam: '#39ff14', glow: '#39ff14' },
    { id: 'b5', name: 'Gold',       rarity: 'legendary', base: '#ffc93c', seam: '#6b4400', metal: true },
  ],
};

export const SLOTS = [
  ['skin', 'Skin'], ['hair', 'Hair'], ['hairColor', 'Hair Color'], ['beard', 'Facial Hair'], ['jersey', 'Jersey'],
  ['shorts', 'Shorts'], ['shoes', 'Shoes'], ['accessory', 'Head'], ['gear', 'Gear'], ['ball', 'Ball'],
];

export const COURTS = [
  { id: 'arena',  name: 'Pro Arena',   desc: 'Hardwood, packed stands, arena lights.' },
  { id: 'street', name: 'Street Park', desc: 'Blacktop under city lights, chain fences.' },
  { id: 'beach',  name: 'Beach Court', desc: 'Sunset by the waves, palm trees.' },
  { id: 'playground', name: 'Playground', desc: 'Sunny schoolyard blacktop, slide and swings.' },
];

export const LOGO_SHAPES = ['shield', 'circle', 'diamond', 'star', 'hexagon'];
export const LOGO_ICONS = ['ball', 'crown', 'bolt', 'flame', 'star', 'letter'];
export const JERSEY_DESIGNS = ['solid', 'stripes', 'panels', 'gradient', 'pinstripe', 'side', 'sash', 'yoke', 'chevron'];

// Bot tuning. errStd = how far from the perfect release the bot aims (in meter units).
export const BOTS = {
  easy:   { name: 'Rookie Ray',  react: 0.45, err: 0.27, speed: 0.82, stealRate: 0.35, contest: 0.35, moveRate: 0.25, guard: 1.7 },
  medium: { name: 'Slick Vic',   react: 0.25, err: 0.16, speed: 0.93, stealRate: 0.7, contest: 0.7,  moveRate: 0.55, guard: 1.35 },
  hard:   { name: 'Ace Marlo',   react: 0.12, err: 0.1, speed: 1.0,  stealRate: 1.1, contest: 0.95, moveRate: 0.9,  guard: 1.15 },
};

export const BOT_LOOKS = {
  easy:   { skin: 'skin2', hair: 'crop', hairColor: 'hc7', beard: 'none', jersey: 'j3', shorts: 's3', shoes: 'sh1', accessory: 'none', gear: 'wristbands', ball: 'b1' },
  medium: { skin: 'skin4', hair: 'flattop', hairColor: 'hc1', beard: 'goatee', jersey: 'j2', shorts: 's2', shoes: 'sh2', accessory: 'headband', gear: 'none', ball: 'b1' },
  hard:   { skin: 'skin6', hair: 'twists', hairColor: 'hc1', beard: 'strap', jersey: 'j7', shorts: 's3', shoes: 'sh4', accessory: 'none', gear: 'sleeve', ball: 'b1' },
};

const SAVE_KEY = 'courtkings_save_v1';

// first run: weak devices (Chromebooks, few cores, little memory) start on Low
function detectQuality() {
  try {
    const n = navigator, cores = n.hardwareConcurrency || 4, mem = n.deviceMemory || 4;
    if (/CrOS/.test(n.userAgent) || cores <= 4 || mem <= 4) return 'low';
    if (cores >= 8 && mem >= 8) return 'medium';
  } catch (e) {}
  return 'medium';
}

function defaults() {
  return {
    name: 'Player' + Math.floor(100 + Math.random() * 900),
    look: { skin: 'skin3', hair: 'fade', hairColor: 'hc1', beard: 'none', jersey: 'j1', shorts: 's1', shoes: 'sh1', accessory: 'none', gear: 'none', ball: 'b1' },
    team: {
      name: 'Kings', abbr: 'KNG', primary: '#d42a2a', secondary: '#ffffff', accent: '#ffc93c',
      shape: 'shield', icon: 'crown', letter: 'K', design: 'stripes', number: 23,
      useUniform: false, uniform: 'home',
    },
    court: 'arena',
    settings: { quality: detectQuality(), autoQ: true, tutorialDone: false, shadows: true, fps: false, fpsCap: 0, minutes: 2, volume: 0.7, full: false, keys: {} },
    stats: { wins: 0, losses: 0, makes: 0, attempts: 0, practiceMakes: 0, practiceAttempts: 0 },
  };
}

export const Save = {
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { d = null; }
    const def = defaults();
    if (!d) d = def;
    // fill any missing keys (older saves)
    for (const k in def) if (d[k] === undefined) d[k] = def[k];
    for (const k in def.look) if (d.look[k] === undefined) d.look[k] = def.look[k];
    for (const k in def.team) if (d.team[k] === undefined) d.team[k] = def.team[k];
    for (const k in def.settings) if (d.settings[k] === undefined) d.settings[k] = def.settings[k];
    for (const k in def.stats) if (d.stats[k] === undefined) d.stats[k] = def.stats[k];
    // v2 cosmetics: arm/neck items moved to the Gear slot, removed skins fall back, and
    // the team uniform no longer overrides your picked jersey unless you turn it on again
    if (!d.cosV2) {
      d.cosV2 = true;
      if (['wristbands', 'sleeve', 'chain'].includes(d.look.accessory)) { d.look.gear = d.look.accessory; d.look.accessory = 'none'; }
      d.team.useUniform = false;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch (e) {}
    }
    for (const k of Object.keys(CATALOG)) if (d.look[k] !== undefined && !CATALOG[k].some(i => i.id === d.look[k])) d.look[k] = def.look[k];
    this.data = d;
    return d;
  },
  save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) {} },
};

export function findItem(slot, id) {
  return (CATALOG[slot] || []).find(i => i.id === id) || CATALOG[slot][0];
}
