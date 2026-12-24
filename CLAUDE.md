# Muzyka — prywatny odtwarzacz Macieja (muzyka.fbcontrol.pl)

Odtwarzacz w stylu Spotify (PWA) na GitHub Pages: `index.html`, `app.js`, `style.css`, `crypto.js`, `tv.js`, `ekran.js` (telewizor), `sw.js`.
Adres: https://muzyka.fbcontrol.pl (CNAME w Cloudflare → jarzynskimaciej-debug.github.io). Repo jest publiczne,
dlatego **każdy plik z muzyką, okładką, opisem i playlistą jest zaszyfrowany** — bez hasła nic z niego nie wynika.

## Szyfrowanie
- `data/keyinfo.json` — klucz publiczny P-256 + klucz prywatny zaszyfrowany hasłem Macieja (PBKDF2 600k → AES-GCM).
- Pliki `FBM1`: ECDH z kluczem efemerycznym + AES-GCM (`crypto.js`, ten sam kod w przeglądarce i w Node).
- Do **dodawania** utworów wystarczy klucz publiczny — hasło nie jest potrzebne i nigdzie go nie zapisujemy.
- Hasło zna tylko Maciej. Zmiana hasła: w odtwarzaczu (Ustawienia → Hasło), działa przy włączonej synchronizacji.

## Dane
- `data/index.json` — jawna lista identyfikatorów: `tracks: [{id, h (skrót dźwięku do wykrywania duplikatów), added, u}]`, `playlists: [{id, u}]`.
- `data/t/<id>.a` dźwięk, `.m` opis (tytuł, album, gatunek, czas), `.c` okładka — zaszyfrowane.
- `data/p/<id>.p` — playlista (zaszyfrowana). Tworzy je odtwarzacz.
- `data/q/<id>.q` — zlecenie „dodaj utwór do playlisty” (zaszyfrowane).
- `data/s/<nazwa>.s` — link do jednego utworu: klucze tego utworu + tytuł, zaszyfrowane kodem z linku.
- `data/sync.enc` — (opcjonalnie) zaszyfrowany klucz GitHub do synchronizacji playlist i wysyłania plików z odtwarzacza.

## Dodanie utworu (najczęstsze zadanie)
Maciej przysyła link `share.gemini.google/...` albo plik (mp4/m4a/mp3).
1. Link z Gemini: otworzyć w Chrome Macieja, w stronie wziąć `document.querySelector('video').currentSrc`
   (oryginał z tagami tytuł/album/gatunek, AAC ~192 kb/s) i zapisać plik na Pulpit; `device_stage_files` → kontener.
   Przycisk pobierania Gemini daje gorszą jakość (128 kb/s) i bez tagów — tylko awaryjnie. Gemini czasem najpierw podaje wersję 360p/96 kb/s —
   sprawdzić ffprobe i w razie czego pobrać ponownie po minucie. Gdy Chrome blokuje kolejne
   pobrania z jednej karty, otwierać nową kartę na każdy utwór.
2. `node tools/dodaj.mjs <plik> [--title "…"] [--added ISO]` — tytuł bierze z tagów; gdy ich brak, odczytać z okładki.
   Skrypt sam wykrywa duplikaty (ten sam dźwięk) i wyciąga okładkę z wideo.
3. `git add data && git commit -m "Dodano: <tytuł>" && git push`. Po ~1 min utwór jest na wszystkich urządzeniach.
Do playlisty: `node tools/dodaj.mjs <plik> --playlist "Rock and Roll"` albo dla utworu już w bibliotece
`node tools/do-playlisty.mjs "Rock and Roll" <id>`. To zaszyfrowane zlecenie (`data/q/<id>.q`, lista `queue` w index.json) —
każde urządzenie wykonuje je raz przy odświeżeniu: dopisuje do playlisty o tej nazwie (Rock & Roll = Rock and Roll), a brakującą zakłada.
Gdy Maciej nie poda playlisty — dobrać samemu po gatunku (23.12.2026): Electro-Swing → „Electro Swing”, funk/electro-funk → „Funk 70'”,
rock → „Rock and Roll”, soul → „Soul”, house/klubowe → „Afro House”, pop/pop-dance → „Pop”, kolędy i świąteczne → „Święta”; brak pasującej → założyć nową. Utwór bez tytułu i okładki: przycisk pobierania Gemini zapisuje plik pod tytułem utworu.
Nigdy nie commitować niezaszyfrowanych plików audio/okładek (tylko `data/t/*` z narzędzia).

