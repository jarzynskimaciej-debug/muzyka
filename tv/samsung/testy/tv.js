// Udawany telewizor Samsung: HTTP + kanały na 8001 (tu: PORT), pliki ekranu i „serwer muzyki”.
const http = require('http'), fs = require('fs'), path = require('path'), { WebSocketServer } = require('ws'), { spawn } = require('child_process');
const PORT = +process.env.PORT || 18001, WWW = PORT + 1, SRC = '/home/claude/muzyka/tv/samsung/';
const st = { power: process.env.POWER || 'on', app: process.env.APP !== '0', running: false, launches: 0, log: [] };
const ch = new Map(); let nr = 1;
const srv = http.createServer((q, r) => {
  const j = (c, o) => { r.writeHead(c, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(o)); };
  const u = q.url.split('?')[0].replace('#', ''); st.log.push(q.method + ' ' + u);
  if (u === '/_') { if (q.method === 'POST') { let b = ''; q.on('data', (x) => b += x); q.on('end', () => { const o = JSON.parse(b || '{}'); if (o.zerwij) { delete o.zerwij; for (const x of wss.clients) x.terminate(); } Object.assign(st, o); j(200, st); }); return; } return j(200, st); }
  if (st.power === 'off') return q.socket.destroy();
  if (st.smieci) { const z = ['HTTP/1.1 200\r\n\r\n', 'HTTP/1.1\r\n\r\n', '\r\n\r\n', 'HTTP/1.1 500 \r\nContent-Length: x\r\n\r\n{', 'HTTP/1.1 200 OK\r\ncontent-length: 3\r\n\r\n{{{']; q.socket.write(z[st.log.length % z.length]); return q.socket.destroy(); }
  if (u === '/api/v2/') return j(200, { device: { type: 'Samsung SmartTV', modelName: 'QE55Q60TAUXXH', model: '20_NIKEL_UHD', name: '[TV] QLED jarzynowy', PowerState: st.power, wifiMac: '44:5c:e9:10:ce:00', developerMode: st.dev || '0', developerIP: st.devip || '0.0.0.0', id: 'uuid:test' }, type: 'Samsung SmartTV', name: '[TV] QLED jarzynowy', version: '2.0.25' });
  const m = u.match(/^\/api\/v2\/applications\/(.+)$/);
  if (m) { if (!st.app || st.bez || m[1] !== 'FBCmuzyka1.Muzyka') return j(404, { code: 404, message: 'Not Found', status: 404 }); if (q.method === 'POST') {
    // st.pytaStart: nieznany telefon uruchamia aplikację → okienko „Smart Device”; człowiek klika „Zezwól” po tylu ms (telewizor trzyma odpowiedź albo od razu mówi 401)
    if (st.pytaStart && !st.zna) { st.okienka = (st.okienka || 0) + 1; if (!st.klik) { st.klik = 1; setTimeout(() => { st.zna = true; }, st.pytaStart); } if (st.od401) return j(401, {}); const t = setInterval(() => { if (st.zna) { clearInterval(t); q.url += '#'; srv.emit('request', q, r); } }, 200); q.socket.on('close', () => clearInterval(t)); return; }
    st.launches++; if (!st.running && process.env.LAUNCH && st.power === 'on') { st.running = true; setTimeout(() => { const p = spawn('sh', ['-c', process.env.LAUNCH], { stdio: 'ignore', detached: true }); p.on('exit', () => { st.running = false; }); }, 800); } return j(200, true); } return j(200, { id: m[1], name: 'Muzyka', running: st.running, version: '1.0.0', visible: st.running }); }
  j(404, { code: 404 });
});
const wss = new WebSocketServer({ server: srv });
wss.on('connection', (s, q) => {
  if (st.power === 'off') return s.terminate();
  const u = new URL(q.url, 'http://x'), name = u.pathname.split('/').pop(), id = 'k' + nr++, c = ch.get(name) || new Map(); ch.set(name, c);
  const info = { id, attributes: { name: u.searchParams.get('name') }, isHost: false, connectTime: Date.now() };
  for (const [, x] of c) x.s.send(JSON.stringify({ event: 'ms.channel.clientConnect', data: info }));
  // Telefon (bez „Origin”): telewizor pyta o pozwolenie. st.zgoda: po ilu ms ktoś kliknie „Zezwól”; 0 = nikt nie klika.
  const obcy = !q.headers.origin; if (obcy) st.pytan = (st.pytan || 0) + 1;
  const wpusc = () => { if (s.readyState !== 1) return; c.set(id, { s, info }); s.send(JSON.stringify({ event: 'ms.channel.connect', data: { id, clients: [...c.values()].map((x) => x.info) } })); };
  if (obcy && st.zgoda != null) { if (st.zgoda) setTimeout(wpusc, st.zgoda); } else wpusc();
  s.on('message', (t) => { let m; try { m = JSON.parse(t); } catch { return; } if (t.length > 65000) st.big = t.length; const p = m.params || {}, o = JSON.stringify({ event: p.event, from: id, data: p.data }); for (const [k, x] of c) if (p.to === 'all' || (p.to === 'broadcast' ? k !== id : [].concat(p.to).includes(k))) x.s.send(o); });
  s.on('close', () => { c.delete(id); for (const [, x] of c) x.s.send(JSON.stringify({ event: 'ms.channel.clientDisconnect', data: info })); });
  st.drop = () => 0;
});
srv.listen(PORT);
const kinds = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png', '.m4a': 'audio/mp4', '.woff2': 'font/woff2' };
http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/ekran.html') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(`<!doctype html><html><head><meta charset="utf-8"><script>window.__BAZA='http://127.0.0.1:${WWW}/s/';window.__STRONA='http://127.0.0.1:${WWW}/w/';window.__RELAY='http://127.0.0.1:${WWW}/r/';window.__KANAL='ws://127.0.0.1:${PORT}';window.__LACZNIK='${process.env.LACZNIK || ''}'||undefined;window.__LOGO='/s/ikona.png';${process.env.BEZKONCA ? "{const A=Audio;window.Audio=function(){const a=new A(),f=a.addEventListener.bind(a);a.addEventListener=(t,g)=>t==='ended'?0:f(t,g);return a}}" : ''}</script></head><body style="margin:0;background:#000"><div id="start"></div><script src="/s/start.js"></script></body></html>`); }
  let f = u === '/w/fale.js' ? '/home/claude/muzyka/fale.js' : u.startsWith('/w/data/t/') ? __dirname + '/pub/fala.f' : u.startsWith('/s/') ? SRC + u.slice(3) : u.startsWith('/fonts/') ? '/home/claude/muzyka' + u : __dirname + '/pub' + u;
  if (u.startsWith('/r/') && !fs.existsSync(f)) { const e = path.extname(f), l = fs.readdirSync(__dirname + '/pub/r').filter((x) => x.endsWith(e)); f = __dirname + '/pub/r/' + l[parseInt(u.slice(4, 10), 16) % l.length]; }
  if (process.env.STARY && u === '/s/aplikacja.js' && !st.byl) { st.byl = true; f = process.env.STARY; }
  if (!fs.existsSync(f) || (st.net === 0 && u.startsWith('/r/'))) { r.writeHead(404); return r.end(); }
  const z = fs.statSync(f).size, h = { 'content-type': kinds[path.extname(f)] || 'application/octet-stream', 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  let d = fs.readFileSync(f); if (u.endsWith('.css')) d = Buffer.from(String(d).replace(/https:\/\/muzyka\.fbcontrol\.pl/g, ''));
  if (m) { const a = +m[1], b = m[2] ? +m[2] : z - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${z}`, 'content-length': b - a + 1 }); return r.end(d.subarray(a, b + 1)); }
  r.writeHead(200, h); r.end(d);
}).listen(WWW);
console.log('telewizor', PORT, WWW);
