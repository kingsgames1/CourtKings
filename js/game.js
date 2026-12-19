// Match simulation: athletes, possession, shooting, dribble moves, slaps, jumping, blocking, rules.
import * as THREE from '../vendor/three.module.min.js';
import { HOOP, HOOP2, MID_X, RIM_R, BOUNDS, BOARD, CHECK_SPOT, THREE_R, isThree, distToHoop, inBounds, setLayout, toFrame, pastHalf, DEEP_D, DEEP_GREEN } from './court.js';
import { Ball, BALL_R, GRAVITY, launchVelocity } from './ball.js';
import { PlayerModel } from './player.js';
const _hold = new THREE.Vector3(); // scratch for the ball hand-off blend

export const TUNE = {
  runSpeed: 5.0, ballSpeed: 4.6, accel: 38, cutBoost: 1.9, jumpV: 4.3, jumpCD: 0.3, fullSpeed: 1.3,
  stunTime: 1.5, slapCD: 1.1, whiffSlow: 1.0, fallTime: 1.8, ankleChance: 0.08, checkHold: 2.0, checkGap: 3.1, shotClock: 12, shotClockFull: 20, slapRange: 1.3, stealReach: 0.95,
  meterTime: 0.85, layupMeterTime: 0.6, greenSize: 0.2, yellowSize: 0.3,
  // chaining: a move started late in the last one (or right after it) is "smooth" and builds the combo
  chainLate: 0.25, comboMax: 5, comboBurst: 0.07, gassedCD: 0.9,
  // defense
  stanceAccel: 1.55, bumpRange: 0.95, bumpSlow: 0.35,
};

const MOVES = {
  crossover:   { name: 'Crossover',      dur: 0.36, burst: 8.5, bounce: [0, 0.35], swap: true },
  quickcross:  { name: 'Quick Crossover', dur: 0.26, burst: 9.6, bounce: [0, 0.38], swap: true },
  between:     { name: 'Between the Legs', dur: 0.42, burst: 6.9, bounce: [0, 0.02], swap: true, shield: true },
  behind:      { name: 'Behind the Back', dur: 0.44, burst: 8.0, bounce: [0, -0.32], swap: true, shield: true },
  directional: { name: 'Directional Burst', dur: 0.34, burst: 9.2, bounce: [0, 0.42], swap: false },
  stand:       { name: 'Crossover',      dur: 0.3,  burst: 0,   bounce: [0, 0.35], swap: true }, // Q alone: switch hands where you stand
};
export { MOVES };

const REF_Z = -8.75; // the referee's sideline, just outside the court
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function newCtrl() { return { mx: 0, mz: 0, shoot: false, jump: false, dribble: false, slap: false, pass: false, rel: null }; }

export class Athlete {
  constructor(id, name, isHome) {
    this.id = id; this.name = name; this.isHome = isHome;
    this.team = id; this.slot = 0; this.callT = 0; this.bot = false; this.celeb = 0; // 2v2: team 0/1, slot 0 = jumper/point, 1 = wing
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.vy = 0; this.facing = Math.PI / 2;
    this.hasBall = false; this.ballHand = 'R';
    this.action = null; this.actionT = 0;
    this.shot = null; this.move = null; this.slapHit = false;
    this.lastMove = null; this.repeat = 0; this.looseT = 0; this.bumpT = 0; this.smooth = false;
    this.stun = 0; this.slapCD = 0; this.moveCD = 0; this.chainT = 0; this.combo = 0; this.slowT = 0; this.landT = 0; this.pickupLock = 0; this.jumpCD = 0;
    this.defending = false; this.dribblePhase = 0; this.needsClear = false;
    this.speedMul = 1; this.remote = false; this.lockFacing = null;
    this.dunk = null; this.lastJumpT = -9; this.dribbleLow = 0; this.fall = 0;
    this.ik = { R: null, L: null, rim: false };
    this.hoop = HOOP;  // the basket this player attacks
    this.lobby = false; // standing in a menu/party lineup
    this.ctrl = newCtrl();
    this.prevShoot = false;
    this.stats = { pts: 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, steals: 0, blocks: 0, perfect: 0 };
    this.model = new PlayerModel();
  }
  get onGround() { return this.pos.y <= 0.0001; }
  forward() { return new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing)); }
  localToWorld(lx, ly, lz, out = new THREE.Vector3()) {
    const c = Math.cos(this.facing), s = Math.sin(this.facing);
    return out.set(this.pos.x + lx * c + lz * s, this.pos.y + ly, this.pos.z - lx * s + lz * c);
  }
}

export class Match {
  // mode: 'bot' | 'practice' | 'host' | 'guest'
  constructor(scene, opts) {
    this.scene = scene; this.mode = opts.mode; this.opts = opts;
    this.full = !!opts.full && opts.mode !== 'practice';
    this.size = opts.size || 1; // players per team
    setLayout(this.full);
    this.clockMax = this.full ? TUNE.shotClockFull : TUNE.shotClock;
    this.ball = new Ball();
    this.ball.setDesign(opts.ballDesign || 'b1');
    scene.add(this.ball.mesh, this.ball.shadow);
    this.athletes = [];
    this.events = [];
    this.score = [0, 0];
    this.timeLeft = (opts.minutes || 2) * 60;
    this.overtime = false;
    this.phase = 'tip'; this.phaseT = 3.0;
    this.time = 0;
    this.ref = null; this.refT = 0; this.tossAt = -1;
    this.offense = null;
    this.startOffense = opts.startOffense ?? 0;
    this.practice = { att: 0, made: 0, a2: 0, m2: 0, a3: 0, m3: 0, perfect: 0, streak: 0, best: 0 };
    this.excite = 0;
    this.buzzerPending = false;
    this.winner = null;
    this.shotClock = this.clockMax;
    this.lastTouch = null;
  }

  addAthlete(a) {
    a.hoop = this.full && a.team === 1 ? HOOP2 : HOOP;
    this.athletes.push(a);
    this.scene.add(a.model.root, a.model.decals);
    return a;
  }

