# Czas każdego słowa: dwa modele mowy, kratownica CTC + Viterbi, podpowiedź z czasu wierszy w napisach
import json,subprocess,re,os,ctypes,numpy as np,onnxruntime as ort
import importlib.util
D='/home/claude/work/teksty/'
_s=importlib.util.spec_from_file_location('dop',D+'dopasuj.py'); dop=importlib.util.module_from_spec(_s); _s.loader.exec_module(dop)
subprocess.run(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC','-o',D+'vit2.so',D+'vit2.c'],check=True)
_v=ctypes.CDLL(D+'vit2.so'); _v.vit.restype=ctypes.c_float
ptr=lambda a:a.ctypes.data_as(ctypes.c_void_p)
class Model: pass
def slownik(m):
    m.byt={}
    for i,t in m.tok.items():
        if t and i!=m.bl: m.byt.setdefault(t,[]).append(i)
    m.maxl=max(map(len,m.byt)); m.pun=[i for t in '.,?!' for i in m.byt.get(t,[])]
nemo=Model(); nemo.n='nemo'; nemo.dt=.08; nemo.bl=2560; nemo.tok={i:(t.replace('▁',' ').lower() if i>1 or t=='▁' else '') for i,t in dop.TOK.items() if t!='<unk>'}; slownik(nemo); nemo.lp=lambda x: dop.logp(x)
OM=D+'modele/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/'
omni=Model(); omni.n='omni'; omni.dt=.02
_t={}
for l in open(OM+'tokens.txt',encoding='utf8'):
    a,b=l.rstrip('\n').rsplit(' ',1); _t[int(b)]=a
_lit="aąbcćdeęfghijklłmnńoópqrsśtuvwxyzźżäöüéèêà'"
_id=[0]+[i for i,t in _t.items() if t in _lit and len(t)==1]+[4]; omni.bl=0; omni.tok={k:('' if k==0 else ' ' if i==4 else _t[i]) for k,i in enumerate(_id)}; slownik(omni)
_o=None
def olp(x,win=30,kr=20):
    global _o
    if _o is None:
        o=ort.SessionOptions(); o.intra_op_num_threads=2; _o=ort.InferenceSession(OM+'model.int8.onnx',o,providers=['CPUExecutionProvider'])
    r=16000; T=len(x)//320+2; out=np.full((T,len(_id)),-12,np.float32); out[:,0]=0; a=0
    while a*r<len(x):
        y=x[a*r:(a+win)*r]
        if len(y)<r//2: break
        y=(y-y.mean())/(y.std()+1e-5); g=_o.run(None,{'x':y[None].astype(np.float32)})[0][0]; g=g[:,_id]; g=g-np.log(np.exp(g-g.max(1,keepdims=True)).sum(1,keepdims=True))-g.max(1,keepdims=True)
        t0=a*50; m=(win-kr)*25; s=0 if a==0 else m; e=min(len(g),T-t0); out[t0+s:t0+e]=g[s:e]
        if (a+win)*r>=len(x): break
        a+=kr
    return out
omni.lp=olp
def dopasuj(m,LP,slowa,wiersz,okna,kara=2.5,wolno=1.0,sila=.6):
    """wiersz[k] – numer wiersza słowa k; okna[w]=(od,do) z napisów albo None → [(start,koniec,pewność)]"""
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
    nw=max(wiersz)+1; t=np.arange(T)*m.dt; pen=np.zeros((T,nw),np.float32)
    for w in range(nw):
        if okna and okna[w]: a,b=okna[w]; d=np.maximum(np.maximum(a-t,t-b),0); pen[:,w]=-sila*np.minimum(np.maximum(d-wolno,0),12)
    lin=np.array([wiersz[pw[s]] for s in src],np.int32)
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
def greedy(m,LP):
    o='';p=-1
    for k in LP.argmax(1):
        if k!=p and k!=m.bl: o+=m.tok[int(k)]
        p=k
    return re.sub(' +',' ',o)
norm=dop.norm; dzwiek=dop.dzwiek
def przygotuj(ln,licz={}):
    sl=[];wi=[];lin=[]
    for l in ln:
        x=re.sub(r'^\[[\d.]+:?\s*\]\s*','',l['x']).strip(); W2=[]; a=len(sl)
        for z in re.sub(r'(?<=\w)-(?=\w)','- ',x).split():
            n=norm(z); n=licz.get(n,n)
            if n: W2.append([z,len(sl)]); sl.append(n); wi.append(len(lin))
            elif W2: W2[-1][0]+=' '+z
        if W2: lin.append({'x':x,'w':W2,'o':(l['t'],l['e']) if l.get('e') else None})
    return sl,wi,lin
