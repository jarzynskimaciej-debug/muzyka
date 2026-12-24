// Duży ekran: „FBControl Player” na telewizorze (aplikacja z android-tv/, w oknie WebView).
// Ten sam odtwarzacz co na telefonie, inny wygląd i sterowanie pilotem:
//   ◀ ▶ poprzednia / następna piosenka (przytrzymanie przewija), OK pauza, ▲ ▼ lista, Wstecz zamyka listę.
// Klawisze przychodzą z aplikacji (window.__pilot) albo ze zwykłej klawiatury (do testów).
import * as K from './crypto.js?v=1.5.1';
import { checkCode } from './ekran-kod.js?v=1.5.1';

const N = window.FBTV || null;   // most do aplikacji: listen(), stop(), mode(), awake(), exit()
const css = document.createElement('link');
css.rel = 'stylesheet'; css.href = 'ekran.css?v=1.5.1';
document.head.append(css);
document.documentElement.classList.add('duzy');

export function createEkran(app) {
  const { S, h, ic, fmt } = app;
  let el = null, open = false, col = 0, li = 0, ti = 0, lists = [], lastId = null, idleT = 0, held = false;
  const $ = (s) => el.querySelector(s);

  // -------------------------------------------------------------- ekran odtwarzania
  function mount() {
    el = h('div', { class: 'ek', 'data-tint': '' },
      h('div', { class: 'ek-drift' },
        h('header', { class: 'ek-top' }, h('img', { src: 'icons/fbc.svg', alt: '' }), h('b', {}, 'FBControl Player'), h('span', { class: 'ek-ctx' })),
        h('div', { class: 'ek-now' },
          h('img', { class: 'ek-art', alt: '' }),
          h('div', { class: 'ek-txt' },
            h('h1', { class: 'ek-title' }), h('p', { class: 'ek-sub' }),
            h('div', { class: 'ek-line' }, h('i', {})),
            h('div', { class: 'ek-times' }, h('span', { class: 'ek-cur' }, '0:00'), h('span', { class: 'ek-state' }), h('span', { class: 'ek-dur' }, '0:00')),
            h('p', { class: 'ek-next' }))),
        h('footer', { class: 'ek-hint' }, key('◀ ▶', 'zmiana piosenki'), key('OK', 'pauza'), key('▲ ▼', 'playlisty'), key('▶ dłużej', 'przewijanie'))),
      h('div', { class: 'ek-list', hidden: true }, h('div', { class: 'ek-col a' }), h('div', { class: 'ek-col b' })));
    document.body.append(el);
    if (N) { N.stop(); N.mode('player'); }
    wake(); render();
    if (!app.curId()) openList();
  }
  const key = (k, t) => h('span', {}, h('kbd', {}, k), t);

  function render() {
    if (!el) return;
    const id = app.curId(), m = id && S.tracks.get(id), on = app.isPlaying();
    el.classList.toggle('gra', on);
    if (N) N.awake(on);
    if (!m) { $('.ek-title').textContent = 'Wybierz playlistę'; $('.ek-sub').textContent = S.tracks.size ? '' : 'Pobieram bibliotekę…'; $('.ek-art').hidden = true; return; }
    if (id !== lastId || $('.ek-art').dataset.src !== app.coverUrl(id)) {
      lastId = id;
      const a = $('.ek-art'); a.hidden = false; a.src = app.coverUrl(id); a.dataset.src = app.coverUrl(id);
      el.dataset.tint = id; el.style.setProperty('--tint', app.colorOf(id));
    }
    $('.ek-title').textContent = m.title;
    $('.ek-sub').textContent = [m.artist, m.album].filter(Boolean).join(', ');
    $('.ek-ctx').textContent = S.ctx ? S.ctx.name + (S.shuffle ? ', losowo' : '') : '';
    $('.ek-state').textContent = on ? '' : 'Pauza';
    const nx = S.tracks.get(S.queue[(S.qi + 1) % (S.queue.length || 1)]);
    $('.ek-next').textContent = nx && S.queue.length > 1 ? 'Następna: ' + nx.title : '';
    time();
  }
  function time() {
    if (!el) return;
    const d = app.curDur(), t = app.curTime();
    $('.ek-cur').textContent = fmt(t); $('.ek-dur').textContent = fmt(d);
    $('.ek-line i').style.transform = `scaleX(${d ? Math.min(1, t / d) : 0})`;
  }
  // Po chwili bez pilota znikają podpowiedzi, a obraz przygasa i powoli wędruje (żeby nie wypalić ekranu).
  function wake() {
    el.classList.remove('spi', 'cicho');
    clearTimeout(idleT);
    idleT = setTimeout(() => { el.classList.add('cicho'); idleT = setTimeout(() => { if (open) closeList(); el.classList.add('spi'); }, 80000); }, 10000);
  }

  // -------------------------------------------------------------- lista
  function openList() {
    lists = [{ ctx: { type: 'all', name: 'Wszystkie utwory' }, ids: app.libIds() },
      ...app.playlists().map((p) => ({ ctx: { type: 'pl', id: p.id, name: p.name }, ids: app.plIds(p) }))].filter((x) => x.ids.length);
    if (!lists.length) return app.toast('Pobieram bibliotekę, chwilę to potrwa.');
    open = true;
    li = Math.max(0, lists.findIndex((x) => S.ctx && x.ctx.type === S.ctx.type && (x.ctx.id || '') === (S.ctx.id || '')));
    const cur = lists[li].ids.indexOf(app.curId());
    ti = cur + 1; col = cur >= 0 ? 1 : 0;
    $('.ek-list').hidden = false; el.classList.add('lista');
    drawLists(); drawTracks();
  }
  function closeList() { open = false; $('.ek-list').hidden = true; el.classList.remove('lista'); }
  function drawLists() {
    $('.ek-col.a').replaceChildren(...lists.map((x, i) => h('div', { class: 'ek-row' + (i === li ? ' wyb' : '') + (i === li && col === 0 ? ' fok' : '') },
      h('span', {}, x.ctx.name), h('small', {}, String(x.ids.length)))));
    show('.ek-col.a');
  }
  function drawTracks() {
    const ids = lists[li].ids;
    if (ti > ids.length) ti = 0;
    $('.ek-col.b').replaceChildren(
      h('div', { class: 'ek-row los' + (ti === 0 && col === 1 ? ' fok' : '') }, ic('shuffle', 22), h('span', {}, 'Graj losowo')),
      ...ids.map((id, i) => {
        const m = S.tracks.get(id), cur = id === app.curId();
        return h('div', { class: 'ek-row' + (cur ? ' gra' : '') + (ti === i + 1 && col === 1 ? ' fok' : '') },
          h('img', { src: app.coverUrl(id), alt: '' }), h('span', {}, h('b', {}, m.title), h('em', {}, app.subOf(m))), h('small', {}, fmt(m.duration)));
      }));
    show('.ek-col.b');
  }
  function show(sel) { const f = $(sel + ' .fok') || $(sel + ' .wyb'); if (f) f.scrollIntoView({ block: 'center' }); else $(sel).scrollTop = 0; }
  function listKey(k) {
    const n = col ? lists[li].ids.length + 1 : lists.length;
    if (k === 'up' || k === 'down') {
      const d = k === 'down' ? 1 : -1;
      if (col) ti = (ti + d + n) % n; else { li = (li + d + n) % n; ti = 0; }
      drawLists(); drawTracks();
    } else if (k === 'right') { if (!col) { col = 1; drawLists(); drawTracks(); } }
    else if (k === 'left') { if (col) { col = 0; drawLists(); drawTracks(); } else closeList(); }
    else if (k === 'ok') {
      if (!col) { col = 1; drawLists(); return drawTracks(); }
      const x = lists[li];
      app.startList(x.ids, ti ? x.ids[ti - 1] : null, x.ctx, { shuffle: ti === 0 });
      closeList();
    } else if (k === 'back') closeList();
  }

  // -------------------------------------------------------------- pilot: krótkie naciśnięcie zmienia piosenkę, dłuższe przewija
  function pilot(k, down, repeat) {
    if (!el) return false;
    const asleep = el.classList.contains('spi');
    if (down) wake();
    if (k === 'back') { if (!down) return true; if (open) closeList(); else if (N) N.exit(); return true; }
    if (['next', 'prev', 'playpause', 'play', 'pause', 'stop'].includes(k)) {
      if (!down || repeat) return true;
      if (k === 'next') app.next(true); else if (k === 'prev') app.prev();
      else if (k === 'playpause' || (k === 'play') !== app.isPlaying()) app.toggle();
      return true;
    }
    if (k === 'ff' || k === 'rew') { if (down) app.seekTo(app.curTime() + (k === 'ff' ? 10 : -10)); return true; }
    if (asleep && down && !repeat && (k === 'up' || k === 'down')) return true;   // pierwsze naciśnięcie tylko rozjaśnia ekran
    if (open) { if (down) listKey(k); return true; }
    if (k === 'left' || k === 'right') {
      if (down && !repeat) held = false;
      else if (down) { held = true; app.seekTo(app.curTime() + (k === 'right' ? 4 : -4)); }
      else if (!held) { if (k === 'right') app.next(true); else app.prev(); }
      return true;
    }
    if (!down || repeat) return true;
    if (k === 'ok') app.toggle(); else openList();
    return true;
  }
  window.__pilot = pilot;
  const NAMES = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', ' ': 'ok', Escape: 'back', Backspace: 'back', GoBack: 'back',
    MediaPlayPause: 'playpause', MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop', MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaFastForward: 'ff', MediaRewind: 'rew' };
  for (const t of ['keydown', 'keyup']) document.addEventListener(t, (e) => { const k = NAMES[e.key]; if (el && k && pilot(k, t === 'keydown', e.repeat)) e.preventDefault(); });

  // -------------------------------------------------------------- logowanie: telefonem (kod QR) albo hasłem
  // Telewizor pokazuje swój klucz publiczny i adres w domowej sieci. Telefon, na którym Muzyka jest zalogowana,
  // szyfruje dla niego klucz biblioteki i otwiera ten adres. Nic nie przechodzi przez internet.
  async function gate(form, onKey) {
    if (N) N.mode('form');
    const left = h('div', { class: 'ek-qr' });
    form.parentNode.append(h('div', { class: 'ek-gate' }, left, form));   // przenosi formularz obok kodu
    const addr = N ? N.listen() : '';
    if (!addr) { left.remove(); return; }
    const { default: qrcode } = await import('./lib/qrcode.js');
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    const q = qrcode(0, 'M');
    q.addData(new URL('#/tv/' + addr + '/' + K.toB64u(pub), app.base).href); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x},${y}h1v1h-1z`;
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', `-3 -3 ${n + 6} ${n + 6}`); svg.setAttribute('shape-rendering', 'crispEdges'); p.setAttribute('d', d); svg.append(p);
    left.replaceChildren(h('h2', {}, 'Zaloguj telefonem'), svg,
      h('p', {}, 'Zeskanuj kod aparatem telefonu, na którym masz Muzykę. Telefon musi być w tym samym Wi-Fi.'),
      h('p', { class: 'ek-check' }, 'Kod kontrolny: ', h('b', {}, await checkCode(pub))));
    window.__telefon = async (data) => {
      try {
        const saved = await K.openJSON(K.fromB64(data), kp.privateKey, pub);
        await onKey(saved);
      } catch (e) { console.warn('logowanie telefonem', e); app.gateError('Telefon przysłał coś, czego nie rozumiem. Zeskanuj kod jeszcze raz.'); }
    };
  }
  return { mount, render, time, gate };
}
