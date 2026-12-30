// Consoles (Aston's, and Ethan's own): pickups Ethan books, what was paid, selling them, and the loan tally.
// Loaded by consoles.html (Aston's own app) and hq.html / deals.html (Ethan). The database works out commission and permissions (change-79.sql).
(function () {
  'use strict';
  // ---------- money (also run by consoles.test.js) ----------
  // Ethan's budget: Aston owes back every dollar sent, plus commission on consoles that have sold.
  // "cash" is what should still be in Aston's account: that total, less what is sitting in unsold consoles.
  function tally(rows, loans) {
    var t = { lent: 0, repaid: 0, commission: 0, toCome: 0, held: 0, profit: 0 };
    (loans || []).forEach(function (l) { if (l.kind === 'lent') t.lent += l.cents; else t.repaid += l.cents; });
    (rows || []).forEach(function (r) {
      if (r.status === 'bought') { t.held += r.paid_cents || 0; t.toCome += r.commission_cents || 0; }
      if (r.status === 'sold') { t.commission += r.commission_cents || 0; t.profit += (r.sold_cents || 0) - (r.paid_cents || 0) - (r.commission_cents || 0); }
    });
    t.owed = t.lent + t.commission - t.repaid;
    t.cash = t.owed - t.held;
    return t;
  }
  // Every change to what is owed, newest first, with the total after it.
  function history(rows, loans) {
    var d = function (c) { return '$' + (c / 100).toLocaleString('en-AU', { maximumFractionDigits: 2 }); }, ev = [], total = 0;
    (loans || []).forEach(function (l) { ev.push({ id: l.id, at: l.at, text: l.kind === 'lent' ? 'Money sent' : 'Paid back', change: l.kind === 'lent' ? l.cents : -l.cents }); });
    (rows || []).forEach(function (r) {
      if (r.status !== 'bought' && r.status !== 'sold') return;
      ev.push({ at: r.bought_at, text: 'Bought ' + r.model + ' for ' + d(r.paid_cents) + '. Money moved into the console, total unchanged', change: 0 });
      if (r.status === 'sold') ev.push({ at: r.sold_at, text: 'Sold ' + r.model + ' for ' + d(r.sold_cents) + '. Commission added', change: r.commission_cents || 0 });
    });
    ev.sort(function (a, b) { return new Date(a.at || 0) - new Date(b.at || 0); });
    ev.forEach(function (e) { total += e.change; e.total = total; });
    return ev.reverse();
  }
  function modelFromText(t) {
    var s = String(t || '').toLowerCase(), digital = /digital/.test(s);
    if (/switch/.test(s)) return /switch\s*2/.test(s) ? 'Switch 2' : /oled/.test(s) ? 'Switch OLED' : /lite/.test(s) ? 'Switch Lite' : 'Switch';
    if (/xbox|series\s*[sx]\b/.test(s)) {
      if (/series\s*s\b/.test(s)) return /1\s*tb/.test(s) ? 'Xbox Series S 1TB' : 'Xbox Series S 512GB';
      return /series\s*x\b/.test(s) ? (digital ? 'Xbox Series X Digital' : 'Xbox Series X') : '';
    }
    if (/ps\s*5|playstation\s*5/.test(s)) return /\bpro\b/.test(s) ? 'PS5 Pro' : /slim/.test(s) ? (digital ? 'PS5 Slim Digital' : 'PS5 Slim Disc') : digital ? 'PS5 Digital' : 'PS5 Disc';
    return '';
  }
  function isSwitch(m) { return /^Switch/.test(m); }
  function openListings(list, now, anyCity) {
    return (list || []).filter(function (d) {
      return (anyCity || /townsville/i.test(d.city || '')) && ['bought', 'skipped', 'gone'].indexOf(d.status) < 0 && !d.availability && !/^(auto-hidden|Phone shop)/.test(d.notes || '') &&
        now - new Date(d.found_at).getTime() < 30 * 86400000 && !!modelFromText((d.model || '') + ' ' + (d.title || ''));
    }).sort(function (a, b) { return new Date(b.found_at) - new Date(a.found_at); });
  }
  // the next profit target for the scoreboard, in cents
  // "I'm here", to the seller or buyer (their first name only, never a second person's name)
  function shortName(model) { return /^PS5/.test(model) ? 'PS5' : /^Xbox/.test(model) ? 'Xbox' : /^Switch/.test(model) ? 'Switch' : model; }
  function hereText(model, selling, name) { if (!selling) return 'Hey, I’m here for the ' + shortName(model) + '.'; var who = String(name || '').trim().split(/\s+/)[0]; return 'Hi' + (who ? ' ' + who : '') + ', I’m here ' + (selling ? 'with' : 'for') + ' the ' + model + ' now.'; }
  function nextGoal(cents) { var g = [100, 250, 500, 1000, 2000, 3500, 5000, 7500, 10000]; for (var i = 0; i < g.length; i++) if (cents < g[i] * 100) return g[i] * 100; return (Math.floor(cents / 500000) + 1) * 500000; }
  // the message asking for a Google review (business name only, never a second person's name, never anything offered for it)
  function reviewText(kind, name, link) {
    var who = String(name || '').trim().split(/\s+/)[0];
    return (kind === 'buy' ? 'Hi ' + (who || 'there') + ', thanks again for today.' : 'Thanks for buying, hope you enjoy it.') + ' If you were happy with how it went, a quick Google review would really help us out:\n' + link + '\n\nCash for Phones Townsville';
  }
  // Listing wording dictated by Ethan 29 Dec, same shape as the phone ones. Keep this structure.
  function fullName(model) {
    if (isSwitch(model)) return 'Nintendo ' + model;
    if (/^PS5/.test(model)) return 'PlayStation 5' + model.slice(3).replace(/Disc$/, 'Disc Edition').replace(/Digital$/, 'Digital Edition');
    return model.replace(/ (512GB|1TB)$/, '').replace(/Digital$/, 'Digital Edition');
  }
  function storageChoices(model) { return /^PS5/.test(model) ? (model === 'PS5 Pro' ? [] : ['825GB', '1TB']) : /Series S/.test(model) ? ['512GB', '1TB'] : /Series X/.test(model) ? ['1TB', '2TB'] : []; }
  function storageOf(model, x) {
    if (x.storage) return x.storage;
    if (model === 'PS5 Pro') return '2TB';
    if (/^PS5/.test(model)) return /Slim/.test(model) ? '1TB' : '825GB';
    var named = / (512GB|1TB)$/.exec(model);
    return named ? named[1] : /Series X/.test(model) ? '1TB' : '';
  }
  function listingTitle(model, x) { var st = storageOf(model, x); return fullName(model) + (st ? ' - ' + st : ''); }
  function listingText(model, x) {
    var inc = [];
    if (x.pads === 2) inc.push(isSwitch(model) ? 'an extra controller' : '2 controllers');
    else if (x.pads === 1) inc.push(isSwitch(model) ? 'the Joy-Cons' : '1 controller');
    if (x.dock && model !== 'Switch Lite') inc.push('the dock');
    if (x.cables) inc.push(isSwitch(model) ? 'the charger' : 'all cables');
    if (x.box) inc.push('the original box');
    var extra = String(x.extra || '').trim().replace(/[.,\s]+$/, '');
    if (extra) inc.push(extra);
    var games = String(x.games || '').trim().replace(/[.,\s]+$/, '');
    if (games) inc.push('games: ' + games);
    var lines = [listingTitle(model, x) + '.', ''];
    if (inc.length) lines.push('Comes with ' + (inc.length > 1 ? inc.slice(0, -1).join(', ') + ' and ' + inc[inc.length - 1] : inc[0]) + '.', '');
    lines.push('Has been factory reset and ready for the next user.', 'Will take your old iPhone as trade-in value towards it 🔄', '', 'Pickup located in Kirwan 4817.', 'Feel free to message me with any questions 😊');
    return lines.join('\n');
  }
  // the text Aston sends the seller an hour before: no name and no business, so it reads like a private buyer
  function confirmText(r, now) {
    var tz = { timeZone: /westfield\s+burwood|,\s*sydney\b/i.test(r.location || '') ? 'Australia/Sydney' : 'Australia/Brisbane' }, at = r.pickup_at ? new Date(r.pickup_at) : null, when = '';
    if (at) {
      var day = function (d) { return d.toLocaleDateString('en-AU', tz); };
      var d = day(at) === day(now) ? 'today' : day(at) === day(new Date(now.getTime() + 86400000)) ? 'tomorrow' : 'on ' + at.toLocaleDateString('en-AU', { timeZone: tz.timeZone, weekday: 'long', day: 'numeric', month: 'long' });
      when = ' ' + d + ' at ' + at.toLocaleTimeString('en-AU', { timeZone: tz.timeZone, hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');
    }
    var who = String(r.seller_name || '').trim().split(/\s+/)[0];
    return 'Hi ' + (who || 'there') + ', just confirming I’m still good to pick up the ' + r.model + when + (r.location ? ' at ' + r.location : '') + '. Does that still work for you?\n\nIf it could be charged or plugged in when I get there, that’d be great.';
  }
  function tradeOffer(valueCents, deductions) { var left = valueCents - (deductions || []).reduce(function (a, b) { return a + b; }, 0); return Math.max(0, Math.floor(left / 1000) * 1000); }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { tradeOffer: tradeOffer, shortName: shortName, openListings: openListings, hereText: hereText, nextGoal: nextGoal, reviewText: reviewText, history: history, tally: tally, modelFromText: modelFromText, listingText: listingText, listingTitle: listingTitle, confirmText: confirmText, openListings: openListings }; return; }

  // ---------- data ----------
  var A = window.APP, esc = A.esc, $ = A.$, all = A.all, VIEWS = A.VIEWS, go = A.go, shell = A.shell, money = A.money;
  var D = A.load('consoles', null) || { partners: [], prices: [], rows: [], loans: [] };
  var listings = null, bookKind = 'buy', saleId = '', opts = A.load('consoleopts', {}), open = {}, COPY = [], prefill = null, busy = false, chosen = null;
  function me() { var s = A.session(); return s && s.user ? s.user.id : null; }
  function isOwner() { return A.profile().role === 'owner'; }
  function mine() { var id = me(); return D.partners.filter(function (p) { return p.id === id; })[0] || null; }
  function selfP() { return { id: me(), name: 'Ethan', self: true }; }
  function partner() {
    if (!isOwner()) return mine();
    if (chosen && chosen === me()) return selfP();
    return D.partners.filter(function (p) { return p.id === chosen; })[0] || D.partners[0] || selfP();
  }
  function people() { return isOwner() ? D.partners.concat([selfP()]) : []; }
  function isSelf(p) { return !!(p && p.self); }
  function enabled() { return isOwner() ? !!me() : D.partners.length > 0 && !!mine(); }
  function price(m) { return D.prices.filter(function (p) { return p.model === m; })[0] || null; }
  function rowsFor(p, status) { return D.rows.filter(function (r) { return p && r.partner_id === p.id && (!status || r.status === status); }); }
  function totals(p) { return tally(rowsFor(p), D.loans.filter(function (l) { return p && l.partner_id === p.id; })); }
  function first(p) { return String((p && p.name) || 'Aston').split(' ')[0]; }

  async function refresh() {
    var sb = A.sb(); if (!sb || !me() || !navigator.onLine || busy) return false; busy = true;
    var changed = false;
    try {
      var p = await sb.from('partners').select('id,name').eq('consoles', true);
      if (!p.error) {
        var next = { partners: p.data || [], prices: D.prices, rows: D.rows, loans: D.loans };
        if (next.partners.length || isOwner()) {
          var r = await Promise.all([sb.from('console_prices').select('*').order('sort'), sb.from('partner_consoles').select('*').order('created_at', { ascending: false }).limit(300), sb.from('loan_entries').select('*').order('at', { ascending: false }).limit(500)]);
          if (!r[0].error) next.prices = r[0].data; if (!r[1].error) next.rows = r[1].data; if (!r[2].error) next.loans = r[2].data;
        } else { next.rows = []; next.loans = []; }
        changed = JSON.stringify(next) !== JSON.stringify(D); D = next; A.save('consoles', D);
      }
    } catch (e) { /* offline: keep what we have */ }
    busy = false; var firstLoad = !loaded; loaded = true;
    var v = A.current();
    if ((changed || (firstLoad && !enabled())) && !A.typingNow() && ['consoles', 'cpick', 'csell', 'cmoney', 'otoday'].indexOf(v) > -1) go(v, undefined, true);
    return changed;
  }

  // ---------- small card for the home screens ----------
  function card() {
    if (!enabled()) return '';
    var out = '';
    D.partners.forEach(function (p) {
      if (!isOwner() && p.id !== me()) return;
      var t = totals(p), pick = rowsFor(p, 'booked').length, held = rowsFor(p, 'bought').length;
      out += '<div class="card tap" data-consoles="' + p.id + '"><div class="row between"><b>' + esc(isOwner() ? first(p) + '’s consoles' : 'Consoles') + '</b><span class="muted fixed">' + pick + ' to pick up · ' + held + ' to sell</span></div>' +
        '<div class="muted" style="margin-top:4px">' + esc(owedLine(p, t)) + '</div></div>';
    });
    if (isOwner()) {
      var s = selfP(), pick = rowsFor(s, 'booked').length, held = rowsFor(s, 'bought').length;
      out += '<div class="card tap" data-consoles="' + s.id + '"><div class="row between"><b>Your consoles</b><span class="muted fixed">' + pick + ' to pick up · ' + held + ' to sell</span></div></div>';
    }
    return out;
  }
  // Ethan's own console pickups and sales on a given day (0 = today, 1 = tomorrow), for his Today screen
  function dayCards(offset) {
    if (!isOwner() || !me()) return '';
    var key = function (t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' }); }, day = key(Date.now() + offset * 86400000), out = [];
    rowsFor(selfP()).forEach(function (r) {
      var sale = r.status === 'bought' && r.sale_at, at = r.status === 'booked' ? r.pickup_at : sale ? r.sale_at : null;
      if (!at || key(at) !== day) return;
      out.push({ at: new Date(at).getTime(), html: '<div class="card tap" data-consoles="' + r.partner_id + '" data-crow="' + r.id + '"><div class="row between"><b>' + esc(clock(at, sale ? r.sale_location : r.location)) + (A.meetTz(sale ? r.sale_location : r.location, '') ? ' Sydney' : '') + ' · You</b><span class="pill ' + (sale ? 'received' : 'bought') + ' fixed">' + (sale ? 'Sell console' : 'Console') + '</span></div>' +
        '<div style="margin-top:4px;overflow-wrap:anywhere">' + esc([sale ? r.buyer_name : r.seller_name, r.model].filter(Boolean).join(' · ')) + '</div>' +
        (sale ? '' : '<div class="dealline">' + (r.agreed_cents != null ? 'Pay ' + money(r.agreed_cents) : 'No price saved') + '</div>' + (r.note ? '<div class="issueline"><b>Notes:</b> ' + esc(r.note) + '</div>' : '')) +
        '<div class="muted" style="overflow-wrap:anywhere">' + esc((sale ? r.sale_location : r.location) || '') + '</div></div>' });
    });
    return out.sort(function (a, b) { return a.at - b.at; }).map(function (x) { return x.html; }).join('');
  }
  function owedLine(p, t) {
    if (t.owed === 0) return 'Nothing owing';
    if (t.owed < 0) return (isOwner() ? 'You owe ' + first(p) + ' ' : 'Ethan owes you ') + money(-t.owed);
    return (isOwner() ? first(p) + ' owes you ' : 'You owe Ethan ') + money(t.owed);
  }
  document.addEventListener('click', function (e) { var c = e.target && e.target.closest ? e.target.closest('[data-consoles]') : null; if (!c) return; chosen = c.getAttribute('data-consoles') || null; window.__consoleFocus = c.getAttribute('data-crow'); go('consoles'); });

  // ---------- the screen ----------
  // simple line drawings, our own, one per kind of console
  var ART = {
    ps5: '<path d="M19 6c-5 1-7 8-6 36h6M29 6c5 1 7 8 6 36h-6"/><rect x="19" y="8" width="10" height="34" rx="2"/><path d="M15 44h18"/>',
    seriesx: '<rect x="13" y="6" width="22" height="36" rx="3"/><circle cx="24" cy="14" r="5"/><path d="M18 34h4"/>',
    seriess: '<rect x="6" y="14" width="36" height="20" rx="3"/><circle cx="30" cy="24" r="6"/><path d="M11 29h6"/>',
    'switch': '<rect x="14" y="12" width="20" height="24" rx="1"/><path d="M14 12h-4a6 6 0 0 0-6 6v12a6 6 0 0 0 6 6h4M34 12h4a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-4"/><circle cx="9" cy="19" r="2"/><circle cx="39" cy="29" r="2"/>'
  };
  function art(m) {
    var k = /^Switch/.test(m) ? 'switch' : /Series S/.test(m) ? 'seriess' : /Xbox/.test(m) ? 'seriesx' : 'ps5';
    return '<div class="art"><svg viewBox="0 0 48 48" aria-hidden="true">' + ART[k] + '</svg></div>';
  }
  function cover(url) { return /^https:\/\//.test(url || '') ? '<img class="cover" src="' + esc(url) + '" alt="Photo from the listing" referrerpolicy="no-referrer" onerror="this.remove()">' : ''; }
  // Facebook's photo links stop working after a few days, so a copy is saved with the booking
  async function keepPhoto(url) {
    if (!/^https:\/\//.test(url || '')) return null;
    try {
      var r = await fetch(url, { referrerPolicy: 'no-referrer' }); if (!r.ok) return url;
      var name = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.jpg', bucket = A.sb().storage.from('console-photos');
      var up = await bucket.upload(name, await r.blob(), { contentType: 'image/jpeg' });
      return up.error ? url : bucket.getPublicUrl(name).data.publicUrl;
    } catch (e) { return url; }
  }
  // ---- how to photograph a console for sale: our own simple drawings
  var PAD = function (x, y, k) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + (k || 1) + ')" d="M8 0h14c5 0 9 9 8 15-1 4-5 3-8-3H8c-3 6-7 7-8 3C-1 9 3 0 8 0zM6 6h6M9 3v6M20 5h1M23 8h1"/>'; };
  var CORD = function (x, y) { return '<path transform="translate(' + x + ' ' + y + ')" d="M2 6c0-8 20-8 20 0s-18 8-16 1 14-5 12 1M22 6l7 4M29 8v5"/>'; };
  var TABLE = '<rect x="2" y="2" width="116" height="80" rx="6" stroke-dasharray="4 4"/>';
  function shots(model) {
    var sw = /^Switch/.test(model), lite = model === 'Switch Lite', disc = /Disc|Series X$/.test(model);
    var flat = TABLE + (sw
      ? '<rect x="14" y="18" width="60" height="32" rx="6"/><rect x="26" y="22" width="36" height="24"/>' + CORD(20, 58) + '<rect x="84" y="24" width="20" height="40" rx="3"/>'
      : '<rect x="16" y="14" width="88" height="22" rx="4"/>' + PAD(22, 48, 1.2) + CORD(72, 52));
    var front = TABLE + (sw ? '<rect x="14" y="20" width="92" height="46" rx="8"/><rect x="32" y="26" width="56" height="34"/>' : '<rect x="12" y="28" width="96" height="28" rx="5"/><path d="M18 42h44M82 42h4M92 42h4"/>');
    var back = TABLE + (sw ? '<rect x="14" y="20" width="92" height="46" rx="8"/><path d="M32 20v46M88 20v46M44 58h32"/>' : '<rect x="12" y="28" width="96" height="28" rx="5"/><path d="M22 36h76M22 42h76M22 48h76"/>') + '<path d="M50 14c6-7 14-7 20 0M70 14l-6 0M70 14v-6"/>';
    var stand = '<path d="M6 76h108"/><path d="M50 8l22 6v62H50z"/><path d="M50 8l-12 8v56l12 4"/>' + (disc ? '<path d="M58 62h9"/>' : '');
    var extras = TABLE + (sw ? '<rect x="18" y="18" width="14" height="40" rx="7"/><rect x="38" y="18" width="14" height="40" rx="7"/>' + CORD(62, 30) + (lite ? '' : '<rect x="68" y="50" width="34" height="22" rx="3"/>') : PAD(16, 24, 1.6) + CORD(76, 36));
    var out = [['Everything together', 'Laid flat on a table: console, controller, cords and anything extra. All in the picture, in the middle. This is the cover photo.', flat]];
    if (sw) out.push(['Screen on', 'The console on its own, turned on.', front], ['Flip it over', 'The back.', back]);
    else out.push(['The front', 'The console on its own, lying flat.', front], ['Flip it over', 'The other side.', back], ['Standing up', disc ? 'On a slight angle, so the disc slot shows.' : 'On a slight angle, so you see the front and one side.', stand]);
    out.push([sw ? 'Joy-Cons and charger' : 'Controller and cords', sw ? 'And the dock and anything extra, if they come with it.' : 'And anything extra, if they come with it.', extras]);
    return out;
  }
  function photoGuide(model) {
    return '<ol class="shots">' + shots(model).map(function (x, i) { return '<li><svg viewBox="0 0 120 84" aria-hidden="true">' + x[2] + '</svg><b>' + (i + 1) + '. ' + esc(x[0]) + '</b><div class="muted">' + esc(x[1]) + '</div></li>'; }).join('') + '</ol><div class="hint">Plain table, good light, no flash, nothing else in the picture.</div>';
  }
  // ---- trade-in: an old iPhone taken off the price of a console
  var trade = { model: '', gb: '', faults: {} }, tradeData = A.load('consoletrade', null);
  async function loadTrade() {
    var sb = A.sb(); if (!sb || !navigator.onLine) return;
    try {
      var v = await sb.rpc('trade_values'), d = await sb.from('partner_deductions').select('model,fault,deduction_cents');
      if (v.error || d.error || !v.data) return;
      var next = { values: v.data, deds: d.data };
      if (JSON.stringify(next) !== JSON.stringify(tradeData)) { tradeData = next; A.save('consoletrade', next); if (A.current() === 'ctrade' && !A.typingNow()) go('ctrade', undefined, true); }
    } catch (e) { /* offline: keep what we have */ }
  }
  function ethanTel() { var n = String((A.settings() || {}).ethan_phone || '').replace(/[^\d+]/g, ''); return n ? A.telFor(n) : ''; }
  VIEWS.ctrade = function () {
    loadTrade();
    var tel = ethanTel(), back = '<div class="gap"></div><button type="button" class="secondary" id="ctback">Back</button>';
    var num = function (m) { return Number((/\d+/.exec(m) || [0])[0]); };
    var models = tradeData ? tradeData.values.map(function (x) { return x.model; }).filter(function (m, i, a) { return a.indexOf(m) === i; }).sort(function (a, b) { return num(a) - num(b) || a.length - b.length || a.localeCompare(b); }) : [];
    var sizes = models.length ? tradeData.values.filter(function (x) { return x.model === trade.model; }) : [];
    var row = sizes.filter(function (x) { return String(x.storage_gb) === trade.gb; })[0];
    var faults = trade.model && tradeData ? tradeData.deds.filter(function (x) { return x.model === trade.model && x.fault !== 'Board Issue'; }).sort(function (a, b) { return a.fault.localeCompare(b.fault); }) : [];
    var picked = faults.filter(function (f) { return trade.faults[f.fault]; });
    var offer = row ? tradeOffer(row.value_cents, picked.map(function (f) { return f.deduction_cents; })) : 0;
    var ask = 'Trade-in question.\nPhone: ' + (trade.model || '') + (trade.gb ? ' ' + trade.gb + 'GB' : '') + '\nWrong with it: ' + (picked.map(function (f) { return f.fault; }).join(', ') || '') + '\nWhat can I take off?';
    var done = 'I took a trade-in: ' + (trade.model || '') + (trade.gb ? ' ' + trade.gb + 'GB' : '') + ', ' + money(offer) + ' off. Wrong with it: ' + (picked.map(function (f) { return f.fault; }).join(', ') || 'nothing') + '.';
    shell('<h1>Trade-in</h1><div class="card">' + (models.length
      ? '<label>Which iPhone?</label><select id="tm"><option value="">Choose the model…</option>' + models.map(function (m) { return '<option' + (m === trade.model ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select>' +
        (trade.model ? '<label>Storage (Settings, General, About)</label><div class="chips">' + sizes.map(function (x) { var g = String(x.storage_gb); return '<button type="button" class="chip' + (g === trade.gb ? ' on' : '') + '" data-tgb="' + g + '">' + (x.storage_gb >= 1024 ? x.storage_gb / 1024 + 'TB' : g + 'GB') + '</button>'; }).join('') + '</div>' +
          '<label>What’s wrong with it? Tap all that fit</label><div class="chips">' + faults.map(function (f) { return '<button type="button" class="chip' + (trade.faults[f.fault] ? ' on' : '') + '" data-tf="' + esc(f.fault) + '">' + esc(f.fault.replace('Bad Battery (below 85%)', 'Battery under 85%').replace('Per Lens Smashed', 'Smashed camera lens').replace('No FACE ID', 'No Face ID')) + '</button>'; }).join('') + '</div>' : '')
      : '<div class="empty">Not loaded yet. Open this once with signal.</div>') + '</div>' +
      (row ? '<div class="card score"><div class="muted">Take off the price, at most</div><div class="big">' + money(offer) + '</div><div class="muted">Start lower. Never go over this.</div></div>' : '') +
      '<div class="tip"><b>Before you take any phone</b><ul style="margin:6px 0 0;padding-left:18px"><li>They sign out of their Apple ID and erase it in front of you. Can’t do that? Don’t take it.</li><li>It turns on. If it doesn’t, or anything else is odd, ask Ethan first.</li><li>The phone is Ethan’s. Tell him the same day.</li></ul></div>' +
      (tel ? '<div class="gap"></div>' + (row && offer ? '<a class="btnlink green" href="' + A.smsTo(tel, done) + '">Tell Ethan I took it</a><div class="gap"></div>' : '') + '<a class="btnlink" href="' + A.smsTo(tel, ask) + '">Not sure? Ask Ethan</a>' : '') + back);
    $('ctback').onclick = function () { go('csell'); };
    if ($('tm')) $('tm').onchange = function () { trade = { model: this.value, gb: '', faults: {} }; go('ctrade', undefined, true); };
    all('[data-tgb]').forEach(function (b) { b.onclick = function () { trade.gb = b.getAttribute('data-tgb'); go('ctrade', undefined, true); }; });
    all('[data-tf]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-tf'); trade.faults[k] = !trade.faults[k]; go('ctrade', undefined, true); }; });
  };
  function head(m, pill) { return '<div class="chead">' + art(m) + '<div class="cname"><b>' + esc(m) + '</b><div>' + pill + '</div></div></div>'; }
  function scoreboard(p) {
    var t = totals(p), sold = rowsFor(p, 'sold').length, held = rowsFor(p, 'bought').length, goal = nextGoal(t.profit), pct = Math.max(0, Math.min(100, Math.round(t.profit / goal * 100)));
    var asks = 0, due = 0; rowsFor(p).forEach(function (r) { if (r.status === 'sold') { due++; if (r.review_sell_at) asks++; } });
    var box = function (n, label) { return '<div class="stat"><b>' + n + '</b><span>' + label + '</span></div>'; };
    return '<div class="card score"><div class="muted">Your profit so far</div><div class="big">' + money(t.profit) + '</div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="muted">' + money(Math.max(goal - t.profit, 0)) + ' to your ' + money(goal) + ' goal</div>' +
      '<div class="stats">' + box(sold, 'sold') + box(held, 'to sell') + box(asks + '/' + due, 'reviews asked') + '</div></div>';
  }
  function reviewLink() { return String((A.settings() || {}).review_url || '').trim(); }
  function reviewRow(r, kind) {
    var link = reviewLink(); if (!link || isOwner()) return '';
    var done = kind === 'buy' ? r.review_buy_at : r.review_sell_at, tel = kind === 'buy' && r.seller_contact ? A.telFor(r.seller_contact) : '', text = reviewText(kind, r.seller_name, link);
    var label = (done ? '✓ Asked the ' : 'Ask the ') + (kind === 'buy' ? 'seller' : 'buyer') + (done ? '' : ' for a review');
    if (tel) return '<a class="btnlink" style="margin-top:8px" data-creview="buy|' + r.id + '" href="' + A.smsTo(tel, text) + '">' + label + '</a>';
    COPY.push(text);
    return '<button type="button" class="secondary" style="margin-top:8px" data-creview="' + kind + '|' + r.id + '" data-ccopy="' + (COPY.length - 1) + '">' + (done ? label : 'Copy review message for the ' + (kind === 'buy' ? 'seller' : 'buyer')) + '</button>';
  }
  function daysHeld(r) {
    var n = r.bought_at ? Math.floor((Date.now() - new Date(r.bought_at).getTime()) / 86400000) + 1 : 1;
    return '<div class="hint">' + (n > 14 ? 'Day ' + n + '. Message Ethan about this one.' : n > 7 ? 'Day ' + n + '. Drop the price $20 to $30 and post it again.' : 'Day ' + n + ' of 7 to sell it at full price.') + '</div>';
  }
  function when(iso, loc) { return iso ? new Date(iso).toLocaleString('en-AU', { timeZone: A.meetTz(loc, 'Australia/Brisbane'), weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Time to be confirmed'; }
  function copyBtn(text, label) { COPY.push(text); return '<button type="button" class="small secondary" data-ccopy="' + (COPY.length - 1) + '">' + esc(label) + '</button>'; }
  function checks(m) {
    var out = ['Ask about stick drift.', 'Seller seem sketchy? Do the full check: turn it on, disc in and out, sticks, buttons, ports.', isSelf(partner()) ? 'Don’t pay more than the price you booked.' : 'Never pay more than the number in the app.'];
    if (!isSelf(partner())) out.push('Ask if they’ve got any old phones they want to sell.');
    return '<div class="tip"><b>Before you pay</b><ul style="margin:6px 0 0;padding-left:18px">' + out.map(function (c) { return '<li style="margin-bottom:4px">' + esc(c) + '</li>'; }).join('') + '</ul></div>';
  }
  function amountBox(id, kind, label, value) {
    return '<label>' + esc(label) + '</label><input data-camt="' + id + '" inputmode="decimal" autocomplete="off" value="' + (value == null ? '' : value) + '">' +
      '<div class="row" style="margin-top:10px"><button type="button" data-csave="' + kind + '|' + id + '">Save</button><button type="button" class="secondary" data-cclose="' + id + '">Cancel</button></div><div class="err" data-cerr="' + id + '"></div>';
  }
  function clock(iso, loc) { return new Date(iso).toLocaleTimeString('en-AU', { timeZone: A.meetTz(loc, 'Australia/Brisbane'), hour: 'numeric', minute: '2-digit' }); }
  // "I'm here" alerts Ethan and, with a number, opens the text to the other person. "They've arrived" is Ethan telling Aston.
  function arrival(r, selling) {
    var other = selling ? 'buyer' : 'seller', p = partner(), raw = selling ? r.buyer_contact : r.seller_contact, name = selling ? r.buyer_name : r.seller_name;
    var tel = raw ? A.telFor(raw) : '', msg = hereText(r.model, selling, name);
    var note = function (t) { return '<div class="tip" style="margin:10px 0 0"><b>' + esc(t) + '</b></div>'; };
    var textThem = function (label, cls) { return '<a class="btnlink ' + cls + '" style="margin-top:8px" href="' + A.smsTo(tel, msg) + '">' + label + '</a>'; };
    if (isSelf(p)) return tel ? textThem('Text them: I’m here', '') : '';
    if (isOwner()) {
      return (r.here_at ? note(first(p) + ' arrived ' + clock(r.here_at)) + '<div style="height:8px"></div>' + copyBtn(msg, 'Copy message for the ' + other) : '') +
        (r.them_at ? note('You told ' + first(p) + ' the ' + other + ' is there ' + clock(r.them_at)) : '<button type="button" class="secondary" style="margin-top:8px" data-carrive="them_at|' + r.id + '">The ' + other + ' has arrived: tell ' + esc(first(p)) + '</button>');
    }
    var btn = tel ? '<a class="btnlink green" style="margin-top:8px" data-carrive="here_at|' + r.id + '" href="' + A.smsTo(tel, msg) + '">I’m here</a><div class="hint">Tells Ethan, and writes the text to the ' + other + '. Press send on it.</div>'
      : '<button type="button" style="margin-top:8px" data-carrive="here_at|' + r.id + '">I’m here</button><div class="hint">No number for this one. Ethan messages the ' + other + ' for you.</div>';
    return (r.them_at ? note('The ' + other + ' has arrived ' + clock(r.them_at)) : '') +
      (r.here_at ? note('✓ Ethan knows you’re there') + (tel ? textThem('Text the ' + other + ' again', '') : '') : btn);
  }
  function saleBlock(r) {
    var edit = isOwner() ? '<button type="button" class="link" data-csale="' + r.id + '">' + (r.sale_at ? 'Change the buyer meetup' : 'Book the buyer meetup') + '</button>' : '';
    if (!r.sale_at) return edit ? '<div style="margin-top:8px">' + edit + '</div>' : '';
    var tel = r.buyer_contact ? A.telFor(r.buyer_contact) : '';
    return '<div style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px"><b>Buyer meetup</b><div style="overflow-wrap:anywhere">' + esc(when(r.sale_at, r.sale_location)) + '</div><div class="muted" style="overflow-wrap:anywhere">' + esc([r.buyer_name, r.sale_location].filter(Boolean).join(' · ')) + '</div>' +
      (tel && (!isOwner() || isSelf(partner())) ? '<div class="row" style="margin-top:8px"><a class="btnlink" href="tel:' + tel + '">Call</a><a class="btnlink" href="sms:' + tel + '">Text</a></div>' : '') + arrival(r, true) + (edit ? '<div style="margin-top:8px">' + edit + '</div>' : '') + '</div>';
  }
  function pickupCard(r) {
    var tel = r.seller_contact ? A.telFor(r.seller_contact) : '', self = isSelf(partner()), sends = !isOwner() || self;
    var text = confirmText(r, new Date());
    var sent = !tel ? (self ? 'No number: message them on Facebook' : isOwner() ? 'No number: you confirm with the seller' : 'Ethan confirms this one with the seller') : r.confirm_sent_at ? 'Confirmation sent ✓ ' + new Date(r.confirm_sent_at).toLocaleTimeString('en-AU', { timeZone: 'Australia/Brisbane', hour: 'numeric', minute: '2-digit' }) : sends ? 'Send the confirmation 1 hour before' : 'Confirmation not sent yet';
    var pill = r.agreed_cents != null ? (self ? 'You pay ' : 'Pay up to ') + money(r.agreed_cents) : 'To pick up';
    return '<div class="card" id="con-' + r.id + '">' + head(r.model, '<span class="pill bought">' + pill + '</span>') + cover(r.photo_url) +
      '<div style="margin-top:6px;overflow-wrap:anywhere">' + esc(when(r.pickup_at, r.location)) + '</div>' +
      '<div class="muted" style="overflow-wrap:anywhere">' + esc([r.seller_name, r.location].filter(Boolean).join(' · ')) + '</div>' +
      (r.note ? '<div class="issueline"><b>Notes:</b> ' + esc(r.note) + '</div>' : '') +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:10px">' + (tel ? '<a class="btnlink" href="tel:' + tel + '">Call</a>' : '') +
      (r.location ? '<a class="btnlink" href="' + esc(A.mapsLink(r.location)) + '" target="_blank" rel="noopener">Map</a>' : '') +
      (/^https:\/\//.test(r.listing_url) ? '<a class="btnlink" href="' + esc(r.listing_url) + '" target="_blank" rel="noopener">Listing</a>' : '') + '</div>' +
      '<div class="muted" style="margin-top:12px">' + esc(sent) + '</div>' +
      (tel && sends ? '<a class="btnlink' + (r.confirm_sent_at ? '' : ' green') + '" style="margin-top:6px" data-cconfirm="' + r.id + '" href="' + A.smsTo(tel, text) + '">' + (r.confirm_sent_at ? 'Send it again' : 'Send confirmation message') + '</a>' : '') +
      (!tel && isOwner() ? '<div style="margin-top:6px">' + copyBtn(text, 'Copy confirmation for the seller') + '</div>' : '') +
      arrival(r, false) +
      '<div style="height:10px"></div>' + checks(r.model) +
      (open[r.id] === 'bought' ? amountBox(r.id, 'bought', 'What was paid? ($)', r.agreed_cents != null ? r.agreed_cents / 100 : null)
        : '<div class="row"><button type="button" data-copen="bought|' + r.id + '">Bought it</button><button type="button" class="secondary" data-cset="' + (isOwner() ? 'cancelled' : 'nosale') + '|' + r.id + '">' + (isOwner() ? 'Cancel pickup' : 'Didn’t buy') + '</button></div>') + '</div>';
  }
  function chip(id, key, val, label, on) { return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-copt="' + id + '|' + key + '|' + val + '">' + esc(label) + '</button>'; }
  function heldCard(r) {
    var p = price(r.model), o = opts[r.id] || { pads: 1, cables: true, dock: isSwitch(r.model), box: false, games: '' }, ask = r.list_cents || (p ? p.list_cents || p.open_cents + 15000 : 0), sw = isSwitch(r.model);
    return '<div class="card">' + head(r.model, '<span class="pill received">Paid ' + money(r.paid_cents) + '</span>') + daysHeld(r) +
      '<div style="margin-top:6px">List it around <b>' + money(ask) + '</b></div><div class="muted">' + (isSelf(partner()) ? 'Profit at that price ' + money(ask - r.paid_cents) : 'Ethan’s commission ' + money(r.commission_cents) + ', owed once it sells') + '</div>' +
      '<label>What comes with it?</label><div class="chips">' + chip(r.id, 'pads', 1, sw ? 'Joy-Cons' : '1 controller', o.pads === 1) + chip(r.id, 'pads', 2, sw ? 'Extra controller' : '2 controllers', o.pads === 2) +
      chip(r.id, 'cables', 1, sw ? 'Charger' : 'Cables', o.cables) + (sw && r.model !== 'Switch Lite' ? chip(r.id, 'dock', 1, 'Dock', o.dock) : '') + chip(r.id, 'box', 1, 'Box', o.box) + '</div>' +
      (storageChoices(r.model).length ? '<label>Storage</label><div class="chips">' + storageChoices(r.model).map(function (g) { return chip(r.id, 'storage', g, g, storageOf(r.model, o) === g); }).join('') + '</div>' : '') +
      '<label>Accessories (optional)</label><input data-cextra="' + r.id + '" autocomplete="off" value="' + esc(o.extra || '') + '" placeholder="e.g. a headset, charging dock">' +
      '<label>Games (optional)</label><input data-cgames="' + r.id + '" autocomplete="off" value="' + esc(o.games) + '" placeholder="e.g. Mario Kart, Zelda">' +
      (sw ? '<div class="hint">Put 2 games at most with it. Sell any others on their own, about $40 to $50 each with the case.</div>' : '') +
      '<details class="how" style="margin-top:12px"><summary><b>Photos to take</b></summary>' + photoGuide(r.model) + '</details>' +
      '<label>Title</label><div class="words">' + esc(listingTitle(r.model, o)) + '</div>' + copyBtn(listingTitle(r.model, o), 'Copy title') +
      '<label>Description (written for you)</label><div class="words">' + esc(listingText(r.model, o)) + '</div>' + copyBtn(listingText(r.model, o), 'Copy description') +
      '<div style="height:10px"></div>' + (open[r.id] === 'sold' ? amountBox(r.id, 'sold', 'Sold for ($)', null)
        : '<div class="row"><button type="button" data-copen="sold|' + r.id + '">Sold it</button>' + (isOwner() ? '<button type="button" class="secondary" data-copen="fix|' + r.id + '">Fix price paid</button>' : '') + '</div>') +
      (open[r.id] === 'fix' ? amountBox(r.id, 'fix', 'Price actually paid ($)', r.paid_cents / 100) : '') + saleBlock(r) + '</div>';
  }
  var CONSOLE_APP = !!(window.BRAND && window.BRAND.consoles), loaded = false;
  var SCREENS = ['consoles', 'cpick', 'csell', 'cmoney', 'chow', 'ctrade'];
  function line(label, v) { return '<div class="row between"><span class="muted">' + esc(label) + '</span><span class="fixed">' + v + '</span></div>'; }
  function keepBox(p, t) {
    return '<div class="tip" style="margin:10px 0"><div class="row between"><b>' + (isOwner() ? 'He should have in cash' : 'Keep this in cash') + '</b><b class="fixed">' + money(Math.max(t.cash, 0)) + '</b></div>' +
      '<div style="margin-top:4px">' + (isOwner() ? 'Your money that isn’t in a console.' : 'This is Ethan’s money until you pay it back. Only spend it on consoles he books, never on yourself.') + '</div></div>';
  }
  function moneyCard(p) {
    var t = totals(p), events = history(rowsFor(p), D.loans.filter(function (l) { return l.partner_id === p.id; })).slice(0, 40);
    var date = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-AU', { timeZone: 'Australia/Brisbane', day: 'numeric', month: 'short' }) : ''; };
    return '<div class="card"><div style="font-size:22px;font-weight:700">' + esc(owedLine(p, t)) + '</div>' + (t.lent || t.owed ? keepBox(p, t) : '<div style="height:8px"></div>') +
      line('In consoles not sold yet', money(t.held)) + line('Money sent', money(t.lent)) + line('Commission from sales', money(t.commission)) + line('Paid back', money(t.repaid)) +
      (t.toCome ? line('Commission to come when they sell', money(t.toCome)) : '') + line(isOwner() ? first(p) + '’s profit so far' : 'Your profit so far', money(t.profit)) +
      (isOwner() ? '' : '<div class="tip" style="margin:10px 0 0"><b>Money rules</b><ul style="margin:6px 0 0;padding-left:18px"><li>Check this matches your bank after every buy and sale.</li><li>Paying back: the exact amount, to the account Ethan gives you.</li><li>Check the name before you press pay, then send Ethan the receipt.</li></ul></div>') +
      (events.length ? '<details style="margin-top:8px"><summary class="muted">Why: every change</summary>' + events.map(function (e) {
        return '<div style="padding:8px 0;border-top:1px solid var(--line)"><div style="overflow-wrap:anywhere">' + esc(date(e.at) + ' · ' + e.text) + '</div><div class="row between"><span class="muted">' + (e.change ? (e.change > 0 ? '+' : '') + money(e.change) : 'No change') + ' · owes ' + money(e.total) + '</span>' +
          (isOwner() && e.id ? '<button type="button" class="link fixed" data-cundo="' + e.id + '">Remove</button>' : '') + '</div></div>'; }).join('') + '</details>' : '') +
      (isOwner() ? (open.loan ? amountBox('loan', open.loan, open.loan === 'lent' ? 'How much did you send? ($)' : 'How much was paid back? ($)', null) : '<div class="row" style="margin-top:12px"><button type="button" class="secondary" data-copen="lent|loan">Sent money</button><button type="button" class="secondary" data-copen="repaid|loan">Paid me back</button></div>') : '') + '</div>';
  }
  function picksHtml(p, empty) {
    var picks = rowsFor(p, 'booked').sort(function (a, b) { return new Date(a.pickup_at || 0) - new Date(b.pickup_at || 0); });
    return picks.length ? picks.map(pickupCard).join('') : '<div class="empty">' + esc(empty) + '</div>';
  }
  function heldHtml(p) { var held = rowsFor(p, 'bought'); return held.length ? held.map(heldCard).join('') : '<div class="empty">Nothing waiting to sell.</div>'; }
  function soldHtml(p) {
    var sold = rowsFor(p, 'sold'); if (!sold.length) return '';
    return '<h2>Sold</h2>' + sold.map(function (r) { var left = r.sold_cents - r.paid_cents - r.commission_cents; return '<div class="card">' + head(r.model, '<span class="muted">Sold for ' + money(r.sold_cents) + '</span>') + '<div class="muted" style="margin-top:6px">Paid ' + money(r.paid_cents) + (isSelf(p) ? ' · profit ' + money(left) : ' · commission ' + money(r.commission_cents) + ' · ' + esc(isOwner() ? first(p) + ' keeps' : 'you keep') + ' ' + money(left)) + '</div>' + reviewRow(r, 'sell') + '</div>'; }).join('');
  }
  // draws a screen (title + body), or says why there is nothing to draw yet
  function page(title, body) {
    COPY = [];
    var p = partner();
    if (!enabled() || !p) {
      shell('<h1>' + esc(title) + '</h1>' + (!loaded && navigator.onLine ? '<div class="skel"></div><div class="skel s2"></div>' : '<div class="empty">' + (CONSOLE_APP ? 'This app is for console pickups. Ask Ethan to switch your account on.' : 'Nothing here yet.') + '</div>') + (CONSOLE_APP ? '<button type="button" class="link" id="cout">Log out</button>' : ''));
      bindOut(); refresh(); return;
    }
    shell('<h1>' + esc(title) + '</h1>' + body(p));
    bind();
    A.renderPushCard && A.renderPushCard();
    // a tapped alert lands on its own pickup
    var f = window.__consoleFocus && document.getElementById('con-' + window.__consoleFocus);
    if (f) { window.__consoleFocus = null; setTimeout(function () { f.scrollIntoView({ block: 'start' }); }, 50); }
  }
  // Ethan, inside HQ: everything on one screen, for Aston or for himself
  VIEWS.consoles = function () {
    var f = window.__consoleFocus && D.rows.filter(function (r) { return r.id === window.__consoleFocus; })[0];
    if (f && isOwner()) chosen = f.partner_id;
    var p0 = partner();
    page(!isOwner() ? 'Consoles' : isSelf(p0) ? 'Your consoles' : first(p0) + '’s consoles', function (p) {
      var chips = isOwner() && D.partners.length ? '<div class="chips" style="margin-bottom:12px">' + people().map(function (x) { return '<button type="button" class="chip' + (x.id === p.id ? ' on' : '') + '" data-cwho="' + x.id + '">' + esc(x.self ? 'Me' : first(x)) + '</button>'; }).join('') + '</div>' : '';
      var top = isSelf(p) ? '<div class="card">' + line('Profit from consoles sold', money(totals(p).profit)) + line('In consoles not sold yet', money(totals(p).held)) + '</div>' : moneyCard(p);
      return (isOwner() ? chips : '<div id="pushcard"></div>') + top + (isOwner() ? '<button type="button" id="cnew">＋ Book a console pickup</button><p style="text-align:center"><a class="link" href="consoles-guides.html?from=hq">Preview Aston’s guides</a></p>' : '') +
        '<h2>To pick up</h2>' + picksHtml(p, 'No pickups booked.') + '<h2>To sell</h2>' + heldHtml(p) + soldHtml(p);
    });
    all('[data-cwho]').forEach(function (b) { b.onclick = function () { chosen = b.getAttribute('data-cwho'); open = {}; go('consoles', undefined, true); }; });
  };
  // Aston's own app: three screens
  VIEWS.cpick = function () {
    page('Meetups', function (p) {
      var t = totals(p), sales = rowsFor(p, 'bought').filter(function (r) { return r.sale_at; });
      return scoreboard(p) + '<div id="pushcard"></div>' + (t.cash > 0 ? keepBox(p, t) : '') +
        (sales.length ? '<h2>Selling</h2>' + sales.map(function (r) { return '<div class="card" id="con-' + r.id + '">' + head(r.model, '<span class="pill received">To sell</span>') + saleBlock(r) + '</div>'; }).join('') + '<h2>Picking up</h2>' : '') +
        picksHtml(p, 'Nothing to pick up. You’ll get an alert when Ethan books one.');
    });
  };
  VIEWS.csell = function () { loadTrade(); page('Sell', function (p) { return heldHtml(p) + soldHtml(p) + '<p style="text-align:center;margin-top:18px"><button type="button" class="link" id="ctgo">Buyer offering a phone as a trade-in?</button></p>'; }); if ($('ctgo')) $('ctgo').onclick = function () { go('ctrade'); }; };
  VIEWS.cmoney = function () {
    page('Money', function (p) {
      var n = String((A.settings() || {}).ethan_phone || '').replace(/[^\d+]/g, ''), tel = n ? A.telFor(n) : '';
      return moneyCard(p) + (tel ? '<div class="row"><a class="btnlink green" href="sms:' + tel + '">Message Ethan</a><a class="btnlink" href="tel:' + tel + '">Call</a></div>' : '') + '<div style="margin-top:14px"><button type="button" class="link" id="cout">Log out</button></div>';
    });
  };
  // How to: the training, always in his pocket
  var STEPS = [['bank', 'Open a bank account just for Ethan’s money'], ['home', 'Add this app to your Home Screen'], ['alerts', 'Turn on alerts'], ['groups', 'Join Townsville buy and sell groups: at least 15, as many as you can'], ['review', 'Learn the review question and ask it after every sale']];
  var HOW = [
    ['Picking one up', ['Send the confirmation message 1 hour before. No number? Ethan confirms for you.', 'You’ll nearly always go to their address. Press I’m here when you arrive: it tells Ethan and writes the text to the seller.', 'If they change the address last minute to somewhere odd, don’t go. Message Ethan.', 'Ask about stick drift. Seller seems sketchy? Do the full check before you pay.', 'Ask if they’ve got any old phones they want to sell.', 'Never pay more than the number in the app.', 'Press Bought it and type what you paid.']],
    ['Selling it', ['Sell it as fast as you can. Factory reset it, then list it the same day.', 'Only clean it if it needs it.', 'Use the price in the app. Not sure? Ask Ethan.', 'Take the photos in the order under Taking the photos.', 'Copy the title and the description with the buttons.', 'Buyer offers an iPhone as a trade-in? Sell tab, bottom of the screen.', 'Reply as quick as you can.', 'Ask every buyer if they’ve got any old phones to sell.', 'Don’t hold it for anyone. “No worries, happy to do that day. But if someone else comes first, it goes to them.”', 'Transfer: see it in your own bank app before they leave. Cash: count it. A screenshot or email is not money.', 'Never post it to anyone.', 'Press Sold it the same day.']],
    ['Facebook groups', ['Search Townsville buy swap sell. The best ones come up first.', 'Join the ones with the most people: at least 15, as many as you can.', 'If Facebook slows you down, do the rest tomorrow.']],
    ['Google reviews', ['Ask after every sale, before they leave. Not when you’re buying: the seller only knows you as a private buyer.', 'Say: “Just quickly before you go, is there any chance I can walk you through a quick Google review? We buy a lot of electronics and it really does go a long way.”', 'Can’t do it then? Use the review button on the console to send the link.', 'Never offer money or a discount for a review, and never write one yourself.']],
    ['Money', ['It is Ethan’s money until you pay it back. It is not for you to spend.', 'Keep it in its own account. It should always match Keep this in cash.', 'Check the Money screen against your bank after every buy and sale. If it doesn’t match, tell Ethan the same day.', 'Pay back when Ethan asks: the exact amount, to the account Ethan gives you. Check the name, then send the receipt.']]
  ];
  VIEWS.chow = function () {
    COPY = [];
    var done = A.load('consolesteps', {});
    var n = STEPS.filter(function (x) { return done[x[0]]; }).length;
    shell('<h1>How to</h1><div class="card"><b>Get set up</b><div class="muted">' + n + ' of ' + STEPS.length + ' done</div><div class="bar"><i style="width:' + Math.round(n / STEPS.length * 100) + '%"></i></div>' +
      STEPS.map(function (x) { return '<button type="button" class="step' + (done[x[0]] ? ' on' : '') + '" data-cstep="' + x[0] + '"><span class="tick">' + (done[x[0]] ? '✓' : '') + '</span><span>' + esc(x[1]) + '</span></button>'; }).join('') + '</div>' +
      ((A.settings() || {}).console_guides === '1' ? '<a class="btnlink green" href="consoles-guides.html" style="margin-bottom:12px">Guides with pictures</a>' : '') + HOW.map(function (h) { return '<details class="card how"><summary><b>' + esc(h[0]) + '</b></summary><ol>' + h[1].map(function (li) { return '<li>' + esc(li) + '</li>'; }).join('') + '</ol></details>'; }).join('') +
      '<details class="card how"><summary><b>Taking the photos</b></summary><div class="muted" style="margin-top:8px">PS5 with a disc drive. Each console on the Sell tab shows its own.</div>' + photoGuide('PS5 Disc') + '</details>');
    all('[data-cstep]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-cstep'), d = A.load('consolesteps', {}); d[k] = !d[k]; A.save('consolesteps', d); go('chow', undefined, true); }; });
  };
  function bindOut() {
    if ($('cout')) $('cout').onclick = async function () {
      if (!confirm('Log out?')) return;
      try { await A.sb().auth.signOut(); } catch (e) { /* offline */ }
      A.save('consoles', null); A.save('profile', null); location.reload();
    };
  }
  function redraw() { go(A.current(), undefined, true); }
  async function save(fn, errEl) {
    if (!navigator.onLine) { if (errEl) errEl.textContent = 'No signal. Try again when you’re online.'; return false; }
    var r = await fn(A.sb());
    if (r.error) { if (errEl) errEl.textContent = 'Couldn’t save: ' + r.error.message; return false; }
    open = {}; busy = false; await refresh(); redraw(); return true;
  }
  function bind() {
    var p = partner();
    bindOut();
    all('[data-copen]').forEach(function (b) { b.onclick = function () { var x = b.getAttribute('data-copen').split('|'); open[x[1]] = x[0]; redraw(); }; });
    all('[data-cclose]').forEach(function (b) { b.onclick = function () { delete open[b.getAttribute('data-cclose')]; redraw(); }; });
    all('[data-csave]').forEach(function (b) {
      b.onclick = async function () {
        var x = b.getAttribute('data-csave').split('|'), kind = x[0], id = x[1], el = document.querySelector('[data-camt="' + id + '"]'), err = document.querySelector('[data-cerr="' + id + '"]');
        var v = Number(String(el.value).replace(/[$,\s]/g, ''));
        if (el.value.trim() === '' || !isFinite(v) || v < 0 || v > 20000 || (id === 'loan' && v === 0)) { err.textContent = 'Type the amount, e.g. 450.'; return; }
        var cents = Math.round(v * 100), r = D.rows.filter(function (y) { return y.id === id; })[0];
        if (kind === 'bought' && r.agreed_cents != null && cents > r.agreed_cents && !confirm('That is more than the ' + money(r.agreed_cents) + ' agreed. Save it anyway?')) return;
        b.disabled = true;
        var ok = await save(function (sb) {
          if (id === 'loan') return sb.from('loan_entries').insert({ partner_id: p.id, kind: kind, cents: cents });
          var patch = kind === 'bought' ? { status: 'bought', paid_cents: cents } : kind === 'sold' ? { status: 'sold', sold_cents: cents } : { paid_cents: cents };
          return sb.from('partner_consoles').update(patch).eq('id', id).select('id').single();
        }, err);
        if (!ok) b.disabled = false;
      };
    });
    all('[data-cset]').forEach(function (b) {
      b.onclick = async function () {
        var x = b.getAttribute('data-cset').split('|'); if (!confirm(x[0] === 'cancelled' ? 'Cancel this pickup?' : 'Close this pickup as not bought?')) return;
        var ok = await save(function (sb) { return sb.from('partner_consoles').update({ status: x[0] }).eq('id', x[1]).select('id').single(); });
        if (!ok) A.toast('Couldn’t save that. Try again.');
      };
    });
    all('[data-cundo]').forEach(function (b) { b.onclick = async function () { if (confirm('Remove this entry?')) await save(function (sb) { return sb.from('loan_entries').delete().eq('id', b.getAttribute('data-cundo')); }); }; });
    all('[data-copt]').forEach(function (b) {
      b.onclick = function () {
        var x = b.getAttribute('data-copt').split('|'), r = D.rows.filter(function (y) { return y.id === x[0]; })[0];
        var o = opts[x[0]] || { pads: 1, cables: true, dock: isSwitch(r.model), box: false, games: '' };
        if (x[1] === 'pads') o.pads = o.pads === +x[2] ? 0 : +x[2]; else if (x[1] === 'storage') o.storage = x[2]; else o[x[1]] = !o[x[1]];
        opts[x[0]] = o; A.save('consoleopts', opts); redraw();
      };
    });
    all('[data-cgames],[data-cextra]').forEach(function (el) {
      el.onchange = function () { var key = el.hasAttribute('data-cextra') ? 'extra' : 'games', id = el.getAttribute('data-c' + key), r = D.rows.filter(function (y) { return y.id === id; })[0]; var o = opts[id] || { pads: 1, cables: true, dock: isSwitch(r.model), box: false }; o[key] = el.value; opts[id] = o; A.save('consoleopts', opts); redraw(); };
    });
    all('[data-cconfirm]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-cconfirm'), r = D.rows.filter(function (y) { return y.id === id; })[0];
        if (!r || r.confirm_sent_at) return; // the link itself still opens Messages
        setTimeout(function () { save(function (sb) { return sb.from('partner_consoles').update({ confirm_sent_at: new Date().toISOString() }).eq('id', id).select('id').single(); }); }, 400);
      });
    });
    all('[data-creview]').forEach(function (b) {
      b.addEventListener('click', function () {
        var x = b.getAttribute('data-creview').split('|'), col = x[0] === 'buy' ? 'review_buy_at' : 'review_sell_at', r = D.rows.filter(function (y) { return y.id === x[1]; })[0];
        if (!r || r[col]) return; // the message still opens or copies
        var patch = {}; patch[col] = new Date().toISOString();
        setTimeout(function () { save(function (sb) { return sb.from('partner_consoles').update(patch).eq('id', x[1]).select('id').single(); }); }, 900);
      });
    });
    all('[data-carrive]').forEach(function (b) {
      b.onclick = async function () {
        var x = b.getAttribute('data-carrive').split('|'), patch = {}; patch[x[0]] = new Date().toISOString(); if (b.tagName === 'BUTTON') b.disabled = true;
        var ok = await save(function (sb) { return sb.from('partner_consoles').update(patch).eq('id', x[1]).select('id').single(); });
        if (!ok) { b.disabled = false; A.toast('Couldn’t send that. Try again.'); } else A.toast('Sent ✓');
      };
    });
    all('[data-csale]').forEach(function (b) { b.onclick = function () { bookKind = 'sell'; saleId = b.getAttribute('data-csale'); prefill = null; go('cbook'); }; });
    all('[data-ccopy]').forEach(function (b) {
      b.onclick = function () {
        var t = COPY[+b.getAttribute('data-ccopy')], label = b.textContent;
        navigator.clipboard.writeText(t).then(function () { b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = label; }, 1500); }, function () { window.prompt('Copy this:', t); });
      };
    });
    if ($('cnew')) $('cnew').onclick = function () { prefill = null; bookKind = 'buy'; saleId = ''; go('cbook'); };
  }

  // ---------- Ethan books a pickup (for Aston, or for himself) ----------
  VIEWS.cbook = function () {
    var p = partner();
    if (!isOwner() || !p) { go('consoles'); return; }
    var f = prefill || {}, sel = f.model || '', self = isSelf(p);
    var who = D.partners.length ? '<label>Who’s it for?</label><select id="cwho">' + people().map(function (x) { return '<option value="' + x.id + '"' + (x.id === p.id ? ' selected' : '') + '>' + esc(x.self ? 'Me (Ethan)' : x.name) + '</option>'; }).join('') + '</select>' : '';
    var kind = who + '<label>Buying or selling?</label><select id="ck"><option value="buy">Buying</option><option value="sell"' + (bookKind === 'sell' ? ' selected' : '') + '>Selling</option></select>';
    if (bookKind === 'sell') { saleForm(p, kind); return; }
    shell('<h1>' + esc(self ? 'Your console pickup' : 'Console pickup for ' + first(p)) + '</h1><div class="card">' + kind +
      '<label>Which listing?' + (self ? '' : ' (Townsville)') + '</label><input id="lq" autocomplete="off" placeholder="Search, e.g. series s or seller name"><div id="llist" style="max-height:300px;overflow-y:auto;margin-top:8px"><div class="skel s2"></div></div>' +
      '<div id="cphoto">' + cover(f.image) + '</div>' +
      '<label>Console</label><select id="cm"><option value="">Choose the console…</option>' + D.prices.map(function (x) { return '<option' + (x.model === sel ? ' selected' : '') + '>' + esc(x.model) + '</option>'; }).join('') + '</select>' +
      '<label>' + (self ? 'Price you’ll pay ($)' : 'Most that can be paid ($)') + '</label><input id="ca" inputmode="decimal" autocomplete="off" value="' + (f.agreed || '') + '"><div class="hint" id="cah"></div>' +
      '<label>Seller’s name</label><input id="cn" autocomplete="off" value="' + esc(f.seller || '') + '">' +
      '<label>Seller’s phone number (if you have it)</label><input id="cc" type="tel" inputmode="tel" autocomplete="off">' +
      '<label>When</label><input id="cw" type="datetime-local"><div class="hint" id="ctz"></div>' +
      '<label>Where (their street address)</label><input id="cl" autocomplete="off" placeholder="e.g. 12 Example Street, Kirwan">' +
      '<label>Listing link (optional)</label><input id="cu" type="url" autocomplete="off" value="' + esc(f.url || '') + '">' +
      '<label>Issues or notes (optional)</label><textarea id="cx" rows="2">' + esc(f.note || '') + '</textarea><div class="err" id="cerr"></div></div>' +
      '<button type="button" id="csv">Book it</button><div class="gap"></div><button type="button" class="secondary" id="ccx">Cancel</button>');
    function hint(fill) {
      var x = price($('cm').value); if (!x) { $('cah').textContent = ''; return; }
      if (fill) $('ca').value = (x.open_cents + 5000) / 100;
      var left = Math.max(totals(p).cash, 0), most = Number($('ca').value) * 100;
      $('cah').textContent = 'Open at ' + money(x.open_cents) + ', walk away above ' + money(x.open_cents + 5000) + '.' + (!self && most > left ? ' ' + first(p) + ' only has ' + money(left) + ' of your money in cash.' : '');
    }
    var picked = null, photo = f.image || '';
    function draw() {
      var box = $('llist'); if (!box) return;
      var q = $('lq').value.trim().toLowerCase(), found = openListings(listings, Date.now(), self).filter(function (d) { return !q || [d.title, d.model, d.seller_name].join(' ').toLowerCase().indexOf(q) > -1; });
      if (listings === null) return;
      box.innerHTML = found.length ? found.slice(0, 40).map(function (d) {
        var days = Math.floor((Date.now() - new Date(d.found_at).getTime()) / 86400000), on = picked === d.listing_id;
        return '<button type="button" class="secondary" data-clist="' + esc(d.listing_id) + '" style="display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-bottom:6px;font-weight:500' + (on ? ';border:2px solid var(--green)' : '') + '">' +
          (/^https:\/\//.test(d.image_url || '') ? '<img class="lthumb" src="' + esc(d.image_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<span style="min-width:0;flex:1">' +
          '<span style="display:block;overflow-wrap:anywhere"><b>' + (on ? '✓ ' : '') + (d.asking != null ? '$' + Number(d.asking) + ' · ' : '') + esc(d.title || d.model) + '</b></span>' +
          '<span class="muted" style="display:block;overflow-wrap:anywhere">' + esc([d.seller_name, self ? d.city : '', days < 1 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago', d.status !== 'new' ? d.status : ''].filter(Boolean).join(' · ')) + '</span></span></button>';
      }).join('') : '<div class="muted">No listing matches. Fill it in below.</div>';
      all('[data-clist]').forEach(function (b) {
        b.onclick = function () {
          var d = listings.filter(function (y) { return String(y.listing_id) === b.getAttribute('data-clist'); })[0]; if (!d) return;
          picked = d.listing_id; photo = d.image_url || ''; $('cphoto').innerHTML = cover(photo);
          var m = modelFromText((d.model || '') + ' ' + (d.title || '')), x = price(m), ask = d.asking != null ? Number(d.asking) : null;
          $('cm').value = m; $('cn').value = d.seller_name || ''; $('cu').value = d.url || '';
          var sub = String(d.suburb || '').replace(/^~/, ''); if (sub && !/^(townsville|brisbane)$/i.test(sub)) $('cl').value = sub;
          hint(true); if (x && ask >= 60) { $('ca').value = Math.min(ask, (x.open_cents + 5000) / 100); hint(false); }
          draw();
        };
      });
    }
    $('lq').oninput = draw; draw();
    var query = A.sb().from('deals').select('listing_id,city,title,model,asking,url,seller_name,found_at,status,availability,suburb,notes,image_url');
    (self ? query : query.ilike('city', 'townsville')).order('found_at', { ascending: false }).limit(400).then(function (r) {
      if (!r.error) listings = r.data; else if (listings === null) listings = [];
      draw();
    });
    hint(!f.agreed); $('cm').onchange = function () { hint(true); }; $('ca').oninput = function () { hint(false); };
    $('ck').onchange = function () { bookKind = this.value; saleId = ''; go('cbook', undefined, true); };
    if ($('cwho')) $('cwho').onchange = function () { chosen = this.value; saleId = ''; listings = null; go('cbook', undefined, true); };
    var pickTz = function () { $('ctz').textContent = A.tzHint($('cw').value, $('cl').value); }; $('cw').addEventListener('input', pickTz); $('cl').addEventListener('input', pickTz); pickTz();
    $('ccx').onclick = function () { go('consoles'); };
    var newId = A.uuid(); // one id per form, so saving twice can't book twice
    $('csv').onclick = async function () {
      var m = $('cm').value, a = Number(String($('ca').value).replace(/[$,\s]/g, ''));
      if (!m) { $('cerr').textContent = 'Choose the console.'; return; }
      if (!$('ca').value.trim() || !isFinite(a) || a < 0) { $('cerr').textContent = self ? 'Type the price you’ll pay.' : 'Type the most that can be paid.'; return; }
      if (!$('cn').value.trim()) { $('cerr').textContent = 'Type the seller’s name.'; return; }
      if ($('cc').value.trim() && $('cc').value.replace(/\D/g, '').length < 8) { $('cerr').textContent = 'That number looks too short. Fix it or leave it empty.'; return; }
      var row = { partner_id: p.id, model: m, agreed_cents: Math.round(a * 100), seller_name: $('cn').value.trim(), seller_contact: $('cc').value.trim(), location: $('cl').value.trim(), note: $('cx').value.trim(), listing_url: $('cu').value.trim(), pickup_at: $('cw').value ? A.zonedToUtc($('cw').value, A.typedTz($('cl').value, 'Australia/Brisbane')).toISOString() : null };
      this.disabled = true;
      row.photo_url = await keepPhoto(photo);
      row.id = newId;
      var r = await A.sb().from('partner_consoles').insert(row);
      if (r.error && r.error.code === '23505') r = { error: null }; // the first tap did save, its reply just got lost
      if (r.error) { $('cerr').textContent = 'Couldn’t save: ' + r.error.message; this.disabled = false; return; }
      if (picked) { var at = new Date().toISOString(); A.sb().from('deals').update({ status: 'booked', status_at: at, booked_at: at }).eq('listing_id', picked).then(function () {}); } // moves it out of Ethan's new deals
      prefill = null; busy = false; await refresh(); A.toast(self ? 'Booked ✓' : 'Booked ✓ ' + first(p) + ' has been told.'); go('consoles');
      bookedConsole(p, false, row.seller_name, row.seller_contact, row.pickup_at, row.location, row.model);
    };
  };

  function bookedConsole(p, sale, name, tel, at, loc, model) {
    if (!tel || !at) return;
    var zone = A.meetTz(loc, 'Australia/Brisbane'), d = new Date(at), key = function (x) { return x.toLocaleDateString('en-CA', { timeZone: zone }); };
    var day = key(d) === key(new Date()) ? 'today' : key(d) === key(new Date(Date.now() + 86400000)) ? 'tomorrow' : d.toLocaleDateString('en-AU', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' });
    var me = isSelf(p), who = String(name || '').trim().split(/\s+/)[0] || 'there';
    var opener = !me && !sale ? 'Hey ' + who + ', you’re all set for ' : 'Hey ' + who + ', it’s ' + (me ? 'Ethan from Marketplace' : 'Cash for Phones Townsville') + '. You’re booked in' + (sale ? ' to collect the ' + model : '') + ' for ';
    var text = opener + day + ' at ' + d.toLocaleTimeString('en-AU', { timeZone: zone, hour: 'numeric', minute: '2-digit' }) + (loc ? ' at ' + loc : '') + '. ' + (me || !sale ? 'I’ll' : 'We’ll') + ' message you on the day to confirm. If anything changes, just let me know.';
    A.askConfirm(name, tel, text, 'c4p_bk_c_' + d.getTime() + '_' + tel);
  }

  function saleForm(p, kind) {
    var held = rowsFor(p, 'bought'), r = held.filter(function (x) { return x.id === saleId; })[0] || held[0];
    if (!r) {
      shell('<h1>' + esc(isSelf(p) ? 'Your console sale' : 'Console sale for ' + first(p)) + '</h1><div class="card">' + kind + '<div class="empty">' + esc(isSelf(p) ? 'You have' : first(p) + ' has') + ' no console waiting to sell.</div></div><button type="button" class="secondary" id="ccx">Cancel</button>');
    } else {
      var at = r.sale_at ? A.toZonedInput(r.sale_at, A.typedTz(r.sale_location, 'Australia/Brisbane')) : '';
      shell('<h1>' + esc(isSelf(p) ? 'Your console sale' : 'Console sale for ' + first(p)) + '</h1><div class="card">' + kind +
        '<label>Which console?</label><select id="cr">' + held.map(function (x) { return '<option value="' + x.id + '"' + (x.id === r.id ? ' selected' : '') + '>' + esc(x.model + ', paid ' + money(x.paid_cents)) + '</option>'; }).join('') + '</select>' +
        '<label>Buyer’s name</label><input id="cn" autocomplete="off" value="' + esc(r.buyer_name || '') + '">' +
        '<label>Buyer’s phone number (if you have it)</label><input id="cc" type="tel" inputmode="tel" autocomplete="off" value="' + esc(r.buyer_contact || '') + '">' +
        '<label>When</label><input id="cw" type="datetime-local" value="' + at + '"><div class="hint" id="ctz"></div>' +
        '<label>Where</label><input id="cl" autocomplete="off" value="' + esc(r.sale_location || '') + '"><div class="err" id="cerr"></div></div>' +
        '<button type="button" id="csv">Book it</button>' + (r.sale_at ? '<div class="gap"></div><button type="button" class="secondary" id="coff">Cancel this buyer meetup</button>' : '') + '<div class="gap"></div><button type="button" class="secondary" id="ccx">Back</button>');
      var put = async function (patch, btn, msg) {
        btn.disabled = true;
        var x = await A.sb().from('partner_consoles').update(patch).eq('id', r.id).select('id').single();
        if (x.error) { $('cerr').textContent = 'Couldn’t save: ' + x.error.message; btn.disabled = false; return; }
        busy = false; await refresh(); A.toast(msg); go('consoles');
        if (patch.sale_at) bookedConsole(p, true, patch.buyer_name, patch.buyer_contact, patch.sale_at, patch.sale_location, r.model);
      };
      var saleTz = function () { $('ctz').textContent = A.tzHint($('cw').value, $('cl').value); }; $('cw').oninput = saleTz; $('cl').oninput = saleTz; saleTz();
      $('cr').onchange = function () { saleId = this.value; go('cbook', undefined, true); };
      if ($('coff')) $('coff').onclick = function () { put({ sale_at: null, sale_location: '', buyer_name: '', buyer_contact: '' }, this, 'Cancelled'); };
      $('csv').onclick = function () {
        if (!$('cw').value) { $('cerr').textContent = 'Choose when.'; return; }
        put({ sale_at: A.zonedToUtc($('cw').value, A.typedTz($('cl').value, 'Australia/Brisbane')).toISOString(), sale_location: $('cl').value.trim(), buyer_name: $('cn').value.trim(), buyer_contact: $('cc').value.trim() }, this, isSelf(p) ? 'Booked ✓' : 'Booked ✓ ' + first(p) + ' has been told.');
      };
    }
    $('ck').onchange = function () { bookKind = this.value; go('cbook', undefined, true); };
    if ($('cwho')) $('cwho').onchange = function () { chosen = this.value; saleId = ''; listings = null; go('cbook', undefined, true); };
    $('ccx').onclick = function () { go('consoles'); };
  }

  // A console deal card's "Book the meetup" comes here: Townsville starts on Aston, anywhere else on Ethan. false = not handled.
  function bookFromDeal(d) {
    if (!enabled() || !isOwner()) return false;
    var m = modelFromText(d.title || d.model); if (!m) return false;
    var x = price(m), ask = d.asking ? Number(d.asking) : null;
    chosen = /townsville/i.test(d.city || '') && D.partners[0] ? D.partners[0].id : me(); listings = null;
    prefill = { model: m, seller: d.seller_name || '', url: d.url || '', image: d.image_url || '', agreed: x ? Math.min(ask || Infinity, (x.open_cents + 5000) / 100) : ask, note: (Array.isArray(d.faults) ? d.faults : []).join(', ') };
    bookKind = 'buy'; go('cbook'); return true;
  }

  function tabs(set, tab, ICON) {
    var picks = enabled() ? rowsFor(partner(), 'booked').length + rowsFor(partner(), 'bought').filter(function (r) { return r.sale_at; }).length : 0;
    set(tab('cpick', 'Meetups', ICON.cal, picks ? '<span class="dot">' + picks + '</span>' : '') + tab('csell', 'Sell', ICON.box) + tab('cmoney', 'Money', '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/></svg>') + tab('chow', 'How to', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6v.3"/><path d="M12 17h.01"/></svg>'));
  }
  // who Ethan's normal Book screen can book a console for: the consoles partners, and himself
  function bookList() { return isOwner() && me() ? D.partners.concat([{ id: me(), name: 'Me (Ethan)' }]) : []; }
  function book(id, kind) { chosen = id; bookKind = kind === 'sell' ? 'sell' : 'buy'; saleId = ''; prefill = null; listings = null; go('cbook'); }
  window.CONSOLES = { bookList: bookList, book: book, tabs: tabs, card: card, dayCards: dayCards, enabled: enabled, refresh: refresh, bookFromDeal: bookFromDeal, pickups: function () { return enabled() ? rowsFor(partner(), 'booked').length : 0; } };
  var tries = 0, timer = setInterval(function () { if (me() && A.sb() && A.profile().role) { clearInterval(timer); refresh(); if (window.__wantConsoles) { window.__wantConsoles = false; go(CONSOLE_APP ? 'cpick' : 'consoles'); } } else if (++tries > 60) clearInterval(timer); }, 500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
})();
