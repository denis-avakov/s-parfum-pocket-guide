"""Reconcile Gold Apple public product URLs with perfume listings and our reference.
Run python3 mini-app/tools/build_apple.py from the workspace. Inputs outside web root:
apple-feed/products.tsv (official sitemap), pages.jsonl and current.json (public listings),
apple-work/extra.jsonl (additional product notes), apple-work/
k.csv, r.csv, z.csv (historical Gold Apple exports, see SOURCES). No reviews or
marketing copy are published. No product is identified from an ambiguous slug alone.
"""
import csv, json, re, unicodedata
from pathlib import Path
from collections import Counter,defaultdict
from functools import lru_cache

SOURCES = [
    'https://goldapple.ru/parfjumerija',
    'https://goldapple.ru/sitemap.xml',
    'https://github.com/kasyan1337/Web_scrapping_gold_apple/blob/HEAD/data/Goldapple_parfyumeriya.csv',
    'https://github.com/RMaximoff/gascrapper/blob/HEAD/парфюмерия.csv',
    'https://github.com/ZotovDenis/goldapple_parser/blob/HEAD/products.csv',
]
APP = Path(__file__).resolve().parents[1]
WORK = APP.parent / 'apple-work'
FEED = APP.parent / 'apple-feed'
load = lambda path: json.loads(path.read_text())
ref = load(APP/'discovery.json')
pyramids = load(APP/'notes.json')
aliases = {'kilianparis':'bykilian','kilian':'bykilian','bvlgari':'bulgari',
    'nicolaiparfumeurcreateurparis':'nicolaiparfumeurcreateur','unitedcolorsofbenetton':'benetton',
    'pacorabanne':'rabanne','armani':'giorgioarmani','hfc':'hautefragrancecompanyhfc',
    'fredericmalle':'fredericmalleeditionsdeparfums','essentialparfumsparis':'essentialparfums',
    'adopt':'adoptparfums','tiffanyco':'tiffany','thierrymugler':'mugler','christiandior':'dior',
    'versaceatelier':'versace','jomalone':'jomalonelondon','lattafa':'lattafaperfumes',
    'pennhaligons':'penhaligons','banderas':'antoniobanderas','diptyqueparis':'diptyque',
    'lancomeparis':'lancome','ysl':'yvessaintlaurent','maisonmargiela':'maisonmartinmargiela',
    'liquidesimaginaires':'lesliquidesimaginaires','lecouvent':'lecouventmaisondeparfum','laurentmazzone':'laurentmazzoneparfums','lacoste':'lacostefragrances'}
@lru_cache(maxsize=100000)
def key(t):
    return re.sub('[^a-zа-я0-9]','',unicodedata.normalize('NFKD',t.lower().replace('ё','е')).replace('æ','ae').replace('œ','oe'))
def brand(t):
    return aliases.get(key(t),key(t))
def read(code):
    with (WORK/(code+'.csv')).open() as f:
        for r in list(csv.reader(f))[1:]:
            if code=='z': r=r[1:]
            if len(r)>=6 and r[0].startswith('https://goldapple.ru/'):
                yield r[0].split('/')[-1].split('-')[0], ' '.join(r[1].split()), r[4], r[5]
def clean(t):
    return re.sub(r'\s*\d+(?:[.,]\d+)?\s*(?:мл|ml|гр|г)$','',t,flags=re.I).strip(' ,')
def title(t):
    if not t: return ''
    return t[:1].upper()+t[1:] if t.islower() else t
indexed = defaultdict(set)
idrow = {}
brands={key(b):b for b in ref['brands']}
brand_titles = {}
for ident,bi,n,year,g,links in ref['rows']:
    b=ref['brands'][bi]
    idrow[ident]=(b,n,g,links)
    bk,nk=brand(b),key(n)
    if not nk: continue
    indexed[bk,nk].add(ident)
    for part in {bk,key(b),bk.removesuffix('fragrances')}:
        if len(part)>2 and nk.startswith(part) and len(nk)>len(part)+2:
            indexed[bk,nk[len(part):]].add(ident)
    if len(bk)>=4 and len(nk)>=4: brand_titles.setdefault(bk+nk,set()).add(ident)
for _,label,_,_ in read('k'):
    h=label.partition(':')[0]
    brands[key(h)]=h
for alias in aliases: brands.setdefault(alias,alias)
def split(label):
    parts=label.split()
    for j in range(min(8,len(parts)-1),0,-1):
        b=' '.join(parts[:j])
        if key(b) in brands: return b,' '.join(parts[j:])
    return '', ''
