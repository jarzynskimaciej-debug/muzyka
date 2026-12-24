# Składa wszystko: kotwice (parakeet) + dwa modele CTC → czas każdego słowa, zapis l3/<id>.json i raport
import sys; sys.path.insert(0,"/home/claude/work/teksty"); from silnik import *; from silnik import _v
from difflib import SequenceMatcher
K=json.load(open(D+'kotwice_asr.json')); L=json.load(open(D+'linie.json')); os.makedirs(D+'l3',exist_ok=True)
import functools
@functools.lru_cache(None)
def pod(a,b):
    if a==b: return 1.0
    if min(len(a),len(b))<3: return 0.0
    return SequenceMatcher(None,a,b,autojunk=False).ratio()
def dopas(sl,okn,rz,gran=7,k1=.08):
    """zachłanne NW: słowa tekstu ↔ słowa rozpoznane, z karą za odległość od okna wiersza"""
    n,m=len(sl),len(rz); S=np.zeros((n+1,m+1)); B=np.zeros((n+1,m+1),np.int8); rn=[norm(z[0]) for z in rz]
    for i in range(1,n+1):
        o=okn[i-1]
        for j in range(1,m+1):
            t=rz[j-1][1]; d=0 if o is None else max(o[0]-t,t-o[1],0); s=-9
            if d<gran:
                p=pod(sl[i-1],rn[j-1]); s=(p*2-1)*min(1,.4+len(sl[i-1])*.15)-k1*d if p>=.6 else -9
            c=(S[i-1,j],S[i,j-1],S[i-1,j-1]+s); k=int(np.argmax(c)); S[i,j]=c[k]; B[i,j]=k
    i,j=n,m; out={}
    while i and j:
        if B[i,j]==2:
            out[i-1]=(rz[j-1][1],pod(sl[i-1],rn[j-1])); i-=1; j-=1
        elif B[i,j]==0: i-=1
        else: j-=1
    return out
def syl(w): return max(1,len(re.findall('[aeiouyąęóäöüé]+',w)))
RAP=[]
def licz(i,ids_verbose=False):
    sl,wi,lin=przygotuj(L[i],LICZ.get(i,{})); okn=[lin[w]['o'] for w in wi]
    # 1) kotwice
    # dwa przejścia: czas z napisów bywa przesunięty nawet o kilkanaście sekund, więc najpierw szukamy przesunięcia (dryfu)
    if any(okn):
        P=[dopas(sl,okn,rz,40,.015) for rz in K[i]]; X=[]; Y=[]
        for w in range(len(lin)):
            q=[p[k][0]-okn[k][0] for k in range(len(sl)) if wi[k]==w and lin[w]['o'] for p in P if k in p and p[k][1]>.8 and len(sl[k])>=3]
            ile=len({k for k in range(len(sl)) if wi[k]==w for p in P if k in p and p[k][1]>.8})
            if len(q)>=3 and ile>=2: X.append(w); Y.append(float(np.median(q))-(lin[w]['o'][1]-lin[w]['o'][0])*.35)
        if len(X)>=5:
            Y=np.array(Y); Z=np.array([np.median(Y[max(0,j-2):j+3]) for j in range(len(Y))]); dd=lambda w: float(np.interp(w,X,Z))
            okn=[(o[0]+dd(w),o[1]+dd(w)) if o else None for o,w in zip(okn,wi)]
            for w,l in enumerate(lin): l['o0']=l['o']; l['o']=(l['o'][0]+dd(w),l['o'][1]+dd(w)) if l['o'] else None
            if '-v' in sys.argv: print('dryf',[round(dd(w),1) for w in range(len(lin))])
    P=[dopas(sl,okn,rz,6) for rz in K[i]]; kot={}
    for k in range(len(sl)):
        c=sorted(p[k] for p in P if k in p)
        if not c: continue
        best=None
        for t,_ in c:
            g=[(u,q) for u,q in c if abs(u-t)<=.35]; w=sum(q for _,q in g)
            if best is None or w>best[0]: best=(w,float(np.median([u for u,_ in g])),len(g))
        if best[2]>=2 or (best[0]>=.95 and len(sl[k])>=5): kot[k]=(best[1],best[0])
    # monotoniczność kotwic (najdłuższy rosnący podciąg ważony)
    ks=sorted(kot); f={}; pr={}
    for a in ks:
        f[a]=kot[a][1]; pr[a]=None
        for b in ks:
            if b<a and kot[b][0]<kot[a][0]-.04*(a-b) and f[b]+kot[a][1]>f[a]: f[a]=f[b]+kot[a][1]; pr[a]=b
    if ks:
        a=max(ks,key=lambda z:f[z]); keep=[]
        while a is not None: keep.append(a); a=pr[a]
        kot={a:kot[a] for a in keep}
    # 2) okna słów: kotwica ±0.3 s, inaczej okno wiersza, przycięte do sąsiednich kotwic
    okw=[]
    for k in range(len(sl)):
        if k in kot: t=kot[k][0]; okw.append((t-.25,t+.45+.09*len(sl[k])))
        else:
            o=okn[k]; lo=max([kot[a][0] for a in kot if a<k],default=0); hi=min([kot[a][0] for a in kot if a>k],default=1e4)
            okw.append((max(o[0]-1,lo) if o else lo, min(o[1]+2.5,hi) if o else hi))
    okw=[(a,max(a+.1,b)) for a,b in okw]; wyn={}
    for m in (nemo,omni):
        lp=[np.load(p) for p in (D+f'lp2/{i}_{m.n}_{z}.npy' for z in ('glos','wav')) if os.path.exists(p)]
        if not lp: wyn[m.n]=[(None,None,0)]*len(sl); continue
        n=min(map(len,lp)); LP=lp[0] if len(lp)==1 else np.logaddexp(lp[0][:n],lp[1][:n]+np.log(.4))-np.log(1.4)
        # każde słowo ma własne okno
        wyn[m.n]=viterbi(m,LP,sl,wi,okw)
    # 3) wybór: zgodne modele/kotwica = pewne
    st=[None]*len(sl); pew=[0]*len(sl)
    for k in range(len(sl)):
        c=[]
        a,b=wyn['omni'][k],wyn['nemo'][k]
        if a[0] is not None and a[2]>.25: c.append((a[0],a[2]*1.1,a[1]))
        if b[0] is not None and b[2]>.25: c.append((b[0]-.02,b[2]*.9,b[1]))
        if k in kot: c.append((kot[k][0]-.02,.6 if kot[k][1]>=1.7 else .35,None))
        if not c: continue
        t=max(c,key=lambda z:sum(q[1] for q in c if abs(q[0]-z[0])<=.22)+.01*z[1]); g=[q for q in c if abs(q[0]-t[0])<=.22]
        # w grupie bierzemy czas z dokładniejszego modelu
        t=max(g,key=lambda z:z[1]); w=sum(q[1] for q in g)
        if w>=.45: st[k]=t[0]; pew[k]=min(1,w)
    return sl,wi,lin,okn,kot,wyn,st,pew
