import subprocess,time,json
exec(open('/tmp/t_zd.py').read().split("UA='Mozilla")[0])
UA='Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
TVS="(()=>{const f=window.__fbc,P=f.PL,c=P.q[P.i];return {st:P.state,id:c&&c.i,t:+(window.__au.currentTime||0).toFixed(1),q:P.q.length,x:f.X.ws?f.X.ws.readyState:-1,blad:f.X.blad,key:P.key,name:P.name,rep:P.rep}})()"
PS="(()=>{const e=document.getElementById('sync');return e.hidden?'':e.innerText.replace(/\\n/g,' ')})()"
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--autoplay-policy=no-user-gesture-required'])
    ct,t=wejdz(b,390,844,True,UA)
    lib=t.evaluate("(()=>{const m=window.__mzk;return {t:[...m.S.tracks.values()].map(x=>({i:x.id,t:x.title,s:x.album||'',k:'abc',d:x.duration,col:'#884422'})),p:[],l:{},v:'v1',kt:1}})()"); z=t.evaluate("window.__mzk.ZD.forTv()")
    c=b.new_context(viewport={'width':1920,'height':1080}); c.add_init_script("window.__LACZNIK='ws://127.0.0.1:8793/p/'"); tv=c.new_page(); tv.on('pageerror',lambda e:(R.append(False),print('ERR TV',e))); tv.goto('http://127.0.0.1:18002/ekran.html'); tv.wait_for_function('window.__fbc',timeout=20000)
    s=json.dumps(lib); tv.evaluate("(s)=>{window.__fbc.order({t:'bib',v:'v1',nr:0,ile:1,d:s},'x')}",s); tv.evaluate("(z)=>window.__fbc.order({t:'lacznik',...z},'x')",z)
    tv.wait_for_function("window.__fbc.X.ws&&window.__fbc.X.ws.readyState===1",timeout=8000); ok('telewizor wszedł do pokoju',1)
    ids=[x['i'] for x in lib['t']]
    ok('nic nie gra: pasek schowany',t.evaluate(PS)=='')
    # telewizor zaczyna grać z pilota
    tv.evaluate("(ids)=>window.__fbc.order({t:'media',id:1,m:{type:'LOAD',ids:ids.join(' '),i:7,name:'Wszystkie utwory',key:'all',autoplay:true,repeatMode:'REPEAT_ALL'}},'x')",ids)
    s=do(t,lambda s:s['zd'] and s['zdgra'],8); T=tv.evaluate(TVS); ok('telefon sam pokazuje to, co gra na telewizorze',s and s['id']==T['id']==ids[7],(s and s['tyt'],s and s['nazwa'])); ok('czas się zgadza',s and abs(t.evaluate(ST)['zt']-tv.evaluate(TVS)['t'])<1.2); print('   pasek:',t.evaluate(PS)); t.wait_for_timeout(3500); t.screenshot(path='/tmp/sy_1.png')
    t.locator('.mini-pp').tap(); t.wait_for_timeout(700); ok('pauza z telefonu',tv.evaluate(TVS)['st']=='PAUSED'); t.locator('.mini-pp').tap(); t.wait_for_timeout(900); ok('graj z telefonu',tv.evaluate(TVS)['st'] in('PLAYING','BUFFERING'))
    tv.evaluate("window.__fbc.key('nx')"); s=do(t,lambda s:s['id']==ids[8],4); ok('pilot zmienia utwór, telefon też',s)
    t.evaluate("window.__mzk.next?window.__mzk.next():document.querySelector('.np-art').click()"); t.wait_for_timeout(700)
    t.locator('#full [aria-label^=Następn]').first.tap(); t.wait_for_timeout(900); ok('następny z telefonu',tv.evaluate(TVS)['id']==ids[9],tv.evaluate(TVS)); t.screenshot(path='/tmp/sy_2.png')
    # odłącz
    ok('pełny ekran ma przycisk Odłącz',t.locator('.full-sync').inner_text()=='Odłącz'); t.evaluate("history.back()"); t.wait_for_timeout(500)
    a=tv.evaluate(TVS); t.locator('#sync button').tap(); t.wait_for_timeout(1500); T=tv.evaluate(TVS); s=t.evaluate(ST)
    ok('odłączony: telewizor gra dalej',T['st']=='PLAYING' and T['t']>a['t'],T); ok('telefon osobno, ten sam utwór na pauzie',not s['zd'] and not s['gra'] and s['id']==T['id'],s); ok('łącze zamknięte',s['lacz']==-1); print('   pasek:',t.evaluate(PS)); t.wait_for_timeout(3500); t.screenshot(path='/tmp/sy_3.png')
    t.locator('.mini-pp').tap(); s=do(t,lambda s:s['gra'],5); ok('telefon gra swoje',s); t.evaluate("location.hash='#/wszystkie'"); t.wait_for_selector('.tr'); t.locator('.tr').nth(20).tap(); t.wait_for_timeout(1500); s=t.evaluate(ST); T2=tv.evaluate(TVS); ok('inna piosenka w telefonie, bez pytania; telewizor nietknięty',s['gra'] and s['id']!=T2['id'] and T2['id']==T['id'],(s['tyt']))
    t.reload(); t.wait_for_selector('#main'); t.wait_for_timeout(3000); s=t.evaluate(ST); ok('po ponownym otwarciu dalej osobno',not s['zd'] and 'osobno' in t.evaluate(PS),t.evaluate(PS))
    # synchronizuj
    t.locator('.mini-pp').tap(); do(t,lambda s:s['gra'],4); t.locator('#sync button').tap(); s=do(t,lambda s:s['zd'],6); t.wait_for_timeout(600); s=t.evaluate(ST); T=tv.evaluate(TVS); ok('Synchronizuj: telefon cichnie i pokazuje telewizor',s['zd'] and not s['gra'] and s['id']==T['id'] and abs(s['zt']-T['t'])<1.5,(s['zt'],T['t']))
    # nowa piosenka w telefonie: pytanie
    t.evaluate("location.hash='#/wszystkie'"); t.wait_for_selector('.tr'); t.locator('.tr').nth(30).tap(); t.wait_for_timeout(500); t.screenshot(path='/tmp/sy_4.png'); nid=t.evaluate("document.querySelectorAll('.tr')[30].dataset.id"); t.locator('.act').nth(0).tap(); t.wait_for_timeout(1800); T=tv.evaluate(TVS); ok('nowa piosenka z telefonu gra na telewizorze',T['id']==nid and T['st']=='PLAYING' and T['key']=='all',T)
    # laptop
    ck,k=wejdz(b,1280,800,False); s=do(k,lambda s:s['zd'],8); ok('laptop też widzi telewizor',s and s['id']==nid); k.wait_for_timeout(4500); k.screenshot(path='/tmp/sy_5.png')
    k.locator('.extra .js-sync').click(); k.wait_for_timeout(900); ok('laptop odłączony, telewizor gra, telefon dalej z nim',tv.evaluate(TVS)['st']=='PLAYING' and not k.evaluate(ST)['zd'] and t.evaluate(ST)['zd'])
    k.locator('.playbtn.js-pp').first.click(); do(k,lambda s:s['gra'],4); t.wait_for_timeout(800); ok('laptop gra osobno, telefon nadal pokazuje telewizor',k.evaluate(ST)['gra'] and t.evaluate(ST)['nazwa']=='Telewizor')
    k.locator('.extra .js-sync').click(); s=do(k,lambda s:s['zd'],6); ok('laptop zsynchronizowany',s and not k.evaluate(ST)['gra'])
    # telewizor wyłączony
    c.close(); s=do(t,lambda s:not s['zd'],20); ok('telewizor zgasł: telefon wraca do siebie',s,t.evaluate(PS))
    t.evaluate("document.querySelector('.np-art').click()"); t.wait_for_timeout(500); t.locator('.full-sync').tap(); t.wait_for_timeout(6500); ok('nic nie gra: wyjaśnienie i przycisk telewizora',t.locator('text=Nic innego teraz nie gra').count()==1); t.screenshot(path='/tmp/sy_6.png')
    b.close()
finally: S.kill()
print('WYNIK',sum(R),'/',len(R))
