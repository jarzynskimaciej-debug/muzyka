import sys; sys.path.insert(0,'/home/claude/work/teksty'); from gotowe import *
import io,contextlib
for i in sys.argv[1:]:
    b=io.StringIO()
    with contextlib.redirect_stdout(b): g,o,out,lin,sure=zloz(i)
    print('=====',i,TY[i] if 0 else ''); w=0
    while w<len(lin):
        if w in g:
            z=w
            while z+1 in g or z+2 in g: z+=1
            if z-w>=1:
                a=out[w-1][0] if w else 0; c=out[min(z+1,len(out)-1)][1]
                print(f'-- wiersze {w}–{z}:'); [print(f"   {j:2d}{'?' if j in g else ' '} {out[j][0]:6.1f} {lin[j]['x'][:60]}") for j in range(max(0,w-1),min(len(lin),z+2))]
                for p in K[i][:4]: print('     >',' '.join(f'{x}@{t:.0f}' if k%4==0 else x for k,(x,t) in enumerate([q for q in p if a-1<=q[1]<=c+1])))
            w=z+1
        else: w+=1