  foes(a) { return this.athletes.filter(o => o.team !== a.team); }
  mates(a) { return this.athletes.filter(o => o !== a && o.team === a.team); }
  // nearest player on the other team (in 1v1: the opponent)
  opponent(a) {
    if (!a) return null;
    let best = null, bd = 1e9;
    for (const o of this.athletes) if (o.team !== a.team) { const d = hdist(a.pos, o.pos); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  // the player you guard / who guards you
  matchup(a) { return this.athletes.find(o => o.team !== a.team && o.slot === a.slot) || this.opponent(a); }
  checkDef(off) { return this.size > 1 ? this.matchup(off) : this.opponent(off); }
  setClear(team, v) { for (const o of this.athletes) if (o.team === team) o.needsClear = v; }

  emit(type, data = {}) { this.events.push(Object.assign({ type }, data)); }

  start() {
    const [a, b] = this.athletes;
    if (this.mode === 'practice') {
      a.pos.set(HOOP.x - 5, 0, 1.5); a.facing = Math.PI / 2;
      this.give(a, false); this.offense = a;
      this.phase = 'live'; this.phaseT = 0;
      return;
    }
    // jump ball: the referee tosses it up between the two players
    for (const p of this.athletes) {
      const sp = this.tipSpot(p);
      p.pos.copy(sp); p.facing = Math.atan2(this.tipX() - sp.x, 0 - sp.z);
    }
    this.offense = null;
    this.ball.owner = null; this.ball.vel.set(0, 0, 0);
    for (const p of this.athletes) p.hasBall = false;
    this.buildRef();
    this.phase = 'tip'; this.phaseT = 3.0; this.refT = 0; this.tossAt = -1;
    this.emit('countdown', { n: 3 });
  }

  // ---------- jump ball ----------
  tipX() { return this.full ? MID_X : HOOP.x - 7.0; }
  tipSpot(a) {
    // each player stands on the side of the basket they defend
    const dir = this.full ? Math.sign(a.hoop.x - MID_X) : (a.team === 0 ? 1 : -1);
    if (a.slot === 1) return new THREE.Vector3(this.tipX() - dir * 3.2, 0, a.team === 0 ? 3.2 : -3.2); // teammates wait back
    return new THREE.Vector3(this.tipX() - dir * 0.8, 0, 0);
  }
  buildRef() {
    if (this.ref) return;
    const r = this.ref = new Athlete(9, 'Referee', false);
    r.lobby = true;
    r.model.applyLook({ skin: 'skin2', hair: 'bald', hairColor: 'hc1', jersey: 'j1', shorts: 's3', shoes: 'sh2', accessory: 'none' },
      { color: '#f4f4f4', trim: '#111111', design: 'ref', number: '', accent: '#111111', shorts: '#161616', shortsTrim: '#161616' });
    r.model.ring.visible = false;
    this.scene.add(r.model.root, r.model.decals);
  }
  // the referee's pose is a pure function of refT/tossAt so host and guest agree
  refStep(dt) {
    const r = this.ref; if (!r) return;
    const x = this.tipX();
    r.ik.R = r.ik.L = null;
    r.vel.set(0, 0, 0);
    let z = -1.0;
    if (this.tossAt < 0) {
      // holding the ball at the chest, raising it for the toss in the last moment
      const k = Math.max(0, Math.min(1, (0.45 - this.phaseT) / 0.45));
      r.facing = 0;
      if (this.phase === 'tip') { r.ik.R = new THREE.Vector3(x - 0.13, 1.15 + k * 0.75, -0.72 + k * 0.27); r.ik.L = new THREE.Vector3(x + 0.13, 1.15 + k * 0.75, -0.72 + k * 0.27); }
    } else {
      const tt = this.refT - this.tossAt;
      if (tt < 0.35) { r.ik.R = new THREE.Vector3(x - 0.15, 2.35, -0.6); r.ik.L = new THREE.Vector3(x + 0.15, 2.35, -0.6); r.facing = 0; }
      else if (tt > 0.6) {
        // after the toss: jog to the sideline and follow the play from just outside the court
        const b = this.ball.pos;
        const tx = Math.max(BOUNDS.x0 + 1.5, Math.min(BOUNDS.x1 - 1.5, b.x)), tz = REF_Z;
        const dx = tx - r.pos.x, dz = tz - r.pos.z, d = Math.hypot(dx, dz);
        const spd = Math.min(d / Math.max(dt, 1e-3), d > 3 ? 3.4 : 2.2);
        if (d > 0.15) { r.vel.set(dx / d * spd, 0, dz / d * spd); r.pos.x += r.vel.x * dt; r.pos.z += r.vel.z * dt; }
        const want = Math.atan2(b.x - r.pos.x, b.z - r.pos.z);
        r.facing += angDiff(r.facing, d > 1.2 && r.pos.z > REF_Z + 0.5 ? Math.atan2(dx, dz) : want) * Math.min(1, dt * 6);
        // whistle: arm straight up for a moment
        if (this.refSignal > 0) { this.refSignal -= dt; r.ik.R = r.localToWorld(-0.22, 2.35, 0.08); }
        r.model.animate(r, dt, this.time);
        return;
      }
    }
    r.pos.set(x, 0, z);
    r.model.root.visible = r.model.decals.visible = true;
    r.model.animate(r, dt, this.time);
  }
  refBallPos(out) {
    const k = Math.max(0, Math.min(1, (0.45 - this.phaseT) / 0.45));
    return out.set(this.tipX(), 1.2 + k * 0.78, -0.62 + k * 0.2);
  }
  toss() {
    const b = this.ball;
    this.tossAt = this.refT;
    b.owner = null; b.shot = null; b.pass = null;
    this.refBallPos(b.pos);
    b.vel.set(0, 7.0, 0.55);
    this.emit('toss');
  }

  give(a, changePossession) {
    const ball = this.ball;
    if (ball.owner && ball.owner !== a) ball.owner.hasBall = false;
    const passCatch = !!(ball.pass && ball.pass.from && ball.pass.from !== a && ball.pass.from.team === a.team);
    ball.owner = a; a.hasBall = true; ball.vel.set(0, 0, 0); ball.shot = null; ball.pass = null; ball.denyScore = false; ball.ghost = false;
    for (const o of this.athletes) if (o !== a) o.hasBall = false;
    a.dribblePhase = 0.0;
    this.lastTouch = a;
    if (!passCatch) this.shotClock = this.clockMax; // a pass keeps the shot clock running
    if (this.mode !== 'practice') {
      const newTeam = !this.offense || this.offense.team !== a.team;
      if (this.full) this.setClear(a.team, false); // full court: no take-back rule
      else if (passCatch) { /* same possession */ }
      else if (changePossession && newTeam) { this.setClear(a.team, true); for (const o of this.athletes) if (o.team === a.team) this.emit('clear', { id: o.id }); }
      else if (changePossession) this.setClear(a.team, false);
      this.offense = a;
    }
  }

  dropBall(vel) {
    const ball = this.ball, o = ball.owner;
    if (o) o.hasBall = false;
    ball.owner = null; ball.vel.copy(vel); ball.shot = null;
  }

  // ---------- main step ----------
  update(dt) {
    this.time += dt;
    this.excite = Math.max(0, this.excite - dt * 0.5);
    if (this.mode === 'guest') return; // guest only renders snapshots

    if (this.ref) this.refT += dt;
    if (this.phase === 'tip') {
      const before = Math.ceil(this.phaseT);
      this.phaseT -= dt;
      const now = Math.ceil(this.phaseT);
      if (now !== before && now > 0) this.emit('countdown', { n: now });
      if (this.phaseT <= 0 && this.tossAt < 0) this.toss();
    } else if (this.phase === 'checkhold') {
      // the clock only runs once both players are set at their spots, a few feet apart
      const off = this.offense, def = this.checkDef(off), sp = this.checkSpots(off);
      const set = off && def && hdist(off.pos, sp.o) < 0.5 && hdist(def.pos, sp.d) < 0.6;
      this.holdWait = set ? 0 : (this.holdWait || 0) + dt;
      const before = Math.ceil(this.phaseT);
      if (set || this.holdWait > 2.5) this.phaseT -= dt;
      const now = Math.ceil(this.phaseT);
      if (now !== before && now > 0) this.emit('countdown', { n: now, check: true });
      if (this.phaseT <= 0) {
        this.phase = 'live'; this.emit('go');
        // no reaching in the instant the ball is checked
        for (const d of this.foes(this.offense)) d.slapCD = Math.max(d.slapCD, 0.7);
      }
    } else if (this.phase === 'scored' || this.phase === 'dead') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) this.beginCheck();
    } else if (this.phase === 'check') {
      this.phaseT -= dt;
    } else if (this.phase === 'over') {
      // keep animating
    }

    const live = this.phase === 'live';
    if (live && this.mode !== 'practice' && !this.buzzerPending && !this.ball.shot) {
      const prev = this.shotClock;
      this.shotClock = Math.max(0, this.shotClock - dt);
      if (prev > 0 && this.shotClock <= 0) {
        const holder = this.ball.owner || this.offense;
        this.turnover(holder ? this.opponent(holder) : this.athletes[0], 'shotclock');
      }
    }
    if (this.phase === 'live' && this.mode !== 'practice' && !this.buzzerPending) {
      if (!this.overtime) {
        const prev = this.timeLeft;
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        if (prev > 10 && this.timeLeft <= 10) this.emit('tenSeconds');
        if (this.timeLeft <= 0) {
          if (this.ball.shot) this.buzzerPending = true; else this.endRegulation();
        }
      }
    }

    for (const a of this.athletes) this.updateAthlete(a, dt);
    this.separate();
    this.updateBall(dt);
    for (const a of this.athletes) { this.computeIK(a); a.model.animate(a, dt, this.time); }
    this.refStep(dt);
  }

  // checked: both players set, a short pause before play resumes
  startCheckHold() {
    this.phase = 'checkhold'; this.phaseT = TUNE.checkHold; this.holdWait = 0;
    this.emit('checkHold');
  }

  // dead ball: whistle, then the other player checks it at the top
  turnover(to, reason) {
    if (this.phase !== 'live') return;
    if (this.mode === 'practice') { this.emit('out', { reason, practice: true }); return; }
    if (this.ball.owner) {
      const o = this.ball.owner;
      const v = new THREE.Vector3(-o.vel.x * 0.2, 1.5, -o.vel.z * 0.2);
      this.dropBall(v);
    }
    this.ball.shot = null; this.ball.denyScore = false;
    for (const a of this.athletes) { if (a.action === 'move' || a.action === 'slap') { a.action = null; a.move = null; } }
    this.phase = 'dead'; this.phaseT = 0.9; this.refSignal = 1.1;
    this.nextOffense = to;
    this.emit('out', { reason, to: to.id });
    if (this.buzzerPending) this.endRegulation();
  }

  // a defender who reached for the ball while the handler hit a dribble move ends up on the floor
  knockDown(victim, by) {
    victim.fall = TUNE.fallTime;
    victim.action = null; victim.move = null; victim.shot = null; victim.slapHit = true;
    victim.vel.multiplyScalar(0.3); victim.defending = false; victim.slowT = 0;
    this.excite = 2.2;
    this.emit('anklesBroken', { id: victim.id, by: by.id });
  }

  beginCheck() {
    // the defender who conceded gets the ball at the top: ball is lobbed out, both walk to their spots
    const off = this.nextOffense; const def = this.opponent(off);
    this.phase = 'check'; this.phaseT = 4;
    this.offense = off;
    // the ball goes straight to the player (no lob to wait for), then both jog to their spots
    this.give(off, false);
    this.emit('check', { id: off.id });
    off.needsClear = false;
    this.shotClock = this.clockMax;
    this.lastTouch = null;
  }

  // where the inbounder and the defender line up after a dead ball
  checkSpots(off) {
    if (!this.full) {
      // 2v2: the other two set up on the wing, the defender between their man and the rim
      const side = off.pos.z >= 0 ? 1 : -1;
      return { o: CHECK_SPOT, d: new THREE.Vector3(CHECK_SPOT.x + TUNE.checkGap, 0, 0),
        ow: new THREE.Vector3(HOOP.x - 4.6, 0, 5.2 * side), dw: new THREE.Vector3(HOOP.x - 3.4, 0, 3.9 * side) };
    }
    // full court: take it out under the basket you defend; the defender picks up at half court
    const back = this.opponent(off).hoop, dir = Math.sign(off.hoop.x - MID_X);
    return { o: new THREE.Vector3(back.x + dir * 2.6, 0, 1.2), d: new THREE.Vector3(MID_X + dir * 1.6, 0, 0),
      ow: new THREE.Vector3(back.x + dir * 6.5, 0, -4.2), dw: new THREE.Vector3(MID_X + dir * 0.6, 0, -3.6) };
  }

  endRegulation() {
    this.buzzerPending = false;
    this.emit('buzzer');
    if (this.score[0] === this.score[1]) { this.overtime = true; this.emit('overtime'); return; }
    this.finish();
  }

  finish() {
    this.phase = 'over';
    this.winner = this.score[0] > this.score[1] ? 0 : 1; // team index
    if (this.ball.owner) this.dropBall(new THREE.Vector3(0, 2, 0));
    this.emit('gameover', { winner: this.winner });
  }

