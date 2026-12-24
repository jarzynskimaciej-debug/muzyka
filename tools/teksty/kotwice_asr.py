# Parakeet w kilku przejściach → rozpoznane słowa z czasem (do kotwic)
import sys
src=open('/home/claude/work/teksty/asr.py').read(); exec(src[:src.index('wh=lambda')]+src[src.index('pk=S.'):src.index('def kawalki')])
L=json.load(open(D+'linie.json')); R={}; pl=D+'kotwice_asr.json'
if os.path.exists(pl): R=json.load(open(pl))
wav=lambda p: np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar','16000','-f','f32le','-'],capture_output=True).stdout,np.float32).copy()
def slowa(tok,ts,a):
    o=[]
    for k,t in zip(tok,ts):
        if k.startswith((' ','▁')) or not o: o.append([k.strip(' ▁'),round(a+t,2)])
        else: o[-1][0]+=k
    return [z for z in o if z[0]]
for i in L:
    if i in R: continue
    t=time.time(); g=wav(D+f'glos/{i}.wav'); w=wav(D+f'wav/{i}.wav'); n=min(len(g),len(w)); g,w=g[:n],w[:n]; o=[]
    for x,dl,of in ((w,12,0),(w,12,6),(g+.35*w,9,0),(g,12,3)):
        p=[]
        for a in range(-of*16000,n,dl*16000):
            y=x[max(0,a):a+dl*16000]
            if len(y)<8000: continue
            s=pk.create_stream(); s.accept_waveform(16000,y); pk.decode_stream(s); p+=slowa(s.result.tokens,s.result.timestamps,max(0,a)/16000)
        o.append(p)
    R[i]=o; json.dump(R,open(pl,'w'),ensure_ascii=False); print(i,round(time.time()-t),[len(p) for p in o],flush=True)
