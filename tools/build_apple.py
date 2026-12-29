"""Reconcile Gold Apple public product URLs with perfume listings and our reference.
Run python3 mini-app/tools/build_apple.py from the workspace. Inputs outside web root:
apple-ego/{w,m,u}-*.json and sku-*.json (listing and volume detail caches),
apple-feed/products.tsv (official sitemap), pages.jsonl and current.json (public listings),
apple-work/extra.jsonl (additional product notes), apple-work/
k.csv, r.csv, z.csv (historical Gold Apple exports, see SOURCES). No reviews or
marketing copy are published. No product is identified from an ambiguous slug alone.
"""
import argparse, csv, json, re, unicodedata
from pathlib import Path
from collections import Counter,defaultdict
from functools import lru_cache
from gold_apple_feed import CONCENTRATIONS, concentration, load_browser

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output',type=Path,help='Write the index to a separate file for QA')
parser.add_argument('--queue',type=Path,help='Write pending Gold Apple card paths in priority order')
parser.add_argument('--ego',type=Path,help='Read the card and listing cache from a different directory')
args=parser.parse_args()


SOURCES = [
    'https://goldapple.ru/parfjumerija',
    'https://goldapple.ru/sitemap.xml',
    'https://github.com/kasyan1337/Web_scrapping_gold_apple/blob/HEAD/data/Goldapple_parfyumeriya.csv',
    'https://github.com/RMaximoff/gascrapper/blob/HEAD/парфюмерия.csv',
    'https://github.com/ZotovDenis/goldapple_parser/blob/HEAD/products.csv',
]
APP = Path(__file__).resolve().parents[1]
WORK = APP.parent / 'apple-work'
EGO = args.ego or APP.parent / 'apple-ego'
FEED = APP.parent / 'apple-feed'
load = lambda path: json.loads(path.read_text())
ref = load(APP/'discovery.json')
pyramids = load(APP/'notes.json')
live, excluded_codes = load_browser(EGO)
aliases = {'kilianparis':'bykilian','kilian':'bykilian','bvlgari':'bulgari',
    'nicolaiparfumeurcreateurparis':'nicolaiparfumeurcreateur','unitedcolorsofbenetton':'benetton',
    'pacorabanne':'rabanne','armani':'giorgioarmani','hfc':'hautefragrancecompanyhfc',
    'fredericmalle':'fredericmalleeditionsdeparfums','essentialparfumsparis':'essentialparfums',
    'adopt':'adoptparfums','tiffanyco':'tiffany','thierrymugler':'mugler','christiandior':'dior',
    'versaceatelier':'versace','jomalone':'jomalonelondon','lattafa':'lattafaperfumes',
    'pennhaligons':'penhaligons','banderas':'antoniobanderas','diptyqueparis':'diptyque',
    'lancomeparis':'lancome','ysl':'yvessaintlaurent','maisonmargiela':'maisonmartinmargiela',
    'liquidesimaginaires':'lesliquidesimaginaires','lecouvent':'lecouventmaisondeparfum','laurentmazzone':'laurentmazzoneparfums','lacoste':'lacostefragrances',
    'bugatti':'bugattifashion','marinadebourbon':'princessemarinadebourbon',
    'geparlys':'geparlysparfums','dilis':'dilisparfum','richardmaisondeparfum':'richard',
    'bonparfumeurparis':'bonparfumeur','casamorati':'casamorati1888','rojaparfums':'rojadove',
    'onceperfume':'once','goldfieldbanks':'goldfieldbanksaustralia',
    'snnmessencecapturedbysynonyme':'synonyme','khayali':'khayaliperfumes',
    'ninopase':'nino','thomasdemonacoparfums':'thomasdemonaco',
    'rosendomateu':'rosendomateuolfactiveexpressions','mariejeannegrasse':'mariejeanne',
    'nonplusultraparfume':'nonplusultraparfum','kinetic':'kineticperfumes',
    'besobeach':'besobeachperfumes','leranenaatelierparfumes':'leranena',
    'leranenaunrealparfum':'leranena','bastille':'bastilleparfums','annayakeperfume':'annayake',
    'fiilitparfumduvoyage':'fiilit','stephanehumbertlucas':'stephanehumbertlucas777',
    'parliparfummission':'parliparfum','thameenlondon':'thameen',
    'новаязаря':'новаязаряthenewdawn','khadlaj':'khadlajperfumes','verdii':'verdiifragrance',
    'rpparis':'rpparfums','label':'maisonlabel','sirparfumer':'sirparfumerdna2030',
    'mondial':'mondial1908','haliky':'halikybeauty'}