  // ---------- athlete ----------
  updateAthlete(a, dt) {
    const c = a.ctrl;
    const opp = this.opponent(a);
    a.slapCD = Math.max(0, a.slapCD - dt); a.moveCD = Math.max(0, a.moveCD - dt);
    a.chainT = Math.max(0, a.chainT - dt); a.slowT = Math.max(0, a.slowT - dt);
    a.landT = Math.max(0, a.landT - dt); a.jumpCD = Math.max(0, a.jumpCD - dt); a.pickupLock = Math.max(0, a.pickupLock - dt);
    a.looseT = Math.max(0, a.looseT - dt); a.bumpT = Math.max(0, a.bumpT - dt);
    if (a.chainT <= 0) { a.combo = 0; a.repeat = 0; a.lastMove = null; }

    let mx = c.mx, mz = c.mz;
    const tipLive = this.phase === 'tip' && this.tossAt >= 0;
    const auto = this.phase === 'check' || this.phase === 'checkhold' || (this.phase === 'tip' && !tipLive) || this.phase === 'scored' || this.phase === 'over' || this.phase === 'dead';
    if (tipLive) { c.slap = c.dribble = false; }
    let wantFace = null;

    if (a.fall > 0) {
      a.fall = Math.max(0, a.fall - dt);
      mx = mz = 0; c.jump = c.dribble = c.slap = false;
    }
    if (a.stun > 0) {
      a.stun = Math.max(0, a.stun - dt);
      mx = mz = 0; c.jump = c.dribble = c.slap = false;
      if (a.action !== null) { a.action = null; a.shot = null; a.move = null; a.dunk = null; }
    }
    if (auto) {
      c.jump = c.dribble = c.slap = false;
      mx = mz = 0;
      if (this.phase === 'tip') {
        const sp = this.tipSpot(a), dx = sp.x - a.pos.x, dz = sp.z - a.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.1) { mx = dx / d * Math.min(1, d); mz = dz / d * Math.min(1, d); }
      }
      if (this.phase === 'check' || this.phase === 'checkhold') {
        const off = this.offense;
        const spots = this.checkSpots(off), cdef = this.checkDef(off);
        const spot = a === off ? spots.o : a === cdef ? spots.d : a.team === off.team ? spots.ow : spots.dw;
        const dx = spot.x - a.pos.x, dz = spot.z - a.pos.z, d = Math.hypot(dx, dz);
        if (a === off && !a.hasBall && this.ball.pass) { /* stand and catch */ }
        else if (a === off && !a.hasBall) { // run toward the loose ball
          const bx = this.ball.pos.x - a.pos.x, bz = this.ball.pos.z - a.pos.z, bd = Math.hypot(bx, bz);
          if (bd > 0.3) { mx = bx / bd; mz = bz / bd; }
        } else if (d > 0.25) { mx = dx / d; mz = dz / d; if (d < 1) { mx *= d; mz *= d; } else { mx *= 1.3; mz *= 1.3; } }
        if (this.phase === 'check') {
          if (a === off && a.hasBall && hdist(a.pos, spot) < 0.6 && cdef && hdist(cdef.pos, spots.d) < 0.8) this.startCheckHold();
          else if (this.phaseT <= 0 && a === off && a.hasBall && inBounds(a.pos.x, a.pos.z)) this.startCheckHold();
          else if (this.phaseT <= -1.5 && a === off && !a.hasBall) { this.give(off, false); }
        }
        const look = a === off ? cdef : a === cdef ? off : (this.ball.owner || off);
        if (look && look !== a) wantFace = Math.atan2(look.pos.x - a.pos.x, look.pos.z - a.pos.z);
      }
    }
    if (a.celeb > 0) { a.celeb -= dt; if (a.celeb <= 0 && a.onGround) { a.vy = 3.4; this.emit('jump', { id: a.id }); } }
    const canAct = a.stun <= 0 && a.fall <= 0 && !auto;

    // --- shooting ---
    const shootDown = c.shoot && !a.prevShoot;
    a.prevShoot = c.shoot;
    if (canAct && a.hasBall && shootDown && (a.action === null || a.action === 'move')) {
      if (pastHalf(a.pos.x, a.hoop)) this.emit('tooFar', { id: a.id }); // no shots from past half court
      else this.startShot(a, opp);
    }
    if (a.action === 'shoot' || a.action === 'layup') {
      const sh = a.shot;
      a.actionT += dt;
      if (!sh.released && sh.wBase !== undefined) this.updateContest(a, sh);
      if (!sh.released) {
        sh.phase += dt / sh.time;
        sh.meter = sh.phase <= 1 ? sh.phase : Math.max(0, 2 - sh.phase); // up to the top, then back down
        if (a.actionT >= sh.jumpAt && a.onGround && !sh.jumped) { a.vy = a.action === 'layup' ? 3.6 : 3.9; sh.jumped = true; a.lastJumpT = this.time; this.emit('jump', { id: a.id }); }
        const remoteRel = c.rel !== null && c.rel !== undefined;
        const releaseNow = a.remote ? (remoteRel || sh.phase >= 2.3) : (!c.shoot || sh.phase >= 2);
        if (releaseNow) {
          const m = remoteRel ? Math.max(0, Math.min(1, c.rel)) : sh.meter;
          const late = remoteRel ? !!c.late : sh.phase > 1;
          c.rel = null; c.late = false;
          this.releaseShot(a, m, late);
        }
      } else if (a.actionT > sh.releaseT + 0.35 && a.onGround) { a.action = null; a.shot = null; }
    }

    // --- dribble moves ---
    if (c.dribble) {
      c.dribble = false;
      if (canAct && a.hasBall && a.onGround && (a.action === null || (a.action === 'move' && a.move.t > a.move.dur * 0.55)) && a.moveCD <= 0) {
        this.startMove(a, mx, mz, opp);
      }
    }
    if (a.action === 'move') {
      const mv = a.move;
      mv.t += dt;
      if (!mv.hitDone && mv.t >= mv.dur * 0.5) {
        mv.hitDone = true;
        if (opp && opp.stun <= 0 && !opp.hasBall) {
          const d = hdist(a.pos, opp.pos);
          const toOpp = new THREE.Vector3(opp.pos.x - a.pos.x, 0, opp.pos.z - a.pos.z).normalize();
          const fwd = new THREE.Vector3(a.hoop.x - a.pos.x, 0, a.hoop.z - a.pos.z).normalize();
          if (d < 1.9 && toOpp.dot(fwd) > 0.2) {
            // did the defender bite? (shuffling the other way, or reaching in)
            const lat = opp.vel.x * mv.dir.x + opp.vel.z * mv.dir.z;
            const bit = lat < -0.8 || (opp.action === 'slap' && !opp.slapHit);
            const k = a.combo * (mv.smooth ? 1 : 0.5);
            if (mv.smooth && a.combo >= 4 && bit && d < 1.6 && opp.fall <= 0 && opp.onGround) this.knockDown(opp, a);
            // giving a step of space (staying ~1.5 m off) is the counter to a combo
            else if (k >= 3 && d < 1.45 && opp.slowT < 0.9 && Math.random() < (bit ? 0.75 : 0.45)) { opp.slowT = 0.95; opp.vel.multiplyScalar(0.2); this.emit('ankles', { id: opp.id }); }
            else { opp.slowT = Math.max(opp.slowT, 0.25 + 0.08 * k + (bit ? 0.25 : 0)); this.emit('shake', { id: opp.id }); }
          }
        }
      }
      if (mv.t >= mv.dur) { a.action = null; a.move = null; a.moveEndT = this.time; a.dribblePhase = 0; } // ball is back in the hand at the top
    }

    // --- slap ---
    if (c.slap) {
      c.slap = false;
      if (canAct && a.slapCD <= 0 && a.action !== 'shoot' && a.action !== 'layup' && a.action !== 'dunk') {
        a.action = 'slap'; a.actionT = 0; a.slapCD = TUNE.slapCD; a.slapHit = false; a.move = null;
        this.emit('slapStart', { id: a.id });
      }
    }
    if (a.action === 'slap') {
      a.actionT += dt;
      if (!a.slapHit && a.actionT >= 0.12) { a.slapHit = true; this.resolveSlap(a, opp); }
      if (a.actionT >= 0.32) a.action = null;
    }

    // --- pass (2v2): with the ball it goes to your teammate; without it you call for it ---
    a.callT = Math.max(0, a.callT - dt);
    if (c.pass) {
      c.pass = false;
      if (this.size > 1 && canAct) {
        if (a.hasBall && (a.action === null || a.action === 'move')) this.passBall(a);
        else if (!a.hasBall && this.ball.owner && this.ball.owner.team === a.team) { a.callT = 1.5; this.emit('call', { id: a.id }); }
      }
    }

    // --- jump ---
    if (c.jump) {
      c.jump = false;
      if (canAct) {
        const quick = this.time - a.lastJumpT < 0.45;
        const dh = distToHoop(a.pos.x, a.pos.z, a.hoop);
        const canDunk = a.hasBall && (a.action === null || a.action === 'move') && dh < 3.2 && toFrame(a.pos.x, a.hoop) < BOARD.x0 - 0.25;
        if (canDunk && (quick || !a.onGround)) this.startDunk(a);
        else if (a.onGround && a.jumpCD <= 0 && a.action !== 'shoot' && a.action !== 'layup' && a.action !== 'dunk') { a.vy = TUNE.jumpV; this.emit('jump', { id: a.id }); }
        a.lastJumpT = this.time;
      }
    }
    if (a.action === 'dunk') this.updateDunk(a, opp, dt);

