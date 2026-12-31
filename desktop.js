// Ethan's laptop layout for HQ, loaded only by hq.html. It switches on when the window is wide; phones look exactly as before.
// Same app, same database: nothing here keeps its own copy of anything.
// Icons: github.com/lucide-icons/lucide (ISC).
(function () {
  'use strict';
  var A = window.APP; if (!A) return;
  var ICONS = {"bot": "<path d=\"M12 8V4H8\" /><rect width=\"16\" height=\"12\" x=\"4\" y=\"8\" rx=\"2\" /><path d=\"M2 14h2\" /><path d=\"M20 14h2\" /><path d=\"M15 13v2\" /><path d=\"M9 13v2\" />", "calculator": "<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\" /><line x1=\"8\" x2=\"16\" y1=\"6\" y2=\"6\" /><line x1=\"16\" x2=\"16\" y1=\"14\" y2=\"18\" /><path d=\"M16 10h.01\" /><path d=\"M12 10h.01\" /><path d=\"M8 10h.01\" /><path d=\"M12 14h.01\" /><path d=\"M8 14h.01\" /><path d=\"M12 18h.01\" /><path d=\"M8 18h.01\" />", "calendar-check": "<path d=\"M8 2v3\" /><path d=\"M16 2v3\" /><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /><path d=\"M3 9h18\" /><path d=\"m9 15 2 2 4-4\" />", "calendar-days": "<path d=\"M8 2v3\" /><path d=\"M16 2v3\" /><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /><path d=\"M3 9h18\" /><path d=\"M8 13h.01\" /><path d=\"M12 13h.01\" /><path d=\"M16 13h.01\" /><path d=\"M8 17h.01\" /><path d=\"M12 17h.01\" /><path d=\"M16 17h.01\" />", "copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />", "house": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />", "layout-grid": "<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\" /><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\" />", "list": "<path d=\"M3 5h.01\" /><path d=\"M3 12h.01\" /><path d=\"M3 19h.01\" /><path d=\"M8 5h13\" /><path d=\"M8 12h13\" /><path d=\"M8 19h13\" />", "message-circle": "<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\" />", "package": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\" /><path d=\"M12 22V12\" /><polyline points=\"3.29 7 12 12 20.71 7\" /><path d=\"m7.5 4.27 9 5.15\" />", "plus": "<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />", "receipt-text": "<path d=\"M13 16H8\" /><path d=\"M14 8H8\" /><path d=\"M16 12H8\" /><path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\" />", "refresh-cw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /><path d=\"M21 3v5h-5\" /><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /><path d=\"M8 16H3v5\" />", "search": "<path d=\"m21 21-4.34-4.34\" /><circle cx=\"11\" cy=\"11\" r=\"8\" />", "smartphone": "<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\" /><path d=\"M12 18h.01\" />", "truck": "<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\" /><path d=\"M15 18H9\" /><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\" /><circle cx=\"17\" cy=\"18\" r=\"2\" /><circle cx=\"7\" cy=\"18\" r=\"2\" />", "users": "<path d=\"M14 22v-1a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v1\" /><path d=\"M22 16v-1a3 3 0 0 0-3-3h-4\" /><circle cx=\"16\" cy=\"5\" r=\"3\" /><circle cx=\"8\" cy=\"11\" r=\"3\" />", "zap": "<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />"};
  var wide = window.matchMedia('(min-width: 900px) and (min-height: 540px)');
  var mac = /C4PDesk/.test(navigator.userAgent);
  var $app = document.getElementById('app'), side = null, lastSide = '';
  var stock = null, stockAt = 0, stockErr = '', stockFilter = 'in_stock', stockQuery = '', sortKey = 'purchased_at', sortDir = -1;
  var stockView = localStorage.getItem('deskStockView') === 'list' ? 'list' : 'cards';
  var art = function (model, colour, issues, opts) { return window.PhoneArt ? window.PhoneArt.phone(model, colour, issues, opts) : ''; };

  function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'; }
  function on() { var p = A.profile(); return wide.matches && !!A.session() && p && p.role === 'owner' && A.current() !== 'login'; }

  // ---------- sidebar ----------
  var NAV = [
    ['otoday', 'Today', 'house'], ['omine', 'My meetups', 'calendar-check'], ['omeetups', 'Partners', 'users'], ['ocal', 'Calendar', 'calendar-days'],
    ['-', 'Phones'], ['ostock', 'My stock', 'smartphone'], ['ocalc', 'Price calculator', 'calculator'], ['phones', 'Partner phones', 'package'], ['oship', 'Parcels', 'truck'],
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
        if (n[0] === 'ocalc' && !window.C4PCalc) return ''; // the price rules live only in the Mac app
        if (n[0] === '-') return '<div class="side-head">' + n[1] + '</div>';
        return '<button type="button" data-v="' + n[0] + '" class="side-item' + (at === n[0] ? ' on' : '') + '"><i class="tile t-' + n[0] + '">' + svg(n[2]) + '</i><span>' + n[1] + '</span>' + (n[0] === 'odeals' && newDeals ? '<em>' + A.esc(newDeals) + '</em>' : '') + '</button>';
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
  function slot(model, colour, issues) { var d = el('pa-slot'); d.innerHTML = art(model, colour, issues); return d; }
  function decorate(v) {
    var list = A.meetups(); // everyone's, not just the partner being viewed
    Array.prototype.forEach.call(v.querySelectorAll('.card[id^="mu-"]'), function (card) {
      var m = (list || []).filter(function (x) { return 'mu-' + x.id === card.id; })[0];
      var top = card.querySelector('.top') || card.firstElementChild;
      if (!m || !m.model || !top || card.querySelector('.pa-slot')) return;
      var first = m.phones && m.phones.length ? m.phones[0] : m;
      card.classList.add('has-pa'); card.insertBefore(slot(first.model, first.colour, first.issues), card.firstChild);
    });
    Array.prototype.forEach.call(v.querySelectorAll('.phonecard:not([id])'), function (card) {
      var name = card.querySelector('.name'), meta = card.querySelector('.meta');
      if (!name || !/iphone/i.test(name.textContent) || card.querySelector('.pa-slot')) return;
      var damage = /Damage:[^]*?(?=Battery|$)/.exec(card.textContent);
      card.classList.add('has-pa'); card.insertBefore(slot(name.textContent, meta ? meta.textContent.split('·')[0] : '', damage ? damage[0] : ''), card.firstChild);
    });
    Array.prototype.forEach.call(v.querySelectorAll('.dc-top.nophoto'), function (top) {
      var name = top.querySelector('.dc-name');
      if (name && /iphone/i.test(name.textContent) && !top.querySelector('.pa-slot')) top.insertBefore(slot(name.textContent), top.firstChild);
    });
    Array.prototype.forEach.call(v.querySelectorAll('.desk-grid'), function (g) { Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty('--i', Math.min(i, 11)); }); });
  }
  // Today: what is in your hands right now
  function shelf(v) {
    var into = v.querySelector('.desk-cols > .desk-col:last-child');
    if (!into || v.querySelector('.shelf')) return;
    if (!stock) { if (!stockErr) loadStock().then(function () { var now = $app.querySelector(':scope > .view'); if (A.current() === 'otoday' && stock && now) shelf(now); }); return; }
    freshen('otoday');
    var here = stock.filter(function (r) { return r.status === 'in_stock'; });
    if (!here.length) return;
    var box = document.createElement('button'); box.type = 'button'; box.className = 'card shelf';
    var paid = here.reduce(function (t, r) { return t + (r.purchase_cost_cents || 0); }, 0);
    box.innerHTML = '<span class="shelf-top"><b>' + here.length + (here.length === 1 ? ' phone' : ' phones') + ' with you</b><span>' + money(paid) + ' paid</span></span><span class="shelf-row">' +
      here.slice(0, 7).map(function (r, i) { return '<span style="--i:' + i + '">' + art(r.phone_model, r.colour, r.issues) + '</span>'; }).join('') +
      (here.length > 7 ? '<em>+' + (here.length - 7) + '</em>' : '') + '</span>';
    box.onclick = function () { A.go('ostock'); };
    into.insertBefore(box, into.firstChild);
  }

  var WIDE = ['otoday', 'omine', 'omeetups', 'ocal', 'phones', 'odeals', 'ostock', 'ocalc', 'oship'];
  function arrange() {
    var active = on();
    document.body.classList.toggle('desk', active);
    document.body.classList.toggle('macapp', mac);
    if (!active) return;
    var cur = A.current(), v = $app.querySelector(':scope > .view');
    drawSide();
    var broad = WIDE.indexOf(cur) > -1; // only when it differs, or the observer below would loop
    if ($app.classList.contains('desk-wide') !== broad) $app.classList.toggle('desk-wide', broad);
    if (!v || v.dataset.desk) return;
    v.dataset.desk = '1';
    setTimeout(function () { if (v.isConnected) { if (cur === 'otoday') shelf(v); decorate(v); } }, 0);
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
      var r = await A.sb().functions.invoke('stock', { body: { action: 'held' } });
      if (r.error || !r.data || !r.data.rows) throw new Error('no rows');
      var changed = JSON.stringify(r.data.rows) !== JSON.stringify(stock) || stockErr;
      stock = r.data.rows; stockErr = ''; stockAt = Date.now(); return changed;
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
  function cards() {
    var list = rowsShown();
    if (!list.length) return '<div class="empty">Nothing here' + (stockQuery ? ' matches that' : '') + '.</div>';
    return '<div class="phone-grid">' + list.map(function (r, i) {
      var b = r.battery_health_percent;
      return '<div class="card phone-tile" style="--i:' + Math.min(i, 14) + '"><div class="stage">' + art(r.phone_model, r.colour, r.issues) + (r.status === 'shipped' ? '<em>Sent</em>' : '') + '</div>' +
        '<b>' + A.esc(r.phone_model) + '</b><span class="muted">' + A.esc([gb(r.storage_gb), r.colour].filter(Boolean).join(' · ')) + '</span>' +
        '<div class="tile-row"><span class="paid">' + money(r.purchase_cost_cents) + '</span>' + (b ? '<span class="batt' + (b < 80 ? ' low' : b < 85 ? ' mid' : '') + '"><i style="width:' + Math.min(100, b) + '%"></i><u>' + b + '%</u></span>' : '') + '</div>' +
        (where(r) ? '<div class="goes">' + A.esc(where(r)) + '</div>' : '') + (r.issues ? '<div class="faults">' + A.esc(r.issues) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  // a number that rolls up into place (number-flow, bundled in vendor/hq-extras.min.js)
  var rolled = {};
  function roll(node, value, dollars) {
    if (!node) return;
    if (!window.customElements || !customElements.get('number-flow')) { node.textContent = dollars ? money(value * 100) : value; return; }
    var n = node.firstElementChild;
    if (!n || n.tagName !== 'NUMBER-FLOW') {
      n = document.createElement('number-flow'); n.locales = 'en-AU';
      n.format = dollars ? { style: 'currency', currency: 'AUD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 } : { maximumFractionDigits: 0 };
      node.textContent = ''; node.appendChild(n);
      var from = rolled[node.id]; n.update(from == null ? 0 : from);
      setTimeout(function () { n.update(value); }, 80);
    } else n.update(value);
    rolled[node.id] = value;
  }
  function paintTable() {
    var box = document.getElementById('stock-table'); if (!box) return;
    box.innerHTML = stockView === 'cards' ? cards() : table();
    A.all('th[data-sort]').forEach(function (h) { h.onclick = function () { var k = h.getAttribute('data-sort'); if (k === sortKey) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'purchased_at' || k === 'purchase_cost_cents' ? -1 : 1; } paintTable(); }; });
  }
  // the copy on screen may be from a while ago: fetch again quietly and redraw only if something changed
  function freshen(view) {
    if (Date.now() - stockAt < 10000) return;
    stockAt = Date.now();
    loadStock().then(function (changed) { if (changed && A.current() === view && !A.typingNow()) A.go(view, undefined, true); });
  }
  A.VIEWS.ostock = function () {
    var head = '<h1>My stock</h1><p class="muted stock-sub">Straight from the app on your iPhone. Add or change phones there and this follows.</p>';
    if (!stock) {
      A.shell(head + (stockErr ? '<div class="card err">' + stockErr + '</div>' : '<div class="skel"></div><div class="gap"></div><div class="skel"></div>'));
      if (!stockErr) loadStock().then(function () { if (A.current() === 'ostock') A.go('ostock', undefined, true); });
      return;
    }
    freshen('ostock');
    var here = stock.filter(function (r) { return r.status === 'in_stock'; }), sent = stock.filter(function (r) { return r.status === 'shipped'; });
    var sum = function (l) { return l.reduce(function (t, r) { return t + (r.purchase_cost_cents || 0); }, 0); };
    var tile = function (id, l) { return '<div class="stat"><b id="' + id + '"></b><span>' + l + '</span></div>'; };
    var chip = function (k, l) { return '<button type="button" class="chip' + (stockFilter === k ? ' on' : '') + '" data-stock="' + k + '">' + l + '</button>'; };
    A.shell(head + (stockErr ? '<div class="card err">' + stockErr + '</div>' : '') +
      '<div class="stats four">' + tile('st-here', 'phones with you') + tile('st-herepaid', 'you paid for those') + tile('st-sent', 'sent, not marked sold') + tile('st-sentpaid', 'you paid for those') + '</div>' +
      '<div class="stock-bar"><input id="stock-q" type="search" placeholder="Search model, colour, fault or buyer" value="' + A.esc(stockQuery) + '"><div class="chips">' + chip('in_stock', 'With you') + chip('shipped', 'Sent') + chip('all', 'Both') + '</div>' +
      '<div class="viewseg"><button type="button" data-view="cards" aria-label="Pictures" class="' + (stockView === 'cards' ? 'on' : '') + '">' + svg('layout-grid') + '</button><button type="button" data-view="list" aria-label="List" class="' + (stockView === 'list' ? 'on' : '') + '">' + svg('list') + '</button></div></div><div id="stock-table"></div>');
    roll(document.getElementById('st-here'), here.length); roll(document.getElementById('st-herepaid'), Math.round(sum(here) / 100), true);
    roll(document.getElementById('st-sent'), sent.length); roll(document.getElementById('st-sentpaid'), Math.round(sum(sent) / 100), true);
    A.all('[data-view]').forEach(function (b) { b.onclick = function () { stockView = b.getAttribute('data-view'); localStorage.setItem('deskStockView', stockView); A.go('ostock', undefined, true); }; });
    paintTable();
    document.getElementById('stock-q').oninput = function () { stockQuery = this.value; paintTable(); };
    A.all('[data-stock]').forEach(function (b) { b.onclick = function () { stockFilter = b.getAttribute('data-stock'); A.go('ostock', undefined, true); }; });
  };

  // ---------- price calculator (the rules come from the Mac app, which reads them from his own computer) ----------
  var calc = { model: 'iPhone 13', gb: 128, faults: [], tone: localStorage.getItem('calcTone') || 'Friendly', target: null };
  var gbText = function (g) { return g >= 1024 ? (g / 1024) + 'TB' : g + 'GB'; };
  A.VIEWS.ocalc = function () {
    var C = window.C4PCalc;
    if (!C) { A.shell('<h1>Price calculator</h1><div class="card">This one is in the C4P HQ app on your Mac.</div>'); return; }
    var groups = {};
    C.models.forEach(function (m) { var g = m.name.split(' ')[1]; (groups[g] = groups[g] || []).push(m); });
    A.shell('<h1>Price calculator</h1><p class="muted stock-sub">Eric’s prices, the same rules as the app on your iPhone.</p><div class="calc">' +
      '<div class="desk-col"><div class="card"><div class="calc-label">Model</div>' + Object.keys(groups).map(function (g) { return '<div class="model-row">' + groups[g].map(function (m) { return '<button type="button" class="chip" data-cm="' + m.name + '">' + m.name.replace('iPhone ', '') + '</button>'; }).join('') + '</div>'; }).join('') +
      '<div class="calc-note">No 16e, Air or 17s: Eric has no prices for them.</div></div>' +
      '<div class="card"><div class="calc-label">Storage</div><div class="chips" id="c-storage"></div></div>' +
      '<div class="card"><div class="calc-label">What’s wrong with it</div><div class="fault-grid" id="c-faults">' + C.faults.map(function (f) { return '<button type="button" class="chip fchip" data-cf="' + f.id + '"><span>' + A.esc(f.title) + '</span><small></small></button>'; }).join('') + '</div><button type="button" class="link" id="c-clear">Clear faults</button></div></div>' +
      '<div class="desk-col result"><div class="card"><div class="stage big" id="c-art"></div><div class="c-name" id="c-name"></div>' +
      '<div class="c-eric"><div class="calc-label">Eric’s price</div><div class="c-big" id="c-price"></div><div class="calc-note" id="c-source"></div></div>' +
      '<div class="c-zones"><div class="max"><span>Your max</span><b id="c-max"></b></div><div><span>Open at</span><b id="c-open"></b></div></div>' +
      '<div class="c-rows" id="c-rows"></div>' +
      '<div class="c-target"><label for="c-target">Target profit <b id="c-tv"></b></label><input id="c-target" type="range" min="50" max="500" step="10"><div class="calc-note" id="c-tnote"></div></div></div>' +
      '<div class="card" id="c-msgbox"><div class="calc-label">Message to the seller</div><div class="chips" id="c-tones">' + C.tones.map(function (t) { return '<button type="button" class="chip" data-ct="' + t + '">' + t + '</button>'; }).join('') + '</div><div class="c-msg" id="c-msg"></div><button type="button" id="c-copy">' + svg('copy') + '<span>Copy message</span></button></div></div></div>');
    A.all('[data-cm]').forEach(function (b) { b.onclick = function () { calc.model = b.getAttribute('data-cm'); var m = C.models.filter(function (x) { return x.name === calc.model; })[0]; if (m.storage.indexOf(calc.gb) < 0) calc.gb = m.storage[0]; calc.faults = []; paintCalc(); }; });
    A.all('[data-cf]').forEach(function (b) { b.onclick = function () { var f = b.getAttribute('data-cf'), i = calc.faults.indexOf(f); if (i < 0) calc.faults.push(f); else calc.faults.splice(i, 1); paintCalc(); }; });
    A.all('[data-ct]').forEach(function (b) { b.onclick = function () { calc.tone = b.getAttribute('data-ct'); localStorage.setItem('calcTone', calc.tone); paintCalc(); }; });
    document.getElementById('c-clear').onclick = function () { calc.faults = []; paintCalc(); };
    document.getElementById('c-target').oninput = function () { calc.target = +this.value; paintCalc(); };
    document.getElementById('c-copy').onclick = function () {
      var b = this, text = document.getElementById('c-msg').textContent;
      navigator.clipboard.writeText(text).then(function () { b.classList.add('done'); b.querySelector('span').textContent = 'Copied'; setTimeout(function () { b.classList.remove('done'); b.querySelector('span').textContent = 'Copy message'; }, 1400); },
        function () { b.querySelector('span').textContent = 'Select the words and press ⌘C'; });
    };
    paintCalc();
  };
  function paintCalc() {
    var C = window.C4PCalc, $ = function (id) { return document.getElementById(id); };
    if (!C || !$('c-art')) return;
    var m = C.models.filter(function (x) { return x.name === calc.model; })[0];
    var target = calc.target == null ? C.target : calc.target;
    var q = C.quote(calc.model, calc.gb, calc.faults, target, calc.tone);
    var titles = C.faults.filter(function (f) { return calc.faults.indexOf(f.id) > -1; }).map(function (f) { return f.title; });
    A.all('[data-cm]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-cm') === calc.model); });
    A.all('[data-ct]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-ct') === calc.tone); });
    $('c-storage').innerHTML = m.storage.map(function (g) { return '<button type="button" class="chip' + (g === calc.gb ? ' on' : '') + '" data-cs="' + g + '">' + gbText(g) + '</button>'; }).join('');
    A.all('[data-cs]').forEach(function (b) { b.onclick = function () { calc.gb = +b.getAttribute('data-cs'); paintCalc(); }; });
    A.all('[data-cf]').forEach(function (b) { var id = b.getAttribute('data-cf'), off = q.offs[id]; b.classList.toggle('bad', calc.faults.indexOf(id) > -1); b.querySelector('small').textContent = off > 0 ? '-' + money(off * 100) : 'no change'; });
    var picture = calc.model + '|' + titles.join(',');
    if ($('c-art').dataset.p !== picture) { $('c-art').dataset.p = picture; $('c-art').innerHTML = art(calc.model, '', titles, { front: true }); }
    $('c-name').textContent = calc.model + ' · ' + gbText(calc.gb);
    if (q.passes) $('c-price').textContent = 'Pass'; else roll($('c-price'), q.price, true);
    $('c-source').textContent = q.source;
    if (q.worth) { roll($('c-max'), q.max, true); roll($('c-open'), q.open, true); } else { $('c-max').textContent = '-'; $('c-open').textContent = '-'; }
    $('c-rows').innerHTML = q.rows.map(function (r) { return '<div><span>' + A.esc(r.label) + '</span><b>' + r.amount + '</b></div>'; }).join('');
    $('c-target').value = target;
    $('c-tv').textContent = money(target * 100);
    $('c-tnote').textContent = target === C.target ? 'Same as your iPhone.' : 'Just for now. Your iPhone is set to ' + money(C.target * 100) + '.';
    $('c-msgbox').hidden = !q.worth;
    $('c-msg').textContent = q.message;
  }
  window.addEventListener('c4pcalc', function () { if (on()) { drawSide(); if (A.current() === 'ocalc') A.go('ocalc', undefined, true); } });

  // ---------- staying up to date: the laptop window stays open for hours, so fetch again every minute ----------
  var busy = false;
  async function refresh(byHand, button) {
    if (busy || !A.session() || (!byHand && (document.hidden || !navigator.onLine || A.typingNow()))) return;
    busy = true; if (button) button.classList.add('spinning');
    try {
      await A.refreshPhones();
      if ((A.current() === 'ostock' || A.current() === 'otoday') && await loadStock()) A.go(A.current(), undefined, true);
    } catch (e) { /* offline: the app's own banner says so */ }
    busy = false; if (button) button.classList.remove('spinning');
  }
  setInterval(function () { if (on()) refresh(false); }, 60000);
  window.addEventListener('focus', function () { if (on()) refresh(false); });
  window.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'f' && on()) { e.preventDefault(); A.go('osearch'); } });
  window.C4PDesk = { go: function (v) { if (on()) A.go(v); }, book: function () { if (on()) { window.__bookFor = 'me'; A.go('obook'); } }, refresh: function () { refresh(true); } };

  // the app resets the class on every redraw, even one that leaves the screen as it was
  new MutationObserver(arrange).observe($app, { childList: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(arrange).observe(document.getElementById('tabs'), { childList: true, attributes: true });
  wide.addEventListener('change', function () { if (A.session() && A.current()) { document.body.classList.toggle('desk', on()); A.go(A.current(), undefined, true); } });
  arrange();
})();
