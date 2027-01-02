# Muzyka — prywatny odtwarzacz Macieja (muzyka.fbcontrol.pl)

Odtwarzacz w stylu Spotify (PWA) na GitHub Pages: `index.html`, `app.js`, `style.css`, `crypto.js`, `tv.js`, `most.js` (telewizor), `teksty.js` (teksty piosenek),
`razem.js` (wspólne słuchanie), `zdalnie.js` (moje inne urządzenia), `ekran.js` (duży ekran), `sw.js`.
Adres: https://muzyka.fbcontrol.pl (CNAME w Cloudflare → jarzynskimaciej-debug.github.io). Repo jest publiczne,
dlatego **każdy plik z muzyką, okładką, opisem i playlistą jest zaszyfrowany** — bez hasła nic z niego nie wynika.

## Szyfrowanie
- `data/keyinfo.json` — klucz publiczny P-256 + klucz prywatny zaszyfrowany hasłem Macieja (PBKDF2 600k → AES-GCM).
- Pliki `FBM1`: ECDH z kluczem efemerycznym + AES-GCM (`crypto.js`, ten sam kod w przeglądarce i w Node).
- Do **dodawania** utworów wystarczy klucz publiczny — hasło nie jest potrzebne i nigdzie go nie zapisujemy.
- Hasło zna tylko Maciej. Zmiana hasła: w odtwarzaczu (Ustawienia → Hasło), działa przy włączonej synchronizacji.

## Dane
- `data/index.json` — jawna lista identyfikatorów: `tracks: [{id, h (skrót dźwięku do wykrywania duplikatów), added, u}]`, `playlists: [{id, u}]`.
- **Kolumna „Narodziny” (1.7.6, 29.12.2026: „do każdego utworu dawaj kolumnę z datą i godziną utworzenia”, „podpisz kategorię »Narodziny«”)** — pole `p` w index.json. `dodaj.mjs` i odtwarzacz biorą je same z pliku: pliki z Gemini mają podpis C2PA ze znacznikiem czasu (`bornOf` w crypto.js); gdy podpisu brak, `--born ISO`. Widać ją na laptopie, w telefonie i na telewizorze (`po` w bibliotece). Listy są ułożone od najnowszego według tej daty. Dziesięć starszych plików (21–24.12) nie ma podpisu — tam jest czas utworzenia linku.
- `data/t/<id>.a` dźwięk, `.m` opis (tytuł, album, gatunek, czas), `.c` okładka — zaszyfrowane.
- `data/t/<id>.l` tekst z czasem słów, `data/t/<id>.v` obraz z tekstem na telewizor (w index.json pola `l` i `v` = wersje, brak pola = brak pliku).
- `data/p/<id>.p` — playlista (zaszyfrowana). Tworzy je odtwarzacz.
- `data/q/<id>.q` — zlecenie „dodaj utwór do playlisty” (zaszyfrowane).
- `data/s/<nazwa>.s` — link do jednego utworu: klucze tego utworu + tytuł, zaszyfrowane kodem z linku.
- `data/sync.enc` — (opcjonalnie) zaszyfrowany klucz GitHub do synchronizacji playlist i wysyłania plików z odtwarzacza.

- **Pierwsze wczytanie na nowym urządzeniu (1.8.7, 29.12.2026: „moja apka na win nie ma muzyki całej, czemu?”):** opisy, okładki i zlecenia idą po 8 naraz od najnowszych, lista dorysowuje się w trakcie, u góry „Wczytuję utwory: 52 z 119”. Wcześniej szło po jednym i przez pół minuty pisało „Biblioteka jest jeszcze pusta”. Sam dźwięk (ok. 490 MB) pobiera się potem w tle po 2. Pasek z postępem (1.8.8, „zrób pasek wgrywania, bym wiedział, co się dzieje”): `wgrStan`/`renderWgr` w app.js, na stronie głównej i z boku na laptopie; ile z ilu, MB, szacowany czas. Playlisty na nowym urządzeniu powstają tylko ze zleceń `data/q`; ułożone ręcznie przechodzą dopiero po włączeniu synchronizacji (29.12.2026 wyłączona).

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
4. Tekst i obraz na telewizor (od 1.6.0, zawsze przy nowym utworze): `tools/teksty/nowy.sh <id> <plik.mp4> "<tytuł>" "<album>"` (ok. 5 min), przejrzeć wiersze z „?”, potem commit i push.
Do playlisty: `node tools/dodaj.mjs <plik> --playlist "Rock and Roll"` albo dla utworu już w bibliotece
`node tools/do-playlisty.mjs "Rock and Roll" <id>`. To zaszyfrowane zlecenie (`data/q/<id>.q`, lista `queue` w index.json) —
każde urządzenie wykonuje je raz przy odświeżeniu: dopisuje do playlisty o tej nazwie (Rock & Roll = Rock and Roll), a brakującą zakłada.
Gdy Maciej nie poda playlisty — dobrać samemu po gatunku (23.12.2026): Electro-Swing → „Electro Swing”, funk/electro-funk → „Funk 70'”,
spokojne instrumentalne (gitara elektryczna, saksofon, ambient, do kolacji i kąpieli) → „Chill” (28.12.2026), rock → „Rock and Roll”, soul → „Soul”, house/klubowe → „Afro House”, pop/pop-dance → „Pop”, kolędy i świąteczne → „Święta”; brak pasującej → założyć nową. Utwór bez tytułu i okładki: przycisk pobierania Gemini zapisuje plik pod tytułem utworu.
Nigdy nie commitować niezaszyfrowanych plików audio/okładek (tylko `data/t/*` z narzędzia).

