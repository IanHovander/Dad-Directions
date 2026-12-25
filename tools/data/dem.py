# fetch z13 terrarium tiles covering roads in the 75-mile circle; store as float16-ish int16 (decimetres... units 0.25m)
import sys,io,math,time,threading,requests,numpy as np,os
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
S=sys.argv[1]; Z=13; C=(47.6076,-122.1522); R=77*1609.344
def ll(x,y): n=2**Z; return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n)))),x/n*360-180
def d(a,b):
    k=math.cos(math.radians(C[0])); return math.hypot((a[0]-b[0])*110950,(a[1]-b[1])*111320*k)
n=2**Z; tx=lambda lo:int((lo+180)/360*n); ty=lambda la:int((1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n)
x0,x1=tx(C[1]-1.68),tx(C[1]+1.68); y0,y1=ty(C[0]+1.13),ty(C[0]-1.13)
T=[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1) if d(ll(x+.5,y+.5),C)<R+4500]
arr=np.lib.format.open_memmap(S+'/dem/dem.npy',mode='w+',dtype='int16',shape=((y1-y0+1)*256,(x1-x0+1)*256))
loc=threading.local(); bad=[]
def g(t):
    if not hasattr(loc,'s'): loc.s=requests.Session()
    for i in range(6):
        try:
            r=loc.s.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{t[0]}/{t[1]}.png',timeout=40)
            if r.status_code==200:
                a=np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype('float32'); h=a[...,0]*256+a[...,1]+a[...,2]/256-32768
                arr[(t[1]-y0)*256:(t[1]-y0+1)*256,(t[0]-x0)*256:(t[0]-x0+1)*256]=np.clip(h*4,-2000,32000).round(); return
        except Exception as e: pass
        time.sleep(1+i)
    bad.append(t)
t0=time.time()
with ThreadPoolExecutor(24) as ex: list(ex.map(g,T))
arr.flush(); open(S+'/dem/meta.txt','w').write(f'{Z} {x0} {y0}'); print(len(T),'tiles',round(time.time()-t0),'s bad',len(bad),arr.shape)
