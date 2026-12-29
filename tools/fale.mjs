#!/usr/bin/env node
// Dane do fal muzycznych → zaszyfrowany plik data/t/<id>.f (i pole f w index.json).
// Użycie: node tools/fale.mjs <id>=<plik.f> […]   Plik robi tools/fale/analiza.py z rozdzielonych ścieżek (tools/fale/rozdziel.py).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), P = join(ROOT, 'data/index.json');
const ki = JSON.parse(readFileSync(join(ROOT, 'data/keyinfo.json'), 'utf8')), pub = K.fromB64(ki.pub || ki.publicKey);
let n = 0;
for (const a of process.argv.slice(2)) {
  const [id, plik] = a.split('='), b = new Uint8Array(readFileSync(plik)), idx = JSON.parse(readFileSync(P, 'utf8')), t = idx.tracks.find((x) => x.id === id);
  if (!t) { console.error('nie ma w bibliotece: ' + id); continue; }
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'FALA') { console.error('to nie są fale: ' + plik); continue; }
  writeFileSync(join(ROOT, `data/t/${id}.f`), await K.seal(b, pub));
  t.f = Date.now(); writeFileSync(P, JSON.stringify(idx, null, 1) + '\n'); n++;
}
console.log(n + ' utworów z falami');
