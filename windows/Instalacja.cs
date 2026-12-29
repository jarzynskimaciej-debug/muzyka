// Instalacja (29.12.2026, „daj opcję, bym pobrał muzykę na nowego lapka”): ten sam plik Muzyka.exe, uruchomiony np. z Pobranych, pokazuje okienko
// z jednym przyciskiem. Kopiuje się do folderu programów użytkownika (bez praw administratora), robi skrót na Pulpicie i w menu Start i startuje stamtąd.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

static class Instalacja {
  public static readonly string Dom = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Muzyka");
  public static readonly string Cel = Path.Combine(Dom, "Muzyka.exe");
  const string Wpis = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\FBControl.Muzyka";
  static string Pulpit { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Muzyka.lnk"); } }
  static string Menu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Muzyka.lnk"); } }

  public static Version Wersja(string f) { try { return new Version(FileVersionInfo.GetVersionInfo(f).FileVersion); } catch { return new Version(0, 0); } }

  /// <summary>true = program ma działać dalej w tym miejscu, false = zakończyć (uruchomiony jest już ten zainstalowany albo ktoś zamknął okienko).</summary>
  public static bool Przed(string exe, string[] a) {
    string co = a.Length > 0 ? a[0] : "";
    if (co == "odinstaluj") { Usun(); return false; }
    if (co == "zwin" || string.Equals(Path.GetFullPath(exe), Path.GetFullPath(Cel), StringComparison.OrdinalIgnoreCase)) return true;
    bool jest = File.Exists(Cel);
    if (jest && Wersja(Cel) >= Wersja(exe)) { Uruchom(); return false; }   // ta wersja jest już zainstalowana
    if (co == "instaluj") { Zainstaluj(exe); return false; }
    using (var o = new OknoInstalacji(jest)) {
      DialogResult w = o.ShowDialog();
      if (w == DialogResult.Ignore) return true;
      if (w != DialogResult.OK) return false;
    }
    try { Zainstaluj(exe); return false; }
    catch (Exception e) {
      Program.Dziennik("instalacja: " + e);
      MessageBox.Show("Nie udało się zainstalować Muzyki:\n" + e.Message + "\n\nUruchomię ją bez instalacji.", "Muzyka", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      return true;
    }
  }

  static void Zainstaluj(string exe) {
    Directory.CreateDirectory(Dom);
    byte[] b = File.ReadAllBytes(exe);
    string w = Wersja(exe).ToString(); Podmien(b, w);
    string blad = Skrot(Pulpit) + Skrot(Menu);
    try {
      using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Wpis)) {
        k.SetValue("DisplayName", "Muzyka"); k.SetValue("Publisher", "FB Control"); k.SetValue("DisplayVersion", w); k.SetValue("DisplayIcon", Cel); k.SetValue("InstallLocation", Dom);
        k.SetValue("UninstallString", "\"" + Cel + "\" odinstaluj"); k.SetValue("EstimatedSize", b.Length / 1024, RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
      }
    } catch (Exception e) { blad += " rejestr: " + e.Message; }
    Program.Dziennik("zainstalowano " + w + " z " + exe + (blad == "" ? "" : " (uwagi:" + blad + ")"));
    Uruchom();
  }

  /// <summary>Wstawia nowy plik programu. Działającego nie da się nadpisać, ale można go przemianować; stary program sam uruchomi się wtedy od nowa.</summary>
  public static void Podmien(byte[] b, string wersja) {
    string nowy = Path.Combine(Dom, "nowa.tmp"); File.WriteAllBytes(nowy, b);
    if (File.Exists(Cel)) File.Move(Cel, Path.Combine(Dom, "Muzyka-" + DateTime.Now.Ticks + ".exe"));
    File.Move(nowy, Cel);
    try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Wpis, true)) if (k != null) k.SetValue("DisplayVersion", wersja); } catch { }
  }

  static void Uruchom() { Process.Start(new ProcessStartInfo(Cel) { UseShellExecute = false, WorkingDirectory = Dom }); }

  static void Usun() {
    if (MessageBox.Show("Usunąć program Muzyka z tego komputera?\n\nPiosenki i playlisty zostają w odtwarzaczu na muzyka.fbcontrol.pl.", "Muzyka", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
    foreach (Process p in Process.GetProcessesByName("Muzyka")) try { if (p.Id != Process.GetCurrentProcess().Id && string.Equals(p.MainModule.FileName, Cel, StringComparison.OrdinalIgnoreCase)) { p.CloseMainWindow(); p.WaitForExit(5000); } } catch { }
    foreach (string f in new[] { Pulpit, Menu }) try { File.Delete(f); } catch { }
    try { Registry.CurrentUser.DeleteSubKeyTree(Wpis, false); } catch { }
    try { Directory.Delete(Program.Katalog, true); } catch { }
    try { File.Move(Cel, Path.Combine(Path.GetTempPath(), "Muzyka-usunieta-" + DateTime.Now.Ticks + ".exe")); foreach (string f in Directory.GetFiles(Dom)) try { File.Delete(f); } catch { } Directory.Delete(Dom); } catch { }
    MessageBox.Show("Muzyka została usunięta.", "Muzyka", MessageBoxButtons.OK, MessageBoxIcon.Information);
  }

  // ---------------------------------------------------------------- skrót z identyfikatorem okna (dzięki niemu przypięta ikonka i okno to na pasku jedno)
  static string Skrot(string lnk) {
    object o = null;
    try {
      o = new CShellLink(); var s = (IShellLinkW)o;
      s.SetPath(Cel); s.SetWorkingDirectory(Dom); s.SetIconLocation(Cel, 0); s.SetDescription("Muzyka – FB Control");
      try {
        var k = new PKey { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = 5 }; var v = new PVar { t = 31, p = Marshal.StringToCoTaskMemUni("FBControl.Muzyka") };
        var m = (IPropertyStore)o; m.SetValue(ref k, ref v); m.Commit(); Marshal.FreeCoTaskMem(v.p);
      } catch (Exception e) { Program.Dziennik("skrót bez identyfikatora: " + e.Message); }
      ((IPersistFile)o).Save(lnk, true); return "";
    } catch (Exception e) { return " skrót " + Path.GetFileName(Path.GetDirectoryName(lnk)) + ": " + e.Message; }
    finally { if (o != null) try { Marshal.ReleaseComObject(o); } catch { } }
  }

  [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class CShellLink { }
  [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PKey { public Guid f; public uint id; }
  [StructLayout(LayoutKind.Sequential)] struct PVar { public ushort t, a, b, c; public IntPtr p, q; }
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
  interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder f, int n, IntPtr d, uint fl); void GetIDList(out IntPtr p); void SetIDList(IntPtr p);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetHotkey(out short k); void SetHotkey(short k); void GetShowCmd(out int c); void SetShowCmd(int c);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr h, uint f); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
  }
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("0000010b-0000-0000-C000-000000000046")]
  interface IPersistFile { void GetClassID(out Guid g); [PreserveSig] int IsDirty(); void Load([MarshalAs(UnmanagedType.LPWStr)] string f, uint m); void Save([MarshalAs(UnmanagedType.LPWStr)] string f, [MarshalAs(UnmanagedType.Bool)] bool r); void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string f); void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string f); }
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
  interface IPropertyStore { void GetCount(out uint n); void GetAt(uint i, out PKey k); void GetValue(ref PKey k, out PVar v); void SetValue(ref PKey k, ref PVar v); void Commit(); }
}