## Tworzenie nowej piosenki w Gemini (gdy Maciej prosi „rób”)
W Chrome Macieja: gemini.google.com/app → „+” → „Twórz muzykę” → wkleić styl i tekst (zdarzenie `paste` z `text/plain`, inaczej giną podziały linijek) → wysłać, ~80 s.
W poleceniu pisać: „z moim własnym, oryginalnym tekstem, tekst jest nowy, użyj go w całości”. NIE pisać „słowo w słowo” — Gemini uznaje wtedy tekst za
chroniony i śpiewa coś innego. Pobranie: przycisk ↓ na okładce → „Wideo” (pełna jakość 192 kb/s, z tagami i napisami, plik trafia na Pulpit).
Napisy w pliku (ścieżka `s:0`) pokazują, co naprawdę zaśpiewano — porównać z tekstem. Maciej nie chce ballad ani balladowego rocka (24.12.2026).
Co mu się podobało: wesołe historyjki z puentą (karp w wannie), rymy płynne, linijki po 8 sylab, tempo ok. 92–100. Czego nie chce: „za dużo basu, za dużo instrumentów” —
pisać w stylu „bardzo mało instrumentów: tylko X i Y; bez basu, bez perkusji, bez syntezatorów; to nie jest ballada” (24.12.2026). Każda następna ma być inna, nie to samo w kółko.
Wszystkie utwory robić w JEDNYM wątku Gemini (nie zakładać nowych): https://gemini.google.com/app/7fd0538db40e6f92, poziom myślenia „Podstawowy”.
Spokojna muzyka instrumentalna ma swój istniejący wątek „Nocny Duet Instrumentalny”: https://gemini.google.com/app/0b67f08275ac388a (model Neon, Standardowa, Instrumentalna). **NIGDY skrzypiec** („nigdy więcej skrzypiec w Gemini w moich playlistach”, 29.12.2026) — w każdym poleceniu pisać „żadnych skrzypiec ani innych smyczków” i po pobraniu sprawdzić. Maciej lubi czystą gitarę elektryczną
i saksofon, bez perkusji, i „Zmieniaj melodie, stanowcza prośba!” — w każdym poleceniu inne instrumenty prowadzące, metrum i opis melodii (28–29.12.2026). „Improwizuj trochę z linią melodyczną” (28.12.2026) — dopisywać, że melodia jest improwizowana, rozwija się i nie powtarza motywu.
Tonację Gemini ignoruje, prawie wszystko robi w Des-dur. Gitarę potrafi pominąć, gdy obok jest harfa — sprawdzać po pobraniu. Przed wysłaniem sprawdzić, czy model to nadal Neon „Podstawowy” (28.12.2026 w trakcie przeskoczył na Helium).
Kilka plików naraz: ↓ → „Wideo” musi być klikane myszą (kliknięcie ze skryptu Chrome blokuje po pierwszym pliku); otwierają się przy tym puste karty `blob:`, zamknąć je.

### Seria nowych utworów (od 29.12.2026)
- Zlecenia lecą same: karta gemini.google.com/sharing z `window.__C` otwiera okno wątku i wysyła po kolei polecenia z `localStorage.fbc50` (licznik `fbc50n`), przed każdym przeładowuje wątek, ok. 75 s na utwór. Na /sharing nie klikać „Usuń wszystkie linki”.
- Pobieranie: w karcie z wątkiem przewinąć na górę, aż wczytają się starsze utwory, wstrzyknąć przycisk `#fbcP` „POBIERZ” i klikać go prawdziwą myszą co 8 s; sam otwiera menu ↓ → „Wideo” przy następnym niepobranym utworze (`fbcPobrane`). Kolejność plików na Pulpicie = kolejność w `__plog`.
- 29.12.2026: nagrane 50, dodane 49 (34 „Romantyczne”, 15 „Swoboda”), „Waiting for Morning” odrzucony, bo Gemini dodał smyczki. Po ok. 50 utworach Gemini samo przełącza model na Helium; ręcznie da się wrócić na Neon. Oryginały: Dysk Google `_Muzyka/_Gemini_2026_Grudzien`.
- Obróbka: `/home/claude/work/fale`: `kolejka.txt` → `rozdziel.py` (w tle) → `nowe.py` (`przytnij.py` ścisza instrument gościnny do 30%, kontrola smyczków, biblioteka, playlista, fale, commit). Gemini nie trzyma się proporcji (33–74% saksofonu), więc przycinanie jest konieczne.

## Pobieranie aplikacji (pobierz.js + strona pobierz/, od 1.9.2, 29.12.2026)
- „W playerze niech będzie opcja ściągnięcia go dla wersji iPhone, Windows czy Android w każdej chwili albo puszczenie linku do pobrania”. Przycisk „Pobierz aplikację” u góry (w telefonie ikonka obok ustawień), w Ustawieniach i na ekranie logowania → arkusz `appSheet`: iPhone / Android / Windows, przy każdym „Pobierz” i „Wyślij link”, na dole kod QR i jeden link dla wszystkich.
- Strona do wysłania: https://muzyka.fbcontrol.pl/pobierz/ (sama rozpoznaje urządzenie; `#iphone`, `#android`, `#windows` = konkretna wersja; w Messengerze podpowiada otwarcie w Chrome). Instrukcje kroków są w jednym miejscu: `APKI` w pobierz.js. iPhone nie ma pliku: Safari → Do ekranu początkowego.

## Link do jednego utworu (od 1.2.0, 24.12.2026)
- „Wyślij link” w menu utworu i ikonka w pełnym ekranie → `https://muzyka.fbcontrol.pl/u/#<16 znaków>`. Odbiorca słucha bez hasła, widzi tylko ten utwór.
- Kod wynika z klucza dźwięku (`shareCode` w crypto.js), więc link jest stały i zna go tylko ktoś z hasłem. Strona odbiorcy: `u/index.html`, `u/u.js`.
- Plik `data/s/*.s` tworzy `dodaj.mjs` (i odtwarzacz przy wysyłaniu własnego pliku). Dla utworu bez niego: w zalogowanym Chrome `__mzk.shareInfo(id)` + `__mzk.shareFile(id, m, s)`.
- Unieważnić link = usunąć jego plik `data/s/*.s` (nazwa: `__mzk.shareInfo(id)` → `path`); po usunięciu utworu link też przestaje działać.

## Teksty piosenek (od 1.6.0, 24.12.2026)
- Maciej chciał „jak w Spotify, z podświetleniem aktualnych słów”, w telefonie i na telewizorze. Karta „Tekst” pod przyciskami pełnego ekranu, ikonka mikrofonu, cały ekran z przewijaniem;
  dotknięcie wiersza przewija piosenkę, ekran wtedy nie gaśnie. Dane: `{v:1, l:[[początek, koniec, [[p, k, "słowo"]…], 1 = drugi głos]…]}`.
