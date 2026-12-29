# Fale: z rozdzielonych ścieżek robi dane do rysowania. 20 klatek/s, 5 bajtów na klatkę:
# [wysokość melodii (0 = cisza, inaczej (midi-30)*4)], [głośność melodii 0-255], [6 strun gitary po 4 bity: siła szarpnięcia]
import sys,os,json,numpy as np,soundfile as sf,librosa,scipy.ndimage as nd,scipy.signal as sg
FPS=20; SR=22050; HOP=SR//FPS//2   # liczymy 40/s, zapisujemy 20/s
def env(x,h=HOP):
    r=librosa.feature.rms(y=x,frame_length=2048,hop_length=h)[0]; return r
def melodia(m):
    f=librosa.yin(m,fmin=65,fmax=1400,sr=SR,frame_length=2048,hop_length=HOP,trough_threshold=.15)
    S=np.abs(librosa.stft(m,n_fft=4096,hop_length=HOP))**2; fr=librosa.fft_frequencies(sr=SR,n_fft=4096); n=min(len(f),S.shape[1]); f=f[:n]; S=S[:,:n]
    r=env(m)[:n]; tot=S[(fr>60)&(fr<5000)].sum(0)+1e-9
    # ile energii siedzi w harmonicznych znalezionej wysokości
    h=np.zeros(n)
    for k in range(1,9):
        b=np.clip(np.round(f*k/fr[1]).astype(int),0,len(fr)-3)
        for d in (-1,0,1,2): h+=S[np.clip(b+d,0,len(fr)-1),np.arange(n)]*(f*k<5000)
    return f,np.clip(h/tot,0,1),r
def prowadzaca(x):
    # najwyraźniejszy śpiewny głos gitary (albo innego instrumentu): najmocniejsza nuta w każdej chwili, bez skakania
    C=np.abs(librosa.cqt(x,sr=SR,hop_length=HOP,fmin=librosa.note_to_hz('E3'),n_bins=44,bins_per_octave=12)); b=np.zeros_like(C)
    b[12:]+=.55*C[:-12]; b[19:]+=.4*C[:-19]; b[24:]+=.35*C[:-24]
    A=np.maximum(0,C-b)*np.linspace(.8,1.25,44)[:,None]; A=nd.gaussian_filter1d(A,2,axis=1); L=np.log(A/(A.max(0)+1e-9)+.02)
    n=A.shape[1]; k=np.arange(44); T=-.22*np.minimum(np.abs(k[:,None]-k[None,:]),9)-.5*(k[:,None]!=k[None,:]); D=L[:,0]; P=np.zeros((n,44),np.int16)
    for i in range(1,n): W=D[None,:]+T; P[i]=W.argmax(1); D=W.max(1)+L[:,i]
    w=np.zeros(n,int); w[-1]=D.argmax()
    for i in range(n-1,0,-1): w[i-1]=P[i][w[i]]
    return 52.0+w
def struny(g,ref):
    # sześć strun = sześć zakresów wysokości podstawowych dźwięków gitary
    gr=[70,112,150,200,250,335,900]; out=[]
    S=np.abs(librosa.stft(g,n_fft=2048,hop_length=HOP)); fr=librosa.fft_frequencies(sr=SR,n_fft=2048)
    for a,b in zip(gr,gr[1:]):
        e=S[(fr>=a)&(fr<b)].max(0); l=np.log1p(e/ref*60); d=np.maximum(0,l-nd.minimum_filter1d(np.roll(l,3),5)); d[:3]=0
        p,_=sg.find_peaks(d,height=.35,distance=4,prominence=.2); o=np.zeros(len(d)); o[p]=np.clip(d[p]*.8,0,3)*np.clip(l[np.minimum(p+2,len(l)-1)]/2.2,.25,1.3); out.append(o)
    return np.array(out)
def zrob(m,g,typ=0):
    n0=max(len(m),len(g)); m=np.pad(m,(0,n0-len(m))); g=np.pad(g,(0,n0-len(g))); mix=m+g
    rm=np.sqrt((m**2).mean()); rg=np.sqrt((g**2).mean())
    f,h,r=melodia(m); n=len(f); ref=np.percentile(r,97)+1e-6; rgk=env(g)[:n]; refg=np.percentile(rgk,97)+1e-6
    L=np.clip(r[:n]/ref,0,1.25); ok=(L>.045)&(h>.35)&(r[:n]>.1*refg)
    if rm<.12*np.sqrt((mix**2).mean()): ok[:]=False; typ=2     # nikt nie prowadzi oprócz gitary
    midi=librosa.hz_to_midi(np.maximum(f,1)); mm=np.where(ok,midi,np.nan)
    nm=lambda v:np.nanmedian(v) if np.isfinite(v).any() else np.nan
    med=nd.generic_filter(mm,nm,size=21)
    for s in (12,-12,24,-24,19,-19): jj=(np.abs(mm+s-med)<3.5)&(np.abs(mm-med)>8); mm=np.where(jj,mm+s,mm)
    mm=np.where(np.abs(mm-med)>9,np.nan,mm); q=nd.generic_filter(mm,lambda v:np.nanmedian(v) if np.isfinite(v).sum()>1 else np.nan,size=5)
    gosc=nd.binary_closing(np.isfinite(q),iterations=16); gosc=nd.binary_opening(gosc,iterations=8)   # gdzie gra saksofon albo głos
    idx=np.arange(n); good=np.isfinite(q)&gosc; w=prowadzaca(g)[:n]; w=np.pad(w,(0,n-len(w)),mode='edge') if len(w)<n else w
    qs=np.interp(idx,idx[good],q[good]) if good.any() else w
    q=np.where(gosc,qs,w); q=nd.gaussian_filter1d(q,2.2)
    lg=np.clip(rgk/refg,0,1.25)*.85; lev=np.where(gosc,np.where(ok,L,L*.4),lg); lev=nd.gaussian_filter1d(lev,2); good=np.ones(1,bool)
    G=struny(g,np.percentile(np.abs(librosa.stft(g,n_fft=2048,hop_length=HOP)).max(0),90)+1e-6)
    n=min(len(q),G.shape[1])//2; B=np.zeros((n,5),np.uint8)
    P=q[:2*n].reshape(n,2).mean(1); LV=lev[:2*n].reshape(n,2).max(1); GG=G[:,:2*n].reshape(6,n,2).max(2)
    B[:,0]=np.clip(np.round((P-30)*4),1,255) if good.any() else 0; B[:,1]=np.clip(LV/1.25*255,0,255)
    N=np.clip(np.round(GG/ (np.percentile(GG[GG>0],95)+1e-6 if (GG>0).any() else 1)*15),0,15).astype(np.uint8)
    for k in range(3): B[:,2+k]=N[2*k]*16+N[2*k+1]
    return bytes([70,65,76,65,1,FPS,typ,0])+B.tobytes(),dict(typ=typ,klatki=n,rm=round(float(rm/rg if rg else 9),2),szarpniecia=int((N>0).sum()),gosc=round(float(gosc.mean()),2))
if __name__=='__main__':
    D='/home/claude/work/fale/'; os.makedirs(D+'dane',exist_ok=True)
    for i in sys.argv[1:]:
        m,_=sf.read(D+f'st/{i}.m.flac'); g,_=sf.read(D+f'st/{i}.g.flac'); b,s=zrob(m.astype(np.float32),g.astype(np.float32)); open(D+f'dane/{i}.f','wb').write(b); print(i,s,len(b))
