import sys,re,json; S=sys.argv[1]; sys.path.insert(0,S+'/py'); from roads import spoken
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
es=EspeakBackend('en-us',with_stress=True); base=open(S+'/models/misc/lexicon-en-us.txt',encoding='utf8').read(); lex=set(l.split(None,1)[0].lower() for l in base.splitlines() if l.strip())
LOCAL=dict(twelfth='tˈwɛlfθ',harborview='hˈɑːɹbɚvjˌuː',killarney='kɪlˈɑːɹni',littlerock='lˈɪtəlɹˌɑːk',lakemont='lˈeɪkmɑːnt',ridgetop='ɹˈɪdʒtɑːp',tjerne='tʃˈɜːn',greenbrier='ɡɹˈiːnbɹaɪɚ',pend='pˈɑːnd',sammamish='səmˈæmɪʃ',issaquah='ˈɪsəkwɑː',snoqualmie='snoʊkwˈɑːlmi',tukwila='tʌkwˈɪlə',sequim='skwˈɪm',mukilteo='mʌkəltˈiːoʊ',mukliteo='mʌkəltˈiːoʊ',suquamish='suːkwˈɑːmɪʃ',tulalip='tuːlˈeɪlɪp',alki='ˈælkaɪ',shilshole='ʃˈɪlʃoʊl',oreille='əɹˈeɪ',yesler='jˈɛslɚ',kitsap='kˈɪtsəp',klickitat='klˈɪkɪtæt',skagit='skˈædʒɪt',lummi='lˈʌmi',vashon='vˈæʃɑːn',whidbey='wˈɪdbi',sahalee='səhˈɑːliː',tolt='tˈoʊlt',meydenbauer='mˈaɪdənbaʊɚ',machias='mətʃˈaɪəs',orting='ˈɔːɹtɪŋ',olalla='oʊlˈɑːlə',tatoosh='tətˈuːʃ',petrovitsky='pɛtɹəvˈɪtski',tapps='tˈæps',puyallup='pjuːˈæləp',quil='kwˈɪl',ceda='sˈiːdə',factoria='fæktˈɔːɹiə',marymoor='mˈɛɹimoːɹ',rizal='ɹɪzˈɑːl',woodinville='wˈʊdənvɪl',gowe='ɡˈaʊi',montlake='mˈɑːntleɪk',stillaguamish='stɪləɡwˈɑːmɪʃ',duwamish='duːwˈɑːmɪʃ',enumclaw='ˈiːnəmklɔː',squak='skwˈɑːk',cle='klˈiː',elum='ˈɛləm',steilacoom='stˈɪləkəm',nisqually='nɪskwˈɑːli')
toks=set(l.rsplit(None,1)[0] for l in open(S+'/models/zip/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/tokens.txt',encoding='utf8') if l.strip())
def split(p):
    o=[]
    for c in p:
        if c in 'ːˈ' and o and o[-1]!='ˌ': o[-1]+=c
        else: o.append(c)
    return ' '.join(o)
W=set(w.lower() for n in json.load(open(S+'/namelist.json')) for w in re.findall(r"[A-Za-z']+",spoken(n))); out=[]
for w in sorted(W):
    if w in LOCAL or w not in lex: out.append((w,LOCAL.get(w) or es.phonemize([w],strip=True)[0]))
keep=[l for l in base.splitlines() if l.strip() and l.split(None,1)[0].lower() not in LOCAL]; bad=[(w,t) for w,p in out for t in re.sub('[ːˈ]','',p) if t not in toks]
open(S+'/models/misc/lexicon-roads.txt','w',encoding='utf8').write('\n'.join(keep+[f'{w} || {split(p)}' for w,p in out])+'\n'); print(len(W),'words',len(out),'added; unknown sounds',bad); print(' '.join(f'{w}={p}' for w,p in out if w not in LOCAL))
