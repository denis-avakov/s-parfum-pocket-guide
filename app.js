'use strict';
const query = document.querySelector('#query');
const clear = document.querySelector('.clear');
const counter = document.querySelector('#count');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const back = document.querySelector('.back');
const search = document.querySelector('.search');
let catalog = [];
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
  section.append(element('h3','','Похожие ароматы'));
  if (internal.childElementCount) section.append(internal);
  if (external.childElementCount) {
    const details = element('details','related-external');
    details.append(element('summary','','Другие похожие'),external);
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
  head.append(element('h3','',accords.length ? 'Основные аккорды оригинала' : 'Профиль оригинала'),link('Fragrantica',p.url,'source'));
  panel.append(head);
  if (accords.length) panel.append(accordList(accords.slice(0,3),hits));
  if (accords.length>3) {
    const more = element('details','more');
    more.append(element('summary','','Все аккорды (' + accords.length + ')'),accordList(accords.slice(3),hits));
    more.open = accords.slice(3).some(a=>hits?.has(a.name));
    panel.append(more);
  }
  const related = recommendations(r);
  if (related) panel.append(related);
  return panel;
}
function detailMode(on) {
  search.hidden = on;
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
  returnFocus?.focus({preventScroll:true});
  window.scrollTo(0,savedScroll);
}
back.addEventListener('click',()=>history.state?.catalogDetail ? history.back() : restoreResults());
window.addEventListener('popstate',event=>{
  const target = byCode.get(event.state?.catalogDetail);
  if (target) openCard(target,null,true);
  else restoreResults();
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
    perfumeSearch.paint(source,r.heading,hits);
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
  top.append(product, titleGroup);
  const notes = element('p','notes');
  r.images.forEach((v,i) => {
    if (i) notes.append(element('span','sep','·'));
    perfumeSearch.paint(notes,v,hits);
  });
  box.append(top,notes);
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
function render() {
  const term = perfumeSearch.request(query.value);
  const results = [];
  for (const r of catalog) {
    const result=perfumeSearch.match(r.searchFields,term);
    if (result) results.push({r,...result});
  }
  results.sort((a,b)=>a.rank-b.rank);
  cards.replaceChildren(...results.map(({r,hits})=>card(r,hits)));
  clear.hidden = !query.value;
  counter.textContent = term.value ? 'Найдено ' + results.length + ' из ' + catalog.length : 'Ароматов в каталоге · ' + catalog.length;
  empty.hidden = results.length !== 0;
}
query.addEventListener('input', () => { render(); window.scrollTo(0,0); });
query.addEventListener('keydown', event => { if (event.key === 'Enter') query.blur(); });
clear.addEventListener('click', () => { query.value=''; render(); query.focus(); window.scrollTo(0,0); });
async function load() {
  try {
    const response = await fetch('./catalog.json?v=3');
    if (!response.ok) throw Error('catalog');
    const rows = await response.json();
    catalog = rows.map(r => {
      const displayNames = catalogNames(r);
      const heading = r.profile && r.match ? r.match : displayNames[0];
      return {...r,displayNames,heading,searchFields:perfumeSearch.index(r,displayNames)};
    });
    byCode = new Map(catalog.map(r=>[r.code,r]));
    render();
  } catch {
    counter.textContent = 'Каталог не загрузился. ';
    const retry = element('button','','Повторить');
    retry.addEventListener('click',load);
    counter.append(retry);
  }
}
load();
