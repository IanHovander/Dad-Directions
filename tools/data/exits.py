"""Freeway exit numbers. Reads ov/infra.parquet, writes build/exits.json: {"lng,lat" in 1e-5 degrees: "164A"}. exits.py <workdir>"""
import sys,json,re,struct,pyarrow.parquet as pq,pyarrow.compute as pc
W=sys.argv[1]; t=pq.read_table(W+'/ov/infra.parquet',columns=['class','geometry','source_tags']); o={}
for x in t.filter(pc.equal(t['class'],'motorway_junction')).to_pylist():
    r=dict(x['source_tags'] or []).get('ref','').replace(' ','')
    if not r: continue # no number on the sign
    g=x['geometry']; lng,lat=struct.unpack(('<' if g[0] else '>')+'2d',g[5:21]); o[f'{round(lng*1e5)},{round(lat*1e5)}']=r if re.fullmatch(r'\d+[A-Z]?',r) else re.match(r'\d+',r)[0] # "13A-B" splits later on, so it's just 13
json.dump(o,open(W+'/build/exits.json','w'),separators=(',',':')); print(len(o),'numbered exits')
