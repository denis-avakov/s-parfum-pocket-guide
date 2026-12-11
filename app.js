'use strict';
const query = document.querySelector('#query');
const clear = document.querySelector('.clear');
const counter = document.querySelector('#count');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
let catalog = [];
function fold(value) {
  return value.toLocaleLowerCase('ru').replaceAll('ё', 'е').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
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
function card(r) {
  const box = element('article', 'card');
  const top = element('div', 'top');
  const product = link(r.code, r.product, 'code');
  product.setAttribute('aria-label', r.code + ' — карточка магазина');
  top.append(product, element('h2','name', r.title.split(' / ')[0]));
  const notes = element('p','notes');
  r.images.forEach((v,i) => {
    if (i) notes.append(element('span','sep','·'));
    notes.append(document.createTextNode(v));
  });
  const ref = element('p','ref', 'По мотивам · ');
  ref.append(r.source ? link(r.match, r.source) : document.createTextNode(r.match || 'Не указано'));
  box.append(top,notes,ref);
  r.extra.forEach(url => {
    const extra = element('p','extra');
    extra.append(link('Дополнительный источник',url));
    box.append(extra);
  });
  return box;
}
function render() {
  const term = fold(query.value);
  const tokens = term.split(' ').filter(Boolean);
  const code = compactCode(query.value);
  const results = [];
  for (const r of catalog) {
    const exact = code && r.key === code;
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
    const response = await fetch('./catalog.json');
    if (!response.ok) throw Error('catalog');
    const rows = await response.json();
    catalog = rows.map(r => ({...r,key:compactCode(r.code),aliasKey:compactCode(r.alias),
      index:fold([r.code,r.alias,r.title,...r.images,r.match].join(' '))}));
    render();
  } catch {
    counter.textContent = 'Каталог не загрузился. ';
    const retry = element('button','','Повторить');
    retry.addEventListener('click',load);
    counter.append(retry);
  }
}
load();