# Gold Apple sometimes puts a collection before the perfume name. These
# prefixes are brand-specific and only tried after a full-title lookup.
# Keep the shop's original title in the article index and in search.
collections_by_brand={
    'xerjoff':('jtc','devenoge','shootingstars'),
    'maisonmartinmargiela':('replica',),
    'kenzo':('lacollectionkenzomemori',),
    'lanvin':('lesfleursdelanvin',),
    'versace':('atelierversace','atelier'),
    'gucci':('thealchemistsgarden','alchemistsgarden'),
    'mugler':('lesexceptions',),
    'cartier':('rivieresdecartier',),
    'chopard':('gardenofkings','imperiale'),
    'jomalonelondon':('cologneintense',),
    'angelschlesser':('leseauxduninstant',),
    'acquadiparma':('signaturesofthesun','signature','sig'),
    'clivechristian':('addictivearts','crowncollection','anniversarycollection',
                     'noblecollection','noblecollectionviiqueenanne'),
    'geparlysparfums':('lesinfinis',),
    'jardindeparfums':('papaverum','unique','whiteessentials'),
    '12parfumeursfrancais':('familleroyale',),
    'adidas':('vibes',),
    'ajmal':('theuntoldstories',),
    'brunobanani':('notforeverybody',),
    'paglieri':('1876',),
    'rubeus':('milano',),
    'widian':('velvetcollection',),
    'nichehouse':('leparisien','tobaccocollection','patchoulicollection','sapphirecollection'),
    'rayhaan':('imperiacollection','theaquacollection','thewoodcollection','theleathercollection'),
    'brocard':('cafegourmand','illusions'),
    'dilisparfum':('bijou','essenceoftheworld','thegrowland','natureline','lostparadise','perfumersgardens'),
    'parfumsconstantine':('selective','bohemia'),
    'sergionero':('donna',),
    'christinelavoisierparfums':('clutchcollection','memorieslab'),
    'alanbray':('maison','gourmet'),
    'youworld':('believeme','beyourself'),
}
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
    if bk=='новаязаряthenewdawn' and ' (' in n:
        indexed[bk,key(n.split(' (')[0])].add(ident)
        if translation:=re.fullmatch(r'[А-Яа-яЁё ,!-]+ \(([A-Za-z ]+)\)',n):
            indexed[bk,key(translation[1])].add(ident)
    if bk=='brocard':
        # Russian and English labels are both included in a number of titles.
        bilingual=re.fullmatch(r'([А-Яа-яЁё ,!-]+) [-–] [A-Za-z].*',n)
        if bilingual: indexed[bk,key(bilingual[1])].add(ident)
        translated=re.fullmatch(r'[A-Za-z].* \(([А-Яа-яЁё ,!-]+)\)',n)
        if translated: indexed[bk,key(translated[1])].add(ident)
    if bk=='rosendomateuolfactiveexpressions':
        if match:=re.match(r'rosendomateu(no\d+)',nk):
            indexed[bk,match[1]].add(ident)
    if bk=='bonparfumeur' and (match:=re.match(r'^(\d{3})([^0-9]+)$',nk)):
        indexed[bk,match[2]+match[1]].add(ident)
    for part in {bk,key(b),bk.removesuffix('fragrances')}:
        if len(part)>2 and nk.startswith(part) and (len(nk)>len(part)+2 or nk[len(part):].isdigit()):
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
alternatives={
    'gucci':{'gorgeousorchid':'floragorgeousorchid','gorgeousgardenia':'floragorgeousgardenia','gorgeousjasmine':'floragorgeousjasmine'},
    'givenchy':{'irresistibleveryfloral':'irresistiblegivenchyveryfloral','gentlemansocietyeaudeparfum':'gentlemansociety'},
    'versace':{'eaufraiche':'versacemaneaufraiche','dylanturquoise':'versacepourfemmedylanturquoise'},
    'dolcegabbana':{'kpourhomme':'kbydolcegabbana'},
    'amouage':{'honour43':'honour43woman','interlude53':'interlude53man',
               'reflection45':'reflection45man','goldmen':'goldman'},
    'ajmal':{'amazehim':'amazeformen','amazeher':'amazeforwomen'},
    'lartisanparfumeur':{'venenum':'venenum32','33abyssae':'abyssae33','mirabilis':'mirabilis60',
        'tenebrae':'tenebrae26','arcanarosa':'arcanarosa9','obscuratio':'obscuratio25',
        'crepusculummirabile':'crepusculummirabile63'},
    # Several Bon Parfumeur numbers have different releases. Match both the
    # number and the French/English ingredient names, never the number alone.
    'bonparfumeur':{
        '104orangevertejacinthelierre':'104orangevertejacynthelierre',
        '803embrunsgingembrepatchouli':'803seaspraygingerpatchouli',
        '302ambreirissantal':'302amberirissandalwood',
        '103fleurdetiarejasminhibiscus':'103tiareflowerjasminehibiscus',
        '501pralinereglissepatchouli':'501pralinelicoricepatchouli',
        '001fleurdorangerpetitgrainbergamote':'001orangeblossompetitgrainbergamot',
        '203framboisevanillemure':'203raspberryvanillablackberry',
        '603cuirencenstonka':'603cuirencensfevetonka',
        '902armagnactabacblondcannelle':'902armagnacblondtobaccocinnamon',
        '106rosedamascenadavanavanille':'106damascenarosedavanavanilla',
        '801embrunscedrepamplemousse':'801seaspraycedargrapefruit',
        '602poivrecedrepatchouli':'602peppercedarpatchouli',
        '202melondeaugroseillejasmin':'202watermelonredcurrantjasmine',
        '401cedrepruneconfitevanille':'401cedarcandiedplumvanilla',
        '901muscadeamandepatchouli':'901nutmegalmondpatchouli',
        '601vetivercedrebergamote':'601vetivercedarbergamot',
        '101rosepoisdesenteurcedreblanc':'101rosesweetpeawhitecedar',
    },
}
def identify(b,n):
    bk,nk=brand(b),key(re.sub(r'\brefillable$', '', n, flags=re.I))
    nk=re.sub('(?:refill|repack20[12][0-9]|perfumespray)$','',nk)
    nk=alternatives.get(bk,{}).get(nk,nk)
    matches=indexed.get((bk,nk),set())
    if not matches and bk=='hugoboss':
        matches=indexed.get((bk,'boss'+nk),set())
    if not matches and bk=='bulgari':
        matches=indexed.get((bk,re.sub('^(?:legemme|allegra)','',nk)),set())
    if not matches and bk=='bykilian':
        matches=indexed.get((bk,re.sub('^eaudeparfum|bykilian$','',nk)),set())
    if not matches and nk.startswith(bk):
        matches=indexed.get((bk,nk[len(bk):]),set())
    if not matches:
        variants={nk[len(prefix):] for prefix in collections_by_brand.get(bk,())
                  if nk.startswith(prefix) and len(nk)>=len(prefix)+3}
        if bk=='masquemilano' and (act:=re.fullmatch(r'[IV]+\.[IV]+\s+(.+)',n,re.I)):
            variants.add(key(act[1]))
        if bk=='dilisparfum':
            classic=(re.fullmatch(r'(?:n?o)?(\d+)classiccollection',nk)
                     or re.fullmatch(r'classiccollection(?:n?o)?(\d+)',nk))
            if classic: variants.add('dilisclassiccollectionno'+classic[1])
        if bk=='headspace': variants.add(nk+'headspace')
        if bk=='bugattifashion': variants.add('bugatti'+nk)
        if bk=='lacostefragrances' and nk.startswith('l1212'):
            variants.add('eaudelacoste'+nk)
        if bk=='giorgioarmani' and nk.startswith('prive'):
            variants.add('armani'+nk)
        if bk=='giorgioarmani' and nk.startswith('strongerwithyou'):
            variants.add('emporioarmani'+nk)
        matches={i for v in variants for i in indexed.get((bk,v),())}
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
archive_types={}
for code,label,desc,how in read('r'):
    if not personal.match(label) or badname.search(label):
        blocked.add(code)
        continue
    typed[code]=(clean(personal.sub('',label)),desc)
    archive_types[code]=concentration(personal.match(label)[0]) or ''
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
# A title like "Eros" occurs in several concentrations on the shop. The
# product type can carry the only difference, while Fragrantica usually
# includes the concentration in the title of all but the original release.
# "Essence" and "Elixir" frequently belong to the name itself, e.g.
# Bvlgari Man Wood Essence is available as both EDP and Parfum.
suffixes={key(v):k for k,v in CONCENTRATIONS.items() if k not in ('essence','elixir')}
suffixes.update({'edp':'edp','edt':'edt','edc':'edc'})
suffixes=sorted(suffixes.items(),key=lambda p:-len(p[0]))
def family(b,n,kind):
    stem=key(n)
    for suffix,k in suffixes:
        if stem.endswith(suffix) and len(stem)>len(suffix):
            before=stem[:-len(suffix)]
            # "Le Parfum", "Mon Parfum" etc. are names in their own right.
            if suffix=='parfum' and before.endswith(('le','mon','de','un','du','elixir')):
                continue
            return (brand(b),before),k,True
    return (brand(b),stem),kind,False

