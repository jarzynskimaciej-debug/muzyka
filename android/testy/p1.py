import subprocess,json,threading,time,sys
from tv import TV
res=[]
def ok(c,t): res.append(bool(c)); print(('OK   ' if c else 'BŁĄD ')+t,flush=True)
class App:
    def __init__(s):
        s.p=subprocess.Popen(['java','-Dfile.encoding=UTF-8','-cp','cls:/usr/share/java/com.android.json.jar','pl.fbcontrol.muzyka.Proba'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,encoding='utf-8'); s.out=[]; s.ekran={}; s.onpage=None
        def rd():
            for l in s.p.stdout:
                o=json.loads(l); s.out.append(o)
                if 'ekran' in o: s.ekran=o['ekran']
                if 'strona' in o and s.onpage: s.onpage(o['strona'])
        threading.Thread(target=rd,daemon=True).start()
    def c(s,cmd,**k): s.p.stdin.write(json.dumps(dict(cmd=cmd,**k))+'\n'); s.p.stdin.flush()
    def strona(s,o): s.c('strona',o=o)
    def czekaj(s,f,t=8):
        e=time.time()+t
        while time.time()<e:
            if f(): return True
            time.sleep(.05)
        return False
    def msgs(s,t): return [o['strona'] for o in s.out if 'strona' in o and o['strona']['t']==t]
    def koniec(s): return next((o['koniec'] for o in s.out if 'koniec' in o),None)
def q(n,d=100): return [{'media':{'contentId':'http://x/t%d.m4a'%i,'contentType':'audio/mp4','streamType':'BUFFERED','duration':d,'metadata':{'metadataType':3,'title':'Utwór %d'%i,'artist':'Album','images':[{'url':'http://x/%d.jpg'%i}]},'customData':{'id':'t%d'%i}},'autoplay':True,'preloadTime':20} for i in range(n)]
if __name__=='__main__':
    t=TV(); a=App(); a.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009); ok(a.czekaj(lambda:a.msgs('stan') and a.msgs('stan')[-1]['on']),'połączony, odbiornik uruchomiony'); ok(t.log.count('LAUNCH')==1,'jedno uruchomienie'); s=a.msgs('stan')[-1]; ok(s['level']==.4 and not s['laczy'],'głośność znana')
    I=q(5); a.strona({'t':'media','id':1,'m':{'type':'LOAD','media':I[1]['media'],'autoplay':True,'currentTime':7,'queueData':{'items':I,'startIndex':1,'startTime':7,'repeatMode':'REPEAT_OFF'}}}); ok(a.czekaj(lambda:a.msgs('odp')) and a.msgs('odp')[0]=={'t':'odp','id':1,'ok':True,'r':'MEDIA_STATUS'},'kolejka przyjęta'); time.sleep(.3); e=a.ekran; print(e); ok(e['tytul']=='Utwór 1' and e['gra'] and 6.9<e['poz']<8.5 and e['img'].endswith('1.jpg'),'ekran blokady zna utwór i czas')
    a.c('nast'); ok(a.czekaj(lambda:a.ekran['tytul']=='Utwór 2'),'następny z ekranu blokady'); a.c('przelacz'); ok(a.czekaj(lambda:t.st=='PAUSED' and not a.ekran['gra']),'pauza'); a.c('przelacz'); ok(a.czekaj(lambda:t.st=='PLAYING' and a.ekran['gra']),'wznowienie'); a.c('poprz'); ok(a.czekaj(lambda:t.cur()=='t1'),'poprzedni'); a.c('przewin',v=50); ok(a.czekaj(lambda:t.pos()>=50),'przewijanie'); a.c('poprz'); ok(a.czekaj(lambda:t.pos()<2 and t.cur()=='t1'),'poprzedni w trakcie utworu = od początku'); a.c('glos',v=.7); ok(a.czekaj(lambda:t.vol['level']==.7 and a.ekran['glos']==.7),'głośność')
    t.pilot('pauza'); ok(a.czekaj(lambda:not a.ekran['gra']),'pauza pilotem widoczna w telefonie'); t.pilot('pauza'); a.czekaj(lambda:a.ekran['gra'])
    print('--- zerwania'); L=t.log.count('LAUNCH'); LD=t.log.count('LOAD'); x=t.pos()
    for i in range(3):
        n=len(a.msgs('stan')); t.pilot('zerwij'); ok(a.czekaj(lambda:len(a.msgs('stan'))>=n+2 and a.msgs('stan')[-1]['on'] and not a.msgs('stan')[-1]['laczy'],6),'zerwanie %d: samo połączyło się ponownie'%(i+1))
    ok(t.log.count('LAUNCH')==L and t.st=='PLAYING' and t.pos()>x,'muzyka nie została przerwana'); a.c('nast'); ok(a.czekaj(lambda:t.cur()=='t2'),'po zerwaniu przyciski działają')
    print('--- polecenie w trakcie zerwania'); t.pilot('wylacz'); time.sleep(1); ok(a.ekran['laczy'],'telefon wie, że łączy'); a.c('nast'); time.sleep(1); t.pilot('wlacz'); ok(a.czekaj(lambda:t.cur()=='t3',15),'polecenie wykonane po powrocie sieci')
    print('--- uśpiony telefon (proces zatrzymany na 25 s)'); import signal; a.p.send_signal(signal.SIGSTOP); time.sleep(4); t.pilot('zerwij'); time.sleep(21); n=len(a.msgs('stan')); a.p.send_signal(signal.SIGCONT); time.sleep(3); ok(a.msgs('stan')[-1]['on'] and not a.msgs('stan')[-1]['laczy'] and t.st=='PLAYING','po obudzeniu wraca samo w <3 s'); a.c('przelacz'); ok(a.czekaj(lambda:t.st=='PAUSED'),'i steruje'); a.c('przelacz'); time.sleep(.5)
    print('--- telewizor milczy (Wi-Fi padło bez rozłączenia)'); t.milcz=True; ok(a.czekaj(lambda:a.ekran['laczy'],22),'wykryte'); t.milcz=False; ok(a.czekaj(lambda:not a.ekran['laczy'],15),'naprawione')
    print('--- aplikacja zabita i otwarta ponownie'); a.c('sesja'); a.czekaj(lambda:any('sesja' in o for o in a.out)); ses=[o['sesja'] for o in a.out if 'sesja' in o][-1]; a.p.kill(); time.sleep(.5); ok(t.st=='PLAYING','telewizor gra dalej'); b=App(); b.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009,sesja=ses); ok(b.czekaj(lambda:b.msgs('stan') and b.msgs('stan')[-1]['on'],10),'dołącza do trwającej muzyki'); m=b.msgs('stan')[-1].get('media'); ok(m and m['media']['customData']['id']==t.cur(),'strona dostaje pełny stan'); ok(t.log.count('LAUNCH')==L,'bez ponownego uruchamiania')
    print('--- wyjście pilotem'); t.pilot('wyjdz'); ok(b.czekaj(lambda:b.koniec()),'telefon wie, że koniec'); print(b.koniec(), b.msgs('koniec')); ok(b.koniec()['user']==False,'')
    c=App(); c.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009,sesja=ses); ok(c.czekaj(lambda:c.koniec(),6) and not c.msgs('koniec'),'stara sesja: cicho odpuszcza'); 
    d=App(); d.c('polacz',name='Salon TV',ip='127.0.0.1',port=18010); ok(d.czekaj(lambda:d.koniec(),12) and d.koniec()['r']=='nie odpowiada','wyłączony telewizor: jasny komunikat')
    e=App(); e.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009); e.czekaj(lambda:e.msgs('stan') and e.msgs('stan')[-1]['on']); e.strona({'t':'media','id':5,'m':{'type':'LOAD','media':{'contentId':'zepsuty'},'queueData':{'items':[]}}}); ok(e.czekaj(lambda:e.msgs('odp')) and not e.msgs('odp')[0]['ok'],'błąd wczytania dociera do strony'); e.strona({'t':'stop'}); ok(e.czekaj(lambda:e.koniec()) and e.koniec()['user'] and e.msgs('koniec')[0]['user'] and not t.app(),'zatrzymanie z telefonu')
    f=App(); f.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009,max=5000); f.czekaj(lambda:f.msgs('stan') and f.msgs('stan')[-1]['on']); t.pilot('wylacz'); ok(f.czekaj(lambda:f.koniec(),25),'telewizor zniknął na dobre: koniec po limicie'); print(f.koniec())
    print('logi:',[o['log'] for x in (a,b,c,d,e,f) for o in x.out if 'log' in o][:12]); print('WYNIK',sum(res),'/',len(res))
