import json,subprocess,sys,os
# bez argumentów: wszystkie; z id: tylko ten utwór, reszta linie.json bez zmian
M=json.load(open('mapa.json')); out=json.load(open('linie.json')) if os.path.exists('linie.json') else {}
if sys.argv[1:]: M={i:M[i] for i in sys.argv[1:]}
def sek(a): h,m,s=a.strip().replace(',','.').split(':'); return int(h)*3600+int(m)*60+float(s)
for i,f in M.items():
    t=subprocess.run(['ffmpeg','-v','error','-i',f,'-map','0:s:0','-f','srt','-'],capture_output=True,text=True).stdout
    if os.path.exists(f'txt/{i}.txt'): out[i]=[{'t':None,'e':None,'x':z.strip()} for z in open(f'txt/{i}.txt') if z.strip()]; continue
    if not t.strip(): continue
    L=[]; T={}; n=0; bad=0
    for b in t.strip().split('\n\n'):
        r=b.split('\n'); a,e=map(sek,r[1].split(' --> '))
        w=[x.replace('♪','').strip() for x in r[2:]]; w=[x for x in w if x]
        if not w: continue
        k=next((k for k in range(min(len(L),len(w)),-1,-1) if L[len(L)-k:]==w[:k]),0); st=len(L)-k; L+=w[k:]
        cur=0 if n==0 else st+1
        if cur in T or cur>=len(L): bad+=1; cur=min(st+len(w)-1,len(L)-1)
        T.setdefault(cur,(round(a,2),round(e,2))); n+=1
    out[i]=[{'t':T.get(j,(None,None))[0],'e':T.get(j,(None,None))[1],'x':x} for j,x in enumerate(L)]
    print(i,len(L),'wierszy',n,'napisów; bez czasu:',sum(1 for z in out[i] if z['t'] is None),'dziwnych',bad)
json.dump(out,open('linie.json','w'),ensure_ascii=False,indent=1)
