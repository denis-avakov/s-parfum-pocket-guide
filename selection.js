'use strict';

function openSheet(dialog) {
  dialog.showModal();
  dialog.querySelector('.sheet-scroll').scrollTop = 0;
}
for (const dialog of document.querySelectorAll('dialog.sheet')) {
  dialog.querySelector('.dismiss').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{ if (event.target===dialog) dialog.close(); });
}

const comparison = (() => {
  const tray = document.getElementById('compare-tray');
  const chips = document.getElementById('compare-selection');
  const open = document.getElementById('compare-open');
  const tip = document.getElementById('compare-tip');
  const dialog = document.getElementById('compare-dialog');
  const content = document.getElementById('comparison');
  const selected = new Set();
  function focusCatalog() {
    (activeCode ? back : document.getElementById('recent-open')).focus({preventScroll:true});
  }

  function paint(btn) {
    const code = btn.dataset.compare;
    const pressed = selected.has(code);
    btn.hidden = selected.size===2 && !pressed;
    btn.setAttribute('aria-pressed',String(pressed));
    btn.setAttribute('aria-label',(pressed ? 'Убрать из сравнения ' : 'Сравнить ')+code);
    btn.textContent = pressed ? 'Выбрано' : 'Сравнить';
  }

  function button(code) {
    const btn = element('button','compare-add');
    btn.type = 'button';
    btn.dataset.compare = code;
    btn.addEventListener('click',()=>{
      if (selected.has(code)) selected.delete(code);
      else if (selected.size<2) selected.add(code);
      update();
      if (selected.size===2) show();
    });
    paint(btn);
    return btn;
  }

  function sync() {
    cards.querySelectorAll('[data-compare]').forEach(paint);
  }

  function update() {
    sync();
    // Keep the outgoing selection intact until the tray finishes fading out.
    tray.inert = tray.hidden = !selected.size;
    if (tray.hidden) return;
    open.hidden = selected.size!==2;
    tip.hidden = !open.hidden;
    chips.replaceChildren();
    for (const code of selected) {
      const chip = element('button','compare-chip',code);
      chip.setAttribute('aria-label','Убрать из сравнения '+code);
      chip.addEventListener('click',()=>{
        selected.delete(code);
        update();
        if (selected.size) chips.firstChild.focus({preventScroll:true});
        else focusCatalog();
      });
      chips.append(chip);
    }
  }

  function show() {
    const [a,b] = [...selected];
    const left = new Set(perfumeFilters.labels(a));
    const right = new Set(perfumeFilters.labels(b));
    const common = [...left].filter(note=>right.has(note));
    const pair = element('div','pair');
    const differences = element('div','pair differences');
    for (const [code,own,other] of [[a,left,right],[b,right,left]]) {
      const title = element('div','pair-title');
      title.append(element('strong','',code),element('p','',byCode.get(code).heading.replace(' — ',' · ')));
      pair.append(title);
      const unique = [...own].filter(note=>!other.has(note));
      const column = element('section','');
      column.append(element('h3','','Только у '+code+' ('+unique.length+')'));
      if (unique.length) {
        const list = element('ul','');
        for (const note of unique) list.append(element('li','',note));
        column.append(list);
      } else column.append(element('p','','Все ноты общие'));
      differences.append(column);
    }
    const shared = element('section','shared');
    shared.append(element('h3','','Общие ноты ('+common.length+')'));
    if (common.length) {
      const notes = element('ul','');
      for (const note of common) notes.append(element('li','',note));
      shared.append(notes);
    } else shared.append(element('p','','Совпадений по нотам нет'));
    content.replaceChildren(pair,shared,differences);
    openSheet(dialog);
  }
  open.addEventListener('click',show);
  document.getElementById('compare-reset').addEventListener('click',()=>{
    dialog.close();
    selected.clear();
    update();
    if (tray.contains(document.activeElement) || document.activeElement===document.body) focusCatalog();
  });
  return {button,sync};
})();