    // --- movement ---
    let maxSpd = (a.hasBall ? TUNE.ballSpeed : TUNE.runSpeed) * a.speedMul * (this.full ? TUNE.fullSpeed : 1);
    if (a.slowT > 0) maxSpd *= 0.4;
    const len = Math.hypot(mx, mz), cap = auto && this.phase === 'check' ? 1.3 : 1; // hustle to the check spots
    if (len > cap) { mx *= cap / len; mz *= cap / len; }
    let tvx = mx * maxSpd, tvz = mz * maxSpd;
    if (a.action === 'shoot') { tvx *= 0.15; tvz *= 0.15; }
    if (a.action === 'layup') {
      const d = a.shot.layDir, near = distToHoop(a.pos.x, a.pos.z, a.hoop) < 1.45 || a.shot.released;
      tvx = near ? 0 : d.x * 3.4; tvz = near ? 0 : d.z * 3.4;
    }
    if (a.action === 'slap') { tvx *= 0.5; tvz *= 0.5; }
    if (a.action === 'move') {
      const mv = a.move, u = mv.t / mv.dur;
      let k;
      k = Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.5 + 0.2) * (1 - u * 0.6);
      tvx = mv.dir.x * mv.burst * k + mx * maxSpd * 0.3;
      tvz = mv.dir.z * mv.burst * k + mz * maxSpd * 0.3;
    }
    if (a.action === 'dunk') {
      if (a.dunk.phase === 'rise') { tvx = a.dunk.vx; tvz = a.dunk.vz; a.vel.x = tvx; a.vel.z = tvz; }
      else { tvx = 0; tvz = 0; a.vel.set(0, 0, 0); }
    }
    // body-up: a defender set in front cuts off a straight-line drive (dribble moves still get around)
    if (a.hasBall && a.action === null && this.phase === 'live' && a.onGround) {
      for (const d of this.athletes) {
        if (d.team === a.team || d.stun > 0 || d.fall > 0 || !d.onGround || d.lobby || d.slowT > 0.3) continue; // shaken: can't set his feet
        const dx = d.pos.x - a.pos.x, dz = d.pos.z - a.pos.z, dd = Math.hypot(dx, dz), ts = Math.hypot(tvx, tvz);
        if (dd > TUNE.bumpRange || ts < 1) continue;
        const into = (dx * tvx + dz * tvz) / (dd * ts);
        if (into > 0.55) {
          // slow down and get bumped off line
          const k = TUNE.bumpSlow + (1 - TUNE.bumpSlow) * (1 - into) * 0.8;
          tvx *= k; tvz *= k;
          const px = -dz / dd, pz = dx / dd, side = (px * tvx + pz * tvz) >= 0 ? 1 : -1;
          tvx += px * side * 1.2; tvz += pz * side * 1.2;
          if (a.bumpT <= 0) { a.bumpT = 0.7; this.emit('bump', { id: d.id, victim: a.id }); }
          break;
        }
      }
    }
    if (a.stun > 0 || a.fall > 0) { tvx = 0; tvz = 0; }
    let acc = a.onGround ? TUNE.accel : TUNE.accel * 0.25;
    if (a.defending && a.onGround && !a.hasBall) acc *= TUNE.stanceAccel; // defensive slides: quick feet to mirror the handler
    // shifty: on a sharp cut or a stop you plant and redirect much faster than you build speed
    if (a.onGround && a.action !== 'move') {
      const sp = Math.hypot(a.vel.x, a.vel.z), ts = Math.hypot(tvx, tvz);
      if (sp > 1 && (ts < 0.1 || (a.vel.x * tvx + a.vel.z * tvz) / (sp * ts) < 0.5)) acc *= TUNE.cutBoost;
    }
    const ax = tvx - a.vel.x, az = tvz - a.vel.z, al = Math.hypot(ax, az), maxA = acc * dt * (a.action === 'move' ? 2.2 : 1);
    if (al > maxA) { a.vel.x += ax / al * maxA; a.vel.z += az / al * maxA; } else { a.vel.x = tvx; a.vel.z = tvz; }
    a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt;
    a.pos.x = Math.max(BOUNDS.x0, Math.min(BOUNDS.x1, a.pos.x));
    a.pos.z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, a.pos.z));
    // keep out of the stanchion / under-basket wall
    // vertical
    if (a.action === 'dunk' && a.dunk.phase === 'hang') { a.vy = 0; }
    else if (!a.onGround || a.vy > 0) {
      a.vy += GRAVITY * dt; a.pos.y += a.vy * dt;
      if (a.pos.y <= 0) { a.pos.y = 0; a.vy = 0; a.landT = 0.12; a.jumpCD = TUNE.jumpCD; this.emit('land', { id: a.id }); }
    }

    // --- facing ---
    const spd = Math.hypot(a.vel.x, a.vel.z);
    a.defending = false;
    if (a.action === 'shoot' || a.action === 'layup' || a.action === 'dunk') wantFace = Math.atan2(a.hoop.x - a.pos.x, a.hoop.z - a.pos.z);
    else if (a.action === 'slap' && opp) wantFace = Math.atan2(opp.pos.x - a.pos.x, opp.pos.z - a.pos.z);
    else if (a.hasBall) {
      if (a.action === 'move') wantFace = null;
      else if (spd > 1.2) wantFace = Math.atan2(a.vel.x, a.vel.z);
      else wantFace = Math.atan2(a.hoop.x - a.pos.x, a.hoop.z - a.pos.z);
    } else if (this.ball.owner && this.ball.owner.team !== a.team) {
      const h = this.ball.owner;
      wantFace = Math.atan2(h.pos.x - a.pos.x, h.pos.z - a.pos.z);
      a.defending = hdist(a.pos, h.pos) < 4.5 && this.phase === 'live' && !a.lobby;
    } else if (!this.ball.owner) {
      wantFace = Math.atan2(this.ball.pos.x - a.pos.x, this.ball.pos.z - a.pos.z);
    } else if (spd > 0.5) wantFace = Math.atan2(a.vel.x, a.vel.z);
    if (a.lockFacing !== null && a.lockFacing !== undefined) wantFace = a.lockFacing;
    if (a.action === 'dunk' && a.dunk && a.dunk.type === 'spin' && a.dunk.phase === 'rise') wantFace = null; // the 360 drives facing itself
    if (wantFace !== null && a.stun <= 0 && a.fall <= 0) a.facing += angDiff(a.facing, wantFace) * Math.min(1, dt * 16);

    // dribble rhythm
    // protect the ball with a lower, quicker dribble when the defender is close
    const close = opp && !opp.lobby && opp.stun <= 0 && hdist(a.pos, opp.pos) < 2.2 ? 1 : 0;
    a.dribbleLow += ((a.hasBall ? close : 0) - a.dribbleLow) * Math.min(1, dt * 5);
    if (a.hasBall && a.action !== 'shoot' && a.action !== 'layup' && a.action !== 'dunk') {
      const prev = a.dribblePhase;
      const freq = a.action === 'move' ? 0 : 1.9 + spd * 0.24 + a.dribbleLow * 0.9;
      a.dribblePhase = (a.dribblePhase + dt * freq) % 1;
      if (prev < 0.5 && a.dribblePhase >= 0.5) this.emit('dribble', { id: a.id });
    }

    // stepping out of bounds with the ball
    if (a.hasBall && this.phase === 'live' && this.mode !== 'practice' && opp && !inBounds(a.pos.x, a.pos.z)) this.turnover(opp, 'out');

    // clearing the ball after a change of possession
    if (a.hasBall && a.needsClear && isThree(a.pos.x, a.pos.z, a.hoop) && distToHoop(a.pos.x, a.pos.z, a.hoop) > THREE_R + 0.15) {
      this.setClear(a.team, false);
      for (const o of this.athletes) if (o.team === a.team) this.emit('cleared', { id: o.id });
    }
  }

  passBall(a) {
    const mates = this.mates(a); if (!mates.length) return;
    const to = mates.reduce((b, o) => (hdist(a.pos, o.pos) < hdist(a.pos, b.pos) ? o : b));
    const ball = this.ball;
    const d = hdist(a.pos, to.pos);
    const T = Math.min(0.9, 0.2 + d / 14);
    const target = new THREE.Vector3(to.pos.x + to.vel.x * T, 1.25, to.pos.z + to.vel.z * T);
    const p0 = a.localToWorld(0, 1.2, 0.35);
    a.hasBall = false; ball.owner = null;
    ball.pos.copy(p0); ball.vel.copy(launchVelocity(p0, target, T));
    ball.shot = null; ball.pass = { to, from: a, at: target };
    a.action = null; a.move = null; a.pickupLock = 0.35;
    a.facing = Math.atan2(to.pos.x - a.pos.x, to.pos.z - a.pos.z);
    this.lastTouch = a;
    this.emit('pass', { id: a.id, to: to.id });
  }

  startShot(a, opp) {
    const H = a.hoop;
    const d = distToHoop(a.pos.x, a.pos.z, H);
    const three = isThree(a.pos.x, a.pos.z, H);
    const layup = d < 2.2;
    // green zone = top of the meter; it shrinks a bit with distance
    let w = layup ? 0.3 : Math.max(0.1, TUNE.greenSize - Math.max(0, d - 4) * 0.018);
    let contested = 0;
    if (opp && opp.stun <= 0) {
      const od = hdist(a.pos, opp.pos);
      const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
      const toOpp = new THREE.Vector3(opp.pos.x - a.pos.x, 0, opp.pos.z - a.pos.z).normalize();
      if (od < 1.8 && toOpp.dot(toHoop) > 0.1) contested = od < 1.0 ? 2 : 1;
    }
    const spd = Math.hypot(a.vel.x, a.vel.z);
    if (spd > 3 && !layup) w *= 0.75; // shooting on the run is harder
    // a shot right out of a smooth combo (space created) is a little easier
    if (a.smooth && a.combo >= 2 && a.chainT > 0 && !layup) w *= 1.12;
    if (d >= DEEP_D) w = Math.min(w, DEEP_GREEN); // half-court range: tiny green
    const wBase = w;
    contested = this.contestLevel(a);
    w *= [1, 0.75, 0.55, 0.32][contested]; // a hand in your face matters
    const g0 = 1 - w, y0 = Math.max(0.12, g0 - TUNE.yellowSize);
    const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
    const perp = new THREE.Vector3(-toHoop.z, 0, toHoop.x);
    a.action = layup ? 'layup' : 'shoot'; a.actionT = 0; a.move = null;
    a.shot = {
      meter: 0, phase: 0, time: layup ? TUNE.layupMeterTime : TUNE.meterTime, g0, y0,
      released: false, jumped: !a.onGround, jumpAt: layup ? 0.12 : 0.2, dist: d, three, layup, contested,
      drift: (a.vel.x * perp.x + a.vel.z * perp.z), layDir: toHoop.clone(), wBase,
    };
    this.emit('shotStart', { id: a.id, contested });
  }

  // how hard is this shot being contested right now? Close, in front and especially in the air
  contestLevel(a) {
    const H = a.hoop;
    const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
    let best = 0;
    for (const d of this.athletes) {
      if (d.team === a.team || d.stun > 0 || d.fall > 0 || d.lobby) continue;
      const od = hdist(a.pos, d.pos);
      if (od > 1.9) continue;
      const dot = ((d.pos.x - a.pos.x) * toHoop.x + (d.pos.z - a.pos.z) * toHoop.z) / Math.max(od, 1e-3);
      if (dot < -0.2) continue; // from behind doesn't bother the shot
      let lvl = od < 1.05 ? 2 : 1;
      if (!d.onGround && od < 1.35) lvl = 3; // hand right in the face
      best = Math.max(best, lvl);
    }
    return best;
  }

  updateContest(a, sh) {
    const lvl = this.contestLevel(a);
    if (lvl > sh.contested) {
      sh.contested = lvl;
      this.emit('contest', { id: a.id, level: lvl });
    }
    const f = [1, 0.75, 0.55, 0.32][sh.contested];
    const w = sh.wBase * f;
    sh.g0 = 1 - w; sh.y0 = Math.max(0.12, sh.g0 - TUNE.yellowSize);
  }

  releaseShot(a, m, late = false) {
    const sh = a.shot, ball = this.ball;
    sh.released = true; sh.releaseT = a.actionT; sh.releaseM = m;
    // green = always in, yellow = 25% chance, red = always out
    let q, off, make;
    if (m >= sh.g0) { q = 'green'; make = true; }
    else if (m >= sh.y0) { q = 'yellow'; make = Math.random() < 0.25; }
    else { q = 'red'; make = false; }
    if (make) off = 0;
    else if (q === 'yellow') off = 0.34 + Math.random() * 0.08;              // rims out
    else off = 0.55 + 0.35 * Math.min(1, (sh.y0 - m) / Math.max(0.1, sh.y0)); // brick / airball
    const diff = late ? 1 : -1;
    const H = a.hoop;
    const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
    const perp = new THREE.Vector3(-toHoop.z, 0, toHoop.x);
    const longShort = diff < 0 ? -1 : 1;
    // misses go off the side of the rim (never long into the glass, so they can't bank in)
    const side = Math.random() < 0.5 ? -1 : 1;
    let lat = make ? 0 : off * (0.7 + Math.random() * 0.25) * side;
    if (!make) off *= 0.5;
    const target = H.clone().addScaledVector(toHoop, off * longShort).addScaledVector(perp, lat);
    target.y = H.y + 0.02;
    const p0 = this.ballHoldPos(a);
    // never release from inside the rim's footprint (would clip the rim going up)
    const rx = p0.x - H.x, rz = p0.z - H.z, rd = Math.hypot(rx, rz);
    if (rd < 0.95) { const k = (0.95 / Math.max(rd, 0.05)); p0.x = H.x + (rd > 0.05 ? rx : -toHoop.x) * k; p0.z = H.z + (rd > 0.05 ? rz : -toHoop.z) * k; }
    if (p0.y > H.y - 0.15 && rd < 1.2) p0.y = H.y - 0.15;
    // arc: pick an apex above the rim, then solve the flight time to come down through it
    const apex = Math.max(p0.y + 0.25, H.y + (sh.layup ? 0.42 : 0.55 + sh.dist * 0.17));
    const T = Math.sqrt(2 * (apex - p0.y) / -GRAVITY) + Math.sqrt(2 * (apex - target.y) / -GRAVITY);
    // free the ball
    a.hasBall = false; ball.owner = null;
    ball.pos.copy(p0);
    ball.vel.copy(launchVelocity(p0, target, T));
    // a green release is nothing but net; a lucky yellow make rolls in off the rim
    ball.shot = { shooter: a, points: sh.three ? 3 : 2, valid: !a.needsClear || this.mode === 'practice', quality: q, touched: false, t: 0, make, rattle: make && q !== 'green' };
    ball.ghost = make; // guaranteed makes don't clip the rim or the board
    ball.denyScore = !make;
    a.pickupLock = 0.55;
    a.stats.fga++; if (sh.three) a.stats.tpa++;
    if (q === 'green') a.stats.perfect++;
    if (this.mode === 'practice') {
      const P = this.practice; P.att++; if (sh.three) P.a3++; else P.a2++; if (q === 'green') P.perfect++;
    }
    this.emit('release', { id: a.id, quality: q, m, late });
  }

  startDunk(a) {
    const H = a.hoop;
    const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
    const spot = H.clone().addScaledVector(toHoop, -0.62); spot.y = 0;
    const types = ['power', 'windmill', 'legs', 'spin'];
    const type = types[Math.floor(Math.random() * types.length)];
    const peak = type === 'power' ? 1.1 : 1.3; // fancy dunks need more hang time
    const vy = Math.sqrt(2 * -GRAVITY * Math.max(0.25, peak - a.pos.y));
    const tUp = vy / -GRAVITY;
    let vx = (spot.x - a.pos.x) / tUp, vz = (spot.z - a.pos.z) / tUp;
    const sp = Math.hypot(vx, vz); if (sp > 8) { vx *= 8 / sp; vz *= 8 / sp; }
    a.vy = vy; a.action = 'dunk'; a.actionT = 0; a.move = null; a.shot = null;
    a.dunk = { phase: 'rise', vx, vz, hang: 0, type, tUp, u: 0, base: Math.atan2(toHoop.x, toHoop.z) };
    this.emit('dunkStart', { id: a.id });
  }

  updateDunk(a, opp, dt) {
    const dk = a.dunk;
    // whoever on the other team is closest to the rim is the one who can stuff it (or get posterized)
    { let bd = 1e9; for (const f of this.foes(a)) { const d = Math.hypot(f.pos.x - a.hoop.x, f.pos.z - a.hoop.z); if (d < bd) { bd = d; opp = f; } } }
    a.actionT += dt;
    dk.u = Math.min(1, a.actionT / dk.tUp);
    if (dk.type === 'spin' && dk.phase === 'rise') { const k = dk.u * dk.u * (3 - 2 * dk.u); a.facing = dk.base + Math.PI * 2 * k; }
    if (dk.phase === 'rise' && (a.vy <= 0 || a.actionT > 1.0)) {
      const ball = this.ball;
      a.stats.fga++;
      if (this.mode === 'practice') { this.practice.att++; this.practice.a2++; }
      // a defender in the air at the rim can stuff it
      const H = a.hoop;
      a.facing = dk.base;
      const near = opp && opp.stun <= 0 && opp.fall <= 0 ? Math.hypot(opp.pos.x - H.x, opp.pos.z - H.z) : 99;
      // a defender in the air at the rim stuffs it half the time; otherwise they get posterized
      if (near < 1.3 && !opp.onGround && Math.random() < 0.5) {
        const away = new THREE.Vector3(a.pos.x - H.x, 0, a.pos.z - H.z).normalize();
        this.ballHoldPos(a, ball.pos);
        this.dropBall(new THREE.Vector3(away.x * 3.5, 1.5, away.z * 3.5));
        a.pickupLock = 0.6; a.action = null; a.dunk = null;
        opp.stats.blocks++; this.lastTouch = opp;
        this.emit('block', { id: opp.id, victim: a.id, dunk: true });
        if (this.buzzerPending) this.endRegulation();
        return;
      }
      // slam it through
      a.hasBall = false; ball.owner = null;
      ball.pos.set(H.x, H.y + 0.3, H.z);
      ball.vel.set(0, -6, 0);
      ball.ghost = true; ball.denyScore = false;
      const poster = near < 1.6;
      ball.shot = { shooter: a, points: 2, valid: !a.needsClear || this.mode === 'practice', quality: 'dunk', touched: false, t: 0, make: true, dunk: true, dunkType: dk.type, poster };
      a.pickupLock = 0.9;
      dk.phase = 'hang'; dk.hang = 0;
      if (poster) {
        // dunked on: the defender gets knocked to the floor
        const away = new THREE.Vector3(opp.pos.x - H.x, 0, opp.pos.z - H.z);
        if (away.lengthSq() < 1e-4) away.set(-Math.sign(H.x - MID_X), 0, 0);
        away.normalize();
        opp.fall = 1.5; opp.action = null; opp.move = null; opp.vel.set(away.x * 2.5, 0, away.z * 2.5);
        this.excite = 2.4;
        this.emit('posterized', { id: a.id, victim: opp.id });
      }
      this.emit('dunk', { id: a.id, hoop: H === HOOP2 ? 1 : 0 });
    } else if (dk.phase === 'hang') {
      dk.hang += dt;
      if (dk.hang > 0.42) { a.action = null; a.dunk = null; a.vy = -0.5; a.pos.y = Math.max(0.01, a.pos.y); }
    }
  }

  // where hands should go this frame (used by the model's arm IK)
  computeIK(a) {
    const ik = a.ik; ik.R = ik.L = null; ik.rim = false; ik.fast = false;
    const ball = this.ball;
    const c = Math.cos(a.facing), s = Math.sin(a.facing);
    const rot = (x, y, z) => new THREE.Vector3(x * c + z * s, y, -x * s + z * c);
    if (a.action === 'dunk' && a.dunk && a.dunk.phase === 'hang') {
      const toMe = new THREE.Vector3(a.pos.x - a.hoop.x, 0, a.pos.z - a.hoop.z).normalize();
      const front = a.hoop.clone().addScaledVector(toMe, RIM_R);
      const side = new THREE.Vector3(-toMe.z, 0, toMe.x).multiplyScalar(0.13);
      ik.R = front.clone().sub(side); ik.L = front.clone().add(side); ik.rim = true;
      return;
    }
    if (ball.owner !== a) return;
    const bp = ball.pos;
    if (a.action === 'dunk' && a.dunk) {
      const ty = a.dunk.type, u = a.dunk.u || 0;
      if (ty === 'windmill') { ik.R = bp.clone().add(new THREE.Vector3(0, 0.1, 0)); return; }
      if (ty === 'legs') {
        if (u < 0.5) ik.R = bp.clone().add(new THREE.Vector3(0, 0.1, 0));
        else ik.L = bp.clone().add(new THREE.Vector3(0, 0.1, 0));
        return;
      }
    }
    if (a.action === 'shoot' || a.action === 'layup' || a.action === 'dunk') {
      if (a.shot && a.shot.released) return;
      ik.R = bp.clone().add(rot(-0.03, -0.1, -0.08));
      ik.L = bp.clone().add(rot(0.13, -0.01, 0.0));
      if (a.action === 'layup') ik.L = null;
      return;
    }
    // dribbling: the hand rides on top of the ball while it's high, and waits above it while it's low
    let hand = a.ballHand;
    if (a.action === 'move' && a.move) hand = a.move.t / a.move.dur < 0.5 ? a.move.from : a.move.to;
    const h = bp.y - a.pos.y;
    const out = hand === 'R' ? -1 : 1;
    const target = h > 0.45 ? bp.clone().add(new THREE.Vector3(0, 0.12, 0)).add(rot(out * 0.02, 0, -0.03))
                            : new THREE.Vector3(bp.x, a.pos.y + 0.57, bp.z).add(rot(out * 0.02, 0, -0.03));
    ik[hand] = target; ik.fast = true; // dribble hand stays glued to the ball
    if (a.action === 'slap' || a.stun > 0 || !a.onGround) { ik.R = null; ik.L = null; ik[a.ballHand] = bp.clone().add(new THREE.Vector3(0, 0.1, 0)); }
  }

  startMove(a, mx, mz, opp) {
    const chained = a.chainT > 0;
    // smooth = started in the back half of the last move or right after it ends
    const smooth = chained && (a.action === 'move' || this.time - (a.moveEndT ?? -9) < TUNE.chainLate);
    let type;
    const hasX = Math.abs(mx) > 0.2, back = mz > 0.2, up = mz < -0.2;
    if (!hasX && !back && !up) type = 'stand';
    else if (hasX && (back || up)) type = 'directional';
    else if (hasX) type = chained ? 'quickcross' : 'crossover';
    else if (back) type = 'between';
    else type = 'behind';
    const def = MOVES[type];
    let dir;
    if (type === 'stand') dir = a.forward(); // no direction pressed: you don't go anywhere (burst 0)
    else dir = new THREE.Vector3(mx, 0, mz).normalize();
    // side of the body the move goes to, in local space (+x = model's left)
    const c = Math.cos(a.facing), s = Math.sin(a.facing);
    const localX = dir.x * c - dir.z * s;
    let fromSide = a.ballHand;
    let toSide = def.swap ? (fromSide === 'R' ? 'L' : 'R') : fromSide;
    if (type === 'crossover' || type === 'quickcross') toSide = localX >= 0 ? 'L' : 'R';
    if (type === 'crossover' && toSide === fromSide) toSide = fromSide; // dribble move to same side: still a hard step
    // the same move over and over isn't a combo: it's a loose handle (easier to strip)
    const same = chained && a.lastMove === type && type !== 'directional';
    a.repeat = same ? a.repeat + 1 : 0;
    if (!chained) a.combo = 1;
    else if (!same) a.combo = Math.min(TUNE.comboMax, a.combo + 1);
    if (a.repeat >= 2) a.looseT = 0.6;
    a.lastMove = type;
    const lvl = (a.combo - 1) * (smooth && !same ? 1 : 0.4);
    const burst = def.burst * (1 + TUNE.comboBurst * lvl);
    const dur = def.dur * (1 - 0.045 * lvl); // smooth chains get quicker
    a.action = 'move'; a.actionT = 0;
    a.move = { type, t: 0, dur, burst, dir, side: localX >= 0 ? 1 : -1, from: fromSide, to: toSide, bounce: def.bounce, shield: !!def.shield, hitDone: false, smooth: smooth && !same };
    a.ballHand = toSide;
    a.chainT = dur + 0.55;
    a.moveCD = 0;
    a.smooth = smooth && !same;
    if (a.combo >= TUNE.comboMax) { a.moveCD = dur + TUNE.gassedCD; a.chainT = 0; } // finisher: then you need a breather
    this.emit('move', { id: a.id, name: def.name, combo: a.combo, smooth: smooth && !same, sloppy: a.repeat >= 2 });
    if (opp && opp.action === 'slap' && !opp.slapHit && opp.fall <= 0 && hdist(a.pos, opp.pos) < 2.3 && Math.random() < TUNE.ankleChance) this.knockDown(opp, a);
  }

  resolveSlap(a, opp) {
    if (!opp) { this.emit('whiff', { id: a.id }); return; }
    const d = hdist(a.pos, opp.pos);
    // reaching in while the handler is mid dribble move: ankles broken
    if (opp.hasBall && opp.action === 'move' && d < 2.3 && Math.random() < TUNE.ankleChance) { this.knockDown(a, opp); return; }
    const toOpp = new THREE.Vector3(opp.pos.x - a.pos.x, 0, opp.pos.z - a.pos.z).normalize();
    const facingDot = a.forward().dot(toOpp);
    let hit = d < TUNE.slapRange && facingDot > 0.35 && opp.stun <= 0 && opp.fall <= 0 && Math.abs(a.pos.y - opp.pos.y) < 1.0;
    let steal = false;
    if (hit && opp.hasBall) {
      const bp = this.ballHoldPos(opp);
      const reach = Math.hypot(bp.x - a.pos.x, bp.z - a.pos.z);
      const shielded = opp.action === 'move' && opp.move.shield && opp.move.t < opp.move.dur * 0.85;
      const shooting = opp.action === 'shoot' || opp.action === 'layup';
      // which side is the ball on? reaching at the near hand works, reaching across the body doesn't
      const c = Math.cos(opp.facing), s = Math.sin(opp.facing);
      const ballLocalX = (bp.x - opp.pos.x) * c - (bp.z - opp.pos.z) * s;
      const defLocalX = (a.pos.x - opp.pos.x) * c - (a.pos.z - opp.pos.z) * s;
      const nearSide = Math.sign(ballLocalX) === Math.sign(defLocalX) || Math.abs(defLocalX) < 0.25;
      const chance = opp.looseT > 0 ? 0.9 : (nearSide ? 0.7 : 0.3) - (opp.dribbleLow || 0) * 0.15;
      if (shielded || (reach > TUNE.stealReach + (opp.looseT > 0 ? 0.2 : 0) && !shooting)) hit = false;
      else if (!shooting && Math.random() > chance) hit = false; // got a piece of nothing: still a whiff
      else steal = true;
    }
    if (!hit) { a.slowT = Math.max(a.slowT, TUNE.whiffSlow); this.emit('whiff', { id: a.id }); return; }
    opp.stun = TUNE.stunTime;
    opp.action = null; opp.shot = null; opp.move = null; opp.vel.multiplyScalar(0.2);
    if (steal) {
      const bp = this.ballHoldPos(opp);
      this.ball.pos.copy(bp);
      // knocked loose: pops up between the two of them instead of flying out of bounds
      const v = toOpp.clone().multiplyScalar(-0.5).add(new THREE.Vector3(-toOpp.z, 0, toOpp.x).multiplyScalar(0.3 * (opp.ballHand === 'R' ? 1 : -1)));
      v.y = 2.4;
      this.dropBall(v);
      this.lastTouch = a;
      opp.pickupLock = TUNE.stunTime;
      a.stats.steals++;
      this.emit('steal', { id: a.id, victim: opp.id });
    } else this.emit('slapHit', { id: a.id, victim: opp.id });
  }

  // ball position while held, from the athlete's state (deterministic, same on every client)
  ballHoldPos(a, out = new THREE.Vector3()) {
    if (a.action === 'shoot' || a.action === 'layup') {
      const rise = a.shot && !a.shot.released ? Math.min(1, a.actionT / 0.2) : 1;
      if (a.action === 'layup') return a.localToWorld(-0.1, 1.4 + rise * 0.75, 0.22, out);
      return a.localToWorld(-0.05, 1.45 + rise * 0.85, 0.16, out);
    }
    if (a.action === 'dunk') {
      const dk = a.dunk || {}, u = dk.phase === 'rise' ? (dk.u || 0) : 1;
      const sm = u * u * (3 - 2 * u);
      if (dk.type === 'windmill') {
        // a full circle with the right arm: front, down, back, over the top
        const ph = -0.35 + (Math.PI * 1.25 + 0.35) * sm, R = 0.68;
        return a.localToWorld(-0.3, 1.62 - R * Math.cos(ph), -R * Math.sin(ph), out);
      }
      if (dk.type === 'legs') {
        // under the legs: down through them, swap hands, up for the slam
        if (u < 0.45) { const k = u / 0.45; return a.localToWorld(-0.12 + 0.12 * k, 1.25 - 0.62 * k, 0.35 - 0.33 * k, out); }
        if (u < 0.6) { const k = (u - 0.45) / 0.15; return a.localToWorld(0.12 * k, 0.63, 0.02 - 0.06 * k, out); }
        const k = (u - 0.6) / 0.4, e = k * (2 - k);
        return a.localToWorld(0.12 - 0.1 * e, 0.63 + 1.69 * e, -0.04 + 0.38 * e, out);
      }
      return a.localToWorld(-0.02, 1.7 + 0.62 * Math.min(1, sm * 1.6), 0.34, out); // power and 360
    }
    const low = a.dribbleLow || 0;
    const sideX = s => (s === 'R' ? -1 : 1) * (0.34 + low * 0.08);
    const spd = Math.hypot(a.vel.x, a.vel.z);
    const fz = 0.26 + Math.min(0.24, spd * 0.05) - low * 0.12;
    if (a.action === 'move') {
      const mv = a.move, u = Math.min(1, mv.t / mv.dur);
      const x0 = sideX(mv.from), x1 = sideX(mv.to);
      const bx = mv.type === 'directional' ? x1 : mv.bounce[0], bz = mv.bounce[1];
      const top = 0.8 - low * 0.15;
      if (u < 0.5) {
        const k = u / 0.5;
        return a.localToWorld(x0 + (bx - x0) * k, top - (top - BALL_R) * (k * k), fz + (bz - fz) * k, out);
      }
      const k = (u - 0.5) / 0.5;
      return a.localToWorld(bx + (x1 - bx) * k, BALL_R + (top - BALL_R) * (1 - (1 - k) * (1 - k)), bz + (fz - bz) * k, out);
    }
    if (a.action === 'slap' || a.stun > 0 || !a.onGround) {
      return a.localToWorld(sideX(a.ballHand) * 0.8, 1.05, 0.25, out);
    }
    const top = 0.88 - low * 0.24;
    const h = BALL_R + (top - BALL_R) * Math.abs(Math.cos(Math.PI * a.dribblePhase));
    return a.localToWorld(sideX(a.ballHand), h, fz, out);
  }

  // ---------- ball ----------
  updateBall(dt) {
    const ball = this.ball;
    if (this.phase === 'tip' && this.tossAt < 0) { this.refBallPos(ball.pos); ball.vel.set(0, 0, 0); ball.sync(); return; }
    if (ball.owner) {
      // when what the handler is doing changes (move, chained move, shot, catch), ease the ball
      // from where it was instead of snapping; the new path starts right away, only the offset fades
      const o = ball.owner, prev = _hold.copy(ball.pos);
      this.ballHoldPos(o, ball.pos);
      if (ball.hk !== o || ball.ha !== o.action || ball.hm !== o.move) {
        ball.hk = o; ball.ha = o.action; ball.hm = o.move;
        ball.hoff = (ball.hoff || new THREE.Vector3()).copy(prev).sub(ball.pos);
        if (ball.hoff.lengthSq() > 1.44) ball.hoff.set(0, 0, 0); // a teleport (check ball, reset): no blend
      }
      if (ball.hoff && ball.hoff.lengthSq() > 1e-6) { ball.pos.add(ball.hoff); ball.hoff.multiplyScalar(Math.exp(-dt * 22)); }
      ball.mesh.rotation.x += dt * 6;
      ball.sync();
      return;
    }
    const prevPos = ball.pos.clone();
    const evs = ball.step(dt);
    for (const e of evs) {
      if (e.startsWith('floor')) {
        const s = parseFloat(e.split(':')[1]);
        this.emit('bounce', { s });
        if (ball.shot) this.shotMissed();
        if (ball.pass) ball.pass = null;
        if (this.phase === 'live' && this.mode !== 'practice' && !inBounds(ball.pos.x, ball.pos.z)) {
          const lt = this.lastTouch || this.offense;
          this.turnover(lt ? this.opponent(lt) || lt : this.athletes[0], 'out');
        }
      } else if (e === 'wall') {
        // touching the stands, fence or wall is out, even if it bounces back onto the court
        if (this.phase === 'live' && this.mode !== 'practice') {
          if (ball.shot) this.shotMissed();
          const lt = this.lastTouch || this.offense;
          this.turnover(lt ? this.opponent(lt) || lt : this.athletes[0], 'out');
        }
      } else if (e === 'rim') { this.emit('rim'); if (ball.shot) ball.shot.touched = true; }
      else if (e === 'board') { this.emit('board'); if (ball.shot) ball.shot.touched = true; }
      else if (e === 'score') this.onScore();
    }
    if (ball.shot) ball.shot.t += dt;
    // a ball rolling or resting outside the lines is out too (a bounce isn't needed)
    if (this.phase === 'live' && this.mode !== 'practice' && ball.pos.y <= BALL_R + 0.03 && !inBounds(ball.pos.x, ball.pos.z)) {
      if (ball.shot) this.shotMissed();
      const lt = this.lastTouch || this.offense;
      this.turnover(lt ? this.opponent(lt) || lt : this.athletes[0], 'out');
    }

    // blocks: defender hands vs rising shot
    if (ball.shot && !ball.shot.touched && ball.shot.t < 0.6) {
      for (const d of this.athletes) {
        if (d.team === ball.shot.shooter.team || d.stun > 0 || d.onGround) continue;
        const handY = d.pos.y + (d.onGround ? 2.2 : 2.5);
        const hp = d.localToWorld(0, 0, 0.18);
        const dxz = Math.hypot(ball.pos.x - hp.x, ball.pos.z - hp.z);
        const dy = ball.pos.y - handY;
        if (dxz < 0.38 && dy < 0.26 && dy > -0.5 && distToHoop(ball.pos.x, ball.pos.z, ball.shot.shooter.hoop) > 0.8) {
          // one roll per defender per shot: a hand near the ball blocks it about half the time
          const tried = ball.shot.blockTried || (ball.shot.blockTried = new Set());
          if (tried.has(d)) continue;
          tried.add(d);
          // a well-timed jump (going up with the shooter) blocks it more often
          const timed = Math.abs((d.lastJumpT ?? -9) - (ball.shot.shooter.lastJumpT ?? -9)) < 0.35 || d.vy > 0;
          if (Math.random() > (timed ? 0.55 : 0.35)) continue;
          const away = new THREE.Vector3(ball.pos.x - d.pos.x, 0, ball.pos.z - d.pos.z);
          if (away.lengthSq() < 1e-4) away.set(-1, 0, 0);
          away.normalize();
          ball.vel.set(away.x * 4.2, 0.8, away.z * 4.2);
          const shooter = ball.shot.shooter;
          ball.shot = null;
          this.lastTouch = d;
          d.stats.blocks++;
          if (this.mode === 'practice') this.practice.streak = 0;
          this.emit('block', { id: d.id, victim: shooter.id });
          if (this.buzzerPending) this.endRegulation();
          break;
        }
      }
    }

    // simple body collisions for a free ball
    for (const a of this.athletes) {
      if (ball.shot && ball.shot.t < 0.3) break;
      const dx = ball.pos.x - a.pos.x, dz = ball.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.3 + BALL_R && ball.pos.y > a.pos.y + 0.15 && ball.pos.y < a.pos.y + 1.85 && d > 1e-4 && a.pickupLock > 0) {
        const ux = dx / d, uz = dz / d, push = 0.3 + BALL_R - d;
        ball.pos.x += ux * push; ball.pos.z += uz * push;
        const vn = ball.vel.x * ux + ball.vel.z * uz;
        if (vn < 0) { ball.vel.x -= 1.5 * vn * ux; ball.vel.z -= 1.5 * vn * uz; this.lastTouch = a; }
      }
    }

    // pickups (catching rebounds, loose balls, passes)
    const canCatch = !ball.shot || ball.shot.touched;
    const tipWait = this.phase === 'tip' && this.tossAt < 0;
    if (canCatch && !tipWait && this.phase !== 'scored' && this.phase !== 'over' && this.phase !== 'dead' && this.phase !== 'checkhold') {
      let best = null, bestD = 1e9;
      for (const a of this.athletes) {
        if (a.stun > 0 || a.fall > 0 || a.pickupLock > 0) continue;
        if (this.phase === 'check' && a !== this.offense) continue;
        const d = hdist(a.pos, ball.pos);
        const reachTop = a.pos.y + (a.onGround ? 2.3 : 2.75);
        const catcher = ball.pass && ball.pass.from && ball.pass.to === a;
        const reach = this.phase === 'tip' && !a.onGround ? 0.95 : catcher ? 1.05 : 0.62;
        if (d < reach && ball.pos.y < reachTop && ball.pos.y > a.pos.y - 0.2 && d < bestD) { best = a; bestD = d; }
      }
      if (best && this.phase === 'tip') {
        this.give(best, false); this.offense = best;
        this.phase = 'live';
        this.emit('tipWon', { id: best.id }); this.emit('go');
      } else if (best) {
        const wasShot = !!ball.shot;
        ball.shot = null;
        const before = this.offense;
        const change = this.phase === 'live' && before && before.team !== best.team;
        const caught = !!(ball.pass && ball.pass.from && ball.pass.from.team === best.team);
        this.give(best, this.phase === 'live');
        if (this.phase === 'check') { ball.pass = null; }
        this.emit('pickup', { id: best.id, rebound: !caught && (wasShot || prevPos.y > 2.3), change, pass: caught });
        if (this.buzzerPending) this.endRegulation();
      }
    }
    ball.sync();
  }

  shotMissed() {
    const s = this.ball.shot;
    this.ball.shot = null;
    if (this.mode === 'practice') this.practice.streak = 0;
    this.emit('miss', { id: s.shooter.id, airball: !s.touched });
    if (this.buzzerPending) this.endRegulation();
  }

  onScore() {
    const ball = this.ball;
    let s = ball.shot;
    const hoopIdx = ball.scoredHoop === HOOP2 ? 1 : 0;
    const clean = !!(s && !s.touched && !s.rattle && s.quality !== 'dunk');
    this.emit('swish', { clean, rattle: !!(s && s.rattle), hoop: hoopIdx, three: !!(s && s.points === 3) });
    if (s && s.shooter.hoop !== ball.scoredHoop) { ball.shot = null; s = null; } // wrong basket: doesn't count
    if (!s) return;
    ball.shot = null;
    const a = s.shooter;
    this.excite = 1;
    if (this.mode === 'practice') {
      const P = this.practice; P.made++; if (s.points === 3) P.m3++; else P.m2++;
      P.streak++; P.best = Math.max(P.best, P.streak);
      a.stats.fgm++; if (s.points === 3) a.stats.tpm++;
      this.emit('score', { id: a.id, pts: s.points, practice: true, quality: s.quality, dunkType: s.dunkType, poster: s.poster, clean: !s.touched && !s.rattle });
      return;
    }
    if (this.phase === 'over') return;
    if (!s.valid) {
      this.emit('noClear', { id: a.id });
    } else {
      this.score[a.team] += s.points;
      a.stats.pts += s.points; a.stats.fgm++; if (s.points === 3) a.stats.tpm++;
      this.emit('score', { id: a.id, pts: s.points, quality: s.quality, dunkType: s.dunkType, poster: s.poster, clean: !s.touched && !s.rattle });
    }
    if (this.buzzerPending) { this.endRegulation(); if (this.phase === 'over') return; }
    if (this.overtime && s.valid) { this.finish(); return; }
    this.phase = 'scored'; this.phaseT = 0.9;
    this.nextOffense = this.opponent(a);
    if (a.bot && Math.random() < 0.25) a.celeb = 0.35; // a bot sometimes hops to celebrate a make
  }

  separate() {
    const L = this.athletes;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = 0.8; // shoulders and arms stay apart
      if (d < min && d > 1e-5 && Math.abs(a.pos.y - b.pos.y) < 1.2) {
        const push = (min - d) / 2, ux = dx / d, uz = dz / d;
        a.pos.x -= ux * push; a.pos.z -= uz * push; b.pos.x += ux * push; b.pos.z += uz * push;
      }
    }
  }

  // practice: bring the ball back to the player with a short toss (no teleport)
  resetBall() {
    const a = this.athletes[0];
    if (a.hasBall || a.action === 'shoot' || a.action === 'layup') return;
    const target = a.localToWorld(0, 1.2, 0.4);
    this.ball.owner = null; this.ball.shot = null;
    if (this.ball.pos.distanceTo(target) > 0.2) this.ball.vel.copy(launchVelocity(this.ball.pos, target, 0.55));
    a.pickupLock = 0;
    this.practice.streak = this.practice.streak; // unchanged
    this.emit('resetBall');
  }

  // ---------- network snapshots (host -> guest) ----------
  snapshot() {
    const r = v => Math.round(v * 1000) / 1000;
    return {
      ph: this.phase, pt: r(this.phaseT), tl: r(this.timeLeft), scl: r(this.shotClock), ot: this.overtime, sc: this.score, w: this.winner,
      off: this.offense ? this.offense.id : -1, rt: r(this.refT), ta: r(this.tossAt), rs: r(this.refSignal || 0),
      b: { p: [r(this.ball.pos.x), r(this.ball.pos.y), r(this.ball.pos.z)], v: [r(this.ball.vel.x), r(this.ball.vel.y), r(this.ball.vel.z)], o: this.ball.owner ? this.ball.owner.id : -1 },
      a: this.athletes.map(a => ({
        p: [r(a.pos.x), r(a.pos.y), r(a.pos.z)], v: [r(a.vel.x), r(a.vel.z)], f: r(a.facing),
        hb: a.hasBall, bh: a.ballHand, ac: a.action, at: r(a.actionT), st: r(a.stun), dp: r(a.dribblePhase),
        nc: a.needsClear, df: a.defending, lt: r(a.landT), sd: r(a.slapCD),
        sh: a.shot ? { m: r(a.shot.meter), p: r(a.shot.phase), g0: r(a.shot.g0), y0: r(a.shot.y0), r: a.shot.released, t: a.shot.time, l: a.shot.layup } : null,
        dk: a.dunk ? a.dunk.phase : null, dt: a.dunk ? a.dunk.type : null, du: a.dunk ? r(a.dunk.u || 0) : 0, dl: r(a.dribbleLow), fl: r(a.fall),
        mv: a.move ? { ty: a.move.type, t: r(a.move.t), d: a.move.dur, s: a.move.side, f: a.move.from, to: a.move.to, b: a.move.bounce } : null,
        stats: a.stats,
      })),
    };
  }

  applySnapshot(s, dt, age = 0) {
    this.phase = s.ph; this.phaseT = s.pt; this.timeLeft = s.tl; this.shotClock = s.scl ?? 12; this.overtime = s.ot; this.score = s.sc; this.winner = s.w;
    this.offense = this.athletes[s.off] || null;
    if (s.rt !== undefined) { if (!this.ref) this.buildRef(); this.refT = s.rt; this.tossAt = s.ta; this.refSignal = s.rs || 0; }
    s.a.forEach((d, i) => {
      const a = this.athletes[i];
      const k = Math.min(1, dt * 15);
      const ex = Math.min(age, 0.15);
      const tx = d.p[0] + d.v[0] * ex, tz = d.p[2] + d.v[1] * ex;
      a.pos.x += (tx - a.pos.x) * k; a.pos.y += (d.p[1] - a.pos.y) * Math.min(1, dt * 25); a.pos.z += (tz - a.pos.z) * k;
      if (Math.hypot(tx - a.pos.x, tz - a.pos.z) > 2) a.pos.set(tx, d.p[1], tz);
      a.vel.set(d.v[0], 0, d.v[1]);
      a.facing += angDiff(a.facing, d.f) * k;
      a.hasBall = d.hb; a.ballHand = d.bh; a.action = d.ac; a.actionT = d.at; a.stun = d.st; a.dribblePhase = d.dp;
      a.needsClear = d.nc; a.defending = d.df; a.landT = d.lt; a.slapCD = d.sd; a.stats = d.stats;
      a.shot = d.sh ? { meter: d.sh.m, phase: d.sh.p, g0: d.sh.g0, y0: d.sh.y0, released: d.sh.r, time: d.sh.t, layup: d.sh.l } : null;
      a.dunk = d.dk ? { phase: d.dk, type: d.dt, u: d.du } : null; a.dribbleLow = d.dl || 0; a.fall = d.fl || 0;
      a.move = d.mv ? { type: d.mv.ty, t: d.mv.t, dur: d.mv.d, side: d.mv.s, from: d.mv.f, to: d.mv.to, bounce: d.mv.b } : null;
    });
    const b = s.b;
    this.ball.owner = this.athletes[b.o] || null;
    if (!this.ball.owner) {
      const k = Math.min(1, dt * 25), ex = Math.min(age, 0.2);
      const tx = b.p[0] + b.v[0] * ex, tz = b.p[2] + b.v[2] * ex;
      const ty = Math.max(BALL_R, b.p[1] + b.v[1] * ex + 0.5 * GRAVITY * ex * ex);
      this.ball.pos.x += (tx - this.ball.pos.x) * k; this.ball.pos.y += (ty - this.ball.pos.y) * k; this.ball.pos.z += (tz - this.ball.pos.z) * k;
      this.ball.vel.set(b.v[0], b.v[1], b.v[2]);
    }
  }

  // guest: render step between snapshots (extrapolate a little, animate)
  guestStep(dt) {
    this.time += dt;
    this.excite = Math.max(0, this.excite - dt * 0.5);
    const ball = this.ball;
    if (ball.owner) this.ballHoldPos(ball.owner, ball.pos);
    ball.sync();
    for (const a of this.athletes) { this.computeIK(a); a.model.animate(a, dt, this.time); }
    if (this.ref) { this.refT += dt; this.refStep(dt); }
  }

  dispose() {
    this.scene.remove(this.ball.mesh, this.ball.shadow);
    if (this.ref) this.scene.remove(this.ref.model.root, this.ref.model.decals);
    for (const a of this.athletes) this.scene.remove(a.model.root, a.model.decals);
  }
}
