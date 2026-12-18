// Court Kings 3D game server (Deno).
// Serves the game files and runs room-based 1v1 matchmaking over WebSockets.
//   deno run --allow-net --allow-read server.ts [port]
// Each room holds exactly two players. The room creator (host) simulates the match;
// the server relays inputs and snapshots between the two players of each room only.
// Private rooms are parties: a friend who joins appears in the host's lobby, and the
// host starts the match when ready. Quick Match rooms start straight away.

const ROOT = new URL('.', import.meta.url);
const PORT = Number(Deno.args[0] || 8080);

type Client = { ws: WebSocket; id: number; profile: unknown; room: Room | null; queued: boolean };
type Room = { code: string; host: Client; guest: Client | null; isPrivate: boolean; created: number };

const rooms = new Map<string, Room>();
let waiting: Client | null = null;
let nextId = 1;

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function makeCode(): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

function send(c: Client | null, msg: unknown) {
  if (c && c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg));
}

function startRoom(room: Room) {
  const { host, guest } = room;
  if (!guest) return;
  send(host, { t: 'start', role: 'host', code: room.code, opp: guest.profile });
  send(guest, { t: 'start', role: 'guest', code: room.code, opp: host.profile });
  console.log(`room ${room.code} started (${rooms.size} rooms open)`);
}

function partyUpdate(room: Room) {
  const members = [room.host.profile, room.guest ? room.guest.profile : null];
  send(room.host, { t: 'party', code: room.code, members, you: 0 });
  if (room.guest) send(room.guest, { t: 'party', code: room.code, members, you: 1 });
}

function leave(c: Client) {
  if (waiting === c) waiting = null;
  c.queued = false;
  const room = c.room;
  if (!room) return;
  c.room = null;
  if (room.isPrivate && room.guest === c) {
    // a guest leaving a party: the host keeps the room open for someone else
    room.guest = null;
    send(room.host, { t: 'opp_left' });
    partyUpdate(room);
    return;
  }
  const other = room.host === c ? room.guest : room.host;
  rooms.delete(room.code);
  if (other) { other.room = null; send(other, { t: 'opp_left', closed: true }); }
}

function onMessage(c: Client, raw: string) {
  if (raw.length > 65536) return;
  let m: Record<string, unknown>;
  try { m = JSON.parse(raw); } catch { return; }
  switch (m.t) {
    case 'hello':
      c.profile = m.profile ?? null;
      send(c, { t: 'welcome', id: c.id, rooms: rooms.size });
      break;
    case 'profile': // changed outfit while in a party
      c.profile = m.profile ?? c.profile;
      if (c.room && c.room.isPrivate) partyUpdate(c.room);
      break;
    case 'begin': { // host starts the party's match
      const room = c.room;
      if (room && room.host === c && room.guest) startRoom(room);
      break;
    }
    case 'quick': {
      leave(c);
      if (waiting && waiting !== c && waiting.ws.readyState === WebSocket.OPEN) {
        const host = waiting; waiting = null; host.queued = false;
        const room: Room = { code: makeCode(), host, guest: c, isPrivate: false, created: Date.now() };
        rooms.set(room.code, room); host.room = room; c.room = room;
        startRoom(room);
      } else { waiting = c; c.queued = true; send(c, { t: 'queued' }); }
      break;
    }
    case 'create': {
      leave(c);
      const room: Room = { code: makeCode(), host: c, guest: null, isPrivate: true, created: Date.now() };
      rooms.set(room.code, room); c.room = room;
      send(c, { t: 'room', code: room.code });
      partyUpdate(room);
      break;
    }
    case 'join': {
      const code = String(m.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) { send(c, { t: 'error', msg: 'No room with that code.' }); break; }
      if (room.guest) { send(c, { t: 'error', msg: 'That room is already full.' }); break; }
      if (room.host === c) { send(c, { t: 'error', msg: 'You created that room.' }); break; }
      leave(c);
      room.guest = c; c.room = room;
      partyUpdate(room);
      break;
    }
    case 'cancel':
    case 'leave':
      leave(c);
      break;
    case 'relay': {
      const room = c.room;
      if (!room || !room.guest) break;
      const other = room.host === c ? room.guest : room.host;
      send(other, { t: 'relay', d: m.d });
      break;
    }
  }
}

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon', md: 'text/plain; charset=utf-8',
};

async function serveFile(path: string): Promise<Response> {
  if (path === '/' || path === '') path = '/index.html';
  if (path.includes('..') || path.includes('\0')) return new Response('Bad path', { status: 400 });
  const allowed = path === '/index.html' || path.startsWith('/js/') || path.startsWith('/css/') || path.startsWith('/vendor/');
  if (!allowed) return new Response('Not found', { status: 404 });
  try {
    const data = await Deno.readFile(new URL('.' + path, ROOT));
    const ext = path.split('.').pop() || '';
    return new Response(data, { headers: { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

Deno.serve({ port: PORT, onListen: ({ port }) => console.log(`Court Kings 3D running at http://localhost:${port}`) }, (req) => {
  const url = new URL(req.url);
  if (url.pathname === '/ws') {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const { socket, response } = Deno.upgradeWebSocket(req);
    const c: Client = { ws: socket, id: nextId++, profile: null, room: null, queued: false };
    socket.onmessage = (e) => { if (typeof e.data === 'string') onMessage(c, e.data); };
    socket.onclose = () => leave(c);
    socket.onerror = () => leave(c);
    return response;
  }
  if (url.pathname === '/status') return Response.json({ rooms: rooms.size, waiting: !!waiting });
  return serveFile(decodeURIComponent(url.pathname));
});

// clean up private rooms nobody joined within 30 minutes
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) if (!r.guest && now - r.created > 30 * 60 * 1000) { rooms.delete(code); r.host.room = null; }
}, 60 * 1000);
