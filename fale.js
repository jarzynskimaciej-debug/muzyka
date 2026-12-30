// Fala muzyczna: złota linia = główna melodia (saksofon, głos albo gitara). Dane z pliku data/t/<id>.f (tools/fale).
// Struny gitary usunięte 30.12.2026 („Zlikwiduj struny drżące, zostaw tylko złotą linię”); ich dane w pliku zostały, ale nic ich nie rysuje.
// Zwykły JS bez nowości, bo ten sam plik działa w telewizorze (Chromium 69).
(function (root) {
  'use strict';
  var TAU = Math.PI * 2;
  function Fale(cv, opt) {
    opt = opt || {};
    var g = cv.getContext('2d'), W = 0, H = 0, dpr = 1, D = null, n = 0, fps = 20, lo = 0, hi = 1, me = {}, gr = null, key = '';
    me.noc = !!opt.noc; me.pasek = !!opt.pasek; me.mel = opt.mel || '218,178,90'; me.moc = 1; me.lekko = false;   // lekko = mniej warstw, gdy urządzenie nie nadąża

    me.dane = function (b) {   // Uint8Array pliku albo null
      D = null; n = 0; if (!b || b.length < 13 || b[0] !== 70 || b[1] !== 65) return false;
      fps = b[5]; D = b.subarray(8); n = Math.floor(D.length / 5);
      var a = []; for (var i = 0; i < n; i += 2) if (D[i * 5 + 1] > 26) a.push(D[i * 5]);
      a.sort(function (x, y) { return x - y; }); lo = a.length ? a[Math.floor(a.length * .03)] : 100; hi = a.length ? a[Math.floor(a.length * .97)] : 160;
      if (hi - lo < 40) { var s = (hi + lo) / 2; lo = s - 20; hi = s + 20; }
      return true;
    };
    me.jest = function () { return !!D; };
    me.rozmiar = function (w, h, d) { dpr = d || 1; W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gr = null; };

    function wys(f) {   // wysokość melodii między klatkami, 0..1
      if (f < 0) f = 0; if (f > n - 1) f = n - 1; var i = Math.floor(f), k = f - i, a = D[i * 5], b = D[Math.min(n - 1, i + 1) * 5];
      k = k * k * (3 - 2 * k); return ((a + (b - a) * k) - lo) / (hi - lo);
    }
    function glo(f) {
      if (f < 0 || f > n - 1) return 0; var i = Math.floor(f), k = f - i, a = D[i * 5 + 1], b = D[Math.min(n - 1, i + 1) * 5 + 1]; return (a + (b - a) * k) / 255;
    }
    function kolory() {
      var k = me.mel + me.noc + W; if (gr && key === k) return; key = k; gr = {};
      var mk = function (c, a) { var x = g.createLinearGradient(0, 0, W, 0); a.forEach(function (p) { x.addColorStop(p[0], 'rgba(' + c + ',' + p[1] + ')'); }); return x; };
      var m = me.noc ? .42 : 1;
      gr.m = mk(me.mel, [[0, 0], [.12, .16 * m], [.32, .62 * m], [.5, 1 * m], [1, 1 * m]]); gr.p = mk(me.mel, [[0, 0], [.15, .08 * m], [.35, .26 * m], [.5, .46 * m], [1, .46 * m]]);
      gr.g = mk(me.mel, [[0, 0], [.2, .03 * m], [.5, .18 * m], [1, .18 * m]]);
    }
    // t = sekunda utworu. Rysuje cały stan z samego czasu, więc zgadza się po przewinięciu i na każdym urządzeniu.
    me.rysuj = function (t) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!D) return;
      kolory(); g.globalAlpha = me.moc; g.lineJoin = 'round'; g.lineCap = 'round';
      var f = t * fps, X0 = W / 2, pps = X0 / (me.pasek ? 5.5 : 4.8), y0 = H * .19, yh = H * .6, dx = W > 1200 ? 8 : 5, N = Math.floor(X0 / dx) + 1, i, u;   // melodia rodzi się na środku i ucieka w lewo
      dx = X0 / (N - 1);
      var Y = [], L = []; for (i = 0; i < N; i++) { u = f + (i * dx - X0) / pps * fps; Y.push(u < -20 || u > n + 20 ? .3 : wys(u)); L.push(glo(u)); }
      for (var pas = 0; pas < 2; pas++) for (i = 1; i < N - 1; i++) Y[i] = (Y[i - 1] + 2 * Y[i] + Y[i + 1]) / 4;
      for (i = 0; i < N; i++) Y[i] = y0 + yh * (1 - Math.max(-.12, Math.min(1.12, Y[i])));
      var A = me.pasek ? H * .22 : H * .19;
      // melodia: jedwabna wstęga z kilku nitek, grubość = głośność, wysokość = wysokość dźwięku
      function nit(fa, k, w, styl, sz) { g.strokeStyle = styl; g.lineWidth = sz; g.beginPath(); for (var i = 0; i < N; i++) { var x = i * dx, yy = Y[i] + (k ? A * (.1 + L[i]) * L[i] * w * Math.sin((x + pps * t) * k * 1.1 + fa) : 0); if (i) g.lineTo(x, yy); else g.moveTo(x, yy); } g.stroke(); }
      var z = W > 1200 ? .0085 : W > 700 ? .014 : .03, gl = glo(f);
      if (!me.noc && !me.lekko) { nit(0, 0, 0, gr.g, me.pasek ? 12 : H * .085); nit(0, 0, 0, gr.g, me.pasek ? 6 : H * .04); }
      nit(0, z, 1.25, gr.p, 1); nit(2.1, z * 1.18, 1.1, gr.p, 1); if (!me.lekko) { nit(4.2, z * .86, 1.35, gr.p, 1); nit(5.3, z * 1.42, .8, gr.p, 1); } if (!me.pasek && !me.lekko) nit(1.2, z * .7, 1.5, gr.p, 1);
      nit(3.3, z * 1.05, .42, gr.m, me.pasek ? 1.8 : 2.6);
      // punkt „teraz”
      var yy = Y[N - 1] + A * (.1 + gl) * gl * .42 * Math.sin((X0 + pps * t) * z * 1.05 * 1.1 + 3.3), r = me.pasek ? 2.2 + gl * 2.6 : (3.4 + gl * 5) * Math.min(1, .35 + H / 400);
      if (!me.noc) { var rg = g.createRadialGradient(X0, yy, 0, X0, yy, r * 5); rg.addColorStop(0, 'rgba(' + me.mel + ',.55)'); rg.addColorStop(1, 'rgba(' + me.mel + ',0)'); g.fillStyle = rg; g.beginPath(); g.arc(X0, yy, r * 5, 0, TAU); g.fill(); }
      g.fillStyle = me.noc ? 'rgba(' + me.mel + ',.6)' : 'rgba(255,248,232,.96)'; g.beginPath(); g.arc(X0, yy, me.noc ? r * .7 : r, 0, TAU); g.fill();
      g.globalAlpha = 1;
    };
    return me;
  }
  root.Fale = Fale;

  // Wersja na telewizor. Tam rysowanie całego paska klatka po klatce dawało 20 klatek/s (29.12.2026: „zacina się na tv”), więc nic tu się nie rysuje w ruchu:
  // melodia jest namalowana w kawałkach, które układ graficzny sam przesuwa w lewo.
  function FalaTv(host) {
    var me = { noc: false, mel: '232,190,96', moc: 1, lekko: false }, W = 0, H = 0, D = null, n = 0, fps = 20, lo = 0, hi = 1;
    var X0, pps, TW = 480, tas, wst, kaf = [], an = null, pkt, z, A, y0, yh, R, gra0 = null, dl = 0;
    function el(tag, css) { var e = document.createElement(tag); e.style.cssText = 'position:absolute;left:0;top:0;' + css; return e; }
    function plotno(w, h) { var c = el('canvas', 'will-change:transform;'); c.width = w; c.height = h; c.style.width = w + 'px'; c.style.height = h + 'px'; return c; }

    me.dane = function (b) {
      D = null; n = 0; if (!b || b.length < 13 || b[0] !== 70 || b[1] !== 65) return false;
      fps = b[5]; D = b.subarray(8); n = Math.floor(D.length / 5); dl = n / fps + 12;
      var a = []; for (var i = 0; i < n; i += 2) if (D[i * 5 + 1] > 26) a.push(D[i * 5]);
      a.sort(function (x, y) { return x - y; }); lo = a.length ? a[Math.floor(a.length * .03)] : 100; hi = a.length ? a[Math.floor(a.length * .97)] : 160;
      if (hi - lo < 40) { var s = (hi + lo) / 2; lo = s - 20; hi = s + 20; }
      if (W) nowy(); return true;
    };
    function wys(f) { if (f < 0) f = 0; if (f > n - 1) f = n - 1; var i = Math.floor(f), k = f - i, a = D[i * 5], b = D[Math.min(n - 1, i + 1) * 5]; k = k * k * (3 - 2 * k); return ((a + (b - a) * k) - lo) / (hi - lo); }
    function glo(f) { if (f < 0 || f > n - 1) return 0; var i = Math.floor(f), k = f - i, a = D[i * 5 + 1], b = D[Math.min(n - 1, i + 1) * 5 + 1]; return (a + (b - a) * k) / 255; }
    // X = piksele od początku utworu
    function Yx(X) { var u = X / pps * fps, d = 9 / pps * fps, v = (wys(u - 2 * d) + 4 * wys(u - d) + 6 * wys(u) + 4 * wys(u + d) + wys(u + 2 * d)) / 16; return y0 + yh * (1 - Math.max(-.12, Math.min(1.12, v))); }
    function nitka(X, L, k, w, fa) { return A * (.1 + L) * L * w * Math.sin(X * k * 1.1 + fa); }
    me.rozmiar = function (w, h) {
      W = w; H = h; X0 = Math.round(W / 2); pps = Math.round(X0 / 4.8); y0 = H * .19; yh = H * .6; A = H * .19; z = W > 1200 ? .0085 : .014; R = 48; gra0 = null;
      host.innerHTML = ''; host.style.width = W + 'px'; host.style.height = H + 'px'; var s, c, g, x;
      var mask = 'linear-gradient(90deg,transparent 0,rgba(0,0,0,.16) 24%,rgba(0,0,0,.62) 64%,#000 100%)';
      wst = el('div', 'width:' + X0 + 'px;height:' + H + 'px;overflow:hidden;-webkit-mask-image:' + mask + ';mask-image:' + mask); tas = el('div', 'will-change:transform;width:1px;height:' + H + 'px'); wst.appendChild(tas); host.appendChild(wst);
      kaf = []; for (s = 0; s < Math.ceil(X0 / TW) + 2; s++) { c = plotno(TW, H); c.__j = -1; tas.appendChild(c); kaf.push(c); }
      pkt = plotno(2 * R, 2 * R); g = pkt.getContext('2d');   // punkt „teraz”
      if (!me.noc) { x = g.createRadialGradient(R, R, 0, R, R, R); x.addColorStop(0, 'rgba(' + me.mel + ',.55)'); x.addColorStop(1, 'rgba(' + me.mel + ',0)'); g.fillStyle = x; g.fillRect(0, 0, 2 * R, 2 * R); }
      g.fillStyle = me.noc ? 'rgba(' + me.mel + ',.6)' : 'rgba(255,248,232,.96)'; g.beginPath(); g.arc(R, R, R / 5, 0, 7); g.fill(); host.appendChild(pkt);
      if (D) nowy();
    };
    function nowy() { kaf.forEach(function (c) { c.__j = -1; c.style.visibility = 'hidden'; }); if (an) an.cancel(); an = tas.animate([{ transform: 'translate3d(' + X0 + 'px,0,0)' }, { transform: 'translate3d(' + (X0 - pps * dl) + 'px,0,0)' }], { duration: dl * 1000, fill: 'both', easing: 'linear' }); an.pause(); gra0 = null; }

    function maluj(c, j) {   // jeden kawałek wstęgi: 2,4 s muzyki
      c.__j = j; c.style.visibility = 'visible'; c.style.left = j * TW + 'px'; var g = c.getContext('2d'), m = me.noc ? .42 : 1, h = c.height, P = [], X, i, x1 = j * TW; g.clearRect(0, 0, TW, h); if (x1 > dl * pps) return;
      for (X = -40; X <= TW + 40; X += 5) P.push([X, Yx(x1 + X), glo((x1 + X) / pps * fps)]);
      g.lineJoin = 'round';
      var nit = function (fa, k, w, a, sz) { g.strokeStyle = 'rgba(' + me.mel + ',' + a * m + ')'; g.lineWidth = sz; g.beginPath(); for (i = 0; i < P.length; i++) { var y = P[i][1] + (k ? nitka(x1 + P[i][0], P[i][2], k, w, fa) : 0); if (i) g.lineTo(P[i][0], y); else g.moveTo(P[i][0], y); } g.stroke(); };
      if (!me.noc) { nit(0, 0, 0, .16, H * .085); nit(0, 0, 0, .16, H * .04); }
      nit(0, z, 1.25, .46, 1.3); nit(2.1, z * 1.18, 1.1, .46, 1.3); nit(4.2, z * .86, 1.35, .46, 1.3); nit(5.3, z * 1.42, .8, .46, 1.3); nit(1.2, z * .7, 1.5, .46, 1.3); nit(3.3, z * 1.05, .42, 1, 2.8);
    }
    // t = gładki czas utworu w sekundach, wołane co klatkę
    me.klatka = function (t, gra) {
      if (!D || !W) return; var X = t * pps, i, j0 = Math.max(0, Math.floor((X - X0) / TW)), j1 = Math.floor(X / TW) + 1, zrob = 0;
      for (i = j1 - 1; i >= j0 && i >= 0; i--) if (kaf[i % kaf.length].__j !== i) { maluj(kaf[i % kaf.length], i); zrob++; }
      if (!zrob && kaf[j1 % kaf.length].__j !== j1) { maluj(kaf[j1 % kaf.length], j1); zrob++; }   // następny kawałek zawczasu, w spokojnej klatce
      var ma = Math.min(dl * 1000, t * 1000); if (Math.abs(an.currentTime - ma) > 45) an.currentTime = ma;
      if (gra !== gra0) { gra0 = gra; if (gra) an.play(); else { an.pause(); an.currentTime = ma; } host.style.filter = ''; wst.style.opacity = gra ? 1 : .5; }
      var f = t * fps, gl = glo(f), y = Yx(X) + nitka(X, gl, z * 1.05, .42, 3.3), r = (3.4 + gl * 5) * (me.noc ? .7 : 1) / (R / 5) * 1.05;
      pkt.style.transform = 'translate3d(' + (X0 - R) + 'px,' + (y - R).toFixed(1) + 'px,0) scale(' + r.toFixed(3) + ')'; pkt.style.opacity = gra ? 1 : .5;
    };
    return me;
  }
  root.FalaTv = FalaTv;
})(typeof window !== 'undefined' ? window : globalThis);
