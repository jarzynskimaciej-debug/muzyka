# Obraz dla telewizora: warstwy z Chromium (te same czcionki co aplikacja), klatki z klatki.c, H.264 1080p30
import json,subprocess,sys,os,struct,colorsys,time,io,shutil,numpy as np
from PIL import Image
D='/home/claude/work/teksty/'; O=D+'wideo/'; M=json.load(open(D+'mapa.json')); TY=json.load(open(D+'tytuly.json')); FPS=30
sq="crop='min(iw,ih)':'min(iw,ih)',scale='min(720,iw)':'min(720,ih)'"
def okladka(i,dur):
    p=O+f'ok/{i}.jpg'; os.makedirs(O+'ok',exist_ok=True); f=M[i]
    if os.path.exists(p): return p
    if i=='t0fa00a032f': subprocess.run(['ffmpeg','-v','error','-y','-i','/home/claude/work/okladki/dolej_wody.jpg','-vf',sq,'-q:v','3',p],check=True)
    elif f.endswith('.m4a'): return None
    else: subprocess.run(['ffmpeg','-v','error','-y','-ss',str(min(20,dur/3)),'-i',f,'-frames:v','1','-vf',sq,'-q:v','3',p],check=True)
    return p
def odcien(p):
    d=np.asarray(Image.open(p).convert('RGB').resize((16,16),Image.BOX)).reshape(-1,3).astype(float); mx=d.max(1); mn=d.min(1)
    w=.1+np.where(mx>0,(mx-mn)/np.maximum(mx,1),0)*np.where((mx>25)&(mn<235),1.4,.1); r,g,b=(d*w[:,None]).sum(0)/w.sum()/255
    h,l,s=colorsys.rgb_to_hls(r,g,b); return f'hsl({round(h*360)} {round(min(.7,max(.15,s))*100)}% {round(min(.4,max(.24,l))*100)}%)'
def warstwy(pg,i,dur,L):
    t,a=TY[i]; ok=okladka(i,dur); pg.goto('http://localhost:8765/uklad.html')
    if ok: import base64; src='data:image/jpeg;base64,'+base64.b64encode(open(ok,'rb').read()).decode(); tint=odcien(ok)
    else:
        src=pg.evaluate("""async t=>{await document.fonts.load('800 44px Figtree','A');const P=[['#4b2a6b','#c76a8a'],['#1e3a5f','#4cc2ff'],['#5b2333','#e3b341'],['#1f4d3a','#8fd18c'],['#3d2d1e','#e8a85c'],['#26265c','#9a8cff'],['#4a1f1f','#ff7a66']];let x=2166136261;for(const c of t){x^=c.codePointAt(0);x=Math.imul(x,16777619)}x>>>=0;const [a,b]=P[x%P.length];const c=document.createElement('canvas');c.width=c.height=720;const g=c.getContext('2d');g.scale(1.5,1.5);const q=g.createLinearGradient(0,0,480,480);q.addColorStop(0,a);q.addColorStop(1,b);g.fillStyle=q;g.fillRect(0,0,480,480);g.save();g.globalAlpha=.18;g.fillStyle='#fff';g.translate(250,40);g.scale(11,11);g.fill(new Path2D('M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z'));g.restore();g.fillStyle='#fff';g.font='800 44px Figtree';const l=[];let s='';for(const w of t.split(/\\s+/)){const u=s?s+' '+w:w;if(g.measureText(u).width>400&&s){l.push(s);s=w}else s=u}if(s)l.push(s);l.slice(-4).forEach((v,k,r)=>g.fillText(v,36,440-(r.length-1-k)*50));return c.toDataURL('image/jpeg',.9)}""",t); tint='#3d2d1e'
    pg.evaluate("""async([src,t,a,tint,bez])=>{const T=document.getElementById('tlo');T.style.setProperty('--tint',tint);T.classList.toggle('bez',bez);T.querySelector('.bl').style.backgroundImage=`url(${src})`;const o=T.querySelector('.ok');o.src=src;await o.decode();T.querySelector('h1').textContent=t;T.querySelector('.ty p').textContent=a;await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode().catch(()=>{})))}""",[src,t,a,tint,not L])
    im=Image.open(io.BytesIO(pg.locator('#tlo').screenshot())).convert('RGB'); assert im.size==(1920,1080); open('/tmp/tlo.rgb','wb').write(im.tobytes())
    pas=pg.evaluate("(()=>{const a=document.querySelector('.pasek').getBoundingClientRect(),b=document.getElementById('tlo').getBoundingClientRect();return [a.x-b.x,a.y-b.y,a.width,a.height].map(Math.round)})()")
    if not L: open('/tmp/txt.gray','wb').close(); open('/tmp/uklad.bin','wb').write(struct.pack('<i',0)); return pas,(1080,0)
    # te same przerwy z kropkami co w teksty.js
    it=[];end=0
    for l in L:
        a,b,w=l[:3]
        if a-end>(7 if it else 4): g0,g1=end+(.6 if it else 0),a-.35; it.append({'gap':1,'a':g0,'b':g1})
        it.append({'gap':0,'a':a,'b':b,'w':w,'bg':len(l)>3}); end=b
    box=pg.evaluate("""it=>{const X=document.getElementById('txt');document.getElementById('tlo').remove();X.replaceChildren(...it.map(l=>{const p=document.createElement('p');if(l.gap){p.className='gap';p.append(...[0,1,2].map(()=>document.createElement('i')));return p}if(l.bg)p.className='bg';l.w.forEach((w,k)=>{if(k&&!/-$/.test(l.w[k-1][2]))p.append(' ');const s=document.createElement('span');s.textContent=w[2];p.append(s)});return p}));
      const o=X.getBoundingClientRect(),r=e=>{const b=e.getBoundingClientRect();return [Math.floor(b.x-o.x)-1,Math.ceil(b.right-o.x)+1,Math.floor(b.y-o.y),Math.ceil(b.bottom-o.y)]};return [...X.children].map(p=>({l:r(p),w:[...p.children].map(r)}))}""",it)
    im=Image.open(io.BytesIO(pg.locator('#txt').screenshot())).convert('L'); W,H=im.size; open('/tmp/txt.gray','wb').write(im.tobytes()); o=struct.pack('<i',len(it))
    for l,b in zip(it,box):
        n=len(b['w']); o+=struct.pack('<4i2f',n,l['gap'],b['l'][2],min(H,b['l'][3]),l['a'],l['b'])
        for k,q in enumerate(b['w']):
            if l['gap']: d=(l['b']-l['a'])/3; s,e=l['a']+k*d,l['a']+(k+1)*d
            else: s,e=l['w'][k][:2]
            o+=struct.pack('<4i2f',max(0,q[0]),min(W,q[1]),max(0,q[2]),min(H,q[3]),s,e)
    open('/tmp/uklad.bin','wb').write(o); return pas,(W,H)
