# Telewizor nie umie pokazać filmu z tekstem: aplikacja (nawet gdy strona śpi) gra ten sam utwór jako sam dźwięk
from p1 import *
t=TV(); a=App(); a.c('polacz',name='Salon TV',ip='127.0.0.1',port=18009); a.czekaj(lambda:a.msgs('stan') and a.msgs('stan')[-1]['on'])
I=q(4)
for i,x in enumerate(I): x['media'].update(contentId='https://w/t%d.mp4?k=KK%d&v=VV&n=5'%(i,i),contentType='video/mp4')
a.strona({'t':'media','id':1,'m':{'type':'LOAD','media':I[1]['media'],'autoplay':True,'currentTime':0,'queueData':{'items':I,'startIndex':1,'startTime':0,'repeatMode':'REPEAT_ALL'}}}); ok(a.czekaj(lambda:t.cur()=='t1' and t.st=='PLAYING'),'gra film')
t.pilot('blad'); ok(a.czekaj(lambda:t.st=='PLAYING' and t.items[t.i]['media']['contentType']=='audio/mp4'),'po błędzie: sam dźwięk'); ok(t.cur()=='t1','ten sam utwór'); ok(t.items[1]['media']['contentId']=='https://w/t1.m4a?k=KK1' and all('.m4a' in x['media']['contentId'] for x in t.items),'adresy dźwięku dobre'); ok(t.rep=='REPEAT_ALL','powtarzanie zostaje')
t.pilot('blad'); ok(a.czekaj(lambda:t.st=='PLAYING' and t.cur()=='t2'),'drugi błąd: następny utwór'); print('WYNIK',sum(res),'/',len(res)); a.p.kill(); import os; os._exit(0)
