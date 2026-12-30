import json,os,re,subprocess,sys,threading,time,urllib.request
from playwright.sync_api import sync_playwright
src=open('/home/claude/muzyka/windows/testy/t_strona.py',encoding='utf8').read(); STUB=re.search(r"STUB='''(.*?)'''",src,re.S).group(1)
res=[]
def ok(c,t): res.append(bool(c)); print(('OK   ' if c else 'BŁĄD ')+t,flush=True)
env=dict(os.environ,PORT='18001',APP=sys.argv[1] if len(sys.argv)>1 else '1',LAUNCH='PROFIL=/tmp/prof3 PLAN=/tmp/plan3.json exec xvfb-run -a -s "-screen 0 1920x1080x24" /home/claude/work/tizen/el/electron --no-sandbox elapp > /tmp/el3.log 2>&1')
subprocess.run('rm -rf /tmp/prof3 /tmp/tel3.json; pkill -f "node tv.js"',shell=True)
open('/tmp/plan3.json','w').write(json.dumps([["czekaj",14000],["js","JSON.stringify({n:__fbc.lib&&__fbc.lib.t.length,p:__fbc.lib&&__fbc.lib.p.map(x=>[x.n,x.ids.length]),l:__fbc.lib&&Object.keys(__fbc.lib.l).length,acc:__fbc.lib&&__fbc.lib.acc,t:__fbc.lib&&__fbc.lib.t[0],v:__fbc.view,s:__fbc.PL.state})"],["zdjecie","c1.png"],["czekaj",60000]]))
W=subprocess.Popen(['python3','-m','http.server','8790','--directory','/home/claude/work/testprog'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
T=subprocess.Popen(['node','tv.js'],env=env,stdout=subprocess.DEVNULL); time.sleep(1)
import socket
def ssdp():
    u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',11900))
    while True: q,a=u.recvfrom(2000); u.sendto(b'HTTP/1.1 200 OK\r\n\r\n',a)
threading.Thread(target=ssdp,daemon=True).start()
P=subprocess.Popen(['mono','/tmp/Proba.exe','/tmp/tel3.json','15353','11900','18001','19009','16101','http://127.0.0.1:18002/s/Muzyka.wgt'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
out=[]; threading.Thread(target=lambda:[out.append(json.loads(l)) for l in P.stdout],daemon=True).start()
poz=[0,0]; err=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome',args=['--autoplay-policy=no-user-gesture-required'])
    c=b.new_context(viewport={'width':1200,'height':800},user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0'); c.add_init_script(STUB)
    g=c.new_page(); g.on('pageerror',lambda e:err.append(str(e))); g.on('console',lambda m:m.type in('error','warning') and err.append(m.text))
    def krok(s=.1):
        o=g.evaluate('window.__out')
        for m in o[poz[0]:]:
            if m.startswith('tv '): P.stdin.write(m[3:]+'\n'); P.stdin.flush()
        poz[0]=len(o); w=[x['strona'] for x in list(out) if 'strona' in x]
        for x in w[poz[1]:]: g.evaluate('(m)=>window.__in(m)','tv '+json.dumps(x))
        poz[1]=len(w); time.sleep(s)
    def cz(f,t=10):
        e=time.time()+t
        while time.time()<e:
            krok()
            if f(): return True
        return False
    ost=lambda t:[x['strona'] for x in list(out) if 'strona' in x and x['strona'].get('t')==t]
    g.goto('http://localhost:8790/'); g.wait_for_selector('#pw'); g.fill('#pw','test-haslo-123'); g.click('button[type=submit]'); g.wait_for_function("window.__mzk && __mzk.S.tracks.size>=6",timeout=30000); cz(lambda:False,3)
    g.evaluate("__in('toggle')"); cz(lambda:False,2); print('   przed:',g.evaluate("[document.title, document.getElementById('audio').paused]"))
    g.click('.js-tv >> nth=0')
    if env['APP']=='0':
        ok(cz(lambda:g.locator('.tv-ip').count()>0,15),'instrukcja z adresem'); cz(lambda:False,1); g.screenshot(path='c_instr.png')
        g.set_viewport_size({'width':900,'height':640}); cz(lambda:False,.5); g.screenshot(path='c_instr2.png')
    else:
        ok(cz(lambda:ost('media') and ost('media')[-1].get('s') and ost('media')[-1]['s'].get('playerState')=='PLAYING',40),'jedno kliknięcie: gra na telewizorze'); ok(cz(lambda:ost('maBib'),20),'telewizor dostał bibliotekę')
        cz(lambda:False,2); print('   ',g.evaluate("[document.title, document.getElementById('audio').paused, __mzk.S.tracks.size]"))
        if env.get('STARY'):
            ok(cz(lambda:any(x.get('tv')=='2.6' for x in ost('stan')),25),'stary ekran sam się odnowił do 2.6'); ok(cz(lambda:ost('media')[-1].get('s') and ost('media')[-1]['s'].get('playerState')=='PLAYING',15),'i gra dalej'); cz(lambda:False,8)
        g.evaluate("__in('next')"); n=len(ost('media')); ok(cz(lambda:any(x.get('s') and x['s'].get('playerState')=='PLAYING' for x in ost('media')[n:]),12),'„następna” z podglądu na pasku'); cz(lambda:False,3)
        g.evaluate("__in('toggle')"); ok(cz(lambda:ost('media')[-1]['s'].get('playerState')=='PAUSED',8),'pauza z podglądu'); g.evaluate("__in('toggle')"); cz(lambda:False,3)
        # telewizor dostaje inną listę (pilotem albo z drugiego telefonu): strona ma ją przejąć i sterować od razu
        def do(o): P.stdin.write(json.dumps(o)+'\n'); P.stdin.flush()
        ids=g.evaluate("[...__mzk.S.tracks.values()].filter(m=>m.source!=='local').map(m=>m.id)"); inne=[ids[4],ids[2],ids[0]]
        do({'t':'media','id':900,'m':{'type':'LOAD','ids':' '.join(inne),'i':0,'name':'Rock and Roll','key':'x','autoplay':True}}); ok(cz(lambda:g.evaluate("__mzk.S.queue.join(' ')")==' '.join(inne),5),'strona przejmuje listę z telewizora'); cz(lambda:False,2)
        for k,(co,ma) in enumerate((('next',1),('next',2),('next',0))):
            p0=len(g.evaluate('window.__out')); t0=time.time(); g.evaluate("__in('%s')"%co); w=cz(lambda:g.evaluate("__mzk.S.qi")==ma and any(x.get('s') and x['s'].get('qi')==ma and x['s'].get('playerState')=='PLAYING' for x in ost('media')[-4:]),6); wy=[m for m in g.evaluate('window.__out')[p0:] if m.startswith('tv ')]
            ok(w and len(wy)==1 and 'jump' in wy[0] and len(wy[0])<120,'„%s”: jedno krótkie polecenie, gra po %.2f s (test dodaje do 0,2 s)'%(co,time.time()-t0))
        g.evaluate("(id)=>{const r=[...document.querySelectorAll('.card')][0]; r&&r.querySelector('.card-play').click()}",ids[1]); ok(cz(lambda:any(json.loads(m[3:]).get('m',{}).get('ids') for m in g.evaluate('window.__out')[-6:] if m.startswith('tv ')),4),'wybór utworu: krótkie polecenie z samymi identyfikatorami'); ok(cz(lambda:ost('media')[-1]['s'].get('playerState')=='PLAYING',6),'i gra')
        cz(lambda:False,4); do({'t':'diag'}); cz(lambda:ost('diag'),4); print('   diag:',json.dumps({k:v for k,v in ost('diag')[-1].items() if k!='ua'},ensure_ascii=False))
        # 30.12.2026: „Odłącz” przy połączeniu przez program: telewizor gra dalej, laptop zostaje sam; „Synchronizuj” wraca przez łącznik
        cz(lambda:ost('diag') and True,1); do({'t':'diag'}); cz(lambda:False,1); print('   łącznik:',ost('diag')[-1].get('lacznik')); ok(ost('diag')[-1]['lacznik']['st']==1,'telewizor jest w łączniku (stary silnik)')
        ok(g.locator('.extra .js-sync').inner_text() in ('Odłącz',''),'przycisk Odłącz'); g.click('.extra .js-sync'); cz(lambda:not g.evaluate("document.querySelector('.extra .js-sync').classList.contains('acc')"),8); ok(not g.evaluate("document.querySelector('.extra .js-sync').classList.contains('acc')") and g.evaluate("document.getElementById('audio').paused"),'laptop odłączony i cicho')
        k=[x['strona'] for x in list(out) if 'strona' in x][-3:]; print('   ',json.dumps(k,ensure_ascii=False)[:300]); cz(lambda:False,2.5)
        g.click('.extra .js-sync'); ok(cz(lambda:g.evaluate('__mzk.ZD.on && __mzk.ZD.playing'),8),'telewizor grał cały czas, Synchronizuj wraca do niego'); t1=g.evaluate('__mzk.ZD.time'); cz(lambda:False,3); ok(g.evaluate('__mzk.ZD.time')>t1+2,'czas idzie'); g.evaluate("__in('toggle')"); cz(lambda:False,1.5); ok(not g.evaluate('__mzk.ZD.playing') and g.evaluate('__mzk.ZD.on'),'pauza przez łącznik'); g.evaluate("__in('toggle')"); cz(lambda:False,2)
        g.click('.js-tv >> nth=0'); cz(lambda:False,1); g.screenshot(path='c_sheet.png'); cz(lambda:False,6)
        n=len(ost('maBib')); print('   ponowne wysyłki biblioteki:',n)
    print('błędy strony:',err[:5])
print(open('/tmp/el3.log').read()[-900:] if os.path.exists('/tmp/el3.log') and env['APP']=='1' else ''); print([json.dumps(x,ensure_ascii=False)[:230] for x in out][:40]); print('WYNIK',sum(res),'/',len(res))
for x in (P,T,W): x.kill()
subprocess.run('pkill -f "electron --no-sandbox elapp"',shell=True)
