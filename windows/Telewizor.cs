// Telewizor w programie na Windows: znajduje go w domowej sieci, włącza, uruchamia na nim odtwarzacz i trzyma stałe połączenie.
// Ten sam protokół (Google Cast, CASTV2) i te same wiadomości co aplikacja na Androida (Rzut.java, Sterownik.java, Szukaj.java, most.js),
// więc strona nie widzi różnicy. Telewizory Samsung od 2023 roku mają Google Cast z aktualizacji; włącza je pakiet „pobudka” (Wake on LAN),
// a ich stan (włączony / czuwanie) podaje http://<adres>:8001/api/v2/. Bez okien i WebView, żeby dało się sprawdzać na Linuksie (testy/).
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Authentication;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using D = System.Collections.Generic.Dictionary<string, object>;

static class Js {
  static JavaScriptSerializer Nowy() { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 }; }
  public static D Czytaj(string t) { try { return Nowy().DeserializeObject(t) as D; } catch { return null; } }
  public static string Pisz(object o) { return Nowy().Serialize(o); }
  public static D Kopia(D d) { return Czytaj(Pisz(d)); }
  public static object X(D d, string k) { object v; return d != null && d.TryGetValue(k, out v) ? v : null; }
  public static D Ob(D d, string k) { return X(d, k) as D; }
  public static object[] Tab(D d, string k) { return X(d, k) as object[] ?? new object[0]; }
  public static string Te(D d, string k, string z = "") { object v = X(d, k); return v == null ? z : Convert.ToString(v, CultureInfo.InvariantCulture); }
  public static double Li(D d, string k, double z = 0) { object v = X(d, k); try { return v == null || v is D || v is object[] ? z : Convert.ToDouble(v, CultureInfo.InvariantCulture); } catch { return z; } }
  public static bool Tak(D d, string k) { object v = X(d, k); return v is bool && (bool)v; }
}

static class Czas { static readonly Stopwatch s = Stopwatch.StartNew(); public static long Ms { get { return s.ElapsedMilliseconds; } } }

sealed class Tv {
  public string Id = "", Nazwa = "Telewizor", Model = "", Ip = ""; public int Port = 8009; public bool Samsung; public bool Cast { get { return Port > 0; } } public List<string> Mac = new List<string>();
  public override string ToString() { return Nazwa + " (" + Model + ") " + Ip + ":" + Port + (Samsung ? " Samsung" : "") + " mac " + string.Join(",", Mac) + " id " + Id; }
  public D Zapis() { return new D { { "id", Id }, { "nazwa", Nazwa }, { "model", Model }, { "ip", Ip }, { "port", Port }, { "samsung", Samsung }, { "mac", Mac.ToArray() } }; }
  public static Tv Z(D d) {
    if (d == null || Js.Te(d, "ip") == "") return null;
    return new Tv { Id = Js.Te(d, "id"), Nazwa = Js.Te(d, "nazwa", "Telewizor"), Model = Js.Te(d, "model"), Ip = Js.Te(d, "ip"), Port = (int)Js.Li(d, "port", 8009), Samsung = Js.Tak(d, "samsung"), Mac = Js.Tab(d, "mac").Select(x => Convert.ToString(x)).ToList() };
  }
}

/// <summary>Szuka telewizorów: Google Cast (mDNS) i Samsung (SSDP, a potem jego własny opis).</summary>
static class Szukaj {
  public static int PortMdns = 5353, PortSsdp = 1900; public static bool Test = false;
  static IEnumerable<IPAddress> Karty() {
    if (Test) return new[] { IPAddress.Loopback };
    var l = new List<IPAddress>();
    foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
      if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
      foreach (UnicastIPAddressInformation a in n.GetIPProperties().UnicastAddresses) if (a.Address.AddressFamily == AddressFamily.InterNetwork && !a.Address.ToString().StartsWith("169.254.")) l.Add(a.Address);
    }
    return l;
  }
  /// <summary>Blokuje przez podany czas; każdy telewizor zgłasza raz. stop() = true kończy wcześniej.</summary>
  public static void Cast(int ms, Action<Tv> znaleziono, Func<bool> stop) {
    var bylo = new HashSet<string>();
    Pytaj(ms, stop, PytanieMdns(), PortMdns == 5353 ? "224.0.0.251" : "127.0.0.1", PortMdns, (b, n, skad) => {
      foreach (Tv t in Czytaj(b, n, skad)) { bool nowy; lock (bylo) nowy = bylo.Add(t.Id + t.Ip); if (nowy) znaleziono(t); }
    });
  }
  /// <summary>Adresy urządzeń, które przedstawiają się jako Samsung albo odtwarzacz multimediów.</summary>
  public static List<string> Ssdp(int ms, Func<bool> stop) {
    var ip = new HashSet<string>();
    string q = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: {0}\r\n\r\n";
    foreach (string st in new[] { "urn:schemas-upnp-org:device:MediaRenderer:1", "urn:dial-multiscreen-org:service:dial:1", "urn:samsung.com:device:RemoteControlReceiver:1" })
      Pytaj(ms / 3, stop, Encoding.ASCII.GetBytes(string.Format(q, st)), PortSsdp == 1900 ? "239.255.255.250" : "127.0.0.1", PortSsdp, (b, n, skad) => { lock (ip) ip.Add(skad); });
    return ip.ToList();
  }
  static void Pytaj(int ms, Func<bool> stop, byte[] pytanie, string dokad, int port, Action<byte[], int, string> odebrano) {
    var w = new List<Thread>();
    foreach (IPAddress a in Karty()) {
      IPAddress adres = a;
      var t = new Thread(() => {
        try {
          using (var g = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp)) {
            g.Bind(new IPEndPoint(adres, 0));
            try { g.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastInterface, adres.GetAddressBytes()); } catch { }
            var cel = new IPEndPoint(IPAddress.Parse(dokad), port); var b = new byte[9000];
            long start = Czas.Ms, nast = 0; int ile = 0;
            while (!stop()) {
              long c = Czas.Ms - start;
              if (c > ms) break;
              if (c >= nast) { try { g.SendTo(pytanie, cel); } catch { } ile++; nast = c + (ile < 3 ? 350 : 1500); }
              if (!g.Poll((int)Math.Max(20, Math.Min(Math.Min(nast - c, ms - c), 200)) * 1000, SelectMode.SelectRead)) continue;
              EndPoint od = new IPEndPoint(IPAddress.Any, 0); int n;
              try { n = g.ReceiveFrom(b, ref od); } catch (SocketException) { continue; }
              odebrano(b, n, ((IPEndPoint)od).Address.ToString());
            }
          }
        } catch { /* ta karta sieciowa się nie nadaje */ }
      }) { IsBackground = true };
      t.Start(); w.Add(t);
    }
    foreach (Thread t in w) t.Join(ms + 800);
  }
  static byte[] PytanieMdns() {
    var b = new List<byte> { 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0 };
    foreach (string s in new[] { "_googlecast", "_tcp", "local" }) { b.Add((byte)s.Length); b.AddRange(Encoding.ASCII.GetBytes(s)); }
    b.AddRange(new byte[] { 0, 0, 12, 0x80, 1 });
    return b.ToArray();
  }
  static int S(byte[] b, int p) { return b[p] << 8 | b[p + 1]; }
  static string Nazwa(byte[] b, int n, int p, out int koniec) {   // nazwa DNS ze skrótami
    var o = new StringBuilder(); int skoki = 0; koniec = -1;
    while (true) {
      if (p >= n) throw new FormatException();
      int d = b[p];
      if (d == 0) { if (koniec < 0) koniec = p + 1; return o.ToString(); }
      if ((d & 0xC0) == 0xC0) { if (koniec < 0) koniec = p + 2; if (++skoki > 40) throw new FormatException(); p = (d & 63) << 8 | b[p + 1]; continue; }
      if (o.Length > 0) o.Append('.');
      o.Append(Encoding.UTF8.GetString(b, p + 1, d)); p += d + 1;
    }
  }
  public static List<Tv> Czytaj(byte[] b, int n, string skad) {
    var wyn = new List<Tv>();
    try {
      if (n < 12 || (b[2] & 0x80) == 0) return wyn;
      int k, p = 12;
      for (int i = 0; i < S(b, 4); i++) { Nazwa(b, n, p, out k); p = k + 4; }
      var uslugi = new Dictionary<string, Tv>(); var cele = new Dictionary<string, string>(); var adresy = new Dictionary<string, string>();
      int ile = S(b, 6) + S(b, 8) + S(b, 10);
      for (int i = 0; i < ile && p < n; i++) {
        string nz = Nazwa(b, n, p, out k).ToLowerInvariant(); p = k;
        int typ = S(b, p), dl = S(b, p + 8), d = p + 10; p = d + dl;
        if (p > n) break;
        bool cast = nz.EndsWith("._googlecast._tcp.local");
        if (cast && (typ == 33 || typ == 16) && !uslugi.ContainsKey(nz)) uslugi[nz] = new Tv();
        if (cast && typ == 33) { uslugi[nz].Port = S(b, d + 4); cele[nz] = Nazwa(b, n, d + 6, out k).ToLowerInvariant(); }
        else if (cast && typ == 16) {
          for (int q = d; q < p; q += b[q] + 1) {
            string w = Encoding.UTF8.GetString(b, q + 1, Math.Min(b[q], p - q - 1)); int r = w.IndexOf('='); if (r < 1) continue;
            string kl = w.Substring(0, r), v = w.Substring(r + 1); Tv t = uslugi[nz];
            if (kl == "fn") t.Nazwa = v; else if (kl == "md") t.Model = v; else if (kl == "id") t.Id = v;
          }
        }
        else if (typ == 1 && dl == 4) adresy[nz] = b[d] + "." + b[d + 1] + "." + b[d + 2] + "." + b[d + 3];
      }
      foreach (KeyValuePair<string, Tv> e in uslugi) {
        string c, ip; if (!cele.TryGetValue(e.Key, out c)) continue;
        e.Value.Ip = adresy.TryGetValue(c, out ip) ? ip : skad;
        if (e.Value.Id == "") e.Value.Id = e.Key;
        wyn.Add(e.Value);
      }
    } catch { /* cudzy albo uszkodzony pakiet */ }
    return wyn;
  }
}