known_kinds=defaultdict(set)
known_genders=defaultdict(set)
def qualified(b,n,kind):
    labels=[CONCENTRATIONS[kind]]
    if kind in ('edt','edp','edc'): labels.append(kind.upper())
    if kind=='elixir': labels.append('Elixir de Parfum')
    hits={identify(b,n+' '+label) for label in labels} - {None}
    if len(hits)==1: return next(iter(hits))

@lru_cache(maxsize=None)
def gendered(b,n,kind,gender):
    # A shop can name both scents simply "Dylan Blue" or "Eternity".
    # Only use explicit gendered titles of the same brand and exact family.
    if gender not in ('m','w'): return None
    tags=('Pour Homme','For Men','For Him') if gender=='m' else ('Pour Femme','For Women','For Her')
    names=[s for t in tags for s in (n+' '+t,t+' '+n)]
    def only(ids):
        matches={i for i in ids if i and idrow[i][2]==gender}
        if len(matches)==1: return next(iter(matches))
    if kind:
        result=only(qualified(b,s,kind) for s in names)
        if result: return result
    # A gender suffix may turn "The Scent" Parfum into a differently
    # concentrated "The Scent For Her" EDP. Keep these releases separate.
    return only(identify(b,s) for s in names
                if not kind or not known_kinds.get(family(b,s,'')[0])
                or kind in known_kinds[family(b,s,'')[0]])

