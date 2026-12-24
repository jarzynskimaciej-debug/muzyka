@echo off & chcp 65001 >nul & title FBControl Player na telewizor & (where py >nul 2>nul && py -3 -x "%~f0" || (where python >nul 2>nul && python -x "%~f0" || echo Brak Pythona na tym laptopie. Napisz o tym do Claude.)) & (if exist "%LOCALAPPDATA%\FBControlTV\gotowe" rd /s /q "%LOCALAPPDATA%\FBControlTV") & pause & exit /b
# FBControl Player na telewizor - prowadzi instalację krok po kroku.
# Łączy się z telewizorem w domowym Wi-Fi tak samo jak aplikacja Google TV w telefonie.
# Zgody klikasz sam pilotem. Po udanej instalacji plik sprząta po sobie.
import asyncio, ipaddress, os, shutil, socket, subprocess, sys, time, traceback

ADRES = 'muzyka.fbcontrol.pl/tv.apk'
DOWNLOADER, PLAYER = 'com.esaba.downloader', 'pl.fbcontrol.player'
KAT = os.path.join(os.environ.get('LOCALAPPDATA') or os.path.expanduser('~'), 'FBControlTV')
LIB, CERT, KLUCZ = (os.path.join(KAT, x) for x in ('lib', 'cert.pem', 'key.pem'))
DZIENNIK = os.path.splitext(os.path.abspath(__file__))[0] + '_dziennik.txt'
PORT = int(os.environ.get('FBTV_PORT', 6466)); PORT_PAR = int(os.environ.get('FBTV_PAR', 6467))

def log(t):
    try:
        with open(DZIENNIK, 'a', encoding='utf-8') as f: f.write(time.strftime('%H:%M:%S ') + t + '\n')
    except OSError: pass

def pisz(t=''):
    print(t, flush=True)
    if t.strip(): log(t.strip())

async def pytaj(t):
    print('\n' + t, end=' ', flush=True)
    x = (await asyncio.to_thread(input)).strip()
    print(flush=True)
    return x

def moje_adresy():
    w = set()
    try: w.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError: pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('192.168.1.1', 9)); w.add(s.getsockname()[0]); s.close()
    except OSError: pass
    if os.environ.get('FBTV_IP'): w = {os.environ['FBTV_IP']}
    return [a for a in w if ipaddress.ip_address(a).is_private and not a.startswith('169.254.') and (not a.startswith('127.') or os.environ.get('FBTV_IP'))]

async def szukaj():
    lim, wynik = asyncio.Semaphore(100), []
    async def probuj(ip):
        async with lim:
            try:
                _, w = await asyncio.wait_for(asyncio.open_connection(ip, PORT), 1.2)
                w.close(); wynik.append(ip)
            except (OSError, asyncio.TimeoutError): pass
    cele = {str(h) for a in moje_adresy() for h in ipaddress.ip_network(a + '/24', strict=False).hosts()}
    await asyncio.gather(*(probuj(c) for c in cele))
    return sorted(wynik)

