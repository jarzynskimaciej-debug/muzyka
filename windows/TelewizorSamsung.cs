// Telewizor Samsung bez Google Cast (np. QLED z 2020 roku): Muzyka ma na nim własną aplikację (tv/samsung).
// Laptop rozmawia z nią kanałem, który udostępnia sam telewizor (http://<adres>:8001/api/v2/channels/…), tym samym językiem, którym
// strona mówi do programu (most.js), więc tu tylko przekładamy wiadomości, pilnujemy połączenia, uruchamiamy aplikację i wgrywamy ją za pierwszym razem.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using D = System.Collections.Generic.Dictionary<string, object>;

/// <summary>Połączenie z telewizorem, wszystko jedno jakim: Google Cast (Sterownik) albo własna aplikacja na Samsungu (Samsungowy).</summary>
interface IPolaczenie {
  bool Polaczono { get; } bool Laczy { get; } string Sesja { get; } string Ip { get; } int Port { get; }
  D Stan(); void OdStrony(D o); void Obudz(); void Porzuc();
  /// <summary>Kliknięcie „telewizor” przy trwającym połączeniu: pokaż Muzykę na ekranie albo uruchom ją znowu.</summary>
  void Przywolaj();
}

/// <summary>Własna aplikacja FBC Muzyka na telewizorze Samsung.</summary>
static class Aplikacja {
  public const string Id = "FBCmuzyka1.Muzyka", Paczka = "FBCmuzyka1";
  static string Adres(string ip) { return "http://" + ip + ":" + Samsung.Port + "/api/v2/applications/" + Id; }
  static int Pytaj(string ip, string metoda, int ms) {   // kod odpowiedzi; 0 = telewizor nie odpowiada
    try {
      var r = (HttpWebRequest)WebRequest.Create(Adres(ip)); r.Proxy = null; r.Method = metoda; r.Timeout = r.ReadWriteTimeout = ms; r.KeepAlive = false; if (metoda == "POST") r.ContentLength = 0;
      using (var o = (HttpWebResponse)r.GetResponse()) return (int)o.StatusCode;
    } catch (WebException e) { var o = e.Response as HttpWebResponse; if (o == null) return 0; using (o) return (int)o.StatusCode; } catch { return 0; }
  }
  /// <summary>true: jest, false: telewizor mówi, że nie ma (404), null: nie wiadomo.</summary>
  public static bool? Jest(string ip) { int k = Pytaj(ip, "GET", 4000); return k == 200 ? true : k == 404 ? (bool?)false : null; }
  /// <summary>Uruchamia Muzykę albo wyciąga ją na wierzch, gdy telewizor pokazuje coś innego.</summary>
  public static int Uruchom(string ip) { return Pytaj(ip, "POST", 8000); }
}

