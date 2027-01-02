// Moje urządzenia widzą, co gra na pozostałych (jak „Gra na: Komputer” w Spotify). Laptop gra, a telefon po otwarciu pokazuje ten sam
// utwór i może go zatrzymać, przewinąć, zmienić albo przejąć do siebie. Działa przez internet, nie tylko w tym samym Wi-Fi.
// Urządzenia spotykają się na serwerze (lacznik/worker.js). Nazwa pokoju i szyfr wynikają z klucza biblioteki, więc serwer widzi tylko
// zaszyfrowane napisy, a wejść może tylko ktoś z tym samym hasłem. Muzyka tędy nie idzie, tylko „co gra” i naciśnięcia przycisków.
// Dla app.js drugie urządzenie wygląda jak telewizor: ten sam zestaw pól i funkcji co w tv.js i razem.js.
import * as K from './crypto.js?v=1.9.5';

const te = new TextEncoder(), td = new TextDecoder();
const SERWER = 'wss://muzyka-lacznik.jarzynskimaciej.workers.dev/p/';
const CISZA = 5000, KONIEC = 14000;      // tyle bez odpowiedzi: „Szukam”, a potem odpuszczamy
const PAMIEC = 30 * 60e3;                // tyle po pauzie urządzenie jeszcze odpowiada, że grało

