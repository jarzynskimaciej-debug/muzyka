#!/bin/bash
# Buduje Muzyka.exe (Windows 10/11, 64 bity) na Linuksie: apt-get install mono-devel binutils-mingw-w64-x86-64; python3-pil
# Biblioteki WebView2 (Microsoft, dołączane do programu) bierze z paczki pywebview w PyPI, bo nuget.org bywa zablokowany.
set -euo pipefail
cd "$(dirname "$0")"; B=$(mktemp -d); trap 'rm -rf $B' EXIT
pip download -q --no-deps --only-binary=:all: -d $B pywebview==${PYWEBVIEW:-6.2.1}
unzip -oqj $B/pywebview*.whl 'webview/lib/Microsoft.Web.WebView2.*.dll' -d $B
unzip -oqj $B/pywebview*.whl 'webview/lib/runtimes/win-x64/native/WebView2Loader.dll' -d $B
python3 - $B <<'P'
import sys
from PIL import Image
im=Image.open('../icons/icon-512.png').convert('RGBA')
im.save(sys.argv[1]+'/m.ico',sizes=[(n,n) for n in (16,20,24,32,40,48,64,128,256)])
P
cp Muzyka.manifest $B/; cp Muzyka.rc $B/; (cd $B && x86_64-w64-mingw32-windres --preprocessor=gcc --preprocessor-arg=-E --preprocessor-arg=-xc-header --preprocessor-arg=-DRC_INVOKED -c 65001 -O res -i Muzyka.rc -o m.res)
# -sdk: definicje bibliotek dokładnie jak w Windows; bez tego mono podsuwa metody, których w .NET Framework nie ma (28.12.2026: String.Split)
mcs -sdk:4.7.2-api -nologo -optimize+ -target:winexe -platform:x64 -win32res:$B/m.res -out:../Muzyka.exe \
  -r:System.Windows.Forms -r:System.Drawing -r:System.Web.Extensions -r:$B/Microsoft.Web.WebView2.Core.dll -r:$B/Microsoft.Web.WebView2.WinForms.dll \
  -resource:$B/Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll \
  -resource:$B/Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll \
  -resource:$B/WebView2Loader.dll,WebView2Loader.dll Muzyka.cs Instalacja.cs Aktualizacja.cs Telewizor.cs TelewizorSamsung.cs
ls -l ../Muzyka.exe
# Opis wydania dla samodzielnych aktualizacji (Aktualizacja.cs), podpisany kluczem spoza repozytorium
PODPIS=${PODPIS:-/home/claude/klucz/aktualizacja.pem}
if [ -e "$PODPIS" ]; then
  W=$(grep -oP 'AssemblyVersion\("\K[0-9.]+' Muzyka.cs); H=$(sha256sum ../Muzyka.exe | cut -d' ' -f1)
  S=$(printf 'Muzyka|%s|%s' "$W" "$H" | openssl dgst -sha256 -sign "$PODPIS" | base64 -w0)
  printf '{"wersja":"%s","sha256":"%s","podpis":"%s"}\n' "$W" "$H" "$S" > ../program.json; echo "program.json: $W"
else echo "BRAK KLUCZA $PODPIS: program.json bez zmian, komputery same się nie zaktualizują"; fi