- Skąd czas słów: napisy w pliku z Gemini dają tekst i zgrubny czas wierszy (środkowy wiersz okna = śpiewany teraz, bywa przesunięty nawet o 15 s). `tools/teksty/`: spleeter wydziela głos,
  Parakeet w 4 przejściach daje kotwice, dwa modele CTC (NeMo, Omnilingual) dopasowują słowa kratownicą Viterbiego. „?” przy wierszu = czas zgadywany z sylab, poprawki w `RECZNE` (gotowe.py).
  18 z 34 utworów ma tekst, reszta jest instrumentalna. Samych tekstów (jawnych) nie commitować.
- Telewizor: domyślny odbiornik Google nie pokaże własnej strony, więc dostaje film mp4 (1080p30, logo i „FBControl Player”, okładka, tekst). Obraz robi `wideo.py` + `klatki.c`, plik `.v` pakuje `tools/film.mjs`
  (sam obraz i nagłówek; dźwięk serwer dokłada z `.a`). Utwory bez tekstu mają obraz z okładką. Wyłącznik: arkusz telewizora → „Teksty na telewizorze”. Gdy telewizor nie wczyta filmu, gra sam dźwięk (`noFilm` w tv.js, `bezFilmu` w Sterownik.java).
- Miejsce: film to ok. 1–5 MB na utwór; repozytorium 24.12.2026: data ok. 230 MB (granica GitHub Pages to 1 GB).

## Fale muzyczne (od 1.8.0, 29.12.2026)
- **30.12.2026: „Zlikwiduj struny drżące, zostaw tylko złotą linię”** — strun gitary nie rysować. Została złota wstęga = główna melodia (gość: saksofon, głos; gdy milczy, prowadzi ją gitara). „Miejsce aktualnego dźwięku ma być na środku ekranu, a linia dźwięku uciekająca w lewo” — po prawej nic nie rysować. Dane gitary w plikach `.f` zostały, ale nic z nich nie korzysta.
- Dane liczone wcześniej, plik `data/t/<id>.f` (ok. 18 KB, zaszyfrowany; w index.json pole `f` = wersja), więc fale idą równo także wtedy, gdy gra telewizor. 20 klatek/s po 5 bajtów (opis w `tools/fale/analiza.py`).
- `tools/fale/rozdziel.py` (osobne środowisko /home/claude/work/fale/v: torch + audio-separator, model `17_HP-Wind_Inst-UVR.pth` z GitHuba TRvlvr/model_repo, bf16 na procesorze, ok. 75 s na utwór) rozdziela instrumenty dęte od reszty;
  dla piosenek z tekstem bierze się głos ze spleetera (`work/teksty/glos`). Potem `analiza.py <id>` i `node tools/fale.mjs <id>=<plik.f>`. `analiza.py` podaje `gosc` = jaką część utworu gra saksofon.
- **Telewizor rysuje inaczej (ekran 2.5, 29.12.2026: „zacina się na tv, laguje ta linia”).** Zmierzone: rysowanie całego paska dawało tam 20 klatek/s, a czas utworu z odtwarzacza skacze co ok. 120 ms. Dlatego `FalaTv` w fale.js maluje wstęgę raz, w kawałkach po 480 px, i przesuwa je animacją układu graficznego (`tas.animate`); czas wygładza `gladko()` w aplikacja.js. Teraz 50–53 klatki/s. Podgląd: `{t:'diag'}` → `fale.fps`, `spoz` (spóźnione klatki w 4 s), `skok`. Nie wracać do rysowania na płótnie co klatkę.
- Rysuje `fale.js` (jeden plik dla strony i telewizora, zwykły JS dla Chromium 69). Strona: `FL`, `falaKlatka` w app.js (pasek nad przyciskami, w pełnym ekranie pod okładką; Ustawienia → Fale muzyczne). Telewizor: `F` w aplikacja.js (własne AES, klucz `f` w bibliotece, pełne fale po zniknięciu przycisków, w nocy przygaszone; `{t:'fale', on}`).
- **Zasada składu (29.12.2026): „saksofon tylko jako 30% utworu, nie chcę ciągłości jednego instrumentu dodatkowego, tylko elektryczna gitara ma na to zgodę”** — w każdym poleceniu dla Gemini pisać te proporcje i sprawdzić `gosc` po nagraniu.

## Wspólne słuchanie w tym samym Wi-Fi (razem.js + Razem.java, od 1.6.0 / APK 2.2)
- „Osoby mające apk niech wykrywa innego użytkownika w Wi-Fi i daj możliwość połączenia”. Telefony ogłaszają się po UDP (grupa 239.255.71.77 i rozgłaszanie, port 47823) i łączą po TCP, bez internetu.
- Java tylko przenosi napisy; `razem.js` szyfruje je kluczem z biblioteki, więc widzą się i mogą dołączyć tylko osoby z tym samym hasłem, za zgodą gospodarza (raz na godzinę).
- Muzyka gra u gospodarza (telefon albo telewizor), gość steruje i dodaje piosenki. Dla app.js gość to „telewizor”: `TV` jest pośrednikiem (Proxy) do `CAST` albo `RZ`. „Graj też na moim telefonie” = `echo()`.
- Ikonka z dwiema osobami i pasek na stronie głównej są tylko w aplikacji. Imię: `S.settings.nick`.

## Co gra na innym urządzeniu (zdalnie.js + lacznik/worker.js, od 1.9.0, 29.12.2026)
- „Gdy odtwarzam na innym urządzeniu np. lapku i wchodzę od zera na apk w telefonie, to synchronizuj obecnie puszczaną muzykę, bym mógł ją zatrzymać”. Jak w Spotify: telefon pokazuje utwór z laptopa z podpisem „Gra na: Komputer”, przyciski działają tam; w drugą stronę tak samo. Ikonka obok przycisku play → zatrzymaj, przenieś muzykę tutaj, przenieś na telewizor, „To nie moje urządzenie”. Nowa piosenka: raz pytanie „Gdzie zagrać?”.
- Serwer: darmowy Cloudflare Worker `muzyka-lacznik` (Durable Object `Pokoj`, SQLite, nic nie zapisuje), `wss://muzyka-lacznik.jarzynskimaciej.workers.dev/p/<pokój>`. Pokój i szyfr wynikają z klucza biblioteki. Muzyka tędy nie idzie. `?`→`!` sprawdza łącze, `-` = ktoś się rozłączył.
- Zmiana serwera: edytor w panelu nie umie założyć Durable Object; kod wysyła się z zalogowanej karty dash.cloudflare.com: `PUT /api/v4/accounts/<konto>/workers/scripts/muzyka-lacznik` (multipart: `metadata` z `bindings` + `worker.js`, bez `migrations`, bo `v1` już jest). `lacznik/wrangler.toml` służy do prób na miejscu (`npx wrangler dev`).
- Dla app.js drugie urządzenie to „telewizor”: `TV` jest pośrednikiem do `CAST`, `RZ` albo `ZD`. Podpina się samo tylko wtedy, gdy tu nic nie gra i nie ma telewizora. Łączy się, gdy strona jest widoczna albo gra.
- To samo hasło, różne osoby: gdy oba urządzenia mają wpisane różne imiona (`S.settings.nick`), nie widzą się tutaj; zostaje im wspólne słuchanie za zgodą (razem.js).

