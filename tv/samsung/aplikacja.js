// FBC Muzyka na telewizorze Samsung: cały ekran, odtwarzacz i odbiór poleceń z laptopa i telefonu.
// Telewizor ma przeglądarkę z 2018 roku (Chromium 69) — bez „?.”, „??”, replaceChildren, gap i inset.
// Biblioteka (tytuły, klucze do pojedynczych plików, playlisty, teksty) przychodzi z laptopa albo telefonu kanałem w domowej sieci
// i zostaje w pamięci telewizora, więc potem Muzyka działa z samego pilota. Hasła telewizor nie zna.
(function () {
  'use strict';
  const WER = '2.8';
  const RELAY = window.__RELAY || 'https://muzyka-tv.jarzynskimaciej.workers.dev/';
  const KANAL = (window.__KANAL || 'ws://127.0.0.1:8001') + '/api/v2/channels/pl.fbcontrol.muzyka?name=' + encodeURIComponent(btoa('FBC Muzyka'));      // nazwa w base64; inaczej telewizor widzi bezimienne „Smart Device”
  const T = window.tizen, WA = window.webapis;
  const P = {
    play: 'M8 5.14v13.72c0 .79.87 1.27 1.54.84l10.8-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14z',
    pause: 'M6.5 4h3.2c.4 0 .8.4.8.8v14.4c0 .4-.4.8-.8.8H6.5c-.4 0-.8-.4-.8-.8V4.8c0-.4.4-.8.8-.8zm7.8 0h3.2c.4 0 .8.4.8.8v14.4c0 .4-.4.8-.8.8h-3.2c-.4 0-.8-.4-.8-.8V4.8c0-.4.4-.8.8-.8z',
    next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
    prev: 'M6 6h2v12H6zm3.5 6l8.5 6V6z',
    shuffle: 'M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
    repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
    repeat1: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
    home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    lib: 'M4 3h2.6v18H4zm5 0h2.6v18H9zm4.9.7l2.5-.7 5 17.3-2.5.7z',
    note: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
    mic: 'M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z',
    moon: 'M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z',
    queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  };

  // ---------------------------------------------------------------- pomocnicze
  const h = (tag, p, ...kids) => {
    const e = document.createElement(tag);
    for (const k in p || {}) { if (p[k] == null || p[k] === false) continue; if (k === 'class') e.className = p[k]; else if (k === 'style') Object.assign(e.style, p[k]); else e.setAttribute(k, p[k]); }
    for (const x of kids) if (x != null && x !== false) e.append(x);
    return e;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const ic = (n, s) => { const v = document.createElementNS(NS, 'svg'), q = document.createElementNS(NS, 'path'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('width', s); v.setAttribute('height', s); v.setAttribute('class', 'ic'); q.setAttribute('d', P[n]); v.append(q); return v; };
  const setIc = (b, n) => { const q = b.querySelector('path'); if (q && b.__ic !== n) { q.setAttribute('d', P[n]); b.__ic = n; } };
  const cls = (e, c, b) => e.classList.toggle(c, !!b);
  const clear = (e) => { while (e.firstChild) e.firstChild.remove(); };
  const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); const g = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = ('0' + (s % 60)).slice(-2); return g ? g + ':' + ('0' + m).slice(-2) + ':' + x : m + ':' + x; };
  const long = (s) => { const m = Math.round(s / 60), g = Math.floor(m / 60); return g ? g + ' godz. ' + (m % 60) + ' min' : m + ' min'; };
  const utw = (n) => n + (n === 1 ? ' utwór' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? ' utwory' : ' utworów');
  const mem = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('pamięć', e); } } };
  // kolor okładki → tło (ciemniejszy odcień tego samego koloru)
  const shade = (hex, f) => { const n = parseInt(String(hex || '#444444').slice(1), 16) || 0x444444; return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x * f)).join(',') + ')'; };

  // ---------------------------------------------------------------- biblioteka
  let lib = null, byId = new Map();
  function useLib(l) {
    lib = l && l.t ? l : null; byId = new Map(((lib && lib.t) || []).map((x) => [x.i, x]));
    if (lib && lib.acc) document.documentElement.style.setProperty('--a', lib.acc);
  }
  const all = () => (lib ? lib.t.map((x) => x.i) : []);
  const cover = (x) => (x && x.c ? RELAY + x.i + '.jpg?k=' + x.c : '');
  const words = (id) => (lib && lib.l && lib.l[id]) || null;

  // ---------------------------------------------------------------- odtwarzacz
  const au = window.__au = new Audio(); au.preload = 'auto';
  const PL = { q: [], i: -1, rep: 'REPEAT_ALL', mix: false, sesja: 1, state: 'IDLE', idle: null, name: '', key: '' };
  let nr = 1, bad = 0, retry = 0, wait = 0, want = 0;
  const cur = () => PL.q[PL.i] || null;
  const dur = () => { const c = cur(); return (isFinite(au.duration) && au.duration) || (c && c.d) || 0; };
  const pos = () => (want ? want : au.currentTime || 0);
  const mk = (id) => { const x = byId.get(id); return x && x.k ? { n: nr++, i: id, u: RELAY + id + (x.m === 'mp3' ? '.mp3' : '.m4a') + '?k=' + x.k, t: x.t, s: x.s || '', c: cover(x), d: x.d || 0, col: x.col } : null; };
  // utwór przysłany z telefonu lub laptopa (Google Cast w tym samym zapisie)
  function mkMedia(it) {
    const m = it.media || {}, md = m.metadata || {}, id = m.customData && m.customData.id, own = id && mk(id);
    if (own) return own;
    let u = String(m.contentId || ''); const f = u.match(/^(.*)\.mp4\?k=([^&]+)/); if (f) u = f[1] + '.m4a?k=' + f[2];
    u = RELAY + u.split('/').pop();
    return { n: nr++, i: id || '', u, t: md.title || 'Utwór', s: md.artist || '', c: md.images && md.images[0] && md.images[0].url ? RELAY + md.images[0].url.split('/').pop() : '', d: m.duration || 0 };
  }
  let ld = 0;
  function load(at, play) {
    const c = cur(); if (!c) return;
    clearTimeout(wait); want = at || 0; PL.idle = null; PL.state = play ? 'BUFFERING' : 'PAUSED'; T0 = Date.now();
    const my = ++ld, set = (u) => {
      if (my !== ld) return;
      const st = str; str = null;
      if (typeof u !== 'string') { try { str = strumien(u); u = str.url; } catch (e) { Z.blad = 'plik: ' + (e && e.message); u = c.u; } }
      au.src = u; au.load(); if (st) URL.revokeObjectURL(st.url);
      if (want) au.addEventListener('loadedmetadata', function f() { au.removeEventListener('loadedmetadata', f); if (my !== ld) return; try { au.currentTime = want; } catch (e) { } want = 0; });
      if (PL.state !== 'PAUSED') go();
    };
    const u = Z.url(c); if (u.then) { au.pause(); u.then(set); } else set(u);
    if (c.i) { const r = (mem.get('ostatnie') || []).filter((x) => x !== c.i); r.unshift(c.i); mem.put('ostatnie', r.slice(0, 20)); }
    remember(); changed(true);
  }
  // ---- granie z pamięci. Odtwarzacz Samsunga nie przyjmuje zwykłego adresu blob: („Format error”), ale przyjmuje strumień (MediaSource).
  // Strumień musi być pocięty na kawałki, więc zwykły plik m4a przepisujemy w locie: te same dane, nowy spis (init + moof/mdat po ok. 4 s).
  const MIME = 'audio/mp4; codecs="mp4a.40.2"';
  const MSE = () => { try { return !!window.MediaSource && MediaSource.isTypeSupported(MIME); } catch (e) { return false; } };
  function potnij(ab) {
    const d = new DataView(ab), u8 = new Uint8Array(ab), typ = (q) => String.fromCharCode(u8[q + 4], u8[q + 5], u8[q + 6], u8[q + 7]);
    const box = (a, b, t) => { for (let q = a; q + 8 <= b;) { let n = d.getUint32(q); if (n === 1) n = d.getUint32(q + 8) * 4294967296 + d.getUint32(q + 12); if (!n) n = b - q; if (n < 8) break; if (typ(q) === t) return [q + 8, q + n, q]; q += n; } return null; };
    const moov = box(0, ab.byteLength, 'moov'); if (!moov) throw new Error('to nie jest m4a');
    let trak = null, q0 = moov[0]; for (;;) { const t = box(q0, moov[1], 'trak'); if (!t) break; const md = box(t[0], t[1], 'mdia'), h = md && box(md[0], md[1], 'hdlr'); if (h && String.fromCharCode(...u8.subarray(h[0] + 8, h[0] + 12)) === 'soun') { trak = md; break; } q0 = t[1]; }
    if (!trak) throw new Error('brak dźwięku');
    const mdhd = box(trak[0], trak[1], 'mdhd'), skala = d.getUint32(mdhd[0] + (u8[mdhd[0]] === 1 ? 20 : 12)), minf = box(trak[0], trak[1], 'minf'), stbl = box(minf[0], minf[1], 'stbl'), b = (t) => box(stbl[0], stbl[1], t);
    const stsd = b('stsd'), stts = b('stts'), stsz = b('stsz'), stsc = b('stsc'), stco = b('stco'), co64 = b('co64');
    const ile = d.getUint32(stsz[0] + 8), staly = d.getUint32(stsz[0] + 4), roz = new Uint32Array(ile), czas = new Uint32Array(ile + 1), gdzie = new Float64Array(ile);
    for (let i = 0; i < ile; i++) roz[i] = staly || d.getUint32(stsz[0] + 12 + i * 4);
    for (let i = 0, k = 0, n = d.getUint32(stts[0] + 4); i < n; i++) { const c = d.getUint32(stts[0] + 8 + i * 8), x = d.getUint32(stts[0] + 12 + i * 8); for (let j = 0; j < c && k < ile; j++, k++) czas[k + 1] = czas[k] + x; }
    const co = stco || co64, nco = d.getUint32(co[0] + 4), poz = (i) => (stco ? d.getUint32(co[0] + 8 + i * 4) : d.getUint32(co[0] + 8 + i * 8) * 4294967296 + d.getUint32(co[0] + 12 + i * 8));
    for (let i = 0, k = 0, n = d.getUint32(stsc[0] + 4); i < n; i++) {
      const od = d.getUint32(stsc[0] + 8 + i * 12), pr = d.getUint32(stsc[0] + 12 + i * 12), do_ = i + 1 < n ? d.getUint32(stsc[0] + 20 + i * 12) : nco + 1;
      for (let c = od; c < do_ && k < ile; c++) for (let j = 0, p = poz(c - 1); j < pr && k < ile; j++, k++) { gdzie[k] = p; p += roz[k]; }
    }
    // pisanie pudełek
    const cat = (l) => { let n = 0; for (const x of l) n += x.length; const o = new Uint8Array(n); let q = 0; for (const x of l) { o.set(x, q); q += x.length; } return o; };
    const u32 = (...x) => { const o = new Uint8Array(x.length * 4), v = new DataView(o.buffer); x.forEach((y, i) => v.setUint32(i * 4, y >>> 0)); return o; };
    const pud = (t, ...x) => { const w = cat(x), o = new Uint8Array(w.length + 8); new DataView(o.buffer).setUint32(0, o.length); for (let i = 0; i < 4; i++) o[4 + i] = t.charCodeAt(i); o.set(w, 8); return o; };
    const tekst = (t) => new Uint8Array([...t].map((c) => c.charCodeAt(0))), M = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000], dl = czas[ile];
    const init = cat([pud('ftyp', tekst('iso5'), u32(1), tekst('iso5mp41')), pud('moov',
      pud('mvhd', u32(0, 0, 0, skala, 0, 0x10000, 0x01000000, 0, 0, ...M, 0, 0, 0, 0, 0, 0, 2)),
      pud('trak', pud('tkhd', u32(7, 0, 0, 1, 0, 0, 0, 0, 0, 0x01000000, ...M, 0, 0)),
        pud('mdia', pud('mdhd', u32(0, 0, 0, skala, 0, 0x55c40000)), pud('hdlr', u32(0, 0), tekst('soun'), u32(0, 0, 0), new Uint8Array([0])),
          pud('minf', pud('smhd', u32(0, 0)), pud('dinf', pud('dref', u32(0, 1), pud('url ', u32(1)))), pud('stbl', u8.slice(stsd[2], stsd[1]), pud('stts', u32(0, 0)), pud('stsc', u32(0, 0)), pud('stsz', u32(0, 0, 0)), pud('stco', u32(0, 0)))))),
      pud('mvex', pud('trex', u32(0, 1, 1, 0, 0, 0))))]);
    const cz = []; for (let i = 0; i < ile;) { let j = i; while (j < ile && czas[j] - czas[i] < skala * 4) j++; cz.push([i, j, czas[i] / skala]); i = j; }
    const kawalek = (k) => {
      const [i, j] = cz[k], n = j - i, w = new Uint32Array(n * 2); let raz = 0; for (let x = 0; x < n; x++) { w[x * 2] = czas[i + x + 1] - czas[i + x]; w[x * 2 + 1] = roz[i + x]; raz += roz[i + x]; }
      const mk2 = (off) => pud('moof', pud('mfhd', u32(0, k + 1)), pud('traf', pud('tfhd', u32(0x020000, 1)), pud('tfdt', u32(0x01000000, 0, czas[i])), pud('trun', u32(0x000301, n, off), u32(...w))));
      const g = mk2(mk2(0).length + 8), o = new Uint8Array(g.length + 8 + raz); o.set(g); new DataView(o.buffer).setUint32(g.length, raz + 8); o.set(tekst('mdat'), g.length + 4);
      for (let x = i, q = g.length + 8; x < j; x++) { o.set(u8.subarray(gdzie[x], gdzie[x] + roz[x]), q); q += roz[x]; }
      return o;
    };
    return { init, kawalek, cz, dl: dl / skala };
  }
  // Podaje kawałki do odtwarzacza: ok. 40 s naprzód, stare usuwa.
  let str = null;
  function strumien(ab) {
    const f = potnij(ab), ms = new MediaSource(), S = { url: URL.createObjectURL(ms), dl: f.dl, koniec: false }; let sb = null, kol = [];
    const w = (t) => { let i = 0; while (i + 1 < f.cz.length && f.cz[i + 1][2] <= t) i++; return i; };
    S.karm = () => {
      if (!sb || str !== S || sb.updating || ms.readyState !== 'open' && !S.koniec) return;
      try {
        if (kol.length) return sb.appendBuffer(kol.shift());
        const t = want || au.currentTime || 0, b = sb.buffered; let do_ = -1; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + .15 && b.end(i) > t) do_ = b.end(i);
        if (do_ < 0) { const k = w(t); S.koniec = false; return sb.appendBuffer(f.kawalek(k)); }
        if (do_ - t < 40 && do_ < f.dl - .12) { const k = w(do_ + .05); return sb.appendBuffer(f.kawalek(k)); }
        if (b.length && b.start(0) < t - 30) return sb.remove(0, t - 15);
        if (do_ >= f.dl - .12 && ms.readyState === 'open' && !S.koniec) { S.koniec = true; ms.endOfStream(); }
      } catch (e) { Z.blad = 'strumień: ' + (e && (e.name + ' ' + e.message)); if (e && e.name === 'QuotaExceededError' && sb.buffered.length && sb.buffered.start(0) < au.currentTime - 6) { try { sb.remove(0, au.currentTime - 3); } catch (x) { } } }
    };
    ms.addEventListener('sourceopen', () => { if (sb || str !== S) return; try { sb = ms.addSourceBuffer(MIME); ms.duration = f.dl; sb.addEventListener('updateend', S.karm); kol = [f.init]; S.karm(); } catch (e) { Z.blad = 'strumień: ' + (e && e.message); zPamieciNie(); } });
    return S;
  }
  au.addEventListener('timeupdate', () => str && str.karm()); au.addEventListener('seeking', () => str && str.karm());
  function zPamieciNie() { Z.ok = false; mem.put('mse', false); const g = PL.state !== 'PAUSED', t = pos(); str = null; load(t, g); }

  // ---- cała muzyka w pamięci telewizora: utwory pobierają się po kolei w tle, potem ruszają od razu i bez internetu
  let T0 = 0; const czasy = [];
  const Z = { db: null, have: new Set(), urls: new Map(), ok: mem.get('mse') !== false && MSE(), pelno: false, robi: null, blad: '' };
  const idb = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const zapis = (f) => new Promise((ok, no) => { const t = Z.db.transaction('a', 'readwrite'); t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('zapis')); f(t.objectStore('a')); });
  const kl = (c) => { const m = c.u.match(/[?&]k=([^&]+)/); return m ? m[1] : ''; };
  Z.start = async () => {
    try {
      const r = indexedDB.open('fbcmuzyka', 1); r.onupgradeneeded = () => r.result.createObjectStore('a');
      Z.db = await idb(r);
      for (const k of await idb(Z.db.transaction('a').objectStore('a').getAllKeys())) Z.have.add(k);
    } catch (e) { Z.blad = 'baza: ' + (e && e.message); }
  };
  // klucz w bazie = identyfikator i klucz pliku, więc podmieniony utwór pobierze się od nowa
  const nz = (c) => c.i + '.' + kl(c).slice(0, 12);
  Z.url = (c) => {
    if (!Z.ok || !c.i) return c.u;
    const n = nz(c), g = Z.urls.get(n); if (g) return g;
    if (!Z.db || !Z.have.has(n)) return c.u;
    return idb(Z.db.transaction('a').objectStore('a').get(n)).then((b) => { if (!b) throw new Error('brak'); return Z.trzymaj(n, b); }).catch(() => { Z.have.delete(n); return c.u; });
  };
  Z.trzymaj = (n, b) => {   // w pamięci podręcznej tylko sąsiedzi granego utworu
    if (b instanceof Blob) return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(Z.trzymaj(n, f.result)); f.onerror = () => no(f.error); f.readAsArrayBuffer(b); });
    if (!Z.urls.has(n)) Z.urls.set(n, b);
    const u = Z.urls.get(n), c = cur(), blisko = new Set([-1, 0, 1, 2].map((d) => PL.q[(PL.i + d + PL.q.length) % (PL.q.length || 1)]).filter(Boolean).map(nz)); if (c) blisko.add(nz(c)); blisko.add(n);
    for (const k of [...Z.urls.keys()]) if (!blisko.has(k)) Z.urls.delete(k);
    return u;
  };
  const pobierz = (u) => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', u); x.responseType = 'arraybuffer'; x.timeout = 90000; x.onload = () => (x.status === 200 && x.response && x.response.byteLength > 50000 ? ok(x.response) : no(new Error('HTTP ' + x.status))); x.onerror = x.ontimeout = () => no(new Error('sieć')); x.send(); });
  // Następne dwa i poprzedni zawsze pod ręką, potem reszta biblioteki.
  Z.dalej = async () => {
    if (Z.robi || !Z.ok || (PL.state !== 'PLAYING' && PL.state !== 'PAUSED')) return;
    const n = PL.q.length, sas = n ? [1, 2, -1].map((d) => PL.q[(PL.i + d + n) % n]) : [], c = cur();
    let x = sas.find((y) => y && y.i && !Z.urls.has(nz(y)) && y !== c), wBazie = x && Z.have.has(nz(x));
    if (x && !wBazie && Z.pelno && Z.urls.size > 5) x = null;
    if (!x && Z.db && !Z.pelno) { x = (c && c.i && !Z.have.has(nz(c)) ? c : null) || PL.q.find((y) => y.i && !Z.have.has(nz(y))) || ((lib && lib.t.find((y) => y.k && !Z.have.has(y.i + '.' + y.k.slice(0, 12)))) || null); if (x && !x.u) x = mk(x.i); }
    if (!x && Z.db && Z.pelno && !Z.koniecMiejsca && lib) {   // pełno: miejsce dla granej listy oddaje najstarszy utwór spoza niej
      const y = PL.q.find((q) => q.i && !Z.have.has(nz(q))), gra = new Set(PL.q.filter((q) => q.i).map(nz));
      const stary = y && lib.t.map((t) => t.i + '.' + String(t.k).slice(0, 12)).filter((k) => Z.have.has(k) && !gra.has(k)).pop();
      if (stary) { Z.robi = 'miejsce'; try { await zapis((s) => s.delete(stary)); Z.have.delete(stary); Z.pelno = false; Z.zwolnil = true; x = y; } catch (e) { Z.koniecMiejsca = true; } Z.robi = null; }
    }
    if (!x) return;
    Z.robi = x.i;
    try {
      const b = wBazie ? await idb(Z.db.transaction('a').objectStore('a').get(nz(x))) : await pobierz(x.u);
      if (!wBazie && Z.db && !Z.pelno) { try { await zapis((s) => s.put(new Blob([b], { type: 'audio/mp4' }), nz(x))); Z.have.add(nz(x)); Z.zwolnil = false; } catch (e) { Z.blad = 'zapis: ' + (e && (e.name + ' ' + e.message)); if (/quota/i.test(Z.blad)) { Z.pelno = true; if (Z.zwolnil) Z.koniecMiejsca = true; } else Z.db = null; } }
      if (sas.some((y) => y && y.i === x.i)) await Z.trzymaj(nz(x), b);
      Z.zle = 0;
    } catch (e) { Z.blad = 'pobieranie: ' + (e && e.message); Z.zle = (Z.zle || 0) + 1; }
    Z.robi = null; clearTimeout(Z.t); Z.t = setTimeout(Z.dalej, Z.zle ? Math.min(60000, 3000 << Z.zle) : 400);
    if (Z.have.size !== Z.mowil && (Z.have.size % 5 === 0 || Z.have.size >= (lib ? lib.t.length : 0))) { Z.mowil = Z.have.size; send({ t: 'zapis', n: ile(), z: lib ? lib.t.length : 0 }); }
  };
  const ile = () => (!Z.ok ? 0 : lib ? lib.t.filter((y) => y.k && Z.have.has(y.i + '.' + y.k.slice(0, 12))).length : 0);
  Z.sprzataj = () => { if (!Z.db || !lib || !lib.t.length) return; const zyja = new Set(lib.t.map((y) => y.i + '.' + String(y.k).slice(0, 12))), out = [...Z.have].filter((k) => !zyja.has(k)); if (out.length) zapis((s) => out.forEach((k) => s.delete(k))).then(() => { out.forEach((k) => Z.have.delete(k)); Z.pelno = false; }).catch(() => {}); };

  function go() {
    const r = au.play();
    if (r && r.catch) r.catch((e) => { if (e.name === 'NotAllowedError') { PL.state = 'PAUSED'; changed(); say('Naciśnij OK na pilocie, żeby zagrać'); } });
  }
  function playList(ids, i, name, key, mix) {
    let q = ids.map(mk).filter(Boolean); if (!q.length) return say('Tej listy nie da się zagrać');
    const first = ids[i]; let k = Math.max(0, q.findIndex((x) => x.i === first));
    if (mix) { const f = i == null ? null : q.splice(k, 1)[0]; for (let a = q.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [q[a], q[b]] = [q[b], q[a]]; } if (f) q.unshift(f); k = 0; }
    PL.q = q; PL.i = k; PL.name = name; PL.key = key; PL.mix = !!mix; PL.sesja++; bad = 0;
    load(0, true); show('now');
  }
  function toggle(on) {
    if (!cur()) { if (lib) playList(all(), null, 'Wszystkie utwory', 'all', true); return; }
    const play = on == null ? PL.state === 'PAUSED' || PL.state === 'IDLE' : on;
    if (play) { if (!au.src || PL.state === 'IDLE' || au.error) return load(PL.state === 'IDLE' ? 0 : pos(), true); PL.state = 'PLAYING'; go(); }
    else { PL.state = 'PAUSED'; au.pause(); }
    changed();
  }
  function step(d, auto) {
    if (!PL.q.length) return;
    if (d < 0 && !auto && pos() > 4) return seek(0);
    if (auto && PL.rep === 'REPEAT_SINGLE') return load(0, true);
    let i = PL.i + d;
    if (i >= PL.q.length) { if (auto && PL.rep === 'REPEAT_OFF') { PL.i = 0; PL.state = 'IDLE'; PL.idle = 'FINISHED'; au.pause(); return changed(true); } i = 0; }
    if (i < 0) i = PL.q.length - 1;
    PL.i = i; load(0, auto || PL.state !== 'PAUSED');
  }
  function seek(t) { t = Math.max(0, Math.min(t, Math.max(0, dur() - 1))); if (au.readyState) { au.currentTime = t; want = 0; } else want = t; changed(); }
  function mixRest(on) {
    PL.mix = on; const c = cur(); if (!c) return changed();
    if (on) { const r = PL.q.filter((x) => x !== c); for (let a = r.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [r[a], r[b]] = [r[b], r[a]]; } PL.q = [c].concat(r); PL.i = 0; }
    else { const src = PL.key === 'all' ? all() : ((lib && lib.p.find((p) => p.i === PL.key)) || { ids: null }).ids; if (src) { const o = new Map(src.map((x, i) => [x, i])); PL.q = PL.q.slice().sort((a, b) => (o.has(a.i) ? o.get(a.i) : 1e6) - (o.has(b.i) ? o.get(b.i) : 1e6)); PL.i = PL.q.indexOf(c); } }
    changed(true);
  }
  const remember = () => mem.put('stan', { q: PL.q.map((x) => x.i), i: PL.i, rep: PL.rep, mix: PL.mix, name: PL.name, key: PL.key });
  function broken() {
    clearTimeout(wait);
    if (au.error && str) { Z.blad = 'strumień: ' + au.error.code + ' ' + (au.error.message || ''); return zPamieciNie(); }      // ten telewizor nie gra z pamięci: dalej z sieci
    if (PL.state === 'PAUSED' && !au.error) return;
    const c = cur(), t = pos(); if (!c) return;
    if (retry !== c.n) { retry = c.n; wait = setTimeout(() => load(t, PL.state !== 'PAUSED'), 1500); return; }   // raz ten sam utwór od nowa
    if (++bad > 3) { PL.state = 'IDLE'; PL.idle = 'ERROR'; changed(); return say('Nie mogę pobrać muzyki. Sprawdź, czy telewizor ma internet.'); }
    say('Nie udało się wczytać „' + c.t + '”. Gram następny.'); wait = setTimeout(() => step(1, true), 1200);
  }
  au.addEventListener('playing', () => { if (T0) { czasy.push([Date.now() - T0, str ? 'pamięć' : 'sieć']); if (czasy.length > 30) czasy.shift(); T0 = 0; } clearTimeout(Z.t); Z.t = setTimeout(Z.dalej, 1500); bad = 0; retry = 0; clearTimeout(wait); if (PL.state !== 'PLAYING') { PL.state = 'PLAYING'; } changed(); });
  au.addEventListener('waiting', () => { if (PL.state === 'PLAYING') { PL.state = 'BUFFERING'; changed(); clearTimeout(wait); wait = setTimeout(broken, 20000); } });
  au.addEventListener('ended', () => step(1, true));
  au.addEventListener('error', broken);
  au.addEventListener('durationchange', () => changed());
  au.addEventListener('seeked', () => changed());

  // ---------------------------------------------------------------- głośność i ekran telewizora
  const VOL = { level: 1, muted: false, fixed: true };
  const tv = (f) => { try { return f(); } catch (e) { console.warn('telewizor', e && (e.name + ' ' + e.message)); return undefined; } };
  function readVol() {
    if (!T || !T.tvaudiocontrol) return;
    tv(() => { VOL.level = T.tvaudiocontrol.getVolume() / 100; VOL.muted = T.tvaudiocontrol.isMute(); VOL.fixed = false; });
  }
  readVol();
  if (T && T.tvaudiocontrol) tv(() => T.tvaudiocontrol.setVolumeChangeListener(() => { readVol(); state(); }));
  let saver = null;
  function awake(on) { if (saver === on || !WA || !WA.appcommon) return; saver = on; tv(() => WA.appcommon.setScreenSaver(on ? WA.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF : WA.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON)); }

  // ---------------------------------------------------------------- kanał do laptopa i telefonu
  let ws = null, me = '', back = 500, parts = null;
  // Telefon z aplikacją od 2.6 rozmawia przez łącznik (jego adres zaczyna się od „r:”): wtedy telewizor nie pyta o pozwolenie na połączenie.
  let zdalni = null;
  const send = (d, to) => { if (to && to.slice(0, 2) === 'r:') return zdalni && zdalni(d, to.slice(2)); if (!to && zdalni) zdalni(d, '*'); if (ws && ws.readyState === 1 && me) try { ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'fbc.od', to: to || 'broadcast', data: d } })); } catch (e) { console.warn(e); } };
  const media = (full) => {
    const c = cur(); if (!c) return null;
    const one = (x) => ({ itemId: x.n, media: { contentType: 'audio/mp4', duration: x.d, customData: { id: x.i } } });
    const o = { mediaSessionId: PL.sesja, playerState: PL.state, currentTime: pos(), currentItemId: c.n, repeatMode: PL.rep, media: one(c).media };
    o.media.metadata = { title: c.t, artist: c.s, images: c.c ? [{ url: c.c }] : [] };   // telefon pokazuje to na ekranie blokady
    if (PL.idle) o.idleReason = PL.idle;
    if (full) Object.assign(o, { q: PL.q.map((x) => x.i).join(' '), qi: PL.i, key: PL.key, nazwa: PL.name, mix: PL.mix });      // cała kolejka krótko: telefon i laptop pokazują to samo, co telewizor
    o.qi = PL.i;
    if (full) { const a = Math.max(0, Math.min(PL.i - 10, PL.q.length - 60)); o.items = PL.q.slice(a, a + 60).map(one); }
    return o;
  };
  // Adresy kart sieciowych do budzenia: telewizor po kablu śpi z inną kartą niż ta, którą podaje w /api/v2 (wifiMac).
  const MACI = [], SIEC = {};
  for (const k of ['ETHERNET_NETWORK', 'WIFI_NETWORK', 'NETWORK']) tv(() => T.systeminfo.getPropertyValue(k, (v) => { SIEC[k] = { mac: v.macAddress, ip: v.ipAddress, typ: v.networkType, st: v.cable || v.status }; const m = String(v.macAddress || '').toLowerCase(); if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(m) && MACI.indexOf(m) < 0) { MACI.push(m); state(); } }, (e) => { SIEC[k] = String(e && e.message); }));
  const hello = () => ({ mac: MACI, t: 'stan', on: true, laczy: false, tv: WER, bib: lib ? lib.v : '', noc, fale: !F.nie, zapis: [ile(), lib ? lib.t.length : 0], level: VOL.level, muted: VOL.muted, fixed: VOL.fixed, media: media(true) || undefined });
  const state = () => send({ t: 'glos', level: VOL.level, muted: VOL.muted, fixed: VOL.fixed });
  function connect() {
    let s; try { s = ws = new WebSocket(KANAL); } catch (e) { return void setTimeout(connect, 5000); }
    s.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.event === 'ms.channel.connect') { me = (m.data && m.data.id) || 'x'; back = 500; send(hello()); }
      else if (m.event === 'ms.channel.clientConnect') { const id = m.data && m.data.id; if (id && id !== me) send(hello(), id); }
      else if (m.event === 'fbc.do') { const d = typeof m.data === 'string' ? JSON.parse(m.data) : m.data; try { order(d || {}, m.from); } catch (x) { console.error('polecenie', x); if (d && d.id != null) send({ t: 'odp', id: d.id, ok: false, r: String(x.message || x) }, m.from); } }
    };
    s.onclose = s.onerror = () => { if (ws !== s) return; ws = null; me = ''; setTimeout(connect, back); back = Math.min(10000, back * 2); };
  }
  const zostaw = {};
  function order(d, from) {
    if (d.t === 'czesc' || d.t === 'stan') return send(hello(), from);
    if (d.t === 'puls') return send({ t: 'puls' }, from);
    if (d.t === 'lacznik') return X.ustaw(d);
    if (d.t === 'zostaw') { zostaw[from] = Date.now(); return; }      // „Odłącz”: ten telefon zaraz się rozłączy, a muzyka tutaj gra dalej
    if (d.t === 'noc') return night(!!d.on);
    if (d.t === 'fale') { F.nie = !d.on; mem.put('bezFal', F.nie); F.id = null; return send(hello()); }
    if (d.t === 'diag') {
      const w = (e) => send({ t: 'diag', siec: SIEC, wer: WER, lacznik: { jest: !!X.k, st: X.ws ? X.ws.readyState : -1, blad: X.blad, skad: String(location.origin) }, skad: window.__skad, ua: navigator.userAgent, czasy, ok: Z.ok, baza: !!Z.db, jest: Z.have.size, pelno: Z.pelno, blad: Z.blad, konce: Z.konce || 0, robi: Z.robi, urls: Z.urls.size, fale: { jest: !!F.dane, lib: !!window.Fale, ms: F.ms && +F.ms.toFixed(1), kl: F.kl, fps: KL.fps, spoz: KL.spoz, skok: Math.round(CG.skok), lekko: !!(F.rys && F.rys.lekko), blad: F.blad, z: lib ? lib.t.filter((x) => x.f).length : 0 }, miejsce: e && [e.usage, e.quota] }, from);
      return navigator.storage && navigator.storage.estimate ? void navigator.storage.estimate().then(w, () => w()) : w();
    }
    if (d.t === 'odswiez') { mem.put('wroc', { t: pos(), gra: PL.state === 'PLAYING' || PL.state === 'BUFFERING', noc, at: Date.now() }); return location.reload(); }   // nowa wersja ekranu bez zamykania Muzyki
    if (d.t === 'glos') {
      if (T && T.tvaudiocontrol) tv(() => { if (d.level != null) T.tvaudiocontrol.setVolume(Math.round(d.level * 100)); if (d.muted != null) T.tvaudiocontrol.setMute(!!d.muted); });
      readVol(); return state();
    }
    if (d.t === 'stop' && Date.now() - (zostaw[from] || 0) < 15000) { delete zostaw[from]; return send({ t: 'koniec', user: true, r: 'odłączono' }, from); }
    if (d.t === 'stop') { au.pause(); au.removeAttribute('src'); au.load(); PL.q = []; PL.i = -1; PL.state = 'IDLE'; send({ t: 'koniec', user: true, r: 'zatrzymano' }); awake(false); show('home'); return changed(true); }
    if (d.t === 'bib') {
      if (d.nr === 0) parts = { v: d.v, a: [] };
      if (!parts || parts.v !== d.v) return;
      parts.a[d.nr] = d.d;
      if (parts.a.filter((x) => x != null).length < d.ile) return;
      const l = JSON.parse(parts.a.join('')); parts = null; l.v = d.v;
      if (lib && lib.kt && (l.kt || 0) < lib.kt) return send({ t: 'maBib', b: d.v }, from);   // telefon ze starą listą nie cofa nowej
      const first = !lib; useLib(l); mem.put('bib', l); Z.sprzataj(); clearTimeout(Z.t); Z.t = setTimeout(Z.dalej, 3000);
      for (const x of PL.q) { const y = byId.get(x.i); if (y) { x.s = y.s || ''; x.c = cover(y); x.col = y.col; x.d = y.d || x.d; } }   // kolejka mogła przyjść przed biblioteką
      const p = PL.name && lib.p.find((y) => y.n === PL.name); if (p) PL.key = p.i; else if (PL.name === 'Wszystkie utwory') PL.key = 'all';
      if (!F.dane) F.id = null;
      shown = 0; render(first); changed();
      return send({ t: 'maBib', b: d.v }, from);
    }
    if (d.t !== 'media' || !d.m) return;
    const m = d.m, ok = () => { if (d.id != null && d.id >= 0) send({ t: 'odp', id: d.id, ok: true, r: 'MEDIA_STATUS' }, from); };
    if (m.type === 'LOAD' && m.ids) {      // własny, krótki zapis: same identyfikatory, resztę telewizor ma w bibliotece
      const ids = m.ids.split(' '), q = ids.map(mk); if (!q[m.i]) throw new Error('nie mam tego utworu');
      const c = q[m.i]; PL.q = q.filter(Boolean); PL.i = PL.q.indexOf(c); PL.sesja++; PL.mix = !!m.mix; bad = 0; PL.name = m.name || ''; PL.key = m.key || ''; if (m.repeatMode) PL.rep = m.repeatMode;
      load(m.currentTime || 0, m.autoplay !== false); hideAsk(); show('now');
    }
    else if (m.type === 'LOAD') {
      const q = m.queueData, items = (q && q.items) || [{ media: m.media }];
      PL.q = items.map(mkMedia); PL.i = Math.max(0, Math.min((q && q.startIndex) || 0, PL.q.length - 1)); PL.sesja++; PL.mix = false; bad = 0;
      PL.name = (q && q.name && q.name !== 'Muzyka' && q.name) || ''; const p = lib && lib.p.find((x) => x.n === PL.name); PL.key = p ? p.i : '';
      if (q && q.repeatMode) PL.rep = q.repeatMode;
      load(m.currentTime || (q && q.startTime) || 0, m.autoplay !== false); hideAsk(); show('now');
    }
    else if (!cur()) throw new Error('INVALID_MEDIA_SESSION_ID');
    else if (m.type === 'PLAY') toggle(true);
    else if (m.type === 'PAUSE') toggle(false);
    else if (m.type === 'SEEK') seek(m.currentTime || 0);
    else if (m.type === 'STOP') { au.pause(); PL.state = 'IDLE'; PL.idle = 'CANCELLED'; changed(true); }
    else if (m.type === 'QUEUE_UPDATE') {
      if (m.repeatMode) PL.rep = m.repeatMode;
      if (m.currentItemId != null) { const i = PL.q.findIndex((x) => x.n === m.currentItemId); if (i >= 0) { PL.i = i; load(m.currentTime || 0, true); } }
      else if (m.jump) step(m.jump);
      changed(true);
    }
    else if (m.type === 'KOLEJKA') {       // nowa kolejność bez przerywania tego, co gra
      const c = cur(), q = m.ids.split(' ').map((id, k) => (k === m.i && id === c.i ? c : mk(id))); if (q[m.i] !== c) throw new Error('gram już co innego');
      PL.q = q.filter(Boolean); PL.i = PL.q.indexOf(c); PL.mix = !!m.mix; changed(true);
    }
    else if (m.type === 'QUEUE_REMOVE') { const c = cur(), z = new Set(m.itemIds || []); PL.q = PL.q.filter((x) => x === c || !z.has(x.n)); PL.i = PL.q.indexOf(c); changed(true); }
    else if (m.type === 'QUEUE_INSERT') { const n = (m.items || []).map(mkMedia), b = m.insertBefore != null ? PL.q.findIndex((x) => x.n === m.insertBefore) : -1; if (b >= 0) { PL.q.splice(b, 0, ...n); if (b <= PL.i) PL.i += n.length; } else PL.q = PL.q.concat(n); changed(true); }
    else if (m.type !== 'GET_STATUS') throw new Error('INVALID_REQUEST');
    ok();
  }

  // ---------------------------------------------------------------- ekran: części
  const root = h('div', { id: 'tv' });
  const art = (src, c, s) => { const a = h('div', { class: 'art ' + (c || '') }, ic('note', s || 40)); if (src) pic(a, src); return a; };
  const pic = (a, src) => { if (a.__s === src) return; a.__s = src || ''; if (!src) { a.style.backgroundImage = ''; return cls(a, 'has', false); } const g = new Image(); g.onload = () => { if (a.__s === src) { a.style.backgroundImage = 'url("' + src + '")'; cls(a, 'has', true); } }; g.src = src; };
  const eq = () => h('span', { class: 'eq' }, h('i'), h('i'), h('i'));
  const btn = (n, s, c) => h('div', { class: 'btn ' + (c || '') }, ic(n, s));

  // tło z koloru okładki: dwie warstwy przenikają się przy zmianie
  const tints = (box, make) => { const l = [h('div', { class: box }), h('div', { class: box })]; let k = 0, last = ''; return { l, set(c) { const g = make(c); if (g === last) return; last = g; k = 1 - k; l[k].style.background = g; cls(l[k], 'on', true); cls(l[1 - k], 'on', false); } }; };

  const mosaic = (ids) => {   // okładka playlisty: cztery pierwsze utwory
    const x = ids.map((i) => byId.get(i)).filter((y) => y && y.c);
    if (x.length < 4) return art(cover(x[0]), '', 80);
    const a = h('div', { class: 'art mos has' }); for (let i = 0; i < 4; i++) { const p = h('i'); const s = cover(x[i]), g = new Image(); g.onload = () => { p.style.backgroundImage = 'url("' + s + '")'; }; g.src = s; a.append(p); } return a;
  };
  const colorOf = (ids) => { for (const i of ids) { const x = byId.get(i); if (x && x.col) return x.col; } return '#5a5a5a'; };

  // ---- szyna
  const RAIL = [['home', 'Strona główna', 'home'], ['all', 'Wszystkie utwory', 'lib'], ['now', 'Teraz gra', 'note'], ['noc', 'Tryb nocny', 'moon']];
  const rail = h('div', { id: 'rail' }, h('img', { class: 'logo', src: window.__LOGO || 'ikona.png' }), h('div', { class: 'name' }, 'FBC Muzyka'), h('ul', {}, ...RAIL.map((r) => h('li', {}, ic(r[2], 40), h('span', {}, r[1])))));
  // ---- strona główna
  const homeT = tints('tint', (c) => 'linear-gradient(' + shade(c, .62) + ',' + shade(c, .28) + ' 45%,#121212)');
  const shelvesEl = h('div', { class: 'shelves' });
  const home = h('div', { id: 'home', class: 'view' }, ...homeT.l, shelvesEl);
  // ---- playlista
  const listT = tints('tint', (c) => 'linear-gradient(' + shade(c, .8) + ',' + shade(c, .36) + ' 50%,#121212)');
  const L = { left: h('div', { class: 'left' }), rows: h('div', { class: 'rows' }) };
  const list = h('div', { id: 'list', class: 'view' }, ...listT.l, L.left, h('div', { class: 'win' }, L.rows));
  // ---- teraz gra
  const nowT = tints('bg', (c) => 'linear-gradient(120deg,' + shade(c, .92) + ',' + shade(c, .42) + ' 60%,' + shade(c, .2) + ')');
  const N = {
    from: h('p', { class: 'from cut' }), art: art('', 'main', 160), h1: h('h1'), al: h('p', { class: 'al cut' }), nx: h('p', { class: 'nx cut' }), ly: h('div'),
    c: h('span', { class: 'c' }), d: h('span', { class: 'd' }), fill: h('i'), knob: h('span', { class: 'k' }), thin: h('i'),
    mix: btn('shuffle', 42), prev: btn('prev', 52), play: btn('play', 58, 'big'), next: btn('next', 52), rep: btn('repeat', 42), words: btn('mic', 42), moon: btn('moon', 42), night: h('div', { class: 'nocT' }, h('p'), h('p')), queue: btn('queue', 42), fale: h('div', { class: 'fale' }),
  };
  N.prog = h('div', { class: 'prog' }, N.c, h('div', { class: 'b' }, N.fill), N.knob, N.d);
  const now = h('div', { id: 'now', class: 'view' }, ...nowT.l, N.from, N.art, h('div', { class: 'txt' }, N.h1, N.al, N.nx), h('div', { class: 'ly' }, N.ly), N.night, N.fale,
    h('div', { class: 'ctl' }, N.prog, h('div', { class: 'bs' }, N.mix, N.prev, N.play, N.next, N.rep, h('div', { class: 'side' }, N.words, N.moon, N.queue))), h('div', { class: 'thin' }, N.thin));
  // ---- pasek i komunikaty
  const B = { art: art('', '', 40), t: h('p', { class: 't cut' }), s: h('p', { class: 's cut' }), p: h('i'), ic: h('div', {}, ic('pause', 44)) };
  const bar = h('div', { id: 'bar' }, B.art, h('div', { class: 'm' }, B.t, B.s), eq(), B.ic, h('div', { class: 'p' }, B.p));
  const msg = h('div', { id: 'msg' });
  const empty = h('div', { id: 'empty' }, h('img', { src: window.__LOGO || 'ikona.png' }), h('h1', {}, 'Muzyka czeka na Twoje utwory'), h('p', {}, 'Otwórz Muzykę na laptopie lub telefonie i kliknij ikonkę telewizora. Utwory i playlisty pojawią się tutaj same.'));
  const askB = [h('span', {}, 'Zostań'), h('span', {}, 'Zamknij')];
  const ask = h('div', { id: 'ask' }, h('div', { class: 'box' }, h('h2', {}, 'Zamknąć Muzykę?'), h('div', { class: 'bts' }, ...askB)));
  root.append(home, list, now, rail, bar, empty, ask, msg);
  let msgT = 0;
  function say(t) { msg.textContent = t; cls(msg, 'on', true); clearTimeout(msgT); msgT = setTimeout(() => cls(msg, 'on', false), 4500); }

  // ---------------------------------------------------------------- gdzie jesteśmy i co jest zaznaczone
  let view = '', zone = 'main', railAt = 0, askAt = -1, lastKey = Date.now();
  const H = { sh: [], r: 0 }, Q = { key: '', ids: [], rows: [], i: 0, at: 'list', btn: 0, btns: [] }, C = { r: 1, c: 2 };
  const trail = [];
  function show(v, opt) {
    if (!lib && v !== 'now') v = 'home';
    if (v === 'now' && !cur()) return;
    if (view !== v) { if (view && !(opt && opt.back)) { if (view !== 'now') { trail.push(view); if (trail.length > 6) trail.shift(); } } view = v; }
    zone = 'main'; cls(home, 'on', v === 'home'); cls(list, 'on', v === 'list'); cls(now, 'on', v === 'now');
    if (v === 'now') { C.r = 1; C.c = 2; if (noc) hide(); else poke(); }
    focus();
  }
  function focus() {
    cls(rail, 'gone', view === 'now'); cls(rail, 'open', zone === 'rail');
    const at = view === 'home' ? 0 : view === 'list' && Q.key === 'all' ? 1 : view === 'now' ? 2 : -1;
    [...rail.querySelectorAll('li')].forEach((e, i) => { cls(e, 'f', zone === 'rail' && i === railAt); cls(e, 'cur', i === at); e.style.display = i >= 2 && !cur() ? 'none' : ''; });
    cls(bar, 'f', zone === 'bar'); cls(bar, 'on', view !== 'now' && !!cur());
    H.sh.forEach((s, i) => {
      cls(s.el, 'past', i < H.r); s.row.style.transform = 'translateX(' + -Math.max(0, Math.min(s.c, s.items.length - 5)) * 306 + 'px)';
      s.items.forEach((x, k) => { cls(x.el, 'f', view === 'home' && zone === 'main' && i === H.r && k === s.c); if (Math.abs(i - H.r) < 3 && k < s.c + 9 && x.draw) { x.draw(); x.draw = null; } });
    });
    shelvesEl.style.transform = 'translateY(' + -H.r * 500 + 'px)';
    const sel = H.sh[H.r] && H.sh[H.r].items[H.sh[H.r].c]; if (sel && view === 'home') homeT.set(sel.col);
    Q.btns.forEach((b, i) => cls(b, 'f', view === 'list' && zone === 'main' && Q.at === 'btn' && i === Q.btn));
    if (view === 'list') {
      const top = Math.max(0, Math.min(Q.i - 3, Q.rows.length - (cur() ? 8 : 9)));
      L.rows.style.transform = 'translateY(' + -top * 96 + 'px)';
      Q.rows.forEach((r, i) => { cls(r.el, 'f', zone === 'main' && Q.at === 'list' && i === Q.i); if (Math.abs(i - Q.i) < 14 && r.draw) { r.draw(); r.draw = null; } });
    }
    const lit = view === 'now' && zone === 'main' && !quiet();
    cls(N.prog, 'f', lit && C.r === 0);
    ctls().forEach((b, i) => cls(b, 'f', lit && C.r === 1 && i === C.c));
  }
  const ctls = () => [N.mix, N.prev, N.play, N.next, N.rep].concat(words(cur() && cur().i) && !noc ? [N.words] : [], [N.moon, N.queue]);
  // ---- sterowanie na ekranie „teraz gra” znika po chwili
  let hidT = 0;
  const quiet = () => now.classList.contains('cicho');
  const hide = () => { clearTimeout(hidT); cls(now, 'cicho', true); C.r = 1; C.c = 2; focus(); };
  function poke() { cls(now, 'cicho', false); clearTimeout(hidT); hidT = setTimeout(() => { if (view === 'now' && (noc || PL.state === 'PLAYING')) hide(); }, noc ? 5000 : 7000); }
  // ---- tryb nocny: czarny ekran i tylko przygaszony tekst (przy utworze bez słów sam tytuł). Wstecz wyłącza. Po ponownym otwarciu Muzyki jest wyłączony.
  let noc = false;
  function night(on) {
    if (on && !cur()) return;
    noc = on; cls(root, 'noc', on); cls(N.moon, 'lit', on); W.at = -2;
    if (on) { hideAsk(); if (view === 'now') hide(); else show('now'); say('Tryb nocny. Wstecz wyłącza.'); } else { cls(msg, 'on', false); if (view === 'now') poke(); }
    changed(); drawWords(pos()); send({ t: 'noc', on });
  }

  // ---------------------------------------------------------------- treść
  function card(o) {
    const a = h('div', { class: 'art' }, ic('note', 80));
    const el = h('div', { class: 'card' }, a, h('p', { class: 't cut' }, o.t), h('p', { class: 's cut' }, o.s));
    return { el, col: o.col, id: o.id, ok: o.ok, draw: () => { if (o.ids) { const m = mosaic(o.ids); el.replaceChild(m, el.firstChild); } else pic(a, o.src); } };
  }
  const song = (id, ids, name) => { const x = byId.get(id); return card({ id, t: x.t, s: x.s || '', src: cover(x), col: x.col, ok: () => playList(ids, ids.indexOf(id), name, '') }); };
  function render(first) {
    cls(empty, 'on', !lib); if (!lib) { view = ''; show('home'); return; }
    const keep = H.sh.map((s) => s.c), was = H.r; H.sh = []; clear(shelvesEl);
    const shelf = (title, items) => { if (!items.length) return; const row = h('div', { class: 'row' }, ...items.map((x) => x.el)); H.sh.push({ el: h('div', { class: 'shelf' }, h('h2', {}, title), row), row, items, c: 0 }); };
    const pls = lib.p.filter((p) => p.ids.some((i) => byId.has(i)));
    const list1 = [card({ t: 'Wszystkie utwory', s: utw(lib.t.length), ids: all(), col: colorOf(all()), ok: () => openList('all') })].concat(pls.map((p) => card({ t: p.n, s: utw(p.ids.length), ids: p.ids, col: colorOf(p.ids), ok: () => openList(p.i) })));
    shelf('Playlisty', list1);
    const ost = (mem.get('ostatnie') || []).filter((i) => byId.has(i));
    if (ost.length > 2) shelf('Ostatnio grane', ost.map((i) => song(i, ost, 'Ostatnio grane')));
    const nowe = lib.t.slice().sort((a, b) => String(b.ad || '').localeCompare(String(a.ad || ''))).slice(0, 20).map((x) => x.i);
    shelf('Ostatnio dodane', nowe.map((i) => song(i, nowe, 'Ostatnio dodane')));
    pls.slice(0, 6).forEach((p) => { const ids = p.ids.filter((i) => byId.has(i)); shelf(p.n, ids.slice(0, 20).map((i) => { const c = song(i, ids, p.n); c.ok = () => playList(ids, ids.indexOf(i), p.n, p.i); return c; })); });
    H.sh.forEach((s, i) => { s.c = Math.min(keep[i] || 0, s.items.length - 1); shelvesEl.append(s.el); });
    H.r = Math.min(was, H.sh.length - 1);
    if (view === 'list' && Q.key !== 'queue') openList(Q.key, true);
    if (first || !view) show(view || 'home'); else focus();
    marks();
  }
  function openList(key, stay) {
    const p = key === 'all' ? { n: 'Wszystkie utwory', ids: all() } : key === 'queue' ? { n: 'Kolejka', ids: PL.q.map((x) => x.i) } : lib.p.find((x) => x.i === key);
    if (!p) return show('home');
    const ids = key === 'queue' ? p.ids : p.ids.filter((i) => byId.has(i)), keepI = stay ? Q.i : 0;
    Q.key = key; Q.ids = ids; Q.name = p.n; clear(L.left); clear(L.rows);
    const sum = ids.reduce((a, i) => a + ((byId.get(i) || {}).d || 0), 0), play = btn('play', 50, 'big'), mix = btn('shuffle', 44);
    Q.btns = key === 'queue' ? [] : [play, mix];
    L.left.append(key === 'queue' ? art(cur() && cur().c, '', 120) : mosaic(ids), h('h1', {}, p.n), h('p', { class: 'info' }, key === 'queue' ? (PL.name ? 'Gra z: ' + PL.name : utw(PL.q.length)) : utw(ids.length) + ', ' + long(sum)), h('div', { class: 'acts' }, ...Q.btns));
    const src = key === 'queue' ? PL.q : ids.map((i) => byId.get(i));
    Q.rows = src.map((x, i) => {
      const id = x.i, a = art('', '', 28), m = words(id), po = x.po || (byId.get(id) || {}).po;
      const el = h('div', { class: 'tr' }, h('div', { class: 'n' }, String(i + 1)), a, h('div', { class: 'm' }, h('p', { class: 't cut' }, x.t), h('p', { class: 's cut' }, x.s || '')), m && h('div', { class: 'mic' }, ic('mic', 28)), po && h('div', { class: 'po' }, h('p', {}, po[0]), h('p', {}, po[1])), h('div', { class: 'd' }, mmss(x.d)));
      L.rows.append(el);
      return { el, id, n: x.n, draw: () => pic(a, key === 'queue' ? x.c : cover(x)) };
    });
    if (src.some((x) => x.po || (byId.get(x.i) || {}).po)) L.rows.append(h('div', { class: 'nar' }, 'Narodziny'));
    listT.set(key === 'queue' ? (cur() && (cur().col || (byId.get(cur().i) || {}).col)) || '#5a5a5a' : colorOf(ids));
    Q.i = Math.min(keepI, Math.max(0, Q.rows.length - 1)); Q.at = 'list'; Q.btn = 0;
    if (!stay) { const g = key === 'queue' ? PL.i : PL.key === key && cur() ? ids.indexOf(cur().i) : -1; if (g > 0) Q.i = g; show('list'); } else focus();
    marks();
  }
  // zaznacz grający utwór na listach
  function marks() {
    const c = cur(), id = c && c.i;
    cls(root, 'gra-teraz', PL.state === 'PLAYING');
    H.sh.forEach((s) => s.items.forEach((x) => cls(x.el, 'gra', !!x.id && x.id === id)));
    Q.rows.forEach((r, i) => { const on = !!c && (r.n ? r.n === c.n : r.id === id); if (r.on === on) return; r.on = on; cls(r.el, 'gra', on); const n = r.el.firstChild; clear(n); n.append(on ? eq() : String(i + 1)); });
    if (Q.btns[0]) setIc(Q.btns[0], c && PL.key === Q.key && PL.state !== 'PAUSED' && PL.state !== 'IDLE' ? 'pause' : 'play');
    if (Q.btns[1]) cls(Q.btns[1], 'lit', PL.mix && PL.key === Q.key);
  }

  // ---------------------------------------------------------------- odświeżanie po każdej zmianie w odtwarzaczu
  let shown = 0, noWords = !!mem.get('bezSlow');
  function changed(full) {
    const c = cur(), id = c && c.i;
    if (c && c.n !== shown) {
      shown = c.n; const x = byId.get(id) || {};
      N.h1.textContent = c.t; cls(N.h1, 'long', c.t.length > 34); N.al.textContent = c.s; pic(N.art, c.c); nowT.set(c.col || x.col || '#565656');
      B.t.textContent = c.t; B.s.textContent = c.s; pic(B.art, c.c); fillWords(id);
      N.night.children[0].textContent = c.t; N.night.children[1].textContent = c.s;
      if (view === 'now' && !noc) poke();
    }
    if (!c && noc) { noc = false; cls(root, 'noc', false); cls(N.moon, 'lit', false); send({ t: 'noc', on: false }); }
    if (!c) { shown = 0; if (view === 'now') show('home', { back: true }); }
    if (c) {
      const n = PL.rep === 'REPEAT_SINGLE' ? c : PL.q[PL.i + 1] || (PL.rep === 'REPEAT_OFF' ? null : PL.q[0]);
      clear(N.nx); if (n && n !== c) N.nx.append('Następny: ', h('b', {}, n.t));
      clear(N.from); if (PL.name) N.from.append(PL.key && PL.key !== 'all' ? 'Gra z playlisty ' : 'Gra z: ', h('b', {}, PL.name)); else N.from.append('Teraz gra');
      setIc(N.play, PL.state === 'PAUSED' || PL.state === 'IDLE' ? 'play' : 'pause'); setIc(B.ic, PL.state === 'PAUSED' || PL.state === 'IDLE' ? 'play' : 'pause');
      const sp = N.play.querySelector('.spin'); if (PL.state === 'BUFFERING' && !sp) spinT = spinT || setTimeout(() => { spinT = 0; if (PL.state === 'BUFFERING') { N.play.append(h('i', { class: 'spin' })); N.play.firstChild.style.opacity = 0; } }, 700); else if (PL.state !== 'BUFFERING' && sp) { sp.remove(); N.play.firstChild.style.opacity = ''; }
      cls(N.mix, 'lit', PL.mix); cls(N.rep, 'lit', PL.rep !== 'REPEAT_OFF'); setIc(N.rep, PL.rep === 'REPEAT_SINGLE' ? 'repeat1' : 'repeat');
      cls(N.words, 'lit', !noWords); N.words.style.display = words(id) && !noc ? '' : 'none'; cls(now, 'slowa', !!words(id) && !noWords && !noc); cls(now, 'maslowa', !!words(id));
    }
    if (PL.state === 'PAUSED' && view === 'now' && !noc) { cls(now, 'cicho', false); }
    awake(PL.state === 'PLAYING' || PL.state === 'BUFFERING');
    if (full && view === 'list' && Q.key === 'queue') openList('queue', true);
    marks(); focus(); tick();
    send({ t: 'media', s: media(full) });
    if (full) remember();
    X.zmiana();
  }
  let spinT = 0;

  // ---------------------------------------------------------------- tekst piosenki
  const W = { id: '', l: [], at: -1, el: [] };
  function fillWords(id) {
    W.id = id; W.l = []; W.at = -2; W.el = []; clear(N.ly); N.ly.style.transform = 'translateY(230px)';
    const w = words(id); if (!w) return;
    let end = 0;
    for (const x of w.l) {
      if (x[0] - end > (W.l.length ? 7 : 4)) W.l.push({ a: end + (W.l.length ? .6 : 0), b: x[0] - .35, gap: true });
      W.l.push({ a: x[0], b: x[1], w: x[2], bg: x[3] }); end = x[1];
    }
    for (const x of W.l) {
      const p = h('p', { class: x.gap ? 'gap' : x.bg ? 'bg2' : '' }); x.s = [];
      if (x.gap) { p.textContent = '•••'; } else x.w.forEach((y, k) => { if (k && !/-$/.test(x.w[k - 1][2])) p.append(' '); const s = h('span', {}, y[2]); p.append(s); x.s.push(s); });
      N.ly.append(p); W.el.push(p);
    }
  }
  function drawWords(t) {
    if (!W.l.length || view !== 'now' || (noWords && !noc)) return;
    let i = -1; for (let k = 0; k < W.l.length; k++) if (W.l[k].a <= t + .12) i = k; else break;
    if (i !== W.at) {
      W.at = i;
      W.el.forEach((p, k) => { cls(p, 'cur', k === i); cls(p, 'old', k < i); });
      const p = W.el[Math.max(0, i)]; N.ly.style.transform = 'translateY(' + ((noc ? 270 : 230) - p.offsetTop) + 'px)';
    }
    const x = W.l[i]; if (!x || x.gap) return;
    x.w.forEach((y, k) => { const on = y[0] <= t + .05; if (x.s[k].__on !== on) { x.s[k].__on = on; cls(x.s[k], 'y', on); } });
  }

  // ---------------------------------------------------------------- fale muzyczne
  // Rysuje je fale.js ze strony; dane (ok. 18 KB na utwór) leżą zaszyfrowane obok muzyki, a klucz jest w bibliotece.
  const F = { nie: !!mem.get('bezFal'), id: null, dane: null, rys: null, mem: new Map(), ms: 0, kl: 0, blad: '', st: '' };
  (function () { const s = document.createElement('script'); s.src = (window.__STRONA || 'https://muzyka.fbcontrol.pl/') + 'fale.js?v=' + WER; s.onload = () => { F.id = null; }; s.onerror = () => { F.blad = 'fale.js'; }; document.head.append(s); })();
  // AES-256 w trybie licznikowym (dane z AES-GCM), bo strona w telewizorze nie zawsze ma crypto.subtle
  const aes = (() => {
    const S = new Uint8Array(256); let p = 1, q = 1;
    do { p = (p ^ (p << 1) ^ (p & 128 ? 27 : 0)) & 255; q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9; S[p] = (q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4) ^ 99) & 255; } while (p !== 1);
    S[0] = 99; const x2 = (a) => ((a << 1) ^ (a & 128 ? 27 : 0)) & 255;
    const rozwin = (key) => {
      const w = new Uint8Array(240); w.set(key); let rc = 1;
      for (let i = 32; i < 240; i += 4) { let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]]; if (i % 32 === 0) { t = [S[t[1]] ^ rc, S[t[2]], S[t[3]], S[t[0]]]; rc = x2(rc); } else if (i % 32 === 16) t = t.map((v) => S[v]); for (let k = 0; k < 4; k++) w[i + k] = w[i - 32 + k] ^ t[k]; }
      return w;
    };
    const t = new Uint8Array(16);
    const blok = (w, s) => {   // szyfruje 16 bajtów w miejscu
      for (let k = 0; k < 16; k++) s[k] ^= w[k];
      for (let r = 1; r < 15; r++) {
        for (let k = 0; k < 16; k++) t[k] = S[s[(k + 4 * (k % 4)) % 16]];
        for (let k = 0; k < 16; k += 4) { const a = t[k], d = t[k + 1], e = t[k + 2], f = t[k + 3], m = a ^ d ^ e ^ f; if (r < 14) { s[k] = a ^ m ^ x2(a ^ d); s[k + 1] = d ^ m ^ x2(d ^ e); s[k + 2] = e ^ m ^ x2(e ^ f); s[k + 3] = f ^ m ^ x2(f ^ a); } else { s[k] = a; s[k + 1] = d; s[k + 2] = e; s[k + 3] = f; } }
        for (let k = 0; k < 16; k++) s[k] ^= w[r * 16 + k];
      }
      return s;
    };
    const ctr = (key, iv, ct, w) => {
      w = w || rozwin(key); const out = new Uint8Array(ct.length), s = new Uint8Array(16);
      for (let b = 0, c = 2; b < ct.length; b += 16, c++) {
        s.set(iv); s[12] = c >>> 24; s[13] = c >>> 16; s[14] = c >>> 8; s[15] = c; blok(w, s);
        for (let k = 0; k < 16 && b + k < ct.length; k++) out[b + k] = ct[b + k] ^ s[k];
      }
      return out;
    };
    ctr.rozwin = rozwin; ctr.blok = blok;
    return ctr;
  })();
  const zB64 = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  // Pełny AES-GCM (z podpisem) do krótkich wiadomości łącznika
  const gcm = (key) => {
    const w = aes.rozwin(key), H = new DataView(aes.blok(w, new Uint8Array(16)).buffer), h0 = H.getUint32(0), h1 = H.getUint32(4), h2 = H.getUint32(8), h3 = H.getUint32(12);
    const podpis = (iv, ct) => {
      const n = Math.ceil(ct.length / 16) * 16, u = new Uint8Array(n + 16), d = new DataView(u.buffer); u.set(ct); d.setUint32(n + 8, Math.floor(ct.length / 536870912)); d.setUint32(n + 12, (ct.length * 8) >>> 0);
      let a = 0, b = 0, c = 0, e = 0;
      for (let q = 0; q < u.length; q += 16) {
        const x = [a ^ d.getUint32(q), b ^ d.getUint32(q + 4), c ^ d.getUint32(q + 8), e ^ d.getUint32(q + 12)]; let v0 = h0, v1 = h1, v2 = h2, v3 = h3; a = b = c = e = 0;
        for (let i = 0; i < 128; i++) {
          if (x[i >> 5] >>> (31 - (i & 31)) & 1) { a ^= v0; b ^= v1; c ^= v2; e ^= v3; }
          const l = v3 & 1; v3 = v3 >>> 1 | v2 << 31; v2 = v2 >>> 1 | v1 << 31; v1 = v1 >>> 1 | v0 << 31; v0 = v0 >>> 1 ^ (l ? 0xe1000000 : 0);
        }
      }
      const s = new Uint8Array(16); s.set(iv); s[15] = 1; aes.blok(w, s); const o = new DataView(new ArrayBuffer(16)); [a, b, c, e].forEach((y, i) => o.setUint32(i * 4, y >>> 0)); const z = new Uint8Array(o.buffer); for (let i = 0; i < 16; i++) z[i] ^= s[i]; return z;
    };
    return {
      zamknij(txt) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = aes(null, iv, new TextEncoder().encode(txt), w), z = podpis(iv, ct), o = new Uint8Array(28 + ct.length); o.set(iv); o.set(ct, 12); o.set(z, 12 + ct.length); return o; },
      otworz(u) { const iv = u.subarray(0, 12), ct = u.subarray(12, u.length - 16), z = podpis(iv, ct); let zle = 0; for (let i = 0; i < 16; i++) zle |= z[i] ^ u[u.length - 16 + i]; return zle ? null : new TextDecoder().decode(aes(null, iv, ct, w)); },
    };
  };
  const doB64 = (u) => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

  // ---------------------------------------------------------------- łącznik: telewizor sam mówi telefonowi i laptopowi, co gra (30.12.2026)
  // Wcześniej wiedziało to tylko urządzenie połączone z nim w domowej sieci; gdy się rozłączyło, telefon pokazywał co innego niż telewizor.
  // Adres pokoju i klucz przysyła raz telefon albo laptop ({t:'lacznik'}); zasady wiadomości są w zdalnie.js.
  const X = { ws: null, k: null, sz: null, me: 'tv' + doB64(crypto.getRandomValues(new Uint8Array(9))) + '.' + doB64(crypto.getRandomValues(new Uint8Array(6))), znak: doB64(crypto.getRandomValues(new Uint8Array(9))), nr: new Set(), prob: 0, t: 0, ping: 0, pong: 0, gral: 0, sig: '', czas: 0, kiedy: 0, zm: 0, blad: '' };
  X.ustaw = (z) => { if (!z || !/^[\w-]{43}$/.test(z.r || '') || !/^[\w-]{43}$/.test(z.k || '')) return; if (X.k && X.k.r === z.r && X.k.k === z.k) return X.start(); X.k = { r: z.r, k: z.k }; mem.put('lacznik', X.k); X.sz = gcm(zB64(z.k)); X.koniec(); X.start(); };
  X.mow = (o) => { if (!X.sz || !X.ws || X.ws.readyState !== 1) return; o.i = X.me; o.n = 'Telewizor'; const t = doB64(X.sz.zamknij(JSON.stringify(o))); if (t.length < 60000) X.ws.send(t); };
  X.start = () => {
    clearTimeout(X.t); X.t = 0; if (!X.k || X.ws || document.hidden) return; if (!X.sz) X.sz = gcm(zB64(X.k.k));
    let s; try { s = X.ws = new WebSocket((window.__LACZNIK || 'wss://muzyka-lacznik.jarzynskimaciej.workers.dev/p/') + X.k.r); } catch (e) { X.blad = String(e); X.t = setTimeout(X.start, 30000); return; }
    X.ping = 0; X.pong = Date.now();
    s.onopen = () => { X.prob = 0; X.pong = Date.now(); X.sig = ''; X.mow({ t: 'jestem', w: WER }); X.powiedz(); };
    s.onmessage = (e) => { X.pong = Date.now(); if (e.data === '!') { X.ping = 0; return; } if (e.data === '-') return; try { X.odbierz(e.data); } catch (x) { X.blad = String(x); } };
    s.onclose = s.onerror = () => { if (X.ws !== s) return; X.ws = null; clearTimeout(X.t); X.t = setTimeout(X.start, Math.min(60000, 1000 << X.prob++)); };
  };
  X.koniec = () => { const s = X.ws; X.ws = null; if (s) { s.onclose = s.onerror = s.onmessage = null; s.close(); } };
  const REP = { REPEAT_OFF: 'off', REPEAT_ALL: 'all', REPEAT_SINGLE: 'one' };
  X.stan = () => { const c = cur(); if (!c || !c.i) return null; const q = PL.q.filter((x) => x.i); return { q: q.map((x) => x.i), o: 0, qi: q.indexOf(c), ctx: PL.key && PL.key !== 'all' && PL.key !== 'queue' ? { type: 'pl', id: PL.key, name: PL.name } : { type: 'all', name: PL.name || 'Wszystkie utwory' }, sh: PL.mix, rep: REP[PL.rep] || 'all', id: c.i, play: PL.state === 'PLAYING' || PL.state === 'BUFFERING', time: pos(), dur: dur(), tv: null, kind: 'tv' }; };
  X.zmiana = () => { if (PL.state === 'PLAYING' || PL.state === 'BUFFERING') X.gral = Date.now(); if (X.k && !X.zm) X.zm = setTimeout(X.powiedz, 120); };
  X.powiedz = (na) => {
    clearTimeout(X.zm); X.zm = 0; const s = X.stan(); if (!s || !(s.play || na === 'pytanie' || Date.now() - X.gral < 3 * 3600e3)) return;
    const g = [s.id, s.play, s.qi, s.sh, s.rep, s.q.join()].join('|'), mial = X.czas + (s.play ? (Date.now() - X.kiedy) / 1000 : 0); if (!na && g === X.sig && Math.abs(mial - s.time) < 1.2) return;
    X.sig = g; X.czas = s.time; X.kiedy = Date.now(); X.mow({ t: 'stan', s: s, k: X.znak, w: WER });
  };
  // Polecenia z aplikacji na telefonie, te same co w kanale telewizora. Poza powitaniem trzeba podać znak tego uruchomienia i nowy numer.
  X.gosc = new Map(); X.czesci = {};
  zdalni = (d, komu) => {
    if (komu === '*') { const t = Date.now(); let jest = false; X.gosc.forEach((at, k) => { if (t - at < 60000) jest = true; else X.gosc.delete(k); }); if (!jest) return; }
    X.mow({ t: 'tvo', do: komu, d: d, k: X.znak });
  };
  X.polecenie = (m) => {
    if (m.do !== X.me && m.do !== 'tv') return;
    let d = m.d; const od = 'r:' + m.i, witaj = !!d && (d.t === 'czesc' || d.t === 'stan');
    if (!witaj) { if (m.do !== X.me || m.k !== X.znak || X.nr.has(m.nr)) return; X.nr.add(m.nr); if (X.nr.size > 3000) X.nr = new Set(Array.from(X.nr).slice(-1000)); }
    X.gosc.set(od, Date.now());
    if (m.z) { const c = X.czesci[m.id] = X.czesci[m.id] || []; c[m.cz] = String(m.s); if (c.filter((x) => x != null).length < m.z) return; delete X.czesci[m.id]; d = JSON.parse(c.join('')); }
    try { order(d || {}, od); } catch (x) { console.error('polecenie', x); if (d && d.id != null) send({ t: 'odp', id: d.id, ok: false, r: String(x.message || x) }, od); }
  };
  X.odbierz = (d) => {
    const txt = X.sz.otworz(zB64(d)); if (!txt) return; const m = JSON.parse(txt); if (!m || m.i === X.me) return;
    if (m.t === 'tv') return X.polecenie(m);
    if (m.t === 'opis') return order({ t: 'diag' }, 'r:' + m.i);
    if (m.t === 'hej') return X.powiedz(true); if (m.t === 'slucham' && m.do === X.me) return X.powiedz('pytanie');
    if (m.t !== 'zrob' || m.do !== X.me || m.k !== X.znak || X.nr.has(m.nr)) return;
    X.nr.add(m.nr); setTimeout(() => X.powiedz(true), 250); setTimeout(() => X.powiedz(), 1500);
    if (m.c === 'graj') toggle(!!m.v); else if (m.c === 'przewin') seek(Number(m.v) || 0);
    else if (m.c === 'skocz') { const i = PL.q[m.qi] && PL.q[m.qi].i === m.id ? m.qi : PL.q.findIndex((x) => x.i === m.id); if (i >= 0) { PL.i = i; load(0, true); show('now'); } }
    else if (m.c === 'lista' || m.c === 'kolejka') {
      const c = cur(), q = (m.q || []).map((id, i) => (m.c === 'kolejka' && i === m.qi && c && c.i === id ? c : mk(id))), x = q[m.qi]; if (!x || (m.c === 'kolejka' && x !== c)) return;
      PL.q = q.filter(Boolean); PL.i = PL.q.indexOf(x); PL.mix = !!m.sh; for (const k in REP) if (REP[k] === m.rep) PL.rep = k;
      if (m.c === 'kolejka') return changed(true);
      PL.sesja++; bad = 0; PL.name = (m.ctx && String(m.ctx.name || '').slice(0, 80)) || ''; PL.key = m.ctx && m.ctx.type === 'pl' ? String(m.ctx.id) : m.ctx && m.ctx.type === 'all' ? 'all' : ''; load(Number(m.at) || 0, m.autoplay !== false); hideAsk(); show('now');
    }
  };
  setInterval(() => { const t = Date.now(), s = X.ws; if (!s) return; if (X.ping && t - X.ping > 7000) { X.koniec(); X.start(); } else if (!X.ping && s.readyState === 1 && t - X.pong > 25000) { X.ping = t; s.send('?'); } else if (s.readyState === 0 && t - X.pong > 20000) { X.koniec(); X.t = setTimeout(X.start, 15000); } }, 1000);

  function faleDla(id) {
    F.id = id; F.dane = null; cls(now, 'zfala', false);
    const x = byId.get(id); if (F.nie || !x || !x.f || !window.FalaTv) return;
    const daj = (b) => { F.mem.set(id, b); if (F.mem.size > 6) F.mem.delete(F.mem.keys().next().value); if (F.id !== id) return; F.dane = b; F.st = ''; if (!F.rys) F.rys = window.FalaTv(N.fale); F.rys.dane(b); F.g = null; cls(now, 'zfala', true); };
    if (F.mem.has(id)) return daj(F.mem.get(id));
    const r = new XMLHttpRequest(); r.open('GET', (window.__STRONA || 'https://muzyka.fbcontrol.pl/') + 'data/t/' + id + '.f?v=' + x.fv); r.responseType = 'arraybuffer'; r.timeout = 20000;
    r.onload = () => { try { const u = new Uint8Array(r.response), b = aes(zB64(x.f), u.subarray(69, 81), u.subarray(81, u.length - 16)); if (b[0] !== 70 || b[1] !== 65) throw new Error('klucz'); daj(b); } catch (e) { F.blad = String(e); } };
    r.onerror = r.ontimeout = () => { F.blad = 'sieć'; setTimeout(() => { if (F.id === id && !F.dane) F.id = null; }, 15000); }; r.send();
  }
  // Gładki zegar: czas odtwarzacza w tym telewizorze przeskakuje co kilkadziesiąt–kilkaset ms, a linia ma płynąć. Prawdziwy czas jest największym z ostatnich odczytów.
  const CG = { o: 0, w: [], id: '', skok: 0, last: -1, at: 0 };
  function gladko(ts) {
    const c = pos(), d = c - ts / 1000, id = (cur() || {}).i;
    if (c !== CG.last) { if (CG.at && c > CG.last && c - CG.last < 1) CG.skok = Math.max(CG.skok * .98, ts - CG.at); CG.last = c; CG.at = ts; }
    if (id !== CG.id || Math.abs(d - CG.o) > .6) { CG.id = id; CG.w = [[ts, d]]; CG.o = d; return c; }
    const w = CG.w; while (w.length && w[0][0] < ts - 1500) w.shift(); while (w.length && w[w.length - 1][1] <= d) w.pop(); w.push([ts, d]);
    const cel = w[0][1]; CG.o += Math.abs(cel - CG.o) > .12 ? cel - CG.o : (cel - CG.o) * .06; return CG.o + ts / 1000;
  }
  // Licznik płynności: ile klatek na sekundę i ile z nich spóźnionych (podgląd w „diag”)
  const KL = { p: 0, n: 0, zle: 0, od: 0, fps: 0, spoz: 0 };
  function rysujFale(ts) {
    if (KL.p) { KL.n++; if (ts - KL.p > 26) KL.zle++; } KL.p = ts; if (ts - KL.od > 4000) { KL.fps = Math.round(KL.n * 1000 / (ts - KL.od)); KL.spoz = KL.zle; KL.n = KL.zle = 0; KL.od = ts; if (F.dane && F.rys && F.g && KL.fps && KL.fps < 38) F.wolno = (F.wolno || 0) + 1; else F.wolno = 0; if (F.wolno > 3 && !F.rys.lekko) { F.rys.lekko = true; F.st = ''; } }
    const c = cur(); if (view !== 'now' || !c) return;
    if (F.id !== c.i) faleDla(c.i);
    if (!F.dane) return;
    const gra = PL.state === 'PLAYING' && !want, st = noc ? 'noc' : now.classList.contains('slowa') ? 'slowa' : 'dzien';
    if (F.st !== st) { F.st = st; F.rys.noc = noc; F.rys.mel = noc ? '255,190,120' : '232,190,96'; F.rys.rozmiar(noc ? 1400 : 1920, noc ? 230 : st === 'slowa' ? 220 : 330); F.g = null; }
    const t = gladko(ts); if (!gra && F.g === false && Math.abs(t - F.t) < .02) return; F.g = gra; F.t = t;
    const a = performance.now(); F.rys.klatka(gra ? t : pos(), gra); F.ms = F.ms * .95 + (performance.now() - a) * .05; F.kl++;
  }

  // ---------------------------------------------------------------- zegar
  function tick() {
    const d = dur(), t = pos(), f = d ? Math.min(1, t / d) : 0, x = 'scaleX(' + f.toFixed(4) + ')';
    if (view === 'now') { N.fill.style.transform = N.thin.style.transform = x; N.knob.style.marginLeft = f * 1420 - 12 + 'px'; const a = mmss(t), b = mmss(d); if (N.c.textContent !== a) N.c.textContent = a; if (N.d.textContent !== b) N.d.textContent = b; }
    else B.p.style.transform = x;
  }
  setInterval(tick, 500);
  // Strażnik: przy graniu z pamięci ten telewizor nie zgłasza końca utworu (staje ułamek sekundy przed końcem). Gdy czas stoi, idziemy dalej sami.
  let stoi = 0, bylo = -1;
  setInterval(() => {
    if (PL.state !== 'PLAYING' || want) { stoi = 0; bylo = -1; return; }
    const t = au.currentTime, d = dur(); if (Math.abs(t - bylo) > .01) { bylo = t; stoi = 0; return; }
    stoi++;
    if (d && t > d - 1.2 && stoi >= 2) { stoi = 0; bylo = -1; Z.konce = (Z.konce || 0) + 1; step(1, true); }
    else if (stoi === 12) { if (str) str.karm(); }
    else if (stoi >= 24) { stoi = 0; bylo = -1; Z.blad = 'stanęło w ' + t.toFixed(1) + ' z ' + d.toFixed(1); broken(); }
  }, 250);
  (function frame(ts) { if (view === 'now' && W.l.length && PL.state === 'PLAYING') drawWords(pos()); try { rysujFale(ts || 0); } catch (e) { F.blad = String(e); F.nie = true; F.dane = null; } requestAnimationFrame(frame); })();
  setInterval(() => { if (PL.state === 'PLAYING') send({ t: 'media', s: media(false) }); }, 10000);
  setInterval(() => { if (PL.state === 'PLAYING' && view !== 'now' && askAt < 0 && Date.now() - lastKey > (noc ? 15000 : 60000)) show('now'); }, 5000);   // jak w Spotify: po chwili wraca ekran utworu

  // ---------------------------------------------------------------- pilot
  function hideAsk() { askAt = -1; cls(ask, 'on', false); }
  function showAsk() { askAt = 0; cls(ask, 'on', true); askB.forEach((b, i) => cls(b, 'f', i === 0)); }
  const leave = () => { send({ t: 'koniec', user: false, r: 'zamknięty na telewizorze' }); setTimeout(() => { if (T) tv(() => T.application.getCurrentApplication().exit()); else console.log('koniec'); }, 150); };
  function key(k) {
    lastKey = Date.now();
    if (k === 'pp') return pokeNow(), toggle(); if (k === 'play') return pokeNow(), toggle(true); if (k === 'pause' || k === 'stop') return pokeNow(), toggle(false);
    if (k === 'nx') return pokeNow(), step(1); if (k === 'pv') return pokeNow(), step(-1); if (k === 'ff') return pokeNow(), seek(pos() + 10); if (k === 'rw') return pokeNow(), seek(pos() - 10);
    if (askAt >= 0) {
      if (k === 'left' || k === 'right') { askAt = k === 'right' ? 1 : 0; askB.forEach((b, i) => cls(b, 'f', i === askAt)); }
      else if (k === 'ok') { const x = askAt; hideAsk(); if (x === 1) leave(); } else if (k === 'back') hideAsk();
      return;
    }
    if (!lib && view !== 'now') { if (k === 'back') showAsk(); return; }
    if (zone === 'rail') return keyRail(k);
    if (zone === 'bar') { if (k === 'ok' || k === 'right') show('now'); else if (k === 'up' || k === 'back') { zone = 'main'; focus(); } else if (k === 'left') { zone = 'rail'; railAt = 2; focus(); } return; }
    if (view === 'home') return keyHome(k); if (view === 'list') return keyList(k); if (view === 'now') return keyNow(k);
  }
  const pokeNow = () => { if (view === 'now' && !noc) poke(); };
  const openRail = () => { zone = 'rail'; railAt = view === 'list' && Q.key === 'all' ? 1 : 0; focus(); };
  function keyRail(k) {
    const n = cur() ? 4 : 2;
    if (k === 'up') railAt = Math.max(0, railAt - 1); else if (k === 'down') railAt = Math.min(n - 1, railAt + 1);
    else if (k === 'right') zone = 'main'; else if (k === 'back') return showAsk();
    else if (k === 'ok') { if (railAt === 0) { H.r = 0; return show('home'); } if (railAt === 1) return openList('all'); if (railAt === 3) return night(true); return show('now'); }
    focus();
  }
  function keyHome(k) {
    const s = H.sh[H.r];
    if (k === 'left') { if (!s.c) return openRail(); s.c--; } else if (k === 'right') s.c = Math.min(s.items.length - 1, s.c + 1);
    else if (k === 'up') { if (H.r) H.r--; } else if (k === 'down') { if (H.r < H.sh.length - 1) H.r++; else if (cur()) zone = 'bar'; }
    else if (k === 'ok') return s.items[s.c].ok();
    else if (k === 'back') { if (H.r || s.c) { H.r = 0; H.sh[0].c = 0; } else return showAsk(); }
    focus();
  }
  function keyList(k) {
    if (k === 'back') { const p = trail.pop(); return Q.key === 'queue' && cur() ? show('now') : show(p === 'list' || !p ? 'home' : p, { back: true }); }
    if (Q.at === 'btn') {
      if (k === 'left') { if (!Q.btn) return openRail(); Q.btn--; } else if (k === 'right') { if (Q.btn < Q.btns.length - 1) Q.btn++; else Q.at = 'list'; }
      else if (k === 'ok') { if (Q.btn === 1) return playList(Q.ids, null, Q.name, Q.key, true); if (cur() && PL.key === Q.key) return toggle(); return playList(Q.ids, 0, Q.name, Q.key); }
    } else {
      if (k === 'left') { if (Q.btns.length) Q.at = 'btn'; else return openRail(); }
      else if (k === 'up') Q.i = Math.max(0, Q.i - 1); else if (k === 'down') { if (Q.i < Q.rows.length - 1) Q.i++; else if (cur()) zone = 'bar'; }
      else if (k === 'ok' && Q.rows[Q.i]) { if (Q.key === 'queue') { PL.i = Q.i; load(0, true); return show('now'); } return playList(Q.ids, Q.i, Q.name, Q.key); }
    }
    focus();
  }
  let seekT = 0, seekTo = 0;
  function keyNow(k) {
    if (noc) {
      if (k === 'back') return night(false);
      if (quiet()) { if (k === 'ok') return toggle(); if (k === 'left') return step(-1); if (k === 'right') return step(1); }
    }
    if (k === 'back') { const p = trail.pop(); return show(p || 'home', { back: true }); }
    if (quiet()) { poke(); if (k === 'ok') return toggle(); C.r = 1; C.c = 2; return focus(); }
    poke();
    if (k === 'up') C.r = 0; else if (k === 'down') { if (C.r === 0) C.r = 1; else return openList('queue'); }
    else if (C.r === 0) {
      if (k === 'ok') return toggle();
      // kolejne naciśnięcia sumują się; przewinięcie rusza po krótkiej chwili
      const d = k === 'right' ? 10 : -10; seekTo = Math.max(0, Math.min(dur() - 2, (seekT ? seekTo : pos()) + d));
      clearTimeout(seekT); seekT = setTimeout(() => { seekT = 0; seek(seekTo); }, 350);
      const f = dur() ? seekTo / dur() : 0; N.fill.style.transform = 'scaleX(' + f + ')'; N.knob.style.marginLeft = f * 1420 - 12 + 'px'; N.c.textContent = mmss(seekTo); return;
    }
    else {
      const l = ctls();
      if (k === 'left') C.c = Math.max(0, C.c - 1); else if (k === 'right') C.c = Math.min(l.length - 1, C.c + 1);
      else if (k === 'ok') {
        const b = l[C.c];
        if (b === N.play) return toggle(); if (b === N.prev) return step(-1); if (b === N.next) return step(1); if (b === N.mix) return mixRest(!PL.mix);
        if (b === N.rep) { PL.rep = PL.rep === 'REPEAT_OFF' ? 'REPEAT_ALL' : PL.rep === 'REPEAT_ALL' ? 'REPEAT_SINGLE' : 'REPEAT_OFF'; return changed(true); }
        if (b === N.words) { noWords = !noWords; mem.put('bezSlow', noWords); W.at = -2; changed(); return drawWords(pos()); }
        if (b === N.moon) return night(!noc);
        return openList('queue');
      }
    }
    focus();
  }
  const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 10009: 'back', 27: 'back', 8: 'back', 10252: 'pp', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw', 10233: 'nx', 10232: 'pv' };
  // Pilot Samsunga przy jednym naciśnięciu potrafi wysłać klawisz dwa razy (co ok. 150 ms), a drugie OK zatrzymywało dopiero co wybrany utwór.
  // Dlatego powtórki liczą się tylko przy strzałkach (przewijanie list), a OK, Wstecz i klawisze odtwarzania działają raz na naciśnięcie.
  const dol = {}, STRZ = { left: 1, right: 1, up: 1, down: 1, ff: 1, rw: 1 }; let okAt = 0;
  addEventListener('keydown', (e) => {
    const k = KEYS[e.keyCode]; if (!k) return; e.preventDefault();
    const t = Date.now(), rep = e.repeat || (dol[k] && t - dol[k] < 700); dol[k] = t;
    if (rep && (!STRZ[k] || (view === 'now' && noc && (k === 'left' || k === 'right')))) return;
    if (k === 'ok') { if (t - okAt < 350) return; okAt = t; }
    try { key(k); } catch (x) { console.error('pilot', k, x); }
  });
  addEventListener('keyup', (e) => { const k = KEYS[e.keyCode]; if (k) delete dol[k]; });
  if (T && T.tvinputdevice) for (const n of ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'MediaTrackPrevious', 'MediaTrackNext']) tv(() => T.tvinputdevice.registerKey(n));

  // Przejście na inną aplikację lub HDMI: telewizor i tak wstrzymuje aplikację, więc zatrzymujemy grzecznie i po powrocie gramy dalej.
  let paused = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (PL.state === 'PLAYING' || PL.state === 'BUFFERING') { paused = true; toggle(false); } X.koniec(); }
    else { if (paused) { paused = false; toggle(true); } if (!ws || ws.readyState > 1) connect(); else send(hello()); X.start(); }
  });

  // ---------------------------------------------------------------- start
  useLib(mem.get('bib'));
  const old = mem.get('stan');
  if (lib && old && old.q && old.q.length) { PL.q = old.q.map(mk).filter(Boolean); PL.i = Math.max(0, Math.min(old.i, PL.q.length - 1)); PL.rep = old.rep || 'REPEAT_ALL'; PL.mix = !!old.mix; PL.name = old.name || ''; PL.key = old.key || ''; if (PL.q.length) PL.state = 'PAUSED'; }
  document.body.append(root); const zPamieci = Z.start(); zPamieci.then(() => { Z.sprzataj(); if (PL.state === 'PAUSED') Z.t = setTimeout(Z.dalej, 4000); });
  const st = document.getElementById('start'); if (st) st.remove();
  render(true); if (cur()) changed(false);
  const wr = mem.get('wroc'); if (wr) { mem.put('wroc', null); if (cur() && Date.now() - wr.at < 60000) { const dalej = () => { load(wr.t, wr.gra); show('now'); if (wr.noc) night(true); }; Promise.race([zPamieci, new Promise((ok) => setTimeout(ok, 700))]).then(dalej); } }
  connect(); X.k = mem.get('lacznik'); if (!X.k && lib && lib.z) X.ustaw(lib.z); else X.start();
  // Nowy ekran sam się wczytuje, gdy nic nie gra (dawniej dopiero po zamknięciu Muzyki na telewizorze).
  setInterval(() => { if (PL.state === 'PLAYING' || PL.state === 'BUFFERING' || Date.now() - lastKey < 600000) return; const x = new XMLHttpRequest(); x.open('GET', (window.__BAZA || 'https://muzyka.fbcontrol.pl/tv/samsung/') + 'aplikacja.js?t=' + Date.now()); x.onload = () => { const m = x.status === 200 && x.responseText.match(/const WER = '([\d.]+)'/); if (m && parseFloat(m[1]) > parseFloat(WER) && PL.state !== 'PLAYING') { mem.put('wroc', { t: pos(), gra: false, noc, at: Date.now() }); location.reload(); } }; x.send(); }, 1800000);
  window.__fbc = { WER, PL, F, X, gcm, aes, key, order, hello, get view() { return view; }, get zone() { return zone; }, get lib() { return lib; } };
})();
