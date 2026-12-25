"""Place names in Dad's voice: "That's it. Best Wok." said in one breath, then just the name kept, cleaned up and listened to again.
places.py <workdir> <voice dir> <worker> <workers> <first> <last> [seconds]"""
import sys,json,re,os,time,difflib,glob,subprocess
S,V,wi,wn,A0,A1=sys.argv[1],sys.argv[2],*map(int,sys.argv[3:7]); lim=float(sys.argv[7]) if len(sys.argv)>7 else 1e9; T0=time.time(); sys.path.insert(0,S+'/py'); from psay import say,tts,plain; from roads import nums
import sherpa_onnx,soundfile as sf,numpy as np,librosa,espeakng_loader; from scipy.signal import butter,sosfiltfilt
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
es=EspeakBackend('en-us'); LOC=json.load(open(S+'/plocal.json')); flat=lambda t:re.sub(r'[ˈˌː ]','',t).replace('ɚ','əɹ').replace('ɜ','əɹ').replace('ɹɹ','ɹ').replace('ɾ','t').replace('ɔ','ɑ').replace('ᵻ','ɪ').replace('ə','ɪ').replace('ɐ','ɪ').replace('ʌ','ɪ').replace('z','s').replace('d','t')
ph=lambda t:es.phonemize([t],strip=True)[0]; loc=lambda t:' '.join(LOC.get(w.lower()) or ph(w) for w in t.split())
L=json.load(open(S+'/places.json'))[A0:A1]; seen=lambda k:os.path.exists(f'{S}/places/{k}.json'); isok=lambda k:seen(k) and json.load(open(f'{S}/places/{k}.json')).get('ok')
L=([x for x in L if not isok(x['k'])] if os.environ.get('RETRY') else [x for x in L if not seen(x['k'])])[wi::wn] # RETRY: another go at the ones that failed
if not L: print('DONE nothing left'); sys.exit()
L=L; N={x['k']:x['n'] for x in L}; OUT=S+'/places/'; os.makedirs(OUT,exist_ok=True); os.makedirs(V+'/place',exist_ok=True)
norm=lambda t:re.sub(r'\s+',' ',re.sub(r"[^a-z' ]",' ',nums(re.sub(r'\b([A-Z]{2,5})\b(?!\')',lambda m:' '.join(m[1]) if not re.search('[AEIOU]',m[1]) or len(m[1])<4 else m[1],t.replace('’',"'").replace('&',' and ').replace('-',' '))).lower())).strip()
def score(want,got): # do the two sound the same? spelling doesn't matter
    w,g=norm(plain(want)),norm(got)
    if not g: return 0
    if w.replace(' ','').replace("'",'')==g.replace(' ','').replace("'",''): return 1
    a,b,c=flat(ph(w)),flat(ph(g)),flat(loc(w)); return round(max(difflib.SequenceMatcher(None,x,b,autojunk=False).ratio() for x in (a,c)),3)
Z=S+'/models/zip/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/'
eng=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(zipvoice=sherpa_onnx.OfflineTtsZipvoiceModelConfig(tokens=Z+'tokens.txt',encoder=Z+'encoder.int8.onnx',decoder=Z+'decoder.int8.onnx',lexicon=S+'/models/misc/lexicon-places.txt',vocoder=S+'/models/misc/vocos_24khz.onnx'),num_threads=1)))
ref,rsr=sf.read(S+'/audio/sq_A_raw.wav',dtype='float32'); d=glob.glob(S+'/models/misc/*parakeet*/')[0]
asr=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=1,model_type='nemo_transducer')
def hear(y,a=8000,b=8000): st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(a,'float32'),y.astype('float32'),np.zeros(b,'float32')])); asr.decode_stream(st); return st.result
ex=sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=S+'/models/misc/wespeaker_en_voxceleb_CAM++.onnx',num_threads=1))
def emb(x): st=ex.create_stream(); st.accept_waveform(16000,x); st.input_finished(); v=np.array(ex.compute(st)); return v/np.linalg.norm(v)
dad=sum(emb(librosa.resample(sf.read(f'{S}/audio/ref_All_{t}.wav',dtype='float32')[0],orig_sr=24000,target_sr=16000)) for t in('raw','dn')); dad/=np.linalg.norm(dad)
t=hear(librosa.resample(ref,orig_sr=rsr,target_sr=16000),0,0); full=''.join(t.tokens); c=full.lower().index('back up')+7; n=0
for i,x in enumerate(t.tokens):
    if n>=c: break
    n+=len(x)
