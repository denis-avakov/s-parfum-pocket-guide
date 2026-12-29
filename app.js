'use strict';
const query = document.querySelector('#query');
const clear = document.querySelector('.clear');
const counter = document.querySelector('#count');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const back = document.querySelector('.back');
const search = document.querySelector('.search');
const favoriteFilter = document.querySelector('#favorites');
const favoriteCount = document.querySelector('#favorite-count');
const heart = document.querySelector('#heart').content;
const storageNote = document.querySelector('#storage-note');
const favoritePrefix = 's-parfum:favorite:';
const favorites = new Set();
let onlyFavorites = false;
let catalog = [];
let notesByCode = {};
let byCode = new Map();
let activeCode = '';
let savedScroll = 0;
let returnFocus;
let resultCards;
function element(tag, className, value) {
  const el = document.createElement(tag);
  el.className = className;
  if (value) el.textContent = value;
  return el;
}
function link(text, url, className='') {
  const anchor = element('a', className, text);
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}
function catalogNames(r) {
  const clean = s => s.replace(/^(?:парфюмерная вода(?:\s+vittorio)?|детский парфюм|духи)\s+/iu,'')
    .replace(/^[\s"«“”]+|[\s"»“”]+$/g,'').trim();
  const titles = [r.title,...(r.names || [])].filter(Boolean).flatMap(s=>s.split(/\s+\/\s+/)).map(clean);
  const unique = [...new Set(titles.filter(Boolean))];
  const russian = unique.find(s=>/[а-яё]/i.test(s));
  return russian ? [russian,...unique.filter(s=>s!==russian)] : unique;
}
function accordList(accords,hits) {
  const list = element('ul','accords');
  for (const {name,width} of accords) {
    const row = element('li','accord');
    const track = element('div','track');
    const fill = element('div','bar');
    fill.style.width = width + '%';
    track.setAttribute('role','img');
    track.setAttribute('aria-label','Относительная ширина полосы ' + Math.round(width) + ' из 100');
    track.append(fill);
    const label=element('span','');
    perfumeSearch.paint(label,name,hits);
    row.append(label,track);
    list.append(row);
  }
  return list;
}
function fragranceId(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !['fragrantica.ru','www.fragrantica.ru'].includes(parsed.hostname)) return '';
    return parsed.pathname.match(/^\/perfume\/.+-(\d+)\.html$/i)?.[1] || '';
  } catch {
    return '';
  }
}
function recommendations(r) {
  const p = r.profile;
  const items = p.recommendations ?? (p.similarCodes || []).map(code=>{
    const target = byCode.get(code);
    return {code, url:target?.profile?.url, name:target?.match || target?.displayNames[0]};
  });
  const internal = element('ul','related-list');
  const external = element('ul','related-list');
  const seenIds = new Set([fragranceId(p.url)]);
  const seenCodes = new Set([r.code]);
  const ordered = [...items].sort((a,b)=>Number(byCode.has(b.code))-Number(byCode.has(a.code)));
  for (const item of ordered) {
    const target = byCode.get(item.code);
    const id = fragranceId(item.url || target?.profile?.url);
    if ((!target && (!item.name || !id)) || (id && seenIds.has(id)) || (target && seenCodes.has(target.code))) continue;
    if (id) seenIds.add(id);
    const entry = element('li','');
    if (target) {
      seenCodes.add(target.code);
      const button = element('button','jump');
      button.type = 'button';
      button.dataset.to = target.code;
      button.append(element('span','jump-title',target.code + ' · ' + target.heading));
      button.addEventListener('click',()=>openCard(target,button));
      entry.append(button);
      internal.append(entry);
    } else {
      const anchor = link('',item.url,'jump');
      const label = [item.brand,item.name].filter(Boolean).join(' · ');
      anchor.append(element('span','jump-title',label),element('span','jump-destination','Открыть на Fragrantica ↗'));
      entry.append(anchor);
      external.append(entry);
    }
    if (internal.childElementCount + external.childElementCount === 3) break;
  }
  if (!internal.childElementCount && !external.childElementCount) return null;
  const section = element('section','related');
  if (internal.childElementCount) section.append(element('h3','','Похожие ароматы'),internal);
  if (external.childElementCount) {
    const details = element('details','related-external');
    details.append(element('summary','',internal.childElementCount ? 'Другие похожие' : 'Похожие на Fragrantica'),external);
    section.append(details);
  }
  return section;
}
function profileCard(r,hits) {
  const p = r.profile;
  if (!p || !p.url) return null;
  const accords = (p.accords || []).filter(a=>a.name && Number.isFinite(a.width) && a.width>=0 && a.width<=100);
  const panel = element('section','profile');
  const head = element('div','profile-head');
  head.append(element('h3','',accords.length ? 'Аккорды оригинала' : 'Профиль оригинала'),link('Fragrantica',p.url,'source'));
  panel.append(head);
  const limit = perfumeSearch.mainAccordCount;
  if (accords.length) panel.append(accordList(accords.slice(0,limit),hits));
  if (accords.length>limit) {
    const more = element('details','more');
    more.append(element('summary','','Все аккорды (' + accords.length + ')'),accordList(accords.slice(limit)));
    panel.append(more);
  }
  const related = recommendations(r);
  if (related) panel.append(related);
  return panel;
}
function detailMode(on) {
  search.hidden = on;
  discover.hidden = on || !showingOriginals;
  back.hidden = !on;
  empty.hidden = true;
}
function openCard(target, trigger, fromHistory = false) {
  if (!activeCode) {
    savedScroll = window.scrollY;
    if (trigger) returnFocus = trigger;
    resultCards = document.createDocumentFragment();
    while (cards.firstChild) resultCards.append(cards.firstChild);
    if (!fromHistory) history.pushState({catalogDetail:target.code},'');
  } else if (!fromHistory) {
    history.replaceState({catalogDetail:target.code},'');
  }
  activeCode = target.code;
  detailMode(true);
  cards.replaceChildren(card(target));
  const title = cards.querySelector('h2');
  title.tabIndex = -1;
  title.focus({preventScroll:true});
  window.scrollTo(0,0);
}
function restoreResults() {
  if (!activeCode) return;
  activeCode = '';
  detailMode(false);
  cards.replaceChildren(resultCards);
  resultCards = null;
  syncFavorites();
  (returnFocus?.isConnected ? returnFocus : favoriteFilter).focus({preventScroll:true});
  window.scrollTo(0,savedScroll);
}
back.addEventListener('click',()=>history.state?.catalogDetail ? history.back() : restoreResults());
window.addEventListener('popstate',event=>{
  const target = byCode.get(event.state?.catalogDetail);
  if (target) openCard(target,null,true);
  else restoreResults();
});
function readFavorites() {
  try {
    const saved = catalog.filter(row=>localStorage.getItem(favoritePrefix + row.code)==='1');
    favorites.clear();
    for (const row of saved) favorites.add(row.code);
  } catch {
    storageNote.hidden = false;
  }
}
function setHeart(button,code) {
  const saved = favorites.has(code);
  button.setAttribute('aria-pressed',String(saved));
  button.setAttribute('aria-label',(saved ? 'Убрать из избранного' : 'Добавить в избранное') + ' · ' + code);
}
function syncFavorites() {
  comparison.sync();
  favoriteCount.textContent = favorites.size;
  if (onlyFavorites && !activeCode) {
    const term = perfumeSearch.request(query.value);
    const results = matchingRows(term);
    const previous = new Map([...cards.children].map(box=>[box.dataset.code,box]));
    cards.replaceChildren(...results.map(({r,hits})=>previous.get(r.code) || card(r,hits)));
    describeResults(term,results.length);
  }
  for (const box of cards.children) setHeart(box.querySelector('.favorite'),box.dataset.code);
}
function favoriteButton(code) {
  const button = element('button','favorite');
  button.type = 'button';
  button.append(heart.cloneNode(true));
  setHeart(button,code);
  button.addEventListener('click',()=>{
    const removing = favorites.has(code);
    if (removing) favorites.delete(code);
    else favorites.add(code);
    try {
      if (removing) localStorage.removeItem(favoritePrefix + code);
      else localStorage.setItem(favoritePrefix + code,'1');
    } catch {
      storageNote.hidden = false;
    }
    favoriteCount.textContent = favorites.size;
    setHeart(button,code);
    if (onlyFavorites && !activeCode) {
      const current = button.closest('.card');
      const next = current.nextElementSibling || current.previousElementSibling;
      current.remove();
      describeResults(perfumeSearch.request(query.value),cards.childElementCount);
      (next?.querySelector('.favorite') || favoriteFilter).focus({preventScroll:true});
    }
  });
  return button;
}
window.addEventListener('storage',event=>{
  if (event.key===null || event.key.startsWith(favoritePrefix)) {
    readFavorites();
    syncFavorites();
  }
});
favoriteFilter.prepend(heart.cloneNode(true));
favoriteFilter.addEventListener('click',()=>{
  onlyFavorites = !onlyFavorites;
  favoriteFilter.setAttribute('aria-pressed',String(onlyFavorites));
  render();
  window.scrollTo(0,0);
});
function card(r,hits) {
  const box = element('article', 'card');
  box.dataset.code = r.code;
  const top = element('div', 'top');
  const product = link('', r.product, 'code');
  perfumeSearch.paint(product,r.code,hits);
  product.setAttribute('aria-label', r.code + ' — карточка магазина');
  const titleGroup = element('div','title-group');
  const name = element('h2','name');
  const source = r.source ? link('',r.source) : document.createDocumentFragment();
  if (r.profile && r.match) {
    const split = r.heading.indexOf(' — ');
    if (split>0) {
      // Match ranges refer to the full title. Keep their offsets when
      // showing the house and perfume on separate lines.
      const part = (node,start,end) => {
        const text = r.heading.slice(start,end);
        const ranges = hits?.get(r.heading)?.filter(([a,b])=>b>start && a<end)
          .map(([a,b])=>[Math.max(a,start)-start,Math.min(b,end)-start]);
        perfumeSearch.paint(node,text,ranges && new Map([[text,ranges]]));
      };
      const house = element('span','house');
      part(house,0,split);
      source.append(house);
      part(source,split+3,r.heading.length);
    } else perfumeSearch.paint(source,r.heading,hits);
    name.append(source);
  } else {
    perfumeSearch.paint(name,r.heading,hits);
  }
  titleGroup.append(name);
  if (r.alias && hits?.has(r.alias) && !hits.has(r.code)) {
    const alias=element('p','alternate');
    perfumeSearch.paint(alias,r.alias,hits);
    titleGroup.append(alias);
  }
  if (hits && !hits.has(r.heading)) {
    const matchedName = r.displayNames.find(value=>hits.has(value)) || (hits.has(r.title) && r.title);
    if (matchedName) {
      const alternate = element('p','alternate','S Parfum · ');
      perfumeSearch.paint(alternate,matchedName,hits);
      titleGroup.append(alternate);
    }
  }
  top.append(product, titleGroup, favoriteButton(r.code));
  const notes = element('p','notes');
  r.images.forEach((v,i) => {
    if (i) notes.append(element('span','sep','·'));
    perfumeSearch.paint(notes,v,hits);
  });
  box.append(top,notes);
  const pyramid = perfumeFilters.noteSummary(r);
  if (pyramid) {
    const actions = element('div','note-actions');
    actions.append(pyramid,comparison.button(r.code));
    box.append(actions);
  }
  // Author descriptions and disputed comparisons belong with the notes.
  if (!r.profile && r.match) {
    const ref = element('p','ref');
    perfumeSearch.paint(source,r.match,hits);
    ref.append(source);
    box.append(ref);
  }
  r.extra.forEach(url => {
    const extra = element('p','extra');
    extra.append(link('Дополнительный источник',url));
    box.append(extra);
  });
  const profile = profileCard(r,hits);
  if (profile) box.append(profile);
  return box;
}
function matchingRows(term,skipFilters=false) {
  const results = [];
  for (const r of catalog) {
    if (onlyFavorites && !favorites.has(r.code)) continue;
    if (!skipFilters && !perfumeFilters.matches(r)) continue;
    const result=perfumeSearch.match(r.searchFields,term);
    if (result) results.push({r,...result});
  }
  return results.sort((a,b)=>a.rank-b.rank);
}
function describeResults(term,count) {
  const total = onlyFavorites ? favorites.size : catalog.length;
  const label = term.scopeLabel || (term.value ? 'Найдено' : onlyFavorites ? 'В избранном' : 'Все ароматы');
  const filtered = perfumeFilters.active();
  counter.textContent = (filtered && !term.value ? 'Найдено' : label) + ' · ' + (term.value || filtered ? count + ' из ' + total : total);
  empty.hidden = count!==0;
  if (onlyFavorites && !total) empty.textContent = 'Здесь появятся ароматы, которые вы отметите сердечком. Нажмите «Избранное», чтобы вернуться ко всем ароматам.';
  else if (onlyFavorites) empty.textContent = 'В избранном совпадений нет. Нажмите «Избранное», чтобы искать во всём каталоге.';
  else if (filtered) empty.textContent = 'Совпадений нет. Измените фильтры или сбросьте их.';
  else empty.textContent = 'Совпадений нет. Попробуйте часть артикула или одно слово.';
}
const catalogMode = document.querySelector('#catalog-mode');
const similarMode = document.querySelector('#similar-mode');
const discover = document.querySelector('#discover');
const goldOnly = document.querySelector('#gold-only');
goldOnly.addEventListener('change',()=>{ mode='similar'; render(); });
const discoveryStatus = document.querySelector('#discovery-status');
const originals = document.querySelector('#originals');
const suggestions = document.querySelector('#suggestions');
const catalogPlaceholder = query.placeholder;
let mode = 'auto';
let showingOriginals = false;
let requestNumber = 0;
let searchTimer;

