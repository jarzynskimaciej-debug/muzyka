#!/usr/bin/env node
// Obraz z tekstem dla telewizora → zaszyfrowany plik data/t/<id>.v (i pole v w index.json).
// Użycie: node tools/film.mjs <id> <obraz.mp4> <dźwięk.m4a> [<id> <obraz.mp4> <dźwięk.m4a> …]
//   dźwięk.m4a — dokładnie ten sam plik, który jest w bibliotece (ta sama komenda co w dodaj.mjs; sprawdzamy skrót).
// W pliku .v jest tylko obraz i nagłówek filmu; dźwięk serwer dokłada z pliku .a, więc nic nie jest trzymane dwa razy.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const type = (u, p) => String.fromCharCode(...u.subarray(p + 4, p + 8));
function boxes(u, from = 0, to = u.length) {
  const d = new DataView(u.buffer, u.byteOffset), out = [];
  for (let p = from; p + 8 <= to;) { let n = d.getUint32(p), h = 8; if (n === 1) { n = Number(d.getBigUint64(p + 8)); h = 16; } if (!n) n = to - p; out.push({ t: type(u, p), p, a: p + h, b: p + n }); p += n; }
  return out;
}
const inside = (u, box, ...path) => path.reduce((b, t) => b && boxes(u, b.a, b.b).find((x) => x.t === t), box);
// Kawałki (chunks) każdej ścieżki: [początek, długość]
function tracks(u) {
  const d = new DataView(u.buffer, u.byteOffset), moov = boxes(u).find((b) => b.t === 'moov');
  return boxes(u, moov.a, moov.b).filter((b) => b.t === 'trak').map((tr) => {
    const h = inside(u, tr, 'mdia', 'hdlr'), st = inside(u, tr, 'mdia', 'minf', 'stbl'), g = (t) => inside(u, st, t);
    const sz = g('stsz'), one = d.getUint32(sz.a + 4), n = d.getUint32(sz.a + 8), size = (i) => one || d.getUint32(sz.a + 12 + i * 4);
    const sc = g('stsc'), m = d.getUint32(sc.a + 4), co = g('stco') || g('co64'), wide = co.t === 'co64', c = d.getUint32(co.a + 4), out = [];
    for (let k = 0, s = 0, e = 0; k < c; k++) {
      while (e + 1 < m && d.getUint32(sc.a + 8 + (e + 1) * 12) <= k + 1) e++;
      let len = 0; for (let q = d.getUint32(sc.a + 8 + e * 12 + 4); q-- && s < n; s++) len += size(s);
      out.push([wide ? Number(d.getBigUint64(co.a + 8 + k * 8)) : d.getUint32(co.a + 8 + k * 4), len]);
    }
    return { kind: String.fromCharCode(...u.subarray(h.a + 8, h.a + 12)), chunks: out };
  });
}
export function pack(film, audio) {
  const T = tracks(film), V = T.find((t) => t.kind === 'vide'), A = T.find((t) => t.kind === 'soun'), S = tracks(audio)[0];
  if (T.length !== 2 || !V || !A) throw new Error('film ma mieć jeden obraz i jeden dźwięk');
  const a0 = S.chunks[0][0]; let at = a0;
  for (const [p, n] of S.chunks) { if (p !== at) throw new Error('dźwięk w bibliotece nie jest w jednym ciągu'); at += n; }
  const all = [...V.chunks.map((c) => [...c, 0]), ...A.chunks.map((c) => [...c, 1])].sort((x, y) => x[0] - y[0]);
  const hl = all[0][0], rows = []; let pos = hl, ap = a0, st = 1;
  for (const [p, n, k] of all) {
    if (p !== pos) throw new Error('dziura w filmie');
    if (k === 1) { if (Buffer.compare(film.subarray(p, p + n), audio.subarray(ap, ap + n))) throw new Error('dźwięk w filmie jest inny niż w bibliotece'); ap += n; }
    if (k === 0) { if (st) rows.push([0, 0]); rows[rows.length - 1][0] += n; st = 0; } else { if (!rows.length) rows.push([0, 0]); rows[rows.length - 1][1] += n; st = 1; }
    pos += n;
  }
  if (pos !== film.length || ap !== at) throw new Error('film ma coś jeszcze na końcu');
  const head = new Uint8Array(16 + rows.length * 8), d = new DataView(head.buffer);
  head.set([70, 66, 86, 49]); d.setUint32(4, hl); d.setUint32(8, rows.length); d.setUint32(12, a0);
  rows.forEach(([x, y], i) => { d.setUint32(16 + i * 8, x); d.setUint32(20 + i * 8, y); });
  return K.concat(head, film.subarray(0, hl), ...V.chunks.map(([p, n]) => film.subarray(p, p + n)));
}
const a = process.argv.slice(2);
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!a.length || a.length % 3) { console.error('Użycie: node tools/film.mjs <id> <obraz.mp4> <dźwięk.m4a> …'); process.exit(1); }
  const pub = K.fromB64(JSON.parse(readFileSync(join(ROOT, 'data/keyinfo.json'), 'utf8')).pub);
  const p = join(ROOT, 'data/index.json'), idx = JSON.parse(readFileSync(p, 'utf8')), tmp = mkdtempSync(join(tmpdir(), 'mzk-'));
  try {
    for (let i = 0; i < a.length; i += 3) {
      const t = idx.tracks.find((x) => x.id === a[i]), audio = new Uint8Array(readFileSync(a[i + 2])), out = join(tmp, 'f.mp4');
      if (!t || K.hex((await K.sha256(audio)).slice(0, 8)) !== t.h) throw new Error('to nie jest dźwięk utworu ' + a[i]);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', a[i + 1], '-i', a[i + 2], '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', out]);
      const film = new Uint8Array(readFileSync(out)), v = pack(film, audio);
      writeFileSync(join(ROOT, `data/t/${a[i]}.v`), await K.seal(v, pub));
      t.v = Math.max(Date.now(), (t.v || 0) + 1);
      if (process.env.FILM_KOPIA) writeFileSync(join(process.env.FILM_KOPIA, a[i] + '.mp4'), film);   // do testów
      console.log(a[i], 'film', (film.length / 1e6).toFixed(2), 'MB, w bibliotece przybyło', (v.length / 1e6).toFixed(2), 'MB');
    }
    writeFileSync(p, JSON.stringify(idx, null, 1) + '\n');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