/// <summary>Mały klient WebSocket (tylko tekst), taki sam na Windows i w testach.</summary>
sealed class Gniazdo : IDisposable {
  readonly TcpClient t = new TcpClient { NoDelay = true }; readonly Stream s; readonly object pisze = new object(); static readonly RandomNumberGenerator los = RandomNumberGenerator.Create();
  public Gniazdo(string ip, int port, string sciezka, int ms) {
    try {
      if (!t.ConnectAsync(ip, port).Wait(ms)) throw new IOException("telewizor nie odpowiada");
      s = t.GetStream(); s.ReadTimeout = 20000; s.WriteTimeout = 8000;   // tuż po włączeniu telewizor przyjmuje połączenie, ale odpowiada po kilkunastu sekundach
      var k = new byte[16]; los.GetBytes(k);
      byte[] q = Encoding.ASCII.GetBytes("GET " + sciezka + " HTTP/1.1\r\nHost: " + ip + ":" + port + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + Convert.ToBase64String(k) + "\r\nSec-WebSocket-Version: 13\r\n\r\n");
      s.Write(q, 0, q.Length);
      var o = new StringBuilder();
      while (!o.ToString().EndsWith("\r\n\r\n")) { int b = s.ReadByte(); if (b < 0 || o.Length > 16000) throw new IOException("telewizor zamknął połączenie"); o.Append((char)b); }
      if (!o.ToString().StartsWith("HTTP/1.1 101")) throw new IOException("telewizor odmówił: " + o.ToString().Split('\r')[0]);
      s.ReadTimeout = Timeout.Infinite;
    } catch { t.Close(); throw; }
  }
  byte[] Wez(int n) { var b = new byte[n]; int i = 0; while (i < n) { int r = s.Read(b, i, n - i); if (r <= 0) throw new IOException("telewizor zamknął połączenie"); i += r; } return b; }
  /// <summary>Czeka na następną wiadomość.</summary>
  public string Czytaj() {
    var calosc = new MemoryStream();
    while (true) {
      byte[] h = Wez(2); int op = h[0] & 15; long n = h[1] & 127; bool maska = (h[1] & 128) != 0;
      if (n == 126) { byte[] x = Wez(2); n = x[0] << 8 | x[1]; } else if (n == 127) { byte[] x = Wez(8); n = 0; foreach (byte y in x) n = n << 8 | y; }
      if (n > 32 << 20) throw new IOException("za długa wiadomość");
      byte[] m = maska ? Wez(4) : null, d = Wez((int)n);
      if (maska) for (int i = 0; i < d.Length; i++) d[i] ^= m[i & 3];
      if (op == 8) throw new IOException("telewizor zamknął kanał");
      if (op == 9) { Ramka(10, d); continue; }
      if (op == 10) continue;
      calosc.Write(d, 0, d.Length);
      if ((h[0] & 128) != 0) return Encoding.UTF8.GetString(calosc.ToArray());
    }
  }
  public void Pisz(string t) { Ramka(1, Encoding.UTF8.GetBytes(t)); }
  void Ramka(int op, byte[] d) {
    var b = new MemoryStream(); b.WriteByte((byte)(128 | op));
    if (d.Length < 126) b.WriteByte((byte)(128 | d.Length)); else if (d.Length < 65536) { b.WriteByte(128 | 126); b.WriteByte((byte)(d.Length >> 8)); b.WriteByte((byte)d.Length); }
    else { b.WriteByte(128 | 127); for (int i = 7; i >= 0; i--) b.WriteByte((byte)((long)d.Length >> (i * 8))); }
    var m = new byte[4]; los.GetBytes(m); b.Write(m, 0, 4); var x = new byte[d.Length]; for (int i = 0; i < x.Length; i++) x[i] = (byte)(d[i] ^ m[i & 3]); b.Write(x, 0, x.Length);
    byte[] w = b.ToArray(); lock (pisze) { s.Write(w, 0, w.Length); s.Flush(); }
  }
  public void Dispose() { try { t.Close(); } catch { } }
}

/// <summary>Stałe połączenie z aplikacją FBC Muzyka na telewizorze. Po zerwaniu łączy się samo i dołącza do tego, co telewizor gra.</summary>
sealed class Samsungowy : IPolaczenie {
  public const string Kanal = "pl.fbcontrol.muzyka";
  readonly string nazwa; readonly Sterownik.IWyjscie w; readonly object klucz = new object(), sen = new object();
  string ip; long max; Gniazdo g; string tvId; volatile bool stop, budzik, uruchamiaj, przezNas; bool polaczono, laczy = true, pytano; D stan = new D(); long slyszano, uruchomiono, znikl;
  string ostatni;   // ten sam błąd zapisujemy raz, nie co 15 sekund przez całą noc
  readonly List<Tuple<D, long>> zalegle = new List<Tuple<D, long>>();
  sealed class KoniecEx : Exception { public KoniecEx(string p) : base(p) { } }

  public Samsungowy(string nazwa, Sterownik.IWyjscie w) { this.nazwa = nazwa; this.w = w; }
  /// <summary>uruchom = false: tylko dołącz, jeśli Muzyka już działa na telewizorze.</summary>
  public void Start(string ip, bool uruchom, long maxSzukania) { this.ip = ip; uruchamiaj = uruchom; max = maxSzukania; new Thread(Petla) { IsBackground = true, Name = "samsung" }.Start(); }
  public bool Polaczono { get { lock (klucz) return polaczono; } } public bool Laczy { get { lock (klucz) return laczy; } }
  public string Sesja { get { return "samsung"; } } public string Ip { get { return ip; } } public int Port { get { return 0; } }
  public void Obudz() { lock (sen) { budzik = tvId == null; Monitor.PulseAll(sen); } }
  public void Porzuc() { stop = true; lock (sen) Monitor.PulseAll(sen); Gniazdo x = g; if (x != null) x.Dispose(); }
  public void Przywolaj() { if (Polaczono && !Laczy) { string a = ip; ThreadPool.QueueUserWorkItem(x => w.Log("na wierzch: " + Aplikacja.Uruchom(a))); } else { uruchamiaj = true; uruchomiono = 0; Obudz(); } }
  public D Stan() { lock (klucz) { var o = new D(stan); o["t"] = "stan"; o["on"] = polaczono; o["laczy"] = laczy; o["name"] = nazwa; return o; } }

