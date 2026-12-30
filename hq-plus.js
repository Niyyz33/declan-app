// HQ extras, loaded only by hq.html: the Money screen, search over everything, and reading a pasted chat into a booking.
// Libraries (bundled in vendor/hq-extras.min.js): number-flow (MIT), canvas-confetti (ISC), chrono-node (MIT), Fuse.js (Apache-2.0).
(function (root) {
  'use strict';
  var TZ = 'Australia/Brisbane';

  // ---------- pure rules (tested by hq-plus.test.js) ----------
  function dayKey(iso) { return new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }); }
  function addDays(key, n) { var d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function monday(key) { var d = new Date(key + 'T12:00:00Z'); return addDays(key, -((d.getUTCDay() + 6) % 7)); }
  // profit = sale price minus what was paid (not ads, postage or partner commission)
  function summarise(rows, nowIso) {
    var today = dayKey(nowIso), week = monday(today), month = today.slice(0, 7);
    var lastMonth = addDays(month + '-01', -1).slice(0, 7), sameDay = today.slice(8);
    var out = { month: 0, lastMonthToDate: 0, soldMonth: 0, weeks: [], owed: [], owedCents: 0, stock: 0, stockCents: 0, old: [] };
    for (var i = 7; i >= 0; i--) out.weeks.push({ start: addDays(week, -7 * i), cents: 0, n: 0 });
    var owed = {};
    (rows || []).forEach(function (r) {
      var cost = r.purchase_cost_cents || 0;
      if (r.status === 'in_stock') {
        var days = Math.max(0, Math.round((new Date(today) - new Date(dayKey(r.purchased_at))) / 86400000));
        out.stock++; out.stockCents += cost; if (days > 14) out.old.push({ r: r, days: days });
        return;
      }
      if (r.sold_price_cents == null) return;
      var at = r.sold_at || r.shipped_at; if (!at) return;
      var k = dayKey(at), profit = r.sold_price_cents - cost;
      if (k.slice(0, 7) === month) { out.month += profit; out.soldMonth++; }
      if (k.slice(0, 7) === lastMonth && k.slice(8) <= sameDay) out.lastMonthToDate += profit;
      var w = out.weeks.filter(function (x) { return x.start === monday(k); })[0]; if (w) { w.cents += profit; w.n++; }
      if (r.sold_paid === false) {
        var who = r.sold_platform || 'someone', o = owed[who] || (owed[who] = { who: who, cents: 0, n: 0, since: k });
        o.cents += r.sold_price_cents; o.n++; if (k < o.since) o.since = k; out.owedCents += r.sold_price_cents;
      }
    });
    out.owed = Object.keys(owed).map(function (k) { var o = owed[k]; o.days = Math.round((new Date(today) - new Date(o.since)) / 86400000); return o; }).sort(function (a, b) { return b.cents - a.cents; });
    out.old.sort(function (a, b) { return b.days - a.days; });
    return out;
  }

  // "tomorrow 4pm at Stockland, 0412 345 678, $250 for my 14 pro 128gb" -> booking fields
  function readChat(text, now, chrono) {
    var t = String(text || ''), out = {};
    chrono = chrono || (root.HQX && root.HQX.chrono);
    var ph = /(?:\+?61[\s-]?4|\b04)(?:[\s-]?\d){8}\b/.exec(t);
    if (ph) { out.phone = ph[0].replace(/[\s-]/g, '').replace(/^\+?61/, '0'); t = t.replace(ph[0], ' '); }
    var pr = t.match(/\$\s?\d{2,4}\b/g); if (pr) out.price = pr[pr.length - 1].replace(/\D/g, '');
    var gb = /\b(64|128|256|512)\s?gb\b|\b1\s?tb\b/i.exec(t); if (gb) out.storage = gb[1] ? +gb[1] : 1024;
    var mo = /\b(iphone\s*)?(1[1-7]|x[rs]|se)(\s*pro\s*max|\s*pm\b|\s*pro\b|\s*p\b|\s*plus\b|\s*mini\b|\s*air\b|e\b)?/gi, mm;
    while ((mm = mo.exec(t))) {
      if (!mm[1] && !mm[3]) continue; // a bare number is a time or a price, not a phone
      if (!mm[1] && /^se$/i.test(mm[2])) continue; // "see" is not an iPhone SE
      var tail = String(mm[3] || '').replace(/\s/g, '').toLowerCase();
      var suf = tail === 'promax' || tail === 'pm' ? ' Pro Max' : tail === 'pro' || tail === 'p' ? ' Pro' : tail === 'plus' ? ' Plus' : tail === 'mini' ? ' mini' : tail === 'air' ? ' Air' : tail === 'e' ? 'e' : '';
      if (tail === 'pm' && !mm[1] && /\s/.test(mm[3]) && (mm[2] === '11' || mm[2] === '12')) continue; // "11 pm" is a time, "13 pm" is a phone
      var num = /^\d/.test(mm[2]) ? mm[2] : mm[2].toUpperCase();
      out.model = 'iPhone ' + num + suf; break;
    }
    var place = /\b(?:[Aa]t|[Oo]utside|[Nn]ear)\s+((?:[A-Z][\w'’&]*)(?:\s+(?:[A-Z][\w'’&]*|food court|car ?park|station))*)/.exec(t);
    if (place && !/^(Am|Pm|I)$/.test(place[1])) out.place = place[1];
    if (chrono) {
      var clean = t.replace(/\barvo\b/gi, 'afternoon').replace(/\$\s?\d+/g, ' ').replace(/\b(64|128|256|512)\s?gb\b|\b1\s?tb\b/gi, ' ').replace(/iphone\s*\d+\s*(pro\s*max|pro|plus|mini)?/gi, ' ');
      // "today" and "tomorrow" mean Brisbane's, even when the phone is overseas; later messages override earlier ones
      var found = chrono.parse(clean, { instant: now || new Date(), timezone: 600 }, { forwardDate: true });
      var isDay = function (r) { return r.start.isCertain('day') || r.start.isCertain('weekday'); };
      var time = found.filter(function (r) { return r.start.isCertain('hour'); }).pop();
      var day = time && isDay(time) ? time : found.filter(isDay).pop();
      if (time) {
        var d = (day || time).start, hour = time.start.get('hour'), min = time.start.get('minute') || 0;
        if (!time.start.isCertain('meridiem') && hour >= 1 && hour <= 7) hour += 12; // nobody meets at 3 in the morning
        if (time.start.isCertain('meridiem') && !/\d\s*[ap]\.?m/i.test(time.text) && hour >= 1 && hour <= 7) hour += 12;
        var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
        out.when = d.get('year') + '-' + p2(d.get('month')) + '-' + p2(d.get('day')) + 'T' + p2(hour) + ':' + p2(min);
      }
    }
    return out;
  }

  // the days of a month laid out Monday first; blanks before the 1st
  function monthGrid(ym) {
    var first = ym + '-01', lead = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7, out = [];
    for (var i = 0; i < lead; i++) out.push(null);
    for (var k = first; k.slice(0, 7) === ym; k = addDays(k, 1)) out.push(k);
    return out;
  }
  function addMonths(ym, n) { var d = new Date(ym + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { summarise: summarise, readChat: readChat, monday: monday, monthGrid: monthGrid, addMonths: addMonths }; return; }

  // ---------- screens ----------
  var A = root.APP, X = root.HQX, esc = A.esc, $ = A.$, all = A.all;
  var money = A.load('moneyrows', null), goal = A.load('goal', 0), loading = false, rolled = false, query = '', buyers = [];
  var cash = function (c) { return (c < 0 ? '−$' : '$') + Math.abs(Math.round(c / 100)).toLocaleString('en-AU'); };
  var shortDay = function (k) { return new Date(k + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'short' }); };
  var cap = function (s) { s = String(s || ''); return s === 'ebay' ? 'eBay' : s.charAt(0).toUpperCase() + s.slice(1); };
  function phoneName(r) { return String(r.phone_model || '') + (r.storage_gb ? ' ' + (r.storage_gb >= 1024 ? r.storage_gb / 1024 + 'TB' : r.storage_gb + 'GB') : ''); }

  async function load(force) {
    var sb = A.sb(); if (!sb || !A.session() || !navigator.onLine || loading || !A.isOwner()) return;
    if (!force && money && Date.now() - money.at < 120000) return;
    loading = true;
    try {
      var r = await sb.functions.invoke('stock', { body: { action: 'money' } });
      if (!r.error && r.data && Array.isArray(r.data.rows)) {
        var before = money && JSON.stringify(money.rows);
        money = { at: Date.now(), rows: r.data.rows }; A.save('moneyrows', money);
        if (JSON.stringify(money.rows) !== before && ['otoday', 'omoney'].indexOf(A.current()) > -1 && !A.typingNow()) A.go(A.current(), undefined, true);
      }
      var g = await sb.from('owner_settings').select('value').eq('key', 'profit_goal_week').maybeSingle();
      if (!g.error && g.data && +g.data.value !== goal) { goal = +g.data.value; A.save('goal', goal); }
    } catch (e) { /* offline: keep what we have */ }
    loading = false;
  }

  // a number that rolls up into place (number-flow); plain text if the element is missing
  function roll(el, cents) {
    if (!el) return;
    if (!root.customElements || !customElements.get('number-flow')) { el.textContent = cash(cents); return; }
    var n = document.createElement('number-flow');
    n.locales = 'en-AU'; n.format = { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 };
    el.textContent = ''; el.appendChild(n);
    if (rolled) n.update(Math.round(cents / 100));
    else { n.update(0); setTimeout(function () { n.update(Math.round(cents / 100)); }, 120); }
  }
  function bars(weeks, tall) {
    var max = Math.max.apply(null, weeks.map(function (w) { return Math.abs(w.cents); }).concat([1]));
    return '<div class="bars' + (tall ? ' tall' : '') + '">' + weeks.map(function (w, i) {
      var h = Math.max(4, Math.round(Math.abs(w.cents) / max * 100));
      return tall ? '<button type="button" class="barcol' + (i === weeks.length - 1 ? ' now' : '') + '" data-week="' + i + '" aria-label="Week of ' + shortDay(w.start) + ', ' + cash(w.cents) + '"><i style="height:' + h + '%"></i><span>' + new Date(w.start + 'T12:00:00Z').getUTCDate() + '</span></button>'
        : '<i class="' + (i === weeks.length - 1 ? 'now' : '') + '" style="height:' + h + '%"></i>';
    }).join('') + '</div>';
  }

  function searchButton() { return '<div class="headbtns fixed"><button type="button" class="secondary searchbtn tocal" aria-label="Calendar"><svg class="ic" viewBox="0 0 24 24"><path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/></svg></button><button type="button" class="secondary searchbtn" id="gosearch" aria-label="Search everything"><svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button></div>'; }
  function strip() {
    if (!money) return '<div id="moneystrip"></div>'; // nothing to show until the sales have loaded
    var s = summarise(money.rows, new Date().toISOString()), w = s.weeks[s.weeks.length - 1];
    return '<div id="moneystrip"><div class="card tap strip" id="gomoney"><div class="strip-l"><span class="muted">Profit this week</span><b class="strip-n" id="stripn">' + cash(w.cents) + '</b>' +
      '<span class="muted">' + (s.owedCents ? cash(s.owedCents) + ' owed to you' : w.n + (w.n === 1 ? ' sale' : ' sales')) + '</span></div>' + bars(s.weeks, false) + '</div></div>';
  }
  function bindToday() {
    if ($('gosearch')) $('gosearch').onclick = function () { query = ''; A.go('osearch'); };
    if ($('gomoney')) { $('gomoney').onclick = function () { A.go('omoney'); }; var s = summarise(money.rows, new Date().toISOString()); roll($('stripn'), s.weeks[s.weeks.length - 1].cents); rolled = true; }
    load();
  }

  A.VIEWS.omoney = function () {
    if (!money) { A.shell('<h1>Money</h1><div class="card skel" style="height:140px"></div><div class="card skel" style="height:200px"></div><button class="secondary" id="mback">Back to Today</button>'); $('mback').onclick = function () { A.go('otoday'); }; load(true); return; }
    var s = summarise(money.rows, new Date().toISOString()), week = s.weeks[s.weeks.length - 1], diff = s.month - s.lastMonthToDate;
    var monthName = new Date().toLocaleDateString('en-AU', { timeZone: TZ, month: 'long' });
    var pct = goal ? Math.max(0, Math.min(100, Math.round(week.cents / goal * 100))) : 0;
    A.shell('<h1>Money</h1>' +
      '<div class="card hero"><span class="muted">Profit in ' + monthName + '</span><div class="hero-n" id="heron">' + cash(s.month) + '</div>' +
      '<div class="' + (diff >= 0 ? 'ok' : 'err') + '" style="margin-top:0">' + (diff >= 0 ? '↑ ' : '↓ ') + cash(Math.abs(diff)) + (diff >= 0 ? ' more' : ' less') + ' than this time last month</div>' +
      '<div class="muted">' + s.soldMonth + ' sold. Sale price minus what you paid.</div></div>' +
      '<div class="card"><div class="row between"><b>Last 8 weeks</b><span class="muted fixed" id="weektxt">This week ' + cash(week.cents) + '</span></div>' + bars(s.weeks, true) + '</div>' +
      '<div class="card"><div class="row between"><b>Weekly goal</b><button type="button" class="link fixed" id="setgoal">' + (goal ? 'Change' : 'Set one') + '</button></div>' +
      (goal ? '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="muted">' + cash(week.cents) + ' of ' + cash(goal) + (week.cents >= goal ? '. Done for the week.' : ', ' + cash(goal - week.cents) + ' to go.') + '</div>' : '<div class="muted">Pick a profit number to chase each week.</div>') + '</div>' +
      '<h2>Owed to you</h2>' + (s.owed.length ? s.owed.map(function (o) { return '<div class="card"><div class="row between"><b>' + esc(cap(o.who)) + '</b><b class="fixed">' + cash(o.cents) + '</b></div><div class="muted">' + o.n + (o.n === 1 ? ' phone' : ' phones') + ', ' + (o.days === 0 ? 'from today' : 'oldest ' + o.days + (o.days === 1 ? ' day ago' : ' days ago')) + '. Mark it paid in your iPhone app.</div></div>'; }).join('') : '<div class="empty slim">Nobody owes you anything.</div>') +
      '<h2>Stock</h2><div class="stats two"><div class="stat"><b>' + s.stock + '</b><span>in stock</span></div><div class="stat"><b>' + cash(s.stockCents) + '</b><span>tied up in it</span></div></div>' +
      (s.old.length ? '<div class="card"><b>Sitting over 2 weeks (' + s.old.length + ')</b>' + s.old.slice(0, 8).map(function (o) { return '<div class="oldrow"><span>' + esc(phoneName(o.r)) + (o.r.colour ? ' ' + esc(String(o.r.colour).trim()) : '') + '<small>Paid ' + cash(o.r.purchase_cost_cents || 0) + '</small></span><b class="fixed">' + o.days + ' days</b></div>'; }).join('') + (s.old.length > 8 ? '<div class="muted">+ ' + (s.old.length - 8) + ' more</div>' : '') + '</div>' : '<div class="empty slim">Nothing has sat longer than 2 weeks.</div>') +
      '<div class="gap"></div><button class="secondary" id="mback">Back to Today</button>');
    roll($('heron'), s.month); rolled = true;
    all('[data-week]').forEach(function (b) { b.onclick = function () { var w = s.weeks[+b.getAttribute('data-week')]; $('weektxt').textContent = shortDay(w.start) + ' week ' + cash(w.cents) + ' · ' + w.n + ' sold'; all('[data-week]').forEach(function (x) { x.classList.toggle('now', x === b); }); }; });
    $('setgoal').onclick = async function () {
      var v = prompt('Weekly profit goal in dollars', goal ? String(goal / 100) : ''); if (v === null) return;
      var n = Math.round(parseFloat(v.replace(/[^0-9.]/g, '')) * 100) || 0; goal = n; A.save('goal', goal); A.go('omoney', undefined, true);
      var r = await A.sb().from('owner_settings').upsert({ key: 'profit_goal_week', value: String(n) }, { onConflict: 'key' });
      if (r.error) A.toast('Saved on this phone only');
    };
    $('mback').onclick = function () { A.go('otoday'); };
    load();
  };

  // ---------- calendar: every booking on a month, tap a day ----------
  var calMonth = null, calDay = null;
  A.VIEWS.ocal = function () {
    if (root.__calDay) { calDay = root.__calDay; calMonth = calDay.slice(0, 7); root.__calDay = null; }
    var today = dayKey(new Date().toISOString());
    if (!calDay) calDay = today; if (!calMonth) calMonth = calDay.slice(0, 7);
    var byDay = {};
    A.meetups().forEach(function (m) {
      var p = A.partnerById(m.partner_id); if (!p || m.status === 'cancelled') return;
      var tz = A.meetTz(m.location, p.timezone || TZ), k = new Date(m.starts_at).toLocaleDateString('en-CA', { timeZone: tz });
      (byDay[k] = byDay[k] || []).push({ m: m, p: p, tz: tz });
    });
    var title = new Date(calMonth + '-15T12:00:00Z').toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    var list = (byDay[calDay] || []).slice().sort(function (a, b) { return new Date(a.m.starts_at) - new Date(b.m.starts_at); });
    var cells = monthGrid(calMonth).map(function (k) {
      if (!k) return '<span></span>';
      var day = byDay[k] || [];
      return '<button type="button" class="calday' + (k === calDay ? ' sel' : '') + (k === today ? ' today' : '') + (k < today ? ' past' : '') + '" data-day="' + k + '" aria-label="' + shortDay(k) + ', ' + day.length + ' booked"><b>' + +k.slice(8) + '</b><em>' +
        day.slice(0, 4).map(function (x) { return '<i class="' + (x.p.role === 'owner' ? 'you' : 'them') + '"></i>'; }).join('') + '</em></button>';
    }).join('');
    // the legend names only the partners who have something on the calendar
    var names = []; Object.keys(byDay).forEach(function (k) { byDay[k].forEach(function (x) { var n = String(x.p.name).split(' ')[0]; if (x.p.role !== 'owner' && names.indexOf(n) < 0) names.push(n); }); });
    var cards = list.map(function (x) {
      var m = x.m, sale = m.kind === 'sell', future = new Date(m.starts_at).getTime() > Date.now(), key = A.bookedKey(m), sent = false;
      try { sent = !!localStorage.getItem(key); } catch (e) { /* private mode */ }
      var done = { bought: sale ? 'Sold' : 'Bought', no_show: 'No show', no_sale: 'No sale' }[m.status] || '';
      var send = m.status === 'booked' && future && m.seller_contact && A.newTexts(m) ? '<a class="btnlink' + (sent ? '' : ' green') + '" data-booked="' + key + '" href="' + A.smsTo(A.telFor(m.seller_contact), A.bookedText(m)) + '">' + (sent ? 'Send again' : 'Send link') + '</a>' : '';
      return '<div class="card cal-item" id="mu-' + m.id + '"><div class="row between"><b class="cal-time">' + new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: x.tz, hour: 'numeric', minute: '2-digit' }) + '</b><span class="tag fixed ' + (x.p.role === 'owner' ? 'you' : 'them') + '">' + esc(x.p.role === 'owner' ? 'You' : String(x.p.name).split(' ')[0]) + '</span></div>' +
        '<div class="cal-who">' + esc(m.seller_name) + ' · ' + (sale ? 'selling ' : '') + esc(m.model || '') + '</div><div class="muted">' + esc([m.location, done].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="cal-acts"><button type="button" class="secondary" data-calgo="' + m.id + '">' + (m.status === 'booked' ? 'Change' : 'Open') + '</button>' + send + (m.seller_contact ? '<a class="btnlink" href="tel:' + A.telFor(m.seller_contact) + '">Call</a>' : '') + '</div></div>';
    }).join('');
    A.shell('<h1>Calendar</h1><div class="card cal"><div class="row between"><button type="button" class="secondary calnav fixed" data-month="-1" aria-label="Month before">‹</button><button type="button" class="link caltitle" id="caltoday">' + title + '</button><button type="button" class="secondary calnav fixed" data-month="1" aria-label="Month after">›</button></div>' +
      '<div class="calgrid">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (d) { return '<span class="calhead">' + d + '</span>'; }).join('') + cells + '</div>' +
      '<div class="callegend"><span><i class="you"></i>You</span><span><i class="them"></i>' + esc(names.length === 1 ? names[0] : 'Partners') + '</span></div></div>' +
      '<h2>' + new Date(calDay + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + (calDay === today ? ' · today' : '') + '</h2>' +
      (cards || '<div class="empty slim">Nothing booked this day.</div>') + '<div class="gap"></div><button class="secondary" id="calback">Back to Today</button>');
    all('[data-day]').forEach(function (b) { b.onclick = function () { calDay = b.getAttribute('data-day'); A.go('ocal', undefined, true); }; });
    all('[data-month]').forEach(function (b) { b.onclick = function () { calMonth = addMonths(calMonth, +b.getAttribute('data-month')); calDay = calMonth === today.slice(0, 7) ? today : calMonth + '-01'; A.go('ocal', undefined, true); }; });
    $('caltoday').onclick = function () { calDay = today; calMonth = today.slice(0, 7); A.go('ocal', undefined, true); };
    all('[data-calgo]').forEach(function (b) { b.onclick = function () { A.go('obook', b.getAttribute('data-calgo')); }; });
    $('calback').onclick = function () { A.go('otoday'); };
  };
  // the calendar button sits on Today, Mine and Partners
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.tocal')) { calDay = calMonth = null; A.go('ocal'); } });

  // ---------- search everything ----------
  function things() {
    var out = [], who = {}; A.partners().forEach(function (p) { who[p.id] = p.role === 'owner' ? 'You' : String(p.name).split(' ')[0]; });
    A.meetups().forEach(function (m) { out.push({ kind: 'Meetups', title: m.seller_name + ' · ' + (m.model || ''), sub: [A.fmtWhen(m.starts_at, m.partner_id, m.location), who[m.partner_id], m.location].filter(Boolean).join(' · '), text: [m.seller_name, m.model, m.location, m.notes, m.seller_contact].join(' '), at: +new Date(m.starts_at), open: function () { A.go('obook', m.id); } }); });
    ((money && money.rows) || []).forEach(function (r) { out.push({ kind: 'Your phones', title: phoneName(r) + (r.colour ? ' ' + String(r.colour).trim() : ''), sub: r.status === 'in_stock' ? 'In stock · paid ' + cash(r.purchase_cost_cents || 0) : (r.sold_platform === 'cash' ? 'Sold for cash' : 'Sold to ' + cap(r.sold_platform || 'someone')) + ' for ' + cash(r.sold_price_cents || 0) + (r.sold_paid === false ? ' · not paid' : ''), text: [phoneName(r), r.colour, r.sold_platform, r.status === 'in_stock' ? 'in stock' : 'sold'].join(' '), at: +new Date(r.sold_at || r.purchased_at), open: function () { A.go('omoney'); } }); });
    A.phones().forEach(function (p) { out.push({ kind: 'Partner phones', title: (p.model || '') + (p.colour ? ' ' + p.colour : ''), sub: [who[p.partner_id], p.status, p.price_paid_cents != null ? 'paid ' + cash(p.price_paid_cents) : ''].filter(Boolean).join(' · '), text: [p.model, p.colour, p.notes, who[p.partner_id], p.status].join(' '), at: +new Date(p.bought_at || p.created_at || 0), open: function () { A.go('phones'); } }); });
    buyers.forEach(function (b) { out.push({ kind: 'Buyers', title: b.name, sub: [b.wants, b.city, b.phone].filter(Boolean).join(' · '), text: [b.name, b.wants, b.city, b.phone, b.note].join(' '), at: 0, open: function () { A.go('buyers'); } }); });
    A.deals().forEach(function (d) { out.push({ kind: 'Deals', title: (d.model || d.title || 'iPhone') + (d.asking ? ' · $' + d.asking : ''), sub: [d.seller_name, d.suburb, d.status].filter(Boolean).join(' · '), text: [d.model, d.title, d.seller_name, d.suburb].join(' '), at: +new Date(d.found_at || 0), open: function () { A.go('odeals'); } }); });
    return out;
  }
  A.VIEWS.osearch = function () {
    A.shell('<h1>Search</h1><input id="q" type="search" autocomplete="off" autocapitalize="none" placeholder="Name, number, phone or place" value="' + esc(query) + '"><div id="found"></div><div class="gap"></div><button class="secondary" id="sback">Back to Today</button>');
    var list = things(), fuse = new X.Fuse(list, { keys: ['text'], threshold: 0.3, ignoreLocation: true, useTokenSearch: false }), hits = [];
    var draw = function () {
      var q = query.trim(), digits = q.replace(/\D/g, '');
      if (q.length < 2) { $('found').innerHTML = '<div class="empty">Type two letters or more.</div>'; return; }
      // phone numbers and whole words match exactly first; near spellings fill in after
      var words = q.toLowerCase().split(/\s+/);
      var exact = list.filter(function (x) { var t = x.text.toLowerCase(); return digits.length >= 4 && /^[\d\s+]+$/.test(q) ? t.replace(/\D/g, '').indexOf(digits.replace(/^61/, '0')) > -1 : words.every(function (w) { return t.indexOf(w) > -1; }); });
      hits = (exact.length ? exact : fuse.search(q).map(function (r) { return r.item; })).slice().sort(function (a, b) { return b.at - a.at; });
      var groups = {}; hits.forEach(function (h, i) { (groups[h.kind] = groups[h.kind] || []).push(i); });
      $('found').innerHTML = hits.length ? Object.keys(groups).map(function (k) { return '<h2>' + k + ' (' + groups[k].length + ')</h2>' + groups[k].slice(0, 8).map(function (i) { return '<button type="button" class="secondary hit" data-hit="' + i + '"><b>' + esc(hits[i].title) + '</b><span>' + esc(hits[i].sub) + '</span></button>'; }).join(''); }).join('') : '<div class="empty">Nothing matches that.</div>';
      all('[data-hit]').forEach(function (b) { b.onclick = function () { hits[+b.getAttribute('data-hit')].open(); }; });
    };
    $('q').oninput = function () { query = this.value; draw(); };
    $('sback').onclick = function () { A.go('otoday'); };
    draw(); if (!query) setTimeout(function () { var q = $('q'); if (q) q.focus(); }, 60);
    var sb = A.sb(); if (sb && !buyers.length) sb.from('buyer_leads').select('name,phone,wants,city,note').limit(300).then(function (r) { if (!r.error && r.data && r.data.length && A.current() === 'osearch') { buyers = r.data; list = things(); fuse.setCollection(list); draw(); } });
    load();
  };

  // a small burst when something is marked bought or sold (green and white only)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-mans="bought"]');
    if (b && X && X.confetti) X.confetti({ particleCount: 70, spread: 65, startVelocity: 38, ticks: 130, origin: { y: 0.75 }, colors: ['#2fae5f', '#ffffff', '#8ff0ab'], disableForReducedMotion: true });
  }, true);

  root.HQPLUS = { searchButton: searchButton, strip: strip, bindToday: bindToday, readChat: function (t) { return readChat(t); }, load: load };
  if (A.current() === 'otoday') A.go('otoday', undefined, true); // Today may have drawn before this file arrived
})(typeof window !== 'undefined' ? window : this);