async def main():
    from androidtvremote2 import AndroidTVRemote, CannotConnect, ConnectionClosed, InvalidAuth
    def nowy(ip): return AndroidTVRemote('FBControl', CERT, KLUCZ, ip, api_port=PORT, pair_port=PORT_PAR)

    await pytaj('Włącz telewizor i naciśnij tutaj Enter.')
    while True:
        pisz('Szukam telewizora w Wi-Fi...')
        znalezione = []
        for ip in await szukaj():
            r = nowy(ip); await r.async_generate_cert_if_missing()
            try: nazwa = (await r.async_get_name_and_mac())[0]
            except (CannotConnect, ConnectionClosed, OSError): nazwa = 'bez nazwy'
            znalezione.append((ip, nazwa))
        if znalezione: break
        await pytaj('Nie widzę telewizora. Musi być włączony i w tym samym Wi-Fi co laptop. Enter = szukam jeszcze raz.')
    ip, nazwa = znalezione[0]
    if len(znalezione) > 1:
        for i, (a, n) in enumerate(znalezione, 1): pisz(f'  {i}. {n} ({a})')
        x = await pytaj('Który to telewizor? Wpisz numer i Enter:')
        if x.isdigit() and 1 <= int(x) <= len(znalezione): ip, nazwa = znalezione[int(x) - 1]
    pisz(f'Znalazłem: {nazwa}')
    tv = nowy(ip); await tv.async_generate_cert_if_missing()

    # --- zgoda telewizora: kod z ekranu
    async def polacz():
        for _ in range(4):
            try: await tv.async_connect(); return
            except InvalidAuth: raise
            except (CannotConnect, ConnectionClosed, OSError) as e: log('połączenie: %r' % e); await asyncio.sleep(1.5)
        raise CannotConnect('telewizor nie odpowiada')
    slad = os.path.join(KAT, 'polaczony_' + ip)
    try:
        if not os.path.exists(slad): raise InvalidAuth('pierwszy raz')
        await polacz()
    except InvalidAuth:
        gotowe = False
        while not gotowe:
            await tv.async_start_pairing()
            while True:
                kod = (await pytaj('Na telewizorze jest kod z 6 znaków. Przepisz go tutaj i Enter:')).replace(' ', '').upper()
                try: await tv.async_finish_pairing(kod); gotowe = True; break
                except InvalidAuth: pisz('Kod się nie zgadza. Przepisz go jeszcze raz (cyfry i litery od A do F).')
                except ConnectionClosed: pisz('Kod wygasł, telewizor pokaże nowy.'); break
        open(slad, 'w').close(); await asyncio.sleep(1); await polacz()
    tv.keep_reconnecting()
    pisz('Połączono z telewizorem.')

    async def zrob(f, *a):
        for i in range(12):
            try: return f(*a)
            except ConnectionClosed:
                if i == 11: raise
                await asyncio.sleep(1)
    async def otworz(co, pakiet):
        await zrob(tv.send_launch_app_command, co)
        for _ in range(16):
            await asyncio.sleep(.5)
            if tv.current_app == pakiet: break
        log(f'na ekranie: {tv.current_app}')
        return tv.current_app == pakiet

    pisz('\n[1 z 3] Otwieram na telewizorze sklep z aplikacją Downloader (darmowa, wgra nasz odtwarzacz).')
    await otworz('market://details?id=' + DOWNLOADER, 'com.android.vending')
    await pytaj('Kliknij pilotem "Zainstaluj" i poczekaj, aż pojawi się "Otwórz". Wtedy naciśnij tutaj Enter.')

    pisz('[2 z 3] Otwieram Downloader.')
    await otworz(DOWNLOADER, DOWNLOADER)
    await pytaj('Zatwierdź pilotem pytania na start. Potem kliknij OK na polu adresu, żeby wyskoczyła klawiatura.\nGdy ją widzisz, naciśnij tutaj Enter - adres wpiszę sam.')
    await zrob(tv.send_text, ADRES)
    while (await pytaj(f'Czy w polu jest {ADRES} ? Enter = tak, n = nie:')).lower().startswith('n'):
        await pytaj('Skasuj, co jest w polu, zostań w nim i naciśnij tutaj Enter. Wpiszę inaczej, litera po literze.')
        for z in ADRES:
            await zrob(tv.send_key_command, {'.': 'PERIOD', '/': 'SLASH'}.get(z, z.upper())); await asyncio.sleep(.15)
    await zrob(tv.send_key_command, 'ENTER')
    pisz('Downloader pobiera odtwarzacz. Jeśli nic się nie dzieje, kliknij pilotem "Go".')
    pisz('Potem na telewizorze:')
    pisz('  - "Zainstaluj"')
    pisz('  - gdy ostrzeże o nieznanej aplikacji: "Ustawienia", włącz zgodę dla Downloadera, Wstecz, "Zainstaluj"')
    await pytaj('Gdy napisze, że aplikacja jest zainstalowana, naciśnij tutaj Enter.')

    while True:
        pisz('[3 z 3] Otwieram FBControl Player.')
        await otworz(PLAYER, PLAYER)
        x = await pytaj('Widzisz na telewizorze logo FBC i kod do zeskanowania? Enter = tak, n = nie:')
        if not x.lower().startswith('n'): break
        await pytaj('Otwórz "FBControl Player" z listy aplikacji na telewizorze i naciśnij tutaj Enter.')
        log('odtwarzacz nie otworzył się sam'); break
    tv.disconnect()
    pisz('Gotowe. Zeskanuj kod z telewizora telefonem, na którym masz Muzykę.')
    return True

if __name__ == '__main__':
    ok = False
    try:
        print('\n  FBControl Player na telewizor\n')
        if sys.version_info < (3, 10): raise RuntimeError('za stary Python: ' + sys.version.split()[0])
        os.makedirs(KAT, exist_ok=True)
        if not os.path.isdir(os.path.join(LIB, 'androidtvremote2')):
            pisz('Przygotowuję połączenie z telewizorem, ok. pół minuty...')
            subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--disable-pip-version-check', '--only-binary=:all:', '--target', LIB, 'androidtvremote2<0.4'], check=True)
        sys.path.insert(0, LIB)
        ok = asyncio.run(main())
    except KeyboardInterrupt: pass
    except BaseException as e:
        log(traceback.format_exc())
        print('\nCoś nie wyszło:', e, '\nNapisz do Claude\'a "nie wyszło" - sam sprawdzi, co się stało.')
    if ok:
        for p in (CERT, KLUCZ, DZIENNIK):
            try: os.remove(p)
            except OSError: pass
        open(os.path.join(KAT, 'gotowe'), 'w').close()
    sys.stdout.flush(); os._exit(0)
