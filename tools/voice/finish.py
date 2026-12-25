# real + cloned clips -> same loudness, same noise floor, trimmed, mp3. finish.py <workdir> <voice dir> [only.json: just these lines, leave the rest alone]
import time,soundfile as sf,numpy as np,sys,librosa,glob,os,json,subprocess,sherpa_onnx
from concurrent.futures import ThreadPoolExecutor
from scipy.signal import butter,sosfiltfilt
S,out=sys.argv[1],sys.argv[2]; P=json.load(open(out+'/phrases.json')); ONLY=json.load(open(sys.argv[3])) if len(sys.argv)>3 else None; ALL=P; P={k:P[k] for k in ONLY} if ONLY else P; SR=24000
dn=sherpa_onnx.OfflineSpeechDenoiser(sherpa_onnx.OfflineSpeechDenoiserConfig(model=sherpa_onnx.OfflineSpeechDenoiserModelConfig(dpdfnet=sherpa_onnx.OfflineSpeechDenoiserDpdfNetModelConfig(model=S+'/models/misc/dpdfnet2_48khz_hr.onnx'),num_threads=1)))
hp=butter(4,75,'hp',fs=48000,output='sos'); ids=[]; info={}; late=[]; T0=time.time()
for k in P:
    r=f'{S}/real/{k}.wav'; c=f'{S}/bank/raw/{k}.wav'; f=r if os.path.exists(r) else c if os.path.exists(c) else None
    if not f: continue
    if f==c and json.load(open(c[:-4]+'.json'))['err']>0: print('skip (words not clean):',k); continue
    fw=f'{S}/bank/final/{k}.wav'
    if os.path.exists(fw) and os.path.getmtime(fw)>os.path.getmtime(f): ids.append(k); info[k]=(0,'real' if f==r else 'clone'); continue
    if time.time()-T0>45: late.append(k); continue
    x,sr=sf.read(f,dtype='float32'); x=librosa.resample(x,orig_sr=sr,target_sr=48000) if sr!=48000 else x
    x=x/max(1e-6,np.abs(x).max())*.5; pad=np.zeros(4800,'float32'); o=dn.run(np.concatenate([pad,x,pad]),48000); d=np.array(o.samples,dtype='float32'); n=min(len(d),len(x)+9600); y=.93*d[:n]+.07*np.concatenate([pad,x,pad])[:n]; y=sosfiltfilt(hp,y)
    e=np.sqrt(np.convolve(y**2,np.ones(960)/960,'same')); th=e.max()*.03; w=np.where(e>th)[0]; y=y[max(0,w[0]-1400):w[-1]+3400]
    e=np.sqrt(np.convolve(y**2,np.ones(2400)/2400,'same')); a=e>e.max()*.2; y=y*(10**(-17/20)/np.sqrt((y[a]**2).mean())); t=.8; m=np.abs(y)>t; y[m]=np.sign(y[m])*(t+(1-t)*np.tanh((np.abs(y[m])-t)/(1-t))*.95)
    q=480; y[:q]*=np.linspace(0,1,q); y[-1400:]*=np.linspace(1,0,1400); sf.write(f'{S}/bank/final/{k}.wav',y,48000); ids.append(k); info[k]=(len(y)/48000,'real' if f==r else 'clone')
def enc(k): subprocess.run(['ffmpeg','-v','error','-y','-i',f'{S}/bank/final/{k}.wav','-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','56k',f'{out}/{k}.mp3'],check=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(enc,ids))
had=set(json.load(open(out+'/clips.json'))) if ONLY else set(); json.dump([k for k in ALL if k in ids or k in had],open(out+'/clips.json','w')); print('later:',len(late)); print(len(ids),'clips,',sum(v[1]=='real' for v in info.values()),'in his real voice, missing',[k for k in P if k not in ids][:60], round(sum(os.path.getsize(f'{out}/{k}.mp3') for k in ids)/1e6,2),'MB')