/// <summary>To, co telewizor Samsung mówi o sobie, i jego włączanie.</summary>
static class Samsung {
  public static int Port = 8001, PortPobudki = 9;
  public static D Opis(string ip, int ms) {
    try {
      var r = (HttpWebRequest)WebRequest.Create("http://" + ip + ":" + Port + "/api/v2/"); r.Proxy = null; r.Timeout = r.ReadWriteTimeout = ms; r.KeepAlive = false;
      using (WebResponse o = r.GetResponse()) using (var s = new StreamReader(o.GetResponseStream(), Encoding.UTF8)) return Js.Czytaj(s.ReadToEnd());
    } catch { return null; }
  }
  /// <summary>"on", "standby" albo "" (nie odpowiada lub nie podaje).</summary>
  public static string Stan(D opis) { return Js.Te(Js.Ob(opis, "device"), "PowerState").ToLowerInvariant(); }
  public static bool CzySamsung(D opis) { D d = Js.Ob(opis, "device"); return d != null && (Js.Te(d, "type") + Js.Te(opis, "type") + Js.Te(d, "modelName")).IndexOf("Samsung", StringComparison.OrdinalIgnoreCase) >= 0; }
  [DllImport("iphlpapi.dll")] static extern int SendARP(uint ip, uint z, byte[] mac, ref int ile);
  public static string MacZSieci(string ip) {
    try {
      var m = new byte[6]; int n = 6;
      if (SendARP(BitConverter.ToUInt32(IPAddress.Parse(ip).GetAddressBytes(), 0), 0, m, ref n) != 0 || n != 6) return null;
      return BitConverter.ToString(m).Replace('-', ':').ToLowerInvariant();
    } catch { return null; }
  }
  public static byte[] Pobudka(string mac) {
    byte[] m = Regex.Matches(mac, "[0-9a-fA-F]{2}").Cast<Match>().Select(x => Convert.ToByte(x.Value, 16)).ToArray();
    return m.Length != 6 ? null : Enumerable.Repeat((byte)255, 6).Concat(Enumerable.Repeat(m, 16).SelectMany(x => x)).ToArray();
  }
  public static void Obudz(IEnumerable<string> mac, string ip) {
    if (Szukaj.Test) { using (var g = new UdpClient()) foreach (byte[] p in mac.Select(Pobudka).Where(x => x != null)) g.Send(p, p.Length, "127.0.0.1", PortPobudki); return; }
    foreach (byte[] p in mac.Select(Pobudka).Where(x => x != null)) {
      foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
        if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
        foreach (UnicastIPAddressInformation a in n.GetIPProperties().UnicastAddresses) {
          if (a.Address.AddressFamily != AddressFamily.InterNetwork) continue;
          byte[] x = a.Address.GetAddressBytes(), ma = null; try { ma = a.IPv4Mask.GetAddressBytes(); } catch { }
          for (int i = 0; i < 4 && ma != null; i++) x[i] |= (byte)~ma[i];
          foreach (string cel in new[] { "255.255.255.255", new IPAddress(x).ToString(), ip })
            try { using (var g = new UdpClient(new IPEndPoint(a.Address, 0))) { g.EnableBroadcast = true; foreach (int po in new[] { PortPobudki, 7 }) g.Send(p, p.Length, new IPEndPoint(IPAddress.Parse(cel), po)); } } catch { }
        }
      }
    }
  }
}

