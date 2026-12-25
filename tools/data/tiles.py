import duckdb,shapely,json,math,sys,subprocess,time,re
from multiprocessing import Process
C=(47.6076,-122.1522); KX=111320*math.cos(math.radians(C[0])); KY=110950; R=80*1609.344
circ=shapely.Polygon([(C[1]+R/KX*math.cos(a/60*math.pi),C[0]+R/KY*math.sin(a/60*math.pi)) for a in range(120)]); shapely.prepare(circ)
def dump(name,sql,fn):
    con=duckdb.connect(); con.execute('set threads=1'); n=0
    with open(f'tiles/{name}.geojsonl','w') as f:
        cur=con.execute(sql)
        while True:
            rs=cur.fetchmany(5000)
            if not rs: break
            for r in rs:
                g=shapely.from_wkb(bytes(r[0]))
                if not circ.intersects(g): continue
                if not circ.contains_properly(g) and g.geom_type!='Point':
                    try: g=shapely.intersection(g if g.is_valid else shapely.make_valid(g),circ)
                    except Exception: continue
                    if g.is_empty: continue
                x=fn(r,g)
                if not x: continue
                p,z=x; f.write(json.dumps({'type':'Feature','tippecanoe':{'minzoom':z[0],'maxzoom':z[1]},'properties':{k:v for k,v in p.items() if v not in(None,'')},'geometry':json.loads(shapely.to_geojson(g))})+'\n'); n+=1
    print(name,n,flush=True)
MZ={'motorway':5,'trunk':6,'primary':8,'secondary':9,'tertiary':10,'unclassified':12,'residential':12,'living_street':12,'service':13,'ferry':8,'track':13,'path':13,'footway':14,'cycleway':13,'pedestrian':13}
AB=[(r'\bNortheast\b','NE'),(r'\bNorthwest\b','NW'),(r'\bSoutheast\b','SE'),(r'\bSouthwest\b','SW'),(r'\bNorth\b','N'),(r'\bSouth\b','S'),(r'\bEast\b','E'),(r'\bWest\b','W'),(r'\bStreet\b','St'),(r'\bAvenue\b','Ave'),(r'\bRoad\b','Rd'),(r'\bBoulevard\b','Blvd'),(r'\bDrive\b','Dr'),(r'\bPlace\b','Pl'),(r'\bLane\b','Ln'),(r'\bCourt\b','Ct'),(r'\bParkway\b','Pkwy'),(r'\bHighway\b','Hwy')]
def ab(n):
    for a,b in AB: n=re.sub(a,b,n or '')
    return n
def road(r,g):
    k='ferry' if r[1]=='water' else r[2]; ref='';sh=''
    if k not in MZ: return
    if k=='service' and r[3] in('driveway','parking_aisle','alley'): return
    if k=='footway' : return
    for t in r[5] or []:
        n,f=t['network'] or '',t['ref'] or ''
        if f and n in('US:I','US:US','US:WA'):
            ref=f;sh=n[3:]
            if n=='US:I': break
    fl={v for q in(r[6] or []) for v in q['values'] if (not q['between'] or q['between'][1]-q['between'][0]>.4)}
    if 'is_abandoned' in fl: return
    z=MZ[k]; lk=r[3]=='link' or 'is_link' in fl
    if lk: z=max(z,10)
    return dict(k=k,n=ab(r[4]),ref=ref,net=sh,l=(2 if k in('motorway','trunk') else 1) if lk else None,b=1 if 'is_bridge' in fl else None,t=1 if 'is_tunnel' in fl else None),(z,14)
def area(g): 
    b=g.area*KX*KY; return b
def az(a): return 6 if a>4e6 else 8 if a>8e5 else 9 if a>2e5 else 11 if a>4e4 else 12 if a>8e3 else 13
def water(r,g):
    if g.geom_type.endswith('Polygon'): return dict(k='water',n=r[2] if area(g)>2e5 else None),(5 if r[1]=='ocean' else az(area(g)),14)
    if g.geom_type.endswith('LineString') and (r[1] in('river','canal') or (r[1]=='stream' and r[2])): return dict(k=r[1],n=r[2]),(9 if r[1]=='river' and r[2] else 13,14)