const matchLabels = {
  vote: 'По голосам на Fragrantica',
  reverse: 'С этим ароматом сравнивали на Fragrantica',
  profile: 'По сходству аккордов и нот'
};
const genders = {w:'женский', m:'мужской', u:'унисекс'};

function manualSelection() {
  const manual = element('button','jump','Подобрать по нотам');
  manual.type='button';
  manual.addEventListener('click',()=>{
    query.value = '';
    changeMode('catalog');
    query.blur();
    document.getElementById('filters-open').click();
  });
  return manual;
}

function showSuggestions(original) {
  suggestions.replaceChildren();
  const matches = original.matches.filter(([code])=>byCode.has(code));
  if (!matches.length) {
    suggestions.append(element('p','no-match','Недостаточно данных для уверенного подбора. Проверьте версию или подберите аромат по знакомым нотам.'));
    suggestions.append(manualSelection());
    return;
  }
  const exact = matches[0][1] === 'exact';
  suggestions.append(element('h3','',exact ? 'В нашем каталоге' : 'Похожие в нашем каталоге'));
  for (const [code,reason] of matches) {
    const target = byCode.get(code);
    const button = element('button','jump');
    button.type = 'button';
    button.dataset.to = code;
    button.append(element('span','jump-title',code + ' · ' + target.heading));
    if (!exact) {
      const label = reason==='notes'
        ? 'Общие ноты · '+original.notes.filter(n=>notesByCode[code]?.includes(n)).join(', ')
        : matchLabels[reason];
      button.append(element('span','jump-destination',label));
    }
    button.addEventListener('click',()=>openCard(target,button));
    suggestions.append(button);
  }
}

