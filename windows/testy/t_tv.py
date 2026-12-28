"""Telewizor w programie na Windows (Telewizor.cs) z udawanym Samsungiem: Google Cast + opis na 8001 + budzenie pakietem.
Uruchamiać w katalogu z tv.crt i tv.key (certyfikat udawanego telewizora):  python3 .../t_tv.py /tmp/Proba.exe"""
import sys,os,json,time,threading,socket,struct,subprocess,http.server
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../android/testy'))
from tv import TV
EXE=sys.argv[1]; MAC='a0:d7:f3:11:22:33'; res=[]
def ok(c,t): res.append(bool(c)); print(('OK   ' if c else 'BŁĄD ')+t,flush=True)
def czekaj(f,t=8):
    e=time.time()+t
    while time.time()<e:
        if f(): return True
        time.sleep(.05)
    return False
class Samsung:                       # włączony: wszystko odpowiada; czuwanie: 8001 mówi „standby”, Cast milczy; głuchy: nic nie odpowiada
    stan='on'; budzi=True; pobudki=0; zwloka=2.5
    def __init__(s):
        s.tv=TV(18009); o=s
        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(h):
                if o.stan=='gluchy': h.connection.close(); return
                b=json.dumps({'device':{'type':'Samsung SmartTV','name':'[TV] Samsung QLED','modelName':'QE55Q60D','model':'24_PONTUSM_QTV','OS':'Tizen','PowerState':o.stan,'wifiMac':MAC},'type':'Samsung SmartTV','version':'2.0.25'}).encode()
                h.send_response(200); h.end_headers(); h.wfile.write(b)
            def log_message(*a): pass
        threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',18001),H).serve_forever,daemon=True).start()
        threading.Thread(target=s.mdns,daemon=True).start(); threading.Thread(target=s.wol,daemon=True).start(); threading.Thread(target=s.ssdp,daemon=True).start()
    def wylacz(s,stan='standby'): s.stan=stan; s.tv.zamknij(); s.tv.pilot('wylacz')
    def wlacz(s): s.tv.pilot('wlacz'); s.stan='on'
    def wol(s):
        u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',19009)); dobre=b'\xff'*6+bytes.fromhex(MAC.replace(':',''))*16
        while True:
            if u.recv(200)!=dobre: print('zły pakiet'); continue
            s.pobudki+=1
            if s.stan!='on' and s.budzi and s.pobudki==1: threading.Timer(s.zwloka,s.wlacz).start()
    def ssdp(s):
        u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',11900))
        while True: q,a=u.recvfrom(2000); s.stan=='on' and u.sendto(b'HTTP/1.1 200 OK\r\nSERVER: Samsung\r\n\r\n',a)
    def mdns(s):
        nm=lambda t:b''.join(bytes([len(x.encode())])+x.encode() for x in t.split('.'))+b'\0'; rr=lambda n,t,d:n+struct.pack('>HHIH',t,0x8001,120,len(d))+d
        u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',15353)); txt=lambda *k:b''.join(bytes([len(x.encode())])+x.encode() for x in k)
        while True:
            q,a=u.recvfrom(2000)
            if s.stan!='on': continue
            i=b'\x0aSamsung-55'+b'\xc0\x0c'; h=nm('tv-1.local')
            u.sendto(struct.pack('>HHHHHH',0,0x8400,0,1,0,3)+rr(nm('_googlecast._tcp.local'),12,i)+rr(i,16,txt('id=0123456789abcdef','md=QE55Q60D','fn=Samsung QLED 55 – salon'))+rr(i,33,struct.pack('>HHH',0,0,18009)+h)+rr(h,1,bytes([127,0,0,1])),a)