def koduj(i,dur,pas,wh,crf=27,out=None):
    out=out or O+f'v/{i}.mp4'; os.makedirs(O+'v',exist_ok=True)
    a=subprocess.Popen([O+'klatki','/tmp/tlo.rgb',*map(str,pas),'/tmp/txt.gray',str(wh[0]),str(wh[1]),'/tmp/uklad.bin',f'{dur:.3f}',str(FPS)],stdout=subprocess.PIPE)
    subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s','1920x1080','-r',str(FPS),'-i','-','-c:v','libx264','-preset','veryfast','-tune','animation','-crf',str(crf),'-profile:v','high','-level','4.0','-g','240','-keyint_min','30','-bf','2','-x264-params','scenecut=0:aq-mode=3','-maxrate','4M','-bufsize','8M','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv','-movflags','+faststart',out],stdin=a.stdout,check=True); a.stdout.close(); assert a.wait()==0
    return out
def zrob(ids,teksty):
    from playwright.sync_api import sync_playwright
    shutil.copy(O+'uklad.html',os.environ.get('STRONA','/home/claude/work/testsite')+'/uklad.html')   # strona na localhost:8765
    with sync_playwright() as pw:
        b=pw.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080})
        for i in ids:
            t0=time.time(); dur=float(subprocess.run(['ffprobe','-v','error','-select_streams','a:0','-show_entries','stream=duration','-of','csv=p=0',M[i]],capture_output=True,text=True).stdout.strip().split('\n')[0])
            p=teksty(i); L=json.load(open(p))['l'] if p else None
            pas,wh=warstwy(pg,i,dur,L); o=koduj(i,dur,pas,wh); print(i,TY[i][0],round(dur,1),'s | obraz',round(os.path.getsize(o)/1e6,2),'MB |',round(time.time()-t0),'s',flush=True)
        b.close()
if __name__=='__main__':
    zrob(sys.argv[2:],lambda i:(sys.argv[1] if sys.argv[1]!='-' else None))
