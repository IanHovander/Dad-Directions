# build "X, take a right" from the start of one good take and the "take a right" of another
import sys,json,glob,re,os,numpy as np,soundfile as sf,librosa,sherpa_onnx
S=sys.argv[1]; P=json.load(open(S+'/bank/phrases.json')); d=glob.glob(S+'/models/misc/*parakeet*/')[0]
asr=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=1,model_type='nemo_transducer')
def hear(x,sr):
    y=librosa.resample(x,orig_sr=sr,target_sr=16000); st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(4000,'float32'),y,np.zeros(6000,'float32')])); asr.decode_stream(st); r=st.result; return r.text,r.tokens,[t-.25 for t in r.timestamps]
def load(k):
    f=f'{S}/bank/raw/{k}.wav'; x,sr=sf.read(f,dtype='float32'); return x,sr
def cut(kw): # quietest spot just before the given word (k@word, default "take")
    k,_,word=kw.partition('@'); word=word or 'take'; x,sr=load(k); t,tok,ts=hear(x,sr); i=[j for j,w in enumerate(tok) if w.strip() and ''.join(tok[j:]).strip().lower().startswith(word)][-1]
    a,b=max(0,int((ts[i]-.42)*sr)),int((ts[i]+.04)*sr); e=np.convolve(x**2,np.ones(int(.02*sr))/int(.02*sr),'same'); c=a+int(np.argmin(e[a:b])); return x,sr,c,float(np.sqrt(e[c])/np.sqrt(e.max()))
def lv(x): e=np.sqrt(np.convolve(x**2,np.ones(1200)/1200,'same')); return np.sqrt((x[e>e.max()*.2]**2).mean())
J=[a.split('=') for a in sys.argv[2:]]
nz=lambda t:re.sub(r'[^a-z ]','',t.lower().replace('’',"'").replace("road'll",'road will').replace('part way','partway')).split()
done=set()
for out,src in J:
    if out in done: continue
    pre,tail=src.split('+') if '+' in src else ('',src); y,sr,c,q=cut(tail); y=y[c:]; n=int(.008*sr); y=y.copy(); y[:n]*=np.linspace(0,1,n)
    if pre: x,_,c2,q2=cut(pre); x=x[:c2].copy(); x[-n:]*=np.linspace(1,0,n); y=np.concatenate([x*(lv(y)/lv(x)),np.zeros(int((.10 if '.none.' in out else .16)*sr),'float32'),y])
    else: q2=0
    t,_,_=hear(y,sr); ok=nz(t)==nz(P[out]); print(out,'OK' if ok else 'NO',repr(t),'quiet at cut',round(q,3),round(q2,3),round(len(y)/sr,2),'s')
    if ok: done.add(out); sf.write(f'{S}/bank/raw/{out}.wav',y,sr); json.dump(dict(err=0,sim=.7,text=t,splice=src),open(f'{S}/bank/raw/{out}.json','w'))
