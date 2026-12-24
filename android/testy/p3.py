from p1 import *
t=TV(18041); a=App(); a.c('polacz',name='x',ip='127.0.0.1',port=18041); a.czekaj(lambda:a.msgs('stan') and a.msgs('stan')[-1]['on']); I=q(4)
a.strona({'t':'media','id':1,'m':{'type':'LOAD','media':I[1]['media'],'autoplay':True,'currentTime':7,'queueData':{'items':I,'startIndex':1,'startTime':7,'repeatMode':'REPEAT_ALL'}}}); time.sleep(1)
for w in ('t2','t3','t0'): t.pilot('blad'); ok(a.czekaj(lambda:t.cur()==w and t.st=='PLAYING',5),'po błędzie gra następny: '+w); time.sleep(.3); ok(a.ekran['gra'],'telefon to widzi')
ok(t.rep=='REPEAT_ALL','powtarzanie zostaje'); t.pilot('blad'); time.sleep(3); ok(t.st=='IDLE','po trzech próbach przestaje')
print('WYNIK',sum(res),'/',len(res))
