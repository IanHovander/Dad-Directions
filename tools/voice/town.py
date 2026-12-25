"""Local names the checker has never heard of: compare by sound with what it hears when a standard voice says them right (ref.py). town.py <workdir> <voice dir> <worker> <workers> <first> <last> <seconds>"""
import sys; src=open(sys.argv[1]+'/py/places.py').read(); import os; os.environ['RETRY']='1'; exec(src[:src.index('OK=float(')].replace("print('DONE nothing left'); sys.exit()","sys.exit('DONE nothing left')"))
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
es=EspeakBackend('en-us',with_stress=False); REF=json.load(open(S+'/ref.json')); VOW=set('aeiouæɑɐɔəɚɛɜɪʊʌᵻ'); PAIR=[set(x) for x in ('pb','td','kɡ','fv','sz','θð','ʃʒ','mn','lɹ','lw','θf','ɾt','ɾd','nŋ')]
snd=lambda p:[c for c in re.sub('[ˈˌː ]','',p) if c.isalpha()]; ph=lambda x:snd(es.phonemize([nums(x)],strip=True)[0]) if re.search('[A-Za-z0-9]',x) else []
def near(a,b): # how alike two strings of sounds are, 0 to 1
    if not a or not b: return 0
    c=lambda x,y:0 if x==y else .4 if (x in VOW and y in VOW) or {x,y} in PAIR else 1; q=[u*.8 for u in range(len(b)+1)]
    for x in a:
        n=[q[0]+.8]
        for u,y in enumerate(b): n.append(min(q[u+1]+.8,n[-1]+.8,q[u]+c(x,y)))
        q=n
    return max(0,1-q[-1]/max(len(a),len(b)))
def like(n,h,w): r=REF[n]; g=ph(h); return max([near(g,snd(r['ipa']))]+[near(g,ph(x)) for x in r[w] if near(ph(x),snd(r['ipa']))>.5])
rec=lambda k:(json.load(open(OUT+k+'.json')) if os.path.exists(OUT+k+'.json') else None); n=made=0; T=int(os.environ.get('TRIES',8)); CAR=["And right there on your left, that's it.","And right there on your right, that's it.","You come to a light. Take a right. And right there on your left, that's it."]
SKIP=set(json.load(open(S+'/tried.json'))) if os.path.exists(S+'/tried.json') else set()
byn={x['n']:x['k'] for x in json.load(open(S+'/places.json'))}; names=json.load(open(S+'/towns.json')); ks=[byn[n] for n in names if n in byn and n in REF and (n in ('Tacoma','Tacoma Dome') or not (rec(byn[n]) or {}).get('ok'))][wi::wn]; N={v:k for k,v in byn.items()}
for k in ks:
    best=0
    for t in range(T):
        if time.time()-T0>lim: print('TIME made',made,'of',n,flush=True); sys.exit()
        g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=[5,6,8][t%3]; g.reference_text=RT; g.speed=[.8,.7,.85,.75][t%4]; o=eng.generate(CAR[t%3]+' '+tts(say(N[k]))+'.',g); x=np.array(o.samples,dtype='float32'); sr=o.sample_rate; y=librosa.resample(x,orig_sr=sr,target_sr=16000); r=hear(y,4000,6000); tok,ts=r.tokens,[u-.25 for u in r.timestamps]; txt=''.join(tok); at=[]; c=0
        for u in tok: at.append(c); c+=len(u)
        M=list(re.finditer(r"that(?:'s| is|s)? it(?![a-z])",txt,re.I)); idx=lambda p:next(i for i in range(len(at)-1,-1,-1) if at[i]<=p)
        if not M: continue
        z=idx(M[-1].end()-1); f=z+1
        while f<len(tok) and not re.search('[A-Za-z0-9]',tok[f]): f+=1
        if f>=len(tok): continue
        env=np.sqrt(np.convolve(x**2,np.ones(int(.03*sr))/int(.03*sr),'same')); env/=env.max(); a,b=int((ts[z]+.02)*sr),int((ts[f]+.12)*sr); q=np.diff(np.concatenate([[0],(env[a:b]<.05).astype(int),[0]])); u,v=np.where(q==1)[0],np.where(q==-1)[0]
        if not len(u) or (v-u).max()<.05*sr: continue
        j=int(np.argmax(v-u)); seg=x[max(a+int(u[j]),a+int(v[j])-int(.06*sr)):]
        if len(seg)<.25*sr: continue
        sim=float(emb(y)@dad); w=clean(seg,sr); got=hear(librosa.resample(w,orig_sr=48000,target_sr=16000)).text; ctx=like(N[k],txt[M[-1].end():],'after'); s=like(N[k],got,'alone'); q=ctx*.6+s*.4; exact=norm(txt[M[-1].end():])==norm(plain(say(N[k]))); good=sim>.5 and (ctx>=.78 and s>=.7 and q>=.865 or exact and s>=.5 and len(w)>.35*48000); print('   ',t+1,N[k],'| in the sentence:',txt[M[-1].end():],round(ctx,2),'| alone:',got,round(s,2),'ok' if good else '',flush=True)
        if good and q>best:
            best=q; made+=1; subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',f'{V}/place/{k}.mp3'],input=w.astype('float32').tobytes(),check=True); json.dump(dict(k=k,n=N[k],ok=True,s=round(s,3),sim=round(sim,2),got=got,ctx=round(ctx,3),rnd=11),open(OUT+k+'.json','w'))
        if best>=.93: break
    n+=1; print('ok' if best else 'NO',t+1,N[k],round(best,2),flush=True)
print('DONE made',made,'of',n)