class OknoInstalacji : Form {
  static readonly Color Tlo = Color.FromArgb(18, 18, 18), Zloto = Color.FromArgb(220, 183, 102), Jasny = Color.White, Szary = Color.FromArgb(179, 179, 179);
  readonly float k;
  readonly Bitmap logo;
  public OknoInstalacji(bool nowsza) {
    using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
    Text = "Muzyka"; AutoScaleMode = AutoScaleMode.None; FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = MinimizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Tlo; ClientSize = new Size(S(400), S(372)); ShowInTaskbar = true;
    try { Icon = Icon.ExtractAssociatedIcon(Program.Exe); using (var i = new Icon(Icon, 256, 256)) logo = i.ToBitmap(); } catch { }
    try { using (var i = Duza()) if (i != null) logo = i.ToBitmap(); } catch { }
    Controls.Add(Napis("Muzyka", 24, FontStyle.Bold, Jasny, 146, 44));
    Controls.Add(Napis(nowsza ? "Jest nowsza wersja programu.\nHasło i pobrane piosenki zostają." : "Program ze skrótem na Pulpicie i w menu Start.\nPiosenki pobiorą się same po wpisaniu hasła.", 10.5f, FontStyle.Regular, Szary, 194, 50));
    var b = new Guzik { Text = nowsza ? "Zaktualizuj" : "Zainstaluj", Bounds = new Rectangle(S(90), S(258), S(220), S(48)), Font = new Font("Segoe UI", 12 * 1f, FontStyle.Bold), Kolor = Zloto, DialogResult = DialogResult.OK };
    var l = new LinkLabel { Text = "Tylko uruchom, bez instalacji", LinkColor = Szary, ActiveLinkColor = Jasny, LinkBehavior = LinkBehavior.HoverUnderline, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 9.5f), Bounds = new Rectangle(0, S(320), S(400), S(26)), BackColor = Tlo };
    l.LinkClicked += (s, e) => { DialogResult = DialogResult.Ignore; Close(); };
    Controls.Add(b); Controls.Add(l); AcceptButton = b; ActiveControl = b;
  }
  int S(double x) { return (int)Math.Round(x * k); }
  Label Napis(string t, float r, FontStyle f, Color c, int y, int h) { return new Label { Text = t, Font = new Font("Segoe UI", r, f), ForeColor = c, BackColor = Tlo, TextAlign = ContentAlignment.MiddleCenter, Bounds = new Rectangle(0, S(y), S(400), S(h)), UseMnemonic = false }; }
  static Icon Duza() { IntPtr h; uint id; if (PrivateExtractIcons(Program.Exe, 0, 256, 256, out h, out id, 1, 0) < 1 || h == IntPtr.Zero) return null; return Icon.FromHandle(h); }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint PrivateExtractIcons(string f, int i, int cx, int cy, out IntPtr h, out uint id, uint n, uint fl);
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); int v = 1; try { Win.DwmSetWindowAttribute(Handle, 20, ref v, 4); } catch { } }
  protected override void OnPaint(PaintEventArgs e) { base.OnPaint(e); if (logo == null) return; e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic; var r = new Rectangle(S(150), S(36), S(100), S(100)); int d = S(46);
    using (var t = new Bitmap(r.Width, r.Height)) using (var p = new GraphicsPath()) {   // rogi wygładzone, bo z ikony ginie przezroczystość
      using (Graphics g = Graphics.FromImage(t)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(logo, new Rectangle(0, 0, r.Width, r.Height)); }
      p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d - 1, r.Y, d, d, 270, 90); p.AddArc(r.Right - d - 1, r.Bottom - d - 1, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d - 1, d, d, 90, 90); p.CloseFigure();
      e.Graphics.SmoothingMode = SmoothingMode.AntiAlias; using (var b = new TextureBrush(t)) { b.TranslateTransform(r.X, r.Y); e.Graphics.FillPath(b, p); }
    }
  }
}

class Guzik : Button {   // okrągły złoty przycisk, jak w odtwarzaczu
  public Color Kolor; bool nad;
  public Guzik() { SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; Cursor = Cursors.Hand; }
  protected override void OnMouseEnter(EventArgs e) { nad = true; Invalidate(); base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { nad = false; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics; g.Clear(Parent.BackColor); g.SmoothingMode = SmoothingMode.AntiAlias; int r = Height - 1;
    using (var p = new GraphicsPath()) { p.AddArc(0, 0, r, r, 90, 180); p.AddArc(Width - r - 1, 0, r, r, 270, 180); p.CloseFigure(); using (var b = new SolidBrush(nad ? ControlPaint.Light(Kolor, .25f) : Kolor)) g.FillPath(b, p); }
    TextRenderer.DrawText(g, Text, Font, ClientRectangle, Color.FromArgb(18, 18, 18), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
  }
}
