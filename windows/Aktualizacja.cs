// Program sam pobiera swoje nowsze wersje (29.12.2026). Opis wydania (program.json) jest podpisany kluczem, którego nie ma na serwerze ani w repozytorium:
// gdyby ktoś podmienił pliki na stronie, bez tego podpisu program ich nie przyjmie. Podpis i program.json robi zbuduj.sh.
using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using D = System.Collections.Generic.Dictionary<string, object>;

static class Aktualizacja {
  public static string Skad = "https://muzyka.fbcontrol.pl/";
  const string Klucz = "x4U3zRx4AJ9CF+usDMIFOcd5iuJ1HAO+R4c/PD8jVrhv+Zw+OT5e/PA00a7nsOkPxzdgIkqwJQ4C/Mo0fCNtEpfLP0faJdzMwpl6FjAdEamfYdaWmDkK6yUT0Q/j62O0QSFR5JJbBlLqTX3NJV1g+Ht8yApKO2yRBsnkDy1WbjOOPW9ECNCS4ND5lk8p7ffNwr3AlpcCiZphjPtaziKFTUbmOETCHUDgQTnW2wjveQJhhcZF9QAd5D6tugVRiQrWlL4qQSEidhzplv+dTwFDpvjjcCwCoGdggWEpky/0LRhgrk/RW461WX64aniDFwLxWmNT2E8eT8X1IOXhTUiI2PrFsr+6udOODWc9Y1ve0yUrK+V6I+gkY8hI+dXj962JUlOGKtN2789LoY/2eSOGkug1touyPFcsbw4sdYZ+aduEQ20TqwOlPEBTD/IPNA6N7ZEsYrzVi4Z80E/azsHLBT1nlwugrtz/jRDMXxw/euhK4fozMrVOo8oTNnvjwlAN";
  static Timer zegar; static int trwa; static Version mam;   // mam = wersja już wstawiona w tym uruchomieniu (o plik pod własną nazwą nie ma co pytać, system podaje dane działającego)

  public static void Start() {
    if (!string.Equals(Path.GetFullPath(Program.Exe), Path.GetFullPath(Instalacja.Cel), StringComparison.OrdinalIgnoreCase)) return;   // tylko zainstalowany program
    try { foreach (string f in Directory.GetFiles(Instalacja.Dom, "Muzyka-*.exe")) try { File.Delete(f); } catch { } } catch { }
    zegar = new Timer(x => Sprawdz(), null, 15000, 2 * 3600000);
  }
  static void Sprawdz() {
    if (Interlocked.Exchange(ref trwa, 1) == 1) return;
    try {
      Version ja = Instalacja.Wersja(Program.Exe);
      D o = Js.Czytaj(Encoding.UTF8.GetString(Pobierz("program.json?t=" + DateTime.UtcNow.Ticks))); if (o == null) return;
      string w = Js.Te(o, "wersja"), h = Js.Te(o, "sha256").ToLowerInvariant();
      if (new Version(w) <= ja || (mam != null && new Version(w) <= mam)) return;
      if (!Podpis("Muzyka|" + w + "|" + h, Js.Te(o, "podpis"))) { Program.Dziennik("aktualizacja " + w + ": zły podpis, nie biorę"); return; }
      byte[] b = Pobierz("Muzyka.exe?w=" + w + "&t=" + DateTime.UtcNow.Ticks); string jest; using (var s = SHA256.Create()) jest = string.Concat(s.ComputeHash(b).Select(x => x.ToString("x2")));
      if (jest != h) { Program.Dziennik("aktualizacja " + w + ": plik się nie zgadza, spróbuję później"); return; }
      Instalacja.Podmien(b, w); mam = new Version(w); Program.Dziennik("pobrano nową wersję " + w);   // resztę robi Okno.Wymiana: uruchamia program od nowa, gdy nie przerwie to muzyki
    } catch (Exception e) { Program.Dziennik("aktualizacja: " + e.GetBaseException().Message); }
    finally { Interlocked.Exchange(ref trwa, 0); }
  }
  static byte[] Pobierz(string co) {
    var r = (HttpWebRequest)WebRequest.Create(Skad + co); r.Timeout = 20000; r.ReadWriteTimeout = 60000; r.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
    using (WebResponse o = r.GetResponse()) using (Stream s = o.GetResponseStream()) using (var m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
  }
  public static bool Podpis(string tekst, string podpis) {
    try {
      using (var r = new RSACryptoServiceProvider()) {
        r.PersistKeyInCsp = false; r.ImportParameters(new RSAParameters { Modulus = Convert.FromBase64String(Klucz), Exponent = new byte[] { 1, 0, 1 } });
        return r.VerifyData(Encoding.UTF8.GetBytes(tekst), Convert.FromBase64String(podpis), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
      }
    } catch { return false; }
  }
}
