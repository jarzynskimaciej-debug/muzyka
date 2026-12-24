import json,subprocess,os,glob
R='/home/claude/muzyka/'; T='/home/claude/work/teksty/'; M=json.load(open(T+'mapa.json')); idx=json.load(open(R+'data/index.json')); A=[]
os.makedirs('/tmp/dz',exist_ok=True)
for t in idx['tracks']:
    i=t['id']; g=T+f'wideo/v/{i}.gotowe'
    if t.get('v') or not os.path.exists(g): continue
    a=f'/tmp/dz/{i}.m4a'; subprocess.run(['ffmpeg','-v','error','-y','-i',M[i],'-map','0:a:0','-vn','-c:a','copy','-map_metadata','-1','-movflags','+faststart',a],check=True); A+=[i,T+f'wideo/v/{i}.mp4',a]
if A: subprocess.run(['node','tools/film.mjs',*A],cwd=R,check=True)
print(len(A)//3,'nowych filmów')
