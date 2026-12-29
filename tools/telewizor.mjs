#!/usr/bin/env node
// Telewizory w domu → zaszyfrowany plik data/tv.enc. Dzięki niemu każdy komputer zna telewizor od razu po zalogowaniu i umie go obudzić, nawet gdy nigdy go nie widział.
// Użycie: node tools/telewizor.mjs <plik.json>   {"tv":[{"id","nazwa","model","ip","port":0,"samsung":true,"mac":["…"]}]}  (plik jawny trzymać poza repozytorium)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ki = JSON.parse(readFileSync(join(process.env.DANE || join(ROOT, 'data'), 'keyinfo.json'), 'utf8')), o = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (!Array.isArray(o.tv) || !o.tv.every((t) => t.ip && t.mac && t.mac.length)) { console.error('Każdy telewizor musi mieć ip i mac.'); process.exit(1); }
writeFileSync(join(process.env.DANE || join(ROOT, 'data'), 'tv.enc'), await K.sealJSON(o, K.fromB64(ki.pub)));
console.log('zapisano: ' + o.tv.map((t) => t.nazwa).join(', '));
