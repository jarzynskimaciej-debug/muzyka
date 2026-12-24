// Muzyka → telewizor (Cloudflare Worker „muzyka-tv”).
// Telewizor nie umie odszyfrować naszych plików, więc prosi o utwór tutaj, podając w adresie klucz TYLKO do tego jednego utworu.
// Bez klucza nie da się nic pobrać. Serwer niczego nie zapisuje i nie zna hasła.
//   GET /<id>.m4a?k=<klucz>            dźwięk        GET /<id>.jpg?k=<klucz>   okładka
//   GET /<id>.mp4?k=<klucz>&v=<klucz>&n=<wersja>     film z tekstem: obraz z pliku .v, dźwięk z tego samego .a co zawsze
// Plan darmowy daje ok. 10 ms procesora na zapytanie, a cały film (9 MB) kosztuje ponad 40 ms. Dlatego na prośbę „od X do końca” oddajemy
// najwyżej CAP bajtów (206 z krótszym zakresem), a odtwarzacz sam prosi o dalszy ciąg. Pobieramy też tylko potrzebne kawałki plików.
const SRC = 'https://muzyka.fbcontrol.pl/data/t/';
const STEP = 1048576, CAP = 1048576;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'range', 'access-control-expose-headers': 'content-length, content-range, accept-ranges' };
const say = (status, text) => new Response(text, { status, headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' } });

function kind(u) {
  const s = String.fromCharCode(...u.subarray(0, 12));
  if (s.slice(4, 8) === 'ftyp') return 'audio/mp4';
  if (s.startsWith('ID3') || (u[0] === 0xff && (u[1] & 0xe0) === 0xe0 && u[1] !== 0xd8)) return 'audio/mpeg';
  if (u[0] === 0xff && u[1] === 0xd8) return 'image/jpeg';
  if (s.startsWith('\x89PNG')) return 'image/png';
  if (s.startsWith('RIFF')) return s.slice(8, 12) === 'WEBP' ? 'image/webp' : 'audio/wav';
  if (s.startsWith('OggS')) return 'audio/ogg';
  if (s.startsWith('fLaC')) return 'audio/flac';
  return '';
}

// Kawałek zaszyfrowanego pliku [from, to) i jego pełna długość.
async function part(url, from, to) {
  const r = await fetch(url, { headers: { range: 'bytes=' + from + '-' + (to - 1) }, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '300-599': 0 } } });
  if (!r.ok) throw r.status;
  const u = new Uint8Array(await r.arrayBuffer());
  if (r.status !== 206) return { size: u.length, u: u.subarray(from, to) };
  return { size: Number((r.headers.get('content-range') || '').split('/')[1]), u };
}
// Początki plików zostają na chwilę w pamięci: telewizor pyta o ten sam utwór po kawałku.
const mem = new Map();
function head(url, n) {
  if (!mem.has(url)) {
    const p = part(url, 0, n);
    mem.set(url, p); p.catch(() => mem.delete(url));
    while (mem.size > 12) mem.delete(mem.keys().next().value);
  }
  return mem.get(url);
}
// AES-GCM to w środku AES-CTR z licznikiem od 2, dlatego da się odszyfrować dowolny kawałek bez całej reszty.
async function opener(url, k, n) {
  const raw = Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-CTR', false, ['decrypt']);
  const h = await head(url, n), iv = h.u.subarray(69, 81), size = h.size - 81 - 16;
  const read = async (from, to) => {
    if (to <= from) return new Uint8Array(0);
    const block = Math.floor(from / 16), a = 81 + block * 16, b = 81 + to, counter = new Uint8Array(16);
    counter.set(iv); new DataView(counter.buffer).setUint32(12, block + 2);
    const enc = b <= h.u.length ? h.u.subarray(a, b) : (await part(url, a, b)).u;
    const u = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CTR', counter, length: 32 }, key, enc));
    return u.subarray(from - block * 16);
  };
  return { size, read };
}
// Plik .v: „FBV1”, długość nagłówka, liczba kawałków, początek dźwięku w .a, [obraz, dźwięk]…, nagłówek mp4, obraz.
async function table(v) {
  const h = await v.read(0, 16), d = new DataView(h.buffer, h.byteOffset);
  if (String.fromCharCode(...h.subarray(0, 4)) !== 'FBV1') return null;
  const hl = d.getUint32(4), n = d.getUint32(8), a0 = d.getUint32(12), t = await v.read(16, 16 + n * 8), T = new DataView(t.buffer, t.byteOffset);
  const at = new Uint32Array(n + 1), vo = new Uint32Array(n + 1), ao = new Uint32Array(n + 1), v0 = 16 + n * 8;
  at[0] = hl; vo[0] = v0 + hl; ao[0] = a0;
  for (let i = 0; i < n; i++) { const x = T.getUint32(i * 8), y = T.getUint32(i * 8 + 4); at[i + 1] = at[i] + x + y; vo[i + 1] = vo[i] + x; ao[i + 1] = ao[i] + y; }
  return { hl, n, a0, v0, at, vo, ao };
}
const tables = new Map();
async function film(v, a, name) {
  let t0 = tables.get(name);
  if (!t0) { t0 = await table(v); if (!t0) return null; tables.set(name, t0); while (tables.size > 8) tables.delete(tables.keys().next().value); }
  const { hl, n, a0, v0, at, vo, ao } = t0;
  if (vo[n] !== v.size || ao[n] > a.size) return null;
  const read = async (from, to) => {
    const out = new Uint8Array(to - from);
    let i = 0, hi = n;
    while (i < hi - 1) { const m = (i + hi) >> 1; if (at[m] <= from) i = m; else hi = m; }
    let j = i; while (j < n && at[j + 1] < to) j++;
    // obraz i dźwięk z całego zakresu odszyfrowujemy jednym ruchem, potem przekładamy na zmianę
    const last = to <= hl ? i : Math.min(j + 1, n), [V, A, H] = await Promise.all([v.read(vo[i], vo[last]), a.read(ao[i], ao[last]), from < hl ? v.read(v0 + from, v0 + Math.min(hl, to)) : null]);
    if (H) out.set(H, 0);
    for (let k = i; k < last; k++) {
      const x = vo[k + 1] - vo[k], y = ao[k + 1] - ao[k];
      for (const [p, len, src, off] of [[at[k], x, V, vo[k] - vo[i]], [at[k] + x, y, A, ao[k] - ao[i]]]) {
        const s = Math.max(p, from), e = Math.min(p + len, to);
        if (e > s) out.set(src.subarray(off + s - p, off + e - p), s - from);
      }
    }
    return out;
  };
  return { size: at[n], read };
}
function stream(f, from, to) {
  if (to - from <= STEP) return f.read(from, to);
  const { readable, writable } = typeof FixedLengthStream === 'function' ? new FixedLengthStream(to - from) : new TransformStream();
  (async () => {
    const w = writable.getWriter();
    for (let p = from; p < to; p += STEP) { await w.ready; await w.write(await f.read(p, Math.min(to, p + STEP))); }
    await w.close();
  })().catch(() => {});        // telewizor przerwał pobieranie (przewinięcie, następny utwór)
  return readable;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'Tylko odczyt.');
    const url = new URL(req.url), q = url.searchParams;
    const m = url.pathname.match(/^\/(t[0-9a-f]{10})\.([a-z0-9]{2,4})$/);
    if (!m) return say(404, 'Muzyka na telewizor.');
    const good = (k) => /^[A-Za-z0-9_-]{43}$/.test(k || ''), video = m[2] === 'mp4', base = ((env && env.SRC) || SRC) + m[1];
    if (!good(q.get('k')) || (video && !good(q.get('v')))) return say(403, 'Brak klucza.');
    let f, type;
    try {
      const snd = opener(base + (/^(jpg|png|webp)$/.test(m[2]) ? '.c' : '.a'), q.get('k'), 1105);
      const pic = video ? opener(base + '.v?n=' + (parseInt(q.get('n'), 10) || 0), q.get('v'), 262144) : null;
      if (pic) pic.catch(() => {});
      f = await snd; type = kind(await f.read(0, Math.min(16, f.size)));
      if (!type) return say(403, 'Zły klucz.');
      if (video) { f = await film(await pic, f, m[1] + (q.get('n') || '')); type = 'video/mp4'; if (!f) return say(403, 'Zły klucz.'); }
    } catch (e) { if (typeof e === 'number') return say(e === 404 ? 404 : 502, 'Nie ma takiego pliku.'); throw e; }
    const n = f.size, hd = { ...CORS, 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' };
    let a = 0, b = n - 1, status = 200;
    const r = (req.headers.get('range') || '').match(/^bytes=(\d*)-(\d*)$/);
    if (r && (r[1] || r[2])) {
      a = r[1] ? Number(r[1]) : Math.max(0, n - Number(r[2]));
      if (r[1] && r[2]) b = Math.min(Number(r[2]), n - 1);
      else if (video) b = Math.min(n - 1, a + CAP - 1);
      if (a >= n || a > b) return new Response(null, { status: 416, headers: { ...CORS, 'content-range': 'bytes */' + n } });
      hd['content-range'] = 'bytes ' + a + '-' + b + '/' + n;
      status = 206;
    }
    hd['content-length'] = String(b - a + 1);
    return new Response(req.method === 'HEAD' ? null : await (video ? stream(f, a, b + 1) : f.read(a, b + 1)), { status, headers: hd });
  },
};
