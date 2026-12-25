import sys,math,json,struct,gzip,time,numpy as np,duckdb,shapely,re
from collections import Counter,defaultdict
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
S=sys.argv[1]; T0=time.time(); log=lambda *a:print(round(time.time()-T0),'s',*a,flush=True)
C=(47.6076,-122.1522); R=75.6*1609.344; KX=111320*math.cos(math.radians(C[0])); KY=110950
con=duckdb.connect()
CL=['motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service','ferry']
W="class in ('motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street')"
fer=con.sql("select id,names.primary n,ST_AsWKB(geometry) g,connectors from 'ov/segment.parquet' where subtype='water'").fetchall() if 0 else con.sql("select id,names.primary n,geometry g,connectors from 'ov/segment.parquet' where subtype='water'").fetchall()
fe=[]; FK=[]
for i,n,g,cn in fer:
    ls=shapely.from_wkb(bytes(g)); c=np.array(ls.coords)
    if (np.hypot((c[:,0]-C[1])*KX,(c[:,1]-C[0])*KY)<R).all():
        ok=bool(n) and not re.search(r'foot|passenger|fast|taxi|harbour|alaska|victoria|cruise|tillicum|clipper|berth|tour|water ',n,re.I); print('ferry',ok,n,len(cn))
        if ok: fe+= [c[0],c[-1]]; FK.append(i)
fe=np.array(fe); 
near=' or '.join(f"(bbox.xmin>{x-.014} and bbox.xmax<{x+.014} and bbox.ymin>{y-.009} and bbox.ymax<{y+.009})" for x,y in fe) or 'false'
cols="id,geometry,class,subclass,names.primary,routes,connectors,access_restrictions,prohibited_transitions,speed_limits,road_flags,subtype"
rows=con.sql(f"select {cols} from 'ov/segment.parquet' where (subtype='road' and ({W} or (class='service' and coalesce(subclass,'')='' and ({near})))) or id in ({','.join(repr(i) for i in FK) or 'NULL'})").fetchall()
log('rows',len(rows))
Zz,X0,Y0=map(int,open('dem/meta.txt').read().split()); dem=np.load('dem/dem.npy',mmap_mode='r')
def elev(xy):
    n=2**Zz*256; x=(xy[:,0]+180)/360*n-X0*256-.5; y=(1-np.arcsinh(np.tan(np.radians(xy[:,1])))/math.pi)/2*n-Y0*256-.5
    return map_coordinates(dem,[y,x],order=1,mode='nearest',output='float32')/4*3.28084
MV={'motor_vehicle','car','vehicle'}
def cov(b,a,e):
    if not b: return 1.
    return max(0,min(e,b[1])-max(a,b[0]))/max(e-a,1e-9)
segs=[]; use=Counter()
for r in rows:
    c=shapely.get_coordinates(shapely.from_wkb(bytes(r[1])))
    if np.hypot((c[0,0]-C[1])*KX,(c[0,1]-C[0])*KY)>R or np.hypot((c[-1,0]-C[1])*KX,(c[-1,1]-C[0])*KY)>R: continue
    fl=r[10] or []
    if any('is_abandoned' in f['values'] or 'is_under_construction' in f['values'] for f in fl): continue
    segs.append((r,c)); 
    for k in {x['connector_id'] for x in r[6]}: use[k]+=1
    use[r[6][0]['connector_id']]+=1; use[r[6][-1]['connector_id']]+=1
log('segs',len(segs))
NID={}; NXY=[]
def nid(k,xy):
    if k not in NID: NID[k]=len(NXY); NXY.append(xy)
    return NID[k]
