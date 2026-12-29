// Aplikacja „FBC Muzyka” na telewizor Samsung. W środku jest tylko ten plik i zapasowa kopia ekranu;
// właściwy ekran bierze z muzyka.fbcontrol.pl/tv/samsung, więc zmiany wyglądu nie wymagają wgrywania aplikacji od nowa.
(function () {
  'use strict';
  var BAZA = window.__BAZA || 'https://muzyka.fbcontrol.pl/tv/samsung/';
  var gotowe = false;
  function wstaw(js, css, skad) {
    if (gotowe) return true;
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    window.__skad = skad;
    try { (0, eval)(js + '\n//# sourceURL=aplikacja.js'); gotowe = !!window.__fbc; } catch (e) { console.error('start', skad, e); window.__blad = String(e && e.stack || e); }
    if (!gotowe) s.remove();
    return gotowe;
  }
  function pobierz(adres, ms) {
    return new Promise(function (ok, nie) {
      var x = new XMLHttpRequest(); x.open('GET', adres); x.timeout = ms;
      x.onload = function () { (x.status === 200 || (x.status === 0 && x.responseText)) ? ok(x.responseText) : nie(new Error('HTTP ' + x.status)); };
      x.onerror = x.ontimeout = function () { nie(new Error('brak internetu')); };
      x.send();
    });
  }
  var komplet = function (b, q, ms) { return Promise.all([pobierz(b + 'aplikacja.js' + q, ms), pobierz(b + 'wyglad.css' + q, ms)]); };
  var zapas = function () {
    var j = null, c = null;
    try { j = localStorage.getItem('ekran.js'); c = localStorage.getItem('ekran.css'); } catch (e) { }
    if (j && c && wstaw(j, c, 'pamięć')) return Promise.resolve();
    return komplet('', '', 5000).then(function (r) { wstaw(r[0], r[1], 'paczka'); });
  };
  var siec = komplet(BAZA, '?t=' + Date.now(), 12000).then(function (r) {
    if (r[0].indexOf('__fbc') < 0) throw new Error('to nie jest ekran');
    try { localStorage.setItem('ekran.js', r[0]); localStorage.setItem('ekran.css', r[1]); } catch (e) { }
    return r;
  });
  // Najpierw świeży ekran z internetu; po 3 sekundach czekania zapasowy, a świeży będzie następnym razem.
  var czeka = new Promise(function (ok) { setTimeout(ok, 3000, null); });
  Promise.race([siec, czeka]).then(function (r) { return r && wstaw(r[0], r[1], 'internet') ? null : zapas(); }, zapas).catch(function (e) { console.error(e); });
})();