def identify(b,n):
    bk,nk=brand(b),key(re.sub(r'\brefillable$', '', n, flags=re.I))
    nk=re.sub('(?:refill|repack20[12][0-9]|perfumespray)$','',nk)
    alternatives={
        'gucci':{'gorgeousorchid':'floragorgeousorchid','gorgeousgardenia':'floragorgeousgardenia','gorgeousjasmine':'floragorgeousjasmine'},
        'givenchy':{'irresistibleveryfloral':'irresistiblegivenchyveryfloral','gentlemansocietyeaudeparfum':'gentlemansociety'},
        'versace':{'eaufraiche':'versacemaneaufraiche','dylanturquoise':'versacepourfemmedylanturquoise'},
        'dolcegabbana':{'kpourhomme':'kbydolcegabbana'},
    }
    nk=alternatives.get(bk,{}).get(nk,nk)
    matches=indexed.get((bk,nk),set())
    if not matches and bk=='bulgari':
        matches=indexed.get((bk,re.sub('^(?:legemme|allegra)','',nk)),set())
    if not matches and bk=='bykilian':
        matches=indexed.get((bk,re.sub('^eaudeparfum|bykilian$','',nk)),set())
    if not matches and nk.startswith(bk):
        matches=indexed.get((bk,nk[len(bk):]),set())
    if len(matches)==1: return next(iter(matches))

personal=re.compile(r'^(?:(?:парфюмерная|парфюмированная|туалетная|душистая|одеколонная) вода|(?:масляные |тв[её]рдые |концентрированные )?духи(?: концентрированные)?|одеколон|парфюм|экстракт духов) +',re.I)
badname=re.compile(r'для девочек|для мальчиков|empty travel|empty black|миниатюр|miniature$|heroes duo|свеч|диффуз|парфюмированн\w+ (?:крем|лосьон|молочко)|шампун|ароматизатор|набор|для (?:волос|дома|тела|душа|детей)|детск|гел[ьи] для|лосьон|дезодорант|мыло|пробник|(?:^|\b)(?:home|soap|candle|body|room|hand|shower|lotion|diffuser|deodorant|cream|spray d.interieur|auto|wax|massage|sachet|hair|gel|set|kids|baby|shampoo|bath|discovery|after shave|gift|mist)(?:$|\b)',re.I)
baduse=re.compile(r'фитил|подожг|зажгите|свеч[аиуе]|воск[аеу]?\b|диффуз|палочк|саше|ламп[уы]|помещени|автомобил|в салон|для дома|аромати[зч]\w* (?:пространств|комнат|дом|бель)|интерьерн|шкаф|полост[ьи] рта|вспен|смойте|дезодорант|детск\w+ (?:вода|аромат|духи)|лосьон для|крем для|гель для душа|текстил|массажными|мыло для',re.I)
usage=re.compile(r'пульс|запяст|за уш|сгиб|духи|парфюмерн\w+ вод|туалетн\w+ вод|парфюмированн\w+ вод|одеколон|распыл\w* на кож|нанесите аромат|ноты сердца|базовые ноты|верхние ноты|верхних нот',re.I)
slugs={}
by_slug=defaultdict(list)
with (FEED/'products.tsv').open() as f:
    for line in f:
        code,slug=line.strip().split('\t',1)
        if not code.isdigit(): continue
        slugs[code]=slug
        by_slug[slug].append(code)
products={}
blocked=set()
typed={}
for code,label,desc,how in read('r'):
    if not personal.match(label) or badname.search(label):
        blocked.add(code)
        continue
    typed[code]=(clean(personal.sub('',label)),desc)
seen_codes=set()
direct_notes={}
extra_gender={}
if (WORK/'extra.jsonl').exists():
    for line in (WORK/'extra.jsonl').read_text().splitlines():
        x=json.loads(line)
        code=x['url'].split('/')[-1].split('-')[0]
        who=x.get('для кого','')
        if re.search('детей|мальчик|девоч',who) or re.search('набор|диффузор|свеча|мыло|крем|для тела|дезодорант|атомайзер|дымка|лосьон|гель|саше|маска|для ванн',x.get('тип продукта','')):
            blocked.add(code)
            continue
        extra_gender[code]={'мужской':'m','женский':'w','для мужчин':'m','для женщин':'w','унисекс':'u'}.get(who,'')
        direct_notes[code]=[n.strip() for k,v in x.items() if k.endswith('ноты') for n in re.split(',|;| и ',v) if n.strip()]
