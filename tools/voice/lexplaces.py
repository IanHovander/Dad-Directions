import sys,re,json; S=sys.argv[1]; N=int(sys.argv[2]); sys.path.insert(0,S+'/py'); from psay import say,tts,LET
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
es=EspeakBackend('en-us',with_stress=True); base=open(S+'/models/misc/lexicon-en-us.txt',encoding='utf8').read(); lex=set(l.split(None,1)[0].lower() for l in base.splitlines() if l.strip())
src=open(S+'/py/lex.py').read(); LOCAL=eval(src[src.index('LOCAL=')+6:src.index('\n',src.index('LOCAL='))]); LOCAL.update({f'qx{a}x':p for a,p in LET.items()}); LOCAL.update(json.load(open(S+'/plocal.json')))
toks=set(l.rsplit(None,1)[0] for l in open(S+'/models/zip/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/tokens.txt',encoding='utf8') if l.strip())
def split(p):
    o=[]
    for c in p:
        if c in 'ːˈ' and o and o[-1]!='ˌ': o[-1]+=c
        else: o.append(c)
    return ' '.join(o)
W={}
for x in json.load(open(S+'/places.json'))[:N]:
    for w in re.findall(r"[A-Za-z']+",tts(say(x['n']))): W.setdefault(w.lower(),x['n'])
out=[(w,LOCAL.get(w) or es.phonemize([w],strip=True)[0]) for w in list(dict.fromkeys(list(W)+list(LOCAL))) if w in LOCAL or w not in lex]
keep=[l for l in base.splitlines() if l.strip() and l.split(None,1)[0].lower() not in LOCAL]; bad=[(w,t) for w,p in out for t in re.sub('[ːˈ]','',p) if t not in toks]
open(S+'/models/misc/lexicon-places.txt','w',encoding='utf8').write('\n'.join(keep+[f'{w} || {split(p)}' for w,p in out])+'\n'); print(len(W),'words',len(out),'added; unknown sounds',bad); print(' '.join(f'{w}={p}' for w,p in out if w not in LOCAL))
