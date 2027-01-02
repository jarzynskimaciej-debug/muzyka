// Telewizor przez aplikację Muzyka na Androidzie. Aplikacja sama trzyma połączenie z telewizorem (także przy zgaszonym ekranie),
// a ze stroną rozmawia przez port, który daje jej Chrome. Ten plik udaje dla tv.js bibliotekę Google Cast — reszta kodu jest wspólna.
class Ev {
  constructor() { this.l = {}; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || new Set()).add(f); }
  removeEventListener(t, f) { if (this.l[t]) this.l[t].delete(f); }
  fire(t, e = {}) { for (const f of [...(this.l[t] || [])]) { try { f({ type: t, ...e }); } catch (x) { console.warn('most', t, x); } } }
}
const need = (a) => { if (!a || !a.length) throw new Error('INVALID_PARAMETER'); return a; };
const media = {
  DEFAULT_MEDIA_RECEIVER_APP_ID: 'CC1AD845',
  StreamType: { BUFFERED: 'BUFFERED' },
  RepeatMode: { OFF: 'REPEAT_OFF', ALL: 'REPEAT_ALL', SINGLE: 'REPEAT_SINGLE' },
  MediaInfo: class { constructor(id, type) { this.contentId = id; this.contentType = type; } },
  MusicTrackMediaMetadata: class { constructor() { this.metadataType = 3; } },
  QueueItem: class { constructor(m) { this.media = m; this.autoplay = true; this.preloadTime = 0; } },
  QueueData: class {},
  LoadRequest: class { constructor(m) { this.type = 'LOAD'; this.media = m; this.autoplay = true; this.currentTime = 0; } },
  QueueInsertItemsRequest: class { constructor(i) { this.type = 'QUEUE_INSERT'; this.items = need(i); } },
  QueueRemoveItemsRequest: class { constructor(i) { this.type = 'QUEUE_REMOVE'; this.itemIds = need(i); } },
};
const RP = Object.fromEntries(['CURRENT_TIME_CHANGED', 'IS_PAUSED_CHANGED', 'PLAYER_STATE_CHANGED', 'IS_MEDIA_LOADED_CHANGED', 'MEDIA_INFO_CHANGED', 'VOLUME_LEVEL_CHANGED', 'IS_MUTED_CHANGED', 'CAN_CONTROL_VOLUME_CHANGED'].map((k) => [k, k]));
const SS = { SESSION_STARTED: 'SESSION_STARTED', SESSION_RESUMED: 'SESSION_RESUMED', SESSION_ENDED: 'SESSION_ENDED' };
const CS = { NO_DEVICES_AVAILABLE: 'NO_DEVICES_AVAILABLE', NOT_CONNECTED: 'NOT_CONNECTED', CONNECTED: 'CONNECTED' };
const CC = { CAST_STATE_CHANGED: 'caststatechanged', SESSION_STATE_CHANGED: 'sessionstatechanged' };