a,b=int((t.timestamps[i-1]+.12)*rsr),int((t.timestamps[i]+.02)*rsr); e=np.convolve(ref**2,np.ones(int(.03*rsr))/int(.03*rsr),'same'); b=max(b,a+10); ref=ref[:a+int(np.argmin(e[a:b]))]; RT="From the house here, just keep going, you'll go down a slight little dip and back up."
dn=sherpa_onnx.OfflineSpeechDenoiser(sherpa_onnx.OfflineSpeechDenoiserConfig(model=sherpa_onnx.OfflineSpeechDenoiserModelConfig(dpdfnet=sherpa_onnx.OfflineSpeechDenoiserDpdfNetModelConfig(model=S+'/models/misc/dpdfnet2_48khz_hr.onnx'),num_threads=1))); hp=butter(4,75,'hp',fs=48000,output='sos')
def clean(x,sr): # same denoise, loudness and trim as his other lines
    x=librosa.resample(x,orig_sr=sr,target_sr=48000); x=x/max(1e-6,np.abs(x).max())*.5; pad=np.zeros(4800,'float32'); p=np.concatenate([pad,x,pad]); q=np.array(dn.run(p,48000).samples,dtype='float32'); m=min(len(q),len(p)); y=sosfiltfilt(hp,.93*q[:m]+.07*p[:m])
    e=np.sqrt(np.convolve(y**2,np.ones(960)/960,'same')); w=np.where(e>e.max()*.02)[0]; y=y[max(0,w[0]-1400):w[-1]+6500]
    e=np.sqrt(np.convolve(y**2,np.ones(2400)/2400,'same')); a=e>e.max()*.2; y=y*(10**(-17/20)/np.sqrt((y[a]**2).mean())); t=.8; q=np.abs(y)>t; y[q]=np.sign(y[q])*(t+(1-t)*np.tanh((np.abs(y[q])-t)/(1-t))*.95); y[:480]*=np.linspace(0,1,480); y[-1400:]*=np.linspace(1,0,1400); return y
OK=float(os.environ.get('OK','.88')); SP=json.loads(os.environ.get('SPEEDS','[0.8,0.75,0.85,0.7]')); ST=int(os.environ.get('STEPS',5)); made=0; rec=lambda k:(json.load(open(OUT+k+'.json')) if os.path.exists(OUT+k+'.json') else None)
for tier in range(0,len(L),40):
  for rnd,B in enumerate(json.loads(os.environ.get('BATCH','[5,4,3,2]'))):
    todo=[x['k'] for x in L[tier:tier+40] if not (rec(x['k']) or {}).get('ok')]
    for q in range(0,len(todo),B):
        if time.time()-T0>lim: print('TIME made',made,flush=True); sys.exit()
        ks=todo[q:q+B]; t0=time.time(); g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=ST; g.reference_text=RT; g.speed=SP[rnd%len(SP)]
        o=eng.generate(' '.join("That's it. "+tts(say(N[k]))+'.' for k in ks),g); x=np.array(o.samples,dtype='float32'); sr=o.sample_rate
        if len(x)<3000: continue
        y=librosa.resample(x,orig_sr=sr,target_sr=16000); r=hear(y,4000,6000); tok,ts=r.tokens,[u-.25 for u in r.timestamps]; txt=''.join(tok); at=[]; c=0
        for u in tok: at.append(c); c+=len(u)
        idx=lambda p:next(i for i in range(len(at)-1,-1,-1) if at[i]<=p); M=list(re.finditer(r"(?<![A-Za-z])that(?:'s| is|s)? it(?![a-z])",txt,re.I))
        if len(M)!=len(ks): print('  split',len(M),'of',len(ks),txt[:110],flush=True); continue
        e=np.convolve(x**2,np.ones(int(.03*sr))/int(.03*sr),'same'); env=np.sqrt(e/e.max()); sim=float(emb(y)@dad); res=[]
        def quiet(ta,tb): # the longest quiet stretch between two moments
            a,b=int(max(0,ta)*sr),int(min(len(x)/sr,tb)*sr); dq=np.diff(np.concatenate([[0],(env[a:b]<.05).astype(int),[0]])); u,v=np.where(dq==1)[0],np.where(dq==-1)[0]
            if not len(u): return (a+b)//2,(a+b)//2
            i=int(np.argmax(v-u)); return a+int(u[i]),a+int(v[i])
        for i,k in enumerate(ks):
            z=idx(M[i].end()-1); f=z+1
            while f<len(tok) and not re.search('[A-Za-z0-9]',tok[f]): f+=1
            nx=idx(M[i+1].start()) if i+1<len(ks) else None
            if f>=len(tok) or (nx is not None and f>=nx): res.append('NO name'); continue
            u,v=quiet(ts[z]+.02,ts[f]+.12); p=quiet(ts[nx-1]-.05,ts[nx]+.12) if nx is not None else (len(x),len(x)); gap=(v-u)/sr; end=p[0]+min(int(.12*sr),max(0,(p[1]-p[0])-int(.04*sr))) if nx is not None else len(x); seg=x[max(u,v-int(.06*sr)):end]
            if len(seg)<.25*sr or gap<.05 or (nx is not None and p[1]-p[0]<.04*sr): res.append('NO gap'); continue
            alone=hear(librosa.resample(seg,orig_sr=sr,target_sr=16000)).text; s=score(say(N[k]),alone)
            if s>=OK and sim>.5:
                w=clean(seg,sr); alone=hear(librosa.resample(w,orig_sr=48000,target_sr=16000)).text; s=score(say(N[k]),alone) # what really gets played
            ok=s>=OK and sim>.5; old=rec(k)
            if ok: subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',f'{V}/place/{k}.mp3'],input=w.astype('float32').tobytes(),check=True); made+=1
            if ok or not old or s>old['s']: json.dump(dict(k=k,n=N[k],ok=ok,s=s,sim=round(sim,2),got=alone,rnd=rnd),open(OUT+k+'.json','w'))
            res.append('ok' if ok else f'NO {s} {N[k][:22]} > {alone[:26]}')
        print(tier,rnd,round(time.time()-t0,1),'s',round(sim,2),' | '.join(res),flush=True)
print('DONE made',made,flush=True)
