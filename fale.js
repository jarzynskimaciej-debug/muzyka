// Fale muzyczne: złota = główna melodia (saksofon albo głos), sześć strun = gitara. Dane z pliku data/t/<id>.f (tools/fale).
// Zwykły JS bez nowości, bo ten sam plik działa w telewizorze (Chromium 69).
(function (root) {
  'use strict';
  var TAU = Math.PI * 2;
  function Fale(cv, opt) {
    opt = opt || {};
    var g = cv.getContext('2d'), W = 0, H = 0, dpr = 1, D = null, n = 0, fps = 20, lo = 0, hi = 1, me = {}, gr = null, key = '';
    me.noc = !!opt.noc; me.pasek = !!opt.pasek; me.mel = opt.mel || '218,178,90'; me.str = opt.str || '150,205,235'; me.moc = 1; me.lekko = false;   // lekko = mniej warstw, gdy urządzenie nie nadąża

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
    function struna(f, s) {   // ile jeszcze drga struna po ostatnich szarpnięciach
      var i = Math.floor(f), m = 0, tau = 13 - s * 1.3; for (var k = 0; k < 34; k++) { var j = i - k; if (j < 0 || j >= n) continue; var v = D[j * 5 + 2 + (s >> 1)]; v = s & 1 ? v & 15 : v >> 4; if (!v) continue; var a = v / 15 * Math.exp(-(f - j) / tau); if (a > m) m = a; } return m;
    }
    function kolory() {
      var k = me.mel + me.str + me.noc + W; if (gr && key === k) return; key = k; gr = {};
      var mk = function (c, a) { var x = g.createLinearGradient(0, 0, W, 0); a.forEach(function (p) { x.addColorStop(p[0], 'rgba(' + c + ',' + p[1] + ')'); }); return x; };
      var m = me.noc ? .42 : 1;
      gr.m = mk(me.mel, [[0, 0], [.12, .16 * m], [.32, .62 * m], [.5, 1 * m], [1, 1 * m]]); gr.p = mk(me.mel, [[0, 0], [.15, .08 * m], [.35, .26 * m], [.5, .46 * m], [1, .46 * m]]);
      gr.g = mk(me.mel, [[0, 0], [.2, .03 * m], [.5, .18 * m], [1, .18 * m]]);
      gr.s = mk(me.str, [[0, 0], [.1, .55 * m], [.5, .95 * m], [.9, .55 * m], [1, 0]]); gr.c = mk(me.str, [[0, 0], [.12, .26 * m], [.88, .26 * m], [1, 0]]); gr.o = mk(me.str, [[0, 0], [.15, .26 * m], [.5, .38 * m], [.85, .26 * m], [1, 0]]);
    }
    // t = sekunda utworu. Rysuje cały stan z samego czasu, więc zgadza się po przewinięciu i na każdym urządzeniu.
    me.rysuj = function (t) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!D) return;
      kolory(); g.globalAlpha = me.moc; g.lineJoin = 'round'; g.lineCap = 'round';
      var f = t * fps, X0 = W / 2, pps = X0 / (me.pasek ? 5.5 : 4.8), y0 = me.pasek ? H * .1 : H * .07, yh = me.pasek ? H * .46 : H * .47, dx = W > 1200 ? 8 : 5, N = Math.floor(X0 / dx) + 1, i, x, u, s;   // melodia rodzi się na środku i ucieka w lewo
      dx = X0 / (N - 1);
      var Y = [], L = []; for (i = 0; i < N; i++) { u = f + (i * dx - X0) / pps * fps; Y.push(u < -20 || u > n + 20 ? .3 : wys(u)); L.push(glo(u)); }
      for (var pas = 0; pas < 2; pas++) for (i = 1; i < N - 1; i++) Y[i] = (Y[i - 1] + 2 * Y[i] + Y[i + 1]) / 4;
      for (i = 0; i < N; i++) Y[i] = y0 + yh * (1 - Math.max(-.12, Math.min(1.12, Y[i])));
      var A = me.pasek ? H * .2 : H * .15;
      // struny gitary
      var ile = me.pasek ? 3 : 6, b0 = me.pasek ? H * .68 : H * .64, odst = me.pasek ? H * .1 : H * .05;
      for (s = 0; s < ile; s++) {
        var a = me.pasek ? Math.max(struna(f, 5 - s * 2), struna(f, 4 - s * 2)) : struna(f, 5 - s), y = b0 + s * odst, mod = 2 + ((s * 2 + 1) % 4), amp = Math.pow(a, .7) * (me.pasek ? H * .11 : H * .07), om = Math.cos(t * TAU * (5.2 + s * .55)), q = TAU / 2 * mod / W, gr2 = me.pasek ? .8 : .9 + s * .22;
        g.strokeStyle = gr.c; g.lineWidth = gr2; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
        if (a < .03) continue;
        if (!me.noc && !me.lekko) { g.fillStyle = gr.o; g.globalAlpha = me.moc * Math.min(1, a * 1.1); g.beginPath(); g.moveTo(0, y); for (x = 0; x <= W; x += dx * 2) g.lineTo(x, y - amp * Math.abs(Math.sin(q * x))); for (x = W; x >= 0; x -= dx * 2) g.lineTo(x, y + amp * Math.abs(Math.sin(q * x))); g.closePath(); g.fill(); }
        g.globalAlpha = me.moc * Math.min(1, .35 + a); g.strokeStyle = gr.s; g.lineWidth = gr2 + a * (me.pasek ? .7 : 1.4); g.beginPath();
        for (x = 0; x <= W; x += dx) { u = y + amp * om * (Math.sin(q * x) * .82 + Math.sin(q * 2 * x + t * 3) * .18); if (x) g.lineTo(x, u); else g.moveTo(x, u); } g.stroke(); g.globalAlpha = me.moc;
      }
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
})(typeof window !== 'undefined' ? window : globalThis);
