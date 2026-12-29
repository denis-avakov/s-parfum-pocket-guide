'use strict';
// Leaving pointer mode on keydown makes every keyboard activation immediate.
document.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0) document.documentElement.dataset.pointerInput = '';
}, {passive:true,capture:true});
document.addEventListener('keydown', () => {
  delete document.documentElement.dataset.pointerInput;
}, true);

const info = document.getElementById('info');
document.getElementById('info-open').addEventListener('click',()=>info.showModal());
info.addEventListener('click',event=>{ if (event.target===info) info.close(); });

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
