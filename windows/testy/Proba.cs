// Sterowanie z testu (mono na Linuksie): wiersze JSON ze strony na wejściu, wiadomości dla strony i dziennik na wyjściu.
using System; using D = System.Collections.Generic.Dictionary<string, object>;
static class Proba {
  static void Pisz(D d) { lock (typeof(Proba)) { Console.WriteLine(Js.Pisz(d)); Console.Out.Flush(); } }
  static void Main(string[] a) {
    Console.OutputEncoding = Console.InputEncoding = new System.Text.UTF8Encoding(false);
    Szukaj.Test = true; Szukaj.PortMdns = int.Parse(a[1]); Szukaj.PortSsdp = int.Parse(a[2]); Samsung.Port = int.Parse(a[3]); Samsung.PortPobudki = int.Parse(a[4]);
    if (a.Length > 6) { Wgrywanie.Port = int.Parse(a[5]); Telewizor.AdresPaczki = a[6]; }
    var t = new Telewizor(a[0], o => Pisz(new D { { "strona", o } }), s => Pisz(new D { { "log", s } })); t.Start();
    string l; while ((l = Console.ReadLine()) != null) t.OdStrony(l);
    Environment.Exit(0);
  }
}