/// <summary>Stałe połączenie z telewizorem (Google Cast). Gdy sieć zniknie, łączy się od nowa i dołącza do tego, co telewizor już gra.</summary>
sealed class Rzut {
  public const string Odbiornik = "CC1AD845";
  const string NsPolaczenie = "urn:x-cast:com.google.cast.tp.connection", NsPuls = "urn:x-cast:com.google.cast.tp.heartbeat",
    NsOdbiornik = "urn:x-cast:com.google.cast.receiver", NsMedia = "urn:x-cast:com.google.cast.media", Cel = "receiver-0";
  public interface ISluchacz {
    void Dolaczono(); void Zerwano(); void Glosnosc(double poziom, bool cisza, bool stala); void Media(D stan); void Odpowiedz(int id, bool ok, string typ);
    void Koniec(bool przezNas, string powod); Tv NowyAdres(); void Log(string s);
  }
  sealed class KoniecEx : Exception { public KoniecEx(string p) : base(p) { } }
  sealed class Lacze {   // jedno połączenie: czytanie blokuje, więc terminów pilnuje zegar, który w razie czego je zamyka
    public TcpClient Tcp; public SslStream S; public string Koniec, Czemu; public long Ostatnio, Puls;
    public readonly BlockingCollection<byte[]> Kolejka = new BlockingCollection<byte[]>();
    public void Zamknij(string czemu = null) { if (Czemu == null) Czemu = czemu; try { Kolejka.CompleteAdding(); } catch { } try { Tcp.Close(); } catch { } }
    public void Pisz() { try { foreach (byte[] b in Kolejka.GetConsumingEnumerable()) { S.Write(b); S.Flush(); } } catch { Zamknij("nie da się wysłać"); } }
  }
  readonly ISluchacz s; readonly long maxSzukania; readonly string nadawca = "sender-" + Guid.NewGuid().ToString("N").Substring(0, 6);
  readonly object sen = new object(), melduje = new object();
  string ip; int port; volatile string sesja, transport; volatile int mediaId; volatile bool stop, przezNas, budzik, zameldowano; volatile Lacze lacze;
  bool uruchomiono, kiedys; long startOd; int nr = 1;
  readonly Dictionary<int, int> czekaja = new Dictionary<int, int>(); readonly List<Tuple<D, int, long>> zalegle = new List<Tuple<D, int, long>>();
  const int StanMediow = -1, Wewnetrzne = -2;
  public int NaStart = 45000;   // telewizor budzony z czuwania uruchamia odtwarzacz nawet pół minuty

  /// <summary>sesja != null: tylko dołącz do tego odbiornika, nie uruchamiaj nowego.</summary>
  public Rzut(string ip, int port, string sesja, long maxSzukania, ISluchacz s) { this.ip = ip; this.port = port; this.sesja = sesja; this.maxSzukania = maxSzukania; this.s = s; }
  public string Sesja { get { return sesja; } } public string Ip { get { return ip; } } public int Port { get { return port; } }
  public void Start() { new Thread(Petla) { IsBackground = true, Name = "telewizor" }.Start(); }

  void Petla() {
    long dobrze = Czas.Ms; int proba = 0; string powod = null;
    while (!stop) {
      try { Polacz(); dobrze = Czas.Ms; Sluchaj(); }
      catch (KoniecEx k) { powod = k.Message; break; }
      catch (Exception e) { Lacze l = lacze; if (!stop) s.Log("połączenie: " + (l != null && l.Czemu != null ? l.Czemu : e.GetBaseException().Message)); }
      bool bylo = transport != null || zameldowano;
      if (transport != null) { dobrze = Czas.Ms; proba = 0; }
      transport = null; Zamknij();
      if (stop) break;
      if (bylo && zameldowano) { zameldowano = false; s.Zerwano(); }
      if (!kiedys && proba >= 4) { powod = "nie odpowiada"; break; }
      if (Czas.Ms - dobrze > maxSzukania) { powod = "zgubiony"; break; }
      proba++;
      Spij((int)Math.Min(10000, 400L << Math.Min(5, proba - 1)));
      if (!stop && proba % 3 == 0) { Tv a = s.NowyAdres(); if (a != null) { ip = a.Ip; port = a.Port; s.Log("adres " + ip); } }
    }
    Zamknij();
    s.Koniec(przezNas, przezNas ? "zatrzymano" : powod);
  }
  void Spij(int ms) { lock (sen) { if (!budzik && !stop) Monitor.Wait(sen, ms); budzik = false; } }
  /// <summary>Wróciła sieć: próbuj od razu.</summary>
  public void Obudz() { lock (sen) { budzik = transport == null; Monitor.PulseAll(sen); } }

  void Polacz() {
    var t = new TcpClient { NoDelay = true };
    try {
      if (!t.ConnectAsync(ip, port).Wait(4000)) throw new IOException("telewizor nie odpowiada");
      // Telewizory mają własne, samodzielnie wystawione certyfikaty; łączymy się tylko w domowej sieci.
      var g = new SslStream(t.GetStream(), false, (a, b, c, d) => true);
      if (!g.AuthenticateAsClientAsync(ip, null, SslProtocols.Tls12, false).Wait(8000)) throw new IOException("telewizor nie dokończył powitania");
      var l = new Lacze { Tcp = t, S = g, Ostatnio = Czas.Ms, Puls = Czas.Ms }; lacze = l;
      new Thread(l.Pisz) { IsBackground = true }.Start();
    } catch { try { t.Close(); } catch { } throw; }
    if (stop) throw new IOException("zatrzymano");
    uruchomiono = false; startOd = Czas.Ms;
    Wyslij(NsPolaczenie, Cel, new D { { "type", "CONNECT" }, { "origin", new D() } });
    ZapytajOdbiornik();
  }
  void Zamknij() { Lacze l = lacze; lacze = null; if (l != null) l.Zamknij(); }

  void Sluchaj() {
    Lacze l = lacze; if (l == null) throw new IOException("zamknięte");
    using (new Timer(x => { try { Pilnuj(l); } catch { } }, null, 1000, 1000)) {
      var b = new byte[32768]; int n = 0;
      try {
        while (!stop) {
          if (n == b.Length) Array.Resize(ref b, b.Length * 2);
          int r = l.S.Read(b, n, b.Length - n);
          if (r <= 0) throw new IOException("telewizor zamknął połączenie");
          n += r; Interlocked.Exchange(ref l.Ostatnio, Czas.Ms);
          int od = 0;
          while (n - od >= 4) {
            int dl = b[od] << 24 | b[od + 1] << 16 | b[od + 2] << 8 | b[od + 3];
            if (dl < 0 || dl > 4 << 20) throw new IOException("zła wiadomość");
            if (n - od - 4 < dl) break;
            Wiadomosc(b, od + 4, dl); od += 4 + dl;
          }
          if (od > 0) { Buffer.BlockCopy(b, od, b, 0, n - od); n -= od; }
        }
      } catch (KoniecEx) { throw; }
      catch { if (l.Koniec != null) throw new KoniecEx(l.Koniec); throw; }
    }
  }
  void Pilnuj(Lacze l) {
    if (l != lacze || stop) return;
    long t = Czas.Ms;
    if (t - Interlocked.Read(ref l.Ostatnio) > 15000) { l.Zamknij("telewizor milczy"); return; }
    if (t - l.Puls > 4500) { l.Puls = t; Wyslij(NsPuls, Cel, new D { { "type", "PING" } }); }
    if (transport == null && t - startOd > NaStart) { if (!kiedys) l.Koniec = "nie uruchomił odtwarzacza"; l.Zamknij("brak odpowiedzi odbiornika"); }
    else if (transport != null && !zameldowano && t - startOd > 3000) Zamelduj();
  }
  void Zamelduj() {
    lock (melduje) { if (zameldowano) return; zameldowano = true; kiedys = true; }
    s.Dolaczono();
    Tuple<D, int, long>[] l; lock (zalegle) { l = zalegle.ToArray(); zalegle.Clear(); }
    foreach (var x in l) if (Czas.Ms - x.Item3 < 12000) Media(x.Item1, x.Item2); else if (x.Item2 >= 0) s.Odpowiedz(x.Item2, false, "brak połączenia");
  }

