"""Cała droga: prawdziwa strona (udawane chrome.webview) ↔ Telewizor.cs ↔ udawany Samsung. Strona testowa na localhost:8790, hasło testowe."""
import sys,os; sys.argv=[sys.argv[0],sys.argv[1]]
import re,json,time,threading,queue
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'t_tv.py')).read().split("F='/tmp/tv_test.json'")[0]; exec(src.replace('os.path.abspath(__file__)','%r'%os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
STUB='''(()=>{const L=[];window.__out=[];const w={postMessage:(m)=>window.__out.push(m),addEventListener:(t,f)=>L.push(f)};window.__in=(d)=>L.forEach(f=>f({data:d}));const c=window.chrome||{};try{Object.defineProperty(c,'webview',{value:w});}catch(e){} if(!window.chrome)window.chrome=c;})()'''
F='/tmp/tv_test2.json'
if os.path.exists(F): os.remove(F)
S=Samsung(); t=S.tv; a=Prog(F); err=[]; poz=[0,0]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome',args=['--autoplay-policy=no-user-gesture-required'])
    c=b.new_context(viewport={'width':1200,'height':800},user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0'); c.add_init_script(STUB); g=c.new_page(); g.on('pageerror',lambda e:err.append(str(e)))
    def krok(s=.1):
        out=g.evaluate('window.__out'); 
        for m in out[poz[0]:]:
            if m.startswith('tv '): a.p.stdin.write(m[3:]+'\n'); a.p.stdin.flush()
        poz[0]=len(out); w=[o['strona'] for o in list(a.out) if 'strona' in o]
        for o in w[poz[1]:]: g.evaluate('(m)=>window.__in(m)','tv '+json.dumps(o))
        poz[1]=len(w); time.sleep(s)
    def cz(f,t=10):
        e=time.time()+t
        while time.time()<e:
            krok()
            if f(): return True
        return False
    TV_=lambda:g.evaluate("[document.title, document.getElementById('audio').paused, (document.querySelector('.np-sub')||{}).textContent, !document.querySelector('#tvlost').hidden, (document.querySelector('.toast')||{}).textContent]")
    g.goto('http://localhost:8790/'); g.wait_for_selector('#pw'); g.fill('#pw','test-haslo-123'); g.click('button[type=submit]'); g.wait_for_function("window.__mzk && __mzk.S.tracks.size>=6",timeout=30000); cz(lambda:False,3)
    g.evaluate("__in('toggle')"); cz(lambda:False,2); print('gra na laptopie:',TV_())
    g.click('.js-tv >> nth=0'); ok(cz(lambda:t.st=='PLAYING',20),'kliknięcie ikonki: gra na telewizorze'); ok(TV_()[1],'laptop ucichł'); cz(lambda:False,1); print('   ',TV_())
    x=t.cur(); g.evaluate("__in('next')"); ok(cz(lambda:t.cur() not in (x,None) and t.st=='PLAYING'),'„następna” z podglądu steruje telewizorem'); g.evaluate("__in('toggle')"); ok(cz(lambda:t.st=='PAUSED'),'stop z podglądu'); cz(lambda:False,1); g.evaluate("__in('toggle')"); ok(cz(lambda:t.st=='PLAYING'),'play z podglądu')
    S.wylacz(); cz(lambda:False,6); print('   po wyłączeniu telewizora:',TV_()); g.screenshot(path='/tmp/tv_lost.png'); S.pobudki=0
    g.click('.js-tv >> nth=0'); ok(cz(lambda:t.st=='PLAYING',40),'kliknięcie włącza telewizor i muzyka gra dalej'); cz(lambda:False,2); print('   ',TV_()); g.screenshot(path='/tmp/tv_on.png')
    g.click('.js-tv >> nth=0'); cz(lambda:False,1); g.screenshot(path='/tmp/tv_sheet.png'); g.click('text=Graj znowu na tym urządzeniu'); ok(cz(lambda:not t.app() and not TV_()[1]),'powrót na laptop: gra tutaj'); print('   ',TV_())
print('błędy strony:',err); a.koniec(); print('WYNIK',sum(res),'/',len(res))
