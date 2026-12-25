"""Clean up road name takes: same denoise, loudness and trim as Dad's other lines. finroads.py <workdir> <voice dir> <worker> <workers> [seconds]"""
import sys,json,glob,os,time,subprocess,numpy as np,soundfile as sf,librosa,sherpa_onnx
from scipy.signal import butter,sosfiltfilt
S,out,wi,wn=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); lim=float(sys.argv[5]) if len(sys.argv)>5 else 1e9; T0=time.time(); SRC,DST,PRE=os.environ.get('SRC','roads/v2/'),os.environ.get('DST','road'),os.environ.get('SRC','').rpartition('/')[2]; os.makedirs(f'{out}/{DST}',exist_ok=True) # exit numbers: SRC=bank/face/exit- DST=exit
dn=sherpa_onnx.OfflineSpeechDenoiser(sherpa_onnx.OfflineSpeechDenoiserConfig(model=sherpa_onnx.OfflineSpeechDenoiserModelConfig(dpdfnet=sherpa_onnx.OfflineSpeechDenoiserDpdfNetModelConfig(model=S+'/models/misc/dpdfnet2_48khz_hr.onnx'),num_threads=1))); hp=butter(4,75,'hp',fs=48000,output='sos'); n=0
for j in sorted(glob.glob(S+'/'+SRC+'*.json'))[wi::wn]:
    if time.time()-T0>lim: print('TIME'); break
    if not json.load(open(j))['ok']: continue
    k=os.path.basename(j)[len(PRE):-5]; f=j[:-5]+'.wav'; o=f'{out}/{DST}/{k}.mp3'
    if os.path.exists(o) and os.path.getmtime(o)>os.path.getmtime(f): continue
    x,sr=sf.read(f,dtype='float32'); x=librosa.resample(x,orig_sr=sr,target_sr=48000); x=x/max(1e-6,np.abs(x).max())*.5; pad=np.zeros(4800,'float32'); p=np.concatenate([pad,x,pad]); d=np.array(dn.run(p,48000).samples,dtype='float32'); m=min(len(d),len(p)); y=sosfiltfilt(hp,.93*d[:m]+.07*p[:m])
    e=np.sqrt(np.convolve(y**2,np.ones(960)/960,'same')); w=np.where(e>e.max()*.02)[0]; y=y[max(0,w[0]-1400):w[-1]+6500]
    e=np.sqrt(np.convolve(y**2,np.ones(2400)/2400,'same')); a=e>e.max()*.2; y=y*(10**(-17/20)/np.sqrt((y[a]**2).mean())); t=.8; q=np.abs(y)>t; y[q]=np.sign(y[q])*(t+(1-t)*np.tanh((np.abs(y[q])-t)/(1-t))*.95); y[:480]*=np.linspace(0,1,480); y[-1400:]*=np.linspace(1,0,1400)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',o],input=y.astype('float32').tobytes(),check=True); n+=1
print('made',n,round(time.time()-T0,1),'s')
