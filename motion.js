'use strict';
// Leaving pointer mode on keydown makes every keyboard activation immediate.
document.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button!==0) return;
  document.documentElement.dataset.pointerInput = '';
  document.documentElement.toggleAttribute('data-tab-input',!!event.target.closest('.modes button'));
}, {passive:true,capture:true});
document.addEventListener('keydown', () => {
  delete document.documentElement.dataset.pointerInput;
  delete document.documentElement.dataset.tabInput;
  finishDisclosures();
}, true);

// The real buttons remain the only focusable and accessible tab labels.
const modes = document.querySelector('.modes');
if (CSS.supports('clip-path','inset(0 round 12px)')) {
  const indicator = document.createElement('div');
  indicator.className = 'mode-indicator';
  indicator.setAttribute('aria-hidden','true');
  for (const button of modes.querySelectorAll('button')) {
    const label = document.createElement('span');
    label.textContent = button.textContent;
    indicator.append(label);
  }
  modes.append(indicator);
  modes.classList.add('enhanced');
}
document.addEventListener('input',()=>delete document.documentElement.dataset.tabInput,true);

// Only pin the height during a pointer toggle. At rest, native details can
// reflow freely on rotation, larger text, or changes to the list of originals.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const disclosures = new Map();
function settleDisclosure(details,state) {
  if (disclosures.get(details)!==state) return;
  disclosures.delete(details);
  details.open = state.expand;
  details.style.removeProperty('height');
  details.classList.remove('folding','unfolding');
  details.lastElementChild.inert = false;
}
function finishDisclosures() {
  disclosures.forEach((state,details)=>settleDisclosure(details,state));
}
reduceMotion.addEventListener('change',finishDisclosures);
let layoutWidth = window.innerWidth;
window.addEventListener('resize',()=>{
  // Dismissing the mobile keyboard changes height without rewrapping notes.
  if (window.innerWidth!==layoutWidth) finishDisclosures();
  layoutWidth = window.innerWidth;
});

function toggleDisclosure(details,event) {
  const previous = disclosures.get(details);
  const expand = !(previous?.expand ?? details.open);
  if (!event.detail || reduceMotion.matches || !details.getAnimations) {
    if (previous) settleDisclosure(details,previous);
    details.open = expand;
    return;
  }
  const summary = details.firstElementChild;
  const collapsed = summary.getBoundingClientRect().height;
  details.open = true;
  const expanded = previous?.expanded ?? details.getBoundingClientRect().height;
  if (!previous) {
    details.style.height = (expand ? collapsed : expanded)+'px';
    if (expand) details.classList.add('preparing');
    // Establish the initial frame before changing the transition target.
    void details.offsetHeight;
    details.classList.remove('preparing');
  }
  const state = {expand,expanded};
  disclosures.set(details,state);
  details.lastElementChild.inert = !expand;
  details.classList.toggle('folding',!expand);
  details.classList.toggle('unfolding',expand);
  details.style.height = (expand ? expanded : collapsed)+'px';
  const motion = details.getAnimations().find(a=>a.transitionProperty==='height');
  const done = ()=>settleDisclosure(details,state);
  if (motion) motion.finished.then(done,done);
  else done();
}
document.addEventListener('click',event=>{
  const summary = event.target.closest('details > summary');
  if (!summary || event.defaultPrevented || !event.detail || reduceMotion.matches) return;
  event.preventDefault();
  toggleDisclosure(summary.parentElement,event);
});

// Show a soft edge only once content moves behind the toolbar.
for (const [previous,toolbar] of [['.modes','.search'],['.masthead','.back'],['#filter-logic','.filter-find']]) {
  const bar = document.querySelector(toolbar);
  const area = document.querySelector(previous);
  const watcher = new IntersectionObserver(([entry])=>{
    bar.classList.toggle('pinned',!entry.isIntersecting && entry.boundingClientRect.bottom<=(entry.rootBounds?.top ?? 0));
  },{root:bar.closest('.filter-scroll')});
  watcher.observe(area);
}

new IntersectionObserver(([entry])=>{
  document.body.classList.toggle('more-below',!entry.isIntersecting);
}).observe(document.getElementById('list-end'));

// Content can shrink without a scroll event when a note or a chip is removed.
function scrollEdges(node,horizontal) {
  function update() {
    const offset = horizontal ? node.scrollLeft : node.scrollTop;
    const limit = horizontal ? node.scrollWidth-node.clientWidth : node.scrollHeight-node.clientHeight;
    node.classList.toggle('before',offset>1);
    node.classList.toggle('after',limit-offset>1);
  }
  node.addEventListener('scroll',update,{passive:true});
  const size = new ResizeObserver(update);
  size.observe(node);
  if (horizontal) {
    new MutationObserver(update).observe(node,{childList:true});
  } else {
    for (const part of node.children) size.observe(part);
  }
}
scrollEdges(document.getElementById('filter-tags'),true);
scrollEdges(document.querySelector('.filter-scroll'),false);