### „Synchronizuj” i „Odłącz”, telewizor w łączniku (1.9.3, ekran 2.6, 30.12.2026)
- „Totalny brak synchronizacji teraz mam… Nie mam tego samego na telefonie, co gra na tv”. Sprawdzone na jego telewizorze: grał sam, nikt nie był z nim połączony, więc telefon nie miał skąd wiedzieć. Teraz telewizor sam jest w łączniku (`X` w aplikacja.js, własny AES-GCM, bo Chromium 69 bez `crypto.subtle`) i mówi, co gra; telefon i laptop widzą go i sterują nim przez internet. Klucz pokoju dostaje raz (`{t:'lacznik', r, k}`) od urządzenia połączonego z nim w domowym Wi-Fi i zapamiętuje.
- „Odłącz” (`odlacz`, `S.settings.osobno`): „jeśli będę jechał autem i chciał posłuchać muzyki w telefonie, gdy żona będzie chciała w domu”. To urządzenie gra osobno, nikogo nie śledzi i jego nikt nie widzi, a telewizor gra dalej: przed `stop` idzie `{t:'zostaw'}` i ekran od 2.6 nie zatrzymuje wtedy muzyki. „Synchronizuj” (`synchronizuj`, `ZD.szukaj`) wraca. Przyciski: pasek nad odtwarzaczem w telefonie (`#sync`), na pasku laptopa i w pełnym ekranie (`.js-sync`).
- **Od 1.9.4 stary ekran odnawia się sam:** gdy telefon lub laptop połączy się z telewizorem, który ma ekran starszy niż `EKRAN` w tv.js (od 1.9.5: 2.7), wysyła mu bibliotekę z kluczem łącznika (`lib.z`), a potem `odswiez`. Przy następnej dużej zmianie ekranu podbić `EKRAN`.
- Nowy ekran telewizor wczytuje sam co pół godziny, gdy nic nie gra (od 2.6). Test: `tv/samsung/testy/t_sync.py`.

## Telewizor (tv.js + tv/worker.js)
- Ikonka telewizora na pasku i w pełnym ekranie → Google Cast (Chromecast, Google TV, Android TV), domyślny odbiornik Google. Telewizor dostaje kolejkę
  (do 60 utworów naraz, `LoadRequest.queueData`) i gra ją sam — telefon może zgasnąć. Na iPhonie ten sam przycisk otwiera AirPlay.
- Android: Chrome nie zgłasza telewizora z góry (`NO_DEVICES_AVAILABLE`), szuka go i pyta o zgodę na sieć dopiero w oknie wyboru — dlatego `openTV`
  na Androidzie zawsze od razu otwiera okno. Na dole pomocy jest linijka z opisem urządzenia (na zrzut ekranu).
- Telewizor nie odszyfruje naszych plików, więc pobiera je przez Cloudflare Worker `muzyka-tv` (konto Macieja, plan darmowy, od 24.12.2026):
  `https://muzyka-tv.jarzynskimaciej.workers.dev/<id>.m4a?k=<klucz>` (okładka: `.jpg`,
  film: `.mp4?k=<klucz .a>&v=<klucz .v>&n=<wersja>`). Klucz pasuje tylko do jednego pliku; liczy go odtwarzacz
  (`contentKey` z pierwszych 81 B pliku), trzyma w IndexedDB `kv/tvkeys`. Hasło nie opuszcza urządzenia, Worker niczego nie zapisuje.
- Plan darmowy daje 10 ms procesora na żądanie. Serwer odszyfrowuje tylko proszony kawałek (AES-CTR z pliku AES-GCM), a film oddaje po 1 MB (206 z krótszym zakresem, odtwarzacz sam prosi dalej). Zmierzone 24.12.2026: ok. 10 ms na kawałek filmu, 5–7 ms na cały dźwięk, bez błędów; gdyby pojawił się błąd 1102 (za dużo procesora), zmniejszyć CAP. Duże MP3 (ponad 8 MB) przekodować do AAC 192 kb/s.
- Gdy telewizor nie gra: dash.cloudflare.com → muzyka-tv → Observability — widać każde pobranie przez telewizor (status 200/206 = serwis działa).
  Przez Google Cast zagrało u Macieja 24.12.2026 (ale nie na Samsungu z salonu, on Google Cast nie ma), pauza pilotem działa. Napisu „Default Media Receiver” ani klawiszy pilota
  w odbiorniku Google nie da się zmienić bez płatnej rejestracji (5 USD) — Maciej odmówił stanowczo, NIE proponować. Zamiast tego jest własna aplikacja (niżej).
- **Dwie drogi do telewizora.** W aplikacji Muzyka na Androidzie (APK 2.0) połączenie trzyma aplikacja, nie Chrome (niżej). W zwykłej przeglądarce — Google Cast z Chrome.
  `tv.js` jest wspólny: `api` to albo Chrome, albo `most.js`, który udaje bibliotekę Cast nad portem do aplikacji (`TV.native`).
- Chrome na Androidzie gubi telewizor po zgaszeniu ekranu i nie wznawia (w jego kodzie: `setEnableReconnectionService(false)`). Cichy dźwięk (`hum` w tv.js, 1.4.0) u Macieja
  NIE pomógł (24.12.2026); został tylko jako pomoc poza aplikacją. Po zerwaniu: pasek „Brak połączenia z: … [Połącz]” (`lost`, `whereNow` w app.js, `localStorage mzk.tv`).
