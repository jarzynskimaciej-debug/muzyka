// Program z laptopa (Telewizor.cs, TelewizorSamsung.cs) + prawdziwy ekran telewizora w Chromium 69 + udawany Samsung (8001, 26101, SSDP, budzenie).
const { spawn } = require('child_process'), net = require('net'), dgram = require('dgram'), fs = require('fs'), crypto = require('crypto'), http = require('http');
const sleep = (n) => new Promise((r) => setTimeout(r, n)); let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log((c ? 'OK   ' : 'BŁĄD ') + t); };
const czekaj = async (f, ms = 15000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(60); } return null; };
const set = (o) => new Promise((ok) => { const r = http.request({ port: 18001, path: '/_', method: 'POST' }, (x) => { let b = ''; x.on('data', (y) => b += y); x.on('end', () => ok(JSON.parse(b))); }); r.end(JSON.stringify(o || {})); });
// ---- instalator w telewizorze (jak adb)
let wgrane = null, polecenia = [], wynik = 'app_id[FBCmuzyka1.Muzyka] install start\ninstalling[50]\ninstall completed\nspend time for wascmd is [4120]ms\n';
const WGT = fs.readFileSync('/home/claude/muzyka/tv/samsung/Muzyka.wgt');
function sdb() {
  return net.createServer((s) => {
    let b = Buffer.alloc(0), st = {}; const C = (x) => Buffer.from(x).readUInt32LE(0);
    const wy = (co, a, bb, d = Buffer.alloc(0)) => { const h = Buffer.alloc(24); h.writeUInt32LE(C(co), 0); h.writeUInt32LE(a, 4); h.writeUInt32LE(bb, 8); h.writeUInt32LE(d.length, 12); h.writeUInt32LE([...d].reduce((x, y) => (x + y) >>> 0, 0), 16); h.writeUInt32LE((C(co) ^ 0xffffffff) >>> 0, 20); s.write(Buffer.concat([h, d])); };
    s.on('error', () => {}); s.on('data', (d) => {
      b = Buffer.concat([b, d]);
      while (b.length >= 24) {
        const n = b.readUInt32LE(12); if (b.length < 24 + n) return;
        const co = b.toString('latin1', 0, 4), a = b.readUInt32LE(4), c = b.readUInt32LE(8), dane = b.subarray(24, 24 + n), suma = b.readUInt32LE(16); b = b.subarray(24 + n);
        if ([...dane].reduce((x, y) => (x + y) >>> 0, 0) !== suma) ok(false, 'suma kontrolna');
        if (co === 'CNXN') wy('CNXN', 0x01000000, 4096, Buffer.from('device::QE55Q60TAUXXH\0'));
        else if (co === 'OPEN') { const t = dane.toString().replace(/\0$/, ''); polecenia.push(t); const id = 7000 + a; st[id] = { a, t, buf: Buffer.alloc(0), plik: [] }; wy('OKAY', id, a); if (t.startsWith('shell:')) { setTimeout(() => { for (const l of wynik.match(/[^\n]*\n/g)) wy('WRTE', id, a, Buffer.from(l)); if (/completed/.test(wynik)) set({ app: true }); wy('CLSE', id, a); }, 300); } }
        else if (co === 'WRTE') {
          const x = st[c]; wy('OKAY', c, x.a); x.buf = Buffer.concat([x.buf, dane]);
          for (;;) { if (x.buf.length < 8) break; const k = x.buf.toString('latin1', 0, 4), l = x.buf.readUInt32LE(4); if (k === 'DONE') { wgrane = Buffer.concat(x.plik); x.buf = x.buf.subarray(8); wy('WRTE', c, x.a, Buffer.concat([Buffer.from('OKAY'), Buffer.alloc(4)])); continue; } if (k === 'QUIT') { x.buf = x.buf.subarray(8); continue; } if (x.buf.length < 8 + l) break; const v = x.buf.subarray(8, 8 + l); x.buf = x.buf.subarray(8 + l); if (k === 'STAT') wy('WRTE', c, x.a, Buffer.concat([Buffer.from('STAT'), Buffer.alloc(12)])); else if (k === 'SEND') x.cel = v.toString(); else if (k === 'DATA') x.plik.push(v); polecenia.cel = x.cel; }
        }
      }
    });
  });
}
(async () => {
  for (const f of ['/tmp/tel.json']) try { fs.unlinkSync(f); } catch { }
  fs.rmSync('/tmp/prof2', { recursive: true, force: true });
  const plan = '/tmp/plan2.json'; fs.writeFileSync(plan, JSON.stringify([['czekaj', 600000]]));
  const TVP = spawn('node', ['tv.js'], { env: { ...process.env, PORT: 18001, APP: '0', LAUNCH: `PROFIL=/tmp/prof2 PLAN=${plan} exec xvfb-run -a -s "-screen 0 1920x1080x24" /home/claude/work/tizen/el/electron --no-sandbox elapp > /tmp/el.log 2>&1` }, stdio: 'inherit' }); await sleep(700);
  const ss = dgram.createSocket('udp4'); ss.bind(11900, '127.0.0.1'); let slychac = true; ss.on('message', (m, r) => { if (slychac) ss.send('HTTP/1.1 200 OK\r\nSERVER: Samsung\r\n\r\n', r.port, r.address); });
  const wo = dgram.createSocket('udp4'); wo.bind(19009, '127.0.0.1'); let pobudki = 0; wo.on('message', async (m) => { if (!m.toString('hex').includes('445ce910ce00'.repeat(16))) return ok(false, 'zła pobudka'); if (!pobudki++) { await sleep(2500); await set({ power: 'on' }); } });
  const start = () => { const p = spawn('mono', ['/tmp/Proba.exe', '/tmp/tel.json', '15353', '11900', '18001', '19009', '16101', 'http://127.0.0.1:18002/s/Muzyka.wgt'], { stdio: ['pipe', 'pipe', 'inherit'] }); p.str = []; p.log = []; let z = ''; p.stdout.on('data', (d) => { z += d; let i; while ((i = z.indexOf('\n')) >= 0) { const o = JSON.parse(z.slice(0, i)); z = z.slice(i + 1); if (o.log) { p.log.push(o.log); if (process.env.GADAJ) console.log('   #', o.log); } else { p.str.push(o.strona); if (process.env.GADAJ > 1) console.log('   >', JSON.stringify(o.strona).slice(0, 200)); } } }); p.do = (o) => p.stdin.write(JSON.stringify(o) + '\n'); p.ma = (f, ms) => czekaj(() => p.str.find(f), ms); p.czysc = () => { p.str.length = 0; }; return p; };
  let P = start(); await sleep(6500);
  ok(P.log.some((x) => /widzę: QLED jarzynowy/.test(x) && /mój adres 127\.0\.0\.1/.test(x)), 'znajduje telewizor w sieci i zna swój adres');
  // 1. pierwszy raz: nie ma aplikacji
  P.do({ t: 'wybierz', co: 'ostatni' });
  const ins = await P.ma((o) => o.t === 'instrukcja'); ok(ins && ins.krok === 'tryb' && ins.ip === '127.0.0.1', 'pokazuje, co kliknąć pilotem, z adresem laptopa');
  const S = sdb(); S.listen(16101, '127.0.0.1'); await set({ dev: '1', devip: '127.0.0.1' });
  ok(await P.ma((o) => o.t === 'instrukcja' && o.krok === 'gotowe', 25000), 'po włączeniu trybu dewelopera wgrywa sam');
  ok(wgrane && wgrane.equals(WGT), 'paczka dotarła cała (' + (wgrane && wgrane.length) + ' B)'); ok(polecenia.cel === '/home/owner/share/tmp/sdk_tools/package.wgt,33261' && polecenia.some((x) => x === 'shell:0 vd_appinstall FBCmuzyka1 /home/owner/share/tmp/sdk_tools/package.wgt'), 'dobre polecenia instalacji');
  let s = await P.ma((o) => o.t === 'stan' && o.on, 40000); ok(s && s.name === 'QLED jarzynowy' && s.tv && s.bib === '', 'uruchamia Muzykę na telewizorze i łączy się');
  // 2. biblioteka i granie
  const lib = fs.readFileSync('lib.json', 'utf8'), n = 16000, ile = Math.ceil(lib.length / n); for (let i = 0; i < ile; i++) P.do({ t: 'bib', v: 'v1', nr: i, ile, d: lib.slice(i * n, i * n + n) });
  ok(await P.ma((o) => o.t === 'maBib' && o.b === 'v1'), 'biblioteka na telewizorze');
  const L = JSON.parse(lib), item = (x) => ({ media: { contentId: 'http://127.0.0.1:18002/r/' + x.i + '.m4a?k=' + x.k, contentType: 'audio/mp4', metadata: { title: x.t }, customData: { id: x.i } } }), items = L.t.slice(0, 5).map(item);
  P.czysc(); P.do({ t: 'media', id: 11, m: { type: 'LOAD', media: items[1].media, autoplay: true, currentTime: 20, queueData: { items, startIndex: 1, startTime: 20, repeatMode: 'REPEAT_ALL', name: 'Chill' } } });
  ok(await P.ma((o) => o.t === 'odp' && o.id === 11 && o.ok), 'telewizor przyjął kolejkę');
  let m = await P.ma((o) => o.t === 'media' && o.s && o.s.playerState === 'PLAYING' && o.s.currentTime >= 19.5); ok(m && m.s.media.customData.id === L.t[1].i, 'gra właściwy utwór od 20 sekundy');
  P.czysc(); P.do({ t: 'media', id: 12, m: { type: 'PAUSE' } }); ok(await P.ma((o) => o.t === 'media' && o.s.playerState === 'PAUSED'), 'pauza');
  P.czysc(); P.do({ t: 'media', id: 13, m: { type: 'PLAY' } }); ok(await P.ma((o) => o.t === 'media' && o.s.playerState === 'PLAYING'), 'dalej');
  P.czysc(); P.do({ t: 'media', id: 14, m: { type: 'SEEK', currentTime: 100 } }); ok(await P.ma((o) => o.t === 'media' && Math.abs(o.s.currentTime - 100) < 3), 'przewijanie');
  P.do({ t: 'stan' }); s = await P.ma((o) => o.t === 'stan' && o.media && o.media.items); const it = s.media.items; ok(it.length === 5, 'telewizor podaje kolejkę');
  P.czysc(); P.do({ t: 'media', id: 15, m: { type: 'QUEUE_UPDATE', currentItemId: it[3].itemId } }); ok(await P.ma((o) => o.t === 'media' && o.s.currentItemId === it[3].itemId && o.s.playerState === 'PLAYING'), 'skok do innego utworu');
  P.czysc(); P.do({ t: 'media', id: 16, m: { type: 'QUEUE_REMOVE', itemIds: [it[4].itemId] } }); P.do({ t: 'media', id: 17, m: { type: 'QUEUE_INSERT', items: [item(L.t[9])] } }); ok(await P.ma((o) => o.t === 'media' && o.s.items && o.s.items.length === 5 && o.s.items[4].media.customData.id === L.t[9].i), 'zmiana kolejki bez przerywania');
  // 3. drugie kliknięcie wyciąga Muzykę na wierzch
  let z = await set(), l0 = z.launches; P.do({ t: 'przywolaj' }); await sleep(800); z = await set(); ok(z.launches === l0 + 1, 'ponowne kliknięcie pokazuje Muzykę na telewizorze'); ok(!(z.big > 65000), 'wiadomości nie są za duże');
  // 4. zerwany kanał
  P.czysc(); await set({ zerwij: 1 }); ok(await P.ma((o) => o.t === 'stan' && o.on && o.laczy), 'zerwane połączenie widać'); s = await P.ma((o) => o.t === 'stan' && o.on && !o.laczy && o.media, 20000); ok(s && s.media.playerState === 'PLAYING', 'wraca samo, muzyka gra dalej');
  // 5. program zamknięty i otwarty znowu
  P.do({ t: 'stan' }); await sleep(500); P.kill('SIGKILL'); await sleep(800); P = start(); s = await P.ma((o) => o.t === 'stan' && o.on && !o.laczy, 15000); ok(s && s.media && s.media.playerState === 'PLAYING', 'po otwarciu programu dołącza do grającej muzyki');
  // 6. Muzyka zamknięta na telewizorze, potem kliknięcie
  P.czysc(); require('child_process').spawnSync('pkill', ['-f', 'electron --no-sandbox elapp']); ok(await P.ma((o) => o.t === 'koniec' && !o.user, 12000), 'zamknięcie Muzyki pilotem kończy połączenie');
  await sleep(1500); P.czysc(); P.do({ t: 'wybierz', co: 'ostatni' }); s = await P.ma((o) => o.t === 'stan' && o.on, 40000); ok(s && s.bib === 'v1' && s.media && s.media.playerState === 'PAUSED', 'kliknięcie otwiera ją znowu, z biblioteką i ostatnim utworem');
  // 7. telewizor wyłączony
  await sleep(500); require('child_process').spawnSync('pkill', ['-f', 'electron --no-sandbox elapp']); slychac = false; await set({ power: 'off', zerwij: 1, running: false }); await sleep(3000); P.czysc();
  P.do({ t: 'wybierz', co: 'ostatni' }); ok(await P.ma((o) => o.t === 'info' && /Włączam/.test(o.txt)), 'budzi wyłączony telewizor'); s = await P.ma((o) => o.t === 'stan' && o.on && !o.laczy, 60000); ok(s, 'telewizor wstał i jest na Muzyce'); ok(pobudki > 0, 'pakiet budzący poszedł');
  // 8. koniec z laptopa
  P.czysc(); P.do({ t: 'stop' }); ok(await P.ma((o) => o.t === 'koniec' && o.user), '„graj znowu na tym urządzeniu” kończy');
  console.log(bad ? bad + ' BŁĘDÓW' : 'WSZYSTKO DOBRZE'); if (bad) console.log(P.log.slice(-25).join('\n'));
  P.kill('SIGKILL'); TVP.kill(); require('child_process').spawnSync('pkill', ['-f', 'electron --no-sandbox elapp']); process.exit(bad ? 1 : 0);
})();