def viterbi(m,LP,sl,wi,okw):
    return dopasuj_okna(m,LP,sl,wi,okw)
def dopasuj_okna(m,LP,slowa,wiersz,okw,kara=2.5,sila=1.2):
    txt='';gr=[0]
    for w in slowa: txt+=' '+w; gr.append(len(txt))
    P=len(txt)+1; pw=np.repeat(np.arange(len(slowa)),np.diff(gr))
    arc=[(p,p+l,t) for p in range(len(txt)) for l in range(1,min(m.maxl,len(txt)-p)+1) for t in m.byt.get(txt[p:p+l],[])]
    A=np.array(sorted(arc,key=lambda a:a[1]),np.int32); src,dst,tok=[np.ascontiguousarray(z) for z in A.T]
    nb=LP.copy(); nb[:,m.bl]=-99; G=(nb.max(1)-kara).astype(np.float32); pun=(LP[:,m.pun].max(1) if m.pun else np.full(len(LP),-99)).astype(np.float32)
    gar=np.zeros(P,np.uint8); gar[0]=gar[-1]=1
    for k in range(len(slowa)):
        if k+1==len(slowa) or wiersz[k+1]!=wiersz[k]: gar[gr[k+1]]=1
    wrd=np.zeros(P,np.uint8); wrd[gr]=1; T=len(LP); out=np.zeros(T,np.int32); LP=np.ascontiguousarray(LP,np.float32)
    nw=len(slowa); t=np.arange(T)*m.dt; pen=np.zeros((T,nw),np.float32)
    for w,(a,b) in enumerate(okw): d=np.maximum(np.maximum(a-t,t-b),0); pen[:,w]=-sila*np.minimum(d*3,14)
    lin=np.array([pw[s] for s in src],np.int32)
    _v.vit(ptr(LP),T,LP.shape[1],len(A),ptr(src),ptr(dst),ptr(tok),P,ptr(gar),ptr(wrd),ptr(G),ptr(pun),m.bl,ptr(np.ascontiguousarray(pen)),nw,ptr(lin),ptr(out))
    W=[[None,None,[]] for _ in slowa]; pr=None
    for f in range(T):
        a=out[f]
        if a<0: pr=None; continue
        if not txt[src[a]:dst[a]].strip(): pr=a; continue
        w=W[pw[src[a]]]; w[0]=f if w[0] is None else w[0]; w[1]=f+1; v=LP[f,tok[a]]
        if a!=pr: w[2].append(v)
        else: w[2][-1]=max(w[2][-1],v)
        pr=a
    return [(w[0]*m.dt,w[1]*m.dt,float(np.exp(np.mean(np.maximum(w[2],-8))))) if w[0] is not None else (None,None,0) for w in W]