- **Koniec listy (1.5.1, 24.12.2026):** bez powtarzania telewizor po ostatniej piosence stawał, po chwili sam zamykał odtwarzacz i wyglądało to jak „brak połączenia”. Dlatego przy łączeniu
  z telewizorem włącza się powtarzanie całej listy (widać na przycisku, można wyłączyć). Gdy telewizor nie wczyta utworu, gra następny (do 3 prób; w aplikacji robi to `Sterownik`, w Chrome `onError`).
- Co telewizor naprawdę odtworzył, widać w dzienniku Workera (Observability → Last 6 hours): każda piosenka to `GET /t….m4a`, ok. 20 s przed startem.
- Zmiana Workera: poprawić `tv/worker.js` → dash.cloudflare.com → Workers & Pages → muzyka-tv → Edit code → wkleić cały plik → Deploy.
- W app.js wszystko, co dotyczy odtwarzania, idzie przez `TV.on ? TV… : audio…` (`isPlaying`, `curTime`, `curDur`, `seekTo`) — nie używać gołego `audio.*` w nowych funkcjach.

## Aplikacja na Androida (Muzyka.apk, wersja 2.7 z 02.01.2027)
- **2.7 (zdjęcie okienka z telewizora, 02.01.2027: „Smart Device. Aby móc połączyć urządzenie z TV, wymagana jest Twoja zgoda” + Zezwól / Odmów / Zamknij):** „Smart Device” = urządzenie, które nie podało nazwy, a nasz kanał nazwę podaje („Muzyka w telefonie”). Najpewniej pyta więc przy `POST …/applications/…` (uruchom Muzykę), który telefon dalej wysyła — pierwsze zdanie w opisie 2.6, że wtedy o nic nie pyta, jest niepotwierdzone. Może też pytać z powodu innej aplikacji (Samsung wskazywał Facebooka). Dawniej polecenie szło od nowa co 8–11 s, więc okienek mogło być wiele; teraz czeka na odpowiedź do 35 s, a na telefonie jest podpowiedź. Zgodę pamięta sam telewizor (Menedżer połączeń urządzeń: „tylko za pierwszym razem”, lista urządzeń). Na prawdziwym telewizorze niesprawdzone.
  Poprawione też: telefon czasem nie zauważał zgaszenia telewizora (pożegnalna wiadomość w tej samej milisekundzie co wyjście). Testy: `t_lacznik.js` (6b), `t_gasnie.js`. Nazwa ekranu telewizora w kanale jest od 2.8 w base64.
- **2.6 (02.01.2027: „Wyrzuciła mnie przy łączeniu z wyłączonym tv. Po co TV prosi o pozwolenie? Naucz go, że ma ufać i nie pytać”):**
  - Telefon rozmawia z telewizorem przez łącznik (`Internet` w RzutSamsung.java, `Szyfr.java`; koperty `{t:'tv', do, k, nr, d}` → i `{t:'tvo', do, d, k}` ←, duże polecenia w kawałkach `cz/z/id/s`). Po domowej sieci idzie tylko budzenie i `POST …/applications/…`, a przy tym Samsung o nic nie pyta. Pytanie „Zezwolić?” wywołuje kanał `ws://telewizor:8001`; został jako droga zapasowa (telewizor bez klucza łącznika, stary ekran, brak internetu). Klucz strona podaje aplikacji (`{t:'klucz'}`, `apkKnown` w app.js), aplikacja pamięta go w `SharedPreferences lacznik`. Ekran telewizora od 2.7 (`X.polecenie`, `zdalni`).
  - Telewizor zgaszony w trakcie: telefon czeka do 20 min, „graj” go budzi. Zamknięcie pilotem kończy po ok. 9 s.
  - Przyczyna wyrzucenia nie jest znana (brak zapisu z telefonu). Usunięte oba miejsca, które mogły to zrobić: otwieranie odtwarzacza od nowa po połączeniu (`sukces()` z CLEAR_TASK) i błąd w wątku pobocznym (`Awaria.java` łapie i zapisuje). Strona pokazuje kartę „Aplikacja ostatnio sama się wyłączyła” z opisem (także powody zapisane przez Androida 11+, `wyjscia()`).
  - Dotknięcie obok okna „Łączę…” tylko je chowa, telewizor włącza się dalej; przerywa „Anuluj”.
  - Zdalny podgląd: w zalogowanym Chrome `await __mzk.ZD.opisy()` → wersje, błędy i dziennik z telefonu (gdy Muzyka jest na nim otwarta) oraz stan ekranu telewizora.
  - Testy (w `/home/claude/work/samsungtest`, łącznik z `wrangler dev` na 8793): `t_lacznik.js` (sama aplikacja), `t_apk.py` (strona + aplikacja + telewizor).
- 2.5: świeżo włączony telewizor mówi „nie ma aplikacji” (404) — wierzymy dopiero po 60 s.
- 2.3: `RzutSamsung.java` — to samo dla Samsunga co na laptopie (szukanie SSDP, budzenie, uruchomienie FBC Muzyki, stałe połączenie). Zapamiętany Samsung (port 0) łączy się od razu po dotknięciu ikonki, „Inny telewizor” pokazuje listę.
- Adres: https://muzyka.fbcontrol.pl/Muzyka.apk. Źródła: `android/`, budowanie: `android/zbuduj.sh` (narzędzia z apt, bez Gradle; biblioteka API 23, nowsze funkcje przez refleksję,
  `foregroundServiceType` wstawia skrypt). Przy zmianie Javy podbić `versionCode` w manifeście i `WERSJA` w Most.java. Instaluje się na starą, nic nie ginie.
- To „Trusted Web Activity”: otwiera stronę na pełnym ekranie w silniku Chrome (wspólna pamięć z Chrome — hasło i utwory zostają,
  granie na telefonie w tle i przyciski na ekranie blokady robi Chrome). Zmiany w odtwarzaczu NIE wymagają nowego APK.
