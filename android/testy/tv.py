"""Udawany telewizor z Google Cast (protokół CASTV2, domyślny odbiornik, kolejka) — czas płynie naprawdę, można go przyspieszyć."""
import asyncio, ssl, struct, json, time, threading, socket
def var(n):
    o=b''
    while n>127: o+=bytes([n&127|128]); n>>=7
    return o+bytes([n])
def pack(src,dst,ns,p):
    f=lambda i,s:bytes([i<<3|2])+var(len(s.encode()))+s.encode()
    b=b'\x08\x00'+f(2,src)+f(3,dst)+f(4,ns)+b'\x28\x00'+f(6,json.dumps(p)); return struct.pack('>I',len(b))+b
def unpack(b):
    i=0; d={}
    def v():
        nonlocal i; r=s=0
        while True:
            x=b[i]; i+=1; r|=(x&127)<<s; s+=7
            if x<128: return r
    while i<len(b):
        t=v()
        if t&7==0: d[t>>3]=v()
        else: n=v(); d[t>>3]=b[i:i+n].decode(); i+=n
    return d
N='urn:x-cast:com.google.cast.'
class TV:
    def __init__(s,port=18009,partial=0):
        s.port=port; s.apps=[{'appId':'E8C28D3C','displayName':'Backdrop','sessionId':'bd-1','transportId':'bd-1','namespaces':[]}]; s.vol={'controlType':'attenuation','level':.4,'muted':False,'stepInterval':.05}
        s.con={}; s.log=[]; s.partial=partial; s.stopm(); s.n=1; s.mid=0; s.odrzuc=False; s.milcz=False; s.ping=0
        s.loop=asyncio.new_event_loop(); threading.Thread(target=s.loop.run_forever,daemon=True).start(); s.do(s.serve())
    def do(s,c): return asyncio.run_coroutine_threadsafe(c,s.loop).result(5)
    def stopm(s): s.items=[]; s.i=-1; s.st='IDLE'; s.t=0; s.at=time.time(); s.rep='REPEAT_OFF'; s.idle=None
    async def serve(s):
        c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain('tv.crt','tv.key'); s.srv=await asyncio.start_server(s.client,'127.0.0.1',s.port,ssl=c); s.loop.create_task(s.tick())
    def app(s): return next((a for a in s.apps if a['appId']=='CC1AD845'),None)
    def pos(s): return s.t+(time.time()-s.at if s.st=='PLAYING' else 0)
    def setst(s,st): s.t=s.pos(); s.at=time.time(); s.st=st
    def rst(s,rid=0): return {'type':'RECEIVER_STATUS','requestId':rid,'status':{'applications':s.apps,'volume':s.vol}}
    def mst(s,rid=0,full=True):
        if not s.mid or (s.st=='IDLE' and not s.idle): return {'type':'MEDIA_STATUS','requestId':rid,'status':[]}
        d={'mediaSessionId':s.mid,'playbackRate':1,'playerState':s.st,'currentTime':round(s.pos(),3),'supportedMediaCommands':12303,'volume':{'level':1,'muted':False},'repeatMode':s.rep}
        if s.idle: d['idleReason']=s.idle
        if s.st!='IDLE':
            d['currentItemId']=s.items[s.i]['itemId']
            if full:
                d['media']=s.items[s.i]['media']; it=s.items if not s.partial else s.items[max(0,s.i-1):s.i+2]; d['items']=it
        return {'type':'MEDIA_STATUS','requestId':rid,'status':[d]}
    def cast(s,ns,p,src,dst='*'):
        for w,c in list(s.con.items()):
            if ns.endswith('receiver') or src in c: w.write(pack(src,dst,N+ns,p))
    def bm(s,full=True):
        if s.app(): s.cast('media',s.mst(0,full),s.app()['transportId'])
    async def tick(s):
        k=0
        while True:
            await asyncio.sleep(.1); k+=1
            if k%50==0:
                for w,c in list(s.con.items()):
                    if not s.milcz: w.write(pack('receiver-0','*',N+'tp.heartbeat',{'type':'PING'}))
            if s.st=='PLAYING' and s.pos()>=s.items[s.i]['media'].get('duration',9e9): s.goto(s.i if s.rep=='REPEAT_SINGLE' else s.i+1)
    def goto(s,i):
        if i>=len(s.items):
            if s.rep=='REPEAT_ALL': i=0
            else: s.st='IDLE'; s.idle='FINISHED'; s.bm(); s.mid_old=s.mid; return
        s.i=max(0,i); s.t=0; s.at=time.time(); s.st='PLAYING'; s.bm()
    async def client(s,r,w):
        s.con[w]=set(); s.log.append('POŁĄCZENIE')
        try:
            while True:
                n=struct.unpack('>I',await r.readexactly(4))[0]; m=unpack(await r.readexactly(n)); p=json.loads(m[6]); ns=m[4][len(N):]; t=p.get('type')
                if s.milcz: continue
                if ns!='tp.heartbeat': s.log.append(t+(' '+json.dumps({k:v for k,v in p.items() if k not in('type','requestId','items','queueData','media')}) if ns=='media' else ''))
                re=lambda ns,x,src=None: w.write(pack(src or m[3],m[2],N+ns,x)); rid=p.get('requestId',0)
                if ns=='tp.heartbeat':
                    if t=='PING': s.ping+=1; re(ns,{'type':'PONG'})
                elif ns=='tp.connection':
                    if t=='CONNECT': s.con[w].add(m[3])
                elif ns=='receiver':
                    if t=='LAUNCH':
                        if s.odrzuc: re(ns,{'type':'LAUNCH_ERROR','requestId':rid,'reason':'CANCELLED'}); continue
                        await asyncio.sleep(.6); s.n+=1; s.stopm(); s.mid=0; s.apps=[{'appId':'CC1AD845','displayName':'Default Media Receiver','sessionId':'ses-%d'%s.n,'transportId':'web-%d'%s.n,'namespaces':[{'name':N+'media'}]}]
                    if t=='SET_VOLUME': s.vol.update(p['volume'])
                    if t=='STOP' and s.app() and p['sessionId']==s.app()['sessionId']: s.zamknij()
                    re(ns,s.rst(rid)); 
                    if t!='GET_STATUS': s.cast('receiver',s.rst(),'receiver-0')
                elif ns=='media' and s.app() and m[3]==s.app()['transportId'] and m[3] in s.con[w]:
                    if t=='GET_STATUS': re(ns,s.mst(rid)); continue
                    if t=='LOAD':
                        if 'zepsuty' in p['media']['contentId']: re(ns,{'type':'LOAD_FAILED','requestId':rid}); continue
                        await asyncio.sleep(.3); q=p['queueData']; s.items=[dict(x,itemId=s.nid()) for x in q['items']]; s.mid=s.mid+1; s.i=q.get('startIndex',0); s.t=q.get('startTime',p.get('currentTime',0)); s.at=time.time(); s.st='PLAYING' if p.get('autoplay',True) else 'PAUSED'; s.rep=q.get('repeatMode','REPEAT_OFF'); s.idle=None
                    elif p.get('mediaSessionId')!=s.mid or s.st=='IDLE': re(ns,{'type':'INVALID_REQUEST','reason':'INVALID_MEDIA_SESSION_ID','requestId':rid}); continue
                    elif t=='PLAY': s.setst('PLAYING')
                    elif t=='PAUSE': s.setst('PAUSED')
                    elif t=='SEEK': s.t=p['currentTime']; s.at=time.time()
                    elif t=='QUEUE_UPDATE':
                        if 'repeatMode' in p: s.rep=p['repeatMode']
                        if 'jump' in p:
                            j=s.i+p['jump']; s.goto(j%len(s.items) if s.rep=='REPEAT_ALL' else max(0,j))
                        if 'currentItemId' in p: s.goto(next(k for k,x in enumerate(s.items) if x['itemId']==p['currentItemId']))
                    elif t=='QUEUE_REMOVE':
                        cur=s.items[s.i]; s.items=[x for x in s.items if x['itemId'] not in p['itemIds']]; s.i=s.items.index(cur)
                    elif t=='QUEUE_INSERT': s.items+= [dict(x,itemId=s.nid()) for x in p['items']]
                    re(ns,s.mst(rid,t in('LOAD','QUEUE_INSERT','QUEUE_REMOVE','QUEUE_UPDATE'))); s.bm(t!='PAUSE')
        except (asyncio.IncompleteReadError,ConnectionError,ssl.SSLError,OSError): pass
        finally: s.con.pop(w,None); s.log.append('ROZŁĄCZENIE'); w.close()
    _id=0
    def nid(s): s._id+=1; return s._id
    def zamknij(s):
        a=s.app(); 
        if a: s.cast('tp.connection',{'type':'CLOSE'},a['transportId'])
        s.apps=[{'appId':'E8C28D3C','sessionId':'bd-9','transportId':'bd-9'}]; s.stopm(); s.mid=0
    # z testu
    def pilot(s,k):
        async def f():
            if k=='pauza': s.setst('PAUSED' if s.st=='PLAYING' else 'PLAYING'); s.bm(False)
            if k=='nast': s.goto(s.i+1)
            if k=='blad': s.st='IDLE'; s.idle='ERROR'; s.bm()
            if k=='wyjdz': s.zamknij(); s.cast('receiver',s.rst(),'receiver-0')
            if k=='zerwij':
                for w in list(s.con): w.transport.abort()
            if k=='wylacz': s.srv.close(); [w.transport.abort() for w in list(s.con)]
            if k=='wlacz':
                c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain('tv.crt','tv.key'); s.srv=await asyncio.start_server(s.client,'127.0.0.1',s.port,ssl=c)
        s.do(f())
    def cur(s): return s.items[s.i]['media']['customData']['id'] if s.st!='IDLE' and s.items else None
