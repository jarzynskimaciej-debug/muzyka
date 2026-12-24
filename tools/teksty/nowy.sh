#!/bin/bash
# Tekst i film na telewizor dla jednego nowego utworu (po dodaniu go przez tools/dodaj.mjs).
#   ./nowy.sh <id> <plik.mp4> "<tytuł>" "<album>"        śpiewany: tekst bierze z napisów w pliku; bez napisów → sam obraz z okładką
# Tekst bez napisów w pliku: zapisać wiersze w $T/txt/<id>.txt (jeden wiersz = jeden wers) i uruchomić ponownie.
# Praca w $T (modele ok. 2 GB, pobierane raz), niczego jawnego nie zapisuje w repozytorium.
set -euo pipefail
T=/home/claude/work/teksty; R=/home/claude/muzyka; ID=$1; F=$2; TY=$3; AL=${4:-}
mkdir -p $T/modele $T/wav $T/glos $T/txt $T/wideo/ok $T/wideo/v; cd $T
for f in $R/tools/teksty/*.py; do cp "$f" $T/; done; cp $R/tools/teksty/vit*.c $T/; cp $R/tools/teksty/{uklad.html,klatki.c} $T/wideo/
B=https://github.com/k2-fsa/sherpa-onnx/releases/download
for m in asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8 asr-models/sherpa-onnx-nemo-fast-conformer-ctc-be-de-en-es-fr-hr-it-pl-ru-uk-20k asr-models/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12 source-separation-models/sherpa-onnx-spleeter-2stems-int8; do
  [ -d modele/$(basename $m) ] || curl -sL $B/$m.tar.bz2 | tar xj -C modele; done
python3 -c 'import sherpa_onnx,onnxruntime,soundfile' 2>/dev/null || pip install --break-system-packages -q sherpa-onnx onnxruntime soundfile
[ -f vit.so ] || gcc -O3 -march=native -ffast-math -shared -fPIC -o vit.so vit.c
[ -x wideo/klatki ] || gcc -O3 -march=native -ffast-math -o wideo/klatki wideo/klatki.c -lm
python3 - "$ID" "$F" "$TY" "$AL" <<'P'
import json,sys,os
i,f,t,a=sys.argv[1:]
for p,k in (('mapa.json',f),('tytuly.json',[t,a])):
    d=json.load(open(p)) if os.path.exists(p) else {}; d[i]=k; json.dump(d,open(p,'w'),ensure_ascii=False,indent=1)
P
rm -f wideo/v/$ID.gotowe
python3 linie.py $ID                       # wiersze z napisów (albo z txt/<id>.txt)
if python3 -c "import json,sys; sys.exit('$ID' not in json.load(open('linie.json')))"; then
  python3 glos.py; python3 kotwice_asr.py; python3 lp.py; python3 gotowe.py -v $ID; python3 przeglad.py $ID
  (cd $R && node tools/tekst.mjs $ID $T/l3/$ID.json)
fi
# czcionki i style bierze ze strony na localhost:8765 (katalog $R)
curl -sf http://localhost:8765/style.css >/dev/null || { (cd $R && nohup python3 -m http.server 8765 >/dev/null 2>&1 &) ; sleep 1; }
STRONA=$R python3 filmy.py && python3 wydaj.py
echo "Sprawdzić wiersze ze znakiem „?”, poprawki czasu: RECZNE w gotowe.py. Potem: git add data && git commit && git push."