// open(co): otwiera w aplikacji wybór telewizora ('wybierz' albo 'ostatni'); link(tak): aplikacja właśnie łączy się ponownie
// razem(o): wiadomości wspólnego słuchania (razem.js); known(wersja): aplikacja się odezwała
// own(o): po drugiej stronie jest nasza aplikacja na telewizorze Samsung (tv/samsung), a nie odbiornik Google
// info(tekst): krótkie zdanie z aplikacji; awaria(o): opis ostatniego błędu aplikacji na telefonie
export function createMost({ open, link, razem, known, own, info, awaria }) {
  let port = null, no = 1, session = null, md = null, base = 0, baseAt = 0, pick = null, linking = false;
  const waiting = new Map(), vol = { level: 1, muted: false, fixed: false };
  const send = (o) => { try { port.postMessage(JSON.stringify(o)); } catch (e) { console.warn('most', e); } };
  const cmd = (m) => new Promise((ok, err) => {
    const id = no++, t = setTimeout(() => { waiting.delete(id); err('timeout'); }, linking ? 75000 : 20000);   // telewizor może się dopiero budzić
    waiting.set(id, (o) => { clearTimeout(t); waiting.delete(id); if (o.ok) ok(null); else err(o.r || 'błąd'); });
    send({ t: 'media', id, m });
  });

  class Media {
    constructor() { this.l = new Set(); this.idleReason = null; this.items = []; }
    addUpdateListener(f) { this.l.add(f); }
    removeUpdateListener(f) { this.l.delete(f); }
    ping(alive = true) { for (const f of [...this.l]) f(alive); }
    queueJumpToItem(id, ok, err) { cmd({ type: 'QUEUE_UPDATE', currentItemId: id }).then(ok, err); }
    queueJump(d) { cmd({ type: 'QUEUE_UPDATE', jump: d }).catch((e) => console.warn('most', e)); }
    queueRemoveItems(r, ok, err) { cmd({ ...r }).then(ok, err); }
    queueInsertItems(r, ok, err) { cmd({ ...r }).then(ok, err); }
    queueSetRepeatMode(m, ok, err) { cmd({ type: 'QUEUE_UPDATE', repeatMode: m }).then(ok, err); }
  }
  class Session extends Ev {
    constructor(name) { super(); this.name = name; }
    getCastDevice() { return { friendlyName: this.name }; }
    getMediaSession() { return md; }
    loadMedia(req) { return cmd(JSON.parse(JSON.stringify(req))); }
  }

  // ---- „zdalny odtwarzacz”, z którego czyta tv.js
  let player = null, ctl = null;
  class RemotePlayer { constructor() { player = this; Object.assign(this, { isMediaLoaded: false, isPaused: true, currentTime: 0, duration: 0, volumeLevel: vol.level, isMuted: vol.muted, canControlVolume: !vol.fixed, playerState: 'IDLE' }); } }
  class RemotePlayerController extends Ev {
    constructor() { super(); ctl = this; }
    playOrPause() { cmd({ type: md && md.playerState === 'PAUSED' ? 'PLAY' : 'PAUSE' }).catch((e) => console.warn('most', e)); }
    seek() { const t = player.currentTime; base = t; baseAt = Date.now(); cmd({ type: 'SEEK', currentTime: t }).catch((e) => console.warn('most', e)); }
    setVolumeLevel() { send({ t: 'glos', level: player.volumeLevel }); }
    muteOrUnmute() { send({ t: 'glos', muted: !vol.muted }); }
  }
  const active = () => !!md && md.playerState !== 'IDLE';
  const now = () => (md && md.playerState === 'PLAYING' ? base + (Date.now() - baseAt) / 1000 : base);
  function show() {
    if (!player || !ctl) return;
    const ch = (k, v, ev) => { if (player[k] !== v) { player[k] = v; ctl.fire(ev, { value: v }); } };
    ch('volumeLevel', vol.level, RP.VOLUME_LEVEL_CHANGED); ch('isMuted', vol.muted, RP.IS_MUTED_CHANGED); ch('canControlVolume', !vol.fixed, RP.CAN_CONTROL_VOLUME_CHANGED);
    if (active()) player.currentTime = now();
    ch('isMediaLoaded', active(), RP.IS_MEDIA_LOADED_CHANGED);
    ch('duration', (active() && md.media && md.media.duration) || 0, RP.MEDIA_INFO_CHANGED);
    ch('isPaused', !active() || md.playerState === 'PAUSED', RP.IS_PAUSED_CHANGED);
    ch('playerState', active() ? md.playerState : 'IDLE', RP.PLAYER_STATE_CHANGED);
  }
  setInterval(() => { if (session && player && ctl && active() && !linking) { const t = now(); if (Math.abs(player.currentTime - t) > .4) { player.currentTime = t; ctl.fire(RP.CURRENT_TIME_CHANGED, { value: t }); } } }, 500);

  function setMedia(s) {
    if (!s) { const old = md; if (old) { old.playerState = 'IDLE'; show(); old.ping(false); md = null; } return; }
    const fresh = !md || md.mediaSessionId !== s.mediaSessionId;
    if (fresh) md = new Media();
    if (!('idleReason' in s)) md.idleReason = null;
    Object.assign(md, s);
    if ('currentTime' in s) { base = s.currentTime || 0; baseAt = Date.now(); }
    // telewizor podaje długość i opis bieżącego utworu czasem tylko w kolejce
    const it = (md.items || []).find((i) => i.itemId === md.currentItemId);
    if (it && it.media && !('media' in s)) md.media = it.media;
    show();
    if (fresh) { if (session) session.fire('mediasession'); } else md.ping(md.playerState !== 'IDLE');
  }

  class CastContext extends Ev {
    static getInstance() { return ctx; }
    setOptions() {}
    getCastState() { return session ? CS.CONNECTED : CS.NOT_CONNECTED; }
    getCurrentSession() { return session; }
    requestSession(last) {
      if (pick) pick.err('cancel');
      return new Promise((ok, err) => {
        const p = (pick = { ok, err, od: Date.now(), t: setTimeout(() => { if (pick === p) { pick = null; err('cancel'); } }, 120000) });
        open(last ? 'ostatni' : 'wybierz');
        setTimeout(() => { if (pick === p) send({ t: 'wybierz', co: last ? 'ostatni' : 'wybierz' }); }, 1800);   // gdyby Chrome nie otworzył aplikacji
      });
    }
    endCurrentSession() { send({ t: 'stop' }); }
  }
  const ctx = new CastContext();
  const picked = (e) => { const p = pick; if (!p) return; pick = null; clearTimeout(p.t); if (e) p.err(e); else p.ok(null); };
  const setLink = (b) => { if (linking !== b) { linking = b; if (!b) baseAt = Date.now(); link(b); } };
  function start(o) {
    session = new Session(o.name || 'telewizor');
    md = null; setLink(!!o.laczy);
    if (o.media) setMedia(o.media);
    const c = active() && md.media && md.media.customData, ours = !!(c && typeof c.id === 'string');
    picked();
    ctx.fire(CC.SESSION_STATE_CHANGED, { sessionState: ours ? SS.SESSION_RESUMED : SS.SESSION_STARTED });
    ctx.fire(CC.CAST_STATE_CHANGED);
  }
  function stop() {
    if (!session) return;
    for (const f of [...waiting.values()]) f({ ok: false, r: 'koniec' });
    session = null; md = null; linking = false; show();
    ctx.fire(CC.SESSION_STATE_CHANGED, { sessionState: SS.SESSION_ENDED });
    ctx.fire(CC.CAST_STATE_CHANGED);
  }
  function receive(o) {
    heard = Date.now();
    if (o.v && out.version !== o.v) { out.version = o.v; if (known) known(o.v); }
    if (o.t === 'razem') return void (razem && razem(o));
    if (o.t === 'czesc') return hello();
    if (o.t === 'stan') {
      if (own) own(o);
      Object.assign(vol, { level: o.level == null ? 1 : o.level, muted: !!o.muted, fixed: !!o.fixed });
      if (!o.on) return stop();
      if (!session) return start(o);
      setLink(!!o.laczy); if (o.media) setMedia(o.media); show();
    } else if (o.t === 'media') { if (session) setMedia(o.s); }
    else if (o.t === 'odp') { const f = waiting.get(o.id); if (f) f(o); }
    else if (o.t === 'koniec') stop();
    else if (o.t === 'anulowano') picked(o.r ? 'tv:' + o.r : 'cancel');
    else if (o.t === 'info') info && o.txt && info(o.txt);
    else if (o.t === 'awaria') awaria && awaria(o);
    else if ((o.t === 'maBib' || o.t === 'instrukcja' || o.t === 'noc' || o.t === 'zapis') && own) own(o);
  }
  // Po powrocie do aplikacji pytamy o stan. Cisza = system zamknął aplikację w tle i trzeba połączyć się od nowa.
  let heard = 0, probe = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !port || pick) return;
    const t = Date.now(); send({ t: 'stan' }); clearTimeout(probe);
    probe = setTimeout(() => { if (heard < t) stop(); }, 4000);
  });
  // Okno wyboru telewizora zniknęło, a aplikacja milczy: system ją w międzyczasie wyłączył i port jest martwy. Nie czekamy dwóch minut.
  addEventListener('focus', () => {
    const p = pick; if (!p || !port || Date.now() - p.od < 1500) return;
    const t = Date.now(); send({ t: 'stan' }); setTimeout(() => { if (pick === p && heard < t) picked('gluche'); }, 2500);
  });
  const hello = () => send({ t: 'czesc', v: 1 });
  // Chrome po każdym wczytaniu strony daje nowy port.
  function adopt(p) {
    port = p;
    p.onmessage = (e) => { if (port !== p) return; let o; try { o = JSON.parse(e.data); } catch { return; } receive(o); };
    hello();
  }
  const out = {
    version: '',
    adopt, send,
    cast: { media, Image: class { constructor(u) { this.url = u; } }, AutoJoinPolicy: { ORIGIN_SCOPED: 'origin_scoped' } },
    framework: { CastContext, CastContextEventType: CC, CastState: CS, SessionState: SS, SessionEventType: { MEDIA_SESSION: 'mediasession' }, RemotePlayer, RemotePlayerController, RemotePlayerEventType: RP },
  };
  return out;
}
