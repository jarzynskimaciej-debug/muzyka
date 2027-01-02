// Odtwarzanie na telewizorze przez Wi-Fi (Google Cast: Chromecast, Google TV, Android TV).
// Telewizor dostaje kolejkę i gra ją sam — telefon może zgasnąć. Pliki bierze z małego serwera (tv/worker.js),
// bo sam nie umie ich odszyfrować. W adresie jest klucz tylko do jednego pliku; hasło nie opuszcza urządzenia.
import * as K from './crypto.js?v=1.9.5';
import { createMost } from './most.js?v=1.9.5';

const RELAY = 'https://muzyka-tv.jarzynskimaciej.workers.dev/';
const SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
const MAX_ITEMS = 60, BEFORE = 10;       // ile utworów naraz trafia na telewizor
const MAX_BYTES = 56000;                 // jedna wiadomość do telewizora może mieć najwyżej 64 kB

export const castable = () => 'PresentationRequest' in window && !(window.chrome && window.chrome.webview);   // Chrome i pokrewne (komputer, Android)

// Z tekstem piosenki na ekranie: zamiast samego dźwięku telewizor dostaje film (data/t/<id>.v + ten sam dźwięk, składa go serwer).
// app: { film(id) → wersja filmu albo 0, S, hold (trzymać telefon na nogach — Android), headOf(path), kvGet, kvPut, toast, onStart({resumed}), onTrack(id), onTime(), onChange(), onFinish(), onError(),
//        onEnd({name, time, at, playing, idle, user}) }
export function createTV(app) {
  const tv = { ready: false, on: false, devices: false, name: '', playing: false, loading: false, time: 0, at: 0, idle: true, duration: 0, volume: 1, muted: false, canVolume: true, native: false, linking: false, own: false, waves: null, night: false, saved: null };
  let fast = false, lastQ = '';       // fast: na telewizorze jest własna aplikacja od 1.2, która zna bibliotekę — wystarczą identyfikatory
  const S = app.S;
  let ctx = null, player = null, ctl = null;
  let watched = null, curItem = null, loadNo = 0, count = Infinity, userStop = false, volAt = 0, seekAt = 0;
  // skąd bierzemy „Google Cast”: z aplikacji na Androidzie (most.js) albo z Chrome
  let most = null, api = null;
  const M = () => api.cast.media;
  const session = () => (ctx ? ctx.getCurrentSession() : null);
  const media = () => { const s = session(); return s ? s.getMediaSession() : null; };
  const why = (e) => String((e && (e.code || e.description || e.message)) || e || 'nieznany błąd');

  // -------------------------------------------------------------- telefon nie zasypia, gdy steruje telewizorem
  // Po wygaszeniu ekranu Android usypia Wi-Fi i procesor, a Chrome nie wznawia zerwanego połączenia z telewizorem.
  // Aplikacja, która odtwarza dźwięk, nie zasypia, więc telefon gra w kółko dźwięk nie do usłyszenia (25 Hz, bardzo cicho).
  // Przy okazji na ekranie blokady są przyciski — sterują telewizorem. Zupełna cisza nie wystarcza: Chrome uznaje ją za brak dźwięku.
  const HOLD_PAUSED = 10 * 60e3;          // tyle trzymamy połączenie na pauzie
  let hum = null, humT = 0;
  function humUrl() {
    const rate = 8000, n = rate * 10, v = new DataView(new ArrayBuffer(44 + n * 2));
    const txt = (at, t) => { for (let i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(184 * Math.sin((2 * Math.PI * 25 * i) / rate)), true);
    return URL.createObjectURL(new Blob([v], { type: 'audio/wav' }));
  }
  function hold() {
    if (!app.hold || !tv.on || tv.native) return;
    if (!hum) { hum = new Audio(humUrl()); hum.loop = true; hum.disableRemotePlayback = true; }
    if (hum.paused) hum.play().catch(() => addEventListener('pointerup', hold, { once: true }));   // po odświeżeniu strony wolno dopiero po dotknięciu
  }
  function drop() {
    clearTimeout(humT); humT = 0;
    if (hum) { const u = hum.src; hum.pause(); hum.removeAttribute('src'); hum.load(); URL.revokeObjectURL(u); hum = null; }
  }
  function keepAwake() {
    if (!app.hold || !tv.on || tv.native) return;
    if (tv.playing || tv.loading) { clearTimeout(humT); humT = 0; hold(); }
    else if (!humT) humT = setTimeout(() => { if (hum && !tv.playing) hum.pause(); }, HOLD_PAUSED);
  }
  if (app.hold) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && tv.on) { hold(); if (!tv.playing) { clearTimeout(humT); humT = 0; keepAwake(); } } });
  tv.held = () => !!hum && !hum.paused;

  // -------------------------------------------------------------- klucze do pojedynczych plików
  let keys = null, warming = null;
  async function prepare(list) {
    if (!keys) keys = (await app.kvGet('tvkeys')) || {};
    const work = list.filter((m) => m && m.source !== 'local' && (!keys[m.id] || keys[m.id].u !== (m.u || 0) || (keys[m.id].n || 0) !== app.film(m.id)));
    if (!work.length) return;
    const one = async (m, part, q = '') => K.toB64u(await K.contentKey(await app.headOf(`t/${m.id}.${part}${q}`), S.priv, S.pub));
    const run = async () => {
      while (work.length) {
        const m = work.shift();
        try {
          const n = app.film(m.id), v = n ? await one(m, 'v', '?n=' + n).catch(() => null) : null;
          keys[m.id] = { u: m.u || 0, a: await one(m, 'a'), c: m.cover ? await one(m, 'c').catch(() => null) : null, v, n: v ? n : 0 };
        }
        catch (e) { console.warn('tv klucz', m.id, e); }
      }
    };
    await Promise.all([run(), run(), run(), run(), run(), run()]);
    await app.kvPut('tvkeys', keys);
  }
  // Z wyprzedzeniem, żeby po wybraniu telewizora muzyka ruszyła od razu.
  function warm() {
    if (warming || !tv.devices || !navigator.onLine || !S.priv) return;
    warming = prepare([...S.tracks.values()]).catch((e) => console.warn('tv klucze', e)).finally(() => { warming = null; });
  }

  // Telewizor, który nie umie pokazać filmu, przez kwadrans dostaje sam dźwięk (jak dawniej), potem próbujemy znowu.
  let plain = 0;
  const isFilm = (md) => { const it = md && (md.items || []).find((i) => i.itemId === md.currentItemId), x = (it && it.media) || (md && md.media); return !!x && x.contentType === 'video/mp4'; };
  function noFilm(at) {
    if (Date.now() < plain) return false;
    plain = Date.now() + 15 * 60e3;
    app.toast('Telewizor nie wczytał tekstu. Gram sam dźwięk.');
    load({ at: at > 3 ? at : 0, autoplay: true });
    return true;
  }
  // -------------------------------------------------------------- kolejka dla telewizora
  function item(id) {
    const m = S.tracks.get(id), k = keys && keys[id];
    if (!m || !k || !k.a) return null;
    const film = k.v && app.words() && !tv.own && Date.now() > plain;   // własna aplikacja na telewizorze sama pokazuje tekst
    const info = film ? new (M().MediaInfo)(`${RELAY}${id}.mp4?k=${k.a}&v=${k.v}&n=${k.n}`, 'video/mp4')
      : new (M().MediaInfo)(`${RELAY}${id}.${m.mime === 'audio/mpeg' ? 'mp3' : 'm4a'}?k=${k.a}`, m.mime || 'audio/mp4');
    info.streamType = M().StreamType.BUFFERED;
    if (m.duration) info.duration = m.duration;
    const md = new (M().MusicTrackMediaMetadata)();
    md.title = m.title;
    // Telewizor pokazuje tytuł, wykonawcę i album. Wykonawcy zwykle nie ma, więc w jego miejscu jest album,
    // a w miejscu albumu nazwa odtwarzacza (odbiornik Google przedstawia się jako „Default Media Receiver”).
    if (m.artist || m.album) md.artist = m.artist || m.album;
    md.albumName = 'FBControl Player';
    if (k.c) md.images = [new api.cast.Image(`${RELAY}${id}.jpg?k=${k.c}`)];
    info.metadata = md;
    info.customData = { id };
    const q = new (M().QueueItem)(info);
    q.autoplay = true; q.preloadTime = 20;
    return q;
  }
  // Krótka lista idzie cała; z długiej — okno wokół bieżącego utworu (dalsze dokładamy w trakcie).
  function pickWindow() {
    const q = S.queue;
    if (q.length <= MAX_ITEMS) return { ids: q.slice(), at: S.qi, whole: true };
    const from = Math.max(0, S.qi - BEFORE);
    const ids = q.slice(from, from + MAX_ITEMS);
    if (S.repeat === 'all' && ids.length < MAX_ITEMS) ids.push(...q.slice(0, MAX_ITEMS - ids.length));
    return { ids, at: S.qi - from, whole: false };
  }
  const isWhole = () => fast || S.queue.length <= MAX_ITEMS;
  const shortQ = () => { const cur = S.queue[S.qi], ids = S.queue.filter((id) => { const m = S.tracks.get(id); return m && m.source !== 'local'; }); return { ids: ids.join(' '), i: Math.max(0, ids.indexOf(cur, Math.max(0, S.qi - (S.queue.length - ids.length)))), mix: !!S.shuffle }; };
  const mode = () => { const R = M().RepeatMode; return S.repeat === 'one' ? R.SINGLE : S.repeat === 'all' && isWhole() ? R.ALL : R.OFF; };
  const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;

  async function load({ at = 0, autoplay = true } = {}) {
    const s = session(), m = S.tracks.get(S.queue[S.qi]);
    if (!s || !m) return false;
    if (m.source === 'local') { app.toast('„' + m.title + '” jest tylko na tym urządzeniu, telewizor go nie zagra.'); return false; }
    const no = ++loadNo;
    if (fast && libV) {
      tv.playing = autoplay; tv.time = at; tv.at = Date.now(); tv.idle = false; tv.duration = m.duration || 0; app.onChange();
      try { await s.loadMedia({ type: 'LOAD', ...shortQ(), currentTime: at, autoplay, repeatMode: mode(), name: (S.ctx && S.ctx.name) || '', key: S.ctx ? (S.ctx.type === 'pl' ? S.ctx.id : S.ctx.type) : '' }); watch(); return true; }
      catch (e) { console.warn('tv krótko', e); if (no !== loadNo || !tv.on) return false; }      // telewizor nie zna jeszcze tego utworu: po staremu, z kluczami
    }
    let film = false;
    tv.loading = true; tv.playing = autoplay; tv.time = at; tv.at = Date.now(); tv.idle = false; tv.duration = m.duration || 0;
    app.onChange();
    try {
      const w = pickWindow();
      await prepare(w.ids.map((id) => S.tracks.get(id)));
      if (no !== loadNo || !tv.on) return false;
      const items = [];
      let start = -1;
      w.ids.forEach((id, i) => { const q = item(id); if (!q) return; if (i === w.at) start = items.length; items.push(q); });
      if (start < 0) throw new Error('nie mogę odczytać utworu z serwera');
      while (items.length > start + 1 && bytes(items) > MAX_BYTES) items.pop();
      film = items[start].media.contentType === 'video/mp4';
      const qd = new (M().QueueData)();
      qd.name = (S.ctx && S.ctx.name) || 'Muzyka';
      qd.items = items; qd.startIndex = start; qd.startTime = at; qd.repeatMode = mode();
      const req = new (M().LoadRequest)(items[start].media);
      req.autoplay = autoplay; req.currentTime = at; req.queueData = qd;
      const err = await s.loadMedia(req);
      if (err) throw err;
      if (no !== loadNo) return false;
      count = items.length; curItem = null;
      tv.loading = false;
      watch(); app.onChange();
      return true;
    } catch (e) {
      console.warn('tv load', e);
      if (no === loadNo && film && /FAILED|INVALID|error/i.test(why(e)) && noFilm(at)) return true;
      if (no === loadNo) { tv.loading = false; tv.playing = false; app.onChange(); app.toast('Telewizor nie wczytał utworu (' + why(e) + ').'); }
      return false;
    }
  }

  // Zmiana kolejności bez przerywania bieżącego utworu. Gdy telewizor nie podał całej listy — wczytanie od nowa w tym samym miejscu.
  let syncing = Promise.resolve();
  const sync = () => { syncing = syncing.then(doSync).catch((e) => console.warn('tv kolejka', e)); return syncing; };
  async function doSync() {
    const md = media();
    if (!tv.on || tv.loading || !md || md.playerState === 'IDLE') return;
    if (fast && libV) { try { await session().loadMedia({ type: 'KOLEJKA', ...shortQ() }); await setRepeat(); return; } catch (e) { console.warn('tv kolejka krótko', e); } }
    const w = pickWindow(), next = w.ids.slice(w.at + 1);
    await prepare(next.map((id) => S.tracks.get(id)));
    const have = md.items || [], at = have.findIndex((i) => i.itemId === md.currentItemId);
    if (at < 0 || have.length < count) return void (await load({ at: tv.time, autoplay: tv.playing }));
    const drop = have.slice(at + 1).map((i) => i.itemId);
    const add = next.map(item).filter(Boolean);
    while (add.length && bytes(add) > MAX_BYTES) add.pop();
    if (drop.length) await new Promise((ok, no) => md.queueRemoveItems(new (M().QueueRemoveItemsRequest)(drop), ok, no));
    if (add.length) await new Promise((ok, no) => md.queueInsertItems(new (M().QueueInsertItemsRequest)(add), ok, no));
    count = at + 1 + add.length;
    await setRepeat();
  }
  function setRepeat() {
    const md = media();
    return md ? new Promise((ok) => md.queueSetRepeatMode(mode(), ok, ok)) : Promise.resolve();
  }

  // -------------------------------------------------------------- co teraz gra telewizor
  const idOf = (md) => {
    const it = (md.items || []).find((i) => i.itemId === md.currentItemId);
    const info = (it && it.media) || md.media;
    if (info && info.customData && info.customData.id) return info.customData.id;
    const x = info && String(info.contentId || '').match(/\/(t[0-9a-f]{10})\./);
    return x ? x[1] : null;
  };
  function watch() {
    const md = media();
    if (md && md !== watched) {
      watched = md;
      md.addUpdateListener((alive) => { if (watched !== md) return; if (alive && md.playerState !== 'IDLE') pull(); else gone(md); });
    }
    pull();
  }
  function pull() {
    const md = media();
    if (!tv.on || tv.loading || !md || md.playerState === 'IDLE') return;
    if (fast && md.q && md.q + md.key !== lastQ) { lastQ = md.q + md.key; app.onQueue(md.q.split(' '), md.qi || 0, md.key, md.nazwa, !!md.mix); }      // telewizor gra co innego niż mamy na liście (pilot, drugi telefon): pokazujemy to samo
    if (md.currentItemId !== curItem) {
      const id = idOf(md);
      if (id && S.tracks.has(id)) {
        const moved = curItem !== null;
        curItem = md.currentItemId;
        tv.duration = S.tracks.get(id).duration || (md.media && md.media.duration) || 0;
        if (moved) { tv.time = 0; tv.at = Date.now(); }
        app.onTrack(id);
        if (fast && S.queue[md.qi] === id) S.qi = md.qi;
        if (moved && !isWhole()) { clearTimeout(pull.t); pull.t = setTimeout(sync, 3000); }
      }
    }
    tv.playing = md.playerState !== 'PAUSED'; tv.idle = false;
    keepAwake();
    app.onChange();
  }
  // Telewizor stanął: koniec kolejki, błąd albo tylko przerwa na wczytanie następnego utworu (wtedy czekamy).
  let goneT = 0;
  function gone(md, tries = 0) {
    clearTimeout(goneT);
    if (tv.on && !tv.loading && md.idleReason === 'ERROR' && isFilm(md) && noFilm(tv.time)) return;
    goneT = setTimeout(() => {
      if (!tv.on || tv.loading) return;
      const now = media();
      if (now && now.playerState !== 'IDLE') return watch();
      const more = S.repeat !== 'off' || S.qi < S.queue.length - 1;
      if (more && md.idleReason !== 'ERROR' && tries < 8) return gone(md, tries + 1);
      watched = null; curItem = null; tv.playing = false; tv.time = 0; tv.idle = true;
      keepAwake();
      if (md.idleReason === 'ERROR') {
        if (!tv.native) app.onError();        // aplikacja na Androidzie sama gra następny (także gdy telefon śpi)
        else setTimeout(() => { if (tv.on && !tv.hasMedia()) app.toast('Telewizor nie może wczytać muzyki. Sprawdź, czy ma internet.'); }, 9000);
      }
      else if (!more) app.onFinish();
      app.onChange();
    }, 900);
  }
  function readPlayer() {
    // chwilę po ruszeniu suwaka telewizor podaje jeszcze stare wartości — wtedy ich nie bierzemy
    if (Date.now() - volAt > 1500) { tv.volume = player.volumeLevel; tv.muted = player.isMuted; }
    tv.canVolume = player.canControlVolume !== false;
    if (!player.isMediaLoaded || tv.loading || Date.now() - seekAt < 1200) return;
    tv.time = player.currentTime || 0; tv.at = Date.now();
    if (player.duration) tv.duration = player.duration;
  }

  // -------------------------------------------------------------- połączenie
  function started(resumed) {
    const s = session(), dev = s && s.getCastDevice();
    resumed = resumed || (tv.hasMedia() && S.tracks.has(idOf(media())));
    tv.on = true; tv.name = (dev && dev.friendlyName) || 'telewizor';
    watched = null; curItem = null; userStop = false; count = Infinity; lastQ = '';
    if (s) s.addEventListener(api.framework.SessionEventType.MEDIA_SESSION, watch);
    tv.at = Date.now(); tv.idle = !resumed;
    readPlayer();
    hold();
    app.onStart({ resumed });
    if (resumed) watch();
    app.onChange();
  }
  function ended() {
    // Kolejka się skończyła i telewizor sam zamknął odtwarzacz — to nie jest zerwane połączenie (telefon mógł wtedy spać i nie zdążyć tego zauważyć).
    const done = !!watched && watched.playerState === 'IDLE' && watched.idleReason === 'FINISHED';
    const last = { name: tv.name, time: tv.time, at: tv.at, playing: tv.playing, idle: tv.idle || done, user: userStop };
    drop();
    Object.assign(tv, { on: false, playing: false, loading: false, name: '', time: 0, idle: true, linking: false, own: false });
    loadNo++; watched = null; curItem = null; userStop = false;
    app.onEnd(last);
    app.onChange();
  }
  function init(from) {
    api = from;
    const F = api.framework, E = F.RemotePlayerEventType, X = F.SessionState;
    const my = (ctx = F.CastContext.getInstance());
    tv.native = !!most && api === most;
    player = new F.RemotePlayer();
    ctl = new F.RemotePlayerController(player);
    const devices = () => { if (ctx !== my) return; tv.devices = ctx.getCastState() !== F.CastState.NO_DEVICES_AVAILABLE; if (tv.devices) setTimeout(warm, 1500); app.onChange(); };
    ctx.addEventListener(F.CastContextEventType.CAST_STATE_CHANGED, devices);
    ctx.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED, (e) => {
      if (ctx !== my) return;
      if (e.sessionState === X.SESSION_STARTED) started(false);
      else if (e.sessionState === X.SESSION_RESUMED) started(true);
      else if (e.sessionState === X.SESSION_ENDED && tv.on) ended();
    });
    ctl.addEventListener(E.CURRENT_TIME_CHANGED, () => { if (tv.on && ctx === my) { readPlayer(); app.onTime(); } });
    for (const n of [E.IS_PAUSED_CHANGED, E.PLAYER_STATE_CHANGED, E.IS_MEDIA_LOADED_CHANGED, E.MEDIA_INFO_CHANGED, E.VOLUME_LEVEL_CHANGED, E.IS_MUTED_CHANGED, E.CAN_CONTROL_VOLUME_CHANGED]) {
      ctl.addEventListener(n, () => { if (!tv.on || ctx !== my) return; readPlayer(); watch(); app.onChange(); });
    }
    ctx.setOptions({ receiverApplicationId: M().DEFAULT_MEDIA_RECEIVER_APP_ID, autoJoinPolicy: api.cast.AutoJoinPolicy.ORIGIN_SCOPED, language: 'pl' });
    tv.ready = true;
    devices();
  }
  // ---- własna aplikacja FBC Muzyka na telewizorze Samsung: dostaje całą bibliotekę (tytuły, playlisty, teksty i klucze do pojedynczych plików),
  // zapamiętuje ją i działa potem z samego pilota. Hasła nie dostaje.
  const EKRAN = 2.7;            // od tej wersji telewizor sam mówi przez łącznik, co gra; starszy dostaje klucz w bibliotece i wczytuje ekran od nowa
  let libV = '', libBusy = null, odnow = 0;
  function own(o) {
    if (o.t === 'instrukcja') return app.onInstall(o);
    if (o.t === 'maBib') { libV = o.b; if (odnow === 1 && tv.own && tv.screen < EKRAN) { odnow = 2; setTimeout(() => most.send({ t: 'odswiez' }), 400); } return; }
    if (o.t === 'noc') { tv.night = !!o.on; return; }
    if (o.t === 'zapis') { tv.saved = [o.n, o.z]; return; }
    if (o.zapis) tv.saved = o.zapis;
    if ('noc' in o) tv.night = !!o.noc;
    if ('fale' in o) tv.waves = !!o.fale;
    tv.own = !!(o.on && o.tv); fast = tv.own && parseFloat(o.tv) >= 1.2;
    if (!tv.own) lastQ = '';
    tv.screen = tv.own ? parseFloat(o.tv) || 1 : 0;
    if (tv.own && !o.laczy && tv.screen >= EKRAN && most && app.lacznik) app.lacznik().then((z) => { if (z && tv.own) most.send({ t: 'lacznik', ...z }); }).catch(() => {});
    if (tv.own && !o.laczy && 'bib' in o) { libV = o.bib || ''; clearTimeout(own.t); own.t = setTimeout(tv.sendLibrary, libV && !(tv.screen < EKRAN && !odnow) ? 6000 : 0); }      // sterowanie ma pierwszeństwo przed odświeżaniem biblioteki
  }
  tv.sendLibrary = () => {
    if (!tv.own || libBusy || !S.priv) return;
    libBusy = (async () => {
      const list = [...S.tracks.values()].filter((m) => m.source !== 'local');
      await prepare(list);
      const lib = await app.library(list.filter((m) => keys[m.id] && keys[m.id].a).map((m) => ({ m, k: keys[m.id] })));
      if (tv.screen < EKRAN && !odnow && app.lacznik) { const z = await app.lacznik(); if (z) { lib.z = z; odnow = 1; } }
      // kolory każde urządzenie liczy odrobinę inaczej, więc nie liczą się do wersji; inaczej telefon i laptop wysyłałyby bibliotekę na zmianę
      const txt = JSON.stringify(lib), v = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(JSON.stringify(lib, (k, x) => (k === 'col' || k === 'acc' || k === 'kt' ? undefined : x)))))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
      if (v === libV || !tv.own || !lib.t.length || !lib.kt) return;   // kt = kiedy lista przyszła z serwera; starej nie wysyłamy
      const n = 16000, ile = Math.ceil(txt.length / n);
      for (let i = 0; i < ile; i++) { most.send({ t: 'bib', v, nr: i, ile, d: txt.slice(i * n, i * n + n) }); if (i % 4 === 3) await new Promise((r) => setTimeout(r, 40)); }
    })().catch((e) => console.warn('biblioteka na telewizor', e)).finally(() => { libBusy = null; });
  };
  // Port do aplikacji Muzyka (łapie go skrypt w index.html). Dopóki go nie ma, używamy Google Cast z Chrome.
  function native(p) {
    if (!most) most = createMost({ open: app.openPicker, razem: app.razem, known: app.known, own, awaria: app.awaria, info: (t) => app.toast(t), link: (b) => { tv.linking = b; app.onChange(); } });
    if (!tv.native) { if (tv.on) return; init(most); }
    most.adopt(p);
  }
  window.__onport = (p) => native(p);
  tv.appVersion = () => (most && most.version) || '';
  tv.send = (o) => { if (most) most.send(o); };
  let booting = null;
  tv.boot = async () => {
    for (let i = 0; app.phoneApp && !tv.ready && !window.__port && i < 35; i++) await new Promise((r) => setTimeout(r, 100));
    if (window.__port && !tv.native) native(window.__port);
    if (tv.ready) return true;
    return bootChrome();
  };
  const bootChrome = () => {
    if (!castable() || !navigator.onLine) return Promise.resolve(false);
    booting = booting || new Promise((done) => {
      window.__onGCastApiAvailable = (yes) => { try { if (yes && !tv.ready) init({ cast: chrome.cast, framework: cast.framework }); } catch (e) { console.warn('tv start', e); } done(tv.ready); };
      const s = document.createElement('script');
      s.src = SDK; s.async = true;
      s.onerror = () => { s.remove(); done(false); };
      document.head.append(s);
      setTimeout(() => done(tv.ready), 15000);
    }).then((ok) => { if (!ok) booting = null; return ok; });
    return booting;
  };
  // Okno wyboru telewizora (musi wyjść prosto z dotknięcia przycisku).
  tv.pick = async (last) => {
    let c = null;
    try { c = await ctx.requestSession(last); } catch (e) { c = e; }
    if (!c) return true;
    c = why(c);
    if (c === 'cancel') return false;
    if (c === 'gluche') { app.sam(); return false; }        // aplikacja straciła kontakt ze stroną, ale telewizor już gra: przejmujemy go przez łącznik
    if (/^tv:/.test(c)) { app.toast('Telewizor ' + c.slice(3) + '.'); return false; }
    app.toast(/unavailable|timeout/.test(c) ? 'Telewizor nie odpowiada. Włącz go i spróbuj jeszcze raz.' : 'Nie udało się połączyć z telewizorem (' + c + ').');
    return false;
  };
  tv.stop = () => { userStop = true; if (ctx) ctx.endCurrentSession(true); };
  // Rozłączenie bez zatrzymywania telewizora: własna aplikacja dostaje „zostaw” i nie słucha następującego po nim „stop”.
  tv.odlacz = () => { userStop = true; if (tv.own && most) most.send({ t: 'zostaw' }); if (ctx) ctx.endCurrentSession(false); };

  // -------------------------------------------------------------- sterowanie
  tv.load = load;
  tv.film = () => { const md = media(); return !!md && md.playerState !== 'IDLE' && isFilm(md); };
  tv.sync = sync;
  tv.repeat = setRepeat;
  tv.forget = () => { keys = null; };
  tv.state = () => (ctx ? ctx.getCastState() : 'brak');
  // Klucze do plików jednego utworu ({a, c}) — używa ich też „Wyślij link”.
  tv.keyOf = async (m) => { await prepare([m]); return (keys && keys[m.id]) || null; };
  tv.hasMedia = () => { const md = media(); return !!md && md.playerState !== 'IDLE'; };
  tv.play = (on = true) => {
    if (!ctl || tv.loading) return;
    if (player.isPaused === !on) return;
    tv.playing = on; ctl.playOrPause(); keepAwake(); app.onChange();
  };
  tv.seek = (t) => { if (!ctl) return; seekAt = tv.at = Date.now(); tv.time = Math.max(0, t); player.currentTime = tv.time; ctl.seek(); app.onTime(); };
  // Następny / poprzedni prosto na telewizorze: jedno krótkie polecenie, odpowiedź po ułamku sekundy.
  tv.step = (d) => { const md = media(); if (!fast || !md || md.playerState === 'IDLE') return false; md.queueJump(d); return true; };
  // Skok do utworu, który telewizor już ma w kolejce (bez ponownego wczytywania).
  tv.jump = (id) => {
    const md = media();
    if (!md || md.playerState === 'IDLE' || tv.loading) return Promise.resolve(false);
    const have = md.items || [], at = have.findIndex((i) => i.itemId === md.currentItemId);
    const is = (i) => i && i.media && i.media.customData && i.media.customData.id === id;
    const hit = have.slice(at + 1).find(is) || have.slice(0, Math.max(0, at)).reverse().find(is);
    if (!hit) return Promise.resolve(false);
    return new Promise((ok) => md.queueJumpToItem(hit.itemId, () => ok(true), () => ok(false)));
  };
  let volT = 0;
  tv.setVolume = (v) => {
    if (!ctl) return;
    volAt = Date.now(); tv.volume = v;
    if (tv.muted && v > 0) { tv.muted = false; ctl.muteOrUnmute(); }
    clearTimeout(volT);
    volT = setTimeout(() => { player.volumeLevel = v; ctl.setVolumeLevel(); }, 90);
  };
  tv.mute = () => { if (ctl) { volAt = Date.now(); tv.muted = !tv.muted; ctl.muteOrUnmute(); app.onChange(); } };
  return tv;
}
