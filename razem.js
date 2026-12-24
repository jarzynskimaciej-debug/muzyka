// Wspólne słuchanie osób w tym samym Wi-Fi (jak „Jam” w Spotify). Działa w aplikacji na Androidzie od wersji 2.2.
// Telefony widzą się i rozmawiają bezpośrednio, bez internetu. Aplikacja (Razem.java) tylko przenosi napisy; tu są szyfrowane
// kluczem z biblioteki, więc zobaczy je i dołączy tylko ktoś z tym samym hasłem, a i tak dopiero po zgodzie gospodarza.
// Gospodarz gra (na telefonie albo na telewizorze). Gość ma u siebie te same przyciski, kolejkę i tekst, a jego ruchy wykonuje gospodarz.
// Dla app.js gość wygląda jak telewizor: ten sam zestaw pól i funkcji co w tv.js.
import * as K from './crypto.js?v=1.6.0';

const te = new TextEncoder(), td = new TextDecoder();
const GONE = 9000;            // tyle bez ogłoszenia i osoba znika z listy
export const NEED = '2.2';
const verNum = (v) => String(v || '0').split('.').reduce((a, x) => a * 100 + (parseInt(x, 10) || 0), 0);

// app: { send(o), key() → bajty, dev, name(), now() → { q, o, qi, ctx, sh, rep, id, play, time, dur, tv }, title(id),
//        onNear(), onAsk(osoba, rola) → Promise<bool>, onJoin(osoba), onLeave(osoba, powód), onState(s), onGuests(), onChange(), onTime(), run(c), toast(t) }
export function createRazem(app) {
  const rz = {
    near: new Map(), guests: new Map(), on: false, host: null, ready: false, visible: true,
    // „telewizor” dla app.js
    playing: false, loading: false, base: 0, baseAt: 0, get time() { return rz.now(); }, get at() { return Date.now(); }, idle: true, name: '', duration: 0, volume: 1, muted: false, canVolume: false, native: false, linking: false,
  };
  const conns = new Map();      // nr → { nr, mine, id (do kogo), n (mój znak), p (jego znak), name, dev, role, ok }
  const allowed = new Map();    // urządzenie → kiedy gospodarz się zgodził
  let back = null;              // zerwane wspólne słuchanie: wracamy, gdy gospodarz znowu się pokaże
  let first = true;
  let key = null, running = false, wanted = null, askNo = 1, last = '', heard = 0, off = 0, best = [];

  // -------------------------------------------------------------- szyfrowanie
  async function cipher() {
    if (!key) { const raw = await app.key(); if (raw) key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
    return key;
  }
  const enc = async (o) => { const iv = K.rand(12); return K.toB64u(K.concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cipher(), te.encode(JSON.stringify(o)))))); };
  const dec = async (s) => { const u = K.fromB64(s); return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, await cipher(), u.slice(12)))); };
  // Kolejność wiadomości musi zostać, mimo że szyfrowanie jest asynchroniczne.
  let out = Promise.resolve(), inn = Promise.resolve();
  const say = (c, o) => { out = out.then(async () => { if (conns.has(c.nr)) app.send({ t: 'razem', co: 'wyslij', do: c.nr, d: await enc({ ...o, k: c.p || '' }) }); }).catch((e) => console.warn('razem', e)); return out; };

  // -------------------------------------------------------------- ogłoszenia: kto jest obok
  const card = async () => { const s = app.now(); return enc({ n: app.name(), i: app.dev, s: s.id ? app.title(s.id).slice(0, 60) : '', p: s.play && !rz.on ? 1 : 0, g: rz.on ? rz.name : '', v: 1 }); };
  let cardWas = '';
  async function announce(force) {
    if (!running) return;
    const s = app.now(), k = [app.name(), s.id, s.play, rz.on, rz.name].join('|');
    if (k === cardWas && !force) return;
    cardWas = k;
    app.send({ t: 'razem', co: 'wizytowka', d: await card() });
  }
  rz.start = async (version) => {
    if (version) rz.ready = verNum(version) >= verNum(NEED);
    if (!rz.ready || running || !rz.visible || !(await cipher())) return;
    running = true; cardWas = '';
    if (first) { first = false; app.send({ t: 'razem', co: 'stop' }); }     // rozmowy sprzed odświeżenia strony
    app.send({ t: 'razem', co: 'start', d: await card() });
  };
  rz.quiet = () => { if (!running) return; running = false; app.send({ t: 'razem', co: 'cicho' }); if (rz.near.size) { rz.near.clear(); app.onNear(); } };
  rz.setVisible = (v) => { rz.visible = v; if (v) rz.start(); else rz.quiet(); };
  rz.reset = () => { key = null; rz.leave(true); for (const c of conns.values()) bye(c); rz.quiet(); };
  async function seen(o) {
    let d; try { d = await dec(o.d); } catch { return; }        // ktoś z inną biblioteką
    if (d.i === app.dev || d.v !== 1) return;
    const was = rz.near.get(d.i), now = { dev: d.i, name: String(d.n || 'Ktoś'), song: String(d.s || ''), playing: !!d.p, with: String(d.g || ''), ip: o.ip, port: o.port, at: Date.now() };
    rz.near.set(d.i, now);
    if (!was || was.name !== now.name || was.song !== now.song || was.playing !== now.playing || was.with !== now.with) app.onNear();
    if (back && back.dev === d.i && !rz.on && !wanted && !rz.guests.size) { if (Date.now() - back.at < 600e3) open(now, 'gosc'); back = null; }
  }

  // -------------------------------------------------------------- rozmowa
  const open = (p, role) => { wanted = { no: askNo++, p, role }; app.send({ t: 'razem', co: 'lacz', id: wanted.no, ip: p.ip, port: p.port }); setTimeout(((w) => () => { if (wanted === w) { wanted = null; app.toast(p.name + ' nie odpowiada.'); app.onNear(); } })(wanted), 45000); app.onNear(); };
  rz.join = (p) => open(p, 'gosc');            // chcę słuchać tego, co gra ta osoba
  rz.invite = (p) => open(p, 'gospodarz');     // ta osoba ma słuchać tego, co gram ja
  rz.waiting = (dev) => !!wanted && wanted.p.dev === dev;
  function connected(o) {
    const c = { nr: o.nr, mine: !!o.moja, n: K.toB64u(K.rand(9)), p: '', name: '', dev: '', role: '', ok: false };
    if (c.mine) { if (!wanted || wanted.no !== o.id) return void app.send({ t: 'razem', co: 'rozlacz', nr: o.nr }); c.want = wanted; }
    conns.set(o.nr, c);
    say(c, { t: 'czesc', n: c.n, name: app.name(), i: app.dev });
    setTimeout(() => { if (conns.has(c.nr) && !c.p) bye(c); }, 8000);
  }
  const bye = (c) => { app.send({ t: 'razem', co: 'rozlacz', nr: c.nr }); };
  async function data(o) {
    const c = conns.get(o.nr);
    if (!c) return;
    let m; try { m = await dec(o.d); } catch { return bye(c); }
    if (!c.p) {                                                  // najpierw powitanie
      if (m.t !== 'czesc' || !m.n) return bye(c);
      Object.assign(c, { p: String(m.n), name: String(m.name || 'Ktoś').slice(0, 30), dev: String(m.i || '') });
      if (c.mine) say(c, { t: 'chce', rola: c.want.role });
      return;
    }
    if (m.k !== c.n) return bye(c);                              // powtórzona stara wiadomość
    if (m.t === 'chce' && !c.mine && !c.ok) {
      const role = m.rola === 'gospodarz' ? 'gosc' : 'gospodarz';   // moja rola
      // kto był już wpuszczony w ostatniej godzinie, wraca bez pytania (np. po zgaszeniu ekranu)
      const known = role === 'gospodarz' && Date.now() - (allowed.get(c.dev) || 0) < 3600e3;
      const yes = !(role === 'gosc' ? rz.guests.size : rz.on) && (known || (await app.onAsk(c, role)));
      if (!conns.has(c.nr)) return;
      if (!yes) { await say(c, { t: 'nie' }); return void setTimeout(() => bye(c), 300); }
      say(c, { t: 'tak' }); begin(c, role);
    } else if (m.t === 'tak' && c.mine && !c.ok) { const r = c.want.role; if (wanted === c.want) wanted = null; begin(c, r); }
    else if (m.t === 'nie') { if (wanted === c.want) wanted = null; app.toast(c.name + ' nie może teraz słuchać razem.'); bye(c); app.onNear(); }
    else if (m.t === 'p') say(c, { t: 'o', a: m.a, b: Date.now() });
    else if (!c.ok) return;
    else if (m.t === 'o') clock(m);
    else if (m.t === 'stan' && rz.host === c) state(m.s);
    else if (m.t === 'zrob' && c.role === 'gospodarz') { app.run(m, c); tellSoon(); }
    else if (m.t === 'pa') { c.done = true; if (c.role === 'gospodarz') allowed.delete(c.dev); bye(c); }
  }
  function begin(c, role) {
    c.ok = true; c.role = role; back = null;
    if (role === 'gospodarz') allowed.set(c.dev, Date.now());
    if (role === 'gosc') {
      if (rz.host) { const h = rz.host; rz.host = null; bye(h); }
      rz.host = c; rz.on = true; rz.name = c.name; rz.idle = false; rz.loading = false; rz.linking = false; off = 0; best = []; heard = Date.now(); last = '';
      app.onJoin(c); ping();
    } else { rz.guests.set(c.nr, c); app.onGuests(c, true); last = ''; tell(); }
    announce(); app.onNear();
  }
  function ended(o) {
    const c = conns.get(o.nr);
    if (!c) return;
    conns.delete(o.nr);
    if (c.mine && wanted === c.want) { wanted = null; if (!c.ok) app.toast(c.want.p.name + ' nie odpowiada.'); }
    if (rz.guests.delete(o.nr)) app.onGuests(c, false);
    if (rz.host === c) { rz.host = null; if (!c.done) back = { dev: c.dev, at: Date.now() }; off_(c.done ? 'koniec' : 'zerwane', c); }
    announce(); app.onNear();
  }
  function off_(why, c) { Object.assign(rz, { on: false, playing: false, loading: false, idle: true, linking: false, name: '' }); app.onLeave(c, why); }
  rz.leave = (quiet) => { const c = rz.host; if (!c) return; c.left = true; rz.host = null; say(c, { t: 'pa' }); setTimeout(() => bye(c), 200); off_(quiet ? 'cicho' : 'sam', c); announce(); app.onNear(); };
  rz.kick = (nr) => { const c = rz.guests.get(nr); if (c) { allowed.delete(c.dev); say(c, { t: 'pa' }); setTimeout(() => bye(c), 200); } };

  // -------------------------------------------------------------- gospodarz → goście: co i w którym miejscu gra
  let telling = 0;
  async function tell() {
    clearTimeout(telling); telling = 0;
    if (!rz.guests.size || rz.on) return;
    const s = app.now();
    s.h = Date.now(); s.osoby = [app.name(), ...[...rz.guests.values()].map((c) => c.name)];
    for (const c of rz.guests.values()) say(c, { t: 'stan', s });
  }
  const tellSoon = () => { if (rz.guests.size && !telling) telling = setTimeout(tell, 60); };
  rz.changed = () => { tellSoon(); announce(); };

  // -------------------------------------------------------------- gość
  const ping = () => { if (rz.host) say(rz.host, { t: 'p', a: Date.now() }); };
  // Zegary telefonów różnią się nawet o sekundy: liczymy różnicę z najszybszej odpowiedzi.
  function clock(m) { const now = Date.now(), rtt = now - m.a; best.push([rtt, m.b - (m.a + now) / 2]); if (best.length > 8) best.shift(); off = best.reduce((x, y) => (y[0] < x[0] ? y : x))[1]; }
  function state(s) {
    heard = Date.now(); if (rz.linking) rz.linking = false;
    if (!best.length) off = s.h - Date.now();
    Object.assign(rz, { playing: !!s.play, duration: s.dur || 0, loading: false, idle: !s.id, people: s.osoby || [], tv: s.tv || null });
    rz.base = s.time || 0; rz.baseAt = s.h - off;
    app.onState(s);
  }
  const cmd = (c, o = {}) => { if (rz.host) say(rz.host, { t: 'zrob', c, ...o }); return Promise.resolve(true); };
  const snap = () => { const s = app.now(); return { q: s.q, o: s.o, qi: s.qi, ctx: s.ctx, sh: s.sh, rep: s.rep }; };
  rz.hasMedia = () => rz.on && !rz.idle;
  rz.play = (v = true) => { rz.base = rz.now(); rz.baseAt = Date.now(); rz.playing = v; cmd('graj', { v }); app.onChange(); };
  rz.seek = (t) => { rz.base = t; rz.baseAt = Date.now(); cmd('przewin', { v: t }); app.onTime(); };
  rz.jump = (id) => { Object.assign(rz, { base: 0, baseAt: Date.now(), playing: true, idle: false }); return cmd('skocz', { id, qi: app.now().qi }); };
  rz.load = ({ at = 0, autoplay = true } = {}) => { Object.assign(rz, { base: at, baseAt: Date.now(), playing: autoplay, idle: false }); cmd('lista', { ...snap(), at, autoplay }); app.onChange(); return Promise.resolve(true); };
  rz.sync = () => cmd('kolejka', snap());
  rz.repeat = () => cmd('kolejka', snap());
  rz.setVolume = rz.mute = () => {};
  rz.stop = () => rz.leave();
  rz.now = () => (rz.playing ? rz.base + Math.max(0, (Date.now() - rz.baseAt) / 1000) : rz.base);

  setInterval(() => {
    let gone = false;
    for (const [k, p] of rz.near) if (Date.now() - p.at > GONE) { rz.near.delete(k); gone = true; }
    if (gone) app.onNear();
    if (rz.guests.size && !rz.on) { rz.tick = (rz.tick || 0) + 1; if (rz.tick % 4 === 0) tell(); }
    if (rz.on) {
      if (++rz.beat % 5 === 0 || best.length < 4) ping();
      const quiet = Date.now() - heard;
      if (quiet > 12000 && !rz.linking) { rz.linking = true; app.onChange(); }
      app.onTime();
    }
  }, 1000);
  rz.beat = 0;

  // -------------------------------------------------------------- wiadomości z aplikacji
  rz.receive = (o) => {
    inn = inn.then(() => {
      if (o.co === 'widze') return seen(o);
      if (o.co === 'jest') return connected(o);
      if (o.co === 'dane') { const p = data(o); return Promise.race([p, new Promise((r) => setTimeout(r, 50))]); }   // pytanie do gospodarza nie blokuje reszty
      if (o.co === 'koniec') return ended(o);
      if (o.co === 'nie' && wanted && wanted.no === o.id) { const p = wanted.p; wanted = null; app.toast('Nie mogę połączyć się z: ' + p.name + '. Sprawdźcie, czy jesteście w tym samym Wi-Fi.'); app.onNear(); }
    }).catch((e) => console.warn('razem', e));
  };
  return rz;
}