function choice(original, selected) {
  const button = element('button','original-choice');
  button.type = 'button';
  button.dataset.id = original.id;
  button.setAttribute('aria-pressed',String(selected));
  const subtitle = [original.brand,original.year,genders[original.gender],original.article && 'арт. '+original.article,original.apple && !original.bySlug && 'Золотое Яблоко'].filter(Boolean).join(' · ');
  button.append(element('span','original-name',original.name),element('span','original-meta',subtitle));
  return button;
}

function showOriginals(items, term, limit, selectedId) {
  const selected = items.find(item=>item.id===selectedId) || items[0];
  originals.replaceChildren();
  suggestions.replaceChildren();
  if (!selected) {
    discoveryStatus.textContent = 'Оригинал не найден. Попробуйте указать бренд или часть названия.';
    if (goldOnly.checked) {
      const reset = element('button','jump','Искать во всей базе ароматов');
      reset.type='button';
      reset.addEventListener('click',()=>{goldOnly.checked=false; render();});
      suggestions.append(reset);
    }
    suggestions.append(manualSelection());
    return;
  }
  if (selected.bySlug) discoveryStatus.textContent = 'Возможное совпадение. Проверьте бренд и версию.';
  else if (selected.corrected) discoveryStatus.textContent = 'Похожее написание. Проверьте название и версию.';
  else discoveryStatus.textContent = mode==='auto' && !isShopProduct(query.value) ? 'В каталоге совпадений нет. Подбор по оригиналу' : 'Оригинал';
  recentSearch.found(selected,limit);
  const mainChoice = choice(selected,true);
  originals.append(mainChoice);
  showSuggestions(selected);
  if (items.length===1) {
    mainChoice.disabled = true;
    return;
  }
  const alternatives = element('details','alternatives');
  const summary = element('summary','','Выбрать другой аромат');
  const list = element('div','original-list');
  alternatives.append(summary,list);
  originals.append(alternatives);
  mainChoice.addEventListener('click',()=>{ alternatives.open = !alternatives.open; });
  for (const item of items.slice(0,limit)) {
    if (item===selected) continue;
    const option = choice(item,false);
    option.addEventListener('click',()=>{
      showOriginals(items,term,limit,item.id);
      originals.firstChild.focus({preventScroll:true});
      window.scrollTo(0,0);
    });
    list.append(option);
  }
  if (items.length>limit) {
    const more = element('button','load-more','Показать ещё');
    more.type = 'button';
    more.addEventListener('click',async()=>{
      more.disabled = true;
      const number = requestNumber;
      try {
        const next = await perfumeDiscovery.find(term.value,limit+21,term.scope,goldOnly.checked);
        if (number!==requestNumber || !more.isConnected) return;
        showOriginals(next,term,limit+20,selected.id);
        const details = originals.querySelector('details');
        if (details) details.open = true;
        originals.querySelectorAll('.original-list button')[limit-1]?.focus();
      } catch {
        more.textContent = 'Повторить загрузку';
        more.disabled = false;
      }
    });
    list.append(more);
  }
}

