import json,os,socket,subprocess,threading,time,urllib.request
res=[]
def ok(c,t): res.append(bool(c)); print(('OK   ' if c else 'BŁĄD ')+t,flush=True)
def post(o): urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:18001/_',json.dumps(o).encode(),method='POST')).read()
def st(): return json.load(urllib.request.urlopen('http://127.0.0.1:18001/_'))
subprocess.run('rm -f /tmp/telb.json /tmp/mini.log; pkill -f "node tvb.js"; pkill -f "node mini.js"',shell=True)
env=dict(os.environ,PORT='18001',LAUNCH='exec node mini.js'); T=subprocess.Popen(['node','tvb.js'],env=env,stdout=subprocess.DEVNULL); time.sleep(1)
pob=[]; budzi=['aa:bb:cc:dd:ee:01']
def wol():
    u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',19009))
    while True:
        p=u.recv(200); m=':'.join('%02x'%x for x in p[6:12]); pob.append((time.time(),m))
        if m in budzi and st()['power']=='off' and not wol.t: wol.t=True; threading.Timer(4,lambda:(post({'power':'on','wolno':8000,'bez':True,'dev':'1','devip':'192.168.0.14','running':False}),threading.Timer(25,lambda:post({'wolno':0})).start(),threading.Timer(35,lambda:post({'bez':False})).start())).start()
wol.t=False
def ssdp():
    u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.bind(('127.0.0.1',11900))
    while True: q,a=u.recvfrom(2000); st()['power']=='on' and u.sendto(b'HTTP/1.1 200 OK\r\n\r\n',a)
for f in (wol,ssdp): threading.Thread(target=f,daemon=True).start()
P=subprocess.Popen(['mono','/tmp/Proba.exe','/tmp/telb.json','15353','11900','18001','19009'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True); out=[]
threading.Thread(target=lambda:[out.append((time.time(),json.loads(l))) for l in P.stdout],daemon=True).start()
def do(**o): P.stdin.write(json.dumps(o)+'\n'); P.stdin.flush()
def cz(f,t):
    e=time.time()+t
    while time.time()<e:
        if f(): return True
        time.sleep(.1)
    return False
m=lambda t,od=0:[x['strona'] for c,x in out if c>=od and 'strona' in x and x['strona'].get('t')==t]
time.sleep(1); post({'power':'off','zerwij':1}); subprocess.run('pkill -f "node mini.js"',shell=True)
do(t='wybierz',co='ostatni',id=''); ok(cz(lambda:any('Nie widzę telewizora' in x['txt'] for x in m('info')),16),'bez listy z biblioteki: nowy komputer nie zna telewizora (tak było)'); ok(len(pob)==0,'i nic nie budzi')
do(t='znane',l=[dict(id='samsung-test',nazwa='QLED jarzynowy',model='QE55Q60TAUXXH',ip='127.0.0.1',port=0,samsung=True,mac=['aa:bb:cc:dd:ee:01'])]); time.sleep(.5)
t0=time.time(); do(t='wybierz',co='ostatni',id=''); g=cz(lambda:any(x.get('on') and not x.get('laczy') for x in m('stan',t0)),100); ok(g,'z listą z biblioteki: budzi nieznany dotąd telewizor i łączy się (po %.1f s)'%(time.time()-t0)); ok(not m('instrukcja',t0),'bez fałszywej prośby o wpisanie adresu: '+str(m('instrukcja',t0))[:160]); time.sleep(1.5); ok(os.path.exists('/tmp/telb.json') and 'aa:bb' in open('/tmp/telb.json').read(),'telewizor zapamiętany')
do(t='media',id=78,m={'type':'LOAD','ids':'a b','i':0,'autoplay':True}); ok(cz(lambda:any(x['id']==78 and x['ok'] for x in m('odp',t0)),15),'utwór gra')
post({'power':'off','zerwij':1}); subprocess.run('pkill -f "node mini.js"',shell=True); budzi.clear(); wol.t=False; cz(lambda:m('stan')[-1].get('laczy'),25); time.sleep(3)
t0=time.time(); do(t='wybierz',co='ostatni',id=''); ok(cz(lambda:any(x.get('krok')=='budzenie' for x in m('instrukcja',t0)),75),'telewizor głuchy na budzenie: po %.0f s jest rada, co w nim włączyć'%(time.time()-t0))
# naprawdę bez aplikacji, w telewizorze adres innego komputera
post({'power':'on','bez':True,'devip':'192.168.0.14','running':False}); time.sleep(2); t1=time.time(); do(t='wybierz',co='ostatni',id=''); g=cz(lambda:any(x.get('krok')=='tryb' for x in m('instrukcja',t1)),90); z=[x for x in m('instrukcja',t1)]; ok(g and z[-1].get('jest')=='192.168.0.14','naprawdę bez aplikacji: prośba o zmianę adresu po %.0f s %s'%(time.time()-t1,z[-1:]))
post({'bez':False}); ok(cz(lambda:any(x.get('on') and not x.get('laczy') for x in m('stan',t1)),40),'gdy aplikacja się pojawi, łączy się sam')
for c,x in out:
    if 'log' in x: print('   ',round(c-t0,1),x['log'][:170])
print('WYNIK',sum(res),'/',len(res))
for x in (P,T): x.kill()
subprocess.run('pkill -f "node mini.js"',shell=True)