LICZ={}
# czasy odczytane ręcznie z rozpoznanych słów tam, gdzie automat nie miał pewności: {utwór: {nr wiersza: [czas kolejnych słów]}}
RECZNE={'tf67c98fda4':{10:[55.3,56.2,56.7,60.7,62.4],11:[62.9,63.8,64.3,68.2,69.1,70.0],22:[108.6,109.5,110.0,114.0,115.7],23:[116.2,117.1,117.6,121.5,122.4,123.3],
  28:[137.4,138.1,138.7,138.9,139.2],29:[140.4,140.8,141.1,142.0,142.2,142.9],30:[145.9,146.8,148.0,148.4,148.6],31:[150.0,150.7,150.9,151.4,152.2],32:[154.5,155.4,155.9,159.9,161.6],33:[162.1,163.0,163.5,167.4,168.3,169.2]},
 'tbc677ce6aa':{14:[57.8,58.2,58.5,58.8,59.2,59.7],15:[60.9,61.3,61.6,61.9,62.3,62.8],16:[66.6,67.6,68.55,68.8]},
 'tc27eb84ecb':{35:[124.9,125.7,126.4,127.1],36:[128.0,128.4,128.8,129.7,130.5],37:[131.3,131.7,132.1,132.6,133.0]},
 'te45ab5ae6f':{36:[109.4,109.8,110.5,111.0],37:[111.5,112.0,112.6,112.8,113.0,113.2],38:[113.8,114.1,114.3,115.0],39:[115.5,115.8,116.1,116.6,116.9,117.1],40:[117.5,117.9,118.2,119.0],41:[119.4,119.7,119.95,120.6,120.95,121.2],42:[121.7]},
 'tbdc7ec4074':{7:[45.2,46.7,47.9,48.3],9:[53.9],10:[56.7],11:[59.9],26:[115.3,116.1,116.7,117.4]}}
import soundfile as sf
def energia(i):
    v,r=sf.read(D+f'glos/{i}.wav',dtype='float32',always_2d=True); v=v.mean(1); h=r//100; n=len(v)//h; e=np.sqrt((v[:n*h].reshape(n,h)**2).mean(1)+1e-9)
    e=np.convolve(e,np.ones(5)/5,'same'); return e/np.percentile(e,95)      # co 10 ms
