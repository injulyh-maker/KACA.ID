'use strict';
/* KACA.ID Modern UI-only pointer feedback.
   No session state, API calls, custom navigation, or event cancellation. */
(() => {
  const selector = [
    '.btn', '.transaction-method-choice', '.flow-frame-choice',
    '.filter-choice', '.nav-item', '.preview-tool-button'
  ].join(',');
  document.addEventListener('pointerdown', event => {
    if (!document.body.classList.contains('kaca-neo-blue')) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
    target.classList.remove('neo-modern-pressed');
    // CSS animation reset only; the actual user's click is processed by the existing handler.
    void target.offsetWidth;
    target.classList.add('neo-modern-pressed');
  }, {passive:true});
  document.addEventListener('animationend', event => {
    if (event.animationName === 'neoUserTemplateTap' && event.target instanceof Element) {
      event.target.classList.remove('neo-modern-pressed');
    }
  }, {passive:true});
})();