  void Petla() {
    long dobrze = Czas.Ms; int proba = 0; string powod = null;
    while (!stop) {
      try { Sluchaj(); } catch (KoniecEx k) { powod = k.Message; break; } catch (Exception e) { string b = "kanał: " + e.GetBaseException().Message; if (!stop && b != ostatni) w.Log(ostatni = b); }
      Gniazdo x = g; g = null; if (x != null) x.Dispose();
      if (tvId != null) { dobrze = Czas.Ms; proba = 0; tvId = null; ostatni = null; }
      if (stop) break;
      bool bylo; lock (klucz) { bylo = polaczono && !laczy; laczy = true; }
      if (bylo) { D s = Stan(); s.Remove("media"); w.DoStrony(s); w.Zmiana(); }
      if (!Polaczono && proba >= 6) { powod = "nie odpowiada"; break; }
      if (Czas.Ms - dobrze > max) { powod = "zgubiony"; break; }
      proba++;
      lock (sen) { if (!budzik && !stop) Monitor.Wait(sen, (int)Math.Min(10000, 500L << Math.Min(5, proba - 1))); budzik = false; }
      if (!stop && proba % 4 == 0) { Tv a = w.NowyAdres(); if (a != null) ip = a.Ip; }
    }
    if (przezNas) powod = "zatrzymano";
    bool byl; lock (klucz) { byl = polaczono; polaczono = false; }
    if (byl) w.DoStrony(new D { { "t", "koniec" }, { "user", przezNas }, { "r", powod ?? "" } });
    w.Koniec(przezNas, powod ?? "");
  }

