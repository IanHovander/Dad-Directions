import duckdb,json,gzip,struct,math,re,numpy as np
from collections import defaultdict
C=(47.6076,-122.1522); KX=111320*math.cos(math.radians(C[0])); KY=110950; MI=1609.344
con=duckdb.connect(); con.execute('set threads=2')
def dist(x,y): return math.hypot((x-C[1])*KX,(y-C[0])*KY)/MI
def vi(vals):
    out=bytearray()
    for v in vals:
        v=int(v); v=(v<<1)^(v>>63)
        while v>127: out.append(v&127|128); v>>=7
        out.append(v)
    return bytes(out)
DROP=set('home_service real_estate_service technical_service building_or_construction_service design_service media_service atm parking b2b_service b2b_transportation_and_storage_service b2b_office_and_professional_service b2b_science_and_technology_service supplier_or_distributor corporate_or_business_office condominium apartment event_or_party_service environmental_or_ecological_service family_service food_truck_stand professional_service rental_service travel_service attorney_or_law_firm legal_service financial_service diagnostics_imaging_or_lab_service printing_service manufacturer behavioral_or_mental_health_clinic wellness_service complementary_and_alternative_medicine sport_league youth_organization private_lodging housing_or_property_service charging_station public_transit_facility_or_service'.split())
IMP=set('park hospital airport library museum shopping_mall stadium_arena zoo aquarium college_university high_school state_park national_park beach golf_course lake ferry_terminal marina casino ski_resort city_hall warehouse_club campground mountain landmark historic_site'.split())
rows=con.execute("""select names.primary,(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,basic_category,confidence,addresses[1].locality,addresses[1].region,addresses[1].freeform from 'ov/place.parquet' where confidence>0.75 and coalesce(operating_status,'open')='open' and names.primary is not null order by confidence desc""").fetchall()
P=[];seen=set()
def street(a): # "19 148th Ave NE Ste B" -> "148th Ave NE": the road the front door is on
    a=re.sub(r'\s+',' ',(a or '').split(',')[0]).strip(); m=re.match(r'^\d+[A-Za-z]?(?:\s*-\s*\d+)?\s+(.*)$',a)
    if not m: return ''
    a=re.sub(r'\s*(?:#|\b(?:ste|suite|unit|apt|bldg|building|floor|fl|rm|room|space|spc|no)\b\.?).*$','',m[1],flags=re.I).strip(); return a if 3<=len(a)<=40 else ''
for n,x,y,c,cf,l,rg,ff in rows:
    d=dist(x,y); c=c or 'place'
    if d>75 or c in DROP or len(n)>60 or (rg and rg not in('WA','Washington','US-WA')): continue
    if d>40 and cf<.9 and c not in IMP: continue
    n=re.sub(r'\s+',' ',n).strip(); k=(n.lower(),round(x*400),round(y*600))
    if k in seen: continue
    seen.add(k); P.append((n,x,y,c,(l or '').strip().title(),2 if c in IMP else 1,street(ff)))
for n,x,y,s,p in con.execute("select names.primary,(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,subtype,coalesce(population,0) from 'ov/division.parquet' where names.primary is not null and subtype in('locality','neighborhood','macrohood')").fetchall():
    if dist(x,y)<75: P.append((n,x,y,'city' if s=='locality' else 'neighborhood','',9 if p>50000 else 7 if p>5000 else 4,''))
for n,x,y,e in con.execute("select names.primary,(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,elevation from 'ov/land.parquet' where class in('peak','volcano') and names.primary is not null").fetchall():
    if dist(x,y)<75: P.append((n,x,y,'peak','',3 if e else 1,''))
