// Telefon (RzutSamsung.java) steruje telewizorem przez łącznik: telewizor ma nie pytać o pozwolenie. Prawdziwy ekran w Chromium 69 + udawany Samsung + wrangler dev na 8793.
const { spawn, spawnSync } = require('child_process'), dgram = require('dgram'), fs = require('fs'), http = require('http'), crypto = require('crypto');
const sleep = (n) => new Promise((r) => setTimeout(r, n)); let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log((c ? 'OK   ' : 'BŁĄD ') + t); };
const czekaj = async (f, ms = 15000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(60); } return null; };
const set = (o) => new Promise((ok) => { const r = http.request({ port: 18001, path: '/_', method: 'POST' }, (x) => { let b = ''; x.on('data', (y) => b += y); x.on('end', () => ok(JSON.parse(b))); }); r.end(JSON.stringify(o || {})); });
const zamknijEkran = () => spawnSync('pkill', ['-f', 'electron --no-sandbox elapp']);
const L8 = 'ws://127.0.0.1:8793/p/', JAVA = ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dsun.stdout.encoding=UTF-8', '-Dsamsung=18001', '-Dlacznik=' + L8, '-Dwer=2.7', '-cp', 'cls:/usr/share/java/com.android.json.jar', 'pl.fbcontrol.muzyka.Proba'], CT = '/home/claude/work/casttest';
const klucz = { r: crypto.randomBytes(32).toString('base64url'), k: crypto.randomBytes(32).toString('base64url') };
const telefon = () => {
  const P = spawn('java', JAVA, { cwd: CT, stdio: ['pipe', 'pipe', 'inherit'] }); P.o = []; P.aw = []; let z = '';
  P.stdout.on('data', (d) => { z += d; let i; while ((i = z.indexOf('\n')) >= 0) { const o = JSON.parse(z.slice(0, i)); z = z.slice(i + 1); P.o.push(o); if (o.awaria) { P.aw.push(o.awaria); console.log('AWARIA', o.awaria); } if (process.env.GADAJ && (o.log || o.info || o.koniec)) console.log('   #', JSON.stringify(o)); } });
  P.c = (cmd, o) => P.stdin.write(JSON.stringify({ cmd, ...o }) + '\n'); P.st = (o) => P.c('strona', { o }); P.ma = (f, ms) => czekaj(() => { const x = P.o.find((y) => y.strona && f(y.strona)); return x && x.strona; }, ms);
  P.ek = () => { const l = P.o.filter((x) => x.ekran); return l.length ? l[l.length - 1].ekran : {}; }; P.czysc = () => { P.o = P.o.filter((x) => x.ekran).slice(-1); }; P.polacz = (o) => P.c('polacz', { name: 'QLED jarzynowy', ip: '127.0.0.1', port: 0, id: 'samsung:44:5c:e9:10:ce:00', ...o }); return P;
};
(async () => {
  fs.rmSync('/tmp/prof2', { recursive: true, force: true }); const plan = '/tmp/plan2.json'; fs.writeFileSync(plan, JSON.stringify([['czekaj', 900000]]));
  const TVP = spawn('node', ['tv.js'], { env: { ...process.env, PORT: 18001, APP: '1', LACZNIK: L8, LAUNCH: `PROFIL=/tmp/prof2 PLAN=${plan} exec xvfb-run -a -s "-screen 0 1920x1080x24" /home/claude/work/tizen/el/electron --no-sandbox elapp > /tmp/el.log 2>&1` }, stdio: 'inherit' }); await sleep(700);
  const wo = dgram.createSocket('udp4'); wo.bind(19009, '127.0.0.1'); let pobudki = 0, wstaje = 2500; wo.on('message', async () => { if (!pobudki++ && wstaje) { await sleep(wstaje); await set({ power: 'on' }); } });
  let q = await set({ zgoda: 700, pytan: 0 });
  // 1. pierwszy raz: telewizor nie zna klucza
  let P = telefon(); P.c('klucz', klucz); let t0 = Date.now(); P.polacz(); let s = await P.ma((o) => o.t === 'stan' && o.on, 70000); q = await set();
  ok(s && s.tv === '2.8' && q.pytan === 1, 'telewizor bez klucza: jeden raz zwykłym kanałem (pytań: ' + q.pytan + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)'); P.st({ t: 'lacznik', ...klucz }); await sleep(2500);
  // 2. zerwanie: wraca już przez łącznik
  P.czysc(); await set({ zerwij: 1 }); ok(await P.ma((o) => o.t === 'stan' && o.on && !o.laczy, 15000), 'po zerwaniu wraca'); q = await set(); ok(q.pytan === 1, 'i nie pyta drugi raz (' + q.pytan + ')');
  const lib = fs.readFileSync('lib.json', 'utf8'), n = 16000, ile = Math.ceil(lib.length / n); for (let i = 0; i < ile; i++) P.st({ t: 'bib', v: 'v1', nr: i, ile, d: lib.slice(i * n, i * n + n) }); ok(await P.ma((o) => o.t === 'maBib' && o.b === 'v1'), 'biblioteka przez łącznik (' + ile + ' kawałków)');
  const B = JSON.parse(lib), ids = B.t.map((x) => x.i);
  t0 = Date.now(); P.st({ t: 'media', id: 11, m: { type: 'LOAD', ids: ids.join(' '), i: 1, autoplay: true, currentTime: 20, repeatMode: 'REPEAT_ALL', name: 'Wszystkie utwory', key: 'all' } }); ok(await P.ma((o) => o.t === 'odp' && o.id === 11 && o.ok), 'lista przyjęta po ' + (Date.now() - t0) + ' ms');
  ok(await czekaj(() => P.ek().gra && P.ek().poz > 20.5 && P.ek().tytul === B.t[1].t), 'ekran blokady: tytuł i czas'); P.c('nast'); ok(await czekaj(() => P.ek().tytul === B.t[2].t), 'następna'); P.c('przelacz'); ok(await czekaj(() => !P.ek().gra), 'pauza'); P.c('przelacz'); ok(await czekaj(() => P.ek().gra), 'dalej');
  const item = (x) => ({ media: { contentId: 'https://x/' + x.i + '.m4a?k=' + x.k, contentType: 'audio/mp4', metadata: { title: x.t, albumName: 'x'.repeat(700) }, customData: { id: x.i } } }), items = B.t.slice(0, 60).map(item);
  P.st({ t: 'media', id: 12, m: { type: 'LOAD', media: items[3].media, autoplay: true, queueData: { items, startIndex: 3, repeatMode: 'REPEAT_ALL', name: 'Chill' } } }); ok(await P.ma((o) => o.t === 'odp' && o.id === 12 && o.ok) && await czekaj(() => P.ek().tytul === B.t[3].t), 'duże polecenie w kawałkach (' + Math.round(JSON.stringify(items).length / 1000) + ' kB)');
  // 3. telewizor zgaszony w trakcie; „graj” go budzi
  P.czysc(); zamknijEkran(); await set({ power: 'off', zerwij: 1, running: false }); ok(await P.ma((o) => o.t === 'stan' && o.laczy, 15000), 'zgasł: telefon to widzi'); await sleep(12000); ok(!P.o.find((x) => x.koniec), 'i czeka, nie kończy'); pobudki = 0; t0 = Date.now();
  P.czysc(); P.st({ t: 'media', id: 13, m: { type: 'LOAD', ids: ids.join(' '), i: 5, autoplay: true, name: 'Wszystkie utwory', key: 'all' } }); ok(await P.ma((o) => o.t === 'odp' && o.id === 13 && o.ok, 60000) && await czekaj(() => P.ek().gra && P.ek().tytul === B.t[5].t), '„graj” budzi telewizor i gra (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  // 4. zamknięcie pilotem
  P.czysc(); zamknijEkran(); await sleep(300); ok(await czekaj(() => P.o.find((x) => x.koniec && /zamknięty/.test(x.koniec.r)), 20000), 'zamknięcie pilotem kończy'); P.kill('SIGKILL');
  // 5. nowe uruchomienie aplikacji, telewizor wyłączony
  await sleep(1000); await set({ power: 'off', zerwij: 1, running: false }); pobudki = 0; P = telefon(); P.c('klucz', klucz); t0 = Date.now(); P.polacz(); ok(await czekaj(() => P.o.find((x) => x.info === 'Włączam telewizor…')), 'budzi wyłączony telewizor'); s = await P.ma((o) => o.t === 'stan' && o.on, 60000); ok(s && s.bib === 'v1', 'wstał i jest na Muzyce (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  // 6. telewizor już na Muzyce: od razu
  P.c('porzuc'); await sleep(1500); P.czysc(); t0 = Date.now(); P.polacz(); ok(await P.ma((o) => o.t === 'stan' && o.on, 10000), 'telewizor włączony: połączony po ' + (Date.now() - t0) + ' ms');
  P.st({ t: 'zostaw' }); P.st({ t: 'stop' }); ok(await P.ma((o) => o.t === 'koniec' && o.user), '„Odłącz”');
  q = await set(); ok(q.pytan === 1, 'RAZEM pytań telewizora o pozwolenie: ' + q.pytan);
  // 6b. telewizor pyta „Smart Device” przy uruchamianiu aplikacji: ma być jedno okienko, a po „Zezwól” gra
  for (const od401 of [0, 1]) {
    zamknijEkran(); await sleep(1500); await set({ zerwij: 1, running: false, power: 'on', pytaStart: 14000, od401, zna: false, klik: 0, okienka: 0 }); P.czysc(); P.polacz(); s = await P.ma((o) => o.t === 'stan' && o.on, 70000); q = await set();
    ok(s && q.okienka === 1 && P.o.find((x) => x.info && /Zezwól/.test(x.info)), 'okienko „Smart Device”' + (od401 ? ' (odmowa 401)' : '') + ': pokazane razy ' + q.okienka + ', podpowiedź w telefonie, potem gra'); P.c('porzuc'); await sleep(1200);
  }
  await set({ pytaStart: 0 });
  // 7. telewizor się nie budzi
  zamknijEkran(); await sleep(800); await set({ power: 'off', zerwij: 1, running: false }); wstaje = 0; P.czysc(); t0 = Date.now(); P.polacz(); ok(await czekaj(() => P.o.find((x) => x.koniec && /nie włączył/.test(x.koniec.r)), 75000), 'nie budzi się: jasny komunikat po ' + Math.round((Date.now() - t0) / 1000) + ' s');
  // 8. telewizor w połowie obudzony odpowiada bzdurami
  await set({ power: 'on', smieci: 1 }); P.czysc(); P.polacz(); await sleep(20000); P.c('porzuc'); await sleep(1500); P.c('klucz', {}); P.polacz(); await sleep(15000); P.c('porzuc'); await sleep(500); ok(P.exitCode == null && !P.aw.length, 'bzdury z telewizora nie wywracają aplikacji (błędów: ' + P.aw.length + ')');
  console.log(bad ? bad + ' BŁĘDÓW' : 'WSZYSTKO DOBRZE'); P.kill('SIGKILL'); TVP.kill(); zamknijEkran(); process.exit(bad ? 1 : 0);
})();