  void Sluchaj() {
    var x = g = new Gniazdo(ip, Samsung.Port, "/api/v2/channels/" + Kanal + "?name=" + Convert.ToBase64String(Encoding.UTF8.GetBytes("Muzyka na laptopie")).TrimEnd('='), 5000);
    if (stop) throw new IOException("zatrzymano");
    long start = Czas.Ms, puls = Czas.Ms; bool jestem = false; string koniec = null; slyszano = Czas.Ms; znikl = 0;
    // Zegar pilnuje terminów, bo czytanie blokuje; w razie czego zamyka gniazdo.
    using (new Timer(_ => { try {
      if (stop || g != x) return;
      long t = Czas.Ms;
      if (!jestem) {
        if (!pytano && t - start > 2500) { pytano = true; w.Info("Jeśli telewizor pyta o pozwolenie, wybierz na nim „Zezwól”."); }
        if (uruchamiaj && t - start > 4000 && t - uruchomiono > 12000) { uruchomiono = t; w.Log("uruchamiam Muzykę na telewizorze (kanał jeszcze milczy): " + Aplikacja.Uruchom(ip)); }
        if (t - start > 40000) x.Dispose();
        return;
      }
      if (tvId == null) {   // kanał jest, ale Muzyka na telewizorze się nie odezwała
        if (uruchamiaj) {
          if (t - uruchomiono > 9000 && t - start > 900) {
            uruchomiono = t; int k = Aplikacja.Uruchom(ip); w.Log("uruchamiam Muzykę na telewizorze: " + k);
            if (k == 404) { if (t - start > 60000) { koniec = "brak aplikacji"; x.Dispose(); } else uruchomiono = t - 6000; }   // tuż po włączeniu telewizor jeszcze nie zna swoich aplikacji
          }
          if (t - start > 90000) { koniec = "nie uruchomił Muzyki"; x.Dispose(); }
        } else if (t - Math.Max(start, znikl) > 4000) { koniec = "zamknięty na telewizorze"; x.Dispose(); }
        return;
      }
      if (t - slyszano > 16000) { x.Dispose(); return; }
      if (t - puls > 5000) { puls = t; Nadaj(new D { { "t", "puls" } }); }
    } catch { } }, null, 300, 300)) {
      try {
        while (!stop) {
          D m = Js.Czytaj(x.Czytaj()); if (m == null) continue;
          string z = Js.Te(m, "event"), od = Js.Te(m, "from");
          if (z == "ms.channel.connect") { jestem = true; start = Czas.Ms; Nadaj(new D { { "t", "czesc" } }); }
          else if (z == "ms.channel.unauthorized") { w.Info("Telewizor nie pozwolił się połączyć. Kliknij jeszcze raz i wybierz na nim „Zezwól”."); throw new KoniecEx("nie pozwolił się połączyć"); }
          else if (z == "ms.channel.timeOut") throw new IOException("nikt nie odpowiedział na pytanie telewizora");
          else if (z == "ms.channel.clientDisconnect") { if (tvId != null && Js.Te(Js.Ob(m, "data"), "id") == tvId) { tvId = null; znikl = Czas.Ms; w.Log("Muzyka na telewizorze zniknęła"); } }
          else if (z == "fbc.od") Odbierz(m, od);
        }
      } catch (KoniecEx) { throw; } catch { if (koniec != null) throw new KoniecEx(koniec); throw; }
    }
  }
  void Odbierz(D m, string od) {
    D d = Js.Ob(m, "data") ?? Js.Czytaj(Js.Te(m, "data")); if (d == null) return;
    string t = Js.Te(d, "t"); slyszano = Czas.Ms;
    if (t == "stan") {
      bool nowy = tvId == null, naWierzch = nowy && uruchamiaj && uruchomiono == 0; tvId = od; uruchamiaj = false; uruchomiono = 0;
      lock (klucz) { stan = new D(d); polaczono = true; laczy = false; }
      w.DoStrony(Stan()); w.Zmiana();
      if (naWierzch) Przywolaj();   // Muzyka działała w tle pod innym programem
      Tuple<D, long>[] l; lock (zalegle) { l = zalegle.ToArray(); zalegle.Clear(); }
      foreach (var y in l) if (Czas.Ms - y.Item2 < 75000) Nadaj(y.Item1); else Nie(y.Item1);
      if (nowy) w.Log("Muzyka na telewizorze " + Js.Te(d, "tv") + ", biblioteka „" + Js.Te(d, "bib") + "”");
    }
    else if (od != tvId) return;
    else if (t == "glos") { lock (klucz) foreach (string k in new[] { "level", "muted", "fixed" }) if (d.ContainsKey(k)) stan[k] = d[k]; D s = Stan(); s.Remove("media"); w.DoStrony(s); }
    else if (t == "media") {
      lock (klucz) { D s = Js.Ob(d, "s"); if (s == null) stan.Remove("media"); else { D c = Js.Ob(stan, "media"); if (c != null && !s.ContainsKey("items") && c.ContainsKey("items")) { s = new D(s); s["items"] = c["items"]; } stan["media"] = s; } }
      w.DoStrony(d); w.Zmiana();
    }
    else if (t == "koniec") { przezNas = Js.Tak(d, "user"); throw new KoniecEx(Js.Te(d, "r")); }
    else if (t != "puls") { if (t == "noc") lock (klucz) stan["noc"] = Js.X(d, "on"); w.DoStrony(d); }
  }
  void Nadaj(D d) {
    Gniazdo x = g; if (x == null) return;
    try { x.Pisz(Js.Pisz(new D { { "method", "ms.channel.emit" }, { "params", new D { { "event", "fbc.do" }, { "to", tvId ?? "broadcast" }, { "data", d } } } })); } catch (Exception e) { w.Log("wysyłanie: " + e.GetBaseException().Message); x.Dispose(); }
  }
  void Nie(D o) { int id = (int)Js.Li(o, "id", -1); if (id >= 0) w.DoStrony(new D { { "t", "odp" }, { "id", id }, { "ok", false }, { "r", "brak połączenia" } }); }
  public void OdStrony(D o) {
    string t = Js.Te(o, "t");
    if (t == "stop") przezNas = true;
    if (tvId != null) { Nadaj(o); if (t == "stop") ThreadPool.QueueUserWorkItem(_ => { Thread.Sleep(1500); Porzuc(); }); return; }
    if (t == "stop") Porzuc(); else if (t == "media") { lock (zalegle) { if (Js.Te(Js.Ob(o, "m"), "type") == "LOAD") zalegle.Clear(); zalegle.Add(Tuple.Create(o, Czas.Ms)); } Obudz(); }
  }
}

