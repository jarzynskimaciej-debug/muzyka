import sys; sys.path.insert(0,'/home/claude/work/teksty'); from silnik import *
import time
L=json.load(open(D+'linie.json')); EN={'t87704a15c6','t223296e7fb','td5fbfeed31','t774caa7038','te04952a039'}
for m,zs in ((nemo,('glos','wav')),(omni,('glos',))):
    for i in L:
        if m is omni and i in EN: continue
        for z in zs:
            p=D+f'lp2/{i}_{m.n}_{z}.npy'
            if not os.path.exists(p): t=time.time(); np.save(p,m.lp(dzwiek(D+f'{z}/{i}.wav'))); print(i,m.n,z,round(time.time()-t),flush=True)
