import json,os,glob
exec(open('/home/claude/work/teksty/kiedy.py').read().split("ix=json.load")[0])
ix=json.load(open('/home/claude/muzyka/data/index.json'))['tracks']; I=[t['id'] for t in ix]
rom=[json.loads(l)['id'] for f in ('ids5','ids4','ids3') for l in open(f'/home/claude/work/chill/{f}.txt') if '"id"' in l]
glos=set(l.split('.')[0] for l in os.listdir('/home/claude/work/teksty/l')) if os.path.isdir('/home/claude/work/teksty/l') else set()
kol=rom+[i for i in I if i not in rom and i not in glos]
open('/home/claude/work/fale/kolejka.txt','w').write(''.join(f'{i}\t{M[i]}\n' for i in kol)); print(len(kol),len(glos),len(I)); json.dump(sorted(glos),open('/home/claude/work/fale/glos.json','w'))