names={'':0}; refs={'':0}
def ix(d,k): return d.setdefault(k or '',len(d))
SP={'motorway':60,'trunk':50,'primary':35,'secondary':35,'tertiary':30,'unclassified':30,'residential':25,'living_street':12,'service':12,'ferry':14}
E=[];G=[];ES=[];segEdges={};PT=[]
FW,BW,LINK,RND,BR,TU,FR,PRV=1,2,4,8,16,32,64,128
for r,c in segs:
    ferry=r[11]=='water'; cls='ferry' if ferry else r[2]
    d=np.concatenate([[0],np.cumsum(np.hypot(np.diff(c[:,0])*KX,np.diff(c[:,1])*KY))]); L=d[-1]
    if L<=0: continue
    cn=[(x['at'],x['connector_id']) for x in r[6]]; cn.sort()
    keep=[cn[0]]+[x for x in cn[1:-1] if use[x[1]]>=2]+[cn[-1]] if len(cn)>1 else cn
    if len(keep)<2: continue
    ref=''
    for rt in r[5] or []:
        n,rf=rt['network'] or '',rt['ref'] or ''
        if rf and n.startswith('US:'): ref={'US:I':'I-','US:US':'US ','US:WA':'SR '}.get(n,'')+rf if n in('US:I','US:US','US:WA') else ref
        if n=='US:I': break
    fl=r[10] or []; lst=[]
    for (a,ka),(b,kb) in zip(keep,keep[1:]):
        if b-a<=1e-9: continue
        f=FW|BW; prv=False
        den=set(); alw=set()
        for q in r[7] or []:
            w=q['when'] or {}; hd=w.get('heading'); md=w.get('mode'); 
            if w.get('vehicle') or w.get('during') or cov(q['between'],a,b)<.5: continue
            if md and not MV&set(md): continue
            dirs={FW} if hd=='forward' else {BW} if hd=='backward' else {FW,BW}
            if q['access_type']=='denied' and not w.get('using') and not w.get('recognized'): den|=dirs
            elif q['access_type'] in('allowed','designated'):
                if w.get('recognized') or w.get('using'): prv=True
                if md or not hd: alw|=dirs if not w.get('recognized') else set()
        for x in den-(alw if len(den)==2 else set()): f&=~x
        if not f&3: continue
        for q in fl:
            if cov(q['between'],a,b)>=.5:
                v=q['values']; f|=(LINK if 'is_link' in v else 0)
        if r[3]=='link': f|=LINK
        if prv: f|=PRV
        if ferry: f|=FR
        spd=0
        for q in r[9] or []:
            m=q['max_speed']; w=q['when'] or {}
            if m and not w.get('mode') and not w.get('vehicle') and not w.get('during') and cov(q['between'],a,b)>=.5: spd=m['value']*(1 if m['unit']=='mph' else .621)
        s0,s1=a*L,b*L; m=(d>s0+.01)&(d<s1-.01)
        dd=np.concatenate([[s0],d[m],[s1]]); g=np.stack([np.interp(dd,d,c[:,0]),np.interp(dd,d,c[:,1])],1)
        n0,n1=nid(ka,g[0]),nid(kb,g[-1]); ln=s1-s0; k=max(1,round(ln/35))
        sp=np.linspace(s0,s1,k+1); smask=np.zeros(k+1,bool); bt=0
        for q in fl:
            v=q['values']
            if 'is_bridge' in v or 'is_tunnel' in v:
                lo,hi=(q['between'] or [0,1]); lo*=L; hi*=L; smask|=(sp>=lo-6)&(sp<=hi+6)
                if cov(q['between'],a,b)>=.5: bt|=BR if 'is_bridge' in v else TU
        if ferry: smask[:]=True
        f|=bt; lst.append((ka,kb,len(E)))
        ES.append((np.stack([np.interp(sp,d,c[:,0]),np.interp(sp,d,c[:,1])],1),smask))
        E.append([n0,n1,ix(names,r[4]),ix(refs,ref),CL.index(cls),int(round(spd or (35 if f&LINK and cls in('motorway','trunk') else SP[cls]))),f,ln]); G.append(g)
    segEdges[r[0]]=lst
    if r[8]: PT.append((r[0],r[8]))