// app: { key() → bajty, dev, name(), person() → imię albo '', now() → { q, o, qi, ctx, sh, rep, id, play, time, dur, tv }, busy() → gram sam, on() → włączone, hidden(dev),
//        onJoin(host), onLeave(host, powód), onState(s), onChange(), onTime(), run(polecenie, kto), onAlien(dev), onNear() }
export function createZdalnie(app, serwer = SERWER) {
  const zd = {
    host: null, visible: true,
    on: false, playing: false, loading: false, idle: true, name: '', tv: null, duration: 0, volume: 1, muted: false, canVolume: false, linking: false, base: 0, baseAt: 0,
    get time() { return zd.now(); }, get at() { return Date.now(); },
  };
  const me = app.dev + '.' + K.toB64u(K.rand(6)), token = K.toB64u(K.rand(9)), done = new Set();
  const near = new Map();              // kto teraz co gra: i → { m, at }
  let ws = null, keys = null, tries = 0, retry = 0, pingAt = 0, pongAt = 0, hiddenAt = 0;
  let active = 0, wasPlaying = false, sent = '', sentTime = 0, sentAt = 0, telling = 0;      // jako grający
  let asked = 0, heard = 0, polled = 0;                                                       // jako pilot

  // -------------------------------------------------------------- szyfrowanie
  async function secrets() {
    if (keys) return keys;
    const raw = await app.key(); if (!raw) return null;
    const sub = (t) => K.sha256(K.concat(te.encode(t + '|'), raw));
    const room = K.toB64u(await sub('pokoj')), k = await sub('tresc');
    return (keys = { room, tv: { r: room, k: K.toB64u(k) }, aes: await crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']) });
  }
  zd.forTv = async () => (await secrets() || {}).tv || null;      // własna aplikacja na telewizorze też wchodzi do pokoju i sama mówi, co gra
  let out = Promise.resolve(), inn = Promise.resolve();
  const say = (o) => { out = out.then(async () => {
    if (!ws || ws.readyState !== 1 || !keys) return;
    const iv = K.rand(12), s = K.toB64u(K.concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.aes, te.encode(JSON.stringify({ ...o, i: me, n: app.name(), p: app.person() }))))));
    if (s.length < 60000 && ws && ws.readyState === 1) ws.send(s);
  }).catch((e) => console.warn('zdalnie', e)); return out; };

  // -------------------------------------------------------------- łącze
  const mineNow = () => (zd.on ? null : app.now());
  const want = () => app.on() && navigator.onLine !== false && (zd.visible || wasPlaying || Date.now() - hiddenAt < 60000);
  async function connect() {
    clearTimeout(retry); retry = 0;
    if (ws || !want()) return;
    const s = await secrets(); if (!s || ws || !want()) return;
    const w = ws = new WebSocket(serwer + s.room);
    pingAt = 0;
    w.onopen = () => { tries = 0; pongAt = Date.now(); say({ t: 'hej' }); sent = ''; tell(); if (zd.on) ask(); };
    w.onmessage = ({ data }) => { pongAt = Date.now(); if (data === '!') { pingAt = 0; return; } if (data === '-') return left(); inn = inn.then(() => got(data)).catch((e) => console.warn('zdalnie', e)); };
    w.onclose = w.onerror = () => drop(w);
  }
  function drop(w) {
    if (ws !== w || !w) return;
    near.clear(); app.onNear();
    ws = null; w.onopen = w.onmessage = w.onclose = w.onerror = null;
    try { w.close(); } catch {}
    clearTimeout(retry); retry = setTimeout(connect, Math.min(30000, 700 * 2 ** tries++));
  }
  // Serwer mówi, że ktoś się rozłączył: gdy to ten, kto gra, nie ma na co czekać.
  const left = () => { clearTimeout(left.t); left.t = setTimeout(() => { near.clear(); say({ t: 'hej' }); setTimeout(app.onNear, 2500); }, 400); if (zd.on && zd.visible) { ask(); asked = Math.min(asked, Date.now() - KONIEC + 8000); } };
  const ping = () => { if (ws && ws.readyState === 1 && !pingAt) { pingAt = Date.now(); ws.send('?'); } };
  zd.start = () => { connect(); };
  zd.setVisible = (v) => {
    if (v === zd.visible) return;
    zd.visible = v;
    if (!v) { hiddenAt = Date.now(); return; }
    tries = 0; clearTimeout(retry);
    // po dłuższej przerwie pilot od wstrzymanej muzyki nie ma sensu: telefon wraca do siebie
    if (zd.on && !zd.playing && Date.now() - hiddenAt > 600e3) zd.leave('cicho');
    if (ws && ws.readyState === 1) { ping(); say({ t: 'hej' }); if (zd.on) ask(); } else { const w = ws; if (w && w.readyState > 1) drop(w); connect(); }
  };
  zd.toggleSetting = () => { if (app.on()) { tries = 0; connect(); } else { say({ t: 'pa' }); zd.leave('cicho'); const w = ws; setTimeout(() => { if (!app.on()) drop(w); }, 150); } };
  zd.reset = () => {      // wylogowanie
    const w = ws; say({ t: 'pa' }); zd.leave('cicho'); clearTimeout(retry); retry = 0; active = 0; wasPlaying = false;
    return out.then(() => { keys = null; if (ws === w) ws = null; if (w) { w.onopen = w.onmessage = w.onclose = w.onerror = null; w.close(); } }).catch(() => {});
  };
  // Opis pozostałych moich urządzeń (wersje, błędy, dziennik aplikacji, stan ekranu na telewizorze). Używany tylko przy szukaniu błędów.
  let opisy = null;
  zd.opisy = async (ms = 3000) => { opisy = []; connect(); for (let i = 0; i < 40 && !(ws && ws.readyState === 1); i++) await new Promise((r) => setTimeout(r, 100)); await say({ t: 'opis' }); await new Promise((r) => setTimeout(r, ms)); const w = opisy; opisy = null; return w; };
  zd.zapytaj = () => { connect(); say({ t: 'hej' }); };      // „kto teraz gra?”
  zd.link = () => (ws ? ws.readyState : -1);

  // -------------------------------------------------------------- to urządzenie gra: mówi pozostałym co i w którym miejscu
  zd.changed = () => {
    const s = mineNow(); if (!s || !app.mine()) return;
    if (s.play && !wasPlaying) { wasPlaying = true; connect(); }
    if (s.play) active = Date.now(); else wasPlaying = false;
    if (active && !telling) telling = setTimeout(tell, 90);
  };
  function tell(force) {
    clearTimeout(telling); telling = 0;
    const s = mineNow();
    if (!s || !s.id || !app.mine() || !(s.play || Date.now() - active < PAMIEC)) return;
    const sign = [s.id, s.play, s.qi, s.sh, s.rep, s.tv, s.q.join()].join('|'), should = sentTime + (s.play ? (Date.now() - sentAt) / 1000 : 0);
    if (force !== true && sign === sent && Math.abs(should - s.time) < 1.2) return;
    sent = sign; sentTime = s.time; sentAt = Date.now();
    if (s.o.join() === s.q.join()) s.o = 0;
    say({ t: 'stan', s, k: token });
  }

  // -------------------------------------------------------------- wiadomości
  async function got(d) {
    if (!keys) return;
    let m; try { const u = K.fromB64(d); m = JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, keys.aes, u.slice(12)))); } catch { return; }
    if (!m || m.i === me || typeof m.i !== 'string') return;
    const dev = m.i.split('.')[0];
    if (m.t === 'obcy' && m.do === app.dev) { app.onAlien(dev, true); if (zd.host && zd.host.i === m.i) zd.leave('cicho'); return; }
    if (app.hidden(dev)) return;
    if (m.p && app.person() && m.p !== app.person()) return;       // to samo hasło, ale urządzenie innej osoby
    if (m.t === 'opis') { say({ t: 'opisy', do: m.i, o: app.opis() }); return; }
    if ((m.t === 'opisy' || m.t === 'tvo') && m.do === me) { if (opisy) opisy.push({ n: m.n, o: m.o || m.d }); return; }
    if (m.t === 'hej') tell(true);
    else if (m.t === 'slucham' && m.do === me) { if (!active) active = Date.now(); tell(true); }
    else if (m.t === 'stan') state(m, dev);
    else if (m.t === 'pa') { near.delete(m.i); app.onNear(); if (zd.host && zd.host.i === m.i) zd.leave('koniec'); }
    else if (m.t === 'zrob' && m.do === me && m.k === token && !done.has(m.nr) && !zd.on) {
      done.add(m.nr); active = Date.now();
      app.run(m, { name: String(m.n || '') });
      setTimeout(() => tell(true), 250); setTimeout(() => tell(), 1500);
    }
  }
  function state(m, dev) {
    const s = m.s; if (!s || !Array.isArray(s.q)) return;
    if (!s.o) s.o = s.q;
    near.set(m.i, { m, at: Date.now() }); app.onNear();
    const same = zd.host && zd.host.i === m.i;
    if (!same) {
      // Telewizor mówi sam za siebie, więc ma pierwszeństwo przed laptopem, który nim tylko steruje.
      const samTv = zd.on && zd.tv && s.kind === 'tv';
      if (!s.play || app.busy() || (zd.on && zd.playing && !zd.linking && !samTv)) return;
      if (!zd.on && !zd.visible) return;
      if (!zd.on && s.tv && [...near.values()].some((x) => x.m.s.kind === 'tv' && x.m.s.play)) return;
    }
    follow(m, dev);
  }
  function follow(m, dev) {
    const s = m.s, same = zd.host && zd.host.i === m.i;
    heard = Date.now(); asked = 0;
    const name = String(m.n || 'Inne urządzenie').slice(0, 40);
    Object.assign(zd, { on: true, name, tv: s.tv || null, playing: !!s.play, duration: s.dur || 0, loading: false, idle: !s.id, linking: false, base: s.time || 0, baseAt: Date.now() });
    const was = zd.host;
    zd.host = { i: m.i, dev, name, k: m.k, kind: s.kind || '' };
    if (!was) app.onJoin(zd.host, s); else if (!same) app.onSwitch(zd.host);
    app.onState(s);
  }

  // -------------------------------------------------------------- pilot
  const ask = zd.again = () => { if (!zd.host) return; polled = Date.now(); if (!asked) asked = Date.now(); say({ t: 'slucham', do: zd.host.i }); };
  zd.leave = (why = 'sam') => {
    const c = zd.host; if (!c) return;
    if (why === 'zerwane' || why === 'koniec') near.delete(c.i);
    zd.host = null; asked = 0;
    Object.assign(zd, { on: false, playing: false, loading: false, idle: true, linking: false, name: '', tv: null });
    app.onLeave(c, why);
  };
  // „Synchronizuj”: kto teraz gra albo niedawno grał. Najpierw grające, telewizor przed resztą, potem najświeższe.
  zd.others = () => [...near.values()].filter((x) => !app.hidden(x.m.i.split('.')[0])).sort((a, b) => (b.m.s.play - a.m.s.play) || ((b.m.s.kind === 'tv') - (a.m.s.kind === 'tv')) || b.at - a.at);
  zd.szukaj = async (ms = 4000) => {
    const od = Date.now(); let pytano = 0; tries = 0; connect();
    while (Date.now() - od < ms) {
      if (ws && ws.readyState === 1 && !pytano) { pytano = Date.now(); near.clear(); say({ t: 'hej' }); }
      if (pytano && Date.now() - pytano > 700 && zd.others().some((x) => x.m.s.play)) break;
      if (pytano && Date.now() - pytano > 1800 && near.size) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return zd.others()[0] || null;
  };
  zd.wejdz = (x) => { const s = x.m.s; if (s.play) s.time = Math.min((s.time || 0) + (Date.now() - x.at) / 1000, s.dur || 1e9); follow(x.m, x.m.i.split('.')[0]); ask(); };
  zd.alien = () => { const c = zd.host; if (!c) return; say({ t: 'obcy', do: c.dev }); app.onAlien(c.dev, true); zd.leave('cicho'); };
  const cmd = (c, o = {}) => { if (zd.host) { say({ t: 'zrob', do: zd.host.i, k: zd.host.k, nr: K.toB64u(K.rand(9)), c, ...o }); if (!asked) asked = Date.now(); } return Promise.resolve(true); };
  const snap = () => { const s = app.now(); return { q: s.q, o: s.o, qi: s.qi, ctx: s.ctx, sh: s.sh, rep: s.rep }; };
  zd.now = () => (zd.playing ? Math.min(zd.base + Math.max(0, (Date.now() - zd.baseAt) / 1000), zd.duration || 1e9) : zd.base);
  zd.hasMedia = () => zd.on && !zd.idle;
  zd.play = (v = true) => { zd.base = zd.now(); zd.baseAt = Date.now(); zd.playing = v; cmd('graj', { v }); app.onChange(); };
  zd.seek = (t) => { zd.base = t; zd.baseAt = Date.now(); cmd('przewin', { v: t }); app.onTime(); };
  zd.jump = (id) => { Object.assign(zd, { base: 0, baseAt: Date.now(), playing: true, idle: false }); return cmd('skocz', { id, qi: app.now().qi }); };
  zd.load = ({ at = 0, autoplay = true } = {}) => { Object.assign(zd, { base: at, baseAt: Date.now(), playing: autoplay, idle: false }); cmd('lista', { ...snap(), at, autoplay }); app.onChange(); return Promise.resolve(true); };
  zd.sync = () => cmd('kolejka', snap());
  zd.repeat = () => cmd('kolejka', snap());
  zd.setVolume = zd.mute = () => {};
  zd.step = () => false;
  zd.stop = () => zd.leave();
  zd.kind = () => (zd.host ? zd.host.kind : '');

  addEventListener('online', () => { tries = 0; connect(); });
  addEventListener('pagehide', () => { if (!zd.on && active) say({ t: 'pa' }); });
  setInterval(() => {
    const now = Date.now();
    if (!want()) { if (ws) { const w = ws; ws = null; w.onclose = null; try { w.close(); } catch {} } }
    else if (!ws && !retry) connect();
    if (pingAt && now - pingAt > 6000 && ws) drop(ws);
    else if (ws && now - pongAt > 25000) ping();
    if (!zd.on) return;
    if (!zd.visible) { asked = 0; return; }
    if (asked) {
      const q = now - asked;
      if (q > KONIEC) return zd.leave('zerwane');
      if (q > CISZA && !zd.linking) { zd.linking = true; app.onChange(); }
      if (now - polled > 2500) ask();
    } else if (now - heard > 20000) ask();
    app.onTime();
  }, 1000);
  return zd;
}
