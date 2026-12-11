'use strict';

const perfumeSearch = (() => {
  const mainAccordCount = 3;
  const lookalikes = {а:'a',в:'b',с:'c',е:'e',к:'k',м:'m',н:'h',о:'o',р:'p',т:'t',у:'y',х:'x'};

  // Spoken names often follow French, Italian or English pronunciation.
  // Index common Russian forms alongside the spelling on the bottle.
  const brandReadings = {
    'Amouage': ['амуаж'],
    'Antonio Banderas': ['антонио бандерас'],
    'Ariana Grande': ['ариана гранде'],
    'Attar Collection': ['аттар коллекшн', 'аттар коллекция'],
    'Azzaro': ['аззаро'],
    'Baldessarini': ['бальдессарини', 'балдессарини'],
    'Bvlgari': ['булгари', 'бвлгари'],
    'Byredo': ['байредо', 'биредо'],
    'Cacharel': ['кашарель'],
    'Carolina Herrera': ['каролина эррера', 'каролина херрера'],
    'Chanel': ['шанель'],
    'Chloé': ['хлое', 'хлоя'],
    'Clinique': ['клиник'],
    'Creed': ['крид'],
    'Dior': ['диор', 'кристиан диор'],
    'Dolce&Gabbana': ['дольче габбана', 'дольче и габбана', 'дольче энд габбана'],
    'Emporio Armani': ['эмпорио армани'],
    'Escada': ['эскада'],
    'Escentric Molecules': ['эсцентрик молекулс', 'эксцентрик молекула', 'эсцентрик молекулы'],
    'Essential Parfums': ['эссеншл парфюм', 'эссеншиал парфюмс'],
    'Ex Nihilo': ['экс нихило', 'экс ниило'],
    'Floraïku': ['флорайку'],
    'Franck Boclet': ['франк бокле', 'франк боклет'],
    'Genyum': ['гениум', 'жениум'],
    'Giorgio Armani': ['джорджио армани', 'джорджо армани', 'жоржио армани'],
    'Gissah': ['гисса'],
    'Givenchy': ['живанши', 'жеванши'],
    'Gucci': ['гуччи'],
    'Guerlain': ['герлен', 'герлэн'],
    'Haute Fragrance Company': ['от фрагранс компани', 'эйч эф си'],
    'Hermès': ['эрмес', 'гермес', 'эрмэ'],
    'Hormone Paris': ['гормон пари', 'хормон парис'],
    'Hugo Boss': ['хуго босс', 'хюго босс'],
    'Initio Parfums Privés': ['иницио парфюм приве', 'инитио парфюмс привес'],
    'Jo Malone London': ['джо малон лондон', 'джо мэлоун лондон'],
    'Juliette Has a Gun': ['джульетта хэз э ган', 'джульетта с пистолетом'],
    'Kajal': ['каджал', 'каял'],
    'Kenzo': ['кензо'],
    'Kilian Paris': ['килиан пари', 'киллиан парис', 'бай килиан'],
    'Lacoste': ['лакост', 'лакоста'],
    'Lancôme': ['ланком'],
    'Lanvin': ['ланвин', 'ланван'],
    'Le Labo': ['ле лабо'],
    'Les Sœurs de Noé': ['ле сер де ноэ'],
    'Liquides Imaginaires': ['ликид имажинер', 'ликвид имажинерс'],
    'Louis Vuitton': ['луи виттон', 'луи вюиттон'],
    'Maison Francis Kurkdjian': ['мезон франсис куркджан', 'мейсон францис куркджян', 'мфк'],
    'Maison Margiela': ['мезон маржела', 'мейсон марджела'],
    'Marc-Antoine Barrois': ['марк антуан барруа', 'марк антуан барроис'],
    'Memo Paris': ['мемо пари', 'мемо парис'],
    'Montale': ['монталь'],
    'Montblanc': ['монблан', 'монтбланк'],
    'Moschino': ['москино', 'мошино'],
    'Mugler': ['мюглер', 'тьерри мюглер'],
    'Nasomatto': ['назоматто', 'насоматто'],
    'Nina Ricci': ['нина риччи'],
    'Orlov Paris': ['орлов пари', 'орлов парис'],
    'Orto Parisi': ['орто паризи'],
    'Paco Rabanne': ['пако рабан', 'пако рабанн'],
    'Parfums de Marly': ['парфюм де марли', 'парфюмс де марли'],
    'Penhaligon’s': ['пенхалигонс', 'пенхалигон'],
    'Richard': ['ричард'],
    'Rihanna': ['рианна'],
    'Sospiro': ['соспиро'],
    'The Beautiful Mind Series': ['зе бьютифул майнд сериес'],
    'Thomas Kosmala': ['томас космала'],
    'Tiziana Terenzi': ['тициана теренци', 'тизиана терензи'],
    'Tom Ford': ['том форд'],
    'Trussardi': ['труссарди'],
    'Valentino': ['валентино'],
    'Versace': ['версаче', 'версач'],
    'Victoria’s Secret': ['виктория сикрет', 'виктория сикретс', 'викториас сикрет', 'викторияс сикрет'],
    'Vilhelm Parfumerie': ['вильгельм парфюмери', 'вилхельм парфюмери'],
    'Xerjoff': ['ксерджофф', 'серджофф'],
    'Yves Saint Laurent': ['ив сен лоран', 'ив сен лорант', 'ив сан лоран'],
    'Zadig&Voltaire': ['задиг вольтер', 'задиг и вольтер'],
    'Zarkoperfume': ['зарко парфюм', 'зарко перфюм'],
    'Zielinski & Rozen': ['зелински розен', 'зелинский и розен', 'зелински энд розен']
  };

  // Keep the original offsets so that an accent or punctuation in a name
  // doesn't move the highlight one character away from its match.
  function field(text, kind, start = 0, end = text.length) {
    let value = '';
    const starts = [], ends = [];
    let offset = start;
    for (const original of text.slice(start,end)) {
      let letter = original.toLowerCase().replace('ё','е');
      if (/\p{Script=Latin}/u.test(letter)) letter = letter.normalize('NFD').replace(/\p{M}/gu,'');
      if (/\p{M}/u.test(letter)) {
        if (ends.length) ends[ends.length-1] = offset + original.length;
        letter = '';
      } else if (/['’ʼ]/u.test(letter)) {
        letter = '';
      } else if (!/[\p{L}\p{N}]/u.test(letter)) {
        letter = !value || value.endsWith(' ') ? '' : ' ';
      }
      value += letter;
      for (let i=0; i<letter.length; i++) {
        starts.push(offset);
        ends.push(offset+original.length);
      }
      offset += original.length;
    }
    value = value.trimEnd();
    const words = [...value.matchAll(/\S+/g)].map(m=>({value:m[0],start:m.index}));
    return {text,kind,value,starts,ends,words};
  }
  function compact(value) {
    return value.replace(/[авсекмнортух]/g,letter=>lookalikes[letter]).replaceAll(' ','');
  }
  function prototypeFields(text, scope) {
    const brandStart = text.lastIndexOf('\n') + 1;
    const [brand, title] = text.slice(brandStart).split(' — ');
    if (!title) return scope ? [] : [field(text,'prototype')];
    const brandEnd = brandStart + brand.length;
    const titleStart = brandEnd + 3;
    const noteStart = text.search(/ \((?:по данным|по отзыву|источники|сравнение)/iu);
    const titleEnd = noteStart < 0 ? text.length : noteStart;
    const literal = scope === 'brand' ? field(text,'prototype',brandStart,brandEnd)
      : scope === 'name' ? field(text,'prototype',titleStart,titleEnd) : field(text,'prototype');
    const normalize = name=>field(name,'reading').value;
    const brands = scope === 'name' ? [] : (brandReadings[brand] || []).map(normalize);
    const titles = scope === 'brand' ? [] : (perfumeReadings[title] || []).map(normalize);
    if (!brands.length && !titles.length) return [literal];
    const aliases = new Map();
    const starts = [], ends = [];
    // Each reading points back to the corresponding part of the actual
    // heading, even when the Russian spelling has a different length.
    function add(value, brandLength) {
      if (aliases.has(value)) return;
      if (aliases.size) {
        starts.push(brandStart);
        ends.push(titleEnd);
      }
      aliases.set(value,starts.length);
      for (let i=0; i<value.length; i++) {
        starts.push(i<brandLength ? brandStart : titleStart);
        ends.push(i<brandLength ? brandEnd : titleEnd);
      }
    }
    for (const name of brands) {
      add(name,name.length);
      const joined = name.replaceAll(' ','');
      add(joined,joined.length);
    }
    for (const name of titles) {
      add(name,0);
      add(name.replaceAll(' ',''),0);
    }
    for (const brand of brands) {
      const joined = brand.replaceAll(' ','');
      for (const title of titles) add(joined+title.replaceAll(' ',''),joined.length);
    }
    const value = [...aliases.keys()].join(' ');
    const words = [...value.matchAll(/\S+/g)].map(m=>({value:m[0],start:m.index}));
    return [literal,{text,kind:'reading',value,starts,ends,words,aliases,comparison:brandStart>0}];
  }
  function index(row, names) {
    const code = [field(row.code,'code')];
    if (row.alias) code.push(field(row.alias,'alias'));
    const ownNames = names.map(value=>field(value,'name'));
    const association = row.images.map(value=>field(value,'association'));
    const accord = (row.profile?.accords || []).slice(0,mainAccordCount).map(a=>field(a.name,'accord'));
    const prototype = row.match ? prototypeFields(row.match) : [];
    const all = [...code,...ownNames,...prototype,...association,...accord];
    if (row.title && !names.includes(row.title)) all.push(field(row.title,'rawTitle'));
    const brand = row.match ? prototypeFields(row.match,'brand') : [];
    const name = row.match ? ownNames.concat(prototypeFields(row.match,'name')) : ownNames;
    return {all,code,name,brand,association,accord};
  }
  // Recognize a qualifier only as a separate word at either edge of a
  // non-empty query. "акк" is enough; "аква" and "аккордеон" remain literal.
  const scopes = [
    {key:'accord',label:'Аккорды',forms:['аккорды','аккордам','аккордах','аккорде','аккорду','аккордов']},
    {key:'association',label:'Ассоциации',forms:['ассоциации','ассоциация','ассоциациям','ассоциациях','ассоциацию']},
    {key:'code',label:'Артикул',forms:['артикул','артикулы','артикулу','артикула','артикуле','код']},
    {key:'brand',label:'Бренд',forms:['бренд','бренда','бренду','бренды','бренде']},
    {key:'name',label:'Название',forms:['название','названия','названию','названии']}
  ];
  function qualifier(tokens) {
    if (tokens.length < 2) return null;
    const preposition = word => word === 'в' || word === 'по';
    const first = preposition(tokens[0]) ? 1 : 0;
    const last = tokens.length-1;
    for (const pos of [first,last]) {
      const word = tokens[pos];
      if (word.length < 3 && word !== 'ак') continue;
      const scope = scopes.find(s=>s.forms.some(form=>form.startsWith(word)));
      if (!scope) continue;
      const rest = pos === first ? tokens.slice(pos+1)
        : tokens.slice(0,preposition(tokens[pos-1]) ? pos-1 : pos);
      // “Вишнёвый код” is a real product name. Treat the short “код” and
      // “арт” as filters only alongside a plausible SKU or its prefix.
      if (word === 'код' || word === 'арт') {
        const code = compact(rest.join(' '));
        if (!/^(?:bm)?(?:[a-zа-я]|sp|kids|vit)?\d*[mwu]?$/u.test(code)) continue;
      }
      if (rest.length) return {scope,tokens:rest};
    }
    return null;
  }
  function request(raw) {
    const words = field(raw,'query').value.split(' ').filter(Boolean);
    const filter = qualifier(words);
    const tokens = filter?.tokens || words;
    const value = tokens.join(' ');
    return {value,tokens,code:compact(value),scope:filter?.scope.key || '',scopeLabel:filter?.scope.label || '',
      reading:/[а-я]{2}/u.test(value) ? value.replaceAll(' ','') : ''};
  }
  // Optimal string alignment distance includes an adjacent letter swap.
  function distance(a,b,max) {
    if (Math.abs(a.length-b.length)>max) return max+1;
    let previous = Array.from({length:b.length+1},(_,i)=>i);
    let earlier = previous;
    for (let i=1;i<=a.length;i++) {
      const current = [i];
      for (let j=1;j<=b.length;j++) {
        let d = Math.min(previous[j]+1,current[j-1]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
        if (i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) d=Math.min(d,earlier[j-2]+1);
        current.push(d);
      }
      earlier=previous;
      previous=current;
    }
    return previous[b.length];
  }
  function hit(hits,f,start,end) {
    if (!hits.has(f.text)) hits.set(f.text,[]);
    hits.get(f.text).push([f.starts[start],f.ends[end-1]]);
  }
  function fuzzyMatch(f,tokens) {
    if (f.kind==='prototype' && f.value.startsWith('авторск')) return null;
    // Keep editorial qualifications searchable literally. Only the perfume
    // and brand portion can supply a corrected spelling.
    const noteStart=f.kind==='prototype'
      ? f.text.search(/\((?:по данным|по отзыву|источники|сравнение)/iu) : -1;
    const eligibleValue=noteStart<0 ? f.value : f.value.slice(0,f.starts.findIndex(n=>n>=noteStart));
    const eligible=f.words.filter(w=>w.start<eligibleValue.length);
    const matches=[];
    let cost=0;
    for (const token of tokens) {
      const i=eligibleValue.indexOf(token);
      if (i>=0) { matches.push([i,i+token.length]); continue; }
      if (!/^\p{L}{4,}$/u.test(token)) return null;
      const limit=token.length>=8 ? 2 : 1;
      let best, bestCost=limit+1;
      for (const word of eligible) {
        if (word.value.length<4 || !/^\p{L}+$/u.test(word.value)) continue;
        const d=distance(token,word.value,limit);
        if (d<bestCost) {best=word;bestCost=d;}
      }
      if (!best) return null;
      cost+=bestCost;
      matches.push([best.start,best.start+best.value.length]);
    }
    return {cost,matches};
  }
  function match(indexed,q) {
    if (!q.value) return {rank:0,hits:null};
    const fields = indexed[q.scope || 'all'];
    const hits=new Map(), found=new Set();
    let rank=5;
    let codeHit=false;
    const codeHits=new Map();
    for (const f of fields) {
      if (f.kind==='reading') {
        if (!q.reading) continue;
        // Prefer a complete spoken phrase over incidental syllables in the
        // other half of the heading (e.g. "джо" also occurs in "Джорджо").
        const start=f.aliases.get(q.reading) ?? f.value.indexOf(q.reading);
        if (start>=0) {
          const prefix=f.words.some(w=>w.start===start);
          const readingRank=f.aliases.has(q.reading) ? 3 : prefix ? 4 : 5;
          // A seller's comparison in an author's collection is secondary.
          rank=Math.min(rank,readingRank+Number(f.comparison));
          hit(hits,f,start,start+q.reading.length);
          for (const token of q.tokens) found.add(token);
          continue;
        }
      }
      if (f.kind==='code' || f.kind==='alias') {
        const code=compact(f.value);
        if (code.startsWith(q.code)) {
          codeHit=true;
          const normalized=code===q.code;
          const base=/^(.+\d)[mwu]$/.exec(code)?.[1];
          rank=Math.min(rank,normalized ? 0 : base===q.code ? 1 : 2);
          // Compact code keys omit spaces, unlike their labels.
          let end=0;
          while (end<f.value.length && compact(f.value.slice(0,end)).length<q.code.length) end++;
          hit(codeHits,f,0,end);
        }
      }
      for (const token of q.tokens) {
        let at=f.value.indexOf(token);
        if (at<0) continue;
        found.add(token);
        do {
          hit(hits,f,at,at+token.length);
          at=f.value.indexOf(token,at+token.length);
        } while (at>=0);
      }
      if (f.value===q.value) rank=Math.min(rank,3);
      else if (f.value.startsWith(q.value)) rank=Math.min(rank,4);
    }
    if (codeHit) return {rank,hits:codeHits};
    // A query shaped like an article must not match by combining stray
    // letters and numbers from unrelated fields.
    if (/^(?:bm)?(?:[a-zа-я]|sp|kids|vit)\d+[a-zа-я]?$/u.test(q.code)) return null;
    if (q.tokens.every(t=>found.has(t))) return {rank,hits};
    let best=null;
    for (const f of fields) {
      if (f.kind!=='name' && f.kind!=='prototype' && !(f.kind==='reading' && q.reading)) continue;
      const candidate=fuzzyMatch(f,q.tokens);
      if (candidate && (!best || candidate.cost<best.cost)) best={...candidate,f};
    }
    if (!best) return null;
    const fuzzyHits=new Map();
    for (const [start,end] of best.matches) hit(fuzzyHits,best.f,start,end);
    return {rank:6+best.cost,hits:fuzzyHits};
  }
  function paint(node,text,hits) {
    const ranges=hits?.get(text);
    if (!ranges?.length) {node.append(text);return;}
    const merged=[];
    for (const [start,end] of ranges.slice().sort((a,b)=>a[0]-b[0])) {
      const last=merged.at(-1);
      if (last && start<=last[1]) last[1]=Math.max(last[1],end);
      else merged.push([start,end]);
    }
    let previous=0;
    for (const [start,end] of merged) {
      node.append(text.slice(previous,start));
      const mark=document.createElement('mark');
      mark.textContent=text.slice(start,end);
      node.append(mark);
      previous=end;
    }
    node.append(text.slice(previous));
  }
  return {index,request,match,paint,mainAccordCount,brandReadings,distance};
})();
