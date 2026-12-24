// Muzyka → telewizor (Cloudflare Worker „muzyka-tv”).
// Telewizor nie umie odszyfrować naszych plików, więc prosi o utwór tutaj, podając w adresie klucz TYLKO do tego jednego pliku.
// Bez klucza nie da się nic pobrać. Serwer niczego nie zapisuje i nie zna hasła.
//   GET /<id>.m4a?k=<klucz>   dźwięk        GET /<id>.jpg?k=<klucz>   okładka
const SRC = 'https://muzyka.fbcontrol.pl/data/t/';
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
  return 'application/octet-stream';
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'Tylko odczyt.');
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/(t[0-9a-f]{10})\.([a-z0-9]{2,4})$/);
    if (!m) return say(404, 'Muzyka na telewizor.');
    const k = url.searchParams.get('k') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(k)) return say(403, 'Brak klucza.');
    const part = /^(jpg|png|webp)$/.test(m[2]) ? 'c' : 'a';
    const res = await fetch(((env && env.SRC) || SRC) + m[1] + '.' + part, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '300-599': 0 } } });
    if (!res.ok) return say(res.status === 404 ? 404 : 502, 'Nie ma takiego pliku.');
    const enc = new Uint8Array(await res.arrayBuffer());
    let out;
    try {
      const raw = Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.subarray(69, 81) }, key, enc.subarray(81)));
    } catch { return say(403, 'Zły klucz.'); }
    const n = out.length;
    const head = { ...CORS, 'content-type': kind(out), 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' };
    const r = (req.headers.get('range') || '').match(/^bytes=(\d*)-(\d*)$/);
    if (r && (r[1] || r[2])) {
      let a = r[1] ? Number(r[1]) : Math.max(0, n - Number(r[2]));
      let b = r[1] && r[2] ? Math.min(Number(r[2]), n - 1) : n - 1;
      if (a >= n || a > b) return new Response(null, { status: 416, headers: { ...CORS, 'content-range': 'bytes */' + n } });
      head['content-range'] = 'bytes ' + a + '-' + b + '/' + n;
      head['content-length'] = String(b - a + 1);
      return new Response(req.method === 'HEAD' ? null : out.subarray(a, b + 1), { status: 206, headers: head });
    }
    head['content-length'] = String(n);
    return new Response(req.method === 'HEAD' ? null : out, { headers: head });
  },
};
