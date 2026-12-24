// Teksty piosenek z podświetlaniem śpiewanego słowa (jak w Spotify).
// Plik data/t/<id>.l (zaszyfrowany): { v: 1, l: [[początek, koniec, [[początek, koniec, 'słowo'], …], 1 = drugi głos], …] }, czasy w sekundach.
// W index.json utwór z tekstem ma pole l (wersja tekstu). Tekst leży na urządzeniu, więc działa też bez internetu.
const LEAD = 0.12;        // wiersz przewija się odrobinę przed śpiewem
const GAP = 7;            // dłuższa przerwa bez śpiewu dostaje trzy kropki
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// app: { h, ic, kvGet, kvPut, kvDel, curId, title, sub, time(), playing(), seekTo, buttons(), visible(), onOpen(), onChange() }
export function createLyrics(app) {
  const { h, ic } = app;
  const mem = new Map();             // id → wiersze
  let vers = {}, shown = null, raf = 0, wake = null;
  const views = [];                  // karta w odtwarzaczu i pełny ekran

  // -------------------------------------------------------------- dane
  const ly = { ready: false };
  ly.init = async () => { vers = (await app.kvGet('lyrics')) || {}; ly.ready = true; };
  ly.has = (id) => !!vers[id];
  ly.ver = (id) => vers[id] || 0;
  ly.put = async (id, u, data) => { await app.kvPut('l:' + id, data); vers[id] = u; mem.delete(id); await app.kvPut('lyrics', vers); };
  ly.drop = async (id) => { if (!vers[id]) return; delete vers[id]; mem.delete(id); await app.kvDel('l:' + id); await app.kvPut('lyrics', vers); };
  async function load(id) {
    if (mem.has(id)) return mem.get(id);
    const d = vers[id] ? await app.kvGet('l:' + id) : null;
    const out = [];
    let end = 0;
    for (const [a, b, w, bg] of (d && d.l) || []) {
      if (a - end > (out.length ? GAP : 4)) out.push({ gap: true, a: end + (out.length ? 0.6 : 0), b: a - 0.35 });
      out.push({ a, b, w: w.map(([s, e, t]) => ({ s, e, t })), bg: !!bg });
      end = b;
    }
    mem.set(id, out);
    return out;
  }

  // -------------------------------------------------------------- widok (lista wierszy)
  function createView({ at, cls }) {
    const box = h('div', { class: 'ly-scroll ' + cls, tabindex: -1 });
    const v = { box, id: null, items: [], cur: -1, word: null, follow: true, idle: 0 };
    v.fill = (id, items) => {
      v.id = id; v.items = items; v.cur = -1; v.word = null; v.follow = true;
      box.replaceChildren(...items.map((it) => {
        if (it.gap) return h('p', { class: 'ly-gap', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {}));
        const p = h('p', { class: 'ly-l' + (it.bg ? ' bg' : '') });
        it.w.forEach((w, k) => { if (k && !/-$/.test(it.w[k - 1].t)) p.append(' '); p.append(h('span', { class: 'ly-w' }, w.t)); });
        return p;
      }));
      v.spans = items.map((it, i) => (it.gap ? [...box.children[i].children] : [...box.children[i].querySelectorAll('.ly-w')]));
      box.scrollTop = 0;
      v.draw(app.time(), true);
    };
    v.snap = (smooth) => {
      const p = box.children[Math.max(0, v.cur)];
      if (!p || !box.clientHeight) return;
      box.scrollTo({ top: Math.max(0, p.offsetTop - box.clientHeight * at), behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
    };
    v.draw = (t, jump) => {
      const L = v.items;
      if (!L.length) return;
      let i = v.cur >= 0 && L[v.cur].a <= t + LEAD ? v.cur : -1;
      while (i + 1 < L.length && L[i + 1].a <= t + LEAD) i++;
      if (i !== v.cur) {
        const was = v.cur;
        v.cur = i;
        for (let k = 0; k < L.length; k++) {
          const c = box.children[k].classList;
          c.toggle('on', k === i); c.toggle('past', k < i);
        }
        if (was >= 0 && L[was] && !L[was].gap) for (const s of v.spans[was]) { s.classList.remove('sung', 'now'); s.style.removeProperty('--p'); }
        if (v.follow) v.snap(!jump && Math.abs(i - was) < 4);
      }
      if (i < 0) return;
      const it = L[i], S = v.spans[i];
      if (it.gap) {
        const p = Math.max(0, Math.min(1, (t - it.a) / Math.max(0.1, it.b - it.a)));
        S.forEach((s, k) => s.style.setProperty('--p', Math.max(0, Math.min(1, p * 3 - k)).toFixed(3)));
        return;
      }
      it.w.forEach((w, k) => {
        const s = S[k], done = t >= w.e, now = !done && t >= w.s;
        if (s.classList.contains('sung') !== done) s.classList.toggle('sung', done);
        if (s.classList.contains('now') !== now) s.classList.toggle('now', now);
        if (now) s.style.setProperty('--p', ((t - w.s) / Math.max(0.05, w.e - w.s) * 100).toFixed(1) + '%');
      });
    };
    box.addEventListener('click', (e) => {
      const p = e.target.closest('.ly-l');
      if (!p || cls === 'mini') return;
      const it = v.items[[...box.children].indexOf(p)];
      v.follow = true; ly.sync();
      app.seekTo(Math.max(0, it.a - 0.05));
      v.draw(app.time(), false); v.snap(true);
    });
    views.push(v);
    return v;
  }

  // -------------------------------------------------------------- karta w odtwarzaczu
  const mini = createView({ at: 0.3, cls: 'mini' });
  const card = h('section', { class: 'ly-card', role: 'button', tabindex: 0, 'aria-label': 'Tekst piosenki, otwórz na cały ekran',
    onclick: () => ly.open(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ly.open(); } } },
    h('header', {}, h('b', {}, 'Tekst'), h('span', { class: 'ly-exp' }, ic('expand', 18))), mini.box);
  ly.card = (id) => (id && vers[id] ? card : null);

  // -------------------------------------------------------------- cały ekran
  const big = createView({ at: 0.34, cls: 'big' });
  const back = h('button', { class: 'pill sm ly-back', hidden: true, onclick: () => { big.follow = true; ly.sync(); big.snap(true); } }, 'Wróć do śpiewanego miejsca');
  const none = h('p', { class: 'ly-none', hidden: true }, 'Ten utwór nie ma tekstu.');
  const full = h('div', { class: 'lyr', id: 'lyr', hidden: true, role: 'dialog', 'aria-label': 'Tekst piosenki' },
    h('header', { class: 'ly-top' }, h('button', { class: 'iconbtn', 'aria-label': 'Zamknij tekst', onclick: () => history.back() }, ic('down', 30)),
      h('div', { class: 'ly-name' }, h('b', {}), h('span', {})), h('span', { class: 'ly-pad' })),
    h('div', { class: 'ly-mid' }, big.box, none, back),
    h('footer', { class: 'ly-foot' }, app.buttons()));
  ly.el = full;
  ly.sync = () => { back.hidden = big.follow; };
  const loose = () => { if (big.items.length) { big.follow = false; big.idle = Date.now(); ly.sync(); } };
  big.box.addEventListener('wheel', loose, { passive: true });
  big.box.addEventListener('touchmove', loose, { passive: true });

  ly.isOpen = () => !full.hidden;
  ly.open = () => {
    if (!full.hidden || !app.curId()) return;
    full.hidden = false;
    app.onOpen();
    big.id = null; ly.render();
    screen(true);
  };
  ly.close = () => { full.hidden = true; screen(false); };
  // Śpiewając, nikt nie dotyka telefonu, więc ekran sam by zgasł.
  async function screen(on) {
    try {
      if (on && !wake && 'wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); if (full.hidden) wake.release(); }
      else if (!on && wake) await wake.release();
    } catch { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (ly.isOpen()) screen(true); ly.kick(); } });

  // -------------------------------------------------------------- odświeżanie
  ly.render = async () => {
    const id = app.curId();
    const [b, s] = full.querySelectorAll('.ly-name > *');
    b.textContent = id ? app.title(id) : ''; s.textContent = id ? app.sub(id) : '';
    shown = id;
    const items = id ? await load(id) : [];
    if (shown !== id) return;
    none.hidden = items.length > 0; big.box.hidden = !items.length;
    if (mini.id !== id || mini.items !== items) mini.fill(id, items);
    if (ly.isOpen() && (big.id !== id || big.items !== items)) { big.fill(id, items); ly.sync(); }
    if (card.isConnected) mini.snap();
    ly.kick();
  };
  const seen = () => document.visibilityState === 'visible' && (ly.isOpen() || (card.isConnected && app.visible()));
  const step = () => {
    raf = 0;
    if (!seen()) return;
    const t = app.time();
    if (ly.isOpen()) {
      if (!big.follow && app.playing() && Date.now() - big.idle > 6000) { big.follow = true; ly.sync(); big.snap(true); }
      big.draw(t);
    } else mini.draw(t);
    if (app.playing()) raf = requestAnimationFrame(step);
  };
  ly.kick = () => { if (!raf && seen()) raf = requestAnimationFrame(step); };
  return ly;
}