  // ---------------------------------------------------------------- odbiór
  void Wiadomosc(byte[] b, int od, int dl) {
    int p = od, k = od + dl; string skad = "", ns = "", tresc = null;
    while (p < k) {
      long w = Liczba(b, ref p, k); int pole = (int)(w >> 3), typ = (int)(w & 7);
      if (typ == 0) Liczba(b, ref p, k);
      else if (typ == 2) {
        int d = (int)Liczba(b, ref p, k); if (d < 0 || d > k - p) throw new IOException("zła wiadomość");
        if (pole == 2) skad = Encoding.UTF8.GetString(b, p, d); else if (pole == 4) ns = Encoding.UTF8.GetString(b, p, d); else if (pole == 6) tresc = Encoding.UTF8.GetString(b, p, d);
        p += d;
      } else if (typ == 5) p += 4; else if (typ == 1) p += 8; else throw new IOException("zła wiadomość");
    }
    D j = tresc == null ? null : Js.Czytaj(tresc); if (j == null) return;
    string t = Js.Te(j, "type");
    if (ns == NsPuls) { if (t == "PING") Wyslij(NsPuls, skad, new D { { "type", "PONG" } }); }
    else if (ns == NsPolaczenie) { if (t == "CLOSE") { if (skad == transport) ZapytajOdbiornik(); else if (skad == Cel) throw new IOException("telewizor rozłączył"); } }
    else if (ns == NsOdbiornik) {
      if (t == "RECEIVER_STATUS") StanOdbiornika(Js.Ob(j, "status"));
      else if (t == "LAUNCH_ERROR") throw new KoniecEx("nie uruchomił odtwarzacza (" + Js.Te(j, "reason") + ")");
    }
    else if (ns == NsMedia) MediaOdp(t, j);
  }
  static long Liczba(byte[] b, ref int p, int k) {
    long v = 0; int prz = 0;
    while (true) { if (p >= k || prz > 63) throw new IOException("zła wiadomość"); byte x = b[p++]; v |= (long)(x & 127) << prz; prz += 7; if (x < 128) return v; }
  }
  void StanOdbiornika(D st) {
    if (st == null) return;
    D v = Js.Ob(st, "volume"); if (v != null) s.Glosnosc(Js.Li(v, "level", 1), Js.Tak(v, "muted"), Js.Te(v, "controlType") == "fixed");
    D app = Js.Tab(st, "applications").OfType<D>().LastOrDefault(x => Js.Te(x, "appId") == Odbiornik);
    string id = app == null ? null : Js.Te(app, "sessionId");
    if (transport != null) { if (id == null || id != sesja) throw new KoniecEx("zamknięty na telewizorze"); return; }
    if (id != null && (sesja == null || sesja == id)) {
      sesja = id; startOd = Czas.Ms; transport = Js.Te(app, "transportId", id);
      Wyslij(NsPolaczenie, transport, new D { { "type", "CONNECT" }, { "origin", new D() } });
      Wyslij(NsMedia, transport, Numer(new D { { "type", "GET_STATUS" } }, StanMediow));
    }
    else if (sesja != null) throw new KoniecEx("zamknięty na telewizorze");
    else if (!uruchomiono) { uruchomiono = true; Wyslij(NsOdbiornik, Cel, Numer(new D { { "type", "LAUNCH" }, { "appId", Odbiornik } }, Wewnetrzne)); }
  }
  void MediaOdp(string typ, D j) {
    int r = (int)Js.Li(j, "requestId"), id = Wewnetrzne;
    lock (czekaja) if (r != 0 && czekaja.TryGetValue(r, out id)) czekaja.Remove(r); else id = Wewnetrzne;
    if (typ == "MEDIA_STATUS") {
      D st = Js.Tab(j, "status").OfType<D>().FirstOrDefault();
      if (st != null) { mediaId = (int)Js.Li(st, "mediaSessionId", mediaId); s.Media(st); } else if (id == StanMediow) { mediaId = 0; s.Media(null); }
      if (id == StanMediow) Zamelduj();
      if (id >= 0) s.Odpowiedz(id, true, typ);
    }
    else if (id >= 0) s.Odpowiedz(id, !Regex.IsMatch(typ, "^(LOAD_FAILED|LOAD_CANCELLED|INVALID_.*|ERROR|.*_ERROR)$"), j.ContainsKey("reason") ? typ + " " + Js.Te(j, "reason") : typ);
  }

  // ---------------------------------------------------------------- polecenia
  D Numer(D o, int id) { lock (czekaja) { int n = nr++; o["requestId"] = n; if (czekaja.Count > 200) czekaja.Clear(); if (id != Wewnetrzne) czekaja[n] = id; } return o; }
  void ZapytajOdbiornik() { Wyslij(NsOdbiornik, Cel, Numer(new D { { "type", "GET_STATUS" } }, Wewnetrzne)); }
  /// <summary>Polecenie dla odtwarzacza w telewizorze (LOAD, PLAY, PAUSE, SEEK, QUEUE_…). id: numer do odpowiedzi albo -2.</summary>
  public void Media(D m, int id) {
    string t = transport;
    if (t == null || !zameldowano) {
      if (stop) { if (id >= 0) s.Odpowiedz(id, false, "brak połączenia"); return; }
      lock (zalegle) zalegle.Add(Tuple.Create(m, id, Czas.Ms));
      Obudz(); return;
    }
    if (Js.Te(m, "type") == "LOAD") m["sessionId"] = sesja; else m["mediaSessionId"] = mediaId;
    Wyslij(NsMedia, t, Numer(m, id));
  }
  public void UstawGlosnosc(double? poziom, bool? cisza) {
    var v = new D(); if (poziom != null) v["level"] = Math.Max(0, Math.Min(1, poziom.Value)); if (cisza != null) v["muted"] = cisza.Value;
    Wyslij(NsOdbiornik, Cel, Numer(new D { { "type", "SET_VOLUME" }, { "volume", v } }, Wewnetrzne));
  }
  /// <summary>Zatrzymuje muzykę na telewizorze i kończy.</summary>
  public void Zatrzymaj() {
    przezNas = true;
    if (sesja != null) Wyslij(NsOdbiornik, Cel, Numer(new D { { "type", "STOP" }, { "sessionId", sesja } }, Wewnetrzne));
    ThreadPool.QueueUserWorkItem(x => { Thread.Sleep(300); Porzuc(); });
  }
  /// <summary>Kończy bez zatrzymywania telewizora.</summary>
  public void Porzuc() { stop = true; lock (sen) Monitor.PulseAll(sen); Lacze l = lacze; if (l != null) l.Zamknij("zatrzymano"); }

  void Wyslij(string ns, string cel, D o) { Lacze l = lacze; if (l == null) return; try { l.Kolejka.Add(Zapakuj(nadawca, cel, ns, Js.Pisz(o))); } catch (InvalidOperationException) { } }
  static byte[] Zapakuj(string skad, string dokad, string ns, string tresc) {
    var b = new List<byte>(tresc.Length + 200) { 0, 0, 0, 0, 8, 0 };
    Pole(b, 2, skad); Pole(b, 3, dokad); Pole(b, 4, ns); b.Add(40); b.Add(0); Pole(b, 6, tresc);
    int n = b.Count - 4; b[0] = (byte)(n >> 24); b[1] = (byte)(n >> 16); b[2] = (byte)(n >> 8); b[3] = (byte)n;
    return b.ToArray();
  }
  static void Pole(List<byte> b, int nr, string t) {
    byte[] x = Encoding.UTF8.GetBytes(t); int n = x.Length; b.Add((byte)(nr << 3 | 2));
    while (n > 127) { b.Add((byte)(n & 127 | 128)); n >>= 7; }
    b.Add((byte)n); b.AddRange(x);
  }
}

