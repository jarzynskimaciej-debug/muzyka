// „W playerze niech będzie opcja ściągnięcia go dla wersji iPhone, Windows czy Android w każdej chwili albo puszczenie linku do pobrania” (29.12.2026).
// Wspólne dla odtwarzacza (przycisk „Pobierz aplikację”) i strony do wysłania: https://muzyka.fbcontrol.pl/pobierz/ (#iphone, #android, #windows).
const UA = navigator.userAgent;
export const LINK = 'https://muzyka.fbcontrol.pl/pobierz/';
export const DOMYSLNY = /iP(hone|ad|od)/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iphone' : /Android/.test(UA) ? 'android' : /Windows NT/.test(UA) ? 'windows' : '';
// **tekst** = pogrubienie
export const APKI = {
  iphone: {
    nazwa: 'iPhone', na: 'na iPhone’a', dla: 'Także iPad', przycisk: 'Pokaż, jak dodać', start: 'Dodaj Muzykę do iPhone’a',
    kroki: [
      'Otwórz **muzyka.fbcontrol.pl** w przeglądarce **Safari**.',
      'Dotknij **Udostępnij** (kwadrat ze strzałką w górę). Gdy go nie widać, jest pod trzema kropkami **•••** przy adresie.',
      'Przewiń listę i wybierz **Do ekranu początkowego**, potem **Dodaj**.',
      'Otwórz Muzykę z nowej ikonki i wpisz hasło. Piosenki pobiorą się same.',
    ],
  },
  android: {
    nazwa: 'Android', na: 'na Androida', dla: 'Samsung, Xiaomi, Pixel i inne telefony', plik: 'Muzyka.apk', przycisk: 'Pobierz', start: 'Pobierz na Androida',
    kroki: [
      'Otwórz pobrany plik **Muzyka.apk** (z powiadomienia albo z aplikacji Pliki → Pobrane).',
      'Gdy telefon zapyta o zgodę, zezwól na instalowanie z tego źródła. Przy ostrzeżeniu wybierz **Zainstaluj mimo to**.',
      'Dotknij **Zainstaluj**, otwórz Muzykę i wpisz hasło. Jeśli już ją masz, zainstaluj na starą, nic nie zginie.',
    ],
  },
  windows: {
    nazwa: 'Windows', na: 'na Windows', dla: 'Laptop albo komputer', plik: 'Muzyka.exe', przycisk: 'Pobierz', start: 'Pobierz na Windows',
    kroki: [
      'Otwórz pobrany plik **Muzyka.exe** (w przeglądarce: ikonka pobranych u góry).',
      'Gdy Windows ostrzeże o nieznanym programie, wybierz **Więcej informacji** → **Uruchom mimo to**.',
      'Kliknij **Zainstaluj** (albo **Zaktualizuj**, gdy masz starszą) i wpisz hasło. Piosenki pobiorą się same.',
    ],
  },
};
export const KOLEJNOSC = () => ['iphone', 'android', 'windows'].sort((a, b) => (b === DOMYSLNY) - (a === DOMYSLNY));
export function kroki(k, wiersze = APKI[k].kroki) {
  const ol = document.createElement('ol'); ol.className = 'win-steps';
  for (const t of wiersze) {
    const li = document.createElement('li');
    t.split('**').forEach((x, i) => { if (!x) return; if (i % 2) { const b = document.createElement('b'); b.textContent = x; li.append(b); } else li.append(x); });
    ol.append(li);
  }
  return ol;
}
// Kod QR z linkiem: telefon skanuje go z ekranu komputera albo drugiego telefonu.
export async function kodQR(url = LINK) {
  const { default: qrcode } = await import('./lib/qrcode.js');
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x},${y}h1v1h-1z`;
  svg.setAttribute('viewBox', `-3 -3 ${n + 6} ${n + 6}`); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Kod QR z linkiem do pobrania'); svg.classList.add('qr');
  p.setAttribute('d', d); svg.append(p);
  return svg;
}
// Telefon: systemowe okno wysyłania. Komputer: kopiuje. Zwraca „wyslano”, „skopiowano”, „anulowano” albo „nie”.
export async function wyslij(k, kopiuj) {
  const url = LINK + (k ? '#' + k : ''), text = k ? 'Muzyka ' + APKI[k].na : 'Aplikacja Muzyka';
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: text, text, url }); return 'wyslano'; } catch (e) { if (e.name === 'AbortError') return 'anulowano'; }
  }
  return (await kopiuj(url)) ? 'skopiowano' : 'nie';
}
