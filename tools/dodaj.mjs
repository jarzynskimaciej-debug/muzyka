#!/usr/bin/env node
// Dodaje utwór do biblioteki: wyciąga dźwięk (bez utraty jakości, gdy się da) i okładkę,
// szyfruje kluczem publicznym z data/keyinfo.json i dopisuje do data/index.json.
//
// Użycie:
//   node tools/dodaj.mjs <plik.mp4|m4a|mp3|wav> [--title "…"] [--album "…"] [--genre "…"] [--artist "…"]
//                        [--cover okladka.jpg] [--frame 20] [--added 2026-12-21T10:00:00Z] [--playlist "Nazwa"] [--force]
// Potrzebne: node 20+, ffmpeg i ffprobe w PATH.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as K from '../crypto.js';
import { queueAdd } from './do-playlisty.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = {};
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--force') opt.force = true;
  else if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else files.push(args[i]);
}
if (files.length !== 1) {
  console.error('Użycie: node tools/dodaj.mjs <plik> [--title …] [--album …] [--genre …] [--artist …] [--cover obraz] [--frame sekundy] [--added ISO] [--force]');
  process.exit(1);
}
const src = files[0];
const kiPath = join(ROOT, 'data/keyinfo.json');
if (!existsSync(kiPath)) { console.error('Brak data/keyinfo.json — najpierw hasło (tools/klucz.mjs).'); process.exit(1); }
const ki = JSON.parse(readFileSync(kiPath, 'utf8'));
const pub = K.fromB64(ki.pub);

const run = (cmd, a) => execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] });
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags:stream=index,codec_type,codec_name,width,height:stream_disposition=attached_pic', '-of', 'json', src]).toString());
const tags = Object.fromEntries(Object.entries((probe.format && probe.format.tags) || {}).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
const aS = probe.streams.find((s) => s.codec_type === 'audio');
if (!aS) { console.error('W pliku nie ma ścieżki dźwiękowej.'); process.exit(1); }
const vS = probe.streams.find((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
const picS = probe.streams.find((s) => s.codec_type === 'video' && s.disposition && s.disposition.attached_pic);
const duration = Number(probe.format.duration) || 0;

const tmp = mkdtempSync(join(tmpdir(), 'mzk-'));
try {
  let audioPath, mime, ext;
  if (aS.codec_name === 'aac') {
    audioPath = join(tmp, 'a.m4a'); mime = 'audio/mp4'; ext = 'm4a';
    run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:a:0', '-vn', '-c:a', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', audioPath]);
  } else if (aS.codec_name === 'mp3') {
    audioPath = join(tmp, 'a.mp3'); mime = 'audio/mpeg'; ext = 'mp3';
    run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:a:0', '-vn', '-c:a', 'copy', '-map_metadata', '-1', '-id3v2_version', '0', audioPath]);
  } else {
    audioPath = join(tmp, 'a.m4a'); mime = 'audio/mp4'; ext = 'm4a';
    run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '192k', '-map_metadata', '-1', '-movflags', '+faststart', audioPath]);
  }
  const audio = new Uint8Array(readFileSync(audioPath));
  const h = K.hex((await K.sha256(audio)).slice(0, 8));

  const idxPath = join(ROOT, 'data/index.json');
  const idx = existsSync(idxPath) ? JSON.parse(readFileSync(idxPath, 'utf8')) : { v: 1, tracks: [], playlists: [] };
  idx.tracks = idx.tracks || []; idx.playlists = idx.playlists || [];
  const dup = idx.tracks.find((t) => t.h === h);
  if (dup && !opt.force) { console.error(`Ten utwór już jest w bibliotece (id ${dup.id}). Użyj --force, żeby dodać drugi raz.`); process.exit(2); }

  let coverPath = null;
  const sq = "crop='min(iw,ih)':'min(iw,ih)',scale='min(720,iw)':'min(720,ih)'";
  if (opt.cover) {
    coverPath = join(tmp, 'c.jpg');
    run('ffmpeg', ['-v', 'error', '-y', '-i', opt.cover, '-frames:v', '1', '-vf', sq, '-q:v', '3', coverPath]);
  } else if (vS) {
    coverPath = join(tmp, 'c.jpg');
    const at = opt.frame != null ? Number(opt.frame) : Math.min(20, duration / 3 || 0);
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', src, '-frames:v', '1', '-vf', sq, '-q:v', '3', coverPath]);
  } else if (picS) {
    coverPath = join(tmp, 'c.jpg');
    run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', `0:${picS.index}`, '-frames:v', '1', '-vf', sq, '-q:v', '3', coverPath]);
  }

  const pretty = (n) => n.replace(/\.[a-z0-9]+$/i, '').replace(/^[0-9a-f]{8}-/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const meta = {
    v: 1,
    title: opt.title || tags.title || pretty(basename(src)),
    artist: opt.artist || tags.artist || '',
    album: opt.album || tags.album || '',
    genre: opt.genre || tags.genre || '',
    duration: Math.round(duration * 100) / 100,
    mime, ext, size: audio.length,
    cover: coverPath ? 'image/jpeg' : null,
    added: opt.added || new Date().toISOString(),
    u: Date.now(),
  };
  const id = 't' + K.hex(K.rand(5));
  mkdirSync(join(ROOT, 'data/t'), { recursive: true });
  const a = await K.sealKeyed(audio, pub);
  writeFileSync(join(ROOT, `data/t/${id}.a`), a.data);
  writeFileSync(join(ROOT, `data/t/${id}.m`), await K.sealJSON(meta, pub));
  const c = coverPath ? await K.sealKeyed(new Uint8Array(readFileSync(coverPath)), pub) : null;
  if (c) writeFileSync(join(ROOT, `data/t/${id}.c`), c.data);
  // link do utworu (Wyślij link)
  const code = await K.shareCode(a.key);
  mkdirSync(join(ROOT, 'data/s'), { recursive: true });
  writeFileSync(join(ROOT, `data/s/${await K.shareName(code)}.s`), await K.sealShare(K.shareRec(id, meta, a.key, c && c.key), code));
  const p = opt.born || K.bornOf(new Uint8Array(readFileSync(src))) || opt.added;   // kiedy utwór powstał (podpis w pliku z Gemini)
  idx.tracks.push({ id, h, added: meta.added, u: meta.u, ...(p ? { p } : {}) });
  writeFileSync(idxPath, JSON.stringify(idx, null, 1) + '\n');
  if (opt.playlist) await queueAdd(opt.playlist, [id]);
  console.log(JSON.stringify({ id, title: meta.title, album: meta.album, genre: meta.genre, duration: meta.duration, mime, audioKB: Math.round(audio.length / 1024), cover: !!coverPath, playlist: opt.playlist || null }));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
