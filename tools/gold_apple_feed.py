"""Read saved perfume listings and detail cards from the Gold Apple browser run.

An item may appear in more than one section. Only link volumes explicitly
connected by itemId/mainVariantItemId or variants, never by a short URL slug.
"""
import json
import re
from collections import Counter
from dataclasses import dataclass, field

CONCENTRATIONS = {
    'edp': 'Eau de Parfum', 'edt': 'Eau de Toilette', 'edc': 'Eau de Cologne',
    'parfum': 'Parfum', 'extrait': 'Extrait de Parfum', 'oil': 'Perfume Oil',
    'solid': 'Solid Perfume', 'elixir': 'Elixir', 'essence': 'Essence',
}
# The store also includes hair fragrance, household products, sets and body
# care in the same categories. Check the product type, not words in a scent's
# name ("Cream", "Baby", etc. can be part of a personal perfume's title).
EXCLUDE = re.compile(
    r'набор|для (?:волос|дома|авто|тела|детей|подростков|девочек|мальчиков)|'
    r'детск|автомоб|автопарфюм|свеч|диффузор|саше|ароматизатор|ароматизаци|'
    r'интерьер|душа|мист\b|вуаль|лосьон|дезодорант|мыло|маска|крем\b|'
    r'шампунь|кондиционер|пудра|аромапалоч|атомайзер|гель\b|уход\b|подарочный|тестер|пробник'
)
CHILD = re.compile(r'\b(?:детск\w*|для (?:детей|мальчиков|девочек)|kids|children)\b',re.I)
GENDER = {'для женщин':'w','женский':'w','для мужчин':'m','мужской':'m','унисекс':'u'}


def concentration(label):
    """Return a type key, the empty string for unspecified, or None for excluded."""
    text = ' '.join(label.lower().replace('ё','е').split())
    if EXCLUDE.search(text):
        return None
    if 'тверд' in text and ('духи' in text or 'парфюм' in text):
        return 'solid'
    if 'маслян' in text and ('духи' in text or 'парфюм' in text):
        return 'oil'
    if 'эликсир' in text:
        return 'elixir'
    if 'экстракт' in text or 'экстаркт' in text:  # typo in the catalogue
        return 'extrait'
    if 'парфюмерная эссенция' in text:
        return 'essence'
    if 'туалетная вода' in text or 'туалетной воды' in text:
        return 'edt'
    if re.search(r'парфю?м(?:ерн|ированн)(?:ая вода|ой воды)', text):
        return 'edp'
    if 'одеколон' in text:
        return 'edc'
    if 'духи' in text or 'рефил' in text and 'духов' in text:
        return 'parfum'
    if text in ('парфюм', 'душистая вода', 'аромат', 'парфюмерный спрей'):
        return ''
    return None


def read_props(attrs):
    attrs = {' '.join(k.lower().split()):v for k,v in attrs.items()}
    audience = ' '.join(str(attrs.get('для кого','')).lower().split())
    if re.search('дете|мальчик|девоч|подростк',audience):
        return None, []
    notes = []
    for k,v in attrs.items():
        if k.endswith('ноты') and isinstance(v,str):
            notes.extend(x.strip() for x in re.split(r'[,;]| и ',' '.join(v.split())) if x.strip())
    return GENDER.get(audience,''), list(dict.fromkeys(notes))


@dataclass
class Product:
    brand: str
    name: str
    kind: str
    codes: list = field(default_factory=list)
    sections: set = field(default_factory=set)
    notes: list = field(default_factory=list)
    audience: str = ''
    has_details: bool = False
    path: str = ''
    volume_count: int = 0

    @property
    def gender(self):
        if self.audience:
            return self.audience
        if len(self.sections)==1:
            return next(iter(self.sections))
        return 'u' if self.sections else ''