P.sort(key=lambda p:(int(p[2]*30),p[1])); cats=sorted({p[3] for p in P}); cit=sorted({p[4] for p in P}); ci={c:i for i,c in enumerate(cats)}; cj={c:i for i,c in enumerate(cit)}
sts=sorted({p[6] for p in P}); sk={c:i for i,c in enumerate(sts)}
X=np.round([p[1]*1e5 for p in P]).astype(int);Y=np.round([p[2]*1e5 for p in P]).astype(int)
def pack(meta,sec):
    body=bytearray(); meta['sections']=[]
    for k,v in sec.items():
        while len(body)%4: body.append(0)
        meta['sections'].append([k,v.dtype.name,len(body),len(v)]); body+=v.tobytes()
    j=json.dumps(meta,ensure_ascii=False,separators=(',',':')).encode(); j+=b' '*((4-len(j)%4)%4); return gzip.compress(struct.pack('<I',len(j))+j+bytes(body),9)
z=pack({'names':'\n'.join(p[0].replace('\n',' ') for p in P),'cats':cats,'cities':cit,'streets':'\n'.join(sts)},{'x':np.diff(X,prepend=0).astype(np.int32),'y':np.diff(Y,prepend=0).astype(np.int32),'cat':np.array([ci[p[3]] for p in P],np.uint8 if len(cats)<256 else np.uint16),'city':np.array([cj[p[4]] for p in P],np.uint16),'imp':np.array([p[5] for p in P],np.uint8),'st':np.array([sk[p[6]] for p in P],np.uint16 if len(sts)<65536 else np.uint32)})
open('build/places.bin.gz','wb').write(z); print('places',len(P),len(cats),len(cit),round(len(z)/1e6,2),'MB')
# every house number within 12 miles or so, and one for each side of each block past that
rows=con.execute("""with a as (select street s,trim(coalesce(address_levels[2].value,postal_city,'')) c,try_cast(regexp_extract(number,'^[0-9]+') as int) n,(bbox.xmin+bbox.xmax)/2 x,(bbox.ymin+bbox.ymax)/2 y from 'ov/address.parquet' where address_levels[1].value='WA' and street is not null)
select s,c,n,median(x),median(y),max(x)-min(x),max(y)-min(y) from a where n between 1 and 99999 and abs(x+122.1522)<.26 and abs(y-47.6076)<.18 group by s,c,n
union all select s,c,quantile_disc(n,.5),median(x),median(y),max(x)-min(x),max(y)-min(y) from a where n between 1 and 99999 and not(abs(x+122.1522)<.26 and abs(y-47.6076)<.18) group by s,c,n//100,n%2""").fetchall()
def tc(s):
    s=re.sub(r'\s+',' ',s).strip()
    return ' '.join(w if not w.isupper() or len(w)<2 else (w.lower() if w[0].isdigit() else w.capitalize()) for w in s.split(' '))
D=defaultdict(list)
for s,c,n,x,y,dx,dy in rows:
    if dist(x,y)<75 and dx<.02 and dy<.02: D[(tc(s),c.title())].append((n,x,y))
ks=sorted(D); st=sorted({k[0] for k in ks}); ct=sorted({k[1] for k in ks}); si={s:i for i,s in enumerate(st)}; cc={s:i for i,s in enumerate(ct)}
out=bytearray(); px=py=0
for k in ks:
    v=sorted(D[k]); pn=0; out+=vi([len(v)])
    for n,x,y in v:
        qx,qy=round(x*1e5),round(y*1e5); out+=vi([n-pn,qx-px,qy-py]); pn,px,py=n,qx,qy
z=pack({'streets':'\n'.join(st),'cities':ct},{'street':np.array([si[k[0]] for k in ks],np.uint16 if len(st)<65536 else np.uint32),'city':np.array([cc[k[1]] for k in ks],np.uint16),'data':np.frombuffer(bytes(out),np.uint8)})
open('build/addr.bin.gz','wb').write(z); print('streets',len(st),'pairs',len(ks),'numbers',sum(map(len,D.values())),'cities',len(ct),round(len(z)/1e6,2),'MB')
