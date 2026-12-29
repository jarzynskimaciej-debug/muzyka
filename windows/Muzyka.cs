// Muzyka na Windows: okno z odtwarzaczem (muzyka.fbcontrol.pl w silniku WebView2, który jest w Windows 11)
// i przyciski poprzedni / stop-play / następny na podglądzie, który wysuwa się po najechaniu myszką na pasku zadań.
// Takie przyciski może dać tylko program, do którego należy okno — dlatego nie wystarczyło okno Chrome.
// Rozmowa ze stroną: strona → „stan [gra] [jest]”, „chrome” i „tv {…}”; program → „prev”, „toggle”, „next” i „tv {…}” (PROG w app.js).
// Telewizor: Telewizor.cs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Muzyka")]
[assembly: AssemblyProduct("Muzyka")]
[assembly: AssemblyCompany("FB Control")]
[assembly: AssemblyVersion("1.5.2.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]

static class Program {
  public const string Strona = "https://muzyka.fbcontrol.pl/";
  public static readonly string Katalog = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FBControl Muzyka");
  public static readonly uint Pokaz = Win.RegisterWindowMessage("FBControl.Muzyka.Pokaz");

  public static readonly string Exe = Application.ExecutablePath;
  public static bool OdNowa, Zwiniete;   // wgrano nowszy plik programu: uruchom się od nowa i zostaw okno tak, jak było

  [STAThread]
  static void Main(string[] a) {
    bool pierwszy; Zwiniete = a.Length > 0 && a[0] == "zwin";
    Win.SetCurrentProcessExplicitAppUserModelID("FBControl.Muzyka");
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    if (!Instalacja.Przed(Exe, a)) return;
    using (var m = new Mutex(true, "FBControl.Muzyka", out pierwszy)) {
      if (!pierwszy) {   // drugi raz kliknięty skrót: pokaż okno, które już jest
        Win.AllowSetForegroundWindow(-1);
        Win.PostMessage((IntPtr)0xffff, Pokaz, IntPtr.Zero, IntPtr.Zero);
        return;
      }
      Directory.CreateDirectory(Katalog);
      Application.ThreadException += (s, e) => Dziennik("błąd: " + e.Exception);
      try { Silnik(); Start(); }
      catch (Exception e) { Dziennik("start: " + e); MessageBox.Show("Muzyka nie ruszyła:\n" + e.Message, "Muzyka", MessageBoxButtons.OK, MessageBoxIcon.Error); }
      GC.KeepAlive(m);
      if (OdNowa) m.ReleaseMutex();
    }
    if (OdNowa) try { Process.Start(new ProcessStartInfo(Exe, Zwiniete ? "zwin" : "") { UseShellExecute = false }); } catch (Exception e) { Dziennik("od nowa: " + e.Message); }
  }

  // Osobno, żeby biblioteki okna były już rozpakowane, zanim program po nie sięgnie.
  [MethodImpl(MethodImplOptions.NoInlining)]
  static void Start() { Application.Run(new Okno()); }

  // Trzy biblioteki Microsoftu są w środku programu, dzięki temu jest to jeden plik.
  static void Silnik() {
    string kat = Path.Combine(Katalog, "silnik");
    Directory.CreateDirectory(kat);
    var ja = Assembly.GetExecutingAssembly();
    foreach (string n in ja.GetManifestResourceNames()) {
      if (!n.EndsWith(".dll")) continue;
      using (Stream s = ja.GetManifestResourceStream(n)) {
        string f = Path.Combine(kat, n);
        if (File.Exists(f) && new FileInfo(f).Length == s.Length) continue;
        using (FileStream o = File.Create(f)) s.CopyTo(o);
      }
    }
    AppDomain.CurrentDomain.AssemblyResolve += (o, e) => {
      string f = Path.Combine(kat, new AssemblyName(e.Name).Name + ".dll");
      return File.Exists(f) ? Assembly.LoadFrom(f) : null;
    };
  }

  // Dziennik leży obok zainstalowanego programu; gdy tam nie wolno pisać — w jego danych.
  static readonly string KatalogDziennika = Obok();
  static string Obok() {
    try { string k = Path.GetDirectoryName(Application.ExecutablePath); if (Path.GetFileName(k) != "Muzyka") { Directory.CreateDirectory(Katalog); return Katalog; } File.AppendAllText(Path.Combine(k, "dziennik.txt"), ""); return k; } catch { return Katalog; }
  }
  public static void Dziennik(string t) {
    lock (typeof(Program)) try {
      string f = Path.Combine(KatalogDziennika, "dziennik.txt");
      if (File.Exists(f) && new FileInfo(f).Length > 200000) File.Delete(f);
      File.AppendAllText(f, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + t + "\r\n");
    } catch { }
  }
}

class Okno : Form {
  const int PREV = 101, PLAY = 102, NEXT = 103;
  static readonly uint PrzyciskGotowy = Win.RegisterWindowMessage("TaskbarButtonCreated");
  readonly WebView2 web = new WebView2();
  readonly string plikOkna = Path.Combine(Program.Katalog, "okno.txt");
  Win.ITaskbarList3 pasek;
  Telewizor tv;
  bool sa, gra, jest;               // przyciski dodane / muzyka gra / jest co grać
  IntPtr iPrev, iPlay, iPause, iNext;
  bool jasny;                       // jasny pasek zadań = ciemne znaczki

  public Okno() {
    Text = "Muzyka";
    AutoScaleMode = AutoScaleMode.None;
    BackColor = Color.FromArgb(18, 18, 18);
    try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
    Miejsce();
    web.Dock = DockStyle.Fill;
    web.DefaultBackgroundColor = BackColor;
    Controls.Add(web);
    if (Program.Zwiniete) WindowState = FormWindowState.Minimized;
    Load += (s, e) => { Uruchom(); Wymiana(); Aktualizacja.Start(); };
    FormClosing += (s, e) => Zapamietaj();
    Activated += (s, e) => { if (web.CoreWebView2 != null) web.Focus(); };
  }

  // ---------------------------------------------------------------- nowsza wersja programu
  static readonly long wersja = Czasu(); long nowa; readonly System.Windows.Forms.Timer co = new System.Windows.Forms.Timer { Interval = 10000 };
  static long Czasu() { try { return File.GetLastWriteTimeUtc(Program.Exe).Ticks; } catch { return 0; } }
  /// <summary>Gdy ktoś podmienił Muzyka.exe, program sam uruchamia się od nowa: od razu, gdy gra telewizor (on gra dalej) albo jest cisza, a gdy gra laptop, dopiero po zatrzymaniu.</summary>
  void Wymiana() {
    co.Tick += (s, e) => {
      long t = Czasu(); try { if (t != wersja && new FileInfo(Program.Exe).Length < 500000) t = wersja; } catch { t = wersja; }
      if (t == wersja || t <= 504911232000000000L || t != nowa) { nowa = t; return; }   // drugi raz to samo = plik jest już cały
      if (gra && (tv == null || !tv.NaTv)) return;
      co.Stop(); Program.Dziennik("nowa wersja programu: uruchamiam się od nowa"); Program.Zwiniete = WindowState == FormWindowState.Minimized; Program.OdNowa = true; Close();
    };
    co.Start();
  }

  // ---------------------------------------------------------------- strona
  async void Uruchom() {
    try {
      CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(Program.Katalog, "silnik"));
      // play z podglądu to nie kliknięcie w stronę, więc granie bez kliknięcia musi być dozwolone; muzyka i tytuł mają działać też w zwiniętym oknie
      var opt = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows", "pl");
      var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Katalog, "Dane"), opt);
      await web.EnsureCoreWebView2Async(env);
      Program.Dziennik("silnik " + env.BrowserVersionString);
      var c = web.CoreWebView2;
      c.Settings.AreDevToolsEnabled = false;
      c.Settings.IsStatusBarEnabled = false;
      c.Settings.IsPasswordAutosaveEnabled = false;
      c.Settings.IsGeneralAutofillEnabled = false;
      c.DocumentTitleChanged += (s, e) => { string t = c.DocumentTitle; Text = string.IsNullOrWhiteSpace(t) || t.StartsWith("http") ? "Muzyka" : t; };
      c.NavigationStarting += (s, e) => { if (!Nasza(e.Uri)) { e.Cancel = true; Zewnatrz(e.Uri); } };
      c.NewWindowRequested += (s, e) => { e.Handled = true; Zewnatrz(e.Uri); };
      c.NavigationCompleted += (s, e) => { if (!e.IsSuccess) Program.Dziennik("strona: " + e.WebErrorStatus); };
      c.WebMessageReceived += (s, e) => { if (!Nasza(e.Source)) return; try { OdStrony(e.TryGetWebMessageAsString()); } catch (Exception x) { Program.Dziennik("wiadomość: " + x.Message); } };
      c.ProcessFailed += (s, e) => { Program.Dziennik("silnik stanął: " + e.ProcessFailedKind); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) c.Reload(); };
      tv = new Telewizor(Path.Combine(Program.Katalog, "telewizor.json"), o => { string j = "tv " + Js.Pisz(o); try { BeginInvoke((Action)(() => DoStrony(j))); } catch { } }, Program.Dziennik);
      Telewizor.Wersja = Assembly.GetExecutingAssembly().GetName().Version.ToString();
      tv.Start();
      c.Navigate(Program.Strona);
    }
    catch (WebView2RuntimeNotFoundException) {
      MessageBox.Show("Brakuje składnika Microsoft WebView2 (w Windows 11 jest od razu). Otworzę stronę, z której można go pobrać.", "Muzyka");
      Zewnatrz("https://developer.microsoft.com/microsoft-edge/webview2/");
      Close();
    }
    catch (Exception e) {
      Program.Dziennik("silnik: " + e);
      MessageBox.Show("Nie udało się otworzyć odtwarzacza:\n" + e.Message, "Muzyka", MessageBoxButtons.OK, MessageBoxIcon.Error);
      Close();
    }
  }
  static bool Nasza(string u) { return u != null && (u.StartsWith(Program.Strona) || u.StartsWith("blob:" + Program.Strona) || u == "about:blank"); }
  static void Zewnatrz(string u) {
    Uri x;
    if (!Uri.TryCreate(u, UriKind.Absolute, out x) || (x.Scheme != "https" && x.Scheme != "http" && x.Scheme != "mailto")) return;
    try { Process.Start(new ProcessStartInfo(x.AbsoluteUri) { UseShellExecute = true }); } catch (Exception e) { Program.Dziennik("link: " + e.Message); }
  }
  void OdStrony(string t) {
    if (t == "chrome") {   // na telewizor umie grać tylko Chrome
      try { Process.Start(new ProcessStartInfo("chrome.exe", "--app=" + Program.Strona + "?okno") { UseShellExecute = true }); } catch { Zewnatrz(Program.Strona); }
      return;
    }
    if (t != null && t.StartsWith("tv ")) { tv.OdStrony(t.Substring(3)); return; }
    if (t == null || !t.StartsWith("stan")) return;
    gra = t.Contains("gra"); jest = t.Contains("jest");
    Przyciski();
  }
  void DoStrony(string t) { try { if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(t); } catch (Exception e) { Program.Dziennik("przycisk: " + e.Message); } }

  // ---------------------------------------------------------------- przyciski na podglądzie
  void Przyciski() {
    if (pasek == null) return;
    bool j = Jasny();
    if (iPrev == IntPtr.Zero || j != jasny) {
      jasny = j;
      foreach (IntPtr i in new[] { iPrev, iPlay, iPause, iNext }) if (i != IntPtr.Zero) Win.DestroyIcon(i);
      int n = Win.GetSystemMetrics(49);   // SM_CXSMICON, zależnie od powiększenia ekranu
      using (var w = new SolidBrush(j ? Color.FromArgb(28, 28, 28) : Color.White)) { iPrev = Znak(n, 0, w); iPlay = Znak(n, 1, w); iPause = Znak(n, 2, w); iNext = Znak(n, 3, w); }
    }
    var b = new[] { Guzik(PREV, iPrev, "Poprzednia", jest), Guzik(PLAY, gra ? iPause : iPlay, gra ? "Stop" : "Play", true), Guzik(NEXT, iNext, "Następna", jest) };
    int hr = sa ? pasek.ThumbBarUpdateButtons(Handle, 3, b) : pasek.ThumbBarAddButtons(Handle, 3, b);
    if (hr != 0) Program.Dziennik("przyciski: 0x" + hr.ToString("x")); else if (!sa) { sa = true; Program.Dziennik("przyciski na podglądzie dodane"); }
  }
  static Win.THUMBBUTTON Guzik(uint id, IntPtr ikona, string opis, bool wlaczony) {
    return new Win.THUMBBUTTON { dwMask = 2 | 4 | 8, iId = id, hIcon = ikona, szTip = opis, dwFlags = wlaczony ? 0u : 1u };
  }
  static bool Jasny() {
    object v = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "SystemUsesLightTheme", 0);
    return v is int && (int)v == 1;
  }
  static IntPtr Znak(int n, int co, Brush w) {
    using (var bmp = new Bitmap(n, n, System.Drawing.Imaging.PixelFormat.Format32bppArgb)) {
      using (Graphics g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.ScaleTransform(n / 16f, n / 16f);
        if (co == 0) { g.FillRectangle(w, 2.5f, 3, 2, 10); g.FillPolygon(w, new[] { new PointF(13.5f, 3), new PointF(13.5f, 13), new PointF(5, 8) }); }
        if (co == 1) g.FillPolygon(w, new[] { new PointF(4, 2), new PointF(4, 14), new PointF(14, 8) });
        if (co == 2) { g.FillRectangle(w, 3.5f, 2.5f, 3, 11); g.FillRectangle(w, 9.5f, 2.5f, 3, 11); }
        if (co == 3) { g.FillPolygon(w, new[] { new PointF(2.5f, 3), new PointF(2.5f, 13), new PointF(11, 8) }); g.FillRectangle(w, 11.5f, 3, 2, 10); }
      }
      return bmp.GetHicon();
    }
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    int tak = 1, tlo = 0x121212;
    Win.DwmSetWindowAttribute(Handle, 20, ref tak, 4);   // ciemny pasek tytułu
    Win.DwmSetWindowAttribute(Handle, 35, ref tlo, 4);   // i w kolorze odtwarzacza (Windows 11)
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == PrzyciskGotowy) {   // także po ponownym uruchomieniu paska przez Windows
      try { if (pasek == null) { pasek = (Win.ITaskbarList3)new Win.TaskbarList(); pasek.HrInit(); } sa = false; Przyciski(); }
      catch (Exception e) { pasek = null; Program.Dziennik("pasek: " + e.Message); }
    }
    else if (m.Msg == 0x1A && sa) Przyciski();   // WM_SETTINGCHANGE: zmiana jasny / ciemny w ustawieniach Windows
    else if (m.Msg == Program.Pokaz) { if (WindowState == FormWindowState.Minimized) Win.ShowWindow(Handle, 9); Activate(); Win.SetForegroundWindow(Handle); return; }
    else if (m.Msg == 0x111 && ((m.WParam.ToInt64() >> 16) & 0xffff) == 0x1800) {   // WM_COMMAND, THBN_CLICKED
      int id = (int)(m.WParam.ToInt64() & 0xffff);
      if (id == PREV) DoStrony("prev"); else if (id == PLAY) DoStrony("toggle"); else if (id == NEXT) DoStrony("next");
      return;
    }
    else if (m.Msg == 0x2E0) {   // WM_DPICHANGED: okno przeciągnięte na ekran o innym powiększeniu
      var r = (Win.RECT)Marshal.PtrToStructure(m.LParam, typeof(Win.RECT));
      Win.SetWindowPos(Handle, IntPtr.Zero, r.l, r.t, r.r - r.l, r.b - r.t, 0x14);
      return;
    }
    base.WndProc(ref m);
  }

  // ---------------------------------------------------------------- wielkość i miejsce okna
  void Miejsce() {
    float k = 1; using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
    MinimumSize = new Size((int)(360 * k), (int)(480 * k));
    Rectangle e = Screen.PrimaryScreen.WorkingArea;
    Size = new Size(Math.Min((int)(1200 * k), e.Width), Math.Min((int)(800 * k), e.Height));
    StartPosition = FormStartPosition.CenterScreen;
    try {
      string[] p = File.ReadAllText(plikOkna).Split(' ');
      var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
      foreach (Screen s in Screen.AllScreens) {
        Rectangle w = Rectangle.Intersect(s.WorkingArea, r);
        if (w.Width < 200 || w.Height < 200) continue;
        StartPosition = FormStartPosition.Manual; Bounds = r;
        if (p[4] == "1") WindowState = FormWindowState.Maximized;
        break;
      }
    } catch { }
  }
  void Zapamietaj() {
    Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
    try { File.WriteAllText(plikOkna, r.X + " " + r.Y + " " + r.Width + " " + r.Height + " " + (WindowState == FormWindowState.Maximized ? 1 : 0)); } catch { }
  }
}

static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct THUMBBUTTON {
    public uint dwMask, iId, iBitmap; public IntPtr hIcon;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szTip;
    public uint dwFlags;
  }
  [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090"), ClassInterface(ClassInterfaceType.None)] public class TaskbarList { }
  [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ITaskbarList3 {
    void HrInit(); void AddTab(IntPtr h); void DeleteTab(IntPtr h); void ActivateTab(IntPtr h); void SetActiveAlt(IntPtr h);
    void MarkFullscreenWindow(IntPtr h, [MarshalAs(UnmanagedType.Bool)] bool f);
    void SetProgressValue(IntPtr h, ulong a, ulong b); void SetProgressState(IntPtr h, int f);
    void RegisterTab(IntPtr t, IntPtr h); void UnregisterTab(IntPtr t); void SetTabOrder(IntPtr t, IntPtr b); void SetTabActive(IntPtr t, IntPtr h, uint r);
    [PreserveSig] int ThumbBarAddButtons(IntPtr h, uint n, [MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] THUMBBUTTON[] b);
    [PreserveSig] int ThumbBarUpdateButtons(IntPtr h, uint n, [MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] THUMBBUTTON[] b);
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessage(string s);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
}
