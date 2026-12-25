"""What does the checker hear when a standard voice says these names right? ref.py <workdir> <names.json> -> ref.json"""
import sys,json,re,glob,time,numpy as np,onnxruntime as ort,librosa,sherpa_onnx
S=sys.argv[1]; T0=time.time(); sys.path.insert(0,S+'/py'); from psay import say,tts
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
es=EspeakBackend('en-us',with_stress=True); lex={}
for l in open(S+'/models/misc/lexicon-places.txt',encoding='utf8'):
    p=l.split(None,1)
    if len(p)==2: lex.setdefault(p[0].lower(),p[1].replace('||','').replace(' ','').strip())
ph=lambda t:es.phonemize([t],strip=True)[0]
def ipa(n): return ' '.join(lex.get(w.lower()) or ph(w) for w in re.findall(r"[A-Za-z']+",tts(say(n))))
D=glob.glob(S+'/dl_piper/vits*/')[0]; C=json.load(open(D+'en_US-ryan-medium.onnx.json')); M=C['phoneme_id_map']; o=ort.SessionOptions(); o.intra_op_num_threads=2; V=ort.InferenceSession(D+'en_US-ryan-medium.onnx',o); sr=C['audio']['sample_rate']
def talk(p,scale):
    ids=M['^']+M['_']
    for c in p:
        if c in M: ids+=M[c]+M['_']
    ids+=M['$']; return V.run(None,{'input':np.array([ids],dtype=np.int64),'input_lengths':np.array([len(ids)],dtype=np.int64),'scales':np.array([.5,scale,.6],dtype=np.float32)})[0].squeeze()
d=glob.glob(S+'/models/misc/*parakeet*/')[0]; A=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=2,model_type='nemo_transducer')
def hear(x):
    y=librosa.resample(x.astype('float32'),orig_sr=sr,target_sr=16000); st=A.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(8000,'float32'),y,np.zeros(8000,'float32')])); A.decode_stream(st); return st.result.text
if __name__=='__main__':
    R={}
    for n in json.load(open(sys.argv[2])):
        p=ipa(n); a=[hear(talk(p+'.',s)) for s in (1.0,1.2,1.35)]; b=[]
        for s in (1.0,1.2):
            m=list(re.finditer(r"that(?:'s| is|s)? it(?![a-z])",t:=hear(talk('ænd ɹˈaɪt ðɛɹ ˌɔn jʊɹ lˈɛft, ðˈæts ˈɪt. '+p+'.',s)),re.I)); b.append(t[m[-1].end():].strip(' .,') if m else '')
        R[n]=dict(ipa=p,alone=a,after=b); print(n,'|',p,'|',a,'|',b,flush=True)
    json.dump(R,open(S+'/ref.json','w'),ensure_ascii=False); print(round(time.time()-T0),'s')
