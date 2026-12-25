"""How to say a place name: initials letter by letter, numbers as people say them."""
import re,sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from roads import spoken,nums,card
WORD=set('MOD ARCO IKEA IHOP ZOOM DAISO HUB GAP DOL SEA LEGO SPARK MOHAI MOPOP ZARA UNIQLO TOASTED THE HI BBQ ZENSHI MAMA XITA LAX JOANN ACE BEST TEA BAR SPA GYM ART CAFE THAI PHO WOK SUSHI POKE HMART NEW AND OF AT IN ON BIG RED SUN FUN PAN KIN ONE TWO SAM NAPA VASA STEM ROSS VONS PETCO DSW OLD PIZZA GRILL HOUSE NW NE SW SE CAR'.split())-{'BBQ','LAX','DSW','DOL','NW','NE','SW','SE'}
ab4=lambda c:' '.join(f'qx{x.lower()}x' for x in c)
SPEC={'bbq':'barbecue','nw':'northwest','ne':'northeast','sw':'southwest','se':'southeast','mt':'mount','mt.':'mount','ft.':'fort','ft':'fort','dr':'doctor','dr.':'doctor','jr':'junior','jr.':'junior','sr':'senior','hosp':'hospital','natl':'national','intl':"international",'jcpenney':'qxjx qxcx Penney','ymca':ab4('YMCA'),'ywca':ab4('YWCA'),'at&t':'qxax qxtx and qxtx','aaa':'triple qxax','ste':'saint','a&w':'qxax and qxwx','h&m':'qxhx and qxmx','m&m':'qxmx and qxmx','becu':'becku','safeco':'safeco','ampm':ab4('AMPM'),'ste.':'saint','zoom+care':'zoom care','theater33':'theater thirty three','cvs':ab4('CVS'),'wafd':'wahfed','lemay':'lemay','n':'and',"'n'":'and','w/':'with','pcc':ab4('PCC'),'&':'and','+':'and','triple':'triple','@':'at','x':'qxxx','xxx':'triple qxxx','of&':'of and'}
ab=lambda c:' '.join(f'qx{x.lower()}x' for x in c)
def say(n):
    n=re.sub(r'\b(Mt\.?|Mount) Si\b','Mount Sigh',n); n=re.sub(r' Renton Wa$','',n); n=re.sub(r'\bAmc\b','AMC',n)
    n=re.sub(r"[!?*\"“”™®]",'',n).replace('’',"'"); n=re.sub(r'\s*/\s*',' ',n); n=re.sub(r'\b([A-Z])\.\s?(?=[A-Z]\.)',r'\1',n); n=re.sub(r'\b([A-Z]{2,4})\.(?=\s|$)',r'\1',n); n=re.sub(r'(?<=[A-Za-z])-(?=[A-Za-z0-9])|(?<=[0-9])-(?=[A-Za-z])',' ',n); o=[]; W=n.split(); caps=n.isupper() and len(re.sub('[^A-Z]','',n))>5
    for i,w in enumerate(W):
        c=w.strip('.,;:'); l=c.lower()
        if l in SPEC and not(l=='n' and i==0) and not(l in('ne','se') and not c.isupper()): o.append(SPEC[l]); continue
        if re.fullmatch(r"[A-Z]{2,5}('?s)?",c) and c.rstrip("'s") not in WORD and not caps and (len(c)<=3 or not re.search('[AEIOU]',c)): o.append(ab(re.sub(r"'?s$",'',c))); continue
        if l=='st' : o.append('Saint' if i<len(W)-1 and (i==0 or W[i-1].lower() in('of','the','chateau','at')) else 'Street'); continue
        if re.fullmatch(r'\d+[A-Za-z]{2,}',c) and not re.fullmatch(r'\d+(st|nd|rd|th)',l): o.append(re.sub(r'(\d+)',r'\1 ',c)); continue
        o.append(w)
    s=' '.join(o).replace('Triple triple','Triple').replace('triple triple','triple'); s=re.sub(r'(?<=[a-z])(?=[A-Z][a-z]{2})(?<!Mc)(?<!Mac)(?<!De)(?<!La)(?<!Le)',' ',s) # KidsQuest
    s=re.sub(r"[^A-Za-z0-9' ,.-]",' ',s); s=re.sub(r'\b(\d)(\d)(\d)(\d)\b',lambda m:card(int(m[0])),s); s=nums(s); s=' '.join(AB.get(w.strip('.,').lower(),w) if i else w for i,w in enumerate(s.split())); return re.sub(r'\s+',' ',s.replace('.','').replace(' ,',',')).strip(' ,-')
AB=dict(ave='avenue',rd='road',blvd='boulevard',ln='lane',pkwy='parkway',hwy='highway',ctr='center')
LET=dict(a='ˈeɪ',b='bˈiː',c='sˈiː',d='dˈiː',e='ˈiː',f='ˈɛf',g='dʒˈiː',h='ˈeɪtʃ',i='ˈaɪ',j='dʒˈeɪ',k='kˈeɪ',l='ˈɛl',m='ˈɛm',n='ˈɛn',o='ˈoʊ',p='pˈiː',q='kjˈuː',r='ˈɑːɹ',s='ˈɛs',t='tˈiː',u='jˈuː',v='vˈiː',w='dˈʌbəljˌuː',x='ˈɛks',y='wˈaɪ',z='zˈiː')
def tts(s):
    w=s.split(); return ' '.join('qx'+x.lower()+'x' if re.fullmatch(r"[B-HJ-Z]",x) or (x=='A' and i+1<len(w) and w[i+1]=='and') else x for i,x in enumerate(w)) # single letters get their own words
plain=lambda s:re.sub(r'\bqx([a-z])x\b',lambda m:m[1].upper(),s)
if __name__=='__main__': [print(x,'>',tts(say(x))) for x in sys.argv[1:]]