class Prog:
    def __init__(s,plik):
        s.p=subprocess.Popen(['mono',EXE,plik,'15353','11900','18001','19009'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf-8'); s.out=[]
        threading.Thread(target=lambda:[s.out.append(json.loads(l)) for l in s.p.stdout],daemon=True).start()
    def strona(s,**o): s.p.stdin.write(json.dumps(o)+'\n'); s.p.stdin.flush()
    def m(s,t): return [o['strona'] for o in s.out if 'strona' in o and o['strona']['t']==t]
    def on(s): return bool(s.m('stan')) and s.m('stan')[-1]['on'] and not s.m('stan')[-1]['laczy']
    def info(s): return [x['txt'] for x in s.m('info')]
    def log(s): return [o['log'] for o in s.out if 'log' in o]
    def koniec(s): s.p.kill()
q=lambda n,d=100:[{'media':{'contentId':'http://x/t%d.mp4?k=AA&v=BB&n=1'%i,'contentType':'video/mp4','streamType':'BUFFERED','duration':d,'metadata':{'metadataType':3,'title':'Utwór %d'%i},'customData':{'id':'t%d'%i}},'autoplay':True} for i in range(n)]
def graj(a,I,i=0): a.strona(t='media',id=1,m={'type':'LOAD','media':I[i]['media'],'autoplay':True,'currentTime':7,'queueData':{'items':I,'startIndex':i,'startTime':7,'repeatMode':'REPEAT_ALL'}})
F='/tmp/tv_test.json'
if os.path.exists(F): os.remove(F)
S=Samsung(); t=S.tv
print('--- pierwszy raz, telewizor włączony'); a=Prog(F); time.sleep(.5); a.strona(t='czesc',v=1); ok(czekaj(lambda:a.m('stan')) and not a.m('stan')[-1]['on'],'na początku niepołączony')
a.strona(t='wybierz',co='ostatni'); ok(czekaj(a.on,12),'jedno kliknięcie: znaleziony i połączony'); s=a.m('stan')[-1]; ok(s['name']=='Samsung QLED 55 – salon' and s['level']==.4,'nazwa i głośność'); ok(t.log.count('LAUNCH')==1,'odtwarzacz uruchomiony raz'); ok(S.pobudki==0,'włączonego nie budzi')
I=q(5); graj(a,I,1); ok(czekaj(lambda:a.m('odp') and a.m('odp')[0]=={'t':'odp','id':1,'ok':True,'r':'MEDIA_STATUS'}),'kolejka przyjęta'); ok(czekaj(lambda:t.cur()=='t1' and t.st=='PLAYING'),'gra')
a.strona(t='media',id=2,m={'type':'PAUSE'}); ok(czekaj(lambda:t.st=='PAUSED'),'pauza'); a.strona(t='media',id=3,m={'type':'PLAY'}); ok(czekaj(lambda:t.st=='PLAYING'),'dalej'); a.strona(t='glos',level=.55); ok(czekaj(lambda:t.vol['level']==.55),'głośność')
d=json.load(open(F)); ok(d['mac']==[MAC] and d['samsung'] and d['sesja'],'telewizor zapamiętany razem z adresem do budzenia')
print('--- zerwania'); L=t.log.count('LAUNCH')
for i in range(3): n=len(a.m('stan')); t.pilot('zerwij'); ok(czekaj(lambda:len(a.m('stan'))>=n+2 and a.on(),6),'zerwanie %d: samo wróciło'%(i+1))
ok(t.log.count('LAUNCH')==L and t.st=='PLAYING','muzyka nie przerwana')
t.milcz=True; ok(czekaj(lambda:a.m('stan')[-1]['laczy'],22),'cisza w sieci wykryta'); t.milcz=False; ok(czekaj(a.on,15),'i naprawiona')
print('--- błąd wczytania'); t.pilot('blad'); ok(czekaj(lambda:t.st=='PLAYING' and t.cur()=='t1' and '.m4a' in t.items[t.i]['media']['contentId'],6),'film nie wszedł: ten sam utwór, sam dźwięk')
print('--- program zamknięty i otwarty'); a.koniec(); time.sleep(.5); ok(t.st=='PLAYING','telewizor gra dalej'); a=Prog(F); ok(czekaj(a.on,8),'wrócił do trwającej muzyki sam'); ok(t.log.count('LAUNCH')==L and a.m('stan')[-1]['media']['media']['customData']['id']==t.cur(),'bez uruchamiania od nowa, strona zna utwór')
print('--- telewizor wyłączony pilotem w trakcie, potem kliknięcie'); S.wylacz(); ok(czekaj(lambda:not a.on(),6),'program to widzi'); time.sleep(3); L=t.log.count('LAUNCH'); a.strona(t='wybierz',co='ostatni'); time.sleep(1.5); a.strona(t='wybierz',co='ostatni')
ok(czekaj(lambda:S.stan=='on',8),'telewizor się włączył'); ok(czekaj(a.on,25),'i jest z powrotem na Muzyce'); ok(t.log.count('LAUNCH')==L+1,'jedno uruchomienie'); print('   ',a.info())
print('--- wyjście z Muzyki pilotem: nie wciska się sama, dopiero po kliknięciu'); L=t.log.count('LAUNCH'); t.pilot('wyjdz'); ok(czekaj(lambda:a.m('koniec')),'strona wie'); time.sleep(4); ok(t.log.count('LAUNCH')==L,'nie przeszkadza w oglądaniu'); a.strona(t='wybierz',co='ostatni'); ok(czekaj(lambda:t.log.count('LAUNCH')==L+1 and a.m('stan')[-1]['on'] and t.app(),12),'kliknięcie przenosi na Muzykę'); time.sleep(1)
print('--- program otwarty przy wyłączonym telewizorze (głuchym)'); a.koniec(); S.pobudki=0; S.wylacz('gluchy'); a=Prog(F); time.sleep(1); a.strona(t='wybierz',co='ostatni'); ok(czekaj(a.on,30),'budzi i łączy'); ok(S.pobudki>0,'pakietem'); print('   ',a.info())
a.strona(t='stop'); ok(czekaj(lambda:a.m('koniec') and a.m('koniec')[-1]['user'] and not t.app()),'zatrzymanie z laptopa')
print('--- telewizor odłączony od prądu'); S.wylacz('gluchy'); S.budzi=False; a.strona(t='wybierz',co='ostatni'); ok(czekaj(lambda:a.m('anulowano') and a.m('info')[-1]['blad'],75),'jasny komunikat'); print('   ',a.info()[-1]); S.budzi=True
print('--- nieznany i wyłączony'); a.koniec(); os.remove(F); a=Prog(F); a.strona(t='wybierz',co='ostatni'); ok(czekaj(lambda:a.m('info') and a.m('info')[-1]['blad'],15),'jasny komunikat'); print('   ',a.info()[-1])
S.pobudki=9; S.wlacz(); a.strona(t='wybierz',co='ostatni'); ok(czekaj(a.on,15),'po włączeniu pilotem kliknięcie wystarcza')
print('dziennik:',*a.log(),sep='\n   '); a.koniec(); print('WYNIK',sum(res),'/',len(res))
