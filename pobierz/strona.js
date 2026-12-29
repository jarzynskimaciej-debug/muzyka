// Strona do wysłania komuś albo sobie na inne urządzenie: rozpoznaje telefon lub komputer i pokazuje właściwą wersję, reszta jest niżej.
import { APKI, DOMYSLNY, KOLEJNOSC, LINK, kroki, kodQR, wyslij } from '../pobierz.js?v=1.9.2';

const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(Boolean)); return e; };
const UA = navigator.userAgent, telefon = DOMYSLNY === 'iphone' || DOMYSLNY === 'android';
// Messenger, Instagram i podobne otwierają linki u siebie; tam nie da się nic zainstalować.
const wMessengerze = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok/i.test(UA) || (/Android/.test(UA) && /; wv\)/.test(UA));

function guzik(k, glowny) {
  const a = el('a', 'pill' + (glowny ? '' : ' ghost sm'), glowny ? (k === 'iphone' ? 'Otwórz Muzykę' : APKI[k].start) : k === 'iphone' ? 'Otwórz Muzykę' : 'Pobierz ' + APKI[k].plik);
  a.href = k === 'iphone' ? '../' : '../' + APKI[k].plik;
  if (APKI[k].plik) a.setAttribute('download', APKI[k].plik);
  return a;
}
async function kopiuj(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

function rysuj() {
  const z = location.hash.slice(1), wybor = APKI[z] ? z : DOMYSLNY, box = document.getElementById('pbs');
  const inne = KOLEJNOSC().filter((k) => k !== wybor), kids = [];
  document.getElementById('pbt').textContent = wybor ? APKI[wybor].start : 'Pobierz aplikację';
  if (wMessengerze && telefon) {
    const p = el('div', 'pb-uwaga', el('b', '', 'Ten link otworzył się wewnątrz innej aplikacji.'), el('p', '', DOMYSLNY === 'iphone' ? 'Dotknij ••• i wybierz „Otwórz w przeglądarce”, inaczej Muzyki nie da się dodać.' : 'Otwórz go w Chrome, inaczej plik może się nie pobrać.'));
    if (DOMYSLNY === 'android') { const a = el('a', 'pill sm', 'Otwórz w Chrome'); a.href = 'intent://muzyka.fbcontrol.pl/pobierz/#Intent;scheme=https;package=com.android.chrome;end'; p.append(a); }
    kids.push(p);
  }
  if (wybor) {
    if (DOMYSLNY && wybor !== DOMYSLNY) kids.push(el('p', 'gate-text', 'To wersja ' + APKI[wybor].na + '. Otwórz ten link na właściwym urządzeniu.'));
    kids.push(guzik(wybor, true), kroki(wybor));
  }
  kids.push(el('h2', 'pb-h', wybor ? 'Inne urządzenia' : 'Wybierz urządzenie'));
  for (const k of inne) {
    const d = el('details', 'pb-inne', el('summary', '', el('b', '', APKI[k].nazwa), el('small', '', APKI[k].dla)), kroki(k), guzik(k));
    kids.push(d);
  }
  const wynik = el('p', 'gate-note'); wynik.setAttribute('role', 'status');
  const b = el('button', 'pill ghost sm', 'Wyślij link dalej');
  b.onclick = async () => { const w = await wyslij('', kopiuj); wynik.textContent = w === 'skopiowano' ? 'Skopiowano link. Wklej go w wiadomości.' : w === 'nie' ? LINK : ''; };
  const dol = el('div', 'pb-dol', b, wynik);
  if (!telefon) kodQR().then((svg) => dol.prepend(svg, el('p', 'gate-note', 'Na telefon: zeskanuj kod aparatem.')));
  kids.push(dol, el('p', 'gate-note', 'Muzyka jest prywatna. Po otwarciu poprosi o hasło.'));
  box.replaceChildren(...kids);
}
addEventListener('hashchange', rysuj);
rysuj();
