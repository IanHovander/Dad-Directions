"""Another go at the names that wouldn't come out: one at a time, with the whole ending as a run-up. stub.py <workdir> <voice dir> <worker> <workers> <first> <last> <seconds>"""
import sys; src=open(sys.argv[1]+'/py/places.py').read(); import os; os.environ['RETRY']='1'; exec(src[:src.index('OK=float(')].replace("print('DONE nothing left'); sys.exit()","sys.exit('DONE nothing left')"))
ALT={'snoqualmie':['snow qualmy','snow qualmi','snoqualmi','snow qualmie','snowqualmie'],'tukwila':['tuquila','tuckwilla','tukwilla'],'sammamish':['some amish','samamish','sam amish'],'mukilteo':['muckletio','muckleteo','mukiltio','muckle teo','mckilteo'],'seatac':['see tac','sea tac','c tac','seat tack','sea tack'],'colman':['coleman'],'dock':['doc'],'issaquah':['isaquah','issaqua','isaqua','issquah'],'becu':['be coo','bcu','b coo','beaku'],'haggen':['hagen','haggin'],'factoria':['factorio'],'vashon':['vashan','vashaun'],'puyallup':['pew allup','piallup'],'burien':['burian','beurian'],'odle':['odell','oddle'],'lemay':['le may','la may'],'sigh':['psy','sy','cy'],'dennys':["denny's",'dennis'],'wafd':['wah fed','waffed'],'qdoba':['cudoba','kudoba'],'inglewood':['englewood'],'rite':['right','write'],'aid':['aide'],'si':['sigh','psy','sy']}
simple=lambda t:norm(t).replace("'",''); 
def score2(want,got):
    s=score(want,got); g=' '+simple(re.sub(r'\bTAC\b','tac',got))+' '; 
    for k,v in ALT.items():
        for a in v: g=g.replace(' '+a.replace("'",'')+' ',' '+k+' ')
    w=simple(plain(want)); return 1.0 if g.replace(' ','')==w.replace(' ','') else max(s,score(want,g.strip()) if g.strip() else 0)
rec=lambda k:(json.load(open(OUT+k+'.json')) if os.path.exists(OUT+k+'.json') else None); n=made=0; T=int(os.environ.get('TRIES',8)); CAR=["And right there on your left, that's it.","And right there on your right, that's it.","You come to a light. Take a right. And right there on your left, that's it."]
SKIP=set(json.load(open(S+'/tried.json'))) if os.path.exists(S+'/tried.json') else set()
for k in [x['k'] for x in L if x['n'] not in SKIP]:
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
        sim=float(emb(y)@dad); ctx=score2(say(N[k]),txt[M[-1].end():]); w=clean(seg,sr); got=hear(librosa.resample(w,orig_sr=48000,target_sr=16000)).text; s=score2(say(N[k]),got); good=sim>.5 and (s>=.87 or (ctx>=.95 and s>=.74)); old=rec(k)
        if good: subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',f'{V}/place/{k}.mp3'],input=w.astype('float32').tobytes(),check=True); made+=1
        if good or not old or s>old['s']: json.dump(dict(k=k,n=N[k],ok=good,s=s,sim=round(sim,2),got=got,ctx=ctx,rnd=9),open(OUT+k+'.json','w'))
        if good: break
    n+=1; print('ok' if good else 'NO',t+1,round(sim,2),N[k],'>',got,'| in the sentence:',txt[M[-1].end():] if M else '-',flush=True)
print('DONE made',made,'of',n)
