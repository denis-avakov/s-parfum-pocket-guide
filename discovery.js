'use strict';

// The page only receives the matching rows. The large catalog and its text
// index live in a worker so local SKU search never waits on them.
const perfumeDiscovery = (() => {
  if (typeof document === 'undefined') {
    importScripts('./readings.js?v=10', './search.js?v=10');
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
    const instance = new Worker('./discovery.js?v=10');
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
      const response = await fetch('./'+file+'?v=10');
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
    const lookup = new Map(rows.map((r,i)=>[r[0],i]));
    const apple = new Map(), article = new Map();
    const firstShop = rows.length;
    const fromPath = new Set(shop.fromPath);
    const brandIds = new Map(brands.map((b,i)=>[b,i]));
    for (const [i,record] of shop.items.entries()) {
      const [ref,brand,name,gender,codes,matches,notes] = record;
      if (!brandIds.has(brand)) brandIds.set(brand,brands.push(brand)-1);
      const id = ref || 'gold-'+i;
      apple.set(id,{matches,notes,gender,bySlug:fromPath.has(i)});
      for (const code of codes) article.set(code,rows.length);
      const origin = rows[lookup.get(ref)];
      rows.push([id,brandIds.get(brand),name,origin?.[3],gender,origin?.[5] || []]);
    }
    lookup.clear();
    // Reuse the catalog spellings and supplement them with names that are
    // absent from the store. A phonetic fallback covers other Latin words.
    const readings = new Map();
    const spoken = {
      ...perfumeSearch.brandReadings, ...perfumeReadings,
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
      'Love Republic':['лав репаблик','лав републик'],
      'Osmassino':['осмассино','осмасино'],
      'Black leaf kiss by k.borodina':['блэк лиф кисс бай к бородина','блэк лиф кис','блек лиф кисс бородина'],
      'Alan Bray':['алан брей','алан брэй'],
      'ArtParfum':['арт парфюм'],
      'Dilis':['дилис'],
      'Neydo':['нейдо'],
      'Lacoste':['лакост','лакоста'],
      'Bvlgari':['булгари','бвлгари'],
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
      'By Kilian': ['бай килиан','киллиан'],
      'Rabanne': ['пако рабан','рабанн'],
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
    for (const [label,variants] of Object.entries(spoken)) {
      readings.set(normalize(label),variants.map(normalize));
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
      temptation:'темптейшн', for:'фор', devotion:'девошн', obsession:'обсешн', scandal:'скандал'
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
    const vocabulary = new Map();
    function addWord(word) {
      if (word.length<4 || word.length>32 || !/^\p{L}+$/u.test(word)) return;
      const key = word.length;
      if (!vocabulary.has(key)) vocabulary.set(key,new Set());
      vocabulary.get(key).add(word);
    }
    function entry(label, brand = false) {
      const primary = normalize(label);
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
    const houses = brands.map(label=>entry(label,true));
    const titles = rows.map(row=>entry(row[2]));
    transliterations.clear();

    // Compare each distinct word once, and only when literal matches run out.
    function corrections(token) {
      if (token.length<4 || token.length>32 || !/^\p{L}+$/u.test(token)) return [];
      const limit = token.length<8 ? 1 : 2;
      const matches = [[],[]];
      for (let length=token.length-limit; length<=token.length+limit; length++) {
        for (const word of vocabulary.get(length) || []) {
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
      return {id,brand:brands[house],name,year,gender:audience,apple:Boolean(info),bySlug:info?.bySlug,
        matches:ranked.filter(([code])=>audience==='u' || code.endsWith('u') || code.endsWith(audience)),
        notes:info?.notes || []};
    }
    return function search(raw,limit,scope,gold) {
      const product = raw.match(/(?:^|\b)(?:https?:\/\/)?(?:www\.)?goldapple\.ru\/(?:review\/product\/)?(\d{6,15})(?:-([^?\s/#]+))?/i);
      const code = product?.[1] || raw.match(/^(?:арт(?:икул)?[. №]*)?(\d{6,15})$/i)?.[1];
      if (code) {
        if (article.has(code)) return [format(article.get(code))];
        if (Object.prototype.hasOwnProperty.call(shop.candidates,code)) return [{...format(firstShop+shop.candidates[code]),bySlug:true}];
        if (!product?.[2]) return [];
        return search(product[2].replace(/^(?:parfumernaa-voda|parfjumernaja-voda|tualetnaja-voda|duhi)-/,'').replace(/-\d+-ml$/,''),limit,'',gold).map(r=>({...r,bySlug:true}));
      }
      const value = normalize(raw.replace(/^(?:парфюмерная вода|туалетная вода|духи|одеколон|парфюмированная вода)\s+/i,'')
        .replace(/\s+\d+(?:[.,]\d+)?\s*(мл|ml)$/i,''));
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
      function rank(index) {
        const brand = brandsForQuery[rows[index][1]];
        if (scope==='brand' || brand.rank===0) return brand.rank;
        const title = titles[index];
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
      const allowed = i=>!gold || apple.has(rows[i][0]);
      for (let i=0; i<rows.length; i++) {
        if (!allowed(i)) continue;
        const score = rank(i);
        if (score<0 || buckets[score].length>=capacity) continue;
        buckets[score].push(i);
        total++;
        if (buckets[0].length>=capacity) break;
      }
      if (total<capacity && tokens.length<=10) {
        const patterns = tokens.map(corrections);
        const exactHits = new Set(buckets.flat());
        const costs = (text,k) => {
          if (text.includes(' '+tokens[k])) return 0;
          if (patterns[k][0]?.test(text)) return 1;
          if (patterns[k][1]?.test(text)) return 2;
          return Infinity;
        };
        const brandCosts = houses.map(brand=>tokens.map((_,k)=>scope==='name' ? Infinity : costs(brand.words,k)));
        for (let i=0; i<rows.length && total<capacity; i++) {
          if (exactHits.has(i) || !allowed(i)) continue;
          const house = brandCosts[rows[i][1]];
          let edits = 0;
          for (let k=0; k<tokens.length; k++) {
            edits += scope==='brand' ? house[k] : Math.min(house[k],costs(titles[i].words,k));
            if (edits>2) break;
          }
          if (edits<=1) {
            buckets[4].push(i);
            total++;
          } else if (edits===2 && buckets[5].length<capacity) buckets[5].push(i);
        }
      }
      // For an exact shop label, prefer the store profile over a homonym
      // whose audience differs from the one printed on the product.
      buckets[0].sort((a,b)=>Number(apple.has(rows[b][0]))-Number(apple.has(rows[a][0])));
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
