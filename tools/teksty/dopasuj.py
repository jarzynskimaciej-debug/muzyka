# Czas każdego słowa: kratownica CTC (dowolny podział słowa na tokeny modelu) + Viterbi po wydzielonym głosie
import json,subprocess,sys,re,numpy as np,onnxruntime as ort,os
D='/home/claude/work/teksty/'; MD=D+'modele/sherpa-onnx-nemo-fast-conformer-ctc-be-de-en-es-fr-hr-it-pl-ru-uk-20k/'
TOK={}
for l in open(MD+'tokens.txt',encoding='utf8'):
    a,b=l.rstrip('\n').rsplit(' ',1); TOK[int(b)]=a
N=len(TOK); BL=2560
_s=None
def ses():
    global _s
    if _s is None:
        o=ort.SessionOptions(); o.intra_op_num_threads=2; _s=ort.InferenceSession(MD+'model.onnx',o,providers=['CPUExecutionProvider'])
    return _s
def mel(n_fft=512,sr=16000,n=80):
    f=lambda h: np.where(np.asarray(h)>=1000,15+np.log(np.maximum(h,1e-9)/1000)*27/np.log(6.4),np.asarray(h)*3/200)
    g=lambda m: np.where(m>=15,1000*np.exp((m-15)*np.log(6.4)/27),m*200/3)
    p=g(np.linspace(f(0),f(sr/2),n+2)); k=np.fft.rfftfreq(n_fft,1/sr); W=np.zeros((n,len(k)))
    for i in range(n): W[i]=np.maximum(0,np.minimum((k-p[i])/(p[i+1]-p[i]),(p[i+2]-k)/(p[i+2]-p[i+1])))*2/(p[i+2]-p[i])
    return W.astype(np.float32)
MEL=mel(); WIN=np.zeros(512,np.float32); WIN[56:456]=np.hanning(400)
def cechy(x):
    x=np.append(x[0],x[1:]-0.97*x[:-1]).astype(np.float32); x=np.pad(x,256,mode='constant'); n=1+(len(x)-512)//160
    ix=np.arange(512)[None]+160*np.arange(n)[:,None]; S=np.abs(np.fft.rfft(x[ix]*WIN,axis=1)).astype(np.float32)**2
    F=np.log(S@MEL.T+2**-24); return ((F-F.mean(0))/(F.std(0,ddof=1)+1e-5)).T
def logp(x,win=24,kr=16):
    # okna 24 s co 16 s, z każdego bierzemy środek
    r=16000; T=int(np.ceil(len(x)/1280)); out=np.full((T,N),-20,np.float32); a=0
    while True:
        y=x[a*r:(a+win)*r]
        if len(y)<r//2: break
        F=cechy(y); L=ses().run(None,{'audio_signal':F[None].astype(np.float32),'length':np.array([F.shape[1]],np.int64)})[0][0]
        t0=a*r//1280; m=int((win-kr)/2*r/1280); s=0 if a==0 else m; e=min(len(L),T-t0); out[t0+s:t0+e]=L[s:e]
        if (a+win)*r>=len(x): break
        a+=kr
    return out
def dzwiek(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32).copy()
LOW={i:t.replace('▁',' ').lower() for i,t in TOK.items()}
BYT={}
for i,t in LOW.items():
    if i>1 and t not in ('','<unk>') and i!=BL: BYT.setdefault(t,[]).append(i)
MAXL=max(map(len,BYT)); PUN=[i for t in '.,?!' for i in BYT.get(t,[])]
norm=lambda w: re.sub(r"[^0-9a-ząćęłńóśźżäöüßéèêà']",'',w.lower().replace('’',"'"))
import ctypes
_v=ctypes.CDLL(D+'vit.so'); _v.vit.restype=ctypes.c_float
def ptr(a): return a.ctypes.data_as(ctypes.c_void_p)
def dopasuj(LP,slowa,koniec_wiersza,kara=2.5):
    """slowa: wymowa słów małymi literami; koniec_wiersza: indeksy słów kończących wiersz → [(start,koniec,pewność)] w sekundach"""
    txt=''; gr=[0]
    for w in slowa: txt+=' '+w; gr.append(len(txt))
    P=len(txt)+1
    arc=[(p,p+l,t) for p in range(len(txt)) for l in range(1,min(MAXL,len(txt)-p)+1) for t in BYT.get(txt[p:p+l],[])]
    A=np.array(sorted(arc,key=lambda a:a[1]),np.int32); src,dst,tok=[np.ascontiguousarray(z) for z in A.T]
    nb=LP.copy(); nb[:,BL]=-99; G=(nb.max(1)-kara).astype(np.float32); pun=LP[:,PUN].max(1).astype(np.float32)
    gar=np.zeros(P,np.uint8); gar[0]=gar[-1]=1
    for k in koniec_wiersza: gar[gr[k+1]]=1
    wrd=np.zeros(P,np.uint8); wrd[gr]=1; T=len(LP); out=np.zeros(T,np.int32); LP=np.ascontiguousarray(LP,np.float32)
    sc=_v.vit(ptr(LP),T,N,len(A),ptr(src),ptr(dst),ptr(tok),P,ptr(gar),ptr(wrd),ptr(G),ptr(pun),BL,ptr(out))
    pocz=np.repeat(np.arange(len(slowa)),np.diff(gr)); W=[[None,None,[]] for _ in slowa]; pr=None
    for t in range(T):
        a=out[t]
        if a<0: pr=None; continue
        k=pocz[src[a]]; w=W[k]; w[0]=t if w[0] is None else w[0]; w[1]=t+1
        if a!=pr: w[2].append(LP[t,tok[a]])
        else: w[2][-1]=max(w[2][-1],LP[t,tok[a]])
        pr=a
    return [(w[0]*.08,w[1]*.08,float(np.exp(np.mean(w[2])))) if w[0] is not None else (None,None,0) for w in W],float(sc)
def greedy(LP,a=0,b=None):
    o='';p=-1
    for t in range(int(a/.08),len(LP) if b is None else int(b/.08)):
        k=int(LP[t].argmax())
        if k!=p and k!=BL: o+=TOK[k]
        p=k
    return o.replace('▁',' ')
