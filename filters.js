'use strict';

const perfumeFilters = (() => {
  const $ = id => document.getElementById(id);
  const dialog = $('filter-dialog');
  const open = $('filters-open');
  const tags = $('filter-tags');
  const count = $('filter-count');
  const input = $('filter-search');
  const apply = $('filter-apply');
  const reset = $('filter-reset');
  const list = $('filter-notes');
  const more = $('filter-more');
  const chosen = $('chosen-notes');
  const scroll = dialog.querySelector('.filter-scroll');
  const sexButtons = [...dialog.querySelectorAll('[data-sex]')];
  const modeButtons = [...dialog.querySelectorAll('[data-mode]')];
  const blank = () => ({sex:new Set(), notes:new Set(), mode:'all'});
  const normalize = str => str.toLowerCase().replaceAll('ё','е').replace(/[-‐‑–]/g,' ').trim();
  const pageSize = 24;
  const names = new Map();
  const byCode = new Map();
  const original = new Set();
  let applied = blank(), draft, rows, variants, baseRows, onChange, limit;

  function init(options) {
    baseRows = options.baseRows;
    onChange = options.onChange;
    original.clear();
    names.clear();
    byCode.clear();
    for (const code of options.originalNotes || []) original.add(code);
    for (const {code} of options.catalog) {
      const labels = options.notes?.[code] || [];
      const keys = new Set();
      for (const label of labels) {
        const key = normalize(label);
        if (!key) continue;
        keys.add(key);
        if (!names.has(key)) names.set(key,label);
      }
      byCode.set(code, keys);
    }
    $('filter-help').textContent = !names.size ? 'Список нот не загрузился. Фильтр по полу доступен.' :
      original.size ? 'Если у магазина нет описания, используем ноты оригинала.' :
      'Выберите одну или несколько нот.';
    input.parentElement.hidden = $('filter-logic').hidden = !names.size;
    open.disabled = false;
  }

  function active() {
    return applied.sex.size + applied.notes.size > 0;
  }

  function sexMatches(row, filter) {
    return !filter.sex.size || filter.sex.has(row.code.slice(-1));
  }

  function noteMatches(row, filter) {
    if (!filter.notes.size) return true;
    const notes = byCode.get(row.code);
    for (const key of filter.notes) {
      if (filter.mode==='any' && notes.has(key)) return true;
      if (filter.mode==='all' && !notes.has(key)) return false;
    }
    return filter.mode==='all';
  }

  function matches(row) {
    return sexMatches(row,applied) && noteMatches(row,applied);
  }

  function noteSummary(row) {
    const notes = byCode.get(row.code);
    if (!notes?.size) return null;
    const details = document.createElement('details');
    details.className = 'note-summary';
    const summary = document.createElement('summary');
    const title = original.has(row.code) ? 'Ноты оригинала' : 'Ноты аромата';
    const found = [...notes].filter(key=>applied.notes.has(key));
    summary.textContent = title + (found.length ? ' · ' + found.map(key=>names.get(key)).join(', ') : ' ('+notes.size+')');
    const body = document.createElement('p');
    for (const key of notes) {
      if (body.childNodes.length) body.append(' · ');
      if (applied.notes.has(key)) {
        const mark = document.createElement('mark');
        mark.textContent = names.get(key);
        body.append(mark);
      } else body.append(names.get(key));
    }
    details.append(summary,body);
    return details;
  }

  function button(label, action) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.addEventListener('click',action);
    return item;
  }

  function commit(next) {
    applied = next;
    const n = applied.sex.size + applied.notes.size;
    count.textContent = n;
    count.hidden = $('active-filters').hidden = !active();
    open.classList.toggle('applied',active());
    tags.replaceChildren();
    function tag(label, values, key) {
      const item = button(label+' ×',()=>{
        values.delete(key);
        commit(applied);
        open.focus({preventScroll:true});
      });
      item.setAttribute('aria-label','Убрать фильтр «'+label+'»');
      tags.append(item);
    }
    for (const item of sexButtons) {
      const key = item.dataset.sex;
      if (applied.sex.has(key)) tag(item.textContent,applied.sex,key);
    }
    for (const key of applied.notes) tag(names.get(key),applied.notes,key);
    tags.scrollLeft = 0;
    onChange();
    window.scrollTo(0,0);
  }

  function toggle(set,key) {
    if (set.has(key)) set.delete(key);
    else set.add(key);
  }

  function noteButton(key, total) {
    const selected = draft.notes.has(key);
    const title = names.get(key);
    const item = button(title,()=>{
      toggle(draft.notes,key);
      input.value = '';
      update();
      const replacement = [...chosen.children].find(node=>node.dataset.note===title);
      if (replacement) {
        replacement.focus({preventScroll:true});
        replacement.scrollIntoView({block:'nearest'});
      }
      else if (!document.documentElement.hasAttribute('data-pointer-input')) input.focus();
    });
    item.className = 'note-option';
    item.dataset.note = title;
    item.setAttribute('aria-pressed',String(selected));
    const extra = document.createElement('span');
    extra.textContent = selected ? '×' : total;
    extra.setAttribute('aria-hidden','true');
    item.append(extra);
    return item;
  }

  function showNotes() {
    const words = normalize(input.value).split(/\s+/);
    const options = variants.filter(([key])=>words.every(word=>key.includes(word)));
    list.replaceChildren(...options.slice(0,limit).map(([key,total])=>noteButton(key,total)));
    more.hidden = options.length<=limit;
    if (!options.length && names.size) {
      const message = document.createElement('p');
      message.textContent = input.value ? 'Других нот по этому запросу нет.' : 'Для этих условий больше нет нот.';
      list.append(message);
    }
  }

  function update() {
    for (const item of sexButtons) item.setAttribute('aria-pressed',String(draft.sex.has(item.dataset.sex)));
    for (const item of modeButtons) item.setAttribute('aria-pressed',String(draft.mode===item.dataset.mode));
    const audience = rows.filter(row=>sexMatches(row,draft));
    const matched = audience.filter(row=>noteMatches(row,draft));
    const counts = new Map();
    // In "all" mode each extra note narrows the selection. In "any" mode
    // keep alternatives from the entire audience so the selection can grow.
    for (const row of draft.mode==='any' ? audience : matched) {
      for (const key of byCode.get(row.code)) {
        if (!draft.notes.has(key)) counts.set(key,(counts.get(key)||0)+1);
      }
    }
    variants = [...counts].sort(([a,n],[b,m])=>m-n || a.localeCompare(b,'ru'));
    chosen.replaceChildren(...[...draft.notes].map(key=>noteButton(key)));
    limit = pageSize;
    showNotes();
    reset.disabled = draft.sex.size===0 && draft.notes.size===0 && !input.value && draft.mode==='all';
    apply.textContent = 'Показать · '+matched.length;
  }

  open.addEventListener('click',()=>{
    rows = baseRows();
    draft = {sex:new Set(applied.sex), notes:new Set(applied.notes), mode:applied.mode};
    input.value = '';
    update();
    dialog.showModal();
    scroll.scrollTop = 0;
  });
  for (const item of sexButtons) item.addEventListener('click',()=>{
    toggle(draft.sex,item.dataset.sex);
    update();
  });
  for (const item of modeButtons) item.addEventListener('click',()=>{
    draft.mode = item.dataset.mode;
    update();
  });
  input.addEventListener('input',()=>{
    limit = pageSize;
    reset.disabled = false;
    showNotes();
  });
  input.addEventListener('keydown',event=>{
    if (event.key==='Enter') input.blur();
  });
  more.addEventListener('click',()=>{
    const firstNew = limit;
    limit += pageSize;
    showNotes();
    list.children[firstNew]?.focus();
  });
  reset.addEventListener('click',()=>{
    draft = blank();
    input.value = '';
    update();
    scroll.scrollTop = 0;
    sexButtons[0].focus({preventScroll:true});
  });
  $('filter-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{ if (event.target===dialog) dialog.close(); });
  apply.addEventListener('click',()=>{
    dialog.close();
    commit(draft);
  });
  $('filters-clear').addEventListener('click',()=>{
    commit(blank());
    open.focus({preventScroll:true});
  });
  function snapshot() {
    return {sex:[...applied.sex], notes:[...applied.notes], mode:applied.mode};
  }

  function restore(filter) {
    commit({
      sex:new Set(filter.sex.filter(key=>['w','m','u'].includes(key))),
      notes:new Set(filter.notes.filter(key=>names.has(key))),
      mode:filter.mode==='any' ? 'any' : 'all'
    });
  }

  function labels(code) {
    return [...(byCode.get(code) || [])].map(key=>names.get(key));
  }
  return {init,matches,active,noteSummary,snapshot,restore,labels};
})();
