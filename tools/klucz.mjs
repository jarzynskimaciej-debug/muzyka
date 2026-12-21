#!/usr/bin/env node
// Zapisuje kod z ekranu „Ustaw hasło” jako data/keyinfo.json.
// Użycie: node tools/klucz.mjs MZK1.xxxxxxxx [--force]
// Kod zawiera klucz prywatny ZASZYFROWANY hasłem + klucz publiczny. Hasła w nim nie ma.

import { writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = process.argv.slice(2).find((a) => a.startsWith('MZK1.'));
const force = process.argv.includes('--force');
if (!code) { console.error('Użycie: node tools/klucz.mjs MZK1.… [--force]'); process.exit(1); }
const out = join(ROOT, 'data/keyinfo.json');
const ki = await K.keyinfoFromCode(code);
if (existsSync(out)) {
  const old = JSON.parse(readFileSync(out, 'utf8'));
  if (old.pub !== ki.pub) {
    const n = existsSync(join(ROOT, 'data/t')) ? readdirSync(join(ROOT, 'data/t')).length : 0;
    if (!force) { console.error(`Inny klucz niż obecny (${old.fp} → ${ki.fp}). ${n} plików w data/t jest zaszyfrowanych starym kluczem. Użyj --force tylko świadomie.`); process.exit(2); }
  }
}
ki.created = new Date().toISOString();
writeFileSync(out, JSON.stringify(ki, null, 1) + '\n');
console.log('Zapisano data/keyinfo.json, odcisk klucza:', ki.fp);
