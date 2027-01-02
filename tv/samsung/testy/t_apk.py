# Cała droga z telefonu: strona odtwarzacza + kod aplikacji (Java) + łącznik + prawdziwy ekran telewizora (Chromium 69). Telewizor na początku wyłączony.
import json,os,subprocess,threading,time,urllib.request,socket
from playwright.sync_api import sync_playwright
R=[]
def ok(c,t,x=''): R.append(bool(c)); print(('OK   ' if c else 'BŁĄD ')+t,x,flush=True)
L8='ws://127.0.0.1:8793/p/'
env=dict(os.environ,PORT='18001',APP='1',LACZNIK=L8,LAUNCH='PROFIL=/tmp/prof4 PLAN=/tmp/plan4.json exec xvfb-run -a -s "-screen 0 1920x1080x24" /home/claude/work/tizen/el/electron --no-sandbox elapp > /tmp/el4.log 2>&1')
subprocess.run('rm -rf /tmp/prof4; pkill -f "node tv.js"',shell=True); open('/tmp/plan4.json','w').write(json.dumps([["czekaj",900000]]))
def st(o={}): return json.loads(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request('http://127.0.0.1:18001/_',data=json.dumps(o).encode(),method='POST')).read())
T=subprocess.Popen(['node','tv.js'],env=env,stdout=subprocess.DEVNULL); time.sleep(1); st({'zgoda':700,'pytan':0,'power':'off'})
W=subprocess.Popen(['python3','-m','http.server','8791','--directory','/tmp/duza'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
pob=[0]
def budzik():
    u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',19009))
    while True:
        u.recvfrom(2000); pob[0]+=1
        if pob[0]==1: time.sleep(3); st({'power':'on'})
threading.Thread(target=budzik,daemon=True).start()
P=subprocess.Popen(['java','-Dfile.encoding=UTF-8','-Dstdout.encoding=UTF-8','-Dsun.stdout.encoding=UTF-8','-Dsamsung=18001','-Dlacznik='+L8,'-Dwer=2.7','-cp','cls:/usr/share/java/com.android.json.jar','pl.fbcontrol.muzyka.Proba'],cwd='/home/claude/work/casttest',stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,encoding='utf8')
out=[]; threading.Thread(target=lambda:[out.append(json.loads(l)) for l in P.stdout],daemon=True).start()
def c(cmd,**o): P.stdin.write(json.dumps({'cmd':cmd,**o})+'\n'); P.stdin.flush()
UA='Mozilla/5.0 (Linux; Android 16; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36'
poz=[0,0]; klucz=[]; okno=[0]; martwy=[False]; wyslane=[]
ST="(()=>{const m=window.__mzk,a=document.getElementById('audio');return {gra:!a.paused&&!!a.src,zd:m.ZD.on,id:m.S.queue[m.S.qi],tyt:document.querySelector('.np-title')?.textContent,sub:document.querySelector('.np-sub')?.textContent,toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent).join('|')}})()"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required'])
    k=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,user_agent=UA,device_scale_factor=2,service_workers='block')
    k.add_init_script("sessionStorage.setItem('mzk.apk','1');window.__wy=[];window.__port={postMessage:(m)=>window.__wy.push(m),onmessage:null};try{const s=JSON.parse(localStorage.getItem('mzk.settings')||'{}');if(s.autoDl===undefined){s.autoDl=false;localStorage.setItem('mzk.settings',JSON.stringify(s))}}catch{}")
    g=k.new_page(); g.on('pageerror',lambda e:ok(False,'błąd strony',str(e)))
    def na(o): g.evaluate("(m)=>window.__port.onmessage&&window.__port.onmessage({data:JSON.stringify(m)})",o)
    def krok(s=.1):
        w=g.evaluate('window.__wy')
        for m in w[poz[0]:]:
            o=json.loads(m); wyslane.append(o)
            if martwy[0]: continue
            if o['t']=='klucz': klucz.append(o); c('klucz',**({'r':o['r'],'k':o['k']} if 'r' in o else {}))
            elif o['t']=='awaria':
                if not o.get('ok'): na({'t':'awaria','v':'2.7','opis':'aplikacja 2.5 zamknięta\nwątek szukaj\njava.lang.Proba','czas':int(time.time()*1000)-3600000,'wyjscia':[{'czas':int(time.time()*1000)-3600000,'powod':4,'waga':100,'opis':'crash'}],'dziennik':'12:00 test'})
            elif o['t']=='wybierz': okno[0]+=1; c('polacz',name='QLED jarzynowy',ip='127.0.0.1',port=0,id='samsung:44:5c:e9:10:ce:00')
            elif o['t']!='razem': c('strona',o=o)
        poz[0]=len(w); l=[x for x in list(out)]
        for x in l[poz[1]:]:
            if martwy[0]: continue
            if 'strona' in x: na(x['strona'])
            if 'info' in x: print('   okno:',x['info'])
            if 'awaria' in x: ok(False,'awaria w aplikacji',x['awaria'][:300])
        poz[1]=len(l); time.sleep(s)
    def cz(f,t=10):
        e=time.time()+t
        while time.time()<e:
            krok(); v=f()
            if v: return v
        return None
    tel=lambda:[x['strona'] for x in list(out) if 'strona' in x]
    g.goto('http://127.0.0.1:8791/'); g.wait_for_selector('input[type=password]'); g.fill('input[type=password]','test-haslo-123'); g.keyboard.press('Enter'); g.wait_for_selector('#main'); g.wait_for_function('window.__mzk.S.tracks.size>100',timeout=60000)
    ok(cz(lambda:klucz and len(klucz[0].get('r',''))==43,20),'aplikacja dostaje klucz łącznika'); ok(cz(lambda:g.locator('.nowy-prog').count(),5),'karta o wyłączeniu aplikacji'); g.screenshot(path='apk_1.png')
    g.locator('.nowy-prog button').last.tap(); cz(lambda:False,.5); ok(not g.locator('.nowy-prog').count() and any(o.get('ok') for o in wyslane if o['t']=='awaria'),'ukrywa się na stałe')
    g.evaluate("location.hash='#/wszystkie'"); g.wait_for_selector('.tr'); g.locator('.tr').nth(4).tap(); cz(lambda:g.evaluate(ST)['gra'],6); ok(g.evaluate(ST)['gra'],'gra w telefonie')
    t0=time.time(); g.evaluate("[...document.querySelectorAll('.js-tv')].find(x=>x.offsetParent).click()"); ok(cz(lambda:okno[0],8),'ikonka otwiera okno telewizora')
    gra=lambda:any(x.get('t')=='media' and (x.get('s') or {}).get('playerState')=='PLAYING' for x in tel()); w=cz(gra,90); s=g.evaluate(ST); ok(w and not s['gra'],'wyłączony telewizor wstał i gra, telefon ucichł (%.0f s, pytań o pozwolenie: %s)'%(time.time()-t0,st()['pytan']),s)
    ok(cz(lambda:any(x.get('t')=='maBib' for x in tel()),25),'telewizor dostał bibliotekę'); cz(lambda:False,8); q=st()['pytan']
    # zamknięcie aplikacji i ponowne łączenie: bez pytania
    c('porzuc'); na({'t':'koniec','user':False,'r':'zgubiony'}); cz(lambda:False,2); out.clear(); poz[1]=0; okno[0]=0; t0=time.time(); z=g.evaluate(ST); print('   po zerwaniu:',z)
    ok(cz(lambda:g.evaluate(ST)['zd'],15),'telefon sam widzi telewizor przez łącznik',g.evaluate(ST)['sub'])
    g.evaluate("window.__mzk.ZD.leave('cicho')"); cz(lambda:False,.2); g.evaluate("[...document.querySelectorAll('.js-tv')].find(x=>x.offsetParent).click()"); cz(lambda:okno[0],6); w=cz(lambda:any(x.get('t')=='stan' and x.get('on') for x in tel()),20); ok(w and st()['pytan']==q,'ponowne łączenie bez pytania (razem pytań: %s)'%st()['pytan']); cz(lambda:False,3)
    was=g.evaluate(ST)['id']; g.evaluate("document.querySelector('.np-art').click()"); cz(lambda:False,1); g.evaluate("document.querySelector('#full [aria-label^=Następn]').click()"); ok(cz(lambda:g.evaluate(ST)['id']!=was,5),'następny utwór'); g.screenshot(path='apk_2.png')
    o=g.evaluate("window.__mzk.ZD.opisy(2500)"); ok(any((x['o'] or {}).get('wer')=='2.8' for x in o if isinstance(x['o'],dict)),'zdalny opis telewizora',json.dumps(o,ensure_ascii=False)[:160])
    # aplikacja umiera w czasie łączenia: strona nie czeka i nie otwiera się od nowa, tylko bierze telewizor przez łącznik
    c('porzuc'); na({'t':'koniec','user':False,'r':'x'}); cz(lambda:False,1.5); g.evaluate("window.__mzk.ZD.leave('cicho')"); g.evaluate("history.back()"); cz(lambda:False,.6); g.evaluate("window.__znak=1"); martwy[0]=True; okno[0]=0
    g.evaluate("window.__mzk.ZD.leave('cicho')"); g.evaluate("[...document.querySelectorAll('.js-tv')].find(x=>x.offsetParent).click()"); cz(lambda:False,3); g.evaluate("window.dispatchEvent(new Event('focus'))"); w=cz(lambda:g.evaluate(ST)['zd'],14); ok(w and g.evaluate("window.__znak")==1,'aplikacja padła przy łączeniu: telefon i tak przejmuje telewizor, bez otwierania od nowa',g.evaluate(ST)['sub'])
    martwy[0]=False
finally:
  P.kill(); T.kill(); W.kill(); subprocess.run(['pkill','-f','electron --no-sandbox elapp']); print('WYNIK',sum(R),'/',len(R))
