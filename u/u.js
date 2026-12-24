// Strona dla osoby, która dostała link do jednego utworu. Bez hasła i bez dostępu do reszty biblioteki:
// kod z adresu (po #, nie trafia na serwer) otwiera plik z kluczami tylko do tego utworu.
import * as K from '../crypto.js?v=1.2.0';

const $ = (id) => document.getElementById(id);
const PLAY = 'M8 5v14l11-7z', PAUSE = 'M6 19h4V5H6v14zm8-14v14h4V5h-4z';
const audio = new Audio();
let want = false, ready = false, seeking = false, rec = null, loadNo = 0, urls = [];
const fmt = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

class Gone extends Error {}
async function get(path, onProgress) {
  const r = await fetch(new URL('../data/' + path, import.meta.url));
  if (r.status === 404) throw new Gone();
  if (!r.ok) throw new Error('serwer ' + r.status);
  const all = Number(r.headers.get('content-length')) || 0;
  if (!onProgress || !r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = [];
  let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (all) onProgress(Math.min(1, n / all)); }
  return K.concat(...parts);
}
function blobUrl(u8, type) { const u = URL.createObjectURL(new Blob([u8], { type })); urls.push(u); return u; }

function fail(title, text, again) {
  audio.pause();
  $('play').hidden = true; $('fail').hidden = false;
  $('ft').textContent = title; $('fp').textContent = text; $('fb').hidden = !again;
}
async function load() {
  const no = ++loadNo;
  audio.pause(); audio.removeAttribute('src');
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  ready = false; rec = null;
  $('play').hidden = false; $('fail').hidden = true; $('seek').disabled = true; $('pp').classList.add('loading');
  $('note').textContent = 'Wczytuję…';
  const code = (location.hash.slice(1).match(/^[A-Za-z0-9]{16}(?![A-Za-z0-9])/) || [])[0];
  if (!code) return fail('Link jest niepełny', 'Poproś o przesłanie go jeszcze raz.');
  try {
    rec = await K.openShare(await get(`s/${await K.shareName(code)}.s`), code);
    if (no !== loadNo) return;
    document.title = rec.t;
    $('title').textContent = rec.t;
    $('sub').textContent = [rec.r, rec.l].filter(Boolean).join(', ');
    $('dur').textContent = fmt(rec.d);
    if (rec.c) loadCover(no).catch((e) => console.warn('okładka', e));
    const enc = await get(`t/${rec.id}.a`, (p) => { if (no === loadNo) $('note').textContent = 'Wczytuję ' + Math.round(p * 100) + '%'; });
    const plain = await K.openWithKey(enc, K.fromB64(rec.a));
    if (no !== loadNo) return;
    audio.src = blobUrl(plain, rec.m);
    ready = true;
    $('pp').classList.remove('loading'); $('note').textContent = ''; $('seek').disabled = false;
    if (want) play();
  } catch (e) {
    if (no !== loadNo) return;
    console.warn(e);
    if (e instanceof Gone) fail('Tej piosenki już tu nie ma', 'Link jest niepełny albo utwór został usunięty.');
    else if (!window.isSecureContext || !crypto.subtle) fail('Ta przeglądarka nie otworzy utworu', 'Skopiuj link i otwórz go w Chrome albo Safari.');
    else fail('Nie udało się wczytać utworu', 'Sprawdź internet i spróbuj jeszcze raz.', true);
  }
}
async function loadCover(no) {
  const url = blobUrl(await K.openWithKey(await get(`t/${rec.id}.c`), K.fromB64(rec.c)), 'image/jpeg');
  if (no !== loadNo) return;
  const img = $('cover');
  img.onload = () => { $('u').style.setProperty('--tint', tint(img)); };
  img.src = url;
  media(url);
}
function tint(img) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data;
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), k = .1 + (mx ? (mx - mn) / mx : 0);
    r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; w += k;
  }
  const m = Math.max(r, g, b) / w, s = Math.min(1, 120 / (m || 1));   // przygaszony kolor okładki, żeby biały tekst był czytelny
  return `rgb(${[r, g, b].map((v) => Math.round(v / w * s)).join(' ')})`;
}
function media(cover) {
  if (!('mediaSession' in navigator) || !rec) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: rec.t, artist: rec.r || rec.l || '', album: rec.l || '', artwork: cover ? [{ src: cover, sizes: '720x720', type: 'image/jpeg' }] : [] });
}

function play() { audio.play().catch(() => { want = false; draw(); }); }
function toggle() {
  want = ready ? audio.paused : !want;
  if (ready) { if (want) play(); else audio.pause(); }
  draw();
}
function draw() {
  const on = ready ? !audio.paused : want;
  $('ppi').setAttribute('d', on ? PAUSE : PLAY);
  $('pp').setAttribute('aria-label', on ? 'Wstrzymaj' : 'Odtwórz');
}
function time() {
  const d = audio.duration && isFinite(audio.duration) ? audio.duration : (rec && rec.d) || 0;
  $('dur').textContent = fmt(d);
  if (seeking) return;
  const p = d ? audio.currentTime / d : 0;
  $('cur').textContent = fmt(audio.currentTime);
  $('seek').value = Math.round(p * 1000); $('seek').style.setProperty('--p', p * 100 + '%');
}
for (const e of ['play', 'pause', 'playing']) audio.addEventListener(e, draw);
for (const e of ['timeupdate', 'loadedmetadata', 'seeked']) audio.addEventListener(e, time);
audio.addEventListener('ended', () => { want = false; audio.currentTime = 0; draw(); time(); });
$('pp').addEventListener('click', toggle);
$('fb').addEventListener('click', load);
$('seek').addEventListener('input', () => { seeking = true; const v = $('seek').value / 1000; $('seek').style.setProperty('--p', v * 100 + '%'); $('cur').textContent = fmt(v * (audio.duration || 0)); });
$('seek').addEventListener('change', () => { seeking = false; if (audio.duration) audio.currentTime = $('seek').value / 1000 * audio.duration; time(); });
document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.target.closest('button, input')) { e.preventDefault(); toggle(); } });
if ('mediaSession' in navigator) {
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
  set('play', play); set('pause', () => audio.pause());
  set('seekto', (d) => { audio.currentTime = d.seekTime; });
}
window.addEventListener('hashchange', load);
load();
