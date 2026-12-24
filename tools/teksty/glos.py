import json,subprocess,sys,os,time,numpy as np,soundfile as sf,sherpa_onnx as S
M=json.load(open('/home/claude/work/teksty/mapa.json')); D='/home/claude/work/teksty/'; m=D+'modele/sherpa-onnx-spleeter-2stems-int8/'
c=S.OfflineSourceSeparationConfig(model=S.OfflineSourceSeparationModelConfig(spleeter=S.OfflineSourceSeparationSpleeterModelConfig(vocals=m+'vocals.int8.onnx',accompaniment=m+'accompaniment.int8.onnx'),num_threads=2,debug=False,provider='cpu'))
sp=S.OfflineSourceSeparation(c)
for i,f in M.items():
    w=D+f'wav/{i}.wav'; g=D+f'glos/{i}.wav'
    if os.path.exists(g): continue
    t=time.time(); subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-map','0:a:0','-ac','2','-ar','44100',w],check=True)
    x,r=sf.read(w,dtype='float32',always_2d=True); o=sp.process(sample_rate=r,samples=np.ascontiguousarray(x.T))
    v=np.asarray(o.stems[0].data); sf.write(g,v.T,o.sample_rate); print(i,round(time.time()-t,1),v.shape,flush=True)