/// <summary>Łączy telewizor ze stroną odtwarzacza. Pamięta, co telewizor gra, i po błędzie wczytywania gra dalej.</summary>
sealed class Sterownik : Rzut.ISluchacz, IPolaczenie {
  public interface IWyjscie { void DoStrony(D o); void Zmiana(); void Koniec(bool przezNas, string powod); Tv NowyAdres(); void Log(string s); void Info(string s); }
  public string Sesja { get { return Rzut.Sesja; } } public string Ip { get { return Rzut.Ip; } } public int Port { get { return Rzut.Port; } }
  public void Obudz() { Rzut.Obudz(); } public void Porzuc() { Rzut.Porzuc(); } public void Przywolaj() { if (Laczy) Rzut.Obudz(); }
  readonly IWyjscie w; readonly string nazwa; readonly object klucz = new object();
  public Rzut Rzut { get; private set; }
  D media; long mediaOd; bool polaczono, laczy = true; double glos = 1; bool cisza, stala;
  D ladowanie; List<object> kolejka; bool ratuje; int bledy; long bladOd;

  public Sterownik(string nazwa, IWyjscie w) { this.nazwa = nazwa; this.w = w; }
  public void Start(string ip, int port, string sesja, long maxSzukania) { Rzut = new Rzut(ip, port, sesja, maxSzukania, this); Rzut.Start(); }
  public bool Polaczono { get { lock (klucz) return polaczono; } }
  public bool Laczy { get { lock (klucz) return laczy; } }

  public void Dolaczono() { lock (klucz) { polaczono = true; laczy = false; w.DoStrony(Stan()); } w.Zmiana(); }
  public void Zerwano() { lock (klucz) { laczy = true; w.DoStrony(Stan()); } w.Zmiana(); }
  public void Glosnosc(double p, bool c, bool st) { lock (klucz) { if (p == glos && c == cisza && st == stala) return; glos = p; cisza = c; stala = st; if (polaczono) w.DoStrony(Stan()); } }
  public void Media(D s) {
    lock (klucz) {
      if (s == null) media = null;
      else {
        if (media == null || Js.Li(media, "mediaSessionId") != Js.Li(s, "mediaSessionId")) media = new D();
        if (!s.ContainsKey("idleReason")) media.Remove("idleReason");
        foreach (KeyValuePair<string, object> x in s) media[x.Key] = x.Value;
        if (s.ContainsKey("currentTime") || s.ContainsKey("playerState")) mediaOd = Czas.Ms;
        if (Js.Te(s, "playerState") == "IDLE" && Js.Te(s, "idleReason") == "ERROR") Ratuj();
      }
      if (polaczono) w.DoStrony(new D { { "t", "media" }, { "s", s } });
    }
    w.Zmiana();
  }
  public void Odpowiedz(int id, bool ok, string typ) { w.DoStrony(new D { { "t", "odp" }, { "id", id }, { "ok", ok }, { "r", typ } }); }
  public void Koniec(bool przezNas, string powod) {
    bool byl; lock (klucz) { byl = polaczono; polaczono = false; }
    if (byl) w.DoStrony(new D { { "t", "koniec" }, { "user", przezNas }, { "r", powod ?? "" } });
    w.Koniec(przezNas, powod ?? "");
  }
  public Tv NowyAdres() { return w.NowyAdres(); }
  public void Log(string s) { w.Log(s); }

  public D Stan() {
    lock (klucz) {
      var o = new D { { "t", "stan" }, { "on", polaczono }, { "laczy", laczy }, { "name", nazwa }, { "level", glos }, { "muted", cisza }, { "fixed", stala } };
      if (media != null) { var m = new D(media); m["currentTime"] = Pozycja(); o["media"] = m; }
      return o;
    }
  }
  public void OdStrony(D o) {
    string t = Js.Te(o, "t"); D m = Js.Ob(o, "m");
    if (t == "media" && m != null) { Zapamietaj(m); Rzut.Media(m, (int)Js.Li(o, "id", -2)); }
    else if (t == "glos") Rzut.UstawGlosnosc(o.ContainsKey("level") ? (double?)Js.Li(o, "level") : null, o.ContainsKey("muted") ? (bool?)Js.Tak(o, "muted") : null);
    else if (t == "stop") Rzut.Zatrzymaj();
  }

  // ---------------------------------------------------------------- telewizor nie wczytał utworu (np. chwilowy brak internetu)
  static string IdUtworu(D x) { return Js.Te(Js.Ob(x, "customData"), "id", null); }
  int Gdzie(string id) { return id == null || kolejka == null ? -1 : kolejka.FindIndex(x => IdUtworu(Js.Ob(x as D, "media")) == id); }
  void Zapamietaj(D m) {
    lock (klucz) {
      string typ = Js.Te(m, "type");
      if (typ == "LOAD" && Js.Ob(m, "queueData") != null) { ladowanie = Js.Kopia(m); kolejka = Js.Tab(Js.Ob(ladowanie, "queueData"), "items").ToList(); }
      else if (typ == "QUEUE_REMOVE" && kolejka != null) { int g = Gdzie(IdUtworu(Utwor())); if (g >= 0) kolejka = kolejka.Take(g + 1).ToList(); }   // strona wymienia wszystko po bieżącym utworze
      else if (typ == "QUEUE_INSERT" && kolejka != null) kolejka.AddRange(Js.Tab(m, "items"));
    }
  }
  void Ratuj() {
    if (ratuje || ladowanie == null || kolejka == null || kolejka.Count == 0) return;
    ratuje = true; ThreadPool.QueueUserWorkItem(x => { Thread.Sleep(1500); NastepnyPoBledzie(); });
  }
  bool BezFilmu() {
    bool byl = false;
    foreach (object y in kolejka) {
      D x = Js.Ob(y as D, "media"); string u = Js.Te(x, "contentId"); int p = u.IndexOf(".mp4?k="), v = u.IndexOf("&v=");
      if (p < 0) continue;
      byl = true; x["contentId"] = u.Substring(0, p) + ".m4a" + (v > 0 ? u.Substring(p + 4, v - p - 4) : u.Substring(p + 4)); x["contentType"] = "audio/mp4";
    }
    return byl;
  }
  void NastepnyPoBledzie() {
    D m;
    lock (klucz) {
      ratuje = false;
      if (!polaczono || JestMedia()) return;
      if (Czas.Ms - bladOd > 120000) bledy = 0;
      bladOd = Czas.Ms;
      if (++bledy > 3) { w.Log("telewizor nie wczytuje muzyki"); return; }
      int g = Gdzie(IdUtworu(Utwor())), i = (g + 1) % kolejka.Count;
      if (BezFilmu() && g >= 0) i = g;   // telewizor nie pokazał filmu z tekstem: ten sam utwór, ale sam dźwięk
      m = Js.Kopia(ladowanie); D q = Js.Ob(m, "queueData"); string powt = Js.Te(media, "repeatMode");
      q["items"] = kolejka.ToArray(); q["startIndex"] = i; q["startTime"] = 0; if (powt != "") q["repeatMode"] = powt;
      m["media"] = Js.X((D)kolejka[i], "media"); m["currentTime"] = 0; m["autoplay"] = true;
    }
    w.Log("błąd wczytywania, gram następny"); Rzut.Media(m, -2);
  }
  bool JestMedia() { return media != null && Js.Te(media, "playerState", "IDLE") != "IDLE"; }
  D Utwor() {
    if (media == null) return null;
    double c = Js.Li(media, "currentItemId", -1);
    D x = Js.Tab(media, "items").OfType<D>().FirstOrDefault(y => Js.Li(y, "itemId", -2) == c && Js.Ob(y, "media") != null);
    return x != null ? Js.Ob(x, "media") : Js.Ob(media, "media");
  }
  double Pozycja() {
    double p = Js.Li(media, "currentTime"), d = Js.Li(Utwor(), "duration");
    if (Js.Te(media, "playerState") == "PLAYING") p += (Czas.Ms - mediaOd) / 1000.0;
    return d > 0 ? Math.Min(p, d) : p;
  }
}