- **Stałe połączenie z telewizorem** („Chcę stałe!”): `TvService` (usługa pierwszoplanowa, blokada uśpienia) → `Sterownik` → `Rzut` — własny klient Google Cast (CASTV2, TLS 8009,
  domyślny odbiornik CC1AD845, bez opłat i rejestracji). Po zerwaniu łączy się sam i dołącza do trwającej muzyki; przeżywa zgaszony ekran i zamknięcie aplikacji
  (po otwarciu `wznow`). Przyciski na ekranie blokady (MediaSession), boczne przyciski telefonu = głośność telewizora.
- Rozmowa ze stroną: kanał postMessage Chrome (`Most.java` ↔ skrypt w index.html → `window.__port` → most.js). Wymaga `use_as_origin` w assetlinks.json i klasy o nazwie
  `androidx.browser.customtabs.PostMessageService`. Wybór telewizora: strona otwiera `intent://tv/wybierz` albo `/ostatni` → `WyborActivity` (szuka własnym mDNS `Szukaj` i systemowym NSD).
- Gdy kanał się nie zestawi, odtwarzacz sam wraca do Google Cast z Chrome, a po dotknięciu ikonki telewizora raz proponuje nową aplikację (`oldApp`; opis urządzenia na dole pomocy: „przez aplikację” / „aplikacja bez połączenia”).
- `Rzut`, `Sterownik`, `Szukaj` nie używają klas Androida, więc testy uruchamiają je na zwykłej Javie z udawanym telewizorem. Na prawdziwym telefonie jeszcze nie potwierdzone (24.12.2026).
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

## Tytuł okna na pasku w laptopie (od 1.6.2, 28.12.2026)
- Maciej chce na pasku tytuł granej piosenki zamiast nazwy aplikacji. `renderTitle` w app.js ustawia `document.title`; przy pauzie wraca „Muzyka”.
- Zainstalowana aplikacja: Chrome (sprawdzone w 158) pokazuje tytuł strony tylko wtedy, gdy zaczyna się od nazwy z manifestu, inaczej samo „Muzyka”; meta `application-title` nie pomaga.
  Dlatego tam jest „Muzyka – tytuł”. Sam tytuł daje okno otwarte skrótem `chrome.exe --app=https://muzyka.fbcontrol.pl/?okno` (te same dane i hasło, o ile ten sam profil Chrome).
- „bez »Muzyka«, niech znika, gdy leci” (28.12.2026): na jego laptopie skrót „Muzyka” w menu Start (folder „Aplikacje Chrome”) otwiera teraz (ten z Pulpitu od 29.12.2026 otwiera program na Windows, niżej) `chrome_proxy.exe --profile-directory=Default --app=https://muzyka.fbcontrol.pl/?okno`.
  Zrobiony z oryginalnego skrótu przez `tools/skrot/skrot.py` (zmienia argumenty i identyfikator okna na `Chrome.muzyka.fbcontrol.pl_/`, żeby dało się go przypiąć do paska). Powrót: argument `--app-id=ocgjicfnmnadpjfcneomihohiflijbng`, identyfikator `Chrome._crx_ocgjicfnmnneomihohiflijbng`.
  Chrome przy aktualizacji aplikacji może skrót w menu Start odtworzyć po staremu. Stare przypięcie na pasku trzeba odpiąć.
- Od 1.6.3 napis idzie w lewo o literę co 210 ms (`runTitle`, „a może się przesuwać?”, „szybciej niż ma Spotify”), na początku tytułu stoi ok. 1 s; szybciej się nie da, Chrome odświeża tytuł okna co 200 ms i litery skaczą po dwie. Tylko w oknie aplikacji na komputerze, w karcie i w telefonie nie.
  Zegar jest w Workerze, bo zwykły zegar strony Chrome dławi w zminimalizowanym oknie. Wyłącznik: Ustawienia → Pasek zadań.
- Test okien na prawdziwym Chrome: Xvfb + openbox + xdotool, aplikacja instalowana zasadą `WebAppInstallForceList`.

## Telewizor Macieja i aplikacja „FBC Muzyka” na Samsunga (tv/samsung, od 1.7.0, 29.12.2026)
- **Telewizor w salonie to Samsung QLED QE55Q60TAUXXH z 2020 r.** (Tizen 5.5, Chromium 69), „[TV] QLED jarzynowy”, po kablu, 192.168.0.5. **Nie ma Google Cast** (port 8009 zamknięty) ani Androida,
  więc `tv.apk`, `Telewizor.bat`, `Porzadki_TV.bat` i cały rozdział o Chromecaście go nie dotyczą (24.12.2026 przez Google Cast grało inne urządzenie, nie wiadomo jakie).
- Maciej: „ma być własna apka na tv, jak Spotify”, „stałe połączenie wymuszone, że jak kliknę, to ma się włączać TV, a włączony ma przenosić na aplikację”. Wbudowany odtwarzacz Samsunga (kanał `samsung.default.media.player`) działa, ale ma brzydkie przyciski, których nie da się zmienić — nie wracać do niego.
- **Ekran:** `aplikacja.js` + `wyglad.css` (zwykły JS dla Chromium 69: bez `?.`, `??`, `replaceChildren`, `gap`, `inset`). W telewizorze jest tylko `start.js`, który bierze oba pliki z muzyka.fbcontrol.pl/tv/samsung (zapas: pamięć, potem paczka),
  więc zmiana wyglądu = zwykły push, bez wgrywania aplikacji. Nowa paczka tylko przy zmianie `config.xml`, `start.js`, `index.html`.
- **Paczka:** `python3 tv/samsung/zbuduj.py <certyfikaty Tizen> /home/claude/klucz` → `Muzyka.wgt` (id `FBCmuzyka1.Muzyka`). Podpis autora: `autor-tv.p12` (poza repo; gdy zginie, starą aplikację trzeba odinstalować), dystrybutora: publiczny klucz testowy Tizen
  `tizen-distributor-signer-public-legacy.p12` — nowszy z 2022 r. telewizory z Tizen 5 odrzucają (błąd 118, -12). Certyfikaty są w repo Apps2Samsung/Apps2Samsung (`Apps2Samsung.Core/Certificate/TizenSdk`), bo download.tizen.org jest zablokowany.
