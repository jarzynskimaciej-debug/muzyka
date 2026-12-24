#!/bin/bash
# Buduje Muzyka.apk: apt-get install aapt aidl apksigner zipalign libandroid-23-java dalvik-exchange
# Użycie: KLUCZ=/ścieżka/klucz.jks HASLO=... ./zbuduj.sh   (klucz NIGDY do repozytorium)
set -e
cd "$(dirname "$0")"; B=$(mktemp -d); J=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p $B/gen $B/cls
printf "parcelable android.content.ComponentName;\nparcelable android.os.Bundle;\nparcelable android.net.Uri;\n" > $B/fw.aidl
for f in ICustomTabsCallback ICustomTabsService IPostMessageService; do aidl -Isrc -p$B/fw.aidl -o$B/gen src/android/support/customtabs/$f.aidl; done
aapt package -f -m -J $B/gen -M AndroidManifest.xml -S res -I $J -F $B/a.apk
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $J -classpath $J -d $B/cls $(find src $B/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$B/classes.dex $B/cls
# foregroundServiceType (0x01010599) w miejsce maxSdkVersion (0x01010271) — w tablicy numerów atrybutów manifestu; przy okazji dokładamy kod
python3 - $B <<'PY'
import struct, sys, zipfile
b = sys.argv[1]
def manifest(d):
    d = bytearray(d); p = 8; ile = 0
    while p < len(d):
        typ, _, dl = struct.unpack_from('<HHI', d, p)
        if typ == 0x0180:
            for q in range(p + 8, p + dl, 4):
                if struct.unpack_from('<I', d, q)[0] == 0x01010271: struct.pack_into('<I', d, q, 0x01010599); ile += 1
        p += dl
    assert ile == 1, ile
    return bytes(d)
with zipfile.ZipFile(b + '/a.apk') as a, zipfile.ZipFile(b + '/c.apk', 'w') as c:
    for i in a.infolist():
        d = a.read(i); d = manifest(d) if i.filename == 'AndroidManifest.xml' else d
        c.writestr(zipfile.ZipInfo(i.filename, (2020, 1, 1, 0, 0, 0)), d, i.compress_type)
    c.writestr(zipfile.ZipInfo('classes.dex', (2020, 1, 1, 0, 0, 0)), open(b + '/classes.dex', 'rb').read(), zipfile.ZIP_DEFLATED)
PY
zipalign -f -p 4 $B/c.apk $B/b.apk
apksigner sign --ks "$KLUCZ" --ks-pass env:HASLO --key-pass env:HASLO --out ../Muzyka.apk $B/b.apk
rm -f ../Muzyka.apk.idsig; ls -l ../Muzyka.apk
