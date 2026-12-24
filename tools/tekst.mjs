#!/usr/bin/env node
// Tekst piosenki z czasem każdego słowa → zaszyfrowany plik data/t/<id>.l (i pole l w index.json).
// Użycie: node tools/tekst.mjs <id> <tekst.json> [<id> <tekst.json> …]
//   tekst.json: { v: 1, l: [[początek, koniec, [[początek, koniec, "słowo"], …], 1 = drugi głos], …] } — sekundy
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export function check(d) {
  if (!d || d.v !== 1 || !Array.isArray(d.l) || !d.l.length) throw new Error('to nie jest plik z tekstem');
  let last = 0;
  for (const [a, b, w] of d.l) {
    if (!(a >= last - 0.001) || !(b >= a) || !w.length) throw new Error(`zły wiersz ${a}–${b}`);
    let t = a - 0.001;
    for (const [s, e, x] of w) { if (!(s >= t) || !(e > s) || typeof x !== 'string' || !x) throw new Error(`złe słowo „${x}” ${s}–${e}`); t = s; }
    last = a;
  }
  return d;
}
const a = process.argv.slice(2);
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!a.length || a.length % 2) { console.error('Użycie: node tools/tekst.mjs <id> <tekst.json> …'); process.exit(1); }
  const pub = K.fromB64(JSON.parse(readFileSync(join(ROOT, 'data/keyinfo.json'), 'utf8')).pub);
  const p = join(ROOT, 'data/index.json'), idx = JSON.parse(readFileSync(p, 'utf8'));
  for (let i = 0; i < a.length; i += 2) {
    const t = idx.tracks.find((x) => x.id === a[i]);
    if (!t || !existsSync(join(ROOT, `data/t/${a[i]}.a`))) throw new Error('nie ma utworu ' + a[i]);
    const d = check(JSON.parse(readFileSync(a[i + 1], 'utf8')));
    writeFileSync(join(ROOT, `data/t/${a[i]}.l`), await K.sealJSON(d, pub));
    t.l = Math.max(Date.now(), (t.l || 0) + 1);
    console.log(a[i], d.l.length, 'wierszy');
  }
  writeFileSync(p, JSON.stringify(idx, null, 1) + '\n');
}