@lru_cache(maxsize=None)
def version(b,n,kind,gender):
    base,kind,explicit=family(b,n,kind)
    known=known_kinds.get(base,set())
    if not kind and len(known)==1:
        kind=next(iter(known))
    label=CONCENTRATIONS.get(kind,'')
    # Opposite-gender releases of the same shop title may be sold in
    # different concentrations. Only disambiguate when the evidence is direct.
    if gender in ('w','m'):
        opposite='m' if gender=='w' else 'w'
        relevant={k for k in known if known_genders[base,k]!={opposite}}
    else:
        relevant=known
    if explicit:
        fid=identify(b,n)
        if not fid:
            fid=qualified(b,base[1],kind)
    else:
        fid=qualified(b,n,kind) if label else None
        if not fid and kind not in ('elixir','solid','oil','extrait','essence'):
            fid=identify(b,n)
            if gender in ('w','m') and (not fid or idrow[fid][2] not in (gender,'u')):
                # A title that already includes a concentration is unambiguous.
                alt=gendered(b,n,kind,gender)
                if alt and (len(relevant)<=1 or family(b,idrow[alt][1],'')[1]==kind):
                    fid=alt
            # One of two strengths can be an unsuffixed original. If we
            # cannot tell which one, preserve both without assigning that ID.
            if fid and len(relevant)>1 and not family(b,idrow[fid][1],'')[2]:
                other=relevant-{kind}
                if not kind or any(not qualified(b,n,t) for t in other):
                    fid=None
    if fid and gender in ('w','m') and idrow[fid][2] not in (gender,'u'): fid=None
    display=n
    if kind and not explicit and not key(n).endswith(key(label)) and (len(known)>1 or kind in ('solid','oil','elixir')):
        display+=' '+label
    return base,kind,fid,display

entries=[]
descriptions={}
unqualified={}

def add(b,n,code,desc,source,gender='',kind=''):
    b,n=title(b.strip()),title(clean(n))
    if key(b) in ('hellokitty','чебурашка','cityfunny','disney','disneyprincess','frozen','barbie'): return
    if code in excluded_codes: return
    if not key(n) or not key(b) or (badname.search(n) and source not in ('current','ego')) or n.lower() in ('none','not available'): return
    if code in blocked and source not in ('current','ego'): return
    if code and not re.fullmatch('[0-9]{6,15}',code): return
    if code and desc and len(desc)>len(descriptions.get((code,brand(b)),'')):
        descriptions[code,brand(b)]=desc
    if code in seen_codes: return
    if code: seen_codes.add(code)
    gender=gender or extra_gender.get(code,'')
    if source!='ego': kind=kind or archive_types.get(code,'')
    base,kind,_=family(b,n,kind)
    if kind: known_kinds[base].add(kind)
    if gender: known_genders[base,kind].add(gender)
    entries.append((b,n,code,source,gender,kind))

