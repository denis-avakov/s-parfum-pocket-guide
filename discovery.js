'use strict';

// The page only receives the matching rows. The large catalog and its text
// index live in a worker so local SKU search never waits on them.
const perfumeDiscovery = (() => {
  if (typeof document === 'undefined') {
    importScripts('./readings.js?v=13', './search.js?v=13');
    let index;
    self.onmessage = async ({data}) => {
      const {id, raw, limit, scope, gold} = data;
      try {
        index ??= loadIndex().catch(error => {
          index = undefined;
          throw error;
        });
        const search = await index;
        self.postMessage({id, results:search(raw,limit,scope,gold)});
      } catch {
        self.postMessage({id, error:true});
      }
    };
    return;
  }

  let worker;
  let nextId = 0;
  const pending = new Map();
  function start() {
    const instance = new Worker('./discovery.js?v=13');
    instance.onmessage = ({data}) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if (data.error) request.reject(new Error('Не удалось загрузить базу ароматов'));
      else request.resolve(data.results);
    };
    instance.onerror = () => {
      instance.terminate();
      worker = undefined;
      for (const request of pending.values()) request.reject(new Error('Поиск ароматов недоступен'));
      pending.clear();
    };
    return instance;
  }
  async function find(raw, limit = 8, scope = '', gold = false) {
    if (!raw.trim() || !['','name','brand'].includes(scope) || limit < 1) return [];
    worker ??= start();
    const id = ++nextId;
    return new Promise((resolve,reject) => {
      pending.set(id,{resolve,reject});
      worker.postMessage({id,raw,limit,scope,gold});
    });
  }
  return {find};

  async function loadIndex() {
    async function data(file) {
      const response = await fetch('./'+file+'?v=13');
      if (!response.ok) throw new Error(file);
      return response.json();
    }
    const [reference,shop] = await Promise.all([data('discovery.json'),data('apple.json')]);
    return makeIndex(reference,shop);
  }

  function normalize(value) {
    return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
      .replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/ø/g,'o')
      .replace(/['’ʼ`]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }

  function makeIndex({brands, rows, choices},shop) {
    // Gold Apple places the product type between the brand and name on
    // copied product labels. Keep it as a version selector, separate from
    // the name. An explicit concentration in the title is more specific.
    const release = / (eau de toilette|eau de parfum|eau de cologne|extrait de parfum|perfume oil|solid perfume|parfum|edp|edt|edc)$/;
    const labels = new Map([
      ['парфюмерная вода','edp'], ['парфюмированная вода','edp'], ['туалетная вода','edt'],
      ['одеколон','edc'], ['духи','parfum'], ['твердые духи','solid perfume'],
      ['масляные духи','perfume oil'], ['экстракт духов','extrait de parfum'],
      ['eau de parfum','edp'], ['eau de toilette','edt'], ['eau de cologne','edc']
    ]);
    const shopType = /(?:^| )(парфюмерная вода|парфюмированная вода|туалетная вода|одеколон|масляные духи|твердые духи|экстракт духов|духи)(?: концентрированные| с роликовым аппликатором)?(?: |$)/;
    function queryParts(raw) {
      let value = normalize(raw.replace(/\s+\d+(?:[.,]\d+)?\s*(?:мл|ml)\s*$/i,''));
      const product = value.match(shopType);
      if (product) value = value.replace(shopType,' ').trim();
      const suffix = value.match(release);
      const type = suffix?.[1] || product?.[1];
      if (suffix) value = value.slice(0,suffix.index);
      return {value,type:labels.get(type) || type};
    }

    const lookup = new Map(rows.map((r,i)=>[r[0],i]));
    const apple = new Map(), article = new Map();
    const firstShop = rows.length;
    const excluded = new Set(shop.excluded);
    const fromPath = new Set(shop.fromPath);
    const brandIds = new Map(brands.map((b,i)=>[b,i]));
    const duplicates = new Set(), labelsSeen = new Set();
    const labelOf = ([,brand,name,gender])=>normalize(brand+' '+name+' '+gender);
    for (const record of shop.items) {
      const label = labelOf(record);
      if (labelsSeen.has(label)) duplicates.add(label);
      labelsSeen.add(label);
    }
    for (const [i,record] of shop.items.entries()) {
      const [ref,brand,name,gender,codes,matches,notes] = record;
      if (!brandIds.has(brand)) brandIds.set(brand,brands.push(brand)-1);
      const id = ref || 'gold-'+i;
      apple.set(id,{matches,notes,gender,bySlug:fromPath.has(i),
        article:duplicates.has(labelOf(record)) ? codes[0] : undefined});
      for (const code of codes) article.set(String(code),rows.length);
      const origin = rows[lookup.get(ref)];
      rows.push([id,brandIds.get(brand),name,origin?.[3],gender,origin?.[5] || []]);
    }
    lookup.clear();
    // Reuse the catalog spellings and supplement them with names that are
    // absent from the store. A phonetic fallback covers other Latin words.
    const readings = new Map();
    const spoken = {
      'For Me by Gold Apple': ['фор ми бай голд эпл','фор ми','золотое яблоко','фор ми бай голд апл'],
      'Mesmerize Me': ['месмерайз ми','мезмерайз ми','месмерайз ме'],
      'Conquer Me':['конкер ми','конквер ми'],
      'Imagine Me':['имэджин ми','имаджин ми'],
      "L'Atelier Parfum": ['лателье парфюм','ателье парфюм'],
      'Essential Parfums Paris': ['эссеншл парфюмс париж','эссеншиал парфюмс'],
      'Zielinski & Rozen':['зелински розен','зелинский розен','зелински и розен','зилински розен'],
      'Kilian Paris':['килиан париж','киллиан парис','килиан'],
      'Vanilla Blush':['ванилла блаш','ванила блаш','ваниль блаш'],
      'Coach':['коуч'],
      'Jimmy Choo':['джимми чу','джими чу'],
      'MEXX':['мекс','меккс'],
      'Inspired Glow for Him':['инспайред глоу фор хим','инспаиред глоу фор хим'],
      'VEXES':['вексес','вексис'],
      'LA MAISON DE LA VANILLE':['ла мезон де ла ваниль','ла мэзон де ла ваниль'],
      'Vanille raisin':['ваниль резен','ваниль рейзин'],
      'Banderas':['бандерас','антонио бандерас'],
      'Chopard':['шопард','шопар'],
      'HFC':['эйч эф си','аш эф си'],
      'Karl Lagerfeld':['карл лагерфельд','карл лагерфелд'],
      'The Scent':['зэ сент','зе сент'],
      'Aqva Pour Homme':['аква пур ом','аква пур хом'],
      'Man Extreme':['мен экстрим','мэн экстрим'],
      'Man Ice':['мен айс','мэн айс'],
      'Acqua di Parma':['аква ди парма'],
      'MAAG':['мааг'],
      'Casamorati':['казаморати','касаморати'],
      'Bruno Banani':['бруно банани'],
      'Simone Andreoli':['симоне андреоли'],
      'Love Republic':['лав репаблик','лав републик'],
      'Osmassino':['осмассино','осмасино'],
      'Black leaf kiss by k.borodina':['блэк лиф кисс бай к бородина','блэк лиф кис','блек лиф кисс бородина'],
      'Alan Bray':['алан брей','алан брэй'],
      'ArtParfum':['арт парфюм'],
      'Dilis':['дилис'],
      'Neydo':['нейдо'],
      'Lacoste':['лакост','лакоста'],
      'Bvlgari':['булгари','бвлгари','bulgari'],
      'Gucci':['гуччи','гучи'],
      'Lacoste Fragrances':['лакост','лакоста'],
      'Kajal':['каджал','каджаль'],
      'Moschino':['москино','мосчино'],
      'Armaf':['армаф'],
      'Cherry':['черри','вишня'],
      'EQUIVALENT':['эквивалент'],
      'Chanel': ['шанель','шанел'],
      'Prada Paradoxe': ['прада парадокс'],
      'Black Orchid': ['блэк орхид','блек орхид','черная орхидея'],
      'Alien': ['алиен','эйлиен'],
      'Angel': ['энджел','ангел'],
      'Kirke': ['кирке','кирка'],
      'Burberry Her': ['берберри хер','барбери хер'],
      'Burberry': ['берберри','барбери','бурберри'],
      'Baccarat Rouge 540 Extrait de Parfum': ['баккара руж 540 экстракт де парфюм','бакара руж 540 экстре де парфам'],
      'Bianco Latte': ['бьянко латте','бианко латте'],
      'Giardini Di Toscana': ['джардини ди тоскана'],
      'Libre': ['либре','либр'],
      'By Kilian': ['бай килиан','киллиан','kilian paris'],
      'Rabanne': ['пако рабан','рабанн','paco rabanne'],
      'Mugler': ['мюглер','тьерри мюглер','thierry mugler'],
      'Thierry Mugler': ['тьерри мюглер'],
      'Jean Paul Gaultier': ['жан поль готье','жан пол готье'],
      'Maison Martin Margiela': ['мезон мартин маржела','мейсон маржела'],
      'Calvin Klein': ['кельвин кляйн','калвин клейн'],
      'Narciso Rodriguez': ['нарсисо родригес'],
      'Lattafa Perfumes': ['латтафа парфюмс'],
      'Khamrah': ['хамра','камра'],
      'Yves Saint Laurent': ['ив сен лоран','ив сан лоран','исл','ysl'],
      'Louis Vuitton': ['луи виттон','луи вюиттон','луи витон'],
      'Ombre Nomade': ['омбр номад','омбре номад'],
      'Hypnotic Poison': ['гипнотик пуазон','гипнотик пойзон'],
      'Crystal Noir': ['кристалл нуар','кристал нуар'],
      'Encre Noire': ['анкр нуар','энкре нуар'],
      'Fahrenheit': ['фаренгейт','фаренхейт'],
      'La Nuit de l’Homme': ['ла нюи де лом'],
      'Terre d’Hermès': ['тер д эрмес','терре д эрмес'],
      'Le Male': ['ле маль','ле мале'],
      'By the Fireplace': ['бай зе файрплейс','у камина'],
      'Club de Nuit Intense Man': ['клаб де нуит интенс мен','клуб де нюи интенс мен'],
      'Euphoria': ['эйфория','еуфория'],
      'Layton': ['лейтон'],
    };
    for (const source of [perfumeSearch.brandReadings,perfumeReadings,spoken]) {
      for (const [label,variants] of Object.entries(source)) {
        const key = normalize(label);
        readings.set(key,[...new Set([...variants.map(normalize),...(readings.get(key)||[])])]);
      }
    }
    const pronunciation = {
      black:'блэк', white:'вайт', green:'грин', blue:'блю', red:'ред', gold:'голд',
      orchid:'орхид', intense:'интенс', elixir:'эликсир', extreme:'экстрим',
      eau:'о', de:'де', parfum:'парфюм', extrait:'экстракт', homme:'ом',
      pour:'пур', her:'хер', light:'лайт', cherry:'черри', rose:'роуз',
      night:'найт', girl:'герл', man:'мен', men:'мен', wood:'вуд', oud:'уд',
      chance:'шанс', poison:'пуазон', rouge:'руж', eros:'эрос', paradoxe:'парадокс',
      leather:'лезер', angel:'ангел', no:'номер', love:'лав',
      sweet:'свит', water:'вотер', musk:'муск', noir:'нуар', sauvage:'саваж',
      cloud:'клауд', smoke:'смоук', vanilla:'ванилла', soleil:'солей',
      temptation:'темптейшн', for:'фор', devotion:'девошн', obsession:'обсешн', scandal:'скандал',
      ice:'айс', him:'хим', bottled:'боттлд', beyond:'бейонд', absolu:'абсолю', hero:'хиро',
      urban:'урбан', cool:'кул', seduction:'седакшн', amber:'амбер', pepper:'пеппер',
      garden:'гарден', vanille:'ваниль', blossom:'блоссом', dream:'дрим', daisy:'дейзи'
    };
    const letters = {a:'а',b:'б',c:'к',d:'д',e:'е',f:'ф',g:'г',h:'х',i:'и',j:'ж',
      k:'к',l:'л',m:'м',n:'н',o:'о',p:'п',q:'к',r:'р',s:'с',t:'т',u:'у',v:'в',
      w:'в',x:'кс',y:'и',z:'з'};
    const transliterations = new Map();
    function pronounce(word) {
      if (!/[a-z]/.test(word)) return word;
      if (transliterations.has(word)) return transliterations.get(word);
      const value = readings.get(word)?.[0] || pronunciation[word] || word
        .replace(/eau/g,'о').replace(/ph/g,'ф').replace(/ch/g,'ч').replace(/sh/g,'ш')
        .replace(/th/g,'т').replace(/oo|ou/g,'у').replace(/qu/g,'к')
        .replace(/c(?=[eiy])/g,'с').replace(/[a-z]/g,c=>letters[c]);
      transliterations.set(word,value);
      return value;
    }
    const vocabulary = new Map(), shopVocabulary = new Map();
    function addWord(word, words = vocabulary) {
      if (word.length<4 || word.length>32 || !/^\p{L}+$/u.test(word)) return;
      const key = word.length;
      if (!words.has(key)) words.set(key,new Set());
      words.get(key).add(word);
    }
    function entry(primary, brand = false) {
      const forms = new Set([primary,...(readings.get(primary) || [])]);
      forms.add(primary.split(' ').map(pronounce).join(' '));
      const variants = [...forms];
      const joined = variants.map(s=>s.replaceAll(' ',''));
      if (brand || readings.has(primary)) {
        for (const key of joined) forms.add(key);
      }
      const spaced = [...forms].join(' ');
      for (const word of spaced.split(' ')) addWord(word);
      return {words:' '+spaced+' ', compact:'|'+joined.join('|')+'|'};
    }
    const normalizedBrands = brands.map(normalize);
    const houses = normalizedBrands.map(label=>entry(label,true));
    const brandNames = new Set(normalizedBrands);
    const releases = new Map(), baseTitles = new Map(), shopRows = [];
    const titles = rows.map(([id,,name],i)=>{
      if (apple.has(id)) shopRows.push(i);
      const normalized = normalize(name);
      const suffix = normalized.match(release);
      if (suffix) {
        releases.set(id,labels.get(suffix[1]) || suffix[1]);
        baseTitles.set(i,entry(normalized.slice(0,suffix.index)));
      }
      return entry(normalized);
    });
    transliterations.clear();

    // Gold-only queries need spelling variants from the store's brands and
    // titles only, including alternative names attached to the same reference.
    const shopHouses = new Set();
    for (const i of shopRows) {
      shopHouses.add(rows[i][1]);
      for (const word of titles[i].words.split(' ')) addWord(word,shopVocabulary);
      if (baseTitles.has(i)) {
        for (const word of baseTitles.get(i).words.split(' ')) addWord(word,shopVocabulary);
      }
    }
    for (const i of shopHouses) {
      for (const word of houses[i].words.split(' ')) addWord(word,shopVocabulary);
    }

    // Compare each distinct word once, and only when literal matches run out.
    function corrections(token,words) {
      if (token.length<4 || token.length>32 || !/^\p{L}+$/u.test(token)) return [];
      const limit = token.length<8 ? 1 : 2;
      const matches = [[],[]];
      for (let length=token.length-limit; length<=token.length+limit; length++) {
        for (const word of words.get(length) || []) {
          if (word===token || !word.includes(token[0]) && !word.includes(token.at(-1))) continue;
          const edits = perfumeSearch.distance(token,word,limit);
          if (edits<=limit) matches[edits-1].push(word);
        }
      }
      // Only letters from the index enter these boundary-matched expressions.
      return matches.map(words=>words.length ? new RegExp(' ('+words.join('|')+') ') : null);
    }
    function format(index) {
      const [id,house,name,year,gender,indices] = rows[index];
      const matches = choices ? indices.map(i=>choices[i]) : indices;
      const info = apple.get(id);
      const audience = info?.gender || gender;
      const ranked = info?.matches.length ? info.matches : matches;
      return {id,brand:brands[house],name,year,gender:audience,apple:Boolean(info),bySlug:info?.bySlug,article:info?.article,
        matches:ranked.filter(([code])=>audience==='u' || code.endsWith('u') || code.endsWith(audience)),
        notes:info?.notes || []};
    }
    return function search(raw,limit,scope,gold) {
      raw = raw.trim();
      const product = raw.match(/(?:^|[\s«"(<])(?:https?:\/\/)?(?:www\.)?goldapple\.ru\/(?:review\/product\/)?(\d{6,15})(?:-([^?\s/#]+))?(?=$|[\s/?#.,;!)»"])/i);
      const code = product?.[1] || raw.match(/^(?:арт(?:икул)?|код)?[\s.:№#]*(\d{6,15})$/i)?.[1];
      if (code) {
        if (article.has(code)) {
          const result = format(article.get(code));
          if (result.article) result.article = code;
          return [result];
        }
        if (Object.prototype.hasOwnProperty.call(shop.candidates,code)) return [{...format(firstShop+shop.candidates[code]),bySlug:true}];
        if (!product?.[2] || excluded.has(code)) return [];
        return search(product[2].replace(/^(?:parfumernaa-voda|parfjumernaja-voda|tualetnaja-voda|duhi)-/,'').replace(/-\d+-ml$/,''),limit,'',gold).map(r=>({...r,bySlug:true}));
      }
      if (/https?:\/\/|goldapple\.ru\//i.test(raw)) return [];
      const normalized = normalize(raw);
      const {value,type} = scope==='brand' || brandNames.has(normalized)
        ? {value:normalized} : queryParts(raw);
      if (!value) return [];
      const tokens = value.split(' ');
      const query = value.replaceAll(' ','');
      const exact = '|'+query+'|', prefix = '|'+query;
      const buckets = Array.from({length:6},()=>[]);
      // A single brand can have hundreds of releases. Resolve the brand part
      // and the remaining name fragments once, keeping the input order for ties.
      const brandsForQuery = houses.map(brand=>{
        if (scope==='name') return {rank:-1,rest:[],missing:tokens};
        let rank = -1;
        if (brand.compact.includes(exact)) rank = 0;
        else if (brand.compact.includes(prefix)) rank = 1;
        else if (query.length>=3 && brand.compact.includes(query)) rank = 3;
        const rest = [];
        if (!scope) {
          for (const key of brand.compact.split('|')) {
            if (!key || query.length<=key.length) continue;
            if (query.startsWith(key)) rest.push('|'+query.slice(key.length));
            if (query.endsWith(key)) rest.push('|'+query.slice(0,-key.length));
          }
        }
        const missing = tokens.filter(t=>!brand.words.includes(' '+t));
        return {rank,rest,missing};
      });
      const getTitle = i=>type && baseTitles.get(i) || titles[i];
      function rank(index) {
        const brand = brandsForQuery[rows[index][1]];
        if (scope==='brand' || brand.rank===0) return brand.rank;
        const title = getTitle(index);
        if (title.compact.includes(exact)) return 0;
        for (const suffix of brand.rest) {
          if (title.compact.includes(suffix+'|')) return 0;
          if (title.compact.includes(suffix)) return 1;
        }
        if (brand.rank===1 || title.compact.includes(prefix)) return 1;
        for (const token of brand.missing) {
          if (!title.words.includes(' '+token)) {
            if (brand.rank===3 || query.length>=3 && title.compact.includes(query)) return 3;
            return -1;
          }
        }
        return 2;
      }
      const capacity = limit*2;
      let total = 0;
      const count = gold ? shopRows.length : rows.length;
      const compatible = i=>!type || !releases.has(rows[i][0]) || releases.get(rows[i][0])===type;
      for (let j=0; j<count; j++) {
        const i=gold ? shopRows[j] : j;
        if (!compatible(i)) continue;
        // A probable sitemap hit without strength ("Light Blue") must
        // not displace either the original or its confirmed EDT / EDP.
        const match = rank(i);
        const score = match>=0 && apple.get(rows[i][0])?.bySlug ? Math.max(match,2) : match;
        if (score<0 || buckets[score].length>=capacity) continue;
        buckets[score].push(i);
        total++;
        if (buckets[0].length>=capacity) break;
      }
      if (total<capacity && tokens.length<=10) {
        const patterns = tokens.map(token=>corrections(token,gold ? shopVocabulary : vocabulary));
        const exactHits = new Set(buckets.flat());
        const costs = (text,k) => {
          if (text.includes(' '+tokens[k])) return 0;
          if (patterns[k][0]?.test(text)) return 1;
          if (patterns[k][1]?.test(text)) return 2;
          return Infinity;
        };
        const brandCosts = houses.map(brand=>tokens.map((_,k)=>scope==='name' ? Infinity : costs(brand.words,k)));
        for (let j=0; j<count && total<capacity; j++) {
          const i=gold ? shopRows[j] : j;
          if (exactHits.has(i) || !compatible(i)) continue;
          const house = brandCosts[rows[i][1]];
          let edits = 0;
          for (let k=0; k<tokens.length; k++) {
            edits += scope==='brand' ? house[k] : Math.min(house[k],costs(getTitle(i).words,k));
            if (edits>2) break;
          }
          if (edits<=1) {
            buckets[4].push(i);
            total++;
          } else if (edits===2 && buckets[5].length<capacity) buckets[5].push(i);
        }
      }
      // A complete name without a published concentration still outranks
      // differently named flankers. Among exact names prefer the specified
      // version, then a confirmed store product over a homonym.
      function priority(i) {
        const id = rows[i][0];
        return (type && releases.get(id)===type ? 2 : 0) + Number(apple.has(id));
      }
      buckets[0].sort((a,b)=>priority(b)-priority(a));
      const unique = new Map();
      for (const index of buckets.flat()) {
        const id = rows[index][0];
        if (!unique.has(id)) {
          const result = format(index);
          if (buckets[4].includes(index) || buckets[5].includes(index)) result.corrected = true;
          unique.set(id,result);
        }
        if (unique.size===limit) break;
      }
      return [...unique.values()];
    };
  }
})();
