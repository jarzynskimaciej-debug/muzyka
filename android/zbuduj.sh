#!/bin/bash
# Buduje Muzyka.apk: apt-get install aapt aidl apksigner zipalign libandroid-23-java dalvik-exchange
# Użycie: KLUCZ=/ścieżka/klucz.jks HASLO=... ./zbuduj.sh   (klucz NIGDY do repozytorium)
set -e
cd "$(dirname "$0")"; B=$(mktemp -d); J=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p $B/gen $B/cls
printf "parcelable android.content.ComponentName;\nparcelable android.os.Bundle;\nparcelable android.net.Uri;\n" > $B/fw.aidl
for f in ICustomTabsCallback ICustomTabsService; do aidl -Isrc -p$B/fw.aidl -o$B/gen src/android/support/customtabs/$f.aidl; done
aapt package -f -m -J $B/gen -M AndroidManifest.xml -S res -I $J -F $B/a.apk
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $J -classpath $J -d $B/cls $(find src $B/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$B/classes.dex $B/cls
(cd $B && aapt add a.apk classes.dex >/dev/null)
zipalign -f -p 4 $B/a.apk $B/b.apk
apksigner sign --ks "$KLUCZ" --ks-pass env:HASLO --key-pass env:HASLO --out ../Muzyka.apk $B/b.apk
rm -f ../Muzyka.apk.idsig; ls -l ../Muzyka.apk