/// <summary>Jedno kliknięcie w odtwarzaczu: znajdź telewizor, włącz go, uruchom na nim Muzykę. Zapamiętuje go na stałe.</summary>
sealed class Telewizor {
  readonly Action<D> doStrony; readonly Action<string> log; readonly string plik; readonly object klucz = new object();
  readonly Dictionary<string, Tv> znalezione = new Dictionary<string, Tv>();
  Tv[] znane = new Tv[0];   // telewizory z biblioteki (data/tv.enc): dzięki nim nowy komputer obudzi telewizor, którego jeszcze nigdy nie widział
  Tv moj; string sesja; DateTime czas; IPolaczenie st; Wyj wyj; volatile bool czeka, klika; D instrukcja; bool laczy; int szuka, nrLaczenia; long chce;
  const long MaxSzukania = 12 * 3600000L;
  public static string Wersja = "";

  public Telewizor(string plik, Action<D> doStrony, Action<string> log) {
    this.plik = plik; this.doStrony = doStrony; this.log = log;
    try { D d = Js.Czytaj(File.ReadAllText(plik)); moj = Tv.Z(d); sesja = Js.Te(d, "sesja", null); czas = new DateTime((long)Js.Li(d, "czas"), DateTimeKind.Utc); } catch { }
    NetworkChange.NetworkAddressChanged += (s, e) => { IPolaczenie x = st; if (x != null) x.Obudz(); };
  }
  void Zapisz() {
    lock (klucz) { if (moj == null) return; D d = moj.Zapis(); d["sesja"] = sesja; d["czas"] = DateTime.UtcNow.Ticks; try { File.WriteAllText(plik, Js.Pisz(d)); } catch (Exception e) { log("zapis: " + e.Message); } }
  }
  /// <summary>Po otwarciu programu: jeśli telewizor niedawno grał, wróć do niego; w tle odśwież listę telewizorów.</summary>
  public void Start() {
    if (moj != null) log("mój telewizor: " + moj);
    if (moj != null && !string.IsNullOrEmpty(sesja) && DateTime.UtcNow - czas < TimeSpan.FromHours(12)) Polacz(moj, sesja);
    ThreadPool.QueueUserWorkItem(x => Rozejrzyj(9000, () => false));
  }
  public bool NaTv { get { IPolaczenie s = st; return s != null && s.Polaczono; } }
  static readonly D Pusty = new D { { "t", "stan" }, { "on", false } };
  void Info(string t, bool blad = false) { log(t); doStrony(new D { { "t", "info" }, { "txt", t }, { "blad", blad } }); }

  public void OdStrony(string json) {
    D o = Js.Czytaj(json); if (o == null) return;
    string t = Js.Te(o, "t"); IPolaczenie s = st;
    if (t == "czesc" || t == "stan") doStrony(s != null ? s.Stan() : Pusty);
    else if (t == "wybierz") Wybierz(Js.Te(o, "co"), Js.Te(o, "id"));
    else if (t == "przywolaj") { if (s != null) s.Przywolaj(); }
    else if (t == "znane") {
      Tv[] l = Js.Tab(o, "l").OfType<D>().Select(Tv.Z).Where(x => x != null && x.Mac.Count > 0).ToArray();
      lock (klucz) { znane = l; Tv z = moj == null ? null : l.FirstOrDefault(x => x.Id == moj.Id); if (z != null) moj.Mac = moj.Mac.Union(z.Mac).ToList(); }
      doStrony(new D { { "t", "program" }, { "wersja", Wersja } });   // strona wie, że program jest nowy; starszym (do 1.4) proponuje aktualizację
    }
    else if (t == "zapomnij") { lock (klucz) { moj = null; sesja = null; } try { File.Delete(plik); } catch { } }
    else if (s != null) {
      s.OdStrony(o);
      if (t == "media" && s is Samsungowy && s.Polaczono && s.Laczy && Gra(Js.Ob(o, "m"))) { log("kliknięto granie, a telewizor śpi: budzę"); Wybierz("ostatni", ""); }   // 29.12.2026: po nocy tylko czekał
    }
  }

  static bool Gra(D m) { string t = Js.Te(m, "type"); return t == "LOAD" ? !m.ContainsKey("autoplay") || Js.Tak(m, "autoplay") : t == "PLAY" || t == "QUEUE_UPDATE"; }

