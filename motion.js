'use strict';
// Leaving pointer mode on keydown makes every keyboard activation immediate.
document.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0) document.documentElement.dataset.pointerInput = '';
}, {passive:true,capture:true});
document.addEventListener('keydown', () => {
  delete document.documentElement.dataset.pointerInput;
}, true);
