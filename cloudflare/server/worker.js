// Court Kings 3D on Cloudflare Workers.
// The site (courtkings.pages.dev) forwards /ws here; it goes to one
// Durable Object, "Lobby", which runs the same room logic as server.ts: each room holds
// two players, the host simulates the match and the server relays messages between them.
import { DurableObject } from 'cloudflare:workers';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws' || url.pathname === '/status') return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(req);
    return new Response('Not found', { status: 404 });
  },
};

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const OPEN = 1;

export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new Map(); // code -> { code, host, guest, isPrivate, created }
    this.waiting = null;
    this.nextId = 1;
  }

  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/status') return Response.json({ rooms: this.rooms.size, waiting: !!this.waiting });
    if (req.headers.get('upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const c = { ws, id: this.nextId++, profile: null, room: null, queued: false };
    ws.addEventListener('message', e => { if (typeof e.data === 'string') this.onMessage(c, e.data); });
    ws.addEventListener('close', () => this.leave(c));
    ws.addEventListener('error', () => this.leave(c));
    return new Response(null, { status: 101, webSocket: client });
  }

  makeCode() {
    for (;;) {
      let s = '';
      for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(s)) return s;
    }
  }

  send(c, msg) {
    if (c && c.ws.readyState === OPEN) { try { c.ws.send(JSON.stringify(msg)); } catch (e) { /* closed */ } }
  }

  startRoom(room) {
    const { host, guest } = room;
    if (!guest) return;
    this.send(host, { t: 'start', role: 'host', code: room.code, opp: guest.profile });
    this.send(guest, { t: 'start', role: 'guest', code: room.code, opp: host.profile });
  }

  partyUpdate(room) {
    const members = [room.host.profile, room.guest ? room.guest.profile : null];
    this.send(room.host, { t: 'party', code: room.code, members, you: 0 });
    if (room.guest) this.send(room.guest, { t: 'party', code: room.code, members, you: 1 });
  }

  cleanup() {
    // private rooms nobody joined within 30 minutes, and rooms whose host is gone
    const now = Date.now();
    for (const [code, r] of this.rooms) {
      if ((!r.guest && now - r.created > 30 * 60 * 1000) || r.host.ws.readyState !== OPEN) { this.rooms.delete(code); r.host.room = null; }
    }
  }

  leave(c) {
    if (this.waiting === c) this.waiting = null;
    c.queued = false;
    const room = c.room;
    if (!room) return;
    c.room = null;
    if (room.isPrivate && room.guest === c) {
      // a guest leaving a party: the host keeps the room open for someone else
      room.guest = null;
      this.send(room.host, { t: 'opp_left' });
      this.partyUpdate(room);
      return;
    }
    const other = room.host === c ? room.guest : room.host;
    this.rooms.delete(room.code);
    if (other) { other.room = null; this.send(other, { t: 'opp_left', closed: true }); }
  }

  onMessage(c, raw) {
    if (raw.length > 65536) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case 'hello':
        c.profile = m.profile ?? null;
        this.send(c, { t: 'welcome', id: c.id, rooms: this.rooms.size });
        break;
      case 'profile':
        c.profile = m.profile ?? c.profile;
        if (c.room && c.room.isPrivate) this.partyUpdate(c.room);
        break;
      case 'begin': {
        const room = c.room;
        if (room && room.host === c && room.guest) this.startRoom(room);
        break;
      }
      case 'quick': {
        this.leave(c);
        const w = this.waiting;
        if (w && w !== c && w.ws.readyState === OPEN) {
          this.waiting = null; w.queued = false;
          const room = { code: this.makeCode(), host: w, guest: c, isPrivate: false, created: Date.now() };
          this.rooms.set(room.code, room); w.room = room; c.room = room;
          this.startRoom(room);
        } else { this.waiting = c; c.queued = true; this.send(c, { t: 'queued' }); }
        break;
      }
      case 'create': {
        this.leave(c);
        this.cleanup();
        const room = { code: this.makeCode(), host: c, guest: null, isPrivate: true, created: Date.now() };
        this.rooms.set(room.code, room); c.room = room;
        this.send(c, { t: 'room', code: room.code });
        this.partyUpdate(room);
        break;
      }
      case 'join': {
        const code = String(m.code || '').toUpperCase().trim();
        const room = this.rooms.get(code);
        if (!room) { this.send(c, { t: 'error', msg: 'No room with that code.' }); break; }
        if (room.guest) { this.send(c, { t: 'error', msg: 'That room is already full.' }); break; }
        if (room.host === c) { this.send(c, { t: 'error', msg: 'You created that room.' }); break; }
        this.leave(c);
        room.guest = c; c.room = room;
        this.partyUpdate(room);
        break;
      }
      case 'cancel':
      case 'leave':
        this.leave(c);
        break;
      case 'relay': {
        const room = c.room;
        if (!room || !room.guest) break;
        this.send(room.host === c ? room.guest : room.host, { t: 'relay', d: m.d });
        break;
      }
    }
  }
}