def merge(b,n,code,source,gender,kind):
    if not gender and source!='map':
        base,_,_=family(b,n,kind)
        audiences=known_genders[base,kind]
        if len(audiences)==1: gender=next(iter(audiences))
    original_name=n
    base,kind,fid,n=version(b,n,kind,gender)
    # Several releases in a family may all be titled simply "Парфюм".
    # A product with no declared strength cannot inherit a different
    # release's Fragrantica ID just because their titles match.
    if code in unqualified and known_kinds[base]:
        fid=None
        kind='sku-'+unqualified[code]
        n=original_name
    genders=known_genders[base,kind]
    separate={'w','m'}<=genders
    if separate and fid and idrow[fid][2]=='u': fid=None
    k=('ref',fid) if fid else ('label',base,kind,gender if separate else '')
    if k not in products: products[k]=dict(brand=b,name=n,ids=[],ref=fid,desc='',source=source,gender=gender)
    p=products[k]
    if code: p['ids'].append(code)
    desc=descriptions.get((code,brand(b)),'')
    if len(desc)>len(p['desc']): p['desc']=desc
    if gender and not p['gender']: p['gender']=gender
def addarchive(code,b,n,desc,how,source):
    if not b or not n or badname.search(n) or baduse.search(desc+' '+how): return
    if code not in typed and not (usage.search(how+' '+desc) or identify(b,n)): return
    add(b,n,code,desc,source)
current=load(FEED/'current.json') if (FEED/'current.json').exists() else []
for r in current:
    code=str(r['id'])
    if r['notes']: direct_notes[code]=r['notes']
    if r['gender']: extra_gender[code]=r['gender']
live_notes={}
# The store sometimes calls the same perfume «Духи» for one volume
# and «Парфюм» for another. Only join when the full profiles agree.
def signature(row):
    return brand(row.brand),key(row.name),row.gender,tuple(map(key,row.notes))
parfums={signature(r) for r in live if r.kind=='parfum' and len(r.notes)>=3}
for row in live:
    if not row.kind and signature(row) in parfums:
        row.kind='parfum'
    gender=row.gender
    # A size can be assigned to the wrong section (e.g. HOGGAR 50 ml).
    # Resolve a split listing only with a single matching reference.
    if {'w','m'}<=row.sections:
        ref_id=identify(row.brand,row.name)
        if ref_id and idrow[ref_id][2] in row.sections:
            gender=idrow[ref_id][2]
    for code in row.codes:
        if not row.kind:
            unqualified[code]=row.codes[0]
        if row.notes:
            live_notes[code]=row.notes
            direct_notes[code]=row.notes
        add(row.brand,row.name,code,'','ego',gender,row.kind)
for r in current:
    add(r['brand'],r['name'],str(r['id']),'','current',r['gender'],concentration(r['type']) or '')
blocked.update(excluded_codes)
if (FEED/'pages.jsonl').exists():
    known={(brand(b),key(n)) for b,n,*_ in entries}
    for line in (FEED/'pages.jsonl').read_text().splitlines():
        r=json.loads(line)
        t=' '.join(r['title'].split())
        if not personal.match(t): continue
        b,n=split(personal.sub('',t))
        if b and (brand(b),key(n)) not in known: add(b,n,'','','web',kind=concentration(personal.match(t)[0]) or '')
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
for entry in entries: merge(*entry)
print(len(products),Counter((p['source'],bool(p['ref'])) for p in products.values()))
print(Counter(p['brand'] for p in products.values() if not p['ref']).most_common(26))

