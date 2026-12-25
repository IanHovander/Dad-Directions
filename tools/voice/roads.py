"""Road names in Dad's voice. Several per take, then cut apart and checked word by word.
roads.py <workdir> <list.json> <worker> <workers> [seconds]"""
import sys,json,re,os,time,difflib,glob
def slug(s): return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')
ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(); TENS='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split()
def two(n): return ONES[n] if n<20 else TENS[n//10]+(' '+ONES[n%10] if n%10 else '')
def card(n):
    if n<100: return two(n)
    if n<1000: return ONES[n//100]+(' hundred' if n%100==0 else ' oh '+ONES[n%100] if n%100<10 else ' '+two(n%100))
    if n>9999: return ' '.join('oh' if c=='0' else ONES[int(c)] for c in str(n)) # long forest road numbers, digit by digit
    return two(n//100)+' '+(two(n%100) if n%100>9 else 'oh '+ONES[n%100] if n%100 else 'hundred')
ORD=dict(one='first',two='second',three='third',five='fifth',eight='eighth',nine='ninth',twelve='twelfth')
def ordi(n):
    w=card(n).split(); l=w[-1]; w[-1]=ORD.get(l,l[:-1]+'ieth' if l.endswith('y') else l+'th'); return ' '.join(w)
def nums(t): return re.sub(r'\d+',lambda m:card(int(m[0])),re.sub(r'(\d+)(st|nd|rd|th)\b',lambda m:ordi(int(m[1])),t,flags=re.I))
AB=dict(ne='northeast',nw='northwest',se='southeast',sw='southwest',st='street',ave='avenue',rd='road',blvd='boulevard',dr='drive',pl='place',ln='lane',ct='court',pkwy='parkway',hwy='highway',jr='junior',cir='circle',ter='terrace',sr='highway'); NS=dict(n='north',s='south',e='east',w='west')
KIND=set('street avenue road boulevard drive place lane court way'.split())
def spoken(s):
    w=re.sub(r'[&]',' and ',s).replace('-',' ').replace('.','').replace('/',' ').split(); o=[]
    for i,x in enumerate(w):
        l=x.lower(); nxt=w[i+1].lower() if i+1<len(w) else ''
        if l=='st' and i==0: o.append('Saint')
        elif l in AB: o.append(AB[l].capitalize())
        elif l in NS and len(w)>1 and not(i==0 and AB.get(nxt,nxt) in KIND) and not(i>0 and w[i-1].lower() in('rd','road','ave','avenue','st','street') and i==len(w)-1 and len(w)==2 and l not in 'nsew'): o.append(NS[l].capitalize())
        else: o.append(x)
    return nums(' '.join(o))
if __name__=='__main__' and sys.argv[1]=='show':
    for s in sys.argv[2:]: print(s,'>',spoken(s)); 
    sys.exit()
if __name__=='__main__':
    import sherpa_onnx,soundfile as sf,numpy as np,librosa,espeakng_loader
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    from phonemizer.backend import EspeakBackend
    es=EspeakBackend('en-us'); ipa=lambda t:re.sub(r'[ˈˌː ]','',es.phonemize([t],strip=True)[0]).replace('ɚ','əɹ').replace('ɾ','t').replace('ɔ','ɑ').replace('ᵻ','ɪ').replace('ə','ɪ').replace('ɐ','ɪ')
    S,lj,wi,wn=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); lim=float(sys.argv[5]) if len(sys.argv)>5 else 1e9; T0=time.time(); L=json.load(open(lj)); L=L[wi::wn] if isinstance(L,list) else L
    Z=S+'/models/zip/sherpa-onnx-zipvoice-distill-int8-zh-en-emilia/'
    tts=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(zipvoice=sherpa_onnx.OfflineTtsZipvoiceModelConfig(tokens=Z+'tokens.txt',encoder=Z+'encoder.int8.onnx',decoder=Z+'decoder.int8.onnx',lexicon=os.environ.get('LEX',S+'/models/misc/lexicon-roads.txt'),vocoder=S+'/models/misc/vocos_24khz.onnx'),num_threads=1)))
    RT="From the house here, just keep going, you'll go down a slight little dip and back up, and it'll flatten out, and then you'll find a much steeper hill that'll go up, and it'll flatten out. It'll drop down just slightly, and you come to a light."
    ref,rsr=sf.read(S+'/audio/sq_A_raw.wav',dtype='float32'); d=glob.glob(S+'/models/misc/*parakeet*/')[0]
    asr=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=1,model_type='nemo_transducer')
    ex=sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=S+'/models/misc/wespeaker_en_voxceleb_CAM++.onnx',num_threads=1))
    def emb(x): st=ex.create_stream(); st.accept_waveform(16000,x); st.input_finished(); v=np.array(ex.compute(st)); return v/np.linalg.norm(v)
    dad=sum(emb(librosa.resample(sf.read(f'{S}/audio/ref_All_{t}.wav',dtype='float32')[0],orig_sr=24000,target_sr=16000)) for t in('raw','dn')); dad/=np.linalg.norm(dad)
    if os.environ.get('SHORT'): # a shorter sample of him is much quicker and sounds the same
        q=librosa.resample(ref,orig_sr=rsr,target_sr=16000); st=asr.create_stream(); st.accept_waveform(16000,q); asr.decode_stream(st); t=st.result; full=''.join(t.tokens); c=full.lower().index('back up')+7; n=0
        for i,x in enumerate(t.tokens):
            if n>=c: break
            n+=len(x)
        a,b=int((t.timestamps[i-1]+.12)*rsr),int((t.timestamps[i]+.02)*rsr); e=np.convolve(ref**2,np.ones(int(.03*rsr))/int(.03*rsr),'same'); b=max(b,a+10); ref=ref[:a+int(np.argmin(e[a:b]))]; RT="From the house here, just keep going, you'll go down a slight little dip and back up."; print('sample',round(len(ref)/rsr,2),'s',flush=True)
    CARD={ordi(i):card(i) for i in list(range(4,20))+[20,30,40,50,60,70,80,90]}
    NUM=set(ONES+TENS+['hundred','oh']+[ordi(i) for i in range(1,20)]+[ordi(i*10) for i in range(2,10)]); FIX=NUM|KIND|set('north south east west northeast northwest southeast southwest parkway highway'.split())
    def words(t):
        t=re.sub(r'\b(NE|NW|SE|SW|N|S|E|W)\b\.?(?= )|(?<= )(NE|NW|SE|SW)\b',lambda m:{**AB,**NS}[(m[1] or m[2]).lower()],t) if re.search(r'[a-z]',t) else t; t=re.sub(r'\bO\b','oh',t)
        t=re.sub(r'\bi(?=\d)','i ',t.lower().replace('’',"'").replace('-',' ')); t=re.sub(r"\b(\d)0(\d)\b(?!th)",r'\g<1>0\2',t); t=nums(t); t=re.sub(r"[^a-z' ]",' ',t).replace('south center','southcenter').replace(' northeastern',' northeast'); t=re.sub(r'\bnorth (east|west)\b',r'north\1',t); return re.sub(r'\bsouth (east|west)\b',r'south\1',t).split()
    def score(want,got):
        w,g=words(want),words(re.sub(r"^\W*(?:that('ll be| will be|'s| is|s)?|it should be)\b",'',got.strip(),flags=re.I)); a,b=[x for x in w if x in FIX],[x for x in g if x in FIX]
        if not re.search(r'\d',want) and not set(w)&set(ONES+TENS) and difflib.SequenceMatcher(None,ipa(' '.join(w)),ipa(' '.join(g))).ratio()>=.88: return .9 # same sounds, spelled differently
        near=lambda l:[CARD.get(q,q) for q in l] # "one forty eight" for 148th is only a soft "th"
        if near(a)!=near(b): return 0
        if a!=b and not (len(a)==len(b) and sum(i!=j for i,j in zip(a,b))==1): return 0
        x,y=' '.join(q for q in w if q not in FIX),' '.join(q for q in g if q not in FIX)
        if not x: return 1 if not y else .5
        return 1 if x==y else difflib.SequenceMatcher(None,ipa(x),ipa(y)).ratio() if y else 0
    SHOULD=os.environ.get('OPEN')=='It should be'; OPEN=os.environ.get('OPEN',"That's") # "That'll be" for the few that blend badly, like "that's eighth"
    OUT=os.environ.get('OUT','roads/v2'); os.makedirs(S+'/'+OUT,exist_ok=True); FACE=os.environ.get('FACE'); PH=json.load(open(lj)) if FACE else {}; L=sorted(PH,key=lambda k:(k[-1],k))[wi::wn] if FACE else L
    def done(k):
        p=f'{S}/{'bank/face/'+k if FACE else OUT+'/'+slug(k)}.json'; return os.path.exists(p) and json.load(open(p))['ok']
    LET=dict(eya='a',ay='a',eh='a',bee='b',be='b',see='c',sea='c'); abc=lambda t:re.sub(r'(exit .*?) (eya|ay|eh|bee|be|see|sea)(?=\W*$)',lambda m:m[1]+' '+LET[m[2]],re.sub(r'(\d) ?-?([abc])\b',r'\1 \2',t)) # exit 164A, "one sixty four ay"
    same=lambda t:' '.join(words(abc(t.lower()).replace('’',"'").replace("you'll",'you will').replace('alright','all right').replace('okay','ok')))
    if os.environ.get('CHECK'): # listen to each finished clip by itself, and list any that don't sound right
        V=os.environ['CHECK']; D=os.environ.get('DST',''); seen=json.load(open(f'{S}/roads/checked{D}{wi}.json')) if os.path.exists(f'{S}/roads/checked{D}{wi}.json') else {}
        for k in L:
            f=f'{V}/{D or 'road'}/{k.partition('-')[2] if FACE else slug(k)}.mp3'
            if not os.path.exists(f) or (k in seen and seen[k][2]>=os.path.getmtime(f)): continue
            if time.time()-T0>lim: print('TIME',flush=True); break
            y,_=librosa.load(f,sr=16000,mono=True); st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(8000,'float32'),y,np.zeros(8000,'float32')])); asr.decode_stream(st); seen[k]=[float(same(st.result.text)==same(PH[k])) if FACE else round(score(spoken(k),st.result.text),2),st.result.text,time.time(),round(len(y)/16000,2)]
        json.dump(seen,open(f'{S}/roads/checked{D}{wi}.json','w')); print('checked',len(seen),'bad',sum(v[0]<.6 for v in seen.values())); sys.exit()
    SP=[.8,.85,.75,.8,.7,.9]
    TIER=int(os.environ.get('TIER',50)) # finish the busiest roads, retries and all, before moving on
    for tier,rnd,B in [(t,r,b) for t in range(0,len(L),TIER) for r,b in enumerate(json.loads(os.environ.get('BATCH','[6,4,3,2,1,1]')))]:
        todo=[k for k in L[tier:tier+TIER] if not done(k)]
        if todo: print('tier',tier,'round',rnd,'left',len(todo),flush=True)
        for q in range(0,len(todo),B):
            if time.time()-T0>lim: print('TIME',flush=True); sys.exit()
            ks=todo[q:q+B]; t0=time.time(); g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=int(os.environ.get('STEPS',5)); g.reference_text=RT; g.speed=float(os.environ['SPEED']) if 'SPEED' in os.environ else SP[rnd%6]
            o=tts.generate((' '.join(PH[k] for k in ks) if FACE else ' '.join(OPEN+' '+re.sub(r'(east|west) (eigh|elev)',r'\1, \2',re.sub(r'(Avenue) (?=N|S|E|W)',r'\1, ',spoken(k)) if rnd>2 else spoken(k))+'.' for k in ks)),g); x=np.array(o.samples,dtype='float32'); sr=o.sample_rate
            if len(x)<3000: continue
            y=librosa.resample(x,orig_sr=sr,target_sr=16000); st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(4000,'float32'),y,np.zeros(6000,'float32')])); asr.decode_stream(st); tok,ts=st.result.tokens,[t-.25 for t in st.result.timestamps]
            txt=''.join(tok); pos=[]; c=0; at=[]
            for t in tok: at.append(c); c+=len(t)
            for m in re.finditer(FACE or (r"(?<![A-Za-z])[Ii]t should be(?![a-z'])" if SHOULD else 0) or r"(?<![A-Za-z])[Tt]hat(?:'ll be| will be|'s|s| is)?(?![a-z'])",txt,flags=re.I if FACE else 0): pos.append(next(i for i in range(len(at)-1,-1,-1) if at[i]<=m.start()))
            if len(pos)!=len(ks): print('  split',len(pos),'of',len(ks),txt[:140],flush=True); continue
            e=np.convolve(x**2,np.ones(int(.03*sr))/int(.03*sr),'same'); cuts=[0]
            env=np.sqrt(e/e.max()); starts=[0]; ends=[]; gaps=[]
            for p in pos[1:]: # the real pause between two names: the longest quiet stretch around the change
                a,b=int(max(0,ts[p-1]-.05)*sr),int((ts[p]+.12)*sr); dq=np.diff(np.concatenate([[0],(env[a:b]<.05).astype(int),[0]])); u,v=np.where(dq==1)[0],np.where(dq==-1)[0]
                if len(u): i=int(np.argmax(v-u)); gaps.append((v[i]-u[i])/sr); ends.append(a+min(int(v[i]),int(max(u[i]+.12*sr,min(u[i]+.26*sr,v[i]-.06*sr))))); starts.append(a+max(int(u[i]),int(v[i]-.06*sr)))
                else: gaps.append(0); ends.append((a+b)//2); starts.append((a+b)//2)
            ends.append(len(x)); sim=float(emb(y)@dad); res=[]
            for i,k in enumerate(ks):
                got=''.join(tok[pos[i]:pos[i+1] if i+1<len(pos) else None]).strip(); s=(1 if same(got)==same(PH[k]) else 0) if FACE else score(spoken(k),got); seg=x[starts[i]:ends[i]]; gap=min([9]+gaps[max(0,i-1):i+1]); edge=0 if gap>.04 else 1; z=librosa.resample(seg,orig_sr=sr,target_sr=16000); st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(8000,'float32'),z,np.zeros(8000,'float32')])); asr.decode_stream(st); alone=st.result.text; t1=(1 if same(alone)==same(PH[k]) else 0) if FACE else score(spoken(k),alone) if re.match(r"\W*it should be\b" if SHOULD else r"\W*that('ll be| will be|'s|s| is)?\b",alone,flags=re.I) else 0; wps=(len((PH[k] if FACE else spoken(k)).split())+1)/(len(seg)/sr); s=t1; got=alone; ok=bool(t1>=.72 and edge<.06 and sim>.55 and 1.2<wps<6.5)
                p=f'{S}/{'bank/face/'+k if FACE else OUT+'/'+slug(k)}'; old=json.load(open(p+'.json')) if os.path.exists(p+'.json') else None; new=dict(name=k,ok=ok,s=round(s,2),sim=round(sim,2),edge=round(edge,3),wps=round(wps,1),got=got,round=rnd)
                if not old or (ok,s,sim)>(old['ok'],old['s'],old['sim']): sf.write(p+'.wav',seg,sr); json.dump(new,open(p+'.json','w'))
                res.append(f"{'ok' if ok else 'NO'} {s:.2f} {got[7:45]}" if not ok else 'ok')
            print(rnd,q,round(time.time()-t0,1),'s sim',round(sim,2),' | '.join(res),flush=True)
    print('DONE',flush=True)