LU={'park':'park','national_park':'forest','state_park':'park','nature_reserve':'park','recreation_ground':'park','golf_course':'golf','cemetery':'cem','school':'school','college':'school','university':'school','hospital':'hosp','aerodrome':'air','military':'mil','airport':'air','pitch':'pitch','playground':'park','protected':'forest','wilderness_area':'forest','forest':'forest','meadow':'park','retail':'retail','commercial':'retail'}
def lu(r,g):
    k=LU.get(r[1]) 
    if not k or not g.geom_type.endswith('Polygon'): return
    a=area(g); return dict(k=k,n=r[2] if a>2e4 else None),(max(7,az(a)),14)
def land(r,g):
    if r[1] in('peak','volcano') and r[2]: 
        if g.geom_type=='Point': return dict(k='peak',n=r[2],e=round(r[3]*3.28084) if r[3] else None),(8 if (r[3] or 0)>2500 else 9 if (r[3] or 0)>1500 else 11,14)
    if g.geom_type.endswith('Polygon') and r[1] in('forest','wood','glacier','beach','sand','wetland','grass','grassland'):
        a=area(g); 
        if a>1.5e4: return dict(k='wood' if r[1] in('forest','wood') else r[1]),(max(8,az(a)),14)
def div(r,g):
    z={'locality':5,'county':20,'neighborhood':11,'macrohood':10,'microhood':13}.get(r[1],20)
    if z==20: return
    p=r[3] or 0
    if r[1]=='locality': z=5 if p>150000 else 7 if p>60000 else 8 if p>20000 else 9 if p>5000 else 10
    return dict(k=r[1],n=r[2],p=p),(z,14)
CAT={'hospital':'med','airport':'air','ferry':'ferry','ferry_terminal':'ferry','park':'park','state_park':'park','national_park':'park','dog_park':'park','beach':'park','golf_course':'park','school':'school','high_school':'school','middle_school':'school','elementary_school':'school','college_university':'school','library':'civic','museum':'civic','city_hall':'civic','post_office':'civic','stadium_arena':'fun','movie_theater':'fun','zoo':'fun','aquarium':'fun','casino':'fun','shopping_mall':'shop','grocery_store':'shop','supermarket':'shop','warehouse_club':'shop','department_store':'shop','hardware_store':'shop','home_improvement_store':'shop','coffee_shop':'food','restaurant':'food','pizza_restaurant':'food','burger_restaurant':'food','bakery':'food','brewery':'food','ice_cream_shop':'food','gas_station':'gas','trail':'park','hiking_trail':'park','ski_resort':'fun','marina':'ferry','hotel':'hotel','pharmacy':'med'}
def poi(r,g):
    k=CAT.get(r[1]); 
    if not k: return
    big=r[1] in('hospital','airport','shopping_mall','stadium_arena','zoo','aquarium','college_university','state_park','national_park','ferry_terminal','ski_resort','casino')
    return dict(k=k,n=r[2],r=round((1-r[3])*100)),(11 if big else 13,14)
J=[('roads',"select geometry,subtype,class,subclass,names.primary,routes,road_flags from 'ov/segment.parquet' where subtype in('road','water')",road),
('water',"select geometry,subtype,names.primary from 'ov/water.parquet' where subtype not in('spring','physical','human_made','wastewater') or subtype='ocean'",water),
('landuse',"select geometry,class,names.primary from 'ov/land_use.parquet' order by bbox.xmin",lu),
('land',"select geometry,class,names.primary,elevation from 'ov/land.parquet'",land),
('place',"select geometry,subtype,names.primary,population from 'ov/division.parquet' where names.primary is not null",div),
('poi',"select geometry,basic_category,names.primary,confidence from 'ov/place.parquet' where confidence>0.9 and names.primary is not null and length(names.primary)<42 and coalesce(operating_status,'open')='open'",poi)]
t=time.time(); ps=[Process(target=dump,args=j) for j in J]; [p.start() for p in ps]; [p.join() for p in ps]; print('dump',round(time.time()-t),flush=True)
subprocess.run(['tippecanoe','-q','-f','-o','build/map.pmtiles','-Z5','-z13','--no-tile-size-limit','--no-feature-limit','--simplification=10','--coalesce-smallest-as-needed','--drop-smallest-as-needed','-M','160000','-r1','-b','6','-D','11','-d','12']+[x for j in J for x in('-L',f'{j[0]}:tiles/{j[0]}.geojsonl')])
import os; print('pmtiles MB',os.path.getsize('build/map.pmtiles')/1e6,round(time.time()-t))