- **Wgranie** (raz): telewizor → Apps → 1 2 3 4 5 → Developer mode On, Host PC IP = adres laptopa → przytrzymać wyłącznik. Resztę robi Muzyka.exe (`Wgrywanie` w TelewizorSamsung.cs, port 26101, zapis jak adb; tylko z adresu wpisanego jako Host PC IP).
- **Połączenie:** kanał telewizora `ws://<ip>:8001/api/v2/channels/pl.fbcontrol.muzyka`, zdarzenia `fbc.do` (do telewizora) i `fbc.od` (z telewizora), treść = te same wiadomości co między stroną a programem (most.js). Aplikacja udaje odbiornik Google Cast (LOAD, QUEUE_…, MEDIA_STATUS), więc tv.js jest wspólny; `TV.own` = to nasza aplikacja.
  Uruchomienie: `POST /api/v2/applications/FBCmuzyka1.Muzyka` (działa też jako „na wierzch”). Pierwsze połączenie z nowego urządzenia: na telewizorze „Zezwól”.
- **Biblioteka:** strona wysyła ją sama (`sendLibrary`/`tvLibrary`: tytuły, playlisty, teksty, kolory i klucze do pojedynczych plików, kawałki po 16 tys. znaków), telewizor zapamiętuje i gra potem z samego pilota. Hasła nie dostaje. Dźwięk i okładki przez ten sam Worker.
- **29.12.2026, 01:12: wgrane i zagrało na jego telewizorze** (instalacja z klucza „legacy” przeszła za pierwszym razem, pytania „Zezwól” na tym kanale nie było). Budzenie wyłączonego telewizora sprawdzone tylko na udawanym.
- **Szybkość („od razu musi działać”, 1.7.3 / ekran 1.2):** zmierzone na jego telewizorze: kanał ok. 10 ms, start utworu z sieci 1,25 s; reszta z 5–10 s to telefon, który przed pierwszym poleceniem liczył klucze całej listy (3 zapytania na utwór).
  Dlatego do własnej aplikacji idą same identyfikatory (`LOAD {ids,i}`, `KOLEJKA {ids,i}`), „następna/poprzednia” to `jump`, a strona przejmuje kolejkę telewizora (`onQueue`, pola `q, qi, key, nazwa` w stanie). Klucze liczy się tylko do biblioteki, 6 s po połączeniu i gdy wersja jest inna (kolory się nie liczą, bo każde urządzenie liczy je inaczej).
- **Koniec utworu z pamięci:** ten Samsung przy strumieniu nie zgłasza `ended` (staje 0,05 s przed końcem) — 29.12.2026 muzyka przez to stanęła. Pilnuje tego strażnik w aplikacja.js (co 250 ms sprawdza, czy czas idzie); licznik `konce` w `diag`.
- **Pełna pamięć (ekran 1.8):** telewizor daje ok. 273 MB, czyli ok. 68 utworów. Gdy brakuje miejsca, grana lista ma pierwszeństwo: wypada najstarszy utwór spoza niej (gra wtedy z sieci, start do 1 s).
- **Stara lista nie cofa nowej (1.8.1 / ekran 2.0):** telefon otwarty od dawna wysyłał telewizorowi bibliotekę z 60 utworami zamiast 70; teraz lista ma czas pobrania z serwera (`kt`) i starszą telewizor odrzuca.
- **Podwójne OK (ekran 1.5):** jedno naciśnięcie pilota ten Samsung potrafi zgłosić dwa razy co ok. 150 ms; drugie OK zatrzymywało dopiero co wybrany utwór (w dzienniku PLAYING i PAUSED w tej samej chwili). Powtórki przyjmują teraz tylko strzałki.
- **Muzyka w pamięci telewizora** („przenieś tam całą muzykę”): `Z` w aplikacja.js pobiera w tle wszystkie utwory do IndexedDB i gra z niej. Zwykłego adresu `blob:` ten Samsung nie przyjmuje („Format error”), więc `potnij`/`strumien` przerabiają plik w locie na strumień MediaSource; gdy i to zawiedzie, ekran sam wraca do sieci (`mse` w pamięci). Zmierzone u niego 29.12.2026: 60 utworów = 238 MB (telewizor daje aplikacji ok. 273 MB, reszta poleci z sieci), start z pamięci 0,27 s, z sieci 0,45–0,8 s. Podgląd: wysłać `{t:'diag'}` → czasy startu, ile zapisane, miejsce, błędy.
- **Tryb nocny** (29.12.2026, „widać tylko napisy, bez innych oświetleń”): ikonka księżyca na ekranie utworu, „Tryb nocny” w menu z lewej i przełącznik w arkuszu telewizora na laptopie/telefonie (`{t:'noc', on}`). Czarno, przygaszony ciepły tekst; utwór bez słów pokazuje sam tytuł. OK = pauza, lewo/prawo = utwory, góra/dół = przygaszone przyciski, Wstecz = wyłącza.
- Nowy ekran bez zamykania Muzyki: wysłać na kanał `fbc.do` `{t:'odswiez'}` (wraca do tego samego miejsca).
- Testy: `tv/samsung/testy` (udawany telewizor + Electron 4.2.12 = Chromium 69 + Proba.exe).

## Program na Windows (Muzyka.exe, wersja 1.0 z 28.12.2026)
- Maciej chciał „stop/play, next i previous” na podglądzie, który wysuwa się nad paskiem zadań. Takie przyciski Windows przyjmuje tylko od programu, do którego należy okno, a Chrome stronom tego nie daje —
  dlatego osobny program: `windows/Muzyka.cs` (jedno okno WebView2 + `ITaskbarList3.ThumbBarAddButtons`). Budowanie: `windows/zbuduj.sh` (mono, na Linuksie), wynik `Muzyka.exe` w głównym katalogu strony.
