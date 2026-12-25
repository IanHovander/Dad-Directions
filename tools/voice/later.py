"""The joined-up line, said in one breath and cut at his pauses. later.py <workdir> <voice dir> <worker> <workers> [seconds]"""
import sys,json,re,os; S,V,wi,wn=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); LIM=float(sys.argv[5]); src=open(S+'/py/places.py').read(); sys.argv=['x',S,S+'/vout',str(wi),str(wn),'3000','3200']; exec(src[:src.index('OK=float(')])
P=json.load(open('/home/user/Dad-Directions/docs/voice/phrases.json')); get=lambda k:P[k+'.1']; PICK=json.load(open(S+'/ltmiss.json')); LK=PICK[wi:]+PICK[:wi]; EN=['close.right','there.right','close.left','there.left','close.exit','there']; D=S+'/later_c/'; os.makedirs(D,exist_ok=True); n=wi; w=lambda t:norm(t).replace("'",'')
def keep(k,seg,sr,sim):
    y=clean(seg,sr); a=hear(librosa.resample(y,orig_sr=48000,target_sr=16000)).text; ok=w(a)==w(get(k)); sec=len(y)/48000; f=D+k+'.json'; old=json.load(open(f)) if os.path.exists(f) else None
    if ok and k in PICK: subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','48000','-ac','1','-i','-','-ar','24000','-c:a','libmp3lame','-b:a','40k',f'{D}{k}@{wi}{rnd}.mp3'],input=y.astype('float32').tobytes(),check=True); json.dump(dict(sim=sim),open(f'{D}{k}@{wi}{rnd}.json','w'))
    return f"{k} {'ok' if ok else 'NO: '+a[:50]}"
for rnd in range(14):
    for k in LK:
        if time.time()-T0>LIM: print('TIME'); sys.exit()
        if k not in PICK: continue
        e=EN[n%6]; g0=['gist.down','gist.up'][n//2%2]; n+=1; g=sherpa_onnx.GenerationConfig(); g.reference_audio=ref; g.reference_sample_rate=rsr; g.num_steps=[6,5,8][rnd%3]; g.reference_text=RT; g.speed=[.8,.85,.75,.9][rnd%4]
        o=eng.generate((get(g0)+' '+get(k) if n%4 else get(g0)[:-1]+', '+get(k)[0].lower()+get(k)[1:])+' '+get(e),g); x=np.array(o.samples,dtype='float32'); sr=o.sample_rate; y=librosa.resample(x,orig_sr=sr,target_sr=16000); r=hear(y,4000,6000); tok,ts=r.tokens,[u-.25 for u in r.timestamps]; txt=''.join(tok); at=[]; c=0
        for u in tok: at.append(c); c+=len(u)
        idx=lambda p:next(i for i in range(len(at)-1,-1,-1) if at[i]<=p); A=re.search(r"\band about\b",txt,re.I); B=re.search(r"\b(you'?ll take|you will take|it'?ll be|it will be)\b",txt[A.end():] if A else '',re.I)
        if not A or not B: print(rnd,k,'split:',txt[:120],flush=True); continue
        env=np.sqrt(np.convolve(x**2,np.ones(int(.03*sr))/int(.03*sr),'same')); env/=env.max(); cut=[]
        for p in (A.start(),A.end()+B.start()):
            i=idx(p); a,b=int(max(0,ts[i-1]-.02)*sr),int((ts[i]+.12)*sr); q=np.diff(np.concatenate([[0],(env[a:b]<.06).astype(int),[0]])); u,v=np.where(q==1)[0],np.where(q==-1)[0]
            if not len(u): break
            j=int(np.argmax(v-u)); cut.append((a+int(u[j]),a+int(v[j])))
        if len(cut)<2: print(rnd,k,'no pause',flush=True); continue
        sim=round(float(emb(y)@dad),3); pad=int(.03*sr); print(rnd,sim,keep(k,x[max(cut[0][0],cut[0][1]-pad):min(cut[1][1],cut[1][0]+2*pad)],sr,sim),'|',keep(g0,x[:min(cut[0][1],cut[0][0]+2*pad)],sr,sim),'|',keep(e,x[max(cut[1][0],cut[1][1]-pad):],sr,sim),flush=True)
print('DONE')