def zloz(i):
    sl,wi,lin,okn,kot,wyn,st,pew=licz(i)
    for w,cz in RECZNE.get(i,{}).items():
        q=[k for k in range(len(sl)) if wi[k]==w]
        for k in q: st[k]=None; pew[k]=0
        for k,t in zip(q,cz): st[k]=t; pew[k]=1
        for k in range(len(sl)):                          # nic wcześniejszego nie może być później (i odwrotnie)
            if st[k] is not None and wi[k]!=w and ((k<q[0] and st[k]>=cz[0]) or (k>q[-1] and st[k]<=cz[-1])): st[k]=None
    E=energia(i); N=len(sl); T=len(E)/100; nl=len(lin); W=[[k for k in range(N) if wi[k]==w] for w in range(nl)]; S=[syl(z) for z in sl]
    las=-1
    for k in range(N):                                   # bez cofania się
        if st[k] is not None:
            if st[k]<las+.04: st[k]=None if pew[k]<.9 else max(st[k],las+.04)
            if st[k] is not None: las=st[k]
    sure=[s is not None for s in st]
    # samotne „pewne” słowo na początku wiersza, daleko od reszty wiersza – nie wierzymy
    for w in range(nl):
        q=[k for k in W[w] if st[k] is not None]
        for a,b in zip(q,q[1:]):
            d=st[b]-st[a]; spodz=sum(S[a:b])*.24
            if d>max(3.2,spodz*3.2) and pew[a]<1: st[a]=None; sure[a]=False
    # dryf napisów względem śpiewu: z wierszy, które mają pewne pierwsze słowo
    dr=[(w,st[W[w][0]]-lin[w]['o'][0]) for w in range(nl) if lin[w]['o'] and st[W[w][0]] is not None]
    dryf=lambda w: float(np.interp(w,[a for a,_ in dr],[b for _,b in dr])) if dr else 0
    tempo=[ (st[k+1]-st[k])/S[k] for k in range(N-1) if st[k] is not None and st[k+1] is not None and wi[k]==wi[k+1]]; sy=float(np.median(tempo)) if tempo else .25
    def skok(t,lo,hi,pro=.3):                             # najbliższy początek głosu
        a,b=int(max(lo,t-pro)*100)+1,int(min(hi,t+pro)*100); 
        if b-a<4: return t
        f=[E[min(len(E)-1,x+4)]-E[max(0,x-4)]-.25*abs(x/100-t) for x in range(a,min(b,len(E)-1))]; x=int(np.argmax(f)); return (a+x)/100 if f[x]>.12 else t
    zgad=[]
    for w in range(nl):
        q=W[w]; f=q[0]
        if st[f] is None:
            prev=max([st[k] for k in range(f) if st[k] is not None],default=0); pk=max([k for k in range(f) if st[k] is not None],default=None)
            lo=prev+(sum(S[pk:f])*sy*.55 if pk is not None else 0); g=next((k for k in q if st[k] is not None),None)
            nx=next((k for k in range(f,N) if st[k] is not None),None); hi=(st[nx]-sum(S[f:nx])*sy*.5) if nx is not None else T-.5
            if g is not None: t=st[g]-sum(S[f:g])*sy*1.0
            elif lin[w]['o']: t=lin[w]['o'][0]+dryf(w)
            else: t=lo+(hi-lo)*(sum(S[pk+1:f]) if pk is not None else 0)/max(1,sum(S[(pk+1 if pk is not None else 0):nx or N]))
            t=min(max(t,lo),max(lo,hi)); st[f]=skok(t,lo,max(lo+.05,hi)); zgad.append(w)
    # środek wiersza: po sylabach między znanymi słowami
    for w in range(nl):
        q=W[w]; nast=st[W[w+1][0]] if w+1<nl else T-.2
        zn=[k for k in q if st[k] is not None]
        for a,b in zip(zn,zn[1:]):
            for k in range(a+1,b): st[k]=st[a]+(st[b]-st[a])*sum(S[a:k])/sum(S[a:b])
        a=zn[-1]; r=[k for k in q if k>a]
        if r:
            n=sum(S[a:q[-1]+1]); kr=min(sy*1.15,(nast-st[a]-.05)/n)
            for k in r: st[k]=st[a]+kr*sum(S[a:k])
    for k in range(1,N): st[k]=max(st[k],st[k-1]+.05)
    out=[]
    for w in range(nl):
        q=W[w]; nast=st[W[w+1][0]] if w+1<nl else T; ws=[]
        for k in q:
            if k!=q[-1]: e=min(st[k+1],st[k]+max(1.1,S[k]*.75))
            else:                                            # ostatnie słowo: dopóki słychać głos
                e=st[k]+max(.22,S[k]*sy*.8); x=int(e*100); 
                while x<len(E)-1 and x<(st[k]+2.6)*100 and E[x]>.22: x+=1
                e=min(max(e,x/100),max(st[k]+.12,nast-.02),T-.02)
            ws.append([round(st[k],2),round(max(e,st[k]+.08),2),None])
        for z,(t,_) in zip(ws,lin[w]['w']): z[2]=t
        x=lin[w]['x']; bg=x.startswith('(') and x.rstrip('.!?').endswith(')')
        if sum(c.isupper() for c in x)>6 and not any(c.islower() for c in x):
            for n,z in enumerate(ws): z[2]=z[2].lower() if n or 0 else z[2].capitalize(); z[2]='I' if z[2]=='i' else z[2]
        out.append([ws[0][0],ws[-1][1],ws]+([1] if bg else []))
    json.dump({'v':1,'l':out},open(D+f'l3/{i}.json','w'),ensure_ascii=False)
    r=[abs(wyn['omni'][k][0]-kot[k][0]) for k in kot if wyn['omni'][k][0] is not None and wyn['omni'][k][2]>.3]; r2=[abs(wyn['nemo'][k][0]-kot[k][0]) for k in kot if wyn['nemo'][k][0] is not None and wyn['nemo'][k][2]>.3]
    odch=[round(out[w][0]-lin[w]['o'][0],1) if lin[w]['o'] else None for w in range(nl)]
    print(f'{i} {N} słów, pewnych {sum(sure)/N:.0%}, wierszy zgadywanych (start) {len(zgad)}/{nl}, zgodność modeli mediana {np.median(r) if r else -1:.2f}/{np.median(r2) if r2 else -1:.2f} s, sylaba {sy:.2f}'); return zgad,odch,out,lin,sure
if __name__=='__main__':
    v='-v' in sys.argv
    for i in ([a for a in sys.argv[1:] if a!='-v'] or [z for z in L if z in K]):
        g,o,out,lin,sure=zloz(i)
        if v:
            k=0
            for w,l in enumerate(lin): n=len(l['w']); print(f"{'?' if w in g else ' '} {out[w][0]:7.2f}–{out[w][1]:6.2f} ({o[w]}) "+' '.join(('' if sure[k+j] else '~')+z[2]+f"[{z[0]-out[w][0]:.1f}]" for j,z in enumerate(out[w][2]))); k+=n
