// Prawdziwy Chromium 69 (jak w telewizorze). Polecenia z pliku JSON: [["klawisz","ok"],["czekaj",500],["zdjecie","a.png"],["js","kod"]]
const { app, BrowserWindow } = require('electron'); const fs = require('fs');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); app.commandLine.appendSwitch('disable-gpu'); app.disableHardwareAcceleration();
if (process.env.PROFIL) app.setPath('userData', process.env.PROFIL);
const VK = { left: 37, up: 38, right: 39, down: 40, ok: 13, back: 10009, pp: 10252 };
app.on('ready', async () => {
  const w = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, frame: false, show: true, webPreferences: { nodeIntegration: false, webSecurity: true, backgroundThrottling: false } });
  w.webContents.on('console-message', (e, l, m) => console.log('[strona]', m));
  await w.loadURL(process.env.ADRES || 'http://127.0.0.1:18002/ekran.html');
  const js = (c) => w.webContents.executeJavaScript(c, true), sleep = (n) => new Promise((r) => setTimeout(r, n));
  for (const [t, a] of JSON.parse(fs.readFileSync(process.env.PLAN || '/dev/stdin', 'utf8'))) {
    const zd = (n, k) => js(`(()=>{const e=new Event('${n}',{bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{value:${VK[k]}});dispatchEvent(e)})()`);
    if (t === 'klawisz') { for (const k of a.split(' ')) { await zd('keydown', k); await sleep(20); await zd('keyup', k); await sleep(400); } }
    else if (t === 'trzymaj') { await zd('keydown', a); await sleep(150); await zd('keydown', a); await sleep(150); await zd('keydown', a); await zd('keyup', a); }   // jedno dłuższe naciśnięcie
    else if (t === 'dwa') { for (const n of ['keydown', 'keyup']) await zd(n, a); await sleep(150); for (const n of ['keydown', 'keyup']) await zd(n, a); }   // pilot wysyła dwa razy
    else if (t === 'czekaj') await sleep(a);
    else if (t === 'js') { try { console.log('=>', JSON.stringify(await js(a))); } catch (e) { console.log('=> BŁĄD', e); } }
    else if (t === 'zdjecie') await new Promise((r) => w.capturePage((i) => { fs.writeFileSync(a, i.toPNG()); r(); }));
  }
  app.exit(0);
});