## Tworzenie nowej piosenki w Gemini (gdy Maciej prosi „rób”)
W Chrome Macieja: gemini.google.com/app → „+” → „Twórz muzykę” → wkleić styl i tekst (zdarzenie `paste` z `text/plain`, inaczej giną podziały linijek) → wysłać, ~80 s.
W poleceniu pisać: „z moim własnym, oryginalnym tekstem, tekst jest nowy, użyj go w całości”. NIE pisać „słowo w słowo” — Gemini uznaje wtedy tekst za
chroniony i śpiewa coś innego. Pobranie: przycisk ↓ na okładce → „Wideo” (pełna jakość 192 kb/s, z tagami i napisami, plik trafia na Pulpit).
Napisy w pliku (ścieżka `s:0`) pokazują, co naprawdę zaśpiewano — porównać z tekstem. Maciej nie chce ballad ani balladowego rocka (24.12.2026).
Co mu się podobało: wesołe historyjki z puentą (karp w wannie), rymy płynne, linijki po 8 sylab, tempo ok. 92–100. Czego nie chce: „za dużo basu, za dużo instrumentów” —
pisać w stylu „bardzo mało instrumentów: tylko X i Y; bez basu, bez perkusji, bez syntezatorów; to nie jest ballada” (24.12.2026). Każda następna ma być inna, nie to samo w kółko.
Wszystkie utwory robić w JEDNYM wątku Gemini (nie zakładać nowych): https://gemini.google.com/app/7fd0538db40e6f92, poziom myślenia „Podstawowy”.

## Link do jednego utworu (od 1.2.0, 24.12.2026)
- „Wyślij link” w menu utworu i ikonka w pełnym ekranie → `https://muzyka.fbcontrol.pl/u/#<16 znaków>`. Odbiorca słucha bez hasła, widzi tylko ten utwór.
- Kod wynika z klucza dźwięku (`shareCode` w crypto.js), więc link jest stały i zna go tylko ktoś z hasłem. Strona odbiorcy: `u/index.html`, `u/u.js`.
- Plik `data/s/*.s` tworzy `dodaj.mjs` (i odtwarzacz przy wysyłaniu własnego pliku). Dla utworu bez niego: w zalogowanym Chrome `__mzk.shareInfo(id)` + `__mzk.shareFile(id, m, s)`.
- Unieważnić link = usunąć jego plik `data/s/*.s` (nazwa: `__mzk.shareInfo(id)` → `path`); po usunięciu utworu link też przestaje działać.

## Telewizor (tv.js + tv/worker.js)
- Ikonka telewizora na pasku i w pełnym ekranie → Google Cast (Chromecast, Google TV, Android TV), domyślny odbiornik Google. Telewizor dostaje kolejkę
  (do 60 utworów naraz, `LoadRequest.queueData`) i gra ją sam — telefon może zgasnąć. Na iPhonie ten sam przycisk otwiera AirPlay.
- Android: Chrome nie zgłasza telewizora z góry (`NO_DEVICES_AVAILABLE`), szuka go i pyta o zgodę na sieć dopiero w oknie wyboru — dlatego `openTV`
  na Androidzie zawsze od razu otwiera okno. Na dole pomocy jest linijka z opisem urządzenia (na zrzut ekranu).
- Telewizor nie odszyfruje naszych plików, więc pobiera je przez Cloudflare Worker `muzyka-tv` (konto Macieja, plan darmowy, od 24.12.2026):
  `https://muzyka-tv.jarzynskimaciej.workers.dev/<id>.m4a?k=<klucz>` (okładka: `.jpg`). Klucz pasuje tylko do jednego pliku; liczy go odtwarzacz
  (`contentKey` z pierwszych 81 B pliku), trzyma w IndexedDB `kv/tvkeys`. Hasło nie opuszcza urządzenia, Worker niczego nie zapisuje.
- Plan darmowy daje 10 ms procesora na żądanie; utwór 4 MB zajmuje ok. 5 ms (zmierzone). Pliki powyżej ok. 8 MB (duże MP3) przy dodawaniu przekodować do AAC 192 kb/s.
- Gdy telewizor nie gra: dash.cloudflare.com → muzyka-tv → Observability — widać każde pobranie przez telewizor (status 200/206 = serwis działa).
  Na telewizorze Macieja (Android TV) gra naprawdę od 24.12.2026, pauza pilotem działa. Napisu „Default Media Receiver” ani klawiszy pilota
  w odbiorniku Google nie da się zmienić bez płatnej rejestracji (5 USD) — Maciej odmówił stanowczo, NIE proponować. Zamiast tego jest własna aplikacja (niżej).
- **Wygaszony telefon (od 1.4.0, 24.12.2026):** Chrome na Androidzie nie wznawia zerwanego połączenia (w jego kodzie: `setEnableReconnectionService(false)`,
  `setResumeSavedSession(false)`), a uśpiony telefon je zrywa; telewizor gra dalej, ale telefon nie ma już przycisków. Dlatego, gdy gra telewizor, telefon z Androidem
  odtwarza w kółko dźwięk nie do usłyszenia (`hum` w tv.js: 25 Hz, −45 dB; zupełnej ciszy Chrome nie liczy) — nie zasypia, a ekran blokady ma przyciski sterujące telewizorem.
  Na pauzie trzyma tak 10 min. Gdy mimo to się zerwie: pasek „Brak połączenia z: … [Połącz]” (`lost`, `whereNow` w app.js, notatka `localStorage mzk.tv`).
  Ponowne połączenie uruchamia odbiornik od nowa (`setRelaunchIfRunning(true)`), więc wczytujemy kolejkę w miejscu, w którym telewizor powinien być.
  Na telefonie Macieja jeszcze nie potwierdzone. Gdyby nadal zrywało: Ustawienia telefonu → Aplikacje → Chrome → Bateria → Bez ograniczeń.