N=len(NXY); NXY=np.array(NXY); A=np.array([e[:7] for e in E]); LN=np.array([e[7] for e in E]); log('nodes',N,'edges',len(E))
# strongly connected core
fw=(A[:,6]&1)>0; bw=(A[:,6]&2)>0
I=np.concatenate([A[fw,0],A[bw,1]]); J=np.concatenate([A[fw,1],A[bw,0]])
nc,lab=connected_components(coo_matrix((np.ones(len(I)),(I,J)),shape=(N,N)),connection='strong'); big=np.bincount(lab).argmax(); keepN=lab==big
keepE=keepN[A[:,0]]&keepN[A[:,1]]; log('core nodes',keepN.sum(),'edges',keepE.sum()); print('ferries kept',{list(names)[A[i,2]] for i in np.where(keepE&((A[:,6]&64)>0))[0]})
# elevations
cnt=np.array([len(x[0]) for x in ES]); P=np.concatenate([x[0] for x in ES]); M=np.concatenate([x[1] for x in ES]); off=np.concatenate([[0],np.cumsum(cnt)]); H=elev(P)
NE=elev(NXY); known=np.zeros(N,bool); first=off[:-1]; last=off[1:]-1
known[A[~M[first],0]]=True; known[A[~M[last],1]]=True
fe_n=np.unique(np.concatenate([A[(A[:,6]&64)>0,0],A[(A[:,6]&64)>0,1]])) ; known[fe_n]=True; NE=np.maximum(NE,0)
u=~known; log('unknown (inside bridge/tunnel) nodes',u.sum())
sel=u[A[:,0]]|u[A[:,1]]; a,b,w=A[sel,0],A[sel,1],1/np.maximum(LN[sel],5)
for _ in range(1500):
    s=np.bincount(a,w*NE[b],N)+np.bincount(b,w*NE[a],N); t=np.bincount(a,w,N)+np.bincount(b,w,N); NE[u]=(s[u]/np.maximum(t[u],1e-9))
EL=[]
for i in np.where(keepE)[0]:
    h=H[off[i]:off[i+1]].copy(); m=M[off[i]:off[i+1]].copy(); h[0],h[-1]=NE[A[i,0]],NE[A[i,1]]; m[0]=m[-1]=False
    if m.any(): q=np.arange(len(h)); h[m]=np.interp(q[m],q[~m],h[~m])
    EL.append(np.maximum(h,-20))
np.savez(S+'/build/dbg.npz',NE=NE)
# order nodes spatially, edges by from-node
nn=np.where(keepN)[0]; cell=((NXY[nn,1]*50).astype(int))*100000+((NXY[nn,0]+180)*2000).astype(int); nn=nn[np.argsort(cell)]; new=-np.ones(N,int); new[nn]=np.arange(len(nn))
ei=np.where(keepE)[0]; o=np.argsort(new[A[ei,0]],kind='stable'); el=[EL[i] for i in o]; ei=ei[o]; newE=-np.ones(len(E),int); newE[ei]=np.arange(len(ei))
deg=np.bincount(np.concatenate([new[A[ei,0]],new[A[ei,1]]]),minlength=len(nn))
# lights & stops
nflag=np.zeros(len(nn),np.uint8); xy=np.stack([NXY[nn,0]*KX,NXY[nn,1]*KY],1); jn=np.where(deg>=3)[0]; t=cKDTree(xy[jn])
def pts(c): return np.array(con.sql(f"select (bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2 from 'ov/infra.parquet' where class='{c}'").fetchall())
def snap(c,rad,bit):
    p=pts(c); q=np.stack([p[:,0]*KX,p[:,1]*KY],1); dd,j=t.query(q); ok=dd<rad; nflag[jn[j[ok]]]|=bit; return ok.sum(),len(p)
log('lights',snap('traffic_signals',32,1),'nodes',(nflag&1).sum())
ends=[];who=[]
eflag=A[ei,6].astype(np.uint16)
for k,i in enumerate(ei):
    g=G[i]; q=np.stack([g[:,0]*KX,g[:,1]*KY],1)
    for side in(0,1):
        s=q if side==0 else q[::-1]; dv=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(s,axis=0).T))])
        for z in(4,10,16,22): 
            if z<dv[-1]*.6: ends.append((np.interp(z,dv,s[:,0]),np.interp(z,dv,s[:,1]))); who.append((k,side))
te=cKDTree(np.array(ends)); p=pts('stop'); dd,j=te.query(np.stack([p[:,0]*KX,p[:,1]*KY],1)); 
STF,STT=256,512
for q,(x,jj) in enumerate(zip(dd,j)):
    if x<7: k,side=who[jj]; eflag[k]|=STF if side==0 else STT