  // ---------------------------------------------------------------- szukanie
  void Rozejrzyj(int ms, Func<bool> stop) {
    if (Interlocked.Exchange(ref szuka, 1) == 1) return;
    try {
      var w = new Thread(() => { foreach (string ip in Szukaj.Ssdp(Math.Min(ms, 4500), stop)) DodajSamsunga(ip); }) { IsBackground = true }; w.Start();
      Szukaj.Cast(ms, t => { Tv x = t; ThreadPool.QueueUserWorkItem(y => Dodaj(x)); }, stop);
      w.Join(3000);
    } finally { Interlocked.Exchange(ref szuka, 0); }
  }
  void Uzupelnij(Tv t, D opis) {
    D d = Js.Ob(opis, "device");
    if (Samsung.CzySamsung(opis)) { t.Samsung = true; if (t.Model == "") t.Model = Js.Te(d, "modelName"); foreach (string k in new[] { "wifiMac" }) { string m = Js.Te(d, k).ToLowerInvariant(); if (Samsung.Pobudka(m) != null && !t.Mac.Contains(m)) t.Mac.Add(m); } }
    string a = Samsung.MacZSieci(t.Ip); if (a != null && !t.Mac.Contains(a)) t.Mac.Add(a);
  }
  void Dodaj(Tv t) {
    D o = Samsung.Opis(t.Ip, 2500); Uzupelnij(t, o);
    lock (klucz) {
      Tv stary; if (znalezione.TryGetValue(t.Id, out stary) && stary.Ip == t.Ip) return;
      znalezione[t.Id] = t;
      if (moj != null && moj.Id == t.Id) { t.Mac = t.Mac.Union(moj.Mac).ToList(); moj = t; }
    }
    log("widzę: " + t + (o != null ? " stan: " + Samsung.Stan(o) + " | " + Js.Te(Js.Ob(o, "device"), "modelName") + " " + Js.Te(Js.Ob(o, "device"), "model") : ""));
    if (moj == t) Zapisz();
  }
  void DodajSamsunga(string ip) {   // Samsung bez Google Cast dostaje własną aplikację (TelewizorSamsung.cs)
    lock (klucz) if (znalezione.Values.Any(x => x.Ip == ip)) return;
    D o = Samsung.Opis(ip, 2500), d = Js.Ob(o, "device");
    if (Samsung.CzySamsung(o) && !Port(ip, 8009, 1500)) {
      var t = new Tv { Id = Js.Te(d, "id", "samsung-" + ip), Nazwa = Js.Te(d, "name", "Telewizor Samsung").Replace("[TV] ", ""), Ip = ip, Port = 0 };
      Uzupelnij(t, o); bool moje;
      lock (klucz) { znalezione[t.Id] = t; moje = moj != null && moj.Id == t.Id; if (moje) { t.Mac = t.Mac.Union(moj.Mac).ToList(); moj = t; } }
      log("widzę: " + t + " stan: " + Samsung.Stan(o) + ", tryb dewelopera " + Js.Te(d, "developerMode") + " " + Js.Te(d, "developerIP") + ", mój adres " + MojAdres(ip) + ", Muzyka na telewizorze: " + Aplikacja.Jest(ip));
      if (moje) Zapisz(); return;
    }
    log("odpowiada: " + ip + (d == null ? "" : " " + Js.Te(d, "name") + " " + Js.Te(d, "modelName") + " " + Js.Te(d, "model") + " stan: " + Samsung.Stan(o)) + (Port(ip, 8009, 1500) ? " (ma Google Cast)" : ""));
  }
  static bool Port(string ip, int port, int ms) { try { using (var t = new TcpClient()) return t.ConnectAsync(ip, port).Wait(ms) && t.Connected; } catch { return false; } }
  /// <summary>Adres tego laptopa w sieci, w której jest telewizor.</summary>
  static string MojAdres(string ip) { try { using (var g = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp)) { g.Connect(ip, 9); return ((IPEndPoint)g.LocalEndPoint).Address.ToString(); } } catch { return ""; } }
  Tv PoszukajMojego(string id, int ms) {
    Tv z = null, stary; lock (klucz) stary = moj;
    if (stary != null && stary.Id == id && !stary.Cast) {
      foreach (string ip in Szukaj.Ssdp(ms, () => z != null)) { D o = Samsung.Opis(ip, 1500); if (o != null && Js.Te(Js.Ob(o, "device"), "id") == id) { z = stary; z.Ip = ip; } }
      return z;
    }
    Szukaj.Cast(ms, t => { if (t.Id == id) z = t; }, () => z != null);
    if (z != null) lock (klucz) if (moj != null && moj.Id == id) { moj.Ip = z.Ip; moj.Port = z.Port; }
    return z;
  }

  // ---------------------------------------------------------------- kliknięcie „telewizor”
  void Wybierz(string co, string id) {
    IPolaczenie zgubiony = null;
    lock (klucz) {
      if (klika) return;
      if (czeka && instrukcja != null) { doStrony(instrukcja); Nie(null); return; }   // czekamy na telewizor po pierwszym ustawieniu
      if (st != null && st.Polaczono) { if (!st.Laczy) { st.Przywolaj(); doStrony(st.Stan()); return; } zgubiony = st; }
      else if (wyj != null && wyj.Powrot) { wyj = null; st.Porzuc(); st = null; }   // powrót do dawnego grania ustępuje kliknięciu
      else if (laczy) return;
      laczy = klika = true;
    }
    int nr = Interlocked.Increment(ref nrLaczenia);
    new Thread(() => {
      try {
        Tv t; lock (klucz) { if (id == "" || !znalezione.TryGetValue(id, out t)) t = moj; }
        if (t == null) {
          Info("Szukam telewizora…");
          long start = Czas.Ms;
          Tv[] zn; lock (klucz) zn = znane;
          while (Czas.Ms - start < (zn.Length > 0 ? 700 : 9000)) {   // Samsung ma pierwszeństwo; gdy jest tylko inny, bierzemy go po krótkiej chwili
            Tv[] l; lock (klucz) l = znalezione.Values.ToArray();
            if (l.Any(x => x.Samsung) || (l.Length > 0 && Czas.Ms - start > 4000)) break;
            if (szuka == 0) ThreadPool.QueueUserWorkItem(y => Rozejrzyj(5000, () => false));
            Thread.Sleep(250);
          }
          Tv[] w; lock (klucz) w = znalezione.Values.OrderByDescending(x => x.Samsung).ToArray();
          if (w.Length == 0 && zn.Length > 0) { log("w sieci go nie widać, budzę znany: " + zn[0]); w = zn; }
          if (w.Length == 0) { Nie("Nie widzę telewizora. Włącz go pilotem ten jeden raz i kliknij znowu. Laptop musi być w tym samym Wi-Fi."); return; }
          if (w.Count(x => x.Samsung) != 1 && w.Length > 1) { doStrony(new D { { "t", "lista" }, { "l", w.Select(x => (object)new D { { "id", x.Id }, { "nazwa", x.Nazwa }, { "model", x.Model } }).ToArray() } }); Nie(null); return; }
          t = w[0];
        }
        lock (klucz) moj = t;
        if (zgubiony != null) {   // połączenie było, telewizor zniknął (np. wyłączony pilotem): obudź go i wróć na Muzykę
          if (!t.Cast) zgubiony.Przywolaj();
          bool jest = Wlacz(t);
          if (jest && st != zgubiony) { Polacz(t, null); return; }   // w międzyczasie uznał, że to koniec: zaczynamy od nowa
          if (jest) { if (zgubiony.Laczy) chce = Czas.Ms + 40000; zgubiony.Przywolaj(); } else { Info("Telewizor się nie włączył. Włącz go pilotem i kliknij znowu.", true); Rada(t); }
          lock (klucz) laczy = false; return;
        }
        if (!Wlacz(t)) { Nie("Telewizor się nie włączył. Włącz go pilotem i kliknij znowu."); Rada(t); return; }
        if (!t.Cast && Brak(t)) { Zapisz(); Nie(null); ThreadPool.QueueUserWorkItem(x => Zainstaluj(t)); return; }
        Info("Łączę z: " + t.Nazwa);
        Polacz(t, null);
      } catch (Exception e) { log("łączenie: " + e); Nie("Nie udało się połączyć z telewizorem."); }
      finally { klika = false; }
    }) { IsBackground = true, Name = "wybierz" + nr }.Start();
  }
  void Nie(string powod) { lock (klucz) laczy = false; if (powod != null) Info(powod, true); doStrony(new D { { "t", "anulowano" } }); }

  /// <summary>Telewizor nie zareagował na budzenie: strona pokazuje, co w nim włączyć.</summary>
  void Rada(Tv t) { if (t.Samsung) doStrony(new D { { "t", "instrukcja" }, { "krok", "budzenie" }, { "nazwa", t.Nazwa }, { "ip", MojAdres(t.Ip) }, { "txt", t.Ip + ", " + string.Join(", ", t.Mac) } }); }

  /// <summary>Budzi telewizor, jeśli śpi. true: można się łączyć.</summary>
  bool Wlacz(Tv t) {
    long start = Czas.Ms; bool powiedziane = false; int nr = 0;
    while (Czas.Ms - start < 50000) {
      D o = Samsung.Opis(t.Ip, 1500); string stan = Samsung.Stan(o); bool cast = t.Cast ? Port(t.Ip, t.Port, 1500) : o != null;
      if (nr == 0 || stan != "") log("telewizor " + t.Ip + ": stan „" + stan + "”, " + (t.Cast ? "Google Cast " : "") + (cast ? "odpowiada" : "milczy"));
      if (o != null) Uzupelnij(t, o);
      if (cast && stan != "standby") { if (powiedziane) { Zapisz(); Thread.Sleep(1500); } return true; }
      if (cast && Czas.Ms - start > (t.Cast ? 12000 : 6000)) return true;   // czuwa, ale słucha: obudzi go samo uruchomienie odtwarzacza
      if (!powiedziane) { powiedziane = true; Info("Włączam telewizor…"); }
      Samsung.Obudz(t.Mac, t.Ip);
      if (++nr % 5 == 0) { Tv z = PoszukajMojego(t.Id, 2000); if (z != null && z.Ip != t.Ip) { t.Ip = z.Ip; t.Port = z.Port; } }   // mógł dostać nowy adres
      Thread.Sleep(1200);
    }
    return false;
  }

  // ---------------------------------------------------------------- pierwszy raz: wgranie aplikacji na telewizor
  public static string AdresPaczki = "https://muzyka.fbcontrol.pl/tv/samsung/Muzyka.wgt";
  /// <summary>Tuż po włączeniu telewizor potrafi mówić „nie ma takiej aplikacji”, choć ona jest (29.12.2026: nowy laptop niepotrzebnie kazał wpisywać adres).
  /// Wierzymy mu dopiero, gdy powtarza to dłużej; telewizorowi z biblioteki, który Muzykę już miał, najdłużej.</summary>
  bool Brak(Tv t, int najdluzej = 60000) {
    if (Aplikacja.Jest(t.Ip) != false) return false;
    bool mial; lock (klucz) mial = znane.Any(x => x.Id == t.Id || x.Mac.Intersect(t.Mac).Any());
    log("telewizor mówi, że nie ma Muzyki; pytam dalej"); Info("Czekam, aż telewizor się uruchomi…");
    for (long start = Czas.Ms; Czas.Ms - start < Math.Min(najdluzej, mial ? 60000 : 15000); ) { Thread.Sleep(2000); if (Aplikacja.Jest(t.Ip) == true) { log("jednak jest"); return false; } }
    return Aplikacja.Jest(t.Ip) == false;
  }
  void Zainstaluj(Tv t) {
    if (czeka) return; czeka = true;
    try {
      string mojIp = MojAdres(t.Ip); bool mowione = false; long start = Czas.Ms;
      while (Czas.Ms - start < 30 * 60000L) {   // czekamy, aż telewizor po włączeniu trybu dewelopera uruchomi się ponownie, i kończymy sami
        D d = Js.Ob(Samsung.Opis(t.Ip, 2000), "device");
        if (d != null && Aplikacja.Jest(t.Ip) == true) break;
        string adr = d == null || Js.Te(d, "developerMode") != "1" ? "" : Js.Te(d, "developerIP");   // tryb dewelopera włączony dla innego komputera: najpierw zmiana adresu
        if (d != null && Js.Te(d, "developerMode") == "1" && (adr == "" || adr == mojIp || mojIp == "") && Port(t.Ip, Wgrywanie.Port, 2000)) {
          Info("Wgrywam Muzykę na telewizor…");
          byte[] p; using (var w = new WebClient()) p = w.DownloadData(AdresPaczki + "?t=" + DateTime.UtcNow.Ticks);
          string zle = Wgrywanie.Wgraj(t.Ip, p, log);
          if (zle != "") { doStrony(new D { { "t", "instrukcja" }, { "krok", "blad" }, { "ip", mojIp }, { "jest", adr }, { "txt", zle } }); Info("Telewizor nie przyjął aplikacji.", true); return; }
          Info("Gotowe. Muzyka jest na telewizorze."); break;
        }
        if (!mowione) { mowione = true; log("aplikacji nie ma na telewizorze, mój adres " + mojIp); doStrony(instrukcja = new D { { "t", "instrukcja" }, { "krok", "tryb" }, { "ip", mojIp }, { "jest", adr }, { "nazwa", t.Nazwa } }); }
        Thread.Sleep(3000);
      }
      if (Aplikacja.Jest(t.Ip) != true) return;
      doStrony(new D { { "t", "instrukcja" }, { "krok", "gotowe" } });
      if (st == null) Polacz(t, null);
    } catch (Exception e) { log("instalacja: " + e); Info("Nie udało się wgrać aplikacji: " + e.GetBaseException().Message, true); }
    finally { czeka = false; instrukcja = null; }
  }

  // ---------------------------------------------------------------- połączenie
  void Polacz(Tv t, string dolacz) {
    IPolaczenie stary = st;
    var w = new Wyj { T = this, Tv = t, Powrot = dolacz != null }; if (t.Cast) w.S = new Sterownik(t.Nazwa, w); else w.S = new Samsungowy(t.Nazwa, w);
    lock (klucz) { wyj = w; st = w.S; laczy = true; }
    if (stary != null) stary.Porzuc();
    log("łączę: " + t + (dolacz != null ? " (powrót)" : ""));
    if (t.Cast) ((Sterownik)w.S).Start(t.Ip, t.Port, dolacz, MaxSzukania); else ((Samsungowy)w.S).Start(t.Ip, dolacz == null, MaxSzukania);
  }
  sealed class Wyj : Sterownik.IWyjscie {
    public Telewizor T; public Tv Tv; public IPolaczenie S; public bool Powrot; string zapisana; long zapisano;
    bool Moje { get { return T.wyj == this; } }
    public void DoStrony(D o) {
      if (!Moje) return;
      if (Js.Te(o, "t") == "stan" && o.ContainsKey("mac")) foreach (object x in Js.Tab(o, "mac")) {   // sama aplikacja na telewizorze podaje adresy obu kart: po kablu śpi z inną niż w swoim opisie
        string m = Convert.ToString(x).ToLowerInvariant(); if (Samsung.Pobudka(m) != null && !Tv.Mac.Contains(m)) { Tv.Mac = Tv.Mac.Concat(new[] { m }).ToList(); zapisana = null; T.log("adres do budzenia: " + m); }
      }
      T.doStrony(o);
    }
    public void Zmiana() {
      if (!Moje || !S.Polaczono) return;
      T.laczy = Powrot = false;
      if (!S.Laczy) T.chce = 0;
      if (S.Sesja == zapisana && Czas.Ms - zapisano < 60000) return;
      if (S.Sesja != zapisana) T.log("połączono: " + Tv.Nazwa);
      zapisana = S.Sesja; zapisano = Czas.Ms;
      lock (T.klucz) { T.sesja = zapisana; Tv.Ip = S.Ip; Tv.Port = S.Port; T.moj = Tv; }
      ThreadPool.QueueUserWorkItem(x => T.Zapisz());
    }
    public void Koniec(bool przezNas, string powod) {
      if (!Moje) return;
      T.log("koniec: " + powod);
      bool powrot = Powrot, bylo = zapisana != null, znowu = !przezNas && Czas.Ms < T.chce; T.chce = 0;
      lock (T.klucz) { T.st = null; T.wyj = null; T.laczy = false; if (powod != "zgubiony") T.sesja = null; }
      T.Zapisz();
      if (powod == "brak aplikacji") {
        ThreadPool.QueueUserWorkItem(x => { if (T.Brak(Tv, 5000)) { T.Nie(null); T.Zainstaluj(Tv); } else T.Nie("Telewizor nie uruchomił Muzyki. Kliknij jeszcze raz."); }); return;
      }
      if (znowu) { T.Polacz(Tv, null); return; }   // kliknięto „telewizor”, a on po włączeniu ma już zamknięty odtwarzacz: uruchom go od nowa
      if (!bylo && !powrot && !przezNas) T.Nie("Telewizor " + powod + ". Kliknij jeszcze raz."); else T.doStrony(new D { { "t", "anulowano" } });
    }
    public Tv NowyAdres() { return T.PoszukajMojego(Tv.Id, 2500); }
    public void Log(string s) { T.log(s); }
    public void Info(string s) { if (Moje) T.Info(s); }
  }
}
