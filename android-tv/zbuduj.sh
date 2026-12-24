#!/bin/bash
# Buduje tv.apk (FBControl Player na Android TV). Narzędzia jak w ../android/zbuduj.sh.
# Użycie: KLUCZ=/ścieżka/klucz.jks HASLO=... ./zbuduj.sh   (klucz NIGDY do repozytorium)
set -e
cd "$(dirname "$0")"; B=$(mktemp -d); J=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p $B/gen $B/cls
aapt package -f -m -J $B/gen -M AndroidManifest.xml -S res -I $J -F $B/a.apk
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $J -classpath $J -d $B/cls $(find src $B/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=$B/classes.dex $B/cls
(cd $B && aapt add a.apk classes.dex >/dev/null)
zipalign -f -p 4 $B/a.apk $B/b.apk
apksigner sign --ks "$KLUCZ" --ks-pass env:HASLO --key-pass env:HASLO --out ../tv.apk $B/b.apk
rm -f ../tv.apk.idsig; ls -l ../tv.apk