def add(b,n,code,desc,source,gender=''):
    b,n=title(b.strip()),title(clean(n))
    if key(b) in ('hellokitty','чебурашка','cityfunny','disney','disneyprincess','frozen','barbie'): return
    if not key(n) or not key(b) or (badname.search(n) and source!='current') or n.lower() in ('none','not available'): return
    if (code in blocked and source!="current") or code in seen_codes: return
    if code and not re.fullmatch('[0-9]{6,15}',code): return
    if code: seen_codes.add(code)
    gender=gender or extra_gender.get(code,'')
    fid=identify(b,n)
    if fid and gender and gender!='u' and idrow[fid][2] not in (gender,'u'): fid=None
    k=('ref',fid) if fid else (brand(b),key(n))
    if k not in products: products[k]=dict(brand=b,name=n,ids=[],ref=fid,desc='',source=source,gender=gender)
    p=products[k]
    if code and code not in p['ids']: p['ids'].append(code)
    if len(desc)>len(p['desc']): p['desc']=desc
    if gender and not p['gender']: p['gender']=gender
def addarchive(code,b,n,desc,how,source):
    if not b or not n or badname.search(n) or baduse.search(desc+' '+how): return
    if code not in typed and not (usage.search(how+' '+desc) or identify(b,n)): return
    add(b,n,code,desc,source)
if (FEED/'current.json').exists():
    for r in load(FEED/'current.json'):
        code=str(r['id'])
        direct_notes[code]=r['notes']
        add(r['brand'],r['name'],code,'','current',r['gender'])
if (FEED/'pages.jsonl').exists():
    known={(brand(p['brand']),key(p['name'])) for p in products.values()}
    for line in (FEED/'pages.jsonl').read_text().splitlines():
        r=json.loads(line)
        t=' '.join(r['title'].split())
        if not personal.match(t): continue
        b,n=split(personal.sub('',t))
        if b and (brand(b),key(n)) not in known: add(b,n,'','','web')
for code,label,desc,how in read('k'):
    b,_,n=label.partition(':')
    addarchive(code,b,n.strip(),desc,how,'k')
for code,(label,desc) in typed.items():
    b,n=split(label)
    if b: add(b,n,code,desc,'r')
for code,label,desc,how in read('z'):
    b,n=split(label)
    addarchive(code,b,n,desc,how,'z')
# Fully qualified brand and product names in the current product map.
for slug,codes in by_slug.items():
    if len(slug)<9 or '-' not in slug or badname.search(slug): continue
    ids=brand_titles.get(key(slug))
    if ids and len(ids)==1:
        b,n,*_=idrow[next(iter(ids))]
        for code in codes: add(b,n,code,'','map')
print(len(products),Counter((p['source'],bool(p['ref'])) for p in products.values()))
print(Counter(p['brand'] for p in products.values() if not p['ref']).most_common(26))

# Fallback for releases missing from Fragrantica. Extract explicitly named
# ingredients only, and require more than one in common with the shop.
def norm(t): return t.lower().replace('ё','е')
vocab={norm(n):n for notes in pyramids.values() for n in notes}
syn={'белый мускус':'мускус','белый кедр':'кедр','белая фрезия':'фрезия','цветок апельсина':'апельсиновый цвет','флердоранж':'апельсиновый цвет','сандаловое дерево':'сандал','мадагаскарская ваниль':'ваниль','болгарская роза':'роза','белый жасмин':'жасмин','жасмин самбак':'жасмин'}
declensions=defaultdict(set)
for label,n in vocab.items():
    if len(label)<3 or len(label.split())>2 or 'ноты' in label: continue
    declensions[label].add(n)
    if ' ' in label: continue
    if label.endswith('а'): suffix=['ы','и','у','ой','е']
    elif label.endswith('я'): suffix=['и','ю','ей']
    elif label.endswith('ь'): suffix=['и','я','ью','ем']
    elif label.endswith('о'): suffix=['а','ом']
    elif label[-1] not in 'иаеуюый': suffix=['а','ом','у'];label+=' '
    else: continue
    for end in suffix: declensions[label[:-1]+end].add(n)
