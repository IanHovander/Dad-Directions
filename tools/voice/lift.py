# bring a swallowed "just" up to the level of the words around it
import numpy as np
def lift(x,sr,s,goal=-2.0,most=9.0): # s = where the word starts, seconds
    n=int(.04*sr); e=np.sqrt(np.convolve(x**2,np.ones(n)/n,'same'))+1e-7; top=np.percentile(20*np.log10(e[::n//2]),90); a,b=int(max(0,s-.09)*sr),int((s+.34)*sr); seg=20*np.log10(e[a:b]); now=seg[int(.06*sr):int(.30*sr)].max()-top; up=min(most,goal-now)
    if up<=.5: return x,0.
    p=a+int(.06*sr)+int(np.argmax(seg[int(.06*sr):int(.30*sr)])); q=np.where(20*np.log10(e[p:min(len(x),p+int(.3*sr))])-top<now-9)[0]; end=p+(int(q[0]) if len(q) else int(.16*sr))+int(.05*sr); g=np.zeros(len(x)); r=int(.05*sr); g[a:min(end,len(x))]=1; k=np.hanning(2*r+1); g=np.convolve(g,k/k.sum(),'same'); return (x*10**(up*g/20)).astype('float32'),round(float(up),1)
