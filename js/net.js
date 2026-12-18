// WebSocket client for the room server (server.ts).
export class Net {
  constructor() { this.ws = null; this.handlers = {}; this.open = false; }

  url() {
    // Opened as a downloaded file or from GitHub Pages (no party server there):
    // use the online party server.
    if (location.protocol === 'file:' || location.hostname.endsWith('github.io')) return 'wss://courtkings.pages.dev/ws';
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws`;
  }

  connect() {
    if (this.ws && this.open) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url()); } catch (e) { reject(e); return; }
      this.ws = ws;
      const timer = setTimeout(() => { reject(new Error('timeout')); try { ws.close(); } catch (e) {} }, 6000);
      ws.onopen = () => { clearTimeout(timer); this.open = true; resolve(); };
      ws.onerror = () => { clearTimeout(timer); if (!this.open) reject(new Error('Could not reach the game server')); };
      ws.onclose = () => { const was = this.open; this.open = false; this.ws = null; if (was) this.fire('closed', {}); };
      ws.onmessage = ev => {
        let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        this.fire(msg.t, msg);
      };
    });
  }

  on(type, fn) { this.handlers[type] = fn; }
  fire(type, msg) { const h = this.handlers[type]; if (h) h(msg); }
  send(obj) { if (this.ws && this.open) this.ws.send(JSON.stringify(obj)); }
  relay(d) { this.send({ t: 'relay', d }); }
  close() { if (this.ws) { try { this.ws.close(); } catch (e) {} } this.ws = null; this.open = false; }
}
