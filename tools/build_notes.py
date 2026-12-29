"""Build Russian note filters from the shop's published product pyramids.

Run python3 tools/build_notes.py <cache-directory>. Rerunning uses the saved
product descriptions. To refresh, choose an empty directory.
"""
import concurrent.futures
import html
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
CATALOG = json.loads((APP / 'catalog.json').read_text(encoding='utf8'))


def fetch(row, cache):
    code = row['code']
    # Their usual URLs showed V7 and Z13 respectively in the product body.
    # Fall back to the verified S Parfum listing for the requested SKU.
    urls = {
        'T2 w': ('https://s-parfum-shop.ru/katalog/parfyumeriya/zhenskie-aromaty/'
                 'parfyumernaya-voda-ocharovanie-charmel'),
        'Z14 w': 'https://parfum-s.com/sparfum-catalog/',
    }
    url = urls.get(code, row['product'])
    path = cache / (code.replace(' ', '-') + '.json')
    if path.exists():
        saved = json.loads(path.read_text(encoding='utf8'))
        if saved['url'] == url and saved['code'] == code:
            return saved
    for attempt in range(3):
        try:
            time.sleep(0.45)
            with urllib.request.urlopen(url, timeout=14) as response:
                page = response.read().decode('utf8')
            products = []
            for match in re.finditer(r'"@type":"Product","name":', page):
                decoder = json.JSONDecoder()
                name, cursor = decoder.raw_decode(page, match.end())
                if not page.startswith(',"description":', cursor):
                    continue
                description = decoder.raw_decode(page, cursor + len(',"description":'))[0]
                products.append((name, html.unescape(description)))
            if code == 'T2 w':
                if 'Charmel' not in page or 'T2 w' not in page:
                    raise ValueError('Unexpected product on the Charmel page')
                layers = re.findall(r'<strong>((?:Верхние|Средние|Базовые) ноты:)</strong>([^<]+)', page)
                if len(layers) != 3:
                    raise ValueError('Expected a complete pyramid for Charmel')
                products = [('T2 w Charmel', '\n'.join(k + v for k, v in layers))]
            if len(products) > 1:
                products = [product for product in products if product[0].split()[0].strip(',\u200b') == code.split()[0]]
            if len(products) != 1:
                print('Check product:', code, url, products[:1], flush=True)
                return None
            name, description = products[0]
            output = dict(code=code, url=url, name=name, description=description)
            path.write_text(json.dumps(output, ensure_ascii=False, indent=2))
            return output
        except (ValueError, OSError) as error:
            print(code, error, flush=True)
            if attempt < 2:
                time.sleep(3 ** (attempt+1))
    return None


def fetch_all(cache):
    cache.mkdir(exist_ok=True, parents=True)
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        return list(pool.map(lambda row: fetch(row, cache), CATALOG))