# Fallback for releases missing from Fragrantica. Extract explicitly named
# ingredients only, and require more than one in common with the shop.
def norm(t): return t.lower().replace('ё','е')
vocab={norm(n):n for notes in pyramids.values() for n in notes}
syn={
    'белый мускус':'мускус','белый кедр':'кедр','белая фрезия':'фрезия',
    'цветок апельсина':'апельсиновый цвет','флердоранж':'апельсиновый цвет',
    'цветы апельсина':'апельсиновый цвет','цветов апельсина':'апельсиновый цвет',
    'сандаловое дерево':'сандал','мадагаскарская ваниль':'ваниль',
    'болгарская роза':'роза','дамасская роза':'роза','майская роза':'роза',
    'белый жасмин':'жасмин','жасмин самбак':'жасмин','жасмина самбак':'жасмин',
    'листья томатов':'лист томата','можжевеловые ягоды':'ягоды можжевельника',
    'древесина':'древесные ноты','древесные оттенки':'древесные ноты',
    'древесный аккорд':'древесные ноты','водный аккорд':'водные ноты',
    'кедровое дерево':'кедр','кашемировое дерево':'кашмировое дерево',
    'агаровое дерево':'уд','пряности':'специи','цитрус':'цитрусы',
    'цитрусовые ноты':'цитрусы','цитрусовый аккорд':'цитрусы','цитрусов':'цитрусы',
    'красный апельсин':'апельсин','цветочный букет':'цветочные ноты',
    'листья пачули':'пачули','зеленое яблоко':'яблоко','зеленый инжир':'инжир',
    'молочный аккорд':'молоко','горького миндаля':'горький миндаль',
    'оррис':'корень ириса','опопанакс':'опопонакс','бобов тонка':'бобы тонка',
    'олибанум':'ладан','плюмерия':'франжипани','водная нота':'водные ноты',
    'бурбонская ваниль':'ваниль','зелень':'зеленые ноты',
    'древесные акценты':'древесные ноты','древесные нюансы':'древесные ноты',
    'розовый грейпфрут':'грейпфрут','сицилийский апельсин':'апельсин',
    'индонезийский пачули':'пачули','розовая древесина':'розовое дерево',
    'фрукты':'фруктовые ноты','экзотические фрукты':'фруктовые ноты',
    'цветы':'цветочные ноты','винный аккорд':'вино','черного перца':'черный перец',
    'вирджинский кедр':'кедр','листья фиалки':'лист фиалки',
    'амбервуд':'амбровое дерево','свежий имбирь':'имбирь',
    'зеленые аккорды':'зеленые ноты','древесины':'древесные ноты',
    'акватические аккорды':'водные ноты','лавровый лист':'лавр',
    'гуаяк':'гваяковое дерево','бигарад':'горький апельсин',
    'африканский апельсиновый цветок':'апельсиновый цвет',
    'смола':'смолы','бензойная смола':'бензоин','табачный лист':'табак',
    'красный мандарин':'мандарин','лакрица':'лакричник',
    'австралийский сандал':'сандал','высушенная древесина':'древесные ноты',
}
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
def card_notes(p):
    # A single directly listed note, even if not in our vocabulary, is stronger
    # evidence than any number of words from an old product description.
    for source in (live_notes,direct_notes):
        raw=max((source[i] for i in p['ids'] if source.get(i)),key=len,default=[])
        if raw: return raw
    return []

def extract(p):
    raw=card_notes(p)
    if raw:
        found=set()
        for n in raw:
            t=re.sub(r'^(?:аккорды?|эссенция|абсолю|эфирное масло|масло|экстракт) +','',norm(n).strip(' .'))
            plain=re.sub('^(?:белый |белая |красное |черная |мадагаскарская |турецкая |итальянский |индийский |тунисский |французский |калабрийский )','',t)
            label=vocab.get(syn.get(t,t)) or vocab.get(syn.get(plain,plain))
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
covered=set()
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
    if matches or compatible: covered.update(ids)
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
if args.queue:
    pending=[row for row in live if row.path and not row.has_details and not seen_codes.isdisjoint(row.codes)]
    def priority(row):
        # First unknown releases, then products with missing volumes and notes.
        if covered.isdisjoint(row.codes): return 0
        if row.volume_count>len(row.codes): return 1
        if not any(direct_notes.get(i) for i in row.codes): return 2
        return 3
    pending.sort(key=priority)
    paths=list(dict.fromkeys(row.path for row in pending))
    print('Detail queue:',len(paths),dict(Counter(map(priority,pending))))
    tmp=args.queue.with_suffix(args.queue.suffix+'.tmp')
    tmp.write_text(json.dumps(paths,ensure_ascii=False,indent=2)+'\n')
    tmp.replace(args.queue)
out=args.output or APP/'apple.json'
payload=dict(sources=SOURCES,items=items,candidates=candidates,fromPath=from_path)
tmp=out.with_suffix(out.suffix+'.tmp')
tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
tmp.replace(out)