const recentSearch = (() => {
  const key = 's-parfum:recent:v1';
  const input = document.getElementById('query');
  const dialog = document.getElementById('recent-dialog');
  const list = document.getElementById('recent-list');
  const reset = document.getElementById('recent-reset');
  const max = 12;
  let entries = [], candidate, replay, foundAt;
  try {
    entries = JSON.parse(localStorage.getItem(key) || '[]').filter(item=>
      typeof item?.text==='string' && Array.isArray(item.filter?.sex) && Array.isArray(item.filter.notes)
    ).slice(0,max);
  } catch { /* Session-only history if storage is unavailable. */ }

  function save() {
    try {
      if (entries.length) localStorage.setItem(key,JSON.stringify(entries));
      else localStorage.removeItem(key);
    } catch { /* Keep the in-memory list. */ }
  }
  function remember() {
    if (!candidate) return;
    const current = candidate;
    candidate = null;
    entries = entries.filter(item=>item.text.toLowerCase()!==current.text.toLowerCase() ||
      item.similar!==current.similar || item.gold!==current.gold);
    entries.unshift(current);
    entries.length = Math.min(entries.length,max);
    save();
  }

  // Commit successful searches on completion, never each intermediate keystroke.
  function found(original,limit) {
    let text = input.value.trim();
    if (isShopProduct(text)) text = text.split(/[?#]/)[0];
    if (!text || text.length>1024) return;
    foundAt = performance.now();
    candidate = {text,similar:showingOriginals,gold:showingOriginals && goldOnly.checked,
      favorites:onlyFavorites,filter:perfumeFilters.snapshot()};
    if (original) Object.assign(candidate,{id:original.id, limit,
      title:original.brand+' · '+original.name});
    if (document.activeElement!==input) remember();
  }
  input.addEventListener('blur',remember);
  input.addEventListener('beforeinput',event=>{
    if ((input.selectionStart===0 && input.selectionEnd===input.value.length) ||
        (event.inputType.startsWith('delete') && performance.now()-foundAt>1200)) remember();
  });
  window.addEventListener('pagehide',remember);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) remember(); });
  document.querySelector('.clear').addEventListener('click',remember);

  function repeat(item) {
    dialog.close();
    input.value = item.text;
    mode = item.similar ? 'similar' : 'auto';
    goldOnly.checked = !!item.gold;
    onlyFavorites = !!item.favorites;
    favoriteFilter.setAttribute('aria-pressed',String(onlyFavorites));
    replay = item.similar ? item : null;
    perfumeFilters.restore(item.filter); // Commits the filters and renders once.
  }

  function draw() {
    list.replaceChildren();
    reset.parentElement.hidden = !entries.length;
    if (!entries.length) {
      list.append(element('p','no-recent','Здесь появятся последние успешные запросы.'));
      return;
    }
    for (const item of entries) {
      const row = element('div','recent-row');
      const run = element('button','repeat',item.text);
      const scope = item.gold ? 'Золотое Яблоко' : item.similar ? 'Подбор похожих' : item.favorites ? 'Избранное' : 'Каталог';
      const count = item.filter.notes.length + item.filter.sex.length;
      const context = item.similar ? item.title : count ? 'Фильтры · '+count : '';
      run.append(element('span','',[scope,context].filter(Boolean).join(' · ')));
      run.addEventListener('click',()=>repeat(item));
      const remove = element('button','remove-recent','×');
      remove.setAttribute('aria-label','Удалить запрос '+item.text);
      remove.addEventListener('click',()=>{
        const index = entries.indexOf(item);
        entries.splice(index,1);
        save();
        draw();
        (list.querySelectorAll('.remove-recent')[Math.min(index,entries.length-1)] ||
          dialog.querySelector('.dismiss')).focus();
      });
      row.append(run,remove);
      list.append(row);
    }
  }
  document.getElementById('recent-open').addEventListener('click',()=>{
    remember();
    draw();
    openSheet(dialog);
  });
  reset.addEventListener('click',()=>{
    entries = [];
    save();
    draw();
    dialog.querySelector('.dismiss').focus();
  });
  return {found,resetCandidate(){candidate=null;},takeReplay(){
    const request = replay;
    replay = null;
    return request;
  }};
})();
