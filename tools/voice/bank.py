import sherpa_onnx,soundfile as sf,numpy as np,sys,json,glob,re,librosa,os,time
S,pj,wi,wn,mx=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]); Z=S+'/models/zip/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/'
P=json.load(open(pj)); ks=sorted(P)[wi::wn]
tts=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(zipvoice=sherpa_onnx.OfflineTtsZipvoiceModelConfig(tokens=Z+'tokens.txt',encoder=Z+'encoder.int8.onnx',decoder=Z+'decoder.int8.onnx',lexicon=S+'/models/misc/lexicon-en-us.txt',vocoder=S+'/models/misc/vocos_24khz.onnx'),num_threads=1)))
RT="From the house here, just keep going, you'll go down a slight little dip and back up, and it'll flatten out, and then you'll find a much steeper hill that'll go up, and it'll flatten out. It'll drop down just slightly, and you come to a light."
ref,rsr=sf.read(S+'/audio/sq_A_raw.wav',dtype='float32')
d=glob.glob(S+'/models/misc/*parakeet*/')[0]
asr=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=1,model_type='nemo_transducer')
ex=sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=S+'/models/misc/wespeaker_en_voxceleb_CAM++.onnx',num_threads=1))
def emb(x): st=ex.create_stream(); st.accept_waveform(16000,x); st.input_finished(); v=np.array(ex.compute(st)); return v/np.linalg.norm(v)
dad=sum(emb(librosa.resample(sf.read(f'{S}/audio/ref_All_{t}.wav',dtype='float32')[0],orig_sr=24000,target_sr=16000)) for t in('raw','dn')); dad/=np.linalg.norm(dad)
def nz(t):
    t=t.lower().replace("’","'").replace('part way','partway').replace('half way','halfway').replace('u-turn','u turn').replace('alright','all right').replace('okay','ok'); t=re.sub(r"'ll\b",' will',t); t=re.sub(r"\bi'm\b",'i am',t); t=re.sub(r"'re\b",' are',t); t=t.replace("that's",'that is').replace("let's",'let us').replace("it's",'it is').replace("there's",'there is').replace("part's",'part is'); return re.sub(r"[^a-z' ]",' ',t).split()
def wer(a,b):
    D=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        p=D[:]; D[0]=i
        for j,y in enumerate(b,1): D[j]=min(p[j]+1,D[j-1]+1,p[j-1]+(x!=y))
    return D[-1]
for k in ks:
    out=f'{S}/bank/raw/{k}.json'; best=json.load(open(out)) if os.path.exists(out) else None
    if best and best['err']==0 and best['sim']>=.62: continue
    for t in range(mx):
        t0=time.time()
        g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=5; g.reference_text=RT; g.speed=([.85,.8,.9,.75,.85,.7] if len(P[k].split())<5 else [1.0,.95,1.0,.9,1.0,.92])[t%6]
        o=tts.generate(P[k],g); x=np.array(o.samples,dtype='float32')
        if len(x)<3000: continue
        y=librosa.resample(x,orig_sr=o.sample_rate,target_sr=16000)
        st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(4000,'float32'),y,np.zeros(6000,'float32')])); asr.decode_stream(st); err=wer(nz(P[k]),nz(st.result.text)); sim=float(emb(y)@dad); wps=len(P[k].split())/(len(y)/16000)
        c=dict(sec=round(time.time()-t0,1),err=err,sim=round(sim,3),text=st.result.text,wps=round(wps,2),take=t); q=lambda c:-c['err']*1.0+c['sim']-(.3 if not 1.7<c['wps']<5 else 0)
        if best is None or q(c)>q(best): best=c; sf.write(f'{S}/bank/raw/{k}.wav',x,o.sample_rate); json.dump(c,open(out,'w'))
        if best['err']==0 and best['sim']>=.66: break
    print(k,best,flush=True)
print('DONE',wi,flush=True)