function searchOriginals(term,replay) {
  originals.replaceChildren();
  suggestions.replaceChildren();
  if (!term.value) {
    discoveryStatus.textContent = 'Введите название аромата, ссылку или артикул из «Золотого Яблока».';
    return;
  }
  const number = requestNumber;
  discoveryStatus.textContent = 'Ищем оригинал…';
  searchTimer = setTimeout(async()=>{
    try {
      const limit = replay?.limit || 8;
      const results = await perfumeDiscovery.find(term.value,limit+1,term.scope,goldOnly.checked);
      if (number===requestNumber) showOriginals(results,term,limit,replay?.id);
    } catch {
      if (number!==requestNumber) return;
      discoveryStatus.textContent = 'Справочник не загрузился. ';
      const retry = element('button','','Повторить');
      retry.type = 'button';
      retry.addEventListener('click',render);
      discoveryStatus.append(retry);
    }
  },120);
}

function isShopProduct(value) {
  return /goldapple\.ru\/|^(?:арт(?:икул)?|код)?[\s.:№#]*\d{6,15}$/i.test(value.trim());
}

function changeMode(next) {
  const term = perfumeSearch.request(query.value);
  if (next==='similar' && !isShopProduct(query.value) && ['accord','association','code'].includes(term.scope)) query.value = '';
  if (next==='catalog') goldOnly.checked = false;
  mode = next;
  onlyFavorites = false;
  favoriteFilter.setAttribute('aria-pressed','false');
  render();
  window.scrollTo(0,0);
  if (!query.value) query.focus();
}
catalogMode.addEventListener('click',()=>changeMode('catalog'));
similarMode.addEventListener('click',()=>changeMode('similar'));

function render() {
  recentSearch.resetCandidate();
  const term = perfumeSearch.request(query.value);
  clearTimeout(searchTimer);
  requestNumber++;
  const results = mode==='similar' ? [] : matchingRows(term);
  const isProduct = isShopProduct(query.value);
  const auto = mode==='auto' && !onlyFavorites && !perfumeFilters.active() && (isProduct || ['','brand','name'].includes(term.scope)) &&
    !results.length && term.value.length>=3 &&
    !/^[a-zа-я]{1,2}\d+[mwu]?$/iu.test(term.code);
  showingOriginals = mode==='similar' || auto;
  similarMode.setAttribute('aria-pressed',String(showingOriginals));
  catalogMode.setAttribute('aria-pressed',String(!showingOriginals));
  discover.hidden = !showingOriginals;
  counter.parentElement.hidden = showingOriginals;
  document.getElementById('filters-open').hidden = showingOriginals;
  query.placeholder = showingOriginals ? (goldOnly.checked ? 'Название, артикул или ссылка' : 'Бренд или название оригинала') : catalogPlaceholder;
  clear.hidden = !query.value;
  if (showingOriginals) {
    cards.replaceChildren();
    empty.hidden = true;
    // The full reference can contain words that double as local selectors.
    const raw = query.value.trim();
    searchOriginals(!isProduct && ['','brand','name'].includes(term.scope) ? term : {value:raw,scope:''},recentSearch.takeReplay());
    return;
  }
  cards.replaceChildren(...results.map(({r,hits})=>card(r,hits)));
  describeResults(term,results.length);
  if (results.length && term.value) recentSearch.found();
}
query.addEventListener('input', () => {
  if (mode==='catalog') mode = 'auto';
  render();
  window.scrollTo(0,0);
});
query.addEventListener('keydown', event => { if (event.key === 'Enter') query.blur(); });
clear.addEventListener('click', () => { query.value=''; render(); query.focus(); window.scrollTo(0,0); });
async function load() {
  try {
    const [response,notes] = await Promise.all([
      fetch('./catalog.json?v=17'),
      fetch('./notes.json?v=17').then(r=>r.ok ? r.json() : {}).catch(()=>({}))
    ]);
    if (!response.ok) throw Error('catalog');
    const rows = await response.json();
    catalog = rows.map(r => {
      const displayNames = catalogNames(r);
      const heading = r.profile && r.match ? r.match : displayNames[0];
      return {...r,displayNames,heading,searchFields:perfumeSearch.index(r,displayNames)};
    });
    byCode = new Map(catalog.map(r=>[r.code,r]));
    notesByCode = notes;
    perfumeFilters.init({catalog, notes,
      baseRows:()=>matchingRows(perfumeSearch.request(query.value),true).map(x=>x.r),
      onChange:render
    });
    readFavorites();
    favoriteCount.textContent = favorites.size;
    favoriteFilter.disabled = false;
    document.getElementById('recent-open').disabled = false;
    render();
  } catch {
    counter.textContent = 'Каталог не загрузился. ';
    const retry = element('button','','Повторить');
    retry.addEventListener('click',load);
    counter.append(retry);
  }
}
load();
