// Works with motion.css: shows the press on every tap and slides screens the way you are moving.
(function () {
  'use strict';
  var root = document.documentElement, SEL = 'button, a[href], label, summary, .tap, .chip, .tab, [data-gop], [data-gob], .dl-row, .dc-go';
  try { if (sessionStorage.getItem('mo') === 'back') root.classList.add('mo-back'); sessionStorage.removeItem('mo'); } catch (e) { /* private mode */ }
  if (!('onpagereveal' in window)) root.classList.add('mo-nvt'); // older phones: a plain fade between pages

  // press: held back a moment so scrolling past a card does not squash it
  var el = null, timer = 0;
  function drop(x, wait) { setTimeout(function () { x.classList.remove('mo-down'); }, wait); }
  document.addEventListener('pointerdown', function (e) {
    var t = e.target.closest && e.target.closest(SEL); if (!t || t.disabled) return;
    el = t; clearTimeout(timer); timer = setTimeout(function () { t.classList.add('mo-down'); }, 45);
  }, { passive: true });
  document.addEventListener('pointerup', function () { if (!el) return; clearTimeout(timer); el.classList.add('mo-down'); drop(el, 110); el = null; }, { passive: true });
  function cancel() { if (!el) return; clearTimeout(timer); drop(el, 0); el = null; }
  document.addEventListener('pointercancel', cancel, { passive: true });
  window.addEventListener('scroll', cancel, { passive: true, capture: true });

  // which way are we going?
  var last = null, title = '';
  function heading(v) { var h = v && v.querySelector('h1'); return h ? h.textContent : ''; }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest(SEL); if (!a) return;
    var dir = 'fwd', tab = a.matches('#tabs .tab');
    if (tab) { var list = [].slice.call(a.parentNode.children), d = list.indexOf(a) - list.indexOf(a.parentNode.querySelector('.tab.on')); dir = d > 0 ? 'fwd' : d < 0 ? 'back' : 'up'; }
    else if (a.matches('.top a, [data-back], .back') || /^\s*(‹|←|Back\b)/.test(a.textContent)) dir = 'back';
    last = { dir: dir, tab: tab, at: Date.now() };
    title = heading(document.querySelector('#app .view'));
    var href = a.tagName === 'A' ? a.getAttribute('href') : '';
    if (href && !/^(sms:|tel:|mailto:|https?:|#)/.test(href)) { try { sessionStorage.setItem('mo', dir === 'back' ? 'back' : 'fwd'); } catch (err) { /* ignore */ } }
    if (a.tagName === 'SUMMARY') a.parentNode.classList.add('mo-open');
  }, true);

  // an app drew a new screen: give it the matching slide (a background refresh never moves)
  new MutationObserver(function (changes) {
    changes.forEach(function (m) {
      [].forEach.call(m.addedNodes, function (v) {
        if (v.nodeType !== 1 || !v.classList.contains('view') || !last || Date.now() - last.at > 900 || /animation:\s*none/.test(v.getAttribute('style') || '')) return;
        v.classList.add('mo-' + (!last.tab && title && heading(v) === title ? 'up' : last.dir));
      });
    });
  }).observe(root, { childList: true, subtree: true });
})();
