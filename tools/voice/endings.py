"""The last line of a trip, "You're about three hundred feet higher than where you started.", said right after "that's it" and cut there. endrec.py <workdir> <voice dir> <worker> <workers> <first> <last> <seconds>"""
import sys; src=open(sys.argv[1]+'/py/places.py').read(); import os; os.environ['RETRY']='1'; exec(src[:src.index('OK=float(')].replace("print('DONE nothing left'); sys.exit()","sys.exit('DONE nothing left')"))
P=json.load(open('/home/user/Dad-Directions/docs/voice/phrases.json')); D=S+'/ends/'; os.makedirs(D,exist_ok=True); WANT=int(os.environ.get('WANT',2)); CAR=["And right there on your left, that's it.","And right there on your right, that's it."]
def key(t,n): # same words, with the number as digits: "1,200", "twelve hundred" and "one thousand two hundred" all count
    t=t.lower().replace('’',"'").replace('you are',"you're"); t=re.sub(r'(?<=\d),(?=\d)','',t).replace('-',' '); t=re.sub(r"[^a-z0-9' ]",' ',t); t=re.sub(r'\s+',' ',t).strip()
    if n: 
        for w in SAY[n]: t=re.sub(r'\b'+w+r'\b',str(n),t)
    return t.replace("'",'')
F0=os.environ.get('FORM',''); FORM=lambda t:{'':t,'and':'And y'+t[1:],'are':'And you are'+t[6:],'now':'Now y'+t[1:]}[F0]
one='one two three four five six seven eight nine'.split(); K=[k for k in P if k.startswith('end.')]; num=lambda k:int(re.search(r'\d+',k)[0]); SAY={}
for k in K:
    n=num(k)
    if n and k.startswith('end.sea'):
        w=re.search(r'about (.*) feet',P[k])[1]; o=[w,w.replace('one ','a ',1) if w.startswith('one ') else w]; h=n//100
        if n>=1000 and n%1000: o+=[f"{one[n//1000-1]} thousand {one[n%1000//100-1]} hundred",f"{n//100} hundred"]
        if n<1000 and n%100: o+=[x.replace(' and ',' ') for x in o]+[f"{h} hundred and fifty"]
        SAY[n]=sorted(set(o+[f"{n//1000} thousand"] if n>=1000 and n%1000==0 else o+([f"{h} hundred"] if n%100==0 and n<1000 else [])),key=len,reverse=True)
have=lambda k:len([f for f in os.listdir(D) if f.startswith(k+'@') and f.endswith('.mp3')]); done=0
for rnd in range(12):
    left=[k for k in K if have(k)<WANT]
    if not left: break
    for k in (left[wi::wn] if len(left)>=wn else [left[wi%len(left)]]):
        if time.time()-T0>lim: print('TIME',done,flush=True); sys.exit()
        n=num(k); g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=[6,5,8][rnd%3]; g.reference_text=RT; g.speed=[.85,.8,.9,.75][rnd%4]; o=eng.generate(CAR[(rnd+wi)%2]+' '+FORM(P[k]),g); x=np.array(o.samples,dtype='float32'); sr=o.sample_rate; y=librosa.resample(x,orig_sr=sr,target_sr=16000); r=hear(y,4000,6000); tok,ts=r.tokens,[u-.25 for u in r.timestamps]; txt=''.join(tok); at=[]; c=0
        for u in tok: at.append(c); c+=len(u)
        M=list(re.finditer(r"that(?:'s| is|s)? it(?![a-z])",txt,re.I)); idx=lambda p:next(i for i in range(len(at)-1,-1,-1) if at[i]<=p)
        if not M: print('NO that',k,txt[:90],flush=True); continue
        z=idx(M[-1].end()-1); f=z+1
        while f<len(tok) and not re.search('[A-Za-z0-9]',tok[f]): f+=1
        if f>=len(tok): continue
        env=np.sqrt(np.convolve(x**2,np.ones(int(.03*sr))/int(.03*sr),'same')); env/=env.max(); a,b=int((ts[z]+.02)*sr),int((ts[f]+.12)*sr); q=np.diff(np.concatenate([[0],(env[a:b]<.05).astype(int),[0]])); u,v=np.where(q==1)[0],np.where(q==-1)[0]
        if not len(u) or (v-u).max()<.05*sr: print('NO gap',k,flush=True); continue
        j=int(np.argmax(v-u)); seg=x[max(a+int(u[j]),a+int(v[j])-int(.06*sr)):]; sim=float(emb(y)@dad); w=clean(seg,sr); got=hear(librosa.resample(w,orig_sr=48000,target_sr=16000)).text; A,B,C=key(FORM(P[k]),n),key(txt[M[-1].end():],n),key(got,n); a_=A.split(); off=lambda h:0 if h==A else 1 if len(h.split())==len(a_) and sum(x!=y for x,y in zip(a_,h.split()))==1 and all(x==y or x in ('now','youre','than','where','you') for x,y in zip(a_,h.split())) else 9; good=sim>.55 and min(off(B),off(C))==0 and max(off(B),off(C))<=1; e2=np.sqrt(np.convolve(w**2,np.ones(1440)/1440,'same')); e2/=e2.max(); q=np.diff(np.concatenate([[0],(e2[2400:-7200]<.04).astype(int),[0]])); u,v=np.where(q==1)[0],np.where(q==-1)[0]; gap=(v-u).max()/48000 if len(u) else 0
        if gap>.38: good=False
        if good: subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',f'{D}{k}@{wi}{rnd}.mp3'],input=w.astype('float32').tobytes(),check=True); json.dump(dict(exact=B==C,sim=round(sim,3),gap=round(float(gap),2),sec=round(len(w)/48000,2),got=got),open(f'{D}{k}@{wi}{rnd}.json','w')); done+=1
        print('ok' if good else 'NO',rnd,k,round(sim,2),round(float(gap),2),round(len(w)/48000,2),'|',got,'|',txt[M[-1].end():],flush=True)
print('DONE',done)