rare={'мир','сон','лист','соль','вода','пудра','кожа','чай','лед','дух','сахар','дым','земля','песок','вино','молоко','воздух'}
def extract(p):
    raw=next((direct_notes[i] for i in p['ids'] if direct_notes.get(i)),[])
    if raw:
        found=set()
        for n in raw:
            t=norm(n)
            plain=re.sub('^(?:аккорд |белый |красное |черная |мадагаскарская |турецкая |итальянский |индийский )','',t)
            label=vocab.get(syn.get(t,t)) or vocab.get(plain)
            if label: found.add(label)
            elif len(declensions.get(plain,()))==1: found.update(declensions[plain])
        return found
    if brand(p['brand'])=='zielinskirozen' and ',' in p['name']:
        translations={'lavender':'лаванда','vanilla':'ваниль','amber':'амбра','musk':'мускус',
            'saffron':'шафран','rum':'ром','black pepper':'чёрный перец','leather':'кожа',
            'vetiver':'ветивер','neroli':'нероли','cedarwood':'кедр','grapefruit':'грейпфрут',
            'ylang-ylang':'иланг-иланг','gardenia':'гардения','tobacco':'табак','rose':'роза'}
        words=re.split(r'[,&]',p['name'].lower().replace('с','c'))
        return {vocab[norm(translations[w.strip()])] for w in words
                if w.strip() in translations and norm(translations[w.strip()]) in vocab}
    text=norm(p['desc'])
    if not text: return set()
    words=re.findall('[а-я]+',text)
    result=set()
    for token in list(words)+[a+' '+b for a,b in zip(words,words[1:])]:
        found=declensions.get(token)
        if found and len(found)==1 and norm(next(iter(found))) not in rare:
            result.update(found)
    return result
frequency=Counter(n for names in pyramids.values() for n in names)
def related(p,gender):
    notes=extract(p)
    if len(notes)<2: return [],[]
    results=[]
    for code,names in pyramids.items():
        if code[-1]!='u' and gender not in ('u',code[-1]): continue
        overlap=notes.intersection(names)
        if len(overlap)<2: continue
        score=sum((1/(frequency[n]+5))**.33 for n in overlap)/((len(notes)*len(names))**.5)
        if score<.075: continue
        results.append((code[-1]==gender,score,code,overlap))
    found=sorted(results,reverse=True)[:3]
    return [[item[2],'notes'] for item in found],sorted(set().union(*(item[3] for item in found)))
def sex(p):
    if p['gender']: return p['gender']
    t=norm(p['name']+' '+p['desc'])
    f=re.search(r'для женщин|женский аромат|женская (?:парфюмерная|туалетная)|for (?:her|women)|pour femme|женские духи',t)
    m=re.search(r'для мужчин|мужской аромат|мужская (?:парфюмерная|туалетная)|for (?:him|men)|pour homme|мужские духи',t)
    return 'u' if 'унисекс' in t or 'unisex' in t else '' if bool(f)==bool(m) else 'w' if f else 'm'

items=[]
from_path=[]
aliases_by_slug=defaultdict(set)
coverage=Counter()
for p in products.values():
    fid=p['ref']
    ids=p['ids']
    gender=idrow[fid][2] if fid else sex(p)
    if fid and gender=='u' and p['gender'] in ('m','w'): gender=p['gender']
    original=[ref['choices'][j] for j in idrow[fid][3]] if fid else []
    compatible=[m for m in original if gender=='u' or m[0][-1] in (gender,'u')]
    if not compatible or (fid and gender!=idrow[fid][2] and compatible[0][1]=='profile'):
        matches,shared=related(p,gender)
    else:
        matches,shared=[],[]
    if not matches and compatible!=original: matches=compatible
    if fid and gender!=idrow[fid][2] and (matches or compatible):
        matches=sorted(matches or compatible,key=lambda m:(m[1] in ('profile','notes'),m[0][-1]!=gender))
        if matches==original: matches=[]
    record=[fid or 0,p['brand'],p['name'],gender,ids,matches,shared]
    for code in ids:
        if code in slugs: aliases_by_slug[slugs[code]].add(len(items))
    coverage['notes' if matches and matches[0][1]=='notes' else 'reference' if compatible else 'unresolved']+=1
    if p['source']=='map': from_path.append(len(items))
    items.append(record)
# A slug shared by multiple volumes is only a *suggestion*, never an ID match.
candidates={}
for slug,indices in aliases_by_slug.items():
    if len(indices)!=1 or len(slug)<6 or len(by_slug[slug])>20: continue
    index=next(iter(indices))
    for code in by_slug[slug]:
        if code not in seen_codes and code not in blocked:
            candidates[code]=index
print(coverage,'items',len(items),'articles',sum(len(p[4]) for p in items),'possible volumes',len(candidates))
(APP/'apple.json').write_text(json.dumps(dict(sources=SOURCES,items=items,candidates=candidates,fromPath=from_path),ensure_ascii=False,separators=(',',':')))
