# Rozdziela utwory: melodia (saksofon i inne dęte albo głos) i reszta (gitara). Wynik: out/<id>.m.flac, out/<id>.g.flac (mono 22 kHz).
import sys,os,json,time,subprocess,logging,torch,glob,numpy as np,soundfile as sf
D='/home/claude/work/fale/'; T=D+'tmp/'; os.makedirs(T,exist_ok=True); os.makedirs(D+'st',exist_ok=True)
import audio_separator.separator.uvr_lib_v5.vr_network.nets_new as N
for c in [c for c in vars(N).values() if isinstance(c,type) and hasattr(c,'predict_mask')]:
    def f(self,x,_o=c.predict_mask):
        if not getattr(self,'_cl',0): self.to(memory_format=torch.channels_last); self._cl=1
        with torch.autocast('cpu',dtype=torch.bfloat16), torch.inference_mode(): return _o(self,x.to(memory_format=torch.channels_last)).float()
    c.predict_mask=f
from audio_separator.separator import Separator
s=Separator(model_file_dir=D+'modele',output_dir=T,log_level=logging.ERROR,vr_params={"batch_size":1,"window_size":1024,"aggression":5,"enable_tta":False,"enable_post_process":False,"post_process_threshold":0.2,"high_end_process":False})
s.load_model('17_HP-Wind_Inst-UVR.pth')
def jeden(i,plik):
    if os.path.exists(D+f'st/{i}.g.flac'): return
    t=time.time(); w=T+i+'.wav'; subprocess.run(['ffmpeg','-v','error','-y','-i',plik,'-map','0:a:0','-ac','2','-ar','44100',w],check=True)
    for o in s.separate(w):
        k='g' if 'No Woodwinds' in o else 'm'; subprocess.run(['ffmpeg','-v','error','-y','-i',T+o,'-ac','1','-ar','22050',D+f'st/{i}.{k}.tmp.flac'],check=True); os.replace(D+f'st/{i}.{k}.tmp.flac',D+f'st/{i}.{k}.flac'); os.remove(T+o)
    os.remove(w); print(i,os.path.basename(plik),round(time.time()-t),'s',flush=True)
while True:
    zrob=[l.rstrip('\n').split('\t') for l in open(D+'kolejka.txt')]; r=[z for z in zrob if not os.path.exists(D+f'st/{z[0]}.g.flac')]
    if not r:
        if os.path.exists(D+'koniec'): break
        time.sleep(10); continue
    try: jeden(*r[0])
    except Exception as e: print('BŁĄD',r[0],e,flush=True); open(D+f'st/{r[0][0]}.g.flac','w').close()
