// Drawings for Aston's console guides (our own simple shapes), and Ethan's preview banner.
(function () {
  'use strict';
  var O = '#ffab47', W = '#f4f4f6', M = '#a9a9b2';
  function svg(vb, inner, cls) { return '<svg class="' + (cls || 'art') + '" viewBox="' + vb + '" role="img" fill="none" stroke="' + O + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'; }
  function text(x, y, t, size, fill) { return '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="' + (size || 13) + '" font-weight="800" stroke="none" fill="' + (fill || O) + '">' + t + '</text>'; }
  function pad(x, y, k) { return '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ')"><path d="M8 0h14c5 0 9 9 8 15-1 4-5 3-8-3H8c-3 6-7 7-8 3C-1 9 3 0 8 0zM6 6h6M9 3v6M20 5h1M23 8h1"/></g>'; }
  function cord(x, y) { return '<path transform="translate(' + x + ' ' + y + ')" d="M2 6c0-8 20-8 20 0s-18 8-16 1 14-5 12 1M22 6l7 4M29 8v5"/>'; }
  function table(inner) { return svg('0 0 120 84', '<g stroke-width="2"><rect x="2" y="2" width="116" height="80" rx="6" stroke-dasharray="4 4"/>' + inner + '</g>'); }
  var A = {
    camera: function () { return svg('0 0 80 80', '<rect x="10" y="24" width="60" height="42" rx="8"/><path d="M28 24l5-9h14l5 9"/><circle cx="40" cy="45" r="12"/>', 'icon'); },
    homescreen: function () { return svg('0 0 330 130', '<rect x="125" y="6" width="80" height="80" rx="18" fill="#232327"/>' + pad(140, 30, 1.7) + text(165, 108, 'Cash for Consoles', 14, W) + text(165, 124, 'Open it from this icon', 11, M)); },
    console: function () { return svg('0 0 330 160', '<path d="M118 14l26 6v118l-26 6zM180 14l-26 6v118l26 6zM108 146h82M122 100h12"/>' + pad(222, 66, 2.2) + text(165, 158, 'Console, controller, cords', 11, M)); },
    drift: function () { return svg('0 0 330 150', '<circle cx="90" cy="70" r="46"/><circle cx="90" cy="70" r="20" fill="#232327"/><circle cx="240" cy="70" r="46"/><circle cx="262" cy="56" r="20" fill="#232327" stroke="#ff6b6f"/>' + text(90, 140, 'Sits in the middle', 13, W) + text(240, 140, 'Moves on its own', 13, '#ff6b6f')); },
    maxpay: function () { return svg('0 0 330 110', '<rect x="30" y="12" width="270" height="62" rx="14" fill="#232327"/>' + text(165, 40, 'Pay up to $600', 22, O) + text(165, 63, 'Never more than this', 12, M) + text(165, 98, 'Example only', 11, M)); },
    phones: function () { return svg('0 0 330 130', '<rect x="80" y="16" width="52" height="98" rx="11"/><path d="M98 26h16"/><rect x="152" y="16" width="52" height="98" rx="11" transform="rotate(8 178 65)"/>' + text(254, 62, 'Got any', 15, W) + text(254, 82, 'old phones?', 15, W)); },
    shot_all: function () { return table('<rect x="16" y="14" width="88" height="22" rx="4"/>' + pad(22, 48, 1.2) + cord(72, 52)); },
    shot_front: function () { return table('<rect x="12" y="28" width="96" height="28" rx="5"/><path d="M18 42h44M82 42h4M92 42h4"/>'); },
    shot_back: function () { return table('<rect x="12" y="28" width="96" height="28" rx="5"/><path d="M22 36h76M22 42h76M22 48h76M50 14c6-7 14-7 20 0M70 14h-6M70 14v-6"/>'); },
    shot_stand: function () { return svg('0 0 120 84', '<g stroke-width="2"><path d="M6 76h108M50 8l22 6v62H50zM50 8l-12 8v56l12 4M58 62h9"/></g>'); },
    shot_extras: function () { return table(pad(16, 24, 1.6) + cord(76, 36)); },
    copy: function () { return svg('0 0 330 150', '<rect x="24" y="10" width="282" height="130" rx="14" fill="#232327"/><rect x="42" y="26" width="160" height="12" rx="6" fill="' + W + '" stroke="none"/><path d="M42 54h240M42 68h220M42 82h190" stroke="' + M + '"/><rect x="42" y="98" width="130" height="28" rx="8" fill="' + O + '" stroke="none"/>' + text(107, 117, 'Copy title', 13, '#1a1206')); },
    groups: function () { var s = ''; [[60, 50], [165, 40], [270, 50]].forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="14"/><path d="M' + (p[0] - 26) + ' ' + (p[1] + 48) + 'c0-34 52-34 52 0"/>'; }); return svg('0 0 330 130', s + text(165, 122, 'Every group = more buyers', 13, W)); },
    keep: function () { return svg('0 0 330 120', '<rect x="30" y="10" width="270" height="72" rx="14" fill="#232327"/>' + text(165, 40, 'Keep this in cash', 14, M) + text(165, 66, '$600', 26, O) + text(165, 106, 'Example only', 11, M)); }
  };
  function fill() {
    [].forEach.call(document.querySelectorAll('[data-cart]'), function (el) { var f = A[el.getAttribute('data-cart')]; if (f) el.innerHTML = f(); });
    // Ethan opens these from HQ (?from=hq): show the preview note and send Back to HQ
    var hq = false; try { if (/from=hq/.test(location.search)) sessionStorage.setItem('cg_hq', '1'); hq = sessionStorage.getItem('cg_hq') === '1'; } catch (e) { hq = /from=hq/.test(location.search); }
    if (!hq) return;
    var pv = document.getElementById('preview'), back = document.querySelector('[data-back]');
    if (pv) pv.style.display = 'block'; if (back) back.setAttribute('href', 'hq.html');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