snapstop=t.query(np.stack([p[:,0]*KX,p[:,1]*KY],1)); nflag[jn[snapstop[1][snapstop[0]<2.5]]]|=2
log('stop edge flags',((eflag&768)>0).sum())
# restrictions
RS=set()
for sid,pt in PT:
    for q in pt:
        w=q['when'] or {}; seq=q['sequence']
        if len(seq)!=1 or w.get('during') or w.get('using') or w.get('recognized') or w.get('vehicle') or (w.get('mode') and not MV&set(w['mode'])): continue
        k,ts=seq[0]['connector_id'],seq[0]['segment_id']
        for (a0,b0,e0) in segEdges.get(sid,[]):
            for d0 in(0,1):
                if (b0 if d0==0 else a0)!=k or (w.get('heading') and w['heading']!=('forward' if d0==0 else 'backward')): continue
                for (a1,b1,e1) in segEdges.get(ts,[]):
                    for d1 in(0,1):
                        if (a1 if d1==0 else b1)!=k or (q['final_heading'] and q['final_heading']!=('forward' if d1==0 else 'backward')): continue
                        if newE[e0]>=0 and newE[e1]>=0 and e0!=e1: RS.add((newE[e0]*2+d0,newE[e1]*2+d1))
RS=np.array(sorted(RS),np.uint32); log('restrictions',len(RS))
# encode
def vi(vals):
    out=bytearray()
    for v in vals:
        v=int(v); v=(v<<1)^(v>>63)
        while v>127: out.append(v&127|128); v>>=7
        out.append(v)
    return bytes(out)
Q=1e5; nq=np.round(NXY[nn]*Q).astype(np.int64); gb=bytearray(); npt=0
for i in ei:
    g=G[i]; 
    ls=shapely.simplify(shapely.linestrings(np.stack([g[:,0]*KX,g[:,1]*KY],1)),2.0); s=shapely.get_coordinates(ls); q=np.round(np.stack([s[:,0]/KX,s[:,1]/KY],1)*Q).astype(np.int64)
    p0=nq[new[A[i,0]]]; mid=q[1:-1]; npt+=len(mid); dl=np.diff(np.vstack([p0[None],mid]),axis=0) if len(mid) else np.zeros((0,2),int); gb+=vi([len(mid)]); gb+=vi(dl.ravel())
eb=bytearray()
nel=np.round(NE[nn]).astype(np.int16)
for k,h in enumerate(el):
    v=np.round(h).astype(int); v[0]=nel[new[A[ei[k],0]]]; eb+=vi([len(v)-2]) ; eb+=vi(np.diff(v[:-1]))
def rm(d,col):
    inv=list(d); u=np.unique(np.concatenate([[0],A[ei,col]])); m={o:i for i,o in enumerate(u)}; return [inv[i] for i in u],np.array([m[v] for v in A[ei,col]])
nl,ni=rm(names,2); rl,ri=rm(refs,3)
sec={'nlng':np.diff(nq[:,0],prepend=0).astype(np.int32),'nlat':np.diff(nq[:,1],prepend=0).astype(np.int32),'nel':nel,'nflag':nflag,
'efrom':np.diff(new[A[ei,0]],prepend=0).astype(np.uint32),'eto':(new[A[ei,1]]-new[A[ei,0]]).astype(np.int32),'ename':ni.astype(np.uint16),'eref':ri.astype(np.uint8),'ecls':A[ei,4].astype(np.uint8),'espd':A[ei,5].astype(np.uint8),'eflag':eflag,'elen':np.round(LN[ei]).clip(1).astype(np.uint32),'restr':RS.ravel(),'geom':np.frombuffer(bytes(gb),np.uint8),'elev':np.frombuffer(bytes(eb),np.uint8)}
print('names',len(nl),'refs',len(rl),'geom pts',npt)
assert len(nl)<65536 and len(rl)<256
meta={'v':1,'names':nl,'refs':rl,'cls':CL,'sections':[]}; body=bytearray()
for k,v in sec.items():
    while len(body)%4: body.append(0)
    b=v.tobytes(); meta['sections'].append([k,v.dtype.name,len(body),len(v)]); body+=b
j=json.dumps(meta,ensure_ascii=False,separators=(',',':')).encode(); j+=b' '*((4-len(j)%4)%4)
raw=struct.pack('<I',len(j))+j+bytes(body); z=gzip.compress(raw,9); open(S+'/build/roads.bin.gz','wb').write(z); log('raw',len(raw)/1e6,'gz MB',len(z)/1e6)
for k,v in sec.items(): print(k,round(len(gzip.compress(v.tobytes(),6))/1e6,2),end=' ')
