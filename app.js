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
function fold(value) {
  return value.toLocaleLowerCase('ru').replaceAll('ё', 'е')
    .replace(/\p{Script=Latin}/gu, letter => letter.normalize('NFD').replace(/\p{M}/gu,''))
    .replace(/['’ʼ]/g,'').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function compactCode(value) {
  const similar = {а:'a',в:'b',с:'c',е:'e',к:'k',м:'m',н:'h',о:'o',р:'p',т:'t',у:'y',х:'x'};
  return fold(value).replace(/[авсекмнортух]/g, letter => similar[letter]).replaceAll(' ', '');
}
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
function accordList(accords) {
  const list = element('ul','accords');
  for (const {name,width} of accords) {
    const row = element('li','accord');
    const track = element('div','track');
    const fill = element('div','bar');
    fill.style.width = width + '%';
    track.setAttribute('role','img');
    track.setAttribute('aria-label','Относительная ширина полосы ' + Math.round(width) + ' из 100');
    track.append(fill);
    row.append(element('span','',name),track);
    list.append(row);
  }
  return list;
}
function profileCard(r) {
  const p = r.profile;
  if (!p || !p.url) return null;
  const accords = (p.accords || []).filter(a=>a.name && Number.isFinite(a.width) && a.width>=0 && a.width<=100);
  const seen = new Set([r.code]);
  const related = [];
  for (const code of p.similarCodes || []) {
    const target = byCode.get(code);
    if (!target || seen.has(code)) continue;
    seen.add(code);
    related.push(target);
    if (related.length === 3) break;
  }
  const panel = element('section','profile');
  const head = element('div','profile-head');
  head.append(element('h3','',accords.length ? 'Основные аккорды оригинала' : 'Профиль оригинала'),link('Fragrantica',p.url,'source'));
  panel.append(head);
  if (accords.length) panel.append(accordList(accords.slice(0,3)));
  if (accords.length>3) {
    const more = element('details','more');
    more.append(element('summary','','Все аккорды (' + accords.length + ')'),accordList(accords.slice(3)));
    const terms = fold(query.value).split(' ').filter(Boolean);
    more.open = accords.slice(3).some(a=>terms.some(t=>fold(a.name).includes(t)));
    panel.append(more);
  }
  if (related.length) {
    const group = element('div','related');
    group.append(element('h3','','Похожие в каталоге'));
    const list = element('div','related-list');
    for (const target of related) {
      const jump = element('button','jump',target.code + ' · ' + target.displayNames[0]);
      jump.type = 'button';
      jump.dataset.to = target.code;
      jump.addEventListener('click',()=>openCard(target,r.code));
      list.append(jump);
    }
    group.append(list);
    panel.append(group);
  }
  return panel;
}
function detailMode(on) {
  search.hidden = on;
  back.hidden = !on;
  empty.hidden = true;
}
function openCard(target, from) {
  if (!activeCode) {
    savedScroll = window.scrollY;
    returnFocus = {from,to:target.code};
    history.pushState({catalogDetail:true},'');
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
  render();
  const original = [...cards.children].find(el=>el.dataset.code===returnFocus?.from);
  const jump = original && [...original.querySelectorAll('.jump')].find(el=>el.dataset.to===returnFocus.to);
  if (jump) jump.focus({preventScroll:true});
  window.scrollTo(0,savedScroll);
}
back.addEventListener('click',()=>history.state?.catalogDetail ? history.back() : restoreResults());
window.addEventListener('popstate',restoreResults);
function card(r) {
  const box = element('article', 'card');
  box.dataset.code = r.code;
  const top = element('div', 'top');
  const product = link(r.code, r.product, 'code');
  product.setAttribute('aria-label', r.code + ' — карточка магазина');
  const titleGroup = element('div','title-group');
  titleGroup.append(element('h2','name', r.displayNames[0]));
  if (r.displayNames.length>1) titleGroup.append(element('p','alternate',r.displayNames.slice(1).join(' / ')));
  top.append(product, titleGroup);
  const notes = element('p','notes');
  r.images.forEach((v,i) => {
    if (i) notes.append(element('span','sep','·'));
    notes.append(document.createTextNode(v));
  });
  const ref = element('p','ref', r.match.startsWith('Авторск') ? '' : 'По мотивам · ');
  ref.append(r.source ? link(r.match, r.source) : document.createTextNode(r.match || 'Не указано'));
  box.append(top,notes,ref);
  r.extra.forEach(url => {
    const extra = element('p','extra');
    extra.append(link('Дополнительный источник',url));
    box.append(extra);
  });
  const profile = profileCard(r);
  if (profile) box.append(profile);
  return box;
}
function render() {
  const term = fold(query.value);
  const tokens = term.split(' ').filter(Boolean);
  const code = compactCode(query.value);
  const results = [];
  for (const r of catalog) {
    const exact = code && (r.key === code || r.aliasKey === code);
    const prefix = code && (r.key.startsWith(code) || (r.aliasKey && r.aliasKey.startsWith(code)));
    if (!term || prefix || tokens.every(t => r.index.includes(t))) results.push({r, rank:exact?0:prefix?1:2});
  }
  results.sort((a,b)=>a.rank-b.rank);
  cards.replaceChildren(...results.map(({r})=>card(r)));
  clear.hidden = !query.value;
  counter.textContent = term ? 'Найдено ' + results.length + ' из ' + catalog.length : 'Ароматов в каталоге · ' + catalog.length;
  empty.hidden = results.length !== 0;
}
query.addEventListener('input', () => { render(); window.scrollTo(0,0); });
query.addEventListener('keydown', event => { if (event.key === 'Enter') query.blur(); });
clear.addEventListener('click', () => { query.value=''; render(); query.focus(); window.scrollTo(0,0); });
async function load() {
  try {
    const response = await fetch('./catalog.json?v=2');
    if (!response.ok) throw Error('catalog');
    const rows = await response.json();
    catalog = rows.map(r => {
      const displayNames = catalogNames(r);
      const words = [r.code,r.alias,r.title,...displayNames,...r.images,r.match,...(r.profile?.accords || []).map(a=>a.name)];
      return {...r,displayNames,key:compactCode(r.code),aliasKey:compactCode(r.alias || ''),index:fold(words.join(' '))};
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
