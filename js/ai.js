// Bot opponent: writes into athlete.ctrl like a human would press keys.
import * as THREE from '../vendor/three.module.min.js';
import { HOOP, THREE_R, BOUNDS, HALF_X, BASELINE_X, MID_X, isThree, distToHoop, toFrame, pastHalf } from './court.js';
import { BOTS } from './data.js';
import { GRAVITY } from './ball.js';

const randn = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const hd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Bot {
  constructor(match, me, diff, P) {
    this.m = match; this.a = me; this.diff = diff; this.P = P || BOTS[diff];
    me.speedMul = this.P.speed;
    me.bot = true;
    this.pace = 1; this.paceT = 0; this.sizeUpT = 0; this.looseDelay = 0;
    this.think = 0; this.plan = null; this.releaseAt = null;
    this.guardTarget = new THREE.Vector3(); this.reactT = 0;
    this.contestDecided = null; this.lastShotSeen = null;
    this.moveDir = null; this.moveHold = 0;
  }

  update(dt) {
    const { m, a, P } = this;
    const c = a.ctrl, o = m.opponent(a);
    c.mx = 0; c.mz = 0;
    c.pass = false;
    if (m.phase === 'tip' && o) { c.shoot = false; if (a.slot === 1 && !(m.ball.pos.y < 2.2 && m.ball.vel.y <= 0.5)) return; this.tip(dt, o); return; }
    if (m.phase !== 'live' || a.stun > 0 || !o) { c.shoot = false; this.dunkPending = 0; return; }
    if (this.dunkPending > 0) { // second tap of a dunk
      this.dunkPending -= dt;
      this.steer(a.hoop, 0.2);
      if (this.dunkPending <= 0 && a.hasBall) c.jump = true;
      return;
    }
    if (a.action === 'dunk') return;
    this.think -= dt; this.reactT -= dt;
    // people don't sprint everywhere: pick a jog speed now and then, sprint when it matters (see below)
    this.paceT -= dt;
    if (this.paceT <= 0) { this.paceT = 1 + Math.random() * 2; this.jog = 0.62 + Math.random() * 0.25; }
    this.pace = this.jog || 0.8;

    if (a.action === 'shoot' || a.action === 'layup') {
      if (a.shot && !a.shot.released) {
        if (this.releaseAt === null) {
          // aim for the top of the meter (phase 1.0); err is how sloppy the bot's timing is
          const err = P.err * (a.shot.contested ? 1.3 : 1);
          this.releaseAt = Math.max(0.25, Math.min(1.9, 1 + randn() * err));
        }
        c.shoot = a.shot.phase < this.releaseAt;
      } else c.shoot = false;
      return;
    }
    this.releaseAt = null;
    c.shoot = false;

    const b = m.ball, holder = b.owner, pass = b.pass && b.pass.from ? b.pass : null;
    if (!holder || (holder.team !== a.team && hd(a.pos, holder.pos) < 5) || a.hasBall) this.pace = 1;
    // a beat to react when the ball comes loose (shorter for better players)
    if (!holder && !pass) { if (this.wasHeld) this.looseDelay = P.react * (0.5 + Math.random()); this.wasHeld = false; }
    else this.wasHeld = true;
    if (this.looseDelay > 0) { this.looseDelay -= dt; return; }
    if (!a.hasBall) this.hadBall = false;
    if (a.hasBall) {
      if (!this.hadBall) { this.hadBall = true; this.passCD = 0.7 + Math.random() * 0.6; this.holdT = 0; } // just caught it: look first
      if (m.size > 1 && this.tryPass(dt, o)) return;
      this.offense(dt, o);
    } else if (m.size > 1 && holder && holder.team === a.team) this.offBall(dt, holder);
    else if (holder) {
      // guard your own man; help when the ball handler gets loose near the rim
      const man = m.size > 1 ? m.matchup(a) : holder;
      const help = man !== holder && distToHoop(holder.pos.x, holder.pos.z, holder.hoop) < 3.2 && hd(a.pos, holder.pos) < 3.5
        && (m.matchup(holder).stun > 0 || m.matchup(holder).fall > 0 || hd(m.matchup(holder).pos, holder.pos) > 2.2);
      if (man === holder || help) this.defense(dt, holder); else this.guardMan(dt, man, holder);
    } else if (pass && pass.to === a) this.steer(pass.at, 0.3); // step to the pass
    else if (pass && pass.from.team === a.team) this.offBall(dt, pass.to);
    else if (pass) { // a pass between two opponents: stay with your man, jump the lane if it comes close
      const man = m.matchup(a);
      if (hd(a.pos, b.pos) < 1.6 && Math.random() < P.contest) this.steer(b.pos, 0.2); else this.guardMan(dt, man, pass.to);
    } else this.loose(dt, o);
  }

  // 2v2: should the handler give it up? Mostly when the teammate is open, called for it, or is cutting free
  tryPass(dt, o) {
    const { m, a } = this, c = a.ctrl;
    this.passCD = (this.passCD || 0) - dt;
    if (this.passCD > 0 || (a.action !== null && a.action !== 'move') || !a.onGround) return false;
    const mate = m.mates(a)[0];
    if (!mate || mate.stun > 0 || mate.fall > 0 || mate.pos.y > 0.3) return false;
    const mo = m.opponent(mate), mateSpace = mo ? hd(mate.pos, mo.pos) : 9;
    // passing lane: nobody from the other team standing on the line between us
    const ax = a.pos.x, az = a.pos.z, bx = mate.pos.x - ax, bz = mate.pos.z - az, L2 = bx * bx + bz * bz;
    for (const f of m.foes(a)) {
      const t = Math.max(0, Math.min(1, ((f.pos.x - ax) * bx + (f.pos.z - az) * bz) / (L2 || 1)));
      if (Math.hypot(ax + bx * t - f.pos.x, az + bz * t - f.pos.z) < 0.7 && t > 0.1 && t < 0.9) return false;
    }
    const open = mateSpace > 2.0;
    const defDist = o ? hd(a.pos, o.pos) : 9;
    const nearRim = distToHoop(mate.pos.x, mate.pos.z, mate.hoop) < 2.6;
    const clearOut = a.needsClear && isThree(mate.pos.x, mate.pos.z, mate.hoop) && distToHoop(mate.pos.x, mate.pos.z, mate.hoop) > THREE_R + 0.2;
    let rate = 0;
    if (mate.callT > 0 && mateSpace > 1.4) rate += 5;           // teammate (often you) is calling for it
    if (nearRim && open) rate += 3;                            // cutter is free at the rim
    if (defDist < 1.3 && open) rate += 1.3;                    // pressured: swing it
    if (clearOut && open) rate += 2;                           // kick it out past the arc to clear
    if ((this.holdT || 0) > 3 && open) rate += 0.8;
    if (m.shotClock < 3) rate *= 0.3;                          // late clock: just shoot
    if (Math.random() < dt * rate) { c.pass = true; this.passCD = 1.2; this.holdT = 0; return true; }
    return false;
  }

  // 2v2 offense without the ball: space the floor, cut to the rim now and then
  offBall(dt, holder) {
    const { m, a } = this;
    const H = a.hoop, dir = H.x > MID_X ? 1 : -1;
    this.obT = (this.obT || 0) - dt;
    if (!this.obSpot || this.obT <= 0 || (a.needsClear && distToHoop(this.obSpot.x, this.obSpot.z, H) < THREE_R + 0.5)) {
      this.obT = 1.4 + Math.random() * 1.6;
      const side = holder && Math.abs(holder.pos.z) > 0.8 ? -Math.sign(holder.pos.z) : (Math.random() < 0.5 ? -1 : 1);
      const cut = !a.needsClear && Math.random() < 0.28;
      const ang = side * (0.6 + Math.random() * 0.75);
      const r = cut ? 1.6 + Math.random() * 0.6 : THREE_R + 0.5 + Math.random() * 0.6;
      this.obSpot = new THREE.Vector3(H.x - dir * Math.cos(ang) * r, 0, Math.max(-6.6, Math.min(6.6, Math.sin(ang) * r)));
    }
    const t = this.obSpot.clone();
    // don't crowd the ball handler
    if (holder && hd(t, holder.pos) < 3) t.z = Math.max(-6.6, Math.min(6.6, t.z + (t.z >= holder.pos.z ? 2.5 : -2.5)));
    this.steer(t, 0.5);
  }

  // 2v2 defense away from the ball: sit between your man and the rim, shaded toward the ball
  guardMan(dt, man, ball) {
    const { a, P } = this;
    if (!man) return;
    if (this.reactT <= 0) {
      this.reactT = P.react * (0.6 + Math.random() * 0.8);
      const H = man.hoop;
      const toHoop = new THREE.Vector3(H.x - man.pos.x, 0, H.z - man.pos.z); const dh = toHoop.length(); toHoop.normalize();
      this.guardTarget.copy(man.pos).addScaledVector(toHoop, Math.min(1.7, Math.max(0.6, dh - 0.5)));
      if (ball) this.guardTarget.lerp(new THREE.Vector3(ball.pos.x, 0, ball.pos.z), 0.22);
    }
    this.steer(this.guardTarget, 0.6);
  }

  // jump ball: time the jump off the toss (better bots are more precise)
  tip(dt, o) {
    const { m, a, P } = this, c = a.ctrl, b = m.ball;
    if (m.tossAt < 0 || b.owner) return;
    if (this.tipSeen !== m.tossAt) {
      this.tipSeen = m.tossAt; this.tipJumped = false;
      this.tipThr = 3.5 + randn() * P.react * 0.9;
    }
    if (b.pos.y < 2.2 && b.vel.y <= 0.5) { this.loose(dt, o); return; } // nobody got it: go get it
    this.steer(new THREE.Vector3(b.pos.x, 0, b.pos.z), 0.6);
    c.mx *= 0.6; c.mz *= 0.6;
    if (!this.tipJumped && a.onGround && b.vel.y < 0 && b.pos.y < this.tipThr) { c.jump = true; this.tipJumped = true; }
  }

  steer(target, slowRadius = 0.8) {
    const c = this.a.ctrl;
    const dx = target.x - this.a.pos.x, dz = target.z - this.a.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.08) return d;
    const k = (d < slowRadius ? d / slowRadius : 1) * this.pace;
    c.mx = dx / d * k; c.mz = dz / d * k;
    return d;
  }

  offense(dt, o) {
    const { m, a, P } = this, c = a.ctrl;
    const H = a.hoop, dir = H.x > MID_X ? 1 : -1; // dir: which way is "toward my basket" along x
    const dHoop = distToHoop(a.pos.x, a.pos.z, H);
    const toHoop = new THREE.Vector3(H.x - a.pos.x, 0, H.z - a.pos.z).normalize();
    const toDef = new THREE.Vector3(o.pos.x - a.pos.x, 0, o.pos.z - a.pos.z);
    const defDist = toDef.length(); toDef.normalize();
    const defInFront = toDef.dot(toHoop) > 0.25 && o.stun <= 0;
    const open = o.stun > 0 || !defInFront || defDist > 1.9;
    this.holdT = (this.holdT || 0) + dt;
    const impatient = this.holdT > 5;

    if (a.needsClear) {
      const away = new THREE.Vector3(a.pos.x - H.x, 0, a.pos.z - H.z);
      if (away.lengthSq() < 0.01) away.set(-dir, 0, 0);
      away.normalize();
      if (away.x * dir > -0.2) away.set(-0.6 * dir, 0, Math.sign(a.pos.z || 1) * 0.8).normalize();
      const t = H.clone().addScaledVector(away, THREE_R + 0.9);
      t.z = Math.max(-6.3, Math.min(6.3, t.z));
      this.steer(t, 0.3);
      return;
    }

    // sometimes stand and size the defender up for a moment before attacking
    if (this.sizeUpT > 0) {
      this.sizeUpT -= dt;
      if (defDist < 1.1 || m.shotClock < 4) this.sizeUpT = 0;
      else { c.mx = c.mz = 0; return; }
    }
    if (!this.plan || this.think <= 0) {
      this.think = 0.6 + Math.random() * 0.8;
      if (defInFront && defDist < 3 && m.shotClock > 6 && Math.random() < 0.18) { this.sizeUpT = 0.5 + Math.random() * 0.8; }
      const r = Math.random();
      const ang = (Math.random() - 0.5) * 2.2;
      if (r < 0.4 || (o.stun > 0) || dHoop > 11) this.plan = { type: 'drive' };
      else if (r < 0.7) this.plan = { type: 'spot', t: new THREE.Vector3(H.x - dir * Math.cos(ang) * 4.6, 0, Math.sin(ang) * 4.6) };
      else this.plan = { type: 'spot', t: new THREE.Vector3(H.x - dir * Math.cos(ang) * (THREE_R + 0.7), 0, Math.sin(ang) * (THREE_R + 0.7)) };
    }

    // shooting decision
    const losing = m.score[a.team] < m.score[o.team];
    const hurry = (!m.overtime && m.timeLeft < 3.5 && m.mode !== 'practice') || (m.shotClock < 2.5 && m.mode !== 'practice');
    let shoot = false;
    // attack the rim: dunk on a drive when there's room
    if (a.onGround && dHoop < 3.0 && dHoop > 1.2 && toFrame(a.pos.x, H) < HOOP.x - 0.3 && (open || this.diff === 'hard') && !this.triedDunk) {
      this.triedDunk = true;
      if (Math.random() < (this.diff === 'easy' ? 0.35 : 0.7)) { c.jump = true; this.dunkPending = 0.16; return; }
    }
    if (dHoop > 3.5) this.triedDunk = false;
    if (dHoop < 1.9) shoot = true;
    else if (m.shotClock < 2.5 && m.mode !== 'practice' && dHoop < 12) shoot = true;
    else if (hurry && (losing || m.score[a.team] === m.score[o.team])) shoot = true;
    else if (this.plan.type === 'spot' && hd(a.pos, this.plan.t) < 0.9 && (open || Math.random() < dt * 0.8)) shoot = Math.random() < dt * 6;
    else if (open && dHoop < 7.6 && Math.random() < dt * (this.diff === 'hard' ? 1.8 : 1.1)) shoot = true;
    else if (impatient && dHoop < 8 && Math.random() < dt * 1.5) shoot = true;
    if (pastHalf(a.pos.x, H)) shoot = false; // can't shoot from past half court
    if (shoot && a.onGround) { c.shoot = true; this.holdT = 0; return; }

    // movement
    let target = this.plan.type === 'drive' ? new THREE.Vector3(H.x - dir * 0.9, 0, H.z + (a.pos.z > 0 ? 0.4 : -0.4)) : this.plan.t;
    if (this.moveHold > 0 && this.moveDir) {
      this.moveHold -= dt; c.mx = this.moveDir.x; c.mz = this.moveDir.z;
    } else this.steer(target, 0.5);
    // stay away from the lines
    if (Math.abs(a.pos.z) > 6.7) c.mz = -Math.sign(a.pos.z);
    const fx = toFrame(a.pos.x, H);
    if (!m.full && fx < HALF_X + 0.9) c.mx = dir;
    if (fx > BASELINE_X - 0.9) c.mx = -dir;

    // defender reaching in? hit a move and make them pay (better bots react faster)
    if (o.action === 'slap' && o.actionT < 0.12 && defDist < 2.0 && a.moveCD <= 0 && (a.action === null || a.action === 'move')
        && Math.random() < (this.diff === 'hard' ? 0.5 : this.diff === 'medium' ? 0.3 : 0.1)) {
      const perp = new THREE.Vector3(-toHoop.z, 0, toHoop.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      c.mx = perp.x; c.mz = perp.z; c.dribble = true; this.moveDir = perp; this.moveHold = 0.3;
      return;
    }

    // dribble move to beat a close defender
    if (defInFront && defDist < 1.8 && a.moveCD <= 0 && a.action === null && Math.random() < dt * P.moveRate * 2) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const perp = new THREE.Vector3(-toHoop.z * side, 0, toHoop.x * side);
      const pick = Math.random();
      if (pick < 0.55) this.moveDir = perp.clone().addScaledVector(toHoop, 0.35).normalize();   // crossover / directional
      else if (pick < 0.75) this.moveDir = toHoop.clone().multiplyScalar(-1);                  // step back
      else this.moveDir = null;                                                              // crossover in place
      if (this.moveDir) { c.mx = this.moveDir.x; c.mz = this.moveDir.z; this.moveHold = 0.35; } else { c.mx = 0; c.mz = 0; }
      c.dribble = true;
      if (pick >= 0.55 && pick < 0.75) { this.plan = { type: 'spot', t: a.pos.clone().addScaledVector(toHoop, -1.6) }; this.think = 0.7; }
    } else if (a.action === 'move' && this.diff !== 'easy' && a.move.t > a.move.dur * 0.6 && defDist < 2.0 && a.combo < (this.diff === 'hard' ? 5 : 3)
               && Math.random() < dt * P.moveRate * (this.diff === 'hard' ? 6 : 3.5)) {
      // chain a different move: cross back the other way, go between the legs, or burst
      const r = Math.random();
      const back = toHoop.clone().multiplyScalar(-1);
      const perp = new THREE.Vector3(-toHoop.z, 0, toHoop.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      let d;
      if (a.move.type === 'crossover' || a.move.type === 'quickcross') d = r < 0.5 ? back : perp.clone().addScaledVector(toHoop, 0.5).normalize();
      else if (a.move.type === 'directional') d = r < 0.5 ? perp : back;
      else d = r < 0.6 ? perp : perp.clone().addScaledVector(toHoop, 0.5).normalize();
      c.mx = d.x; c.mz = d.z; c.dribble = true; this.moveDir = d; this.moveHold = 0.3;
    }

    // ball handler slap to clear a defender who is crowding
    if (this.diff !== 'easy' && defDist < 1.1 && defInFront && a.slapCD <= 0 && Math.random() < dt * P.stealRate * 0.25) c.slap = true;
  }

  defense(dt, o) {
    const { m, a, P } = this, c = a.ctrl;
    // guard position between handler and hoop, refreshed after a reaction delay
    if (this.reactT <= 0) {
      this.reactT = P.react * (0.6 + Math.random() * 0.8);
      const toHoop = new THREE.Vector3(o.hoop.x - o.pos.x, 0, o.hoop.z - o.pos.z);
      const dh = toHoop.length(); toHoop.normalize();
      const sag = o.needsClear ? 1.0 : 0;
      // smart defenders give a step of space against a handler who's chaining moves
      const respect = o.combo >= 2 && o.chainT > 0 ? (this.diff === 'hard' ? 0.6 : this.diff === 'medium' ? 0.35 : 0) : 0;
      const g = Math.min(P.guard + sag + respect + (dh > 8 ? 0.8 : 0), Math.max(0.6, dh - 0.4));
      this.guardTarget.copy(o.pos).addScaledVector(toHoop, g);
      // lead the handler a little
      this.guardTarget.x += o.vel.x * 0.15; this.guardTarget.z += o.vel.z * 0.15;
    }
    this.steer(this.guardTarget, 0.6);
    const d = hd(a.pos, o.pos);

    // meet a dunker at the rim
    if (o.action === 'dunk' && d < 2.6 && a.onGround) {
      if (this.lastDunkSeen !== o.dunk) { this.lastDunkSeen = o.dunk; if (Math.random() < P.contest * 0.6) c.jump = true; }
      this.steer(o.hoop, 0.3);
      return;
    }
    // contest shots
    const shooting = (o.action === 'shoot' || o.action === 'layup') && o.shot && !o.shot.released;
    if (shooting) {
      if (this.lastShotSeen !== o.shot) { this.lastShotSeen = o.shot; this.contestDecided = Math.random() < P.contest * 0.8; this.contestDelay = P.react * 0.5 + 0.1; }
      this.steer(o.pos, 0.3);
      this.contestDelay -= dt;
      if (this.contestDecided && this.contestDelay <= 0 && d < 2.2 && a.onGround) { c.jump = true; this.contestDecided = false; }
      return;
    }

    // steal attempts: only when the ball is actually reachable
    if (a.slapCD <= 0 && d < 1.3 && o.stun <= 0) {
      const bp = m.ballHoldPos(o);
      const reach = Math.hypot(bp.x - a.pos.x, bp.z - a.pos.z);
      // better bots reach at the ball side
      const cf = Math.cos(o.facing), sf = Math.sin(o.facing);
      const bl = (bp.x - o.pos.x) * cf - (bp.z - o.pos.z) * sf, dl = (a.pos.x - o.pos.x) * cf - (a.pos.z - o.pos.z) * sf;
      const ballSide = Math.sign(bl) === Math.sign(dl) || Math.abs(dl) < 0.25 || o.looseT > 0;
      const smart = this.diff === 'easy' ? true : reach < 1.0 && (ballSide || this.diff === 'medium' && Math.random() < 0.3);
      const shielded = o.action === 'move' && (this.diff !== 'easy' || (o.move && o.move.shield));
      if (smart && !shielded && Math.random() < dt * P.stealRate) c.slap = true;
    }
  }

  loose(dt, o) {
    const { m, a } = this, c = a.ctrl;
    const b = m.ball;
    // predict where the ball comes down to ~1.6 m
    let t = 0;
    if (b.pos.y > 1.6 || b.vel.y > 0) {
      const A = 0.5 * GRAVITY, B = b.vel.y, C = b.pos.y - 1.6;
      const disc = B * B - 4 * A * C;
      if (disc > 0) t = Math.max(0, (-B - Math.sqrt(disc)) / (2 * A));
    }
    t = Math.min(t, 1.2);
    const tgt = new THREE.Vector3(b.pos.x + b.vel.x * t, 0, b.pos.z + b.vel.z * t);
    tgt.x = Math.max(BOUNDS.x0, Math.min(BOUNDS.x1, tgt.x)); tgt.z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, tgt.z));
    // when a shot is in the air, crash toward the rim area first
    if (b.shot && !b.shot.touched) { const SH = b.shot.shooter.hoop; tgt.set(SH.x - Math.sign(SH.x - MID_X) * 1.3, 0, a.pos.z > 0 ? 0.6 : -0.6); }
    this.steer(tgt, 0.25);
    const dh = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
    if (dh < 1.0 && b.pos.y > 2.25 && b.pos.y < 3.4 && b.vel.y < 1 && a.onGround && (!b.shot || b.shot.touched)) c.jump = true;
  }
}