# These are filter facets, not a verbatim pyramid. Group origins and varieties
# of a note, keeping, for example, orange blossom separate from orange fruit.
GROUPS = {
    'Бергамот': ('калабрийский бергамот',),
    'Нероли': ('тунисский нероли',),
    'Имбирь': ('нигерийский имбирь',),
    'Апельсин': ('сицилийский апельсин',),
    'Корица': ('цейлонская корица',),
    'Чёрный чай': ('китайский черный чай',),
    'Лимон': ('амальфитанский лимон', 'засахаренный лимон'),
    'Апельсиновый цвет': ('цветок апельсина', 'флердоранж', 'африканский апельсиновый цвет'),
    'Фрезия': ('белая фрезия', 'розовая фрезия',),
    'Кедр': ('белый кедр', 'кедр из вирджинии', 'марроканский кедр', 'техасский кедр'),
    'Мускус': ('белый мускус', 'розовый мускус',),
    'Пион': ('белый пион', 'красный пион', 'цветы пиона'),
    'Жасмин': ('жасмин самбак', 'лепестки жасмина', 'водяной жасмин'),
    'Сирень': ('зеленая сирень',),
    'Яблоко': ('зеленое яблоко', 'красное яблоко', 'прованское красное яблоко',
               'яблоко "гренни смит"', 'сочное яблоко',),
    'Мандарин': ('красный мандарин', 'итальянский мандарин', 'зеленый мандарин',),
    'Османтус': ('китайский османтус',),
    'Ваниль': ('мадагаскарская ваниль', 'таитянская ваниль', 'бурбонская ваниль'),
    'Роза': ('турецкая роза', 'болгарская роза', 'майская роза', 'роза из непала', 'дамасская роза',),
    'Лабданум': ('французский лабданум',),
    'Берёза': (), 'Зелёные ноты': (), 'Зелёный чай': (), 'Мёд': (),
    'Чёрная смородина': (), 'Лист чёрной смородины': (), 'Чёрный янтарь': (),
    'Гваяковое дерево': ('гуяк', 'гваяк',), 'Чай': ('чайные листья',),
    'Сандал': ('австрийское сандаловое дерево', 'белый сандал', 'сандаловое дерево'),
    'Тубероза': ('индийская тубероза', 'мексиканская тубероза'),
    'Магнолия': ('белая магнолия',),
    'Персик': ('белый персик',),
    'Чёрный перец': (), 'Зелёный перец': (), 'Тёмный шоколад': (),
    'Мороженое': ('сливочное мороженое',),
    'Кожа': ('кожаный аккорд',),
    'Гедион': ('жасминовый гедеон',),
    'Водные ноты': ('водяные ноты', 'акватические ноты',),
    'Ладан': ('олибанум',),
    'Лавр': ('лавровый лист',),
    'Iso E Super': ('изо е супер', 'молекула изо е супер'),
    'Сахар': ('тростниковый сахар', 'коричневый сахар'),
    'Личи': ('красный личи',), 'Бузина': ('черная бузина',),
    'Орхидея': ('черная орхидея',), 'Чёрный палисандр': (),
    'Уд': ('белый уд',), 'Фруктовые ноты': ('фрукты',),
    'Цитрусы': ('цитрусовые ноты',),
    'Древесные ноты': ('дерево',), 'Специи': ('ароматные специи',),
    'Кашмировое дерево': ('кашмирское дерево',),
    'Ликёр': (), 'Малиновый ликёр': (),
    'Персиковый цвет': ('цветок персика',),
    'Сливки': ('взбитые сливки',),
    'Морские ноты': ('морская вода',),
}
ALIASES = {alias.lower().replace('ё', 'е'): name
           for name, alternatives in GROUPS.items() for alias in (name, *alternatives)}
LAYERS = re.compile(r'^(?:(?:верхние|средние|базовые) ноты|(?:верхняя|средняя|базовая) нота|ноты(?: сердца| базы)?) *: *(.+)$', re.I | re.M)


def notes(row):
    text = row['description'].replace('\u200b', '').replace('\xa0', ' ')
    text = text.replace('Базовые ноты ваниль', 'Базовые ноты: ваниль')
    text = text.replace('розовый и черный перец', 'розовый перец, черный перец')
    layers = LAYERS.findall(text)
    expected = 2 if row['code'] in ('Z9 u', 'S40 w') else 1 if re.search(r'^ноты:', text, re.I|re.M) else 3
    if len(layers) != expected:
        raise ValueError(f"Check note layers: {row['code']} {layers}")
    result = []
    for layer in layers:
        layer = layer.lower().replace('бергамот лимон', 'бергамот, лимон')
        for part in re.split(r'[,;]| и ', layer):
            value = ' '.join(part.strip(' .').split())
            if value:
                label = ALIASES.get(value.replace('ё', 'е'), value.capitalize())
                if label not in result:
                    result.append(label)
    return result


def build(cache):
    output = {}
    for row in fetch_all(cache):
        if not row:
            raise ValueError('Missing product. Rerun to retry.')
        code = row['code']
        # Promotional URLs refer to multiple items. Always validate the SKU,
        # even if the page eventually changes to show a single product.
        sku = row['name'].strip(' \u200b').split()[0].strip(',').upper()
        if sku != code.split()[0].upper():
            raise ValueError(f"Wrong product: {code} vs. {row['name']}")
        components = notes(row)
        if not components:
            raise ValueError(f'No notes for {code}')
        output[code] = components
    path = APP / 'notes.json'
    path.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(len(output), 'products,', len(set().union(*output.values())), 'distinct note filters')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
