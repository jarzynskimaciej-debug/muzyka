import subprocess,json,hashlib,glob,os
idx=json.load(open('/home/claude/muzyka/data/index.json')); H={t['h']:t['id'] for t in idx['tracks']}
F=sorted(set(glob.glob('/mnt/user-data/uploads/**/*.mp4',recursive=True)+glob.glob('/mnt/user-data/uploads/**/*.m4a',recursive=True)+glob.glob('/home/claude/work/**/*.mp4',recursive=True)+glob.glob('/home/claude/work/**/*.m4a',recursive=True)+glob.glob('/home/claude/work/**/*.mp3',recursive=True)))
M={}
for f in F:
    if 'site' in f: continue
    subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-map','0:a:0','-vn','-c:a','copy','-map_metadata','-1','-movflags','+faststart','/tmp/a.m4a'],stderr=subprocess.DEVNULL)
    try: h=hashlib.sha256(open('/tmp/a.m4a','rb').read()).hexdigest()[:16]
    except: continue
    p=json.loads(subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',f],capture_output=True,text=True).stdout)
    sub=[s for s in p['streams'] if s['codec_type']=='subtitle']; ti=p['format'].get('tags',{}).get('title')
    print(H.get(h,'—'), os.path.basename(f)[:42], ti, round(float(p['format']['duration'])), 'napisy:',[(s['codec_name'],s.get('nb_frames')) for s in sub])
    if h in H: M.setdefault(H[h],f)
json.dump(M,open('mapa.json','w'),indent=1); print(len(M),'z',len(idx['tracks'])); print('brak:',[t for t in idx['tracks'] if t['id'] not in M])
