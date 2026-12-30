// Ethan's laptop layout for HQ, loaded only by hq.html. It switches on when the window is wide; phones look exactly as before.
// Same app, same database: nothing here keeps its own copy of anything.
// Icons: github.com/lucide-icons/lucide (ISC).
(function () {
  'use strict';
  var A = window.APP; if (!A) return;
  var ICONS = {"bot": "<path d=\"M12 8V4H8\" /><rect width=\"16\" height=\"12\" x=\"4\" y=\"8\" rx=\"2\" /><path d=\"M2 14h2\" /><path d=\"M20 14h2\" /><path d=\"M15 13v2\" /><path d=\"M9 13v2\" />", "calendar-check": "<path d=\"M8 2v3\" /><path d=\"M16 2v3\" /><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /><path d=\"M3 9h18\" /><path d=\"m9 15 2 2 4-4\" />", "calendar-days": "<path d=\"M8 2v3\" /><path d=\"M16 2v3\" /><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /><path d=\"M3 9h18\" /><path d=\"M8 13h.01\" /><path d=\"M12 13h.01\" /><path d=\"M16 13h.01\" /><path d=\"M8 17h.01\" /><path d=\"M12 17h.01\" /><path d=\"M16 17h.01\" />", "house": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />", "message-circle": "<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\" />", "package": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\" /><path d=\"M12 22V12\" /><polyline points=\"3.29 7 12 12 20.71 7\" /><path d=\"m7.5 4.27 9 5.15\" />", "plus": "<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />", "receipt-text": "<path d=\"M13 16H8\" /><path d=\"M14 8H8\" /><path d=\"M16 12H8\" /><path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\" />", "refresh-cw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />", "search": "<path d=\"m21 21-4.34-4.34\" /><circle cx=\"11\" cy=\"11\" r=\"8\" />", "smartphone": "<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\" /><path d=\"M12 18h.01\" />", "truck": "<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\" /><path d=\"M15 18H9\" /><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\" /><circle cx=\"17\" cy=\"18\" r=\"2\" /><circle cx=\"7\" cy=\"18\" r=\"2\" />", "users": "<path d=\"M14 22v-1a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v1\" /><path d=\"M22 16v-1a3 3 0 0 0-3-3h-4\" /><circle cx=\"16\" cy=\"5\" r=\"3\" /><circle cx=\"8\" cy=\"11\" r=\"3\" />", "zap": "<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />"};
  var wide = window.matchMedia('(min-width: 900px) and (min-height: 540px)');
  var mac = /C4PDesk/.test(navigator.userAgent);
  var $app = document.getElementById('app'), side = null, lastSide = '';
  var stock = null, stockErr = '', stockFilter = 'in_stock', stockQuery = '', sortKey = 'purchased_at', sortDir = -1;

  function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'; }
  function on() { var p = A.profile(); return wide.matches && !!A.session() && p && p.role === 'owner' && A.current() !== 'login'; }

  // ---------- sidebar ----------
  var NAV = [
    ['otoday', 'Today', 'house'], ['omine', 'My meetups', 'calendar-check'], ['omeetups', 'Partners', 'users'], ['ocal', 'Calendar', 'calendar-days'],
    ['-', 'Phones'], ['ostock', 'My stock', 'smartphone'], ['phones', 'Partner phones', 'package'], ['oship', 'Parcels', 'truck'],
    ['-', 'More'], ['odeals', 'Deals', 'zap'], ['omsgs', 'Seller messages', 'message-circle'], ['ostatement', 'Statement', 'receipt-text'], ['ask', 'AI helper', 'bot'], ['osearch', 'Search', 'search']
  ];
  function drawSide() {
    if (!side) {
      side = document.createElement('aside'); side.id = 'side'; document.body.appendChild(side);
      side.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.id === 'side-book') { window.__bookFor = 'me'; return A.go('obook'); }
        if (b.id === 'side-refresh') return refresh(true, b);
        if (b.dataset.v) A.go(b.dataset.v);
      });
    }
    var cur = A.current(), at = { dcard: 'odeals', buyers: 'otoday', ooutreach: 'otoday', orates: 'omeetups', edit: 'phones' }[cur] || cur;
    var tabDot = document.querySelector('#tabs .tab.odeals .dot'), newDeals = tabDot ? tabDot.textContent : '';
    var html = '<div class="side-brand"><img src="icons/hq-180.png" alt=""><div><b>Cash for Phones</b><span>HQ</span></div></div>' +
      '<button type="button" id="side-book">' + svg('plus') + '<span>Book a meetup</span></button><nav>' +
      NAV.map(function (n) {
        if (n[0] === '-') return '<div class="side-head">' + n[1] + '</div>';
        return '<button type="button" data-v="' + n[0] + '" class="side-item' + (at === n[0] ? ' on' : '') + '">' + svg(n[2]) + '<span>' + n[1] + '</span>' + (n[0] === 'odeals' && newDeals ? '<em>' + A.esc(newDeals) + '</em>' : '') + '</button>';
      }).join('') + '</nav><div class="side-foot"><button type="button" id="side-refresh" class="side-item">' + svg('refresh-cw') + '<span>Refresh</span></button><small>' + A.esc(A.versionText()) + '</small></div>';
    if (html !== lastSide) { side.innerHTML = html; lastSide = html; }
  }

  // ---------- arranging each screen ----------
  function el(cls) { var d = document.createElement('div'); d.className = cls; return d; }
  // cards that sit next to each other become a grid
  function grid(box) {
    var run = [], isCard = function (n) { return n.nodeType === 1 && (n.classList.contains('card') || n.classList.contains('dc')) && !n.classList.contains('cal'); };
    var flush = function () { if (run.length > 1) { var g = el('desk-grid'); box.insertBefore(g, run[0]); run.forEach(function (n) { g.appendChild(n); }); } run = []; };
    Array.prototype.slice.call(box.children).forEach(function (n) { if (isCard(n)) run.push(n); else flush(); });
    flush();
  }
  // Today: what is coming up on the left, what needs doing on the right
  function today(v) {
    var kids = Array.prototype.slice.call(v.children), first = -1;
    kids.some(function (n, i) { if (n.tagName === 'H2') { first = i; return true; } return false; });
    if (first < 0) return;
    var cols = el('desk-cols'), left = el('desk-col'), right = el('desk-col'), into = left;
    kids.slice(first).forEach(function (n) {
      if (n.tagName === 'H2') { var t = n.textContent; into = n.id === 'h-needs' || /^Deals/.test(t) ? right : /^Tools/.test(t) ? null : left; }
      if (!into || n.classList.contains('tools')) { n.classList.add('desk-hide'); return; }
      into.appendChild(n);
    });
    cols.appendChild(left); cols.appendChild(right); v.appendChild(cols);
  }
  // meetup screens: the controls in a narrow column, the meetups beside them
  function split(v) {
    var box = v.querySelector('#mrest'); if (!box) return;
    var kids = Array.prototype.slice.call(box.children), at = -1;
    kids.some(function (n, i) { if (n.tagName === 'H2') { at = i; return true; } return false; });
    if (at < 0) return grid(box);
    var cols = el('desk-split'), left = el('desk-col'), right = el('desk-col');
    kids.forEach(function (n, i) { (i < at ? left : right).appendChild(n); });
    cols.appendChild(left); cols.appendChild(right); box.appendChild(cols);
    grid(right); Array.prototype.forEach.call(right.querySelectorAll('details'), grid);
  }
  var WIDE = ['otoday', 'omine', 'omeetups', 'ocal', 'phones', 'odeals', 'ostock', 'oship'];
  function arrange() {
    var active = on();
    document.body.classList.toggle('desk', active);
    document.body.classList.toggle('macapp', mac);
    if (!active) return;
    var cur = A.current(), v = $app.querySelector(':scope > .view');
    drawSide();
    $app.classList.toggle('desk-wide', WIDE.indexOf(cur) > -1);
    if (!v || v.dataset.desk) return;
    v.dataset.desk = '1';
    if (cur === 'otoday') today(v);
    else if (cur === 'omine' || cur === 'omeetups') split(v);
    else if (cur === 'phones' || cur === 'oship' || cur === 'odeals') grid(v);
  }

  // ---------- My stock: read straight from the app on his iPhone (read only, so it can never make doubles) ----------
  var money = function (c) { return c == null ? '' : '$' + Math.round(c / 100).toLocaleString('en-AU'); };
  var gb = function (g) { return !g ? '' : g >= 1024 ? (g / 1024) + 'TB' : g + 'GB'; };
  var day = function (s) { return s ? new Date(s).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : ''; };
  var where = function (r) { return r.status === 'shipped' ? 'Sent to ' + (r.shipped_to || 'a buyer') : String(r.sell_advice || '').split('\n')[0].split(/\s*(?:Waiting on|Paid \$|Profit \$)/)[0]; }; // route and price only: HQ shows no profit
  async function loadStock() {
    try {
      var r = await A.sb().functions.invoke('stock', { body: { action: 'list' } });
      if (r.error || !r.data || !r.data.rows) throw new Error('no rows');
      var changed = JSON.stringify(r.data.rows) !== JSON.stringify(stock) || stockErr;
      stock = r.data.rows; stockErr = ''; return changed;
    } catch (e) { var was = stockErr; stockErr = 'Couldn’t reach your stock. Check the internet, then press Refresh.'; return was !== stockErr; }
  }
  var COLS = [['phone_model', 'Phone'], ['storage_gb', 'Storage'], ['colour', 'Colour'], ['battery_health_percent', 'Battery'], ['purchase_cost_cents', 'Paid'], ['purchased_at', 'Bought'], ['where', 'Where it goes'], ['issues', 'Faults']];
  function rowsShown() {
    var q = stockQuery.toLowerCase();
    return (stock || []).filter(function (r) { return (stockFilter === 'all' || r.status === stockFilter) && (!q || [r.phone_model, gb(r.storage_gb), r.colour, r.issues, where(r)].join(' ').toLowerCase().indexOf(q) > -1); })
      .sort(function (a, b) { var x = sortKey === 'where' ? where(a) : a[sortKey], y = sortKey === 'where' ? where(b) : b[sortKey]; if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * sortDir; });
  }
  function table() {
    var list = rowsShown();
    if (!list.length) return '<div class="empty">Nothing here' + (stockQuery ? ' matches that' : '') + '.</div>';
    return '<div class="card stock-card"><table class="stock"><thead><tr>' + COLS.map(function (c) { return '<th data-sort="' + c[0] + '" class="c-' + c[0] + (sortKey === c[0] ? ' on' : '') + '">' + c[1] + (sortKey === c[0] ? (sortDir > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      list.map(function (r) {
        var under = [r.colour, r.issues].filter(Boolean).join(' · '); // shown instead of those two columns when the window is narrow
        return '<tr><td class="c-phone_model"><b>' + A.esc(r.phone_model) + '</b>' + (under ? '<small>' + A.esc(under) + '</small>' : '') + '</td><td>' + gb(r.storage_gb) + '</td><td class="c-colour">' + A.esc(r.colour || '') + '</td><td>' + (r.battery_health_percent ? r.battery_health_percent + '%' : '') + '</td><td class="num">' + money(r.purchase_cost_cents) + '</td><td>' + day(r.purchased_at) + '</td><td>' + A.esc(where(r)) + '</td><td class="c-issues">' + A.esc(r.issues || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function paintTable() {
    var box = document.getElementById('stock-table'); if (!box) return;
    box.innerHTML = table();
    A.all('th[data-sort]').forEach(function (h) { h.onclick = function () { var k = h.getAttribute('data-sort'); if (k === sortKey) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'purchased_at' || k === 'purchase_cost_cents' ? -1 : 1; } paintTable(); }; });
  }
  A.VIEWS.ostock = function () {
    var head = '<h1>My stock</h1><p class="muted stock-sub">Straight from the app on your iPhone. Add or change phones there and this follows.</p>';
    if (!stock) {
      A.shell(head + (stockErr ? '<div class="card err">' + stockErr + '</div>' : '<div class="skel"></div><div class="gap"></div><div class="skel"></div>'));
      if (!stockErr) loadStock().then(function () { if (A.current() === 'ostock') A.go('ostock', undefined, true); });
      return;
    }
    var here = stock.filter(function (r) { return r.status === 'in_stock'; }), sent = stock.filter(function (r) { return r.status === 'shipped'; });
    var sum = function (l) { return l.reduce(function (t, r) { return t + (r.purchase_cost_cents || 0); }, 0); };
    var tile = function (n, l) { return '<div class="stat"><b>' + n + '</b><span>' + l + '</span></div>'; };
    var chip = function (k, l) { return '<button type="button" class="chip' + (stockFilter === k ? ' on' : '') + '" data-stock="' + k + '">' + l + '</button>'; };
    A.shell(head + (stockErr ? '<div class="card err">' + stockErr + '</div>' : '') +
      '<div class="stats four">' + tile(here.length, 'phones with you') + tile(money(sum(here)), 'you paid for those') + tile(sent.length, 'sent, not marked sold') + tile(money(sum(sent)), 'you paid for those') + '</div>' +
      '<div class="stock-bar"><input id="stock-q" type="search" placeholder="Search model, colour, fault or buyer" value="' + A.esc(stockQuery) + '"><div class="chips">' + chip('in_stock', 'With you') + chip('shipped', 'Sent') + chip('all', 'Both') + '</div></div><div id="stock-table"></div>');
    paintTable();
    document.getElementById('stock-q').oninput = function () { stockQuery = this.value; paintTable(); };
    A.all('[data-stock]').forEach(function (b) { b.onclick = function () { stockFilter = b.getAttribute('data-stock'); A.go('ostock', undefined, true); }; });
  };

  // ---------- staying up to date: the laptop window stays open for hours, so fetch again every minute ----------
  var busy = false;
  async function refresh(byHand, button) {
    if (busy || !A.session() || (!byHand && (document.hidden || !navigator.onLine || A.typingNow()))) return;
    busy = true; if (button) button.classList.add('spinning');
    try {
      await A.refreshPhones();
      if (A.current() === 'ostock' && await loadStock()) A.go('ostock', undefined, true);
    } catch (e) { /* offline: the app's own banner says so */ }
    busy = false; if (button) button.classList.remove('spinning');
  }
  setInterval(function () { if (on()) refresh(false); }, 60000);
  window.addEventListener('focus', function () { if (on()) refresh(false); });
  window.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'f' && on()) { e.preventDefault(); A.go('osearch'); } });
  window.C4PDesk = { go: function (v) { if (on()) A.go(v); }, book: function () { if (on()) { window.__bookFor = 'me'; A.go('obook'); } }, refresh: function () { refresh(true); } };

  new MutationObserver(arrange).observe($app, { childList: true });
  new MutationObserver(arrange).observe(document.getElementById('tabs'), { childList: true, attributes: true });
  wide.addEventListener('change', function () { if (A.session() && A.current()) { document.body.classList.toggle('desk', on()); A.go(A.current()); } });
  arrange();
})();