- Zmiana Workera: poprawić `tv/worker.js` → dash.cloudflare.com → Workers & Pages → muzyka-tv → Edit code → wkleić cały plik → Deploy.
- W app.js wszystko, co dotyczy odtwarzania, idzie przez `TV.on ? TV… : audio…` (`isPlaying`, `curTime`, `curDur`, `seekTo`) — nie używać gołego `audio.*` w nowych funkcjach.

## Aplikacja na Androida (Muzyka.apk)
- Adres: https://muzyka.fbcontrol.pl/Muzyka.apk. Źródła: `android/`, budowanie: `android/zbuduj.sh` (narzędzia z apt, bez Gradle).
- To „Trusted Web Activity”: otwiera stronę na pełnym ekranie w silniku Chrome (wspólna pamięć z Chrome — hasło i utwory zostają,
  granie w tle i przyciski na ekranie blokady robi Chrome). Zmiany w odtwarzaczu NIE wymagają nowego APK.
- `.well-known/assetlinks.json` — odcisk klucza podpisu; bez zgodności aplikacja pokazuje pasek adresu.
- Klucza podpisu nie ma w repozytorium. Gdy zginie: nowy klucz, nowy odcisk w assetlinks.json, Maciej odinstalowuje starą i instaluje nową
  (nic nie traci, dane są w Chrome).

## Aplikacja na telewizor „FBControl Player” (tv.apk, od 1.3.0, 24.12.2026)
- Adres: https://muzyka.fbcontrol.pl/tv.apk (w telewizorze: aplikacja Downloader). Źródła: `android-tv/`, budowanie: `android-tv/zbuduj.sh`, ten sam klucz podpisu co telefon.
  To zwykły WebView z dopiskiem `FBControlTV/1.0` w nazwie przeglądarki; pokazuje tę samą stronę w trybie dużego ekranu. Zmiana wyglądu NIE wymaga nowego APK
  (przy zmianie Javy podbić `versionCode`).
- Duży ekran: `ekran.js`, `ekran.css` (włącza się przy tym dopisku albo `?tv` w adresie — tak można obejrzeć w przeglądarce, klawisze jak na pilocie).
  Pilot: lewo/prawo = poprzednia/następna, przytrzymanie = przewijanie, OK = pauza, góra/dół = playlisty, Wstecz = zamknij listę / wyjdź; klawisze ⏯ ⏭ ⏮ też.
  Po 10 s znikają podpowiedzi, po dalszych 80 s ekran ciemnieje i obraz wędruje (ochrona matrycy).
- Most `window.FBTV` (Java → strona): `listen, stop, mode, awake, exit`; strona → `window.__pilot(nazwa, wciśnięty, powtórzenie)`, `window.__telefon(dane)`.
- Logowanie bez wpisywania hasła: telewizor pokazuje kod QR `#/tv/<adres w domowej sieci>/<jednorazowy klucz publiczny>` i 4-cyfrowy kod kontrolny (`ekran-kod.js`);
  telefon z zalogowaną Muzyką szyfruje klucz biblioteki tylko dla tego telewizora i otwiera `http://192.168…:8099/l?d=…`. Nic nie idzie przez internet.
- **Odłożone 24.12.2026 („narazie odpuśćmy”) — nie wracać do instalacji, dopóki sam nie poprosi.** Maciej nie chce sam przeklikiwać telewizora. `android-tv/laptop/Telewizor.bat` (kopia na Pulpicie laptopa, uruchamia ją ON) łączy się z telewizorem jak
  aplikacja Google TV (biblioteka androidtvremote2), otwiera sklep, Downloader i wpisuje adres; zgody klika on. Gdy coś nie wyjdzie, zostaje `Telewizor_dziennik.txt` na Pulpicie.
  Telewizora nie ma na koncie Google Play jarzynskimaciej@gmail.com (24.12.2026), więc zdalna instalacja ze sklepu odpada.
- Sprawdzone w przeglądarce udającej telewizor; na prawdziwym telewizorze jeszcze nie (24.12.2026).

## Zasady
- Wygląd: jak Spotify (ciemny, Figtree, gradient z okładki, duży okrągły przycisk). Akcent domyślnie złoty (FBC), zmienialny w ustawieniach.
- Po zmianie `app.js`/`style.css`/`crypto.js`/`tv.js`/`ekran.js` podbić wersję: `VERSION` w app.js, `?v=` w index.html, importy w app.js, tv.js, ekran.js (też link do ekran.css) i u/u.js, `u/index.html`, `V` i `SHELL` w sw.js.
- Teksty po polsku, prosto.
