import requests,re,io,sys,threading,time
import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor
BB=(-123.80,46.50,-120.53,48.72); H='https://overturemaps-us-west-2.s3.amazonaws.com/'; R='release/2026-12-16.0/'
out=sys.argv[1]; loc=threading.local()
def sess():
    if not hasattr(loc,'s'): loc.s=requests.Session()
    return loc.s
def rng(k,a,b):
    for i in range(6):
        try:
            r=sess().get(H+k,headers={'Range':f'bytes={a}-{b}'},timeout=90)
            if r.status_code==206: return r.content
        except Exception as e: pass
        time.sleep(1+i*2)
    raise RuntimeError('range failed '+k)
class F(io.RawIOBase):
    def __init__(s,k,n): s.k,s.n,s.p=k,n,0; t=min(n,1<<20); s.tail=rng(k,n-t,n-1); s.t0=n-t
    def seekable(s): return True
    def readable(s): return True
    def seek(s,o,w=0): s.p=o if w==0 else (s.p+o if w==1 else s.n+o); return s.p
    def tell(s): return s.p
    def read(s,n=-1):
        if n<0: n=s.n-s.p
        a,b=s.p,min(s.n,s.p+n); s.p=b
        if a>=b: return b''
        return s.tail[a-s.t0:b-s.t0] if a>=s.t0 else rng(s.k,a,b-1)
def keys(t):
    x=sess().get(H,params={'list-type':'2','prefix':R+'theme='+t+'/'}).text
    return [(k,int(n)) for k,n in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>',x,re.S)]
def one(a):
    k,n,cols=a
    f=pq.ParquetFile(pa.PythonFile(F(k,n),mode='r'),pre_buffer=True); m=f.metadata
    names={m.row_group(0).column(i).path_in_schema:i for i in range(m.num_columns)}
    g=[]
    for i in range(m.num_row_groups):
        r=m.row_group(i); st=lambda c:r.column(names['bbox.'+c]).statistics
        if st('xmin').min<=BB[2] and st('xmax').max>=BB[0] and st('ymin').min<=BB[3] and st('ymax').max>=BB[1]: g.append(i)
    if not g: return []
    have=set(f.schema_arrow.names); ts=[]
    for i in g:
        t=f.read_row_group(i,columns=[c for c in cols if c in have]); b=t['bbox']
        q=lambda c:pc.struct_field(b,c)
        ts.append(t.filter(pc.and_(pc.and_(pc.less_equal(q('xmin'),BB[2]),pc.greater_equal(q('xmax'),BB[0])),pc.and_(pc.less_equal(q('ymin'),BB[3]),pc.greater_equal(q('ymax'),BB[1])))))
    return ts
T={'segment':('transportation/type=segment','id geometry bbox subtype class subclass names routes connectors access_restrictions prohibited_transitions speed_limits road_flags level_rules road_surface'),
'infra':('base/type=infrastructure','id geometry bbox subtype class names source_tags'),
'water':('base/type=water','id geometry bbox subtype class names is_intermittent'),
'land_use':('base/type=land_use','id geometry bbox subtype class names'),
'land':('base/type=land','id geometry bbox subtype class names elevation'),
'address':('addresses/type=address','geometry bbox number street unit postcode postal_city address_levels'),
'place':('places/type=place','id geometry bbox names categories basic_category confidence addresses operating_status'),
'division':('divisions/type=division','id geometry bbox subtype class names population')}
for n in sys.argv[2:]:
    t0=time.time(); p,c=T[n]; ks=keys(p)
    with ThreadPoolExecutor(12) as ex: r=[t for l in ex.map(one,[(k,s,c.split()) for k,s in ks]) for t in l]
    t=pa.concat_tables(r,promote_options='permissive'); pq.write_table(t,f'{out}/{n}.parquet',compression='zstd'); print(n,t.num_rows,round(time.time()-t0),'s',flush=True)
