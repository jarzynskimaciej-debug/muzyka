#!/usr/bin/env node
// Zleca odtwarzaczom dodanie utworów do playlisty o podanej nazwie (każde urządzenie zrobi to raz;
// gdy playlisty nie ma, założy ją). Zlecenie jest zaszyfrowane kluczem publicznym.
// Użycie: node tools/do-playlisty.mjs "Rock and Roll" <idUtworu> [<idUtworu> ...]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function queueAdd(playlist, trackIds) {
  const pub = K.fromB64(JSON.parse(readFileSync(join(ROOT, 'data/keyinfo.json'), 'utf8')).pub);
  const idxPath = join(ROOT, 'data/index.json');
  const idx = JSON.parse(readFileSync(idxPath, 'utf8'));
  idx.queue = idx.queue || [];
  mkdirSync(join(ROOT, 'data/q'), { recursive: true });
  const ids = [];
  for (const track of trackIds) {
    if (!idx.tracks.some((t) => t.id === track)) throw new Error('Nie ma utworu ' + track + ' w data/index.json');
    const id = 'q' + K.hex(K.rand(5));
    writeFileSync(join(ROOT, `data/q/${id}.q`), await K.sealJSON({ op: 'add', playlist, track, at: new Date().toISOString() }, pub));
    idx.queue.push({ id });
    ids.push(id);
  }
  writeFileSync(idxPath, JSON.stringify(idx, null, 1) + '\n');
  return ids;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [playlist, ...tracks] = process.argv.slice(2);
  if (!playlist || !tracks.length) { console.error('Użycie: node tools/do-playlisty.mjs "Nazwa playlisty" <idUtworu> [...]'); process.exit(1); }
  const ids = await queueAdd(playlist, tracks);
  console.log(JSON.stringify({ playlist, tracks, queue: ids }));
}