def load_browser(directory):
    by_main = {}
    refused = set()
    skipped = Counter()
    # Detail cards are authoritative for the name, volume variants and audience.
    def absorb(record, section=None):
        detailed = section is None
        main = str(record['main'])
        codes = [main]
        if detailed:
            codes.extend(str(v['id']) for v in record['variants'])
        else:
            codes.insert(0,str(record['id']))
        codes = list(dict.fromkeys(c for c in codes if re.fullmatch('[0-9]{6,15}',c)))
        if not codes:
            raise ValueError(f'Missing identifiers: {record["name"]}')
        if main not in codes:
            main = codes[0]
        b,n = record['brand'].strip(),record['name'].strip()
        kind = concentration(record['type'])
        gender,notes = read_props(record.get('attrs') or {})
        # Some scent cards repeat the brand in the product type (Burberry
        # for Women). Require a verified note pyramid, leave strength unknown.
        if (kind is None and detailed and notes and record['attrs'].get('группа ароматов')
                and record['type'].casefold().strip()==b.casefold()):
            kind = ''
        if (not detailed and main in by_main and by_main[main].has_details
                and record['type'].casefold().strip()==b.casefold()):
            kind=by_main[main].kind
        reason = None
        if kind is None:
            reason = record['type'].lower()
        elif (gender is None or CHILD.search(n) or CHILD.search(b)
              or re.sub(r'[^а-яa-z0-9]', '', b.lower()) in {
                  'hellokitty','чебурашка','cityfunny','disney','disneyprincess','frozen','barbie'}):
            reason = 'children'
        if reason:
            if not detailed and main in by_main and by_main[main].has_details:
                return
            skipped[reason]+=1
            refused.update(codes)
            return
        if not detailed and main in refused:
            refused.update(codes)
            return
        product = by_main.setdefault(main,Product(b,n,kind))
        for code in codes:
            if code not in product.codes:
                product.codes.append(code)
        if section:
            product.sections.add(section)
            product.path = product.path or record['path']
            product.volume_count=max(product.volume_count,len(record.get('volumes') or ()))
        if detailed:
            product.has_details = True
            product.audience = gender or product.audience
            if len(notes)>len(product.notes):
                product.notes = notes

    for path in sorted(directory.glob('sku-*.json')):
        absorb(json.loads(path.read_text()))
    files = []
    for path in directory.glob('[wmu]-*.json'):
        if m:=re.fullmatch(r'([wmu])-(\d+)\.json',path.name):
            files.append((int(m[2]),m[1],path))
    # A change in ordering at a page boundary can hide an item even
    # when every page was visited. Union fresh samples by the actual IDs.
    samples = []
    for path in (directory/'resample').glob('[wmu]-*.json'):
        if m:=re.fullmatch(r'([wmu])-(\d+)\.json',path.name):
            samples.append((int(m[2]),m[1],path))
    for number,section,path in sorted(files)+sorted(samples):
        page = json.loads(path.read_text())
        if page['page']!=number or not page['products']:
            raise ValueError(f'Invalid cached listing: {path}')
        for record in page['products']:
            absorb(record,section)

    # Prefer the detail card when a listing's selected volume also occurs
    # under another main id (the catalogue can change between requests).
    by_code = {}
    result = []
    for row in sorted(by_main.values(),key=lambda r:not r.has_details):
        existing = next((by_code[c] for c in row.codes if c in by_code),None)
        if existing:
            existing.sections.update(row.sections)
            existing.path=existing.path or row.path
            existing.has_details |= row.has_details
            existing.volume_count=max(existing.volume_count,row.volume_count)
            for code in row.codes:
                if code not in by_code:
                    existing.codes.append(code)
                    by_code[code]=existing
        else:
            result.append(row)
            for code in row.codes:
                by_code[code]=row
    print('Ego:',len(files),'pages,',len(result),'products,',len(by_code),'IDs,',
          sum(bool(p.notes) for p in result),'with notes')
    print('Excluded types:',dict(skipped))
    return result,refused - by_code.keys()
