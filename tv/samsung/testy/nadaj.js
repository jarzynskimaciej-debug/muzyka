// Udawany laptop: wysyła bibliotekę i polecenia. node nadaj.js [bib] ['{"t":...}'...]
const WebSocket = require('ws'), fs = require('fs'); const s = new WebSocket('ws://127.0.0.1:18001/api/v2/channels/pl.fbcontrol.muzyka?name=test');
const send = (d) => s.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'fbc.do', to: 'broadcast', data: d } }));
s.on('message', (m) => { m = JSON.parse(m); if (m.event === 'fbc.od') console.log('<', JSON.stringify(m.data).slice(0, 260)); });
s.on('open', async () => { for (const a of process.argv.slice(2)) { if (a === 'bib') { const t = fs.readFileSync('lib.json', 'utf8'), n = 16000, ile = Math.ceil(t.length / n); for (let i = 0; i < ile; i++) send({ t: 'bib', v: 'proba1', nr: i, ile, d: t.slice(i * n, i * n + n) }); } else if (/^\d+$/.test(a)) { await new Promise((r) => setTimeout(r, +a)); } else send(JSON.parse(a)); } setTimeout(() => process.exit(), 1200); });