- Pokazuje zwykłą stronę, więc zmiany w odtwarzaczu NIE wymagają nowego programu. Własna pamięć (`%LOCALAPPDATA%\FBControl Muzyka\Dane`): hasło wpisuje się w nim osobno i utwory pobierają się osobno. Kłopoty: `dziennik.txt` obok.
- Strona poznaje program po `window.chrome.webview` (`PROG` w app.js): wysyła „stan [gra] [jest]” i „chrome”, dostaje „prev”, „toggle”, „next”. Telewizor: `Telewizor.cs` (szukanie, budzenie, Google Cast) i `TelewizorSamsung.cs` (własna aplikacja); wersja 1.2.
- Na laptopie: `%LOCALAPPDATA%\Programs\Muzyka\Muzyka.exe`, skróty „Muzyka” na Pulpicie i „Muzyka program” w menu Start prowadzą do programu, a „Muzyka” w menu Start (Aplikacje Chrome) dalej do Chrome.
- Sprawdzone na jego laptopie 29.12.2026: okno, logowanie na ekranie, trzy przyciski na podglądzie (pasek ma jasny, więc znaczki są ciemne). Budować koniecznie z `-sdk:4.7.2-api` — bez tego kompiluje się na metodach z mono, których w Windows nie ma, i program nie rusza.
- **1.3 (29.12.2026, „czemu nie działa włączanie tv? powinno go wybudzać od zera”):** po nocy program tylko próbował się połączyć i nic nie budziło telewizora; teraz LOAD/PLAY przy śpiącym telewizorze robi to samo co kliknięcie ikonki (budzenie, uruchomienie aplikacji, polecenie czeka do 75 s). To samo w telefonie (APK 2.4). Tuż po włączeniu telewizor przyjmuje połączenia, ale odpowiada po kilkunastu–30 s, stąd długie terminy. Adres do budzenia potwierdzony z samego telewizora (karta przewodowa, ta sama co w jego opisie); jest w zaszyfrowanym `data/tv.enc`. Test: `/home/claude/work/samsungtest/t_budzenie.py`. Budzenie prawdziwego telewizora z pełnego wyłączenia jeszcze niepotwierdzone; gdyby nie działało, w telewizorze musi być włączone włączanie urządzeniem mobilnym (Ustawienia → Ogólne → Sieć → zaawansowane).
- Podmiana na laptopie: `mv Muzyka.exe Muzyka-stara.exe`, wgrać nową (działa też, gdy program jest otwarty). Od 1.3 program sam uruchamia się od nowa ok. 20 s po podmianie (nie przerywa muzyki grającej na laptopie).
- **1.4 (29.12.2026, „daj opcję, bym pobrał muzykę na nowego lapka”): program instaluje się sam** (`windows/Instalacja.cs`). Uruchomiony spoza `%LOCALAPPDATA%\Programs\Muzyka` pokazuje okienko „Zainstaluj” / „Zaktualizuj” / „Tylko uruchom”: kopiuje się tam, robi skróty (Pulpit, menu Start), wpis do odinstalowania i startuje stamtąd. Gdy ta sama lub nowsza wersja już jest, od razu ją otwiera. Wersję porównuje z zasobów pliku, więc podbijać ją w `Muzyka.rc` i w `AssemblyVersion`.
  W odtwarzaczu (1.8.6) na Windows w przeglądarce: przycisk „Zainstaluj na tym komputerze” na stronie logowania, u góry i w Ustawieniach (`WIN`, `winButton`, `winSteps`). Test: wine jak niżej + openbox + xdotool.
- **1.5 (29.12.2026, „czemu nadal apką nie mogę włączyć mojego tv?”):** nowy laptop nie znał telewizora, a zgaszonego nie widać w sieci, więc nie było czego budzić. Teraz telewizory są w `data/tv.enc` (robi go `node tools/telewizor.mjs /home/claude/klucz/telewizor.json`, jawnego pliku nie commitować); strona po zalogowaniu podaje je programowi (`{t:'znane', l}`), a `Wybierz` budzi znany, gdy w sieci nic nie widać. Gdy telewizor nie wstanie, strona pokazuje, co w nim włączyć (`krok:'budzenie'`).
  Program od 1.5.1 odpowiada na `znane` wiadomością `{t:'program', wersja}`; gdy odpowiedzi brak (1.4 i starsze), strona główna w programie pokazuje kartę „Jest nowsza wersja programu” z przyciskiem (`S.progStary`).
- **1.5.2 (29.12.2026, „192.168.0.19 jeszcze raz powiedz, jak zmienić adres ip na tv”):** nowy laptop kazał wpisać adres w telewizorze, choć FBC Muzyka na nim jest (sprawdzone: `GET /api/v2/applications/FBCmuzyka1.Muzyka` → 200, w telewizorze dalej wpisany adres starego laptopa 192.168.0.14 i to nie przeszkadza). Przyczyna odtworzona na udawanym telewizorze: tuż po włączeniu odpowiada 404. Teraz `Brak` wierzy w 404 dopiero po 60 s (15 s dla nieznanego telewizora). Adres (Host PC IP) jest potrzebny tylko do wgrania nowej paczki, nie do grania. Test: `t_nowy2.py`.
- **Samodzielne aktualizacje (1.5, `windows/Aktualizacja.cs`):** zainstalowany program 15 s po starcie i co 2 h czyta `program.json`; bierze tylko wersję nowszą i podpisaną kluczem `/home/claude/klucz/aktualizacja.pem` (RSA, poza repozytorium; podpis robi `zbuduj.sh`), potem uruchamia się od nowa jak przy podmianie. Klucz zginie = trzeba raz pobrać program ręcznie.
- Laptopy: do 29.12.2026 pracował na laptopie Jarka (użytkownik JaroslawGlowacki), od 29.12.2026 przenosi się na swój nowy HP OmniBook 7.
- Program jest niepodpisany: pobrany z internetu może pokazać ostrzeżenie Windows. Test bez Windows: wine 9 + wine-mono (czyste środowisko, `env -i`) dochodzi do braku WebView2; samą stronę sprawdza się z udawanym `chrome.webview`.
- Gemini (28.12.2026): drugie zlecenie bez odświeżenia strony potrafi wisieć na „Myślę…” i przepada — przed każdym utworem przeładować wątek, po wysłaniu ma być „Generowanie utworu”.

## Zasady
- Wygląd: jak Spotify (ciemny, Figtree, gradient z okładki, duży okrągły przycisk). Akcent domyślnie złoty (FBC), zmienialny w ustawieniach.
- Po zmianie `app.js`/`style.css`/`crypto.js`/`tv.js`/`most.js`/`teksty.js`/`razem.js`/`zdalnie.js`/`pobierz.js`/`ekran.js` podbić wersję: `VERSION` w app.js, `?v=` w index.html, importy w app.js, tv.js, razem.js, ekran.js (też link do ekran.css) i u/u.js, `u/index.html`, `V` i `SHELL` w sw.js.
- Teksty po polsku, prosto.