/// <summary>Jednorazowe wgranie aplikacji na telewizor w trybie dewelopera (port 26101, ten sam zapis co adb; tak robi to Tizen Studio).</summary>
sealed class Wgrywanie : IDisposable {
  public static int Port = 26101;
  const uint CNXN = 0x4e584e43, OPEN = 0x4e45504f, OKAY = 0x59414b4f, CLSE = 0x45534c43, WRTE = 0x45545257;
  readonly TcpClient t = new TcpClient { NoDelay = true }; readonly Stream s; readonly Action<string> log; uint nr = 100; public string Kto = "";
  public Wgrywanie(string ip, Action<string> log) {
    this.log = log;
    try {
      if (!t.ConnectAsync(ip, Port).Wait(5000)) throw new IOException("telewizor nie przyjmuje aplikacji");
      s = t.GetStream(); s.ReadTimeout = 20000; s.WriteTimeout = 20000;
      Wyslij(CNXN, 0x01000000, 4096, Tekst("host::"));
      Pakiet p = Odbierz(); if (p.Co != CNXN) throw new IOException("telewizor nie wpuszcza tego laptopa"); Kto = Encoding.UTF8.GetString(p.Dane).TrimEnd('\0');
    } catch { t.Close(); throw; }
  }
  struct Pakiet { public uint Co, A, B; public byte[] Dane; }
  static byte[] Tekst(string x) { return Encoding.UTF8.GetBytes(x + "\0"); }
  static byte[] L(params uint[] x) { return x.SelectMany(BitConverter.GetBytes).ToArray(); }
  static byte[] Z(string kod, uint n, byte[] d = null) { return Encoding.ASCII.GetBytes(kod).Concat(BitConverter.GetBytes(n)).Concat(d ?? new byte[0]).ToArray(); }
  void Wyslij(uint co, uint a, uint b, byte[] d) { uint suma = 0; foreach (byte x in d) suma += x; byte[] w = L(co, a, b, (uint)d.Length, suma, co ^ 0xffffffff).Concat(d).ToArray(); s.Write(w, 0, w.Length); s.Flush(); }
  byte[] Wez(int n) { var b = new byte[n]; int i = 0; while (i < n) { int r = s.Read(b, i, n - i); if (r <= 0) throw new IOException("telewizor zamknął połączenie (sprawdź, czy ma wpisany adres tego laptopa)"); i += r; } return b; }
  Pakiet Odbierz() {
    byte[] h = Wez(24); uint n = BitConverter.ToUInt32(h, 12); if (n > 1 << 20) throw new IOException("zła odpowiedź telewizora");
    return new Pakiet { Co = BitConverter.ToUInt32(h, 0), A = BitConverter.ToUInt32(h, 4), B = BitConverter.ToUInt32(h, 8), Dane = Wez((int)n) };
  }
  sealed class Strumien { public uint Moj, Jego; public bool Zamkniety; public int Wolno; public readonly MemoryStream Przyszlo = new MemoryStream(); }
  Strumien Otworz(string co) {
    var x = new Strumien { Moj = nr++ }; Wyslij(OPEN, x.Moj, 0, Tekst(co));
    while (x.Jego == 0) { if (x.Zamkniety) throw new IOException("telewizor odmówił: " + co.Split(' ')[0]); Obsluz(x); }
    return x;
  }
  void Obsluz(Strumien x) {   // jeden pakiet od telewizora
    Pakiet p = Odbierz(); if (p.B != x.Moj) { if (p.Co == WRTE) Wyslij(OKAY, p.B, p.A, new byte[0]); return; }
    if (p.Co == OKAY) { x.Jego = p.A; x.Wolno++; }
    else if (p.Co == WRTE) { x.Przyszlo.Write(p.Dane, 0, p.Dane.Length); Wyslij(OKAY, x.Moj, x.Jego == 0 ? p.A : x.Jego, new byte[0]); }
    else if (p.Co == CLSE) { x.Zamkniety = true; }
  }
  void Pisz(Strumien x, byte[] d) {   // każdy kawałek telewizor potwierdza
    while (x.Wolno < 1) { if (x.Zamkniety) throw new IOException("telewizor przerwał odbiór"); Obsluz(x); }
    x.Wolno--; Wyslij(WRTE, x.Moj, x.Jego, d);
  }
  public void Plik(string cel, byte[] dane) {
    Strumien x = Otworz("sync:"); byte[] sc = Encoding.UTF8.GetBytes(cel), sc2 = Encoding.UTF8.GetBytes(cel + ",33261");
    Pisz(x, Z("STAT", (uint)sc.Length)); Pisz(x, sc);
    long od = Czas.Ms; while (x.Przyszlo.Length < 16 && !x.Zamkniety && Czas.Ms - od < 10000) Obsluz(x);
    x.Przyszlo.SetLength(0);
    Pisz(x, Z("SEND", (uint)sc2.Length)); Pisz(x, sc2);
    for (int i = 0; i < dane.Length; i += 1420) { var k = new byte[Math.Min(1420, dane.Length - i)]; Buffer.BlockCopy(dane, i, k, 0, k.Length); Pisz(x, Z("DATA", (uint)k.Length, k)); }
    Pisz(x, Z("DONE", (uint)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds));
    while (x.Przyszlo.Length < 8 && !x.Zamkniety) Obsluz(x);
    byte[] o = x.Przyszlo.ToArray(); string kod = o.Length < 4 ? "" : Encoding.ASCII.GetString(o, 0, 4);
    if (kod != "OKAY") throw new IOException("telewizor nie przyjął pliku: " + kod + " " + (o.Length > 8 ? Encoding.UTF8.GetString(o, 8, o.Length - 8) : ""));
    try { Pisz(x, Z("QUIT", 0)); } catch { }
    Wyslij(CLSE, x.Moj, x.Jego, new byte[0]);
  }
  /// <summary>Polecenie na telewizorze; zwraca wszystko, co wypisał.</summary>
  public string Polecenie(string co, int ms) {
    Strumien x = Otworz("shell:" + co); s.ReadTimeout = ms;
    try { while (!x.Zamkniety) { Obsluz(x); if (Encoding.UTF8.GetString(x.Przyszlo.ToArray()).Contains("spend time")) break; } }
    catch (IOException e) { log("wgrywanie: " + e.GetBaseException().Message); }
    finally { s.ReadTimeout = 20000; }
    return Encoding.UTF8.GetString(x.Przyszlo.ToArray());
  }
  public void Dispose() { try { t.Close(); } catch { } }

