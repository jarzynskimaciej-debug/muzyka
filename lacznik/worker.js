// Muzyka: łącznik urządzeń (Cloudflare Worker „muzyka-lacznik”, plan darmowy).
// Laptop, telefon i reszta urządzeń z tą samą biblioteką spotykają się tu w jednym „pokoju” i podają sobie, co gra.
// Nazwa pokoju wynika z klucza biblioteki, a wiadomości są nim zaszyfrowane, więc serwer nie wie ani kto, ani co gra. Niczego nie zapisuje.
import { DurableObject } from 'cloudflare:workers';

// Telewizor nie jest stroną z internetu, więc przedstawia się inaczej („null”, „file://”).
const OK = (o) => !o || !/^https?:/.test(o) || o === 'https://muzyka.fbcontrol.pl' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
const MAX = 65536, LUDZI = 24;

export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/p\/([\w-]{43})$/);
    if (!m) return new Response('Muzyka: łącznik urządzeń', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (!OK(req.headers.get('origin'))) return new Response('nie stąd', { status: 403 });
    if (req.headers.get('upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
    return env.POKOJ.get(env.POKOJ.idFromName(m[1])).fetch(req);
  },
};

export class Pokoj extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('?', '!'));   // sprawdzanie łącza bez budzenia serwera
  }
  async fetch() {
    const l = this.ctx.getWebSockets();
    if (l.length >= LUDZI) return new Response('pełno', { status: 429 });
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    return new Response(null, { status: 101, webSocket: a });
  }
  webSocketMessage(ws, m) {
    if (typeof m !== 'string' || m.length > MAX) return void ws.close(1009, 'za duże');
    for (const w of this.ctx.getWebSockets()) if (w !== ws) try { w.send(m); } catch {}
  }
  webSocketClose(ws, code) {
    for (const w of this.ctx.getWebSockets()) if (w !== ws) try { w.send('-'); } catch {}      // ktoś wyszedł
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {}
  }
  webSocketError(ws) { try { ws.close(1011); } catch {} }
}
