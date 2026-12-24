import sys,os; sys.path.insert(0,'/home/claude/work/teksty'); from wideo import *
def p(i): q=D+f'l3/{i}.json'; return q if os.path.exists(q) else None
ids=[i for i in M if not os.path.exists(O+f'v/{i}.gotowe')]; ids.sort(key=lambda i:p(i) is None)
for i in ids: zrob([i],p); open(O+f'v/{i}.gotowe','w').close()
if os.environ.get('STRONA'): os.remove(os.environ['STRONA']+'/uklad.html')