  /// <summary>Wgrywa paczkę i mówi, czy się udało. Pusty tekst = tak, inaczej powód.</summary>
  public static string Wgraj(string ip, byte[] paczka, Action<string> log) {
    try {
      const string cel = "/home/owner/share/tmp/sdk_tools/package.wgt"; string o;
      using (var x = new Wgrywanie(ip, log)) { log("wgrywanie: telewizor to " + x.Kto + ", paczka " + paczka.Length + " B"); x.Plik(cel, paczka); log("wgrywanie: plik na telewizorze"); }
      using (var x = new Wgrywanie(ip, log)) o = x.Polecenie("0 vd_appinstall " + Aplikacja.Paczka + " " + cel, 120000);
      log("wgrywanie: " + o.Replace("\r", "").Replace('\n', '|'));
      for (int i = 0; i < 10; i++) { if (Aplikacja.Jest(ip) == true) return ""; if (o.Contains("failed")) break; Thread.Sleep(1000); }
      return o.Contains("failed") ? o.Trim().Split('\n').FirstOrDefault(y => y.Contains("failed")) ?? o : o.Contains("completed") ? "" : "telewizor nie potwierdził instalacji";
    } catch (Exception e) { log("wgrywanie: " + e.GetBaseException()); return e.GetBaseException().Message; }
  }
}
