(function () {
  'use strict';
  // No zoom, ever: block double-tap and pinch zoom. Cancelling a double-tap would also swallow the second tap's click,
  // so for buttons/links/chips we send that click ourselves — fast taps on + and − all still count.
  (function () {
    var last = 0, sx = 0, sy = 0;
    document.addEventListener('touchstart', function (e) { var t = e.touches[0]; if (t) { sx = t.clientX; sy = t.clientY; } }, { passive: true });
    document.addEventListener('touchend', function (e) {
      var now = Date.now(), t = e.changedTouches[0], moved = t && (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10);
      var isField = e.target && e.target.closest && e.target.closest('input, textarea, select');
      if (!moved && !isField && now - last <= 400 && e.touches.length === 0) {
        e.preventDefault();
        var hit = e.target && e.target.closest ? e.target.closest('button, a, label, .chip, .tab') : null;
        if (hit && !hit.disabled) hit.click();
      }
      last = now;
    }, { passive: false });
    ['gesturestart', 'gesturechange'].forEach(function (g) { document.addEventListener(g, function (e) { e.preventDefault(); }); });
  })();
  var D = window.Deductions;
  var $app = document.getElementById('app');
  var $banner = document.getElementById('banner');
  var $tabs = document.getElementById('tabs');
  var $actions = document.getElementById('actions');
  var sb = null, session = null;
  var VERSION = (window.CONFIG && window.CONFIG.APP_VERSION) || 'dev';
  var MIN_SHIP = 5;
  // Each page keeps its own saved login and data (BRAND.prefix). This MUST come before the first load() below: it used to sit further down, so at startup every saved value (your role, partners, phones, meetups) was read from the wrong key and the app opened as an empty partner screen until the network answered (the tab bar flip).
  var PFX = (window.BRAND && window.BRAND.prefix) || 'declan_', AUTH_KEY = (window.BRAND && window.BRAND.authKey) || 'declan-auth';
  var DEALS_APP = !!(window.BRAND && window.BRAND.deals); // 19 Dec: deals.html = the Deals app (Deals + Book only), its own home-screen icon and alerts
  var catalogue = load('catalogue', { models: [], deds: [] });
  var listPrices = load('listprices', []);
  var onb = load('onb', { items: [], progress: [] });
  var onbOpen = false;
  var onbMyOpen = load('onbopen', false);
  var avail = load('avail', []);
  var serverPhones = load('phones', []);
  var serverBatches = load('batches', []);
  var queue = load('queue', []);
  var agreementRows = load('agreements', []);
  var profile = load('profile', { name: '', role: '', price_city: 'townsville', city_name: '', timezone: '', calendar_token: '', signed_off_at: null, avail_on: false, avail_start: null, avail_end: null, meet: '', ship: {}, tested: null });
  var meetups = load('meetups', []);
  var funds = load('funds', []), deals = load('deals', []), dealFilter = 'all', dealCity = 'all';
  var payments = load('payments', []);
  var mintSettled = load('mintsettled', []);
  var ownerPages = load('ownerpages', {});
  var ownerData = load('ownerdata', { ff: [], bands: [], settings: {}, valuations: [] });
  var S = window.Statement;
  var partnersList = load('partners', []);
  var settings = load('settings', {});
  var lastSync = load('lastsync', null);
  var draft = load('draft', null);

  // ---------- helpers ----------
  // Each app page keeps its own saved login and saved data, so the VA app and a buying app can both stay logged in on one phone (a page sets BRAND.prefix / BRAND.authKey; the others keep the old names)
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(PFX + k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { if (v === null) localStorage.removeItem(PFX + k); else localStorage.setItem(PFX + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(c) { return (c < 0 ? '−' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-AU', { minimumFractionDigits: Math.abs(c) % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }); }
  // small confirmation that slides up above the tab bar (17 Dec: app-store feel)
  function toast(text) { try { var old = document.querySelector('.toast'); if (old) old.remove(); var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = text; document.body.appendChild(t); setTimeout(function () { if (t.parentNode) t.remove(); }, 2300); } catch (e) { /* cosmetic */ } }
  // iPhone Safari only shows the pressed state (:active) when something listens for touches
  document.addEventListener('touchstart', function () {}, { passive: true });
  function storageText(gb) { return gb >= 1024 && gb % 1024 === 0 ? (gb / 1024) + 'TB' : gb + 'GB'; }
  function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  function isNetworkError(e) { return !navigator.onLine || /fetch|network|load failed|timeout/i.test((e && e.message) || ''); }
  function $(id) { return document.getElementById(id); }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function dollarsToCents(v) { var n = parseFloat(v); return isNaN(n) ? null : Math.round(n * 100); }
  // Android version of the install / alerts / calendar instructions. Only the Sydney page asks for it.
  function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function isAndroidMode() { return !!(window.BRAND && window.BRAND.platform === 'android'); } // Sydney page: instructions are Android-only, whatever phone is looking at them
  function androidLinks() { return isAndroidMode() && !isIOS(); } // text and map links must match the phone actually in use
  var installPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installPrompt = e; });
  // sms: links put the message after "?" on Android and after "&" on iPhone.
  function smsTo(n, body) { return 'sms:' + n + (body ? (androidLinks() ? '?' : '&') + 'body=' + encodeURIComponent(body) : ''); }
  function isStandalone() { return !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)); }
  function fmtDate(iso) { var d = new Date(iso); return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }); }
  function persistDraft() { save('draft', draft); }
  // On logout, forget the previous person's saved data so the next login on this phone starts clean.
  function clearCaches() { ['profile', 'phones', 'batches', 'meetups', 'settings', 'partners', 'lastsync', 'payments', 'mintsettled', 'ownerpages', 'ownerdata', 'listprices', 'pushhtml', 'onb', 'consoles', 'consoleopts', 'avail', 'sellerticks', 'agreements', 'vamodels', 'vadeds', 'valeads', 'consolesteps', 'askthread', 'deals', 'funds'].forEach(function (k) { save(k, null); }); buyerRows = []; buyersLoaded = false; askThread = []; agreementRows = []; listPrices = []; pushHtml = ''; onb = { items: [], progress: [] }; avail = []; profile = { name: '', role: '', price_city: 'townsville', city_name: '', timezone: '', calendar_token: '' }; serverPhones = []; serverBatches = []; payments = []; mintSettled = []; ownerPages = {}; ownerData = { ff: [], bands: [], settings: {}, valuations: [] }; deals = []; funds = []; meetups = []; settings = {}; partnersList = []; lastSync = null; }
  // The version stamp is year.month.day.hhmm (e.g. 2026.11.03.2013) — show it as a plain "Updated 3 Nov, 8:13 pm".
  function versionText(v) {
    var m = /^(\d{4})\.(\d\d)\.(\d\d)\.(\d\d)(\d\d)$/.exec(v || '');
    if (!m) return 'Test version';
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return 'App updated ' + d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  }
  function isOwner() { return profile.role === 'owner'; }
  function isVA() { return profile.role === 'va'; }
  function isStaff() { return profile.role === 'owner' || profile.role === 'va'; } // Ethan or the VA: sees every meetup for the partners in scope
  var CONSOLE_APP = !!(window.BRAND && window.BRAND.consoles); // consoles.html = Cash for Consoles: Aston's own app, console screens only
  function homeView() { return CONSOLE_APP ? 'cpick' : DEALS_APP ? 'dnew' : isOwner() ? 'otoday' : isVA() ? 'vaprice' : 'home'; }
  // ---- what a damaged phone pays, and how close to the step-up ($30 -> $35) ----
  function feeCard() {
    if (isOwner() || !session) return '';
    var f = +settings.fee_damaged_cents, bonus = +settings.fee_bonus_cents, after = +settings.fee_bonus_after;
    if (!f) return '';
    var ords = S.monthOrdinals(allPhones()), nowK = new Date(Date.now() + 10 * 3600000), month = nowK.getUTCFullYear() + '-' + nowK.getUTCMonth(), n = 0;
    allPhones().forEach(function (p) { if (p.type === 'damaged' && ords[p.id]) { var d = new Date(new Date(p.bought_at).getTime() + 10 * 3600000); if (d.getUTCFullYear() + '-' + d.getUTCMonth() === month) n++; } });
    var line;
    if (!after || !bonus) line = 'You earn <b>' + money(f) + '</b> for every damaged phone you buy.';
    else if (n >= after) line = 'You’re past ' + after + ' this month, so every damaged phone now pays <b>' + money(bonus) + '</b> for the rest of the month.';
    else line = 'You earn <b>' + money(f) + '</b> for every damaged phone. After <b>' + after + '</b> in a month, each one pays <b>' + money(bonus) + '</b> for the rest of that month.';
    return '<div class="card"><b>Your fee</b><div style="margin-top:8px;line-height:1.4">' + line + '</div>' + (after && bonus ? '<div class="row between" style="margin-top:10px"><span class="muted">Damaged phones this month</span><b>' + (n >= after ? n + ' (past ' + after + ')' : n + ' of ' + after) + '</b></div><div class="bar" style="margin:8px 0 0"><i style="width:' + Math.min(100, Math.round(n / after * 100)) + '%"></i></div>' : '') + '</div>';
  }
  // ---- my details: where I usually meet people + the address Ethan needs for my shipping label ----
  function detailsDone() { var sh = profile.ship || {}; return !!(profile.meet && sh.name && sh.street && sh.suburb && sh.state && sh.postcode); }
  function detailsCard() {
    if (isOwner() || detailsDone()) return '';
    return '<div class="card"><b>Add your details</b><div class="muted" style="margin:6px 0 12px">Where you usually meet people, and the address Ethan needs to send your shipping label.</div><button id="detailsgo">Add my details</button></div>';
  }
  function viewDetails() {
    var sh = profile.ship || {}, states = ['QLD', 'NSW', 'VIC', 'SA', 'WA', 'TAS', 'NT', 'ACT'];
    shell('<h1>My details</h1><div class="card"><b>Where you usually meet people</b><label>Meeting spot</label><input id="d_meet" autocomplete="off" placeholder="e.g. Stockland Aitkenvale, food court" value="' + esc(profile.meet || '') + '"><div class="hint">Ethan uses this when he books your meetups. Your confirm message includes it.</div></div>' +
      '<div class="card"><b>Address for your shipping label</b><div class="muted" style="margin:4px 0 0">Ethan fills in your label from this. It’s only seen by Ethan.</div>' +
      '<label>Full name</label><input id="d_name" autocomplete="name" value="' + esc(sh.name || '') + '"><label>Phone</label><input id="d_phone" type="tel" inputmode="tel" autocomplete="tel" value="' + esc(sh.phone || '') + '">' +
      '<label>Street address</label><input id="d_street" autocomplete="street-address" value="' + esc(sh.street || '') + '"><label>Suburb</label><input id="d_suburb" autocomplete="address-level2" value="' + esc(sh.suburb || '') + '">' +
      '<div class="row"><div><label>State</label><select id="d_state"><option value="">Choose</option>' + states.map(function (x) { return '<option' + (sh.state === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div><div><label>Postcode</label><input id="d_post" inputmode="numeric" autocomplete="postal-code" maxlength="4" value="' + esc(sh.postcode || '') + '"></div></div>' +
      '<div class="err" id="err"></div></div><button id="save">Save</button><div class="gap"></div><button class="secondary" id="cancel">Back</button>');
    $('cancel').onclick = function () { go('home'); };
    $('save').onclick = async function () {
      var v = { meet: $('d_meet').value.trim(), name: $('d_name').value.trim(), phone: $('d_phone').value.trim(), street: $('d_street').value.trim(), suburb: $('d_suburb').value.trim(), state: $('d_state').value, postcode: $('d_post').value.trim() };
      if (!v.meet) { $('err').textContent = 'Add where you usually meet people.'; return; }
      if (!v.name || !v.street || !v.suburb || !v.state || !/^\d{4}$/.test(v.postcode)) { $('err').textContent = 'Fill in your name, street, suburb, state and a 4-digit postcode.'; return; }
      if (!navigator.onLine) { $('err').textContent = 'You need signal to save this.'; return; }
      $('save').disabled = true;
      var r = await sb.rpc('set_my_details', { p_meet: v.meet, p_name: v.name, p_phone: v.phone, p_street: v.street, p_suburb: v.suburb, p_state: v.state, p_postcode: v.postcode });
      if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; $('save').disabled = false; return; }
      profile = Object.assign({}, profile, { meet: v.meet, ship: { name: v.name, phone: v.phone, street: v.street, suburb: v.suburb, state: v.state, postcode: v.postcode } }); save('profile', profile);
      go('home');
    };
  }

  // ---- agreements: read it, fill in your details and sign by typing your name. Ethan can countersign. ----
  async function loadAgreements() {
    if (!sb || !session || !session.user || !navigator.onLine) return;
    try {
      var r = await sb.from('agreements').select('id,partner_id,version,body_html,details,signed_name,signed_at,owner_signed_name,owner_signed_at');
      if (r && !r.error && r.data) { agreementRows = r.data; save('agreements', agreementRows); }
    } catch (e) { /* offline */ }
  }
  function agreementFor(partnerId, version) { return agreementRows.filter(function (r) { return r.partner_id === partnerId && r.version === version; })[0] || null; }
  function myAgreement() { return profile.agreement_version && session && session.user ? agreementFor(session.user.id, profile.agreement_version) : null; }
  function fmtStamp(iso) { return new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function agreementCard() {
    if (isOwner() || !profile.agreement_version || !(window.AGREEMENTS || {})[profile.agreement_version]) return '';
    var row = myAgreement();
    if (row) return '<div class="card"><div class="row between"><b>Your agreement</b><span class="pill sold">Signed</span></div><div class="muted" style="margin:6px 0 10px">Signed ' + esc(fmtStamp(row.signed_at)) + '.</div><button class="secondary small" id="agreego">View it</button></div>';
    return '<div class="card" style="border-color:var(--amber)"><b>Sign your agreement</b><div class="muted" style="margin:6px 0 12px">Read it, fill in your details and sign here in the app. It takes two minutes.</div><button id="agreego">Read and sign</button></div>';
  }
  function copyDoc(row) {
    var d = row.details || {};
    var rows = [['Full name', d.name], ['Date of birth', d.dob], ['Address', d.address], ['Mobile', d.mobile], ['Email', d.email]].map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + esc(x[1] || '') + '</td></tr>'; }).join('');
    var html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Trial agreement</title><style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 18px;color:#111}h3{margin:20px 0 4px}table{border-collapse:collapse;width:100%;margin:12px 0}td{border:1px solid #bbb;padding:8px}.eyebrow{letter-spacing:.12em;text-transform:uppercase;font-size:13px;color:#555}.sig{margin-top:20px;border-top:2px solid #111;padding-top:8px}@media print{body{margin:0}}</style></head><body><h1>One-week trial agreement</h1>' + row.body_html +
      '<h3>Quinn’s details</h3><table>' + rows + '</table>' +
      '<div class="sig"><b>Signed electronically by ' + esc(row.signed_name) + '</b><br>' + esc(fmtStamp(row.signed_at)) + '</div>' +
      (row.owner_signed_at ? '<div class="sig"><b>Countersigned by ' + esc(row.owner_signed_name) + '</b><br>' + esc(fmtStamp(row.owner_signed_at)) + '</div>' : '<div class="sig">Not yet countersigned by Ethan</div>') + '</body></html>';
    var url = URL.createObjectURL(new Blob([html], { type: 'text/html' })), w = window.open(url, '_blank'); if (!w) location.href = url;
  }
  function viewAgreement() {
    var A = (window.AGREEMENTS || {})[profile.agreement_version], row = myAgreement();
    if (!A) { go('home'); return; }
    if (row) {
      shell('<h1>Your agreement</h1><div class="card"><b>✓ Signed</b><div class="muted">You signed on ' + esc(fmtStamp(row.signed_at)) + '.' + (row.owner_signed_at ? ' Ethan countersigned on ' + esc(fmtStamp(row.owner_signed_at)) + '.' : ' Ethan will countersign.') + '</div></div><div class="card agree">' + row.body_html + '</div><button id="acopy">Open a copy to save or print</button><div class="gap"></div><button class="secondary" id="aback">Back</button>');
      $('acopy').onclick = function () { copyDoc(row); }; $('aback').onclick = function () { go('home'); }; return;
    }
    var sh = profile.ship || {}, email = session && session.user ? session.user.email || '' : '', addr = [sh.street, sh.suburb, sh.state, sh.postcode].filter(Boolean).join(', ');
    shell('<h1>' + esc(A.title) + '</h1><div class="card agree">' + A.html + '</div>' +
      '<div class="card"><b>Your details</b><label>Full name</label><input id="a_name" autocomplete="name" value="' + esc(sh.name || '') + '"><label>Date of birth</label><input id="a_dob" type="date"><label>Address</label><input id="a_addr" autocomplete="street-address" value="' + esc(addr) + '"><label>Mobile</label><input id="a_mob" type="tel" inputmode="tel" autocomplete="tel" value="' + esc(sh.phone || '') + '"><label>Email</label><input id="a_email" type="email" autocomplete="email" value="' + esc(email) + '"></div>' +
      '<div class="card"><label style="display:flex;gap:10px;align-items:flex-start;color:var(--text)"><input id="a_ok" type="checkbox" style="width:24px;height:24px;flex:none"><span>I am 18 or over, I have read this agreement, and I agree to it.</span></label><label>Type your full name to sign</label><input id="a_sig" autocomplete="off"><div class="hint">Typing your name here is your electronic signature. The date and time are recorded.</div><div class="err" id="err"></div></div>' +
      '<button id="asign">Sign agreement</button><div class="gap"></div><button class="secondary" id="aback">Back</button>');
    $('aback').onclick = function () { go('home'); };
    $('asign').onclick = async function () {
      var d = { name: $('a_name').value.trim(), dob: $('a_dob').value, address: $('a_addr').value.trim(), mobile: $('a_mob').value.trim(), email: $('a_email').value.trim() }, sig = $('a_sig').value.trim();
      if (!d.name || !d.dob || !d.address || !d.mobile || !d.email) { $('err').textContent = 'Fill in all of your details.'; return; }
      if (!$('a_ok').checked) { $('err').textContent = 'Tick the box to confirm you agree.'; return; }
      if (sig.toLowerCase().replace(/\s+/g, ' ') !== d.name.toLowerCase().replace(/\s+/g, ' ')) { $('err').textContent = 'Type your full name exactly as above to sign.'; return; }
      if (!navigator.onLine) { $('err').textContent = 'You need signal to sign.'; return; }
      $('asign').disabled = true;
      var r = await sb.rpc('sign_agreement', { p_version: profile.agreement_version, p_body: A.html, p_details: d, p_name: sig, p_ua: navigator.userAgent });
      if (r.error) { $('err').textContent = 'Couldn’t sign: ' + r.error.message; $('asign').disabled = false; return; }
      await loadAgreements(); go('agreement');
    };
  }
  function agreementOwnerCard() {
    var v = viewingPartner(); if (!v || !v.agreement_version) return '';
    var row = agreementFor(v.id, v.agreement_version);
    if (!row) return '<div class="card"><b>' + esc(v.name) + '’s agreement</b><div class="muted" style="margin-top:4px">Not signed yet. They sign it in their app (a card on Home).</div></div>';
    return '<div class="card"><div class="row between"><b>' + esc(v.name) + '’s agreement</b><span class="pill sold">Signed</span></div><div class="muted" style="margin:6px 0 10px">' + esc(row.signed_name) + ' signed ' + esc(fmtStamp(row.signed_at)) + '.' + (row.owner_signed_at ? ' You countersigned ' + esc(fmtStamp(row.owner_signed_at)) + '.' : ' Not countersigned yet.') + '</div><div class="row" style="gap:8px">' + (row.owner_signed_at ? '' : '<button class="small" data-acounter="' + row.id + '">Countersign</button>') + '<button class="secondary small" data-acopy="' + row.id + '">View signed copy</button></div></div>';
  }
  function bindAgreementsOwner() {
    [].forEach.call(document.querySelectorAll('[data-acopy]'), function (b) { b.onclick = function () { var r = agreementRows.filter(function (x) { return x.id === b.getAttribute('data-acopy'); })[0]; if (r) copyDoc(r); }; });
    [].forEach.call(document.querySelectorAll('[data-acounter]'), function (b) {
      b.onclick = async function () {
        var nm = window.prompt('Type your full name to countersign', 'Ethan Lancuba'); if (!nm || nm.trim().length < 3) return;
        b.disabled = true; var r = await sb.rpc('countersign_agreement', { p_id: b.getAttribute('data-acounter'), p_name: nm }); if (r.error) { alert('Couldn’t countersign: ' + r.error.message); b.disabled = false; return; }
        await loadAgreements(); go('omeetups', undefined, true);
      };
    });
  }
  // ---- one-time "send me a test alert" (hides for good once he says it arrived) ----
  var testState = '';
  function testCard() {
    if (isOwner() || profile.tested || !(window.CONFIG && window.CONFIG.VAPID_PUBLIC_KEY) || !('Notification' in window) || Notification.permission !== 'granted') return '';
    if (testState === 'sent') return '<div class="card"><b>Did the alert arrive?</b><div class="muted" style="margin:6px 0 12px">It should have buzzed your phone just now.</div><div class="row" style="gap:8px"><button id="testyes">Yes, it arrived</button><button class="secondary" id="testno">No</button></div></div>';
    if (testState === 'no') return '<div class="card"><b>Let’s fix that</b><div class="muted" style="margin:6px 0 12px">' + (isAndroidMode() ? 'Open the app from its <b>icon on your home screen</b>, not from Chrome. Then press and hold the icon, tap <b>App info</b> › <b>Notifications</b> and make sure they are on, and Do Not Disturb is off. Then try again.' : 'Open the app from its <b>Home Screen icon</b>, not Safari. Then check Settings › Notifications › Cash for Phones is on, and Focus or Do Not Disturb is off. Then try again.') + '</div><button id="testgo">Send another test</button></div>';
    return '<div class="card"><b>Check your alerts</b><div class="muted" style="margin:6px 0 12px">Send yourself one test alert. You only need to do this once.</div><button id="testgo">Send me a test alert</button><div class="err" id="testerr"></div></div>';
  }
  function bindTest() {
    if ($('testgo')) $('testgo').onclick = async function () {
      this.disabled = true; var r = await sb.functions.invoke('push-test');
      if (r.error || !r.data || !r.data.sent) { if ($('testerr')) $('testerr').textContent = 'No alert was sent. Turn alerts on first (Meetups tab), then try again.'; this.disabled = false; return; }
      testState = 'sent'; go('home', undefined, true);
    };
    if ($('testyes')) $('testyes').onclick = async function () { await sb.rpc('confirm_alerts_tested'); profile = Object.assign({}, profile, { tested: new Date().toISOString() }); save('profile', profile); testState = ''; go('home', undefined, true); };
    if ($('testno')) $('testno').onclick = function () { testState = 'no'; go('home', undefined, true); };
  }
  // ---- availability: Declan says when he's free each day; Ethan books meetups into those times ----
  function pTz(pid) { return partnerTz(pid) || 'Australia/Brisbane'; }
  function dayKey(offset, tz) { return new Date(Date.now() + (offset || 0) * 86400000).toLocaleDateString('en-CA', { timeZone: tz || profile.timezone || 'Australia/Brisbane' }); }
  function hmText(min) { var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am', h12 = h % 12 === 0 ? 12 : h % 12; return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + ap; }
  function hmInput(min) { return (Math.floor(min / 60) < 10 ? '0' : '') + Math.floor(min / 60) + ':' + (min % 60 < 10 ? '0' : '') + (min % 60); }
  function inputMin(v) { var m = /^(\d{1,2}):(\d{2})/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; }
  // a day can have several time slots: the first is in start/end, the rest in extra
  function winsOf(row) { var w = [[row.start_min, row.end_min]]; (row.extra || []).forEach(function (x) { if (x && x[1] > x[0]) w.push([x[0], x[1]]); }); return w.sort(function (p, q) { return p[0] - q[0]; }); }
  function winsText(w) { return w.map(function (x) { return hmText(x[0]) + ' – ' + hmText(x[1]); }).join(', '); }
  function inWins(av, mins) { return !!(av && av.ok && (av.wins || [[av.start, av.end]]).some(function (x) { return mins >= x[0] && mins < x[1]; })); }
  // what a partner has for one day: their own entry, else "same time every day" if it's on, else nothing
  function availFor(p, day) {
    // not started yet: no bookable times before the start date, whatever else is saved
    if (p.starts_on && day < p.starts_on) return { text: 'Starts ' + new Date(p.starts_on + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }), ok: false, wins: [] };
    var row = avail.filter(function (r) { return r.partner_id === p.id && r.day === day; })[0];
    if (row) { if (!row.available) return { text: 'Not available', ok: false, wins: [] }; var w = winsOf(row); return { text: winsText(w), start: w[0][0], end: w[w.length - 1][1], wins: w, ok: true }; }
    if (p.default_avail_enabled || p.avail_on) { var st = p.default_avail_start_min != null ? p.default_avail_start_min : p.avail_start, en = p.default_avail_end_min != null ? p.default_avail_end_min : p.avail_end; if (st != null) return { text: hmText(st) + ' – ' + hmText(en) + ' (every day)', start: st, end: en, wins: [[st, en]], ok: true }; }
    return null;
  }
  function myPartner() { return { id: session && session.user && session.user.id, avail_on: profile.avail_on, avail_start: profile.avail_start, avail_end: profile.avail_end, starts_on: profile.starts_on }; }
  async function loadAvailability() {
    if (!sb || !session || !navigator.onLine) return;
    try {
      var r = await sb.from('partner_availability').select('partner_id,day,available,start_min,end_min,extra').gte('day', dayKey(-1)).order('day');
      if (r.error) return;
      var before = JSON.stringify(avail); avail = r.data; save('avail', avail);
      if (JSON.stringify(avail) !== before && ['home', 'omeetups', 'otoday', 'avail'].indexOf(current) > -1 && current !== 'avail' && !typingNow()) softRefresh();
      if (JSON.stringify(avail) !== before) rerenderVA();
    } catch (e) { /* offline */ }
  }
  function availCard() {
    if (isOwner() || !session || !session.user) return '';
    var t = availFor(myPartner(), dayKey(0)), tm = availFor(myPartner(), dayKey(1)), t3 = availFor(myPartner(), dayKey(2));
    return '<div class="card"><div class="row between"><b>Your times</b><button class="link fixed" id="availgo" style="width:auto">' + (t ? 'Change' : 'Set today') + '</button></div>' +
      '<div class="row between" style="margin-top:8px"><span class="muted">Today</span><b>' + (t ? esc(t.text) : '<span style="color:var(--amber)">not set yet</span>') + '</b></div>' +
      '<div class="row between" style="margin-top:6px"><span class="muted">Tomorrow</span><span>' + (tm ? esc(tm.text) : 'not set') + '</span></div></div>';
  }
  // A plain list of a partner's next 7 days: free times, booked times and what is still open, in words (not a bar to squint at)
  function timesTable(v) {
    if (!v) return '';
    var tz = v.timezone || 'Australia/Brisbane', rows = '', free = 0, nb = 0;
    function dayOfIso(iso) { var p = tzParts(new Date(iso).getTime(), tz); return p.year + '-' + p.month + '-' + p.day; }
    for (var d = 0; d < 7; d++) {
      var key = dayKey(d, tz), a = availFor(v, key), wins = a && a.ok ? (a.wins || [[a.start, a.end]]) : [];
      var bk = meetups.filter(function (m) { return m.partner_id === v.id && m.status === 'booked' && dayOfIso(m.starts_at) === key; }).map(function (m) { var p = tzParts(new Date(m.starts_at).getTime(), tz); return { min: (+p.hour % 24) * 60 + +p.minute, len: busyLen(m), who: m.seller_name || '' }; }).sort(function (x, y) { return x.min - y.min; });
      var open = [], nowMin = null;
      if (d === 0) { var np = tzParts(Date.now(), tz); nowMin = (+np.hour % 24) * 60 + +np.minute; }
      wins.forEach(function (w) {
        var cur = nowMin !== null ? Math.max(w[0], nowMin) : w[0];
        bk.forEach(function (b) { if (b.min >= w[1] || b.min + b.len <= cur) return; if (b.min > cur) open.push([cur, b.min]); cur = Math.max(cur, b.min + b.len); });
        if (cur < w[1]) open.push([cur, w[1]]);
      });
      open = open.filter(function (x) { return x[1] - x[0] >= 10; });
      nb += bk.length; if (a && a.ok) free++;
      var lab = new Date(key + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
      var body;
      if (!a) body = '<span class="avt-pill unset">Not set yet</span>';
      else if (!a.ok) body = '<span class="avt-pill off">Off</span>';
      else body = '<div class="avt-line"><span class="avt-k">Free</span><span class="avt-v">' + esc(winsText(wins)) + '</span></div>' +
        '<div class="avt-line"><span class="avt-k">Booked</span><span class="avt-v">' + (bk.length ? esc(bk.map(function (b) { return hmText(b.min) + (b.who ? ' ' + b.who : ''); }).join(', ')) : '<span class="muted">nothing yet</span>') + '</span></div>' +
        '<div class="avt-line"><span class="avt-k">Open</span><span class="avt-v">' + (open.length ? '<b>' + esc(winsText(open)) + '</b>' : '<span class="muted">nothing left</span>') + '</span></div>';
      rows += '<div class="avt-row"><div class="avt-day"><b>' + esc(lab) + '</b>' + (d === 0 ? '<span class="muted">today</span>' : d === 1 ? '<span class="muted">tomorrow</span>' : '') + '</div><div class="avt-main">' + body + '</div></div>';
    }
    return '<div class="card avt"><div class="row between"><b>' + esc(v.name) + '’s times, next 7 days</b><span class="muted">' + free + ' of 7 days free' + (nb ? ' · ' + nb + ' booked' : '') + '</span></div>' + rows + '<div class="muted avt-note">“Open” is free time with no meetup in it (each meetup takes about 10 minutes).</div></div>';
  }
  // a text to a partner who has not set times for a day: opens Messages with their number and the day already in it (Ethan taps Send; the app cannot send SMS by itself)
  function askTimesLink(p, key, cls) {
    if (!p || !p.ship_phone || p.role === 'owner') return '';
    var first = String(p.name || '').split(' ')[0] || 'there', day = new Date(key + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' });
    var txt = 'Hey ' + first + ', a seller has asked to meet on ' + day + '. Please put your times for that day in the app (When are you free).';
    return ' <a class="' + (cls || 'maplink') + '" href="' + smsTo(telFor(p.ship_phone), txt) + '">Ask ' + esc(first) + ' for ' + esc(new Date(key + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long' })) + '</a>';
  }
  // Ethan's view of the week: ONE list per day. His own meetups and the partner's are mixed in time order (each tagged with who), under the partner's free times, with what is still open.
  function weekCard(v) {
    if (!v) return '';
    var tz = v.timezone || 'Australia/Brisbane', me = partnersList.filter(function (p) { return p.role === 'owner'; })[0], first = String(v.name).split(' ')[0], rows = '', freeDays = 0, total = 0;
    function dayOfIso(iso) { var p = tzParts(new Date(iso).getTime(), tz); return p.year + '-' + p.month + '-' + p.day; }
    function minOf(iso) { var p = tzParts(new Date(iso).getTime(), tz); return (+p.hour % 24) * 60 + +p.minute; }
    for (var d = 0; d < 7; d++) {
      var key = dayKey(d, tz), a = availFor(v, key), wins = a && a.ok ? (a.wins || [[a.start, a.end]]) : [];
      if (a && a.ok) freeDays++;
      var list = meetups.filter(function (m) { return m.status === 'booked' && (m.partner_id === v.id || (me && m.partner_id === me.id)) && dayOfIso(m.starts_at) === key; }).sort(function (x, y) { return new Date(x.starts_at) - new Date(y.starts_at); });
      total += list.length;
      var theirs = list.filter(function (m) { return m.partner_id === v.id; }).map(function (m) { var st = minOf(m.starts_at); return [st, st + busyLen(m)]; }).sort(function (x, y) { return x[0] - y[0]; });
      var open = [], nowMin = null; if (d === 0) { var np = tzParts(Date.now(), tz); nowMin = (+np.hour % 24) * 60 + +np.minute; }
      wins.forEach(function (w) {
        var cur = nowMin !== null ? Math.max(w[0], nowMin) : w[0];
        theirs.forEach(function (b) { if (b[0] >= w[1] || b[1] <= cur) return; if (b[0] > cur) open.push([cur, b[0]]); cur = Math.max(cur, b[1]); });
        if (cur < w[1]) open.push([cur, w[1]]);
      });
      open = open.filter(function (x) { return x[1] - x[0] >= 10; });
      var lab = new Date(key + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
      var avl = !a ? '<span class="wk-pill unset">' + esc(first) + ': times not set</span>' + askTimesLink(v, key, 'maplink') : !a.ok ? '<span class="wk-pill off">' + esc(first) + ' is off</span>' : '<span class="wk-pill free">' + esc(first) + ' free ' + esc(winsText(wins)) + '</span>';
      var meet = list.map(function (m) {
        var mine = me && m.partner_id === me.id, p = tzParts(new Date(m.starts_at).getTime(), tz);
        return '<div class="wk-m" data-wkm="' + m.id + '"><span class="wk-time">' + esc(hmText((+p.hour % 24) * 60 + +p.minute)) + '</span><span class="wk-tag ' + (mine ? 'you' : 'them') + '">' + (mine ? 'You' : esc(first)) + '</span><span class="wk-who">' + esc(m.seller_name || '') + (m.location ? ' · ' + esc(m.location) : '') + '</span></div>';
      }).join('');
      if (d > 1 && !list.length && !a) { rows += '<div class="wk-day quiet"><b>' + esc(lab) + '</b>' + askTimesLink(v, key, 'maplink') + '</div>'; continue; }
      rows += '<div class="wk-day"><div class="wk-h"><b>' + esc(lab) + '</b>' + (d === 0 ? '<span class="muted">today</span>' : d === 1 ? '<span class="muted">tomorrow</span>' : '') + '</div>' + avl + meet +
        (a && a.ok && open.length ? '<div class="wk-open">' + esc(first) + ' still open: <b>' + esc(winsText(open)) + '</b></div>' : '') + (!list.length ? '<div class="muted wk-none">Nothing booked</div>' : '') + '</div>';
    }
    return '<div class="card wk"><div class="row between"><b>Next 7 days</b><span class="muted">' + esc(first) + ' free ' + freeDays + ' of 7' + (total ? ' · ' + total + ' booked' : '') + '</span></div>' + rows + '<div class="muted wk-note">You and ' + esc(first) + ' together. Tap a meetup to change it. Each meetup takes about 10 minutes.</div></div>';
  }
  function availOwnerCard() {
    var v = viewingPartner(); if (!v) return '';
    return weekCard(v);
  }
  function viewAvail() {
    var me = myPartner(), days = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return dayKey(d); }), every = !!profile.avail_on, ev = { s: profile.avail_start != null ? profile.avail_start : 16 * 60, e: profile.avail_end != null ? profile.avail_end : 20 * 60 };
    var st = days.map(function (k) {
      var row = avail.filter(function (r) { return r.partner_id === me.id && r.day === k; })[0];
      if (row) return row.available ? { mode: 'free', had: true, wins: winsOf(row) } : { mode: 'off', had: true, wins: [[16 * 60, 20 * 60]] };
      return { mode: 'unset', had: false, wins: [[16 * 60, 20 * 60]] };
    });
    function lab(i) { return i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(days[i] + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }); }
    function draw() {
      var y = window.scrollY, h = '<h1>When are you free?</h1><div class="muted" style="margin:-6px 0 14px">Set as many days as you like, ahead of time. Got a gap in the day? Add another time slot. You are only asked about days you leave as “Not set”.</div>';
      days.forEach(function (k, i) {
        var d = st[i];
        h += '<div class="card avday"><div class="row between"><b>' + esc(lab(i)) + '</b></div><div class="seg" style="margin:8px 0 6px">' +
          [['unset', 'Not set'], ['free', 'Free'], ['off', 'Off']].map(function (m) { return '<button type="button" class="' + (d.mode === m[0] ? 'on' : '') + '" data-mode="' + m[0] + '" data-i="' + i + '">' + m[1] + '</button>'; }).join('') + '</div>';
        if (d.mode === 'free') {
          h += d.wins.map(function (w, j) {
            return '<div class="winrow"><div><label>From</label><input type="time" data-i="' + i + '" data-j="' + j + '" data-f="0" value="' + hmInput(w[0]) + '"></div><div><label>To</label><input type="time" data-i="' + i + '" data-j="' + j + '" data-f="1" value="' + hmInput(w[1]) + '"></div>' +
              (d.wins.length > 1 ? '<button type="button" class="link rm" data-rm="' + i + '" data-j="' + j + '">Remove</button>' : '') + '</div>';
          }).join('') + '<div class="row links"><button type="button" class="link" data-addw="' + i + '" style="width:auto">＋ Add another time slot</button><button type="button" class="link" data-copyall="' + i + '" style="width:auto">Copy to every day</button></div>';
        } else if (d.mode === 'off') h += '<div class="muted">You won’t be booked this day.</div>';
        else h += '<div class="muted">Nothing set. You will be asked about this day.</div>';
        h += '</div>';
      });
      h += '<div class="card"><label class="chk"><input type="checkbox" id="av_all"' + (every ? ' checked' : '') + '><span>Same time every day</span></label><div class="hint">Works every day at the same time? Tick this and you will never be asked.</div>' +
        '<div id="av_ev"' + (every ? '' : ' hidden') + '><div class="winrow"><div><label>From</label><input id="ev_s" type="time" value="' + hmInput(ev.s) + '"></div><div><label>To</label><input id="ev_e" type="time" value="' + hmInput(ev.e) + '"></div></div></div></div>' +
        '<div class="err" id="err"></div><button id="save">Save my times</button><div class="muted" style="text-align:center;margin-top:8px">Saving sends Ethan (and the assistant who books for you) a quick notification with your times.</div><div class="gap"></div><button class="secondary" id="cancel">Back</button>';
      shell(h); window.scrollTo(0, y);
      all('[data-mode]').forEach(function (b) { b.onclick = function () { st[+b.getAttribute('data-i')].mode = b.getAttribute('data-mode'); draw(); }; });
      all('input[data-f]').forEach(function (el) { el.oninput = el.onchange = function () { var m = inputMin(el.value); st[+el.getAttribute('data-i')].wins[+el.getAttribute('data-j')][+el.getAttribute('data-f')] = m; }; });
      all('[data-addw]').forEach(function (b) { b.onclick = function () { var w = st[+b.getAttribute('data-addw')].wins, last = w[w.length - 1], s0 = Math.min(last[1] + 60, 22 * 60); w.push([s0, Math.min(s0 + 120, 1439)]); draw(); }; });
      all('[data-rm]').forEach(function (b) { b.onclick = function () { st[+b.getAttribute('data-rm')].wins.splice(+b.getAttribute('data-j'), 1); draw(); }; });
      all('[data-copyall]').forEach(function (b) { b.onclick = function () { var src = st[+b.getAttribute('data-copyall')].wins; st.forEach(function (d, i) { if (i !== +b.getAttribute('data-copyall')) { d.mode = 'free'; d.wins = src.map(function (x) { return [x[0], x[1]]; }); } }); draw(); }; });
      $('av_all').onchange = function () { every = this.checked; $('av_ev').hidden = !every; };
      $('ev_s').onchange = function () { var m = inputMin(this.value); if (m !== null) ev.s = m; }; $('ev_e').onchange = function () { var m = inputMin(this.value); if (m !== null) ev.e = m; };
      $('cancel').onclick = function () { go('home'); };
      $('save').onclick = async function () {
        var ups = [], dels = [], err = '';
        st.forEach(function (d, i) {
          if (err) return;
          if (d.mode === 'free') {
            var w = d.wins.filter(function (x) { return x[0] !== null && x[1] !== null; }).map(function (x) { return [x[0], x[1]]; });
            if (!w.length || w.some(function (x) { return x[1] <= x[0]; })) { err = lab(i) + ': pick a start time that is before the end time.'; return; }
            w.sort(function (p, q) { return p[0] - q[0]; }); var merged = [];
            w.forEach(function (x) { var l = merged[merged.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push(x); }); // overlapping slots become one
            ups.push({ partner_id: me.id, day: days[i], available: true, start_min: merged[0][0], end_min: merged[0][1], extra: merged.slice(1) });
          } else if (d.mode === 'off') ups.push({ partner_id: me.id, day: days[i], available: false, start_min: null, end_min: null, extra: [] });
          else if (d.had) dels.push(days[i]);
        });
        if (every && (ev.e <= ev.s)) err = 'For “Same time every day”, pick a start time that is before the end time.';
        if (err) { $('err').textContent = err; return; }
        if (!navigator.onLine) { $('err').textContent = 'You need signal to send this to Ethan.'; return; }
        $('save').disabled = true;
        if (ups.length) { var r = await sb.from('partner_availability').upsert(ups, { onConflict: 'partner_id,day' }); if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; $('save').disabled = false; return; } }
        if (dels.length) { var r2 = await sb.from('partner_availability').delete().eq('partner_id', me.id).in('day', dels); if (r2.error) { $('err').textContent = 'Couldn’t save: ' + r2.error.message; $('save').disabled = false; return; } }
        if (every !== !!profile.avail_on || (every && (ev.s !== profile.avail_start || ev.e !== profile.avail_end))) {
          var rr = await sb.rpc('set_default_availability', { p_enabled: every, p_start: every ? ev.s : null, p_end: every ? ev.e : null });
          if (rr.error) { $('err').textContent = 'Saved your days, but couldn’t save “same time every day”: ' + rr.error.message; $('save').disabled = false; return; }
          profile = Object.assign({}, profile, { avail_on: every, avail_start: every ? ev.s : null, avail_end: every ? ev.e : null }); save('profile', profile);
        }
        await loadAvailability(); go('home');
      };
    }
    draw();
  }
  // ---- "Start here" checklist ----
  function onbDone(pid) {
    var set = {}; onb.progress.forEach(function (r) { if (r.partner_id === pid) set[r.item_id] = 1; });
    queue.forEach(function (i) { if (i.kind === 'onb' && i.pid === pid) { if (i.done) set[i.item] = 1; else delete set[i.item]; } });
    return set;
  }
  function toggleOnb(pid, item, done) {
    queue = queue.filter(function (i) { return !(i.kind === 'onb' && i.pid === pid && i.item === item); });
    queue.push({ kind: 'onb', pid: pid, item: item, done: done }); setQueue(queue); syncQueue(); go(current, undefined, true);
  }
  function onbRows(pid, who) {
    var done = onbDone(pid);
    return onb.items.map(function (it) {
      var on = !!done[it.id];
      return '<div class="onbrow"><button type="button" class="tick' + (on ? ' on' : '') + '" data-onb="' + it.id + '" data-pid="' + pid + '" aria-label="' + esc(it.label) + (on ? ' (done)' : ' (not done)') + '">' + (on ? '✓' : '') + '</button>' +
        '<div class="onbtext"><b>' + esc(it.label) + '</b><div class="muted">' + esc(it.detail || '') + '</div></div>' + (it.link && who === 'partner' ? '<a class="onblink" href="' + esc(it.link) + '">Open</a>' : '') + '</div>';
    }).join('');
  }
  function onbCount(pid) { var d = onbDone(pid); return onb.items.filter(function (it) { return d[it.id]; }).length; }
  function bindOnb() { all('[data-onb]').forEach(function (b) { b.onclick = function () { var pid = b.getAttribute('data-pid'), id = b.getAttribute('data-onb'); toggleOnb(pid, id, !onbDone(pid)[id]); }; }); }
  // for Declan / Quinn: top of Home
  function onbCard() {
    if (!settings.guides_published || !onb.items.length || !session || !session.user) return '';
    var pid = session.user.id, n = onbCount(pid), total = onb.items.length, signed = profile.signed_off_at, done = onbDone(pid);
    if (n === total && signed) return '<div class="card"><div class="row between"><b>✓ Start here</b><span class="muted">All done · signed off by Ethan</span></div></div>';
    var next = onb.items.filter(function (it) { return !done[it.id]; })[0];
    return '<div class="card"><div class="row between"><b>Start here</b><button class="link fixed" id="onbmytoggle" style="width:auto">' + (onbMyOpen ? 'Hide' : 'Show steps') + '</button></div>' +
      '<div class="row between" style="margin-top:6px"><span class="muted">' + n + ' of ' + total + ' done</span></div><div class="bar" style="margin:8px 0"><i style="width:' + Math.round(n / total * 100) + '%"></i></div>' +
      (n === total ? '<div class="good" style="margin-bottom:8px"><b>All done!</b> Ethan will sign you off.</div>' : !onbMyOpen && next ? '<div class="muted">Next: <b style="color:var(--text)">' + esc(next.label) + '</b></div>' : '') +
      (onbMyOpen ? '<div class="muted" style="margin-bottom:6px">Go through these in order. Tap the circle when you’ve done one.</div>' + onbRows(pid, 'partner') : '') + '</div>';
  }
  // for Ethan: the chosen partner's progress, with a sign-off
  function onbOwnerCard() {
    var v = viewingPartner(); if (!v || !onb.items.length) return '';
    var n = onbCount(v.id), total = onb.items.length, signed = (partnerById(v.id) || {}).signed_off_at;
    return '<div class="card"><div class="row between"><b>' + esc(v.name) + ' · ' + n + ' of ' + total + ' done</b><button class="link fixed" id="onbtoggle" style="width:auto">' + (onbOpen ? 'Hide' : 'Show') + '</button></div>' +
      '<div class="bar" style="margin:10px 0"><i style="width:' + Math.round(n / total * 100) + '%"></i></div>' +
      (signed ? '<div class="good"><b>Signed off ✓</b> ' + fmtDate(signed) + '</div>' : '') +
      (onbOpen ? '<div class="muted" style="margin-bottom:6px">You can tick the practice ones for them.</div>' + onbRows(v.id, 'owner') : '') +
      '<div class="gap"></div><button class="' + (signed ? 'secondary' : '') + '" id="signoff">' + (signed ? 'Undo sign-off' : 'Sign ' + esc(v.name) + ' off') + '</button></div>';
  }
  function bindOnbOwner() {
    bindOnb();
    if ($('onbtoggle')) $('onbtoggle').onclick = function () { onbOpen = !onbOpen; go(current, undefined, true); };
    if ($('signoff')) $('signoff').onclick = async function () {
      var v = viewingPartner(), cur = (partnerById(v.id) || {}).signed_off_at, val = cur ? null : new Date().toISOString();
      if (!cur && onbCount(v.id) < onb.items.length && !confirm(v.name + ' hasn’t finished the checklist yet. Sign off anyway?')) return;
      var r = await sb.from('partners').update({ signed_off_at: val }).eq('id', v.id).select('id');
      if (r.error || !(r.data || []).length) { alert('Couldn’t save that. Check your signal and try again.'); return; }
      partnersList = partnersList.map(function (p) { return p.id === v.id ? Object.assign({}, p, { signed_off_at: val }) : p; }); save('partners', partnersList);
      go(current, undefined, true);
    };
  }
  // ---- more than one partner (Declan in Townsville, Quinn in Melbourne, Harry in Sydney) ----
  var LOGOS = { Townsville: 'icons/logo.png', Melbourne: 'icons/logo-melbourne.png', Sydney: 'icons/logo-sydney.png', Perth: 'icons/logo-perth.png', Australia: 'icons/logo-parent.png' };
  function cityName() { if (window.BRAND && window.BRAND.va) return 'Australia'; return profile.city_name || (window.BRAND && window.BRAND.city) || 'Townsville'; } // the VA page is never branded as a city, whatever an old login left in the browser
  function logoSrc() { if (window.BRAND && window.BRAND.consoles) return 'icons/consoles-512.png'; return LOGOS[cityName()] || 'icons/logo.png'; }
  // Each partner lives in their own city's version (own icon, name and logo): Declan on the main address, Quinn on melbourne.html.
  // If someone opens the wrong one, send them to theirs. Ethan (owner) can use either.
  function cityRedirect(path, city) {
    var m = /(^|\/)(index\.html|melbourne\.html|sydney\.html|perth\.html)?$/.exec(path); if (!m) return null; // only the real entry pages, never a test page
    var on = /melbourne\.html$/.test(path) ? 'Melbourne' : /sydney\.html$/.test(path) ? 'Sydney' : /perth\.html$/.test(path) ? 'Perth' : 'Townsville';
    var page = { Townsville: './', Melbourne: 'melbourne.html', Sydney: 'sydney.html', Perth: 'perth.html' }[city];
    return page && on !== city ? page : null;
  }
  function routeToMyCity() { if (profile.role !== 'partner' || !profile.city_name) return; var to = cityRedirect(location.pathname, profile.city_name); if (to) location.replace(to + location.search); }
  var viewing = load('viewing', '');
  function partnerOptions() { return partnersList.filter(function (p) { return p.role === 'partner' && !p.archived; }); }
  // Ethan can book himself in too (his own Brisbane meetups): same booking form, seller reminders and Today list
  function bookOptions() { return partnersList.filter(function (p) { return (p.role === 'partner' && !p.archived) || p.role === 'owner'; }); }
  function consoleBookList() { return window.CONSOLES && window.CONSOLES.bookList ? window.CONSOLES.bookList() : []; }
  function bookName(p) { return p.role === 'owner' ? 'Me (Ethan)' : p.name; }
  function viewingPartner() { var ps = partnerOptions(); return ps.filter(function (p) { return p.id === viewing; })[0] || ps.slice().sort(function (a, b) { return String(b.app_seen_at || '').localeCompare(String(a.app_seen_at || '')); })[0] || null; }
  function pn() { var v = viewingPartner(); return v ? v.name : 'Declan'; }
  function manyPartners() { return isOwner() && partnerOptions().length > 1; }
  function partnerById(id) { return partnersList.filter(function (p) { return p.id === id; })[0] || null; }
  function partnerTz(id) { var p = partnerById(id); return (p && p.timezone) || (!isOwner() && profile.timezone) || 'Australia/Brisbane'; }
  function partnerBar() {
    if (!manyPartners()) return '';
    var v = viewingPartner();
    return '<div class="chips" style="margin-bottom:14px">' + partnerOptions().map(function (p) { return '<button type="button" class="chip' + (v && v.id === p.id ? ' on' : '') + '" data-vp="' + p.id + '">' + esc(p.name) + (p.city_name ? ' · ' + esc(p.city_name) : '') + '</button>'; }).join('') + '</div>';
  }
  var PARTNER_VIEWS = ['omeetups', 'phones', 'oship', 'ostatement'];
  // Clock time in a given time zone <-> a UTC instant (Ethan books in the partner's local time, e.g. Melbourne's daylight saving)
  // Ethan's temporary Sydney meeting spot (25-29 Dec 2026). Times for meetups there are Sydney time (1 hour ahead of Brisbane).
  var TEMP_SPOT = 'Westfield Burwood, Sydney', TEMP_SPOT_UNTIL = '2026-12-29'; // usual spot is hidden until this date, Burwood is offered up to it
  function meetTz(loc, tz) { return /westfield\s+burwood|,\s*sydney\b/i.test(loc || '') ? 'Australia/Sydney' : tz; }
  // 24 Dec (Ethan): the time is typed in the time of the place they meet, whatever the phone is set to. Sydney spots = Sydney time, everyone else = their own city's time.
  function typedTz(loc, tz) { return meetTz(loc, tz); }
  function tzHint(value, loc) { return meetTz(loc, '') ? 'Type the Sydney time. It’s saved exactly as you type it.' : ''; }
  // A partner buying a Marketplace listing Ethan found: the seller only knows a private person is buying. No name, no business, no review link.
  function privateBuy(m) { return !!m && m.kind !== 'sell' && m.via === 'marketplace' && !forOwnerMeetup(m); }
  function theItem(m) { var n = phonesOf(m); return n ? 'the phones' : /playstation|ps5/i.test(m.model) ? 'the PS5' : /xbox/i.test(m.model) ? 'the Xbox' : /switch/i.test(m.model) ? 'the Switch' : 'the phone'; }
  // the calendar link, shorter texts and day-before message: Declan's meetups (Townsville) and Ethan's own (Brisbane)
  function forDeclan(m) { var pt = partnerById(m.partner_id); return /^declan/i.test(String((pt && pt.name) || (isStaff() ? '' : profile.name) || '')); }
  function newTexts(m) { return forDeclan(m) || forOwnerMeetup(m); }
  // a link the seller taps once so their own phone reminds them: time and place only, no names or numbers
  function calLine(m, business) {
    if (!newTexts(m)) return '';
    var pt = partnerById(m.partner_id), tz = meetTz(m.location, (pt && pt.timezone) || profile.timezone || 'Australia/Brisbane'), place = /for you to choose|tbc|to be confirmed/i.test(m.location || '') ? '' : (m.location || '');
    var q = 't=' + Math.round(new Date(m.starts_at).getTime() / 1000) + (place ? '&p=' + encodeURIComponent(place) : '') + (business ? '&b=1' : '') + (tz !== 'Australia/Brisbane' ? '&z=' + encodeURIComponent(tz) : '');
    return '\n\nTap to add it to your calendar, so your phone reminds you: https://niyyz33.github.io/declan-app/add.html?' + q;
  }
  // the "you're booked in" text for a seller or buyer
  function bookedText(m) {
    var pt = partnerById(m.partner_id), mine = !!(pt && pt.role === 'owner'), tz = meetTz(m.location, (pt && pt.timezone) || 'Australia/Brisbane');
    var sale = m.kind === 'sell', d = new Date(m.starts_at), key = function (x) { return x.toLocaleDateString('en-CA', { timeZone: tz }); };
    var city = String((pt && pt.city_name) || (isStaff() ? '' : profile.city_name) || '').trim();
    var me = isStaff() ? String((pt && pt.name) || '').split(' ')[0] : String(profile.name || '').split(' ')[0];
    var from = mine ? me + (sale || m.via === 'marketplace' ? ' from Marketplace' : ' from Cash for Phones') : isStaff() ? 'Cash for Phones' + (city ? ' ' + city : '') : me + ' from Cash for Phones';
    var day = key(d) === key(new Date()) ? 'today' : key(d) === key(new Date(Date.now() + 86400000)) ? 'tomorrow' : d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    var model = /^\d/.test(String(m.model).trim()) ? 'iPhone ' + m.model : m.model, first = String(m.seller_name || '').split(' ')[0] || 'there';
    var place = /for you to choose|tbc|to be confirmed/i.test(m.location || '') || !m.location ? '' : ' at ' + m.location;
    var later = day === 'today' ? '' : ' message you on the day to confirm.'; // on the day itself there is nothing left to promise
    var pw = !sale && /iphone/i.test(model) ? ' ' + (phonesOf(m) ? 'They’ll' : 'It’ll') + ' need to be factory reset and charged before we meet.' : '';
    if (privateBuy(m)) return 'Hey ' + first + ', you’re all set for ' + day + ' at ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: tz }) + (m.pickup ? '' : place) + '.' + (later ? ' I’ll' + later : '') + pw + calLine(m, false);
    return 'Hey ' + first + ', it’s ' + from + '. You’re booked in' + (sale ? ' to collect the ' + model : '') + ' for ' + day + ' at ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: tz }) + place + '.' + (later ? ' ' + (mine || !isStaff() ? 'I’ll' : 'We’ll') + later : '') + pw + calLine(m, m.via !== 'marketplace' && !(sale && forOwnerMeetup(m)));
  }
  function bookedKey(m) { return 'c4p_cal_' + m.id + '_' + new Date(m.starts_at).getTime(); }
  function markBooked(key) { try { localStorage.setItem(key, '1'); } catch (e) { } }
  // straight after booking: opens the text ready to send, with a button on screen in case the phone doesn't open it by itself
  function askConfirm(name, number, text, key, title) {
    var old = document.getElementById('bkask'); if (old) old.remove();
    var tel = telFor(number), href = smsTo(tel, text), box = document.createElement('div');
    box.id = 'bkask'; box.setAttribute('role', 'dialog');
    box.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:1000;background:var(--bg);overflow:auto;padding:calc(24px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom))';
    box.innerHTML = '<div style="max-width:520px;margin:0 auto"><h1>' + (title || 'Booked ✓') + '</h1><div class="card"><b>Send ' + esc(String(name || '').split(' ')[0] || 'them') + ' the confirmation</b><div class="muted" style="margin-top:8px;overflow-wrap:anywhere">' + esc(text) + '</div></div>' +
      '<a class="btnlink green" id="bkgo" href="' + esc(href) + '">Send confirmation text</a><div class="gap"></div><button type="button" class="secondary" id="bkdone">Done</button></div>';
    document.body.appendChild(box);
    box.querySelector('#bkgo').onclick = function () { markBooked(key); };
    box.querySelector('#bkdone').onclick = function () { box.remove(); if (['omeetups', 'omine', 'ocal', 'otoday'].indexOf(current) > -1) go(current, undefined, true); };
    var opened = function () { if (document.visibilityState === 'hidden') markBooked(key); };
    document.addEventListener('visibilitychange', opened);
    setTimeout(function () { document.removeEventListener('visibilitychange', opened); }, 4000);
    setTimeout(function () { window.location.href = href; }, 250);
  }
  function tzParts(ms, tz) { var o = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).forEach(function (x) { o[x.type] = x.value; }); return o; }
  function tzOffsetMs(tz, ms) { var p = tzParts(ms, tz); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000; }
  function zonedToUtc(str, tz) { var m = str.match(/^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/); if (!m) return null; var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); return new Date(guess - tzOffsetMs(tz, guess - tzOffsetMs(tz, guess))); }
  function toZonedInput(iso, tz) { var p = tzParts(new Date(iso).getTime(), tz); return p.year + '-' + p.month + '-' + p.day + 'T' + (p.hour === '24' ? '00' : p.hour) + ':' + p.minute; }
  // Recommended Facebook price for a phone: its model + storage in the city its partner sells in
  function priceFor(p) {
    var city = profile.price_city || 'townsville';
    if (isOwner()) { var pr = partnersList.filter(function (x) { return x.id === p.partner_id; })[0]; city = (pr && pr.price_city) || 'townsville'; }
    return listPrices.filter(function (x) { return x.city === city && x.model === p.model && x.storage_gb === p.storage_gb; })[0] || null;
  }
  function fmtWhen(iso, pid, loc) {
    var spot = meetTz(loc, ''), d = new Date(iso), tz = spot || (isStaff() && pid ? partnerTz(pid) : undefined), o1 = { weekday: 'short', day: 'numeric', month: 'short' }, o2 = { hour: 'numeric', minute: '2-digit' };
    if (tz) { o1.timeZone = tz; o2.timeZone = tz; }
    var city = spot ? ' (Sydney time)' : tz && tz !== Intl.DateTimeFormat().resolvedOptions().timeZone && partnerById(pid) && partnerById(pid).city_name ? ' (' + partnerById(pid).city_name + ' time)' : '';
    return d.toLocaleDateString('en-AU', o1) + ' · ' + d.toLocaleTimeString('en-AU', o2) + city;
  }
  function quoteText(min, max) { return min === max ? String(max / 100) : (min / 100) + '-' + (max / 100); }
  // one seller with several phones: m.phones holds each phone's own faults and quote
  function phonesOf(m) { return m && Array.isArray(m.phones) && m.phones.length > 1 ? m.phones : null; }
  function quoteRange(q) { return money(q.quoted_min_cents) + (q.quoted_max_cents !== q.quoted_min_cents ? '–' + money(q.quoted_max_cents) : ''); }
  function mapsLink(place) { return androidLinks() ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place) : 'https://maps.apple.com/?q=' + encodeURIComponent(place); }
  var MEETUP_STATUS = { booked: ['bought', 'Booked'], bought: ['received', '✓ Bought'], no_sale: ['kept', 'No sale'], no_show: ['damaged', 'No show'], cancelled: ['kept', 'Cancelled'] };

  // Line icons in place of emoji: Lucide (github.com/lucide-icons/lucide, ISC licence)
  var LU = {
    'bot': '<path d="M12 8V4H8" /><rect width="16" height="12" x="4" y="8" rx="2" /><path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" />',
    'circle-help': '<circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" />',
    'clock': '<circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />',
    'flame': '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />',
    'gamepad-2': '<line x1="6" x2="10" y1="11" y2="11" /><line x1="8" x2="8" y1="9" y2="13" /><line x1="15" x2="15.01" y1="12" y2="12" /><line x1="18" x2="18.01" y1="10" y2="10" /><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />',
    'gem': '<path d="M6 3h12l4 6-10 13L2 9Z" /><path d="M11 3 8 9l4 13 4-13-3-6" /><path d="M2 9h20" />',
    'hourglass': '<path d="M5 22h14" /><path d="M5 2h14" /><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" /><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />',
    'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" /><circle cx="12" cy="10" r="3" />',
    'message-circle': '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />',
    'package': '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" /><path d="M12 22V12" /><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7" /><path d="m7.5 4.27 9 5.15" />',
    'piggy-bank': '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z" /><path d="M2 9v1c0 1.1.9 2 2 2h1" /><path d="M16 11h.01" />',
    'send': '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" />',
    'smartphone': '<rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><path d="M12 18h.01" />',
    'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" />',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />',
    'wrench': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (LU[n] || '') + '</svg>'; }
  var ICON = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    list: '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M14.5 3.5V7.5h4M9 12h6M9 15.5h6"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M4.5 5h15v10.5H10L5.5 19.5v-4H4.5z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/></svg>',
    me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/></svg>'
  };

  // ---------- offline queue ----------
  function setQueue(q) { queue = q; save('queue', q); renderBanner(); }
  function renderBanner() {
    var loud = queue.filter(function (i) { return i.kind !== 'onb'; }); // checklist ticks sync quietly, no banner
    var pending = loud.filter(function (i) { return !i.failed; }).length;
    var failed = loud.filter(function (i) { return i.failed; });
    if (failed.length) { $banner.hidden = false; $banner.className = 'bad'; $banner.textContent = failed.length + (failed.length === 1 ? ' item' : ' items') + ' couldn’t be sent, tap to see why'; $banner.onclick = function () { go('issues'); }; }
    else if (pending) { $banner.hidden = false; $banner.className = ''; $banner.onclick = null; $banner.textContent = pending + ' waiting to send, sends by itself when you have signal'; }
    else { $banner.hidden = true; $banner.onclick = null; }
    var st = $('sentstatus');
    if (st) {
      if (failed.length || pending) { st.textContent = ''; }
      else if (!navigator.onLine) { st.className = 'muted'; st.textContent = 'Offline, nothing waiting'; }
      else { st.className = 'ok'; st.textContent = 'All sent ✓'; }
    }
    renderTabs();
  }
  var syncing = false;
  // The saved login is renewed hourly in the background. With no signal that renewal fails, so a
  // phone that's been offline a while must still OPEN the app (the login is still saved) and just
  // wait to send until signal returns and the renewal works.
  function hasStoredLogin() { try { var v = JSON.parse(localStorage.getItem(AUTH_KEY)); return !!(v && v.refresh_token); } catch (e) { return false; } }
  async function liveSession() { try { var r = await sb.auth.getSession(); return r.data && r.data.session; } catch (e) { return null; } }
  async function syncQueue() {
    if (syncing || !sb || !session || !queue.length) return;
    if (!(await liveSession())) return;
    syncing = true;
    try {
      for (var i = 0; i < queue.length; i++) {
        var item = queue[i];
        if (item.failed) continue;
        var error = null, sentAs = JSON.stringify(item); // what is being sent, to spot a change made while it's in the air
        if (item.kind === 'phone') {
          error = (await sb.from('partner_phones').upsert(item.row, { onConflict: 'id' })).error;
        } else if (item.kind === 'batch') {
          error = (await sb.from('partner_batches').upsert(item.batch, { onConflict: 'id' })).error;
          if (!error) {
            var r = await sb.from('partner_phones').update({ batch_id: item.batch.id }).in('id', item.phoneIds).select('id');
            error = r.error;
            if (!error && (r.data || []).length < item.phoneIds.length) error = { message: 'Some phones in this shipment hadn’t saved yet. Tell Ethan.' };
          }
        } else if (item.kind === 'posted') {
          var p1 = await sb.from('partner_batches').update({ posted_at: item.at }).eq('id', item.id).select('id');
          error = p1.error;
          if (!error && !(p1.data || []).length) error = { message: 'That shipment couldn’t be updated. Tell Ethan.' };
          if (!error) error = (await sb.from('partner_phones').update({ status: 'shipped' }).eq('batch_id', item.id)).error;
        } else if (item.kind === 'edit') {
          var e1 = await sb.from('partner_phones').update(item.patch).eq('id', item.id).select('id');
          error = e1.error;
          if (!error && !(e1.data || []).length) error = { message: 'That phone can’t be changed any more (it may already be shipped).' };
        } else if (item.kind === 'meetup') {
          var m1 = await sb.from('partner_meetups').update(item.patch).eq('id', item.id).select('id');
          error = m1.error;
          if (!error && !(m1.data || []).length) error = { message: 'That meetup couldn’t be updated. Tell Ethan.' };
        } else if (item.kind === 'photo') {
          var du = await photoGet(item.id);
          if (du) {
            var ppath = (session && session.user ? session.user.id : '') + '/' + item.id + '.jpg';
            var up = await sb.storage.from('phone-photos').upload(ppath, dataUrlToBlob(du), { upsert: true, contentType: 'image/jpeg' });
            error = up.error;
            if (!error) { var pu = await sb.from('partner_phones').update({ photo_path: ppath }).eq('id', item.id).select('id'); error = pu.error; }
          }
          if (!error) { photoForget(item.id); } // sent, or the phone was deleted meanwhile
        } else if (item.kind === 'onb') {
          error = item.done ? (await sb.from('onboarding_progress').upsert({ partner_id: item.pid, item_id: item.item }, { onConflict: 'partner_id,item_id' })).error
            : (await sb.from('onboarding_progress').delete().eq('partner_id', item.pid).eq('item_id', item.item)).error;
        } else if (item.kind === 'delete') {
          var d1 = await sb.from('partner_phones').delete().eq('id', item.id).select('id');
          error = d1.error;
          if (!error && !(d1.data || []).length) error = { message: 'That phone can’t be deleted any more (it may already be shipped).' };
        }
        if (error) {
          if (isNetworkError(error)) break;
          if (item.kind === 'onb') { var at = queue.indexOf(item); if (at > -1) queue.splice(at, 1); i = -1; continue; }
          item.failed = error.message;
        } else {
          // the list may have been rebuilt while this was sending, so look the item up again rather than trust its old place
          var done = queue.indexOf(item);
          if (done > -1 && JSON.stringify(item) === sentAs) queue.splice(done, 1);
          i = -1;
        }
      }
    } catch (e) { /* network dropped mid-sync; try again later */ }
    setQueue(queue); syncing = false;
    if (navigator.onLine) refreshPhones();
  }
  var refreshing = null;
  function dataSig() { return JSON.stringify([serverPhones, serverBatches, meetups, payments, ownerData, deals, funds]); }
  // Aston keeps this open all day beside Business Suite, so when Declan's times or a booking change, his screen redraws by itself (but never over a half-filled booking form)
  function rerenderVA() {
    if (!isVA() || typingNow()) return;
    if (current === 'vaprice' || current === 'vameetups') go(current, undefined, true);
    else if (current === 'vabook') { var f = ['sn', 'sc', 'sm', 'si', 'sq', 'sx'].map(function (k) { var e = $(k); return e ? e.value : ''; }).join(''); if (!f && window.VA && window.VA.bookIsEmpty && window.VA.bookIsEmpty()) go(current, undefined, true); }
  }
  function typingNow() { var a = document.activeElement; return !!(a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox' && a.type !== 'button'))); }
  function syncLine() { return (lastSync ? 'Synced ' + fmtDate(lastSync) + ' · ' : '') + esc(versionText(VERSION)); }
  // One refresh at a time, and the screen is only redrawn when something really changed. Before this, every refresh
  // (open, every 30 seconds, coming back to the app) rebuilt the whole screen, which made it flash and jump.
  function refreshPhones() {
    if (refreshing) return refreshing;
    refreshing = doRefreshPhones().then(function () { refreshing = null; }, function () { refreshing = null; });
    return refreshing;
  }
  async function loadOnboarding() {
    if (!sb || !session || !navigator.onLine) return;
    try {
      var it = await sb.from('onboarding_items').select('id,label,detail,link,sort_order').order('sort_order');
      var pr = await sb.from('onboarding_progress').select('partner_id,item_id');
      if (it.error || pr.error) return;
      var before = JSON.stringify(onb); onb = { items: it.data, progress: pr.data }; save('onb', onb);
      if (JSON.stringify(onb) !== before && ['home', 'omeetups'].indexOf(current) > -1 && !typingNow()) softRefresh();
    } catch (e) { /* offline */ }
  }
  // The Deals app only needs the deals, the alert switch and the meetups (for booking): three requests at once instead of the whole partner chain, so a new deal shows up in a moment
  async function doRefreshDeals() {
    if (!sb || !session || !navigator.onLine || (profile.role && !isOwner())) return;
    var sig = function () { return deals.map(function (x) { return x.listing_id + x.status + x.asking + (x.opened_at ? 1 : 0) + x.availability + x.buzzed_at + x.messaged_at + x.notes; }).join('|'); };
    var before = sig(), dealsLoadedBefore = dealsLoaded;
    try {
      var res = await Promise.all([sb.from('deals').select('*').order('found_at', { ascending: false }).limit(300), sb.from('owner_settings').select('*'), sb.from('partner_meetups').select('*').order('starts_at', { ascending: false }).limit(1000)]);
      if (res[0] && !res[0].error) { deals = res[0].data; save('deals', deals); }
      if (res[1] && !res[1].error) { var so = {}; res[1].data.forEach(function (x) { so[x.key] = x.value; }); ownerData = Object.assign({}, ownerData, { settings: so }); save('ownerdata', ownerData); }
      if (res[2] && !res[2].error) { meetups = res[2].data.slice().reverse(); save('meetups', meetups); }
      lastSync = new Date().toISOString(); save('lastsync', lastSync);
      updateBadge(); renderTabs();
      dealsLoaded = true;
      if ((sig() !== before || !dealsLoadedBefore) && isDealView(current) && !typingNow()) softRefresh();
    } catch (e) { /* offline */ }
  }
  async function doRefreshPhones() {
    if (!sb || !session || !navigator.onLine) return;
    if (DEALS_APP) return doRefreshDeals();
    loadOnboarding(); loadAvailability();
    var before = dataSig();
    try {
      var r = await sb.from('partner_phones').select('*').order('bought_at', { ascending: false }).limit(500);
      var b = await sb.from('partner_batches').select('*').order('shipped_at', { ascending: false }).limit(100);
      if (!r.error) { serverPhones = r.data; save('phones', serverPhones); lastSync = new Date().toISOString(); save('lastsync', lastSync); }
      if (b && !b.error) { serverBatches = b.data; save('batches', serverBatches); }
      if (isOwner()) {
        var pm = await sb.from('batch_payments').select('*'); if (pm && !pm.error) { payments = pm.data; save('payments', payments); }
        var ms = await sb.from('mint_settled').select('*'); if (ms && !ms.error) { mintSettled = ms.data; save('mintsettled', mintSettled); }
        var oc = await sb.from('owner_content').select('key,data'); if (oc && !oc.error) { ownerPages = {}; oc.data.forEach(function (x) { ownerPages[x.key] = x.data; }); save('ownerpages', ownerPages); }
        var fd = await sb.from('partner_funds').select('*').order('at', { ascending: true }); if (fd && !fd.error) { funds = fd.data; save('funds', funds); }
        var dl = await sb.from('deals').select('*').order('found_at', { ascending: false }).limit(300); if (dl && !dl.error) { deals = dl.data; save('deals', deals); }
        var ep = await sb.from('expected_prices').select('*'), cb = await sb.from('commission_bands').select('*').order('band_no'), os = await sb.from('owner_settings').select('*'), pv = await sb.from('phone_valuations').select('*');
        if (ep && !ep.error && cb && !cb.error && os && !os.error && pv && !pv.error) { var so = {}; os.data.forEach(function (x) { so[x.key] = x.value; }); ownerData = { ff: ep.data, bands: cb.data, settings: so, valuations: pv.data }; save('ownerdata', ownerData); }
      }
      var mt = await sb.from('partner_meetups').select('*').order('starts_at', { ascending: false }).limit(1000);
      if (mt && !mt.error) { meetups = mt.data.slice().reverse(); save('meetups', meetups); }
      if (!isVA()) await loadSellerTicks();
      if (isVA() && window.VA) window.VA.refresh();
      if (dataSig() === before) { var sl = $('syncline'); if (sl) sl.innerHTML = syncLine(); return; }
      if (['home', 'phones', 'ship', 'oship', 'meetups', 'omeetups', 'omine', 'ostatement', 'otoday', 'ocal'].indexOf(current) > -1 && !typingNow()) softRefresh();
      rerenderVA();
    } catch (e) { /* offline */ }
  }
  async function loadCatalogue() {
    if (!sb || !session || !navigator.onLine) return;
    try {
      var m = await sb.from('partner_models').select('*').order('sort_order');
      var d = await sb.from('partner_deductions').select('*').limit(2000);
      if (!m.error && !d.error && m.data.length) { catalogue = { models: m.data, deds: d.data }; save('catalogue', catalogue); }
      var lp = await sb.from('list_prices').select('model,storage_gb,city,list_cents,lowest_cents,estimate').limit(1000);
      if (lp && !lp.error && lp.data && lp.data.length) { listPrices = lp.data; save('listprices', listPrices); }
    } catch (e) { /* offline */ }
  }
  async function loadProfile() {
    if (!sb || !session || !session.user || !navigator.onLine) return;
    try {
      var p = await sb.from('partners').select('name,role,funded,price_city,city_name,timezone,calendar_token,signed_off_at,default_avail_enabled,default_avail_start_min,default_avail_end_min,meet_location,meet_map_url,ship_name,ship_phone,ship_street,ship_suburb,ship_state,ship_postcode,alerts_tested_at,agreement_version,starts_on,pay_on_arrival').eq('id', session.user.id).maybeSingle();
      var before = profile.role;
      if (p.data && p.data.name) { profile = { name: p.data.name, role: p.data.role || '', funded: !!p.data.funded, price_city: p.data.price_city || 'townsville', city_name: p.data.city_name || '', timezone: p.data.timezone || '', calendar_token: p.data.calendar_token || '', signed_off_at: p.data.signed_off_at || null, avail_on: !!p.data.default_avail_enabled, avail_start: p.data.default_avail_start_min, avail_end: p.data.default_avail_end_min, meet: p.data.meet_location || '', mapurl: p.data.meet_map_url || '', ship: { name: p.data.ship_name || '', phone: p.data.ship_phone || '', street: p.data.ship_street || '', suburb: p.data.ship_suburb || '', state: p.data.ship_state || '', postcode: p.data.ship_postcode || '' }, tested: p.data.alerts_tested_at || null, agreement_version: p.data.agreement_version || null, starts_on: p.data.starts_on || null }; save('profile', profile); routeToMyCity(); }
      if (before !== profile.role && current && current !== 'login' && !pendingDeep && !(DEALS_APP && ['dcard', 'obook'].indexOf(current) > -1)) setTimeout(function () { go(homeView()); }, 0); // a tapped alert waiting for the profile opens its own screen instead
      if (profile.role === 'va' && window.VA) { window.VA.refresh(); }
      if (profile.role === 'owner') { var pl = await sb.from('partners').select('id,name,role,funded,funded_fee_cents,starts_on,agreement_version,price_city,city_name,timezone,signed_off_at,default_avail_enabled,default_avail_start_min,default_avail_end_min,meet_location,meet_map_url,ship_name,ship_phone,ship_street,ship_suburb,ship_state,ship_postcode,pay_on_arrival,archived,app_seen_at'); if (pl && !pl.error) { var plBefore = JSON.stringify(partnersList); partnersList = pl.data; save('partners', partnersList); if (JSON.stringify(partnersList) !== plBefore && ['omeetups', 'phones', 'oship', 'ostatement'].indexOf(current) > -1 && !typingNow()) go(current, undefined, true); } }
      var s = await sb.from('app_settings').select('key,value');
      if (!s.error && s.data) { var o = {}; s.data.forEach(function (x) { o[x.key] = x.value; }); settings = o; save('settings', o); }
      await loadAgreements();
    } catch (e) { /* offline, or settings not set up yet */ }
  }
  // Everything Declan has, with unsent changes applied on top so the screen is always right.
  function allPhones() {
    var edits = {}, deleted = {}, requested = {}, posted = {}, ids = {}, out = [];
    queue.forEach(function (i) {
      if (i.kind === 'edit') edits[i.id] = Object.assign(edits[i.id] || {}, i.patch);
      if (i.kind === 'delete') deleted[i.id] = 1;
      if (i.kind === 'batch') i.phoneIds.forEach(function (id) { requested[id] = i.batch.id; });
      if (i.kind === 'posted') posted[i.id] = 1;
    });
    queue.forEach(function (i) { if (i.kind === 'phone') { ids[i.row.id] = 1; out.push(Object.assign({ _pending: true, _failed: !!i.failed }, i.row)); } });
    serverPhones.forEach(function (p) { if (!ids[p.id]) out.push(Object.assign({}, p)); });
    out = out.filter(function (p) { return !deleted[p.id]; }).map(function (p) {
      if (edits[p.id]) Object.assign(p, edits[p.id], { _pending: true });
      if (requested[p.id]) p.batch_id = requested[p.id];
      if (p.batch_id && posted[p.batch_id]) p.status = 'shipped';
      return p;
    });
    out = out.sort(function (a, b) { return new Date(b.bought_at) - new Date(a.bought_at); });
    if (manyPartners()) { var vp = viewingPartner(); out = out.filter(function (p) { return !p.partner_id || (vp && p.partner_id === vp.id); }); }
    return out;
  }
  // Meetups with a partner's unsent answers (bought / no sale / no show) applied on top.
  function allMeetups() {
    var patches = {};
    queue.forEach(function (i) { if (i.kind === 'meetup') patches[i.id] = Object.assign(patches[i.id] || {}, i.patch); });
    var list = meetups.map(function (m) { return patches[m.id] ? Object.assign({}, m, patches[m.id], { _pending: true }) : m; });
    if (manyPartners()) { var vp = viewingPartner(); list = list.filter(function (m) { return vp && m.partner_id === vp.id; }); }
    return list;
  }
  // "Funded" partner (Aston, temporary): Ethan's cash buys every phone, so mint AND damaged phones are Ethan's and ship to him; the partner earns a flat fee per phone.
  function funded(p) { var pt = partnerById(p.partner_id); return !!(pt ? pt.funded : profile.funded); }
  function ships(p) { return p.type === 'damaged' || funded(p); }
  function readyToShip() { return allPhones().filter(function (p) { return ships(p) && p.status === 'bought' && !p.batch_id && !p._failed; }); }
  // Where a shipment is up to: waiting (for Ethan's label) -> label (ready to post) -> posted -> received.
  function allBatches() {
    var posted = {};
    queue.forEach(function (i) { if (i.kind === 'posted') posted[i.id] = i.at; });
    var out = serverBatches.map(function (b) { return posted[b.id] && !b.posted_at ? Object.assign({}, b, { posted_at: posted[b.id], _pending: true }) : b; });
    queue.forEach(function (i) { if (i.kind === 'batch' && !out.some(function (b) { return b.id === i.batch.id; })) out.unshift(Object.assign({ _pending: true, created_at: i.batch.shipped_at }, i.batch)); });
    out = out.sort(function (a, b) { return new Date(b.created_at || b.shipped_at) - new Date(a.created_at || a.shipped_at); });
    if (manyPartners()) { var vp = viewingPartner(); out = out.filter(function (b) { return !b.partner_id || (vp && b.partner_id === vp.id); }); }
    return out;
  }
  function batchStage(b) { return b.received_at ? 'received' : b.posted_at ? 'posted' : b.label_sent_at ? 'label' : 'waiting'; }
  var STAGE_TEXT = { waiting: ['bought', '⏳ Waiting for label'], label: ['shipped', 'Label ready'], posted: ['shipped', 'On its way'], received: ['received', '✓ Received'] };
  function batchTracking(id) { var b = serverBatches.filter(function (x) { return x.id === id; })[0]; if (b) return b.tracking_number; var q = queue.filter(function (i) { return i.kind === 'batch' && i.batch.id === id; })[0]; return q ? q.batch.tracking_number : ''; }

  // ---------- routing ----------
  var current = '';
  var pendingReload = false, resumedAt = 0;
  // reload into the new version behind a plain cover, so the old screen never flashes or can be tapped on the way
  function reloadCovered() { try { var c = document.createElement('div'); c.style.cssText = 'position:fixed;inset:0;z-index:99;background:' + (getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#070d1a') + ';'; document.body.appendChild(c); } catch (e) { /* reload anyway */ } reloadKeepingTap(); }
  // never reload over something half typed in
  function midForm() { return (current === 'log' && !!(draft && draft.model)) || ['obook', 'pbook', 'vabook', 'edit', 'sold', 'details', 'avail'].indexOf(current) > -1 || typingNow(); }
  var VIEWS = {};
  VIEWS.avail = viewAvail;
  VIEWS.details = viewDetails; VIEWS.agreement = viewAgreement;
  function go(view, arg, keepScroll) {
    if (pendingReload && (view === 'home' || view === 'otoday' || (CONSOLE_APP && view === 'cpick') || (DEALS_APP && view === 'odeals'))) { reloadCovered(); return; }
    if (isVA() && ['home', 'log', 'ship', 'oship', 'phones', 'omeetups', 'obook'].indexOf(view) > -1) view = view === 'obook' ? 'vabook' : view === 'omeetups' ? 'vameetups' : 'vaprice';
    if (isVA() && view === 'meetups') view = 'vameetups';
    if (isOwner() && (view === 'home' || view === 'log')) view = 'otoday';
    if ((view === 'otoday' || view === 'omsgs' || view === 'ooutreach' || view === 'odeals') && !isOwner()) view = 'home';
    if (isOwner() && view === 'ship') view = 'oship';
    if (!isOwner() && view === 'oship') view = 'ship';
    if (DEALS_APP && view !== 'login') { // the Deals app only has the Deals list, one deal, and Book (a booking made from a deal lands back on Deals)
      if (profile.role && !isOwner()) view = 'dealsblock';
      else if (view === 'omeetups' || view === 'omine') { view = 'dchase'; toast('Booked ✓ It is in HQ.'); }
      else if (['dnew', 'dchase', 'dhist', 'dmore', 'dcard', 'obook', 'dealsblock', 'consoles', 'cbook'].indexOf(view) < 0) view = 'dnew';
    }
    if (view === 'dcard' && !isOwner() && !DEALS_APP) view = 'home';
    if (CONSOLE_APP && view !== 'login' && ['cpick', 'csell', 'cmoney', 'chow', 'ctrade'].indexOf(view) < 0) view = 'cpick';
    if (view === 'obook' && current !== 'obook') backTo = current;
    // a redraw of the same screen (new data arriving) keeps what it was showing, so an Edit form can't turn into a new booking
    if (arg === undefined && keepScroll && view === current) arg = curArg;
    curArg = arg; current = view;
    if (!keepScroll) window.scrollTo(0, 0);
    var scroll = window.scrollY;
    $app.className = (view === 'log' || view === 'login') ? 'nobar' : '';
    noAnim = !!keepScroll;
    $actions.innerHTML = '';
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
    document.body.classList.remove('kb');
    var typed = {};
    if (keepScroll) all('[data-trk],[data-pship],[data-parr]').forEach(function (el) { if (el.value) typed[el.outerHTML.match(/data-(trk|pship|parr)="[^"]*"/)[0]] = el.value; });
    VIEWS[view](arg);
    all('[data-trk],[data-pship],[data-parr]').forEach(function (el) { var k = el.outerHTML.match(/data-(trk|pship|parr)="[^"]*"/)[0]; if (typed[k] !== undefined) el.value = typed[k]; });
    if (keepScroll) window.scrollTo(0, scroll);
    renderTabs();
  }
  var backTo = '', curArg;
  // after changing or closing a booking, land back where it was opened from, on that booking
  function backFromBooking(m) {
    var to = ['omine', 'omeetups', 'otoday', 'ocal'].indexOf(backTo) > -1 ? backTo : 'omeetups';
    if (!m) return go(to);
    if (to === 'omine' && !forOwnerMeetup(m)) to = 'omeetups'; // it was moved to a partner: follow it
    else if (to === 'omeetups' && forOwnerMeetup(m)) to = 'omine'; // or moved from a partner to me
    if (to === 'omeetups' && !forOwnerMeetup(m)) { viewing = m.partner_id; save('viewing', viewing); }
    if (to === 'ocal') window.__calDay = new Date(m.starts_at).toLocaleDateString('en-CA', { timeZone: meetTz(m.location, (partnerById(m.partner_id) || {}).timezone || 'Australia/Brisbane') });
    go(to); focusMeetupCard(m.id);
  }
  var noAnim = false, lastShellHtml = '', lastShellView = '', renderPinned = false, lastTabsHtml = '', softTimer = null;
  // several data loads finish within a second of opening: draw once, not once each
  function softRefresh() { clearTimeout(softTimer); softTimer = setTimeout(function () { if (!typingNow()) go(current, undefined, true); }, 250); }
  function shell(html) {
    if (PARTNER_VIEWS.indexOf(current) > -1 && manyPartners()) html = html.replace('</h1>', '</h1>' + partnerBar());
    // A refresh that produces exactly the same screen must not redraw it (that redraw is the flicker you see when the app opens and its data arrives)
    if (noAnim && lastShellView === current && lastShellHtml === html && $app.firstChild) { renderPinned = true; }
    else {
      // sections you had expanded (a seller's description, the More box) stay open when the screen redraws itself
      var openKeys = noAnim ? all('details[open]', $app).map(function (dt) { var c = dt.closest('.dc'); return (c ? c.id : '') + '|' + (dt.querySelector('summary') ? dt.querySelector('summary').textContent : ''); }) : [];
      $app.innerHTML = '<div class="view"' + (noAnim ? ' style="animation:none"' : '') + '>' + html + '</div>'; renderPinned = false;
      if (openKeys.length) all('details', $app).forEach(function (dt) { var c = dt.closest('.dc'); if (openKeys.indexOf((c ? c.id : '') + '|' + (dt.querySelector('summary') ? dt.querySelector('summary').textContent : '')) > -1) dt.open = true; });
    }
    lastShellHtml = html; lastShellView = current;
    all('[data-vp]').forEach(function (b) { b.onclick = function () { viewing = b.getAttribute('data-vp'); save('viewing', viewing); go(current, undefined, true); }; });
  }
  function setTabs(html) { if (html !== lastTabsHtml || !$tabs.firstChild) { $tabs.innerHTML = html; lastTabsHtml = html; } }
  function renderTabs() {
    var hide = !session || current === 'login' || current === 'log' || current === 'edit' || current === 'sold' || current === 'fbdesc' || current === 'avail' || current === 'details' || current === 'dealsblock' || !current;
    $tabs.hidden = hide;
    if (hide) return;
    var active = current === 'buyers' ? (isOwner() ? 'otoday' : 'home') : current === 'dcard' ? 'odeals' : current === 'omsgs' || current === 'ocal' || current === 'omoney' || current === 'osearch' || current === 'ooutreach' || current === 'oship' || (isOwner() && (current === 'consoles' || current === 'cbook')) ? 'otoday' : current === 'sold' || current === 'fbdesc' ? 'phones' : current === 'avail' || current === 'details' ? 'home' : current === 'orates' ? 'omeetups' : current === 'pbook' ? 'meetups' : current === 'issues' || current === 'help' ? 'home' : current === 'edit' ? 'phones' : current === 'obook' ? 'obook' : current === 'ctrade' ? 'csell' : current;
    var ready = readyToShip().length;
    function tab(id, label, icon, extra) { return '<button class="tab ' + id + (active === id ? ' on' : '') + '" data-tab="' + id + '">' + icon + (extra || '') + '<span>' + label + '</span></button>'; }
    if (CONSOLE_APP) { if (window.CONSOLES) window.CONSOLES.tabs(setTabs, tab, ICON); }
    else if (DEALS_APP) {
      var nNew = deals.filter(function (d) { return dealAny(d) && dealFresh(d) && !dealActive(d); }).length, nChase = chaseCount();
      active = current === 'dcard' ? dealTab(deals.filter(function (x) { return x.listing_id === dcardId; })[0] || {}) : active;
      setTabs(tab('dnew', 'New', ICON.bolt, nNew ? '<span class="dot">' + nNew + '</span>' : '') + tab('dchase', 'Chasing', ICON.chat, nChase ? '<span class="dot">' + nChase + '</span>' : '') + tab('obook', 'Book', ICON.plus) + tab('dhist', 'History', ICON.doc) + tab('dmore', 'More', ICON.me, alertBad ? '<span class="dot">!</span>' : ''));
    }
    else if (isVA() && window.VA) { setTabs(window.VA.tabs(tab, ICON)); }
    else if (isOwner()) {
      var waiting = allBatches().filter(function (b) { return batchStage(b) === 'waiting'; }).length;
      var newDeals = deals.filter(function (d) { return dealAny(d) && dealFresh(d); }).length;
      setTabs(tab('otoday', 'Today', ICON.home) + tab('odeals', 'Deals', ICON.bolt, newDeals ? '<span class="dot">' + newDeals + '</span>' : '') + tab('obook', 'Book', ICON.plus) + tab('omine', 'Mine', ICON.me) + tab('omeetups', 'Partners', ICON.cal) + tab('phones', 'Phones', ICON.list));
    }
    else {
      var labelsReady = allBatches().filter(function (b) { return batchStage(b) === 'label'; }).length;
      var due = allMeetups().filter(function (m) { return m.status === 'booked' && new Date(m.starts_at) < new Date(); }).length;
      setTabs(tab('home', 'Home', ICON.home) + tab('meetups', 'Meetups', ICON.cal, due ? '<span class="dot">' + due + '</span>' : '') + tab('log', 'Log', ICON.plus) + tab('phones', 'Phones', ICON.list) +
        tab('ship', 'Ship', ICON.box, labelsReady ? '<span class="dot">' + labelsReady + '</span>' : ready >= MIN_SHIP ? '<span class="dot">' + ready + '</span>' : '') + (askOn() ? tab('ask', 'Ask AI', ICON.chat) : ''));
    }
    all('[data-tab]').forEach(function (b) { b.onclick = function () { go(b.getAttribute('data-tab')); }; });
  }

  // ---------- login ----------
  VIEWS.login = function (msg) {
    shell('<div class="brand"><img src="' + logoSrc() + '" alt="' + (CONSOLE_APP ? 'Cash for Consoles' : 'Cash for Phones ' + esc(cityName())) + '"><h1>' + (CONSOLE_APP ? 'Cash for Consoles' : 'Cash for Phones') + '</h1><div class="sub">' + (CONSOLE_APP ? 'Townsville' : DEALS_APP ? 'Deals app' : window.BRAND && window.BRAND.va ? 'VA app' : esc(cityName()) + ' partner app') + '</div></div>' +
      installTip() +
      '<div class="card"><label>Email</label><input id="em" type="email" autocomplete="username" autocapitalize="none" autocorrect="off">' +
      '<label>Password</label><input id="pw" type="password" autocomplete="current-password"><div class="gap"></div><button id="go">Log in</button><div class="err" id="err">' + esc(msg || '') + '</div>' +
      '<div class="muted" style="margin-top:12px;text-align:center">Forgot your password? Message Ethan, he can reset it.</div></div>');
    $('go').onclick = async function () {
      $('err').textContent = ''; $('go').disabled = true;
      var r = await sb.auth.signInWithPassword({ email: $('em').value.trim(), password: $('pw').value });
      $('go').disabled = false;
      if (r.error) { $('err').textContent = navigator.onLine ? 'That email or password isn’t right.' : 'You need signal to log in the first time.'; return; }
      session = r.data.session; await afterLogin();
    };
  };
  async function afterLogin() { await Promise.all([loadCatalogue(), loadProfile()]); await refreshPhones(); await syncQueue(); go(homeView()); }
  function installTip() {
    if (isStandalone() || load('hideinstall', false)) return '';
    if (isAndroidMode()) return '<div class="tip"><b>Do this first:</b> open this page in <b>Chrome</b> (not inside WhatsApp, Messenger or another app). Tap the <b>⋮</b> menu at the top right, then <b>Install app</b> (or <b>Add to Home screen</b>, then <b>Install</b>). Then open the app from its icon and log in there. That way it keeps you logged in ' + (CONSOLE_APP ? 'and your alerts work.' : 'and never loses a phone you logged.') + '' + (installPrompt ? '<div style="margin-top:8px"><button class="small" id="doinstall" type="button">Install the app</button></div>' : '') + '<div style="margin-top:8px"><button class="link" id="hideinstall" type="button" onclick="localStorage.setItem(\'' + PFX + 'hideinstall\',\'true\');this.closest(\'.tip\').remove()">Already done</button></div></div>';
    return '<div class="tip"><b>Do this first:</b> tap the Share button <b>⬆︎</b> in Safari, choose <b>Add to Home Screen</b>, then open the app from your Home Screen and log in there. That way it keeps you logged in and never loses a phone you logged.<div style="margin-top:8px"><button class="link" id="hideinstall" type="button" onclick="localStorage.setItem(\'' + PFX + 'hideinstall\',\'true\');this.closest(\'.tip\').remove()">Already done</button></div></div>';
  }

  // ---------- home ----------
  VIEWS.home = function () {
    var ready = readyToShip().length;
    var inProgress = draft && draft.model;
    var name = profile.name ? 'Hey ' + esc(profile.name) : 'Hey';
    var tel = phoneForLinks();
    shell('<div class="greet"><img src="' + logoSrc() + '" alt=""><div><h1>' + name + '</h1><div id="sentstatus" style="font-weight:600;font-size:14px"></div></div></div>' +
      installTip() +
      (inProgress ? '<div class="card"><b>Phone in progress</b><div class="muted">' + esc(draft.model) + ', saved, pick up where you left off.</div><div class="row" style="margin-top:12px"><button id="cont">Continue</button><button class="secondary" id="discard">Discard</button></div></div>' : '') +
      agreementCard() + nextMeetupCard() + buyersCardHtml() + '<div id="pushcard"></div>' + testCard() + detailsCard() + availCard() + feeCard() + reviewCard() + onbCard() +
      '<button id="log" style="font-size:18px;padding:18px">＋ Log a phone</button>' +
      '<h2>Ready to ship</h2><div class="card"><div class="row between"><b>' + ready + ' damaged ' + (ready === 1 ? 'phone' : 'phones') + '</b><span class="muted fixed">' + (ready >= MIN_SHIP ? 'Ready to ship!' : (MIN_SHIP - ready) + ' more to go') + '</span></div>' +
      '<div class="bar"><i style="width:' + Math.min(100, Math.round(ready / MIN_SHIP * 100)) + '%"></i></div>' +
      '<div class="muted">Ship when you have ' + MIN_SHIP + ' or more. Mint phones you keep.</div>' +
      (ready ? '<div style="height:12px"></div><button class="' + (ready >= MIN_SHIP ? '' : 'secondary') + '" id="ship">Get a shipping label</button>' : '') + '</div>' +
      (settings.guides_published ? '<a class="btnlink" href="guides.html" style="margin-bottom:12px">Guides</a>' : '') +
      (tel ? '<h2>Need Ethan?</h2><div class="row"><a class="btnlink green" href="sms:' + tel + '">Message Ethan</a><a class="btnlink" href="tel:' + tel + '">Call</a></div>' : '') +
      '<div class="row" style="margin-top:18px"><button class="link" id="help">Rules &amp; help</button><button class="link" id="mydetails">My details</button><button class="link" id="out" style="text-align:right">Log out</button></div>' +
      '<div class="sync" id="syncline">' + syncLine() + '</div>');
    if ($('agreego')) $('agreego').onclick = function () { go('agreement'); };
    fillBuyersCard();
    if ($('nextm')) $('nextm').onclick = function () { go('meetups'); };
    bindOnb();
    if ($('onbmytoggle')) $('onbmytoggle').onclick = function () { onbMyOpen = !onbMyOpen; save('onbopen', onbMyOpen); go('home', undefined, true); };
    if ($('availgo')) $('availgo').onclick = function () { go('avail'); };
    if ($('detailsgo')) $('detailsgo').onclick = function () { go('details'); };
    bindTest();
    renderPushCard();
    $('log').onclick = function () { go('log'); }; if ($('ship')) $('ship').onclick = function () { go('ship'); };
    if ($('cont')) $('cont').onclick = function () { go('log'); };
    if ($('discard')) $('discard').onclick = function () { if (confirm('Throw this phone away without saving?')) { draft = null; draftPhoto = null; persistDraft(); go('home'); } };
    $('help').onclick = function () { go('help'); };
    $('mydetails').onclick = function () { go('details'); };
    $('out').onclick = async function () {
      if (queue.filter(function (i) { return i.kind !== 'onb'; }).length && !confirm('You have phones that haven’t sent yet. If you log out now you could lose them. Log out anyway?')) return;
      try { await sb.auth.signOut(); } catch (e) { /* offline */ }
      session = null; current = ''; clearCaches(); go('login');
    };
    renderBanner();
  };
  function phoneForLinks() { var n = (settings.ethan_phone || '').replace(/[^\d+]/g, ''); if (!n) return ''; if (n.charAt(0) === '0') n = '+61' + n.slice(1); return n; }

  // ---------- Ask the AI helper ----------
  // A partner types a question; the "ask" server function answers it from Ethan's approved text only (nothing else is sent to it).
  // The chat is kept on this phone only. Ethan sees every question in his own copy of this tab.
  var askThread = load('askthread', []), askBusy = false;
  var ASK_STARTERS = ['The seller can’t reset the phone', 'The battery says 82%. What do I deduct?', 'A buyer says my price is too high', 'How do I get into a wiped phone?'];
  function askOn() { var v = String(settings.ai_enabled || '0'); return isOwner() || v === '1' || (!!session && !!session.user && v.split(',').map(function (x) { return x.trim(); }).indexOf(session.user.id) > -1); }
  function nl(s) { return s.replace(/\n/g, '<br>'); }
  function askTextLink(q, a) {
    var tel = phoneForLinks(); if (!tel) return '';
    return smsTo(tel, 'Hi Ethan, I asked the app’s AI helper: “' + q + '”' + (a ? '\n\nIt said: ' + a.slice(0, 300) + (a.length > 300 ? '…' : '') : '') + '\n\nCan you help?');
  }
  VIEWS.ask = function () {
    var draft = '';
    function lastOf(role) { for (var i = askThread.length - 1; i >= 0; i--) if (askThread[i].role === role) return askThread[i]; return null; }
    function render(scrollDown) {
      var lastAi = lastOf('ai'), lastMe = lastOf('me'), link = lastMe ? askTextLink(lastMe.text, lastAi && !lastAi.err ? lastAi.text : '') : (phoneForLinks() ? askTextLink('(my question)', '') : '');
      var h = '<h1>Ask the AI helper</h1>' +
        '<div class="muted" style="margin:-6px 0 14px">Ask about checking a phone, what to say, selling on Marketplace or the app. I’m an AI, so if it’s about money or safety and you’re not sure, check with Ethan.</div>';
      if (!askThread.length) h += '<div class="card"><b>Try asking</b><div class="chips" style="margin-top:10px">' + ASK_STARTERS.map(function (s, i) { return '<button class="secondary small" data-st="' + i + '">' + esc(s) + '</button>'; }).join('') + '</div></div>';
      askThread.forEach(function (m, i) {
        if (m.role === 'me') { h += '<div class="bub me">' + nl(esc(m.text)) + '</div>'; return; }
        h += '<div class="bub ai">' + nl(esc(m.text)) + (m.id && !m.err ? '<div class="rate"><button class="secondary small' + (m.rating === 1 ? ' picked' : '') + '" data-rate="1" data-i="' + i + '">Helpful</button><button class="secondary small' + (m.rating === -1 ? ' picked' : '') + '" data-rate="-1" data-i="' + i + '">Not right</button></div>' : '') + '</div>';
      });
      if (askBusy) h += '<div class="bub ai muted">Thinking…</div>';
      h += '<div class="card" style="margin-top:6px"><textarea id="askq" rows="3" maxlength="600" placeholder="Type your question" enterkeyhint="send" autocomplete="off"></textarea><div class="gap"></div><button id="asksend"' + (askBusy ? ' disabled' : '') + '>Ask</button></div>';
      if (link) h += '<a class="btnlink green" id="asktext" href="' + link + '">Still not sure? Text Ethan</a>';
      if (askThread.length) h += '<div style="text-align:center;margin-top:8px"><button class="link" id="askclear">Clear this chat</button></div>';
      if (isOwner()) h += '<h2>What partners have asked</h2><div id="asklog"><span class="skel s2"></span></div>';
      shell(h);
      if ($('askq')) $('askq').value = draft;
      if ($('askq')) $('askq').oninput = function () { draft = this.value; };
      if ($('asksend')) $('asksend').onclick = function () { send($('askq').value); };
      all('[data-st]').forEach(function (b) { b.onclick = function () { send(ASK_STARTERS[+b.getAttribute('data-st')]); }; });
      all('[data-rate]').forEach(function (b) { b.onclick = async function () {
        var m = askThread[+b.getAttribute('data-i')], v = +b.getAttribute('data-rate'); if (!m || !m.id) return;
        m.rating = m.rating === v ? 0 : v; save('askthread', askThread); render();
        await sb.rpc('rate_ai_answer', { p_id: m.id, p_rating: m.rating });
      }; });
      if ($('asktext')) $('asktext').onclick = function () { if (lastAi && lastAi.id) sb.rpc('ai_mark_texted', { p_id: lastAi.id }); };
      if ($('askclear')) $('askclear').onclick = function () { askThread = []; save('askthread', askThread); render(); };
      if (scrollDown) window.scrollTo(0, document.body.scrollHeight);
      if (isOwner()) loadLog();
    }
    async function send(q) {
      q = String(q || '').trim(); if (!q || askBusy) return;
      draft = '';
      askThread.push({ role: 'me', text: q }); askBusy = true; render(true);
      var out;
      if (!navigator.onLine) out = { role: 'ai', err: true, text: 'You’re offline right now. Try again when you have signal, or use the Text Ethan button.' };
      else {
        var r = await sb.functions.invoke('ask', { body: { question: q } });
        if (r.error) {
          var msg = '';
          try { var j = await r.error.context.json(); msg = j.error || ''; } catch (e) { /* no detail */ }
          out = { role: 'ai', err: true, text: msg || (isNetworkError(r.error) ? 'No signal right now. Try again when you’re back online.' : 'Something went wrong. Try again, or use the Text Ethan button.') };
        } else out = { role: 'ai', text: (r.data && r.data.answer) || 'Something went wrong. Try again, or use the Text Ethan button.', id: r.data && r.data.id, err: !r.data || r.data.status === 'error' };
      }
      askThread.push(out); askThread = askThread.slice(-30); askBusy = false; save('askthread', askThread);
      if (current === 'ask') render(true);
    }
    async function loadLog() {
      var monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      var rs = await Promise.all([
        sb.from('ai_questions').select('id,partner_id,question,answer,status,rating,texted_at,created_at').order('created_at', { ascending: false }).limit(40),
        sb.from('ai_questions').select('cost_micro_usd').gte('created_at', monthStart)
      ]);
      var el = $('asklog'); if (!el || rs[0].error) return;
      var spent = (rs[1].data || []).reduce(function (a, r) { return a + (r.cost_micro_usd || 0); }, 0);
      var html = '<div class="muted" style="margin-bottom:10px">This month: ' + (rs[1].data || []).length + ' questions, about US$' + (spent / 1e6).toFixed(2) + '. Switch it on for partners with ai_enabled in settings.</div>';
      html += rs[0].data.length ? rs[0].data.map(function (q) {
        var p = partnerById(q.partner_id);
        return '<div class="card flat"><div class="between row"><b>' + esc(p ? p.name : 'Someone') + '</b><span class="muted fixed">' + esc(fmtDate(q.created_at)) + '</span></div>' +
          '<div style="margin:6px 0">' + nl(esc(q.question)) + '</div><div class="muted">' + nl(esc(q.answer || '')) + '</div>' +
          '<div style="margin-top:8px">' + (q.status !== 'ok' ? '<span class="chip">' + esc(q.status) + '</span> ' : '') + (q.rating === -1 ? '<span class="chip">not right</span> ' : q.rating === 1 ? '<span class="chip">helpful</span> ' : '') + (q.texted_at ? '<span class="chip">texted you</span>' : '') + '</div></div>';
      }).join('') : '<div class="empty">No questions yet.</div>';
      el.innerHTML = html;
    }
    render(false);
  };

  VIEWS.help = function () {
    var tel = phoneForLinks();
    shell('<h1>Rules &amp; help</h1>' +
      '<div class="card"><b>The rules</b><ul class="rules">' +
      '<li>Log each phone <b>after</b> you’ve bought it, not during the sale.</li>' +
      '<li>Price paid should stay within <b>the quote minus the deductions</b>. If it goes over, the app still saves it but flags it for Ethan.</li>' +
      '<li>Battery under 85%: $50 off (iPhone 14 and below) or $70 off (15 and above). Always taken under 80%.</li>' +
      '<li>Smashed camera lens: $50 each. If the camera itself is exposed: $50 each.</li>' +
      '<li>A scratched or replaced screen counts as a broken screen.</li>' +
      '<li>Damaged phones: when you have ' + MIN_SHIP + ' or more (or Ethan says it’s OK to ship fewer), tap <b>Ship › Message Ethan for a label</b>. It opens a text to Ethan, all written out for you. He sends back the label, print it, pack the box and post it, then tap <b>I’ve sent the parcel</b>.</li>' +
      '<li>Mint phones you keep.</li></ul></div>' +
      '<div class="card"><b>Using the app</b><ul class="rules"><li>No signal? Keep logging. Phones are saved on your phone and send by themselves.</li>' +
      '<li>Made a mistake? In <b>Phones</b>, tap <b>Edit</b> or <b>Delete</b>, only until it’s shipped.</li>' +
      '<li>If the app closes halfway through a phone, it’s saved. Open the app and tap <b>Continue</b>.</li></ul></div>' +
      (tel ? '<div class="row"><a class="btnlink green" href="sms:' + tel + '">Message Ethan</a><a class="btnlink" href="tel:' + tel + '">Call</a></div>' : '') +
      '<a class="btnlink" href="ship-guide.html" style="margin-top:6px">How to pack &amp; post</a>' +
      '<div class="gap"></div><button class="secondary" id="back">Back</button><div class="sync">' + esc(versionText(VERSION)) + '</div>');
    $('back').onclick = function () { go('home'); };
  };

  VIEWS.issues = function () {
    var failed = queue.filter(function (i) { return i.failed; });
    shell('<h1>Couldn’t send</h1>' + (failed.length ? failed.map(function (i) {
      return '<div class="card"><b>' + esc(describe(i)) + '</b><div class="err">' + esc(i.failed) + '</div><div class="muted" style="margin-top:6px">Tell Ethan if this keeps happening.</div>' +
        '<div class="row" style="margin-top:12px"><button data-retry="' + queue.indexOf(i) + '">Try again</button><button class="danger" data-drop="' + queue.indexOf(i) + '">Delete</button></div></div>';
    }).join('') : '<div class="empty">Nothing stuck. All good ✓</div>') + '<button class="secondary" id="back">Back</button>');
    all('[data-retry]').forEach(function (b) { b.onclick = function () { delete queue[+b.getAttribute('data-retry')].failed; setQueue(queue); syncQueue(); go('home'); }; });
    all('[data-drop]').forEach(function (b) { b.onclick = function () { if (confirm('Delete this? It will not be sent.')) { queue.splice(+b.getAttribute('data-drop'), 1); setQueue(queue); go(queue.some(function (i) { return i.failed; }) ? 'issues' : 'home'); } }; });
    $('back').onclick = function () { go('home'); };
  };
  function describe(i) {
    if (i.kind === 'phone') return i.row.model + (i.row.storage_gb ? ' ' + storageText(i.row.storage_gb) : '') + ', paid ' + money(i.row.price_paid_cents);
    if (i.kind === 'batch') return 'Label request for ' + i.phoneIds.length + ' phones';
    if (i.kind === 'posted') return 'Marking a shipment as posted';
    if (i.kind === 'edit') return 'A change to a saved phone';
    if (i.kind === 'onb') return 'A checklist tick';
    if (i.kind === 'meetup') return 'Your answer for a meetup';
    if (i.kind === 'photo') return 'A photo of a phone';
    return 'Deleting a phone';
  }

  // ---------- log a phone ----------
  var STEPS = [
    { id: 'phone', title: 'The phone' }, { id: 'battery', title: 'Battery' }, { id: 'parts', title: 'Parts & service history' },
    { id: 'screen', title: 'Screen' }, { id: 'cameras', title: 'Cameras' }, { id: 'frame', title: 'Frame & back' },
    { id: 'buttons', title: 'Face ID, speaker & buttons' }, { id: 'price', title: 'Price paid' }
  ];
  function newDraft() { return { step: 0, mode: 'steps', model: '', storage: '', colour: '', colourOther: '', battery: '', batteryUnknownPart: false, partsBattery: false, faults: {}, lensesCracked: 0, lensesExposed: 0, type: '', typeTouched: false, quote: '', paid: '', notes: '', ded: {}, dedTotal: '' }; }
  function selectedFaults() { return Object.keys(draft.faults).filter(function (k) { return draft.faults[k]; }); }
  function modelRec() { return catalogue.models.filter(function (m) { return m.name === draft.model; })[0]; }
  function faultLabel(id) { return D.FAULTS.filter(function (f) { return f.id === id; })[0].label; }
  function faultChip(id) {
    var x = D.FAULTS.filter(function (z) { return z.id === id; })[0];
    return '<button type="button" class="chip bad' + (draft.faults[id] ? ' on' : '') + '" data-fault="' + id + '">' + x.label + (x.hint ? '<small>' + x.hint + '</small>' : '') + '</button>';
  }
  function genOf(name) {
    var m = /iPhone (\d+)/.exec(name);
    if (m) return { key: parseInt(m[1], 10), label: 'iPhone ' + m[1] + ' family' };
    if (/iPhone (XS|XR|X)\b/.test(name)) return { key: 10, label: 'iPhone X / XS / XR' };
    if (/Air/.test(name)) return { key: 17.5, label: 'iPhone Air' };
    return { key: 0, label: 'Other' };
  }
  function modelOptions() {
    var groups = {}, order = [];
    catalogue.models.forEach(function (m) { var g = genOf(m.name); if (!groups[g.label]) { groups[g.label] = { key: g.key, items: [] }; order.push(g.label); } groups[g.label].items.push(m); });
    order.sort(function (a, b) { return groups[b].key - groups[a].key; });
    return order.map(function (l) {
      return '<optgroup label="' + esc(l) + '">' + groups[l].items.map(function (m) { return '<option' + (m.name === draft.model ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
  }
  function stepBody(id) {
    var mr = modelRec();
    if (id === 'phone') {
      if (!catalogue.models.length) return '<div class="card"><div class="err">The phone list hasn’t loaded yet. Connect to the internet once, then reopen the app.</div></div>';
      return '<div class="card"><label>Model</label><select id="model"><option value="">Choose a model</option>' + modelOptions() + '</select>' +
        (mr ? '<label>Storage</label><div class="chips">' + mr.storage_tiers.map(function (g) { return '<button type="button" class="chip' + (String(g) === String(draft.storage) ? ' on' : '') + '" data-storage="' + g + '">' + storageText(g) + '</button>'; }).join('') + '</div>' +
          '<label>Colour</label><div class="chips">' + mr.colours.map(function (c) { return '<button type="button" class="chip' + (c === draft.colour ? ' on' : '') + '" data-colour="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') +
          '<button type="button" class="chip' + (draft.colour === '__other' ? ' on' : '') + '" data-colour="__other">Other</button></div>' +
          (draft.colour === '__other' ? '<input id="colourOther" placeholder="Type the colour" value="' + esc(draft.colourOther) + '" style="margin-top:10px">' : '') : '') + '</div>';
    }
    if (id === 'battery') return '<div class="card"><label>Battery health % (Settings › Battery)</label><input id="battery" type="number" inputmode="numeric" min="1" max="100" value="' + esc(draft.battery) + '" placeholder="e.g. 87">' +
      '<div class="gap"></div><div class="chips"><button type="button" class="chip bad' + (draft.batteryUnknownPart ? ' on' : '') + '" id="bunk">It says “Unknown part”<small>Counts as a third-party battery</small></button></div></div>' +
      '<button type="button" class="secondary" id="perfect">Everything else is perfect → go to price</button>';
    if (id === 'parts') return '<div class="card"><div class="chips">' + faultChip('screen_third_party') +
      '<button type="button" class="chip bad' + (draft.partsBattery ? ' on' : '') + '" id="pbat">Replaced / third-party battery</button>' + faultChip('parts_other') + '</div><div class="hint">Look under Settings › General › About › Parts and Service History. Tap nothing if it’s all genuine.</div></div>';
    if (id === 'screen') return '<div class="card"><div class="chips">' + faultChip('screen_scratched') + faultChip('screen_broken') + '</div><div class="hint">Check under the light. A scratched or replaced screen counts as a broken screen.</div></div>';
    if (id === 'cameras') return '<div class="card"><div class="row" style="flex-wrap:wrap"><div style="min-width:150px"><label>Smashed lenses</label><div class="stepper"><button type="button" data-lens="lc" data-d="-1">−</button><b id="lcv">' + draft.lensesCracked + '</b><button type="button" data-lens="lc" data-d="1">＋</button></div></div>' +
      '<div style="min-width:150px"><label>Camera exposed (lens gone)</label><div class="stepper"><button type="button" data-lens="le" data-d="-1">−</button><b id="lev">' + draft.lensesExposed + '</b><button type="button" data-lens="le" data-d="1">＋</button></div></div></div>' +
      '<label>Camera not working</label><div class="chips">' + faultChip('rearCam') + faultChip('frontCam') + '</div><div class="hint">Check the front and back cameras both work.</div></div>';
    if (id === 'frame') return '<div class="card"><div class="chips">' + faultChip('frame') + faultChip('back_broken') + '</div></div>';
    if (id === 'buttons') return '<div class="card"><div class="chips">' + faultChip('faceid') + faultChip('speaker') + '</div></div>';
    if (id === 'price') return '<div class="card"><label>Quote for this phone ($)</label><input id="quote" inputmode="text" placeholder="e.g. 230-260" value="' + esc(draft.quote) + '"><div class="hint" id="quotehint"></div></div><div id="sum"></div>' +
      '<label>Notes (optional)</label><textarea id="notes" rows="2">' + esc(draft.notes) + '</textarea>' +
      '<div class="err" id="err"></div>';
    return '';
  }
  VIEWS.log = function () {
    if (!draft) { draft = newDraft(); persistDraft(); }
    var page = draft.mode === 'page', last = STEPS.length - 1;
    var ids = page ? STEPS : [STEPS[draft.step]];
    var progress = '<div class="steps">' + STEPS.map(function (s, i) { return '<i class="' + (i < draft.step ? 'done' : i === draft.step ? 'cur' : '') + '"></i>'; }).join('') + '</div>';
    var body = ids.map(function (s) { return (page ? '<h2>' + s.title + '</h2>' : '') + stepBody(s.id); }).join('');
    shell('<div class="row between" style="margin-bottom:4px"><button class="link" id="home">‹ Home</button><button class="link" id="mode" style="text-align:right">' + (page ? 'Step by step' : 'One page view') + '</button></div>' +
      (page ? '<h1>Log a phone</h1>' : '<h1>' + STEPS[draft.step].title + '</h1>' + progress) + body +
      (page ? '<div class="gap"></div><button class="link" id="startover">Start over</button>' : '') +
      '');
    $actions.innerHTML = '<div class="actionbar"><div class="inner">' + (page ? '<button id="save">Save phone</button>' : (draft.step > 0 ? '<button class="secondary" id="back">Back</button>' : '') +
        (draft.step < last ? '<button id="next">Next</button>' : '<button id="save">Save phone</button>')) + '</div></div>';
    bindLog();
    if (document.getElementById('sum')) renderSummary();
  };
  function bindLog() {
    $('home').onclick = function () { go('home'); };
    $('mode').onclick = function () { draft.mode = draft.mode === 'page' ? 'steps' : 'page'; persistDraft(); go('log'); };
    if ($('startover')) $('startover').onclick = function () { if (confirm('Clear this phone and start again?')) { draft = newDraft(); persistDraft(); go('log'); } };
    if ($('model')) $('model').onchange = function () { draft.model = this.value; draft.storage = ''; draft.colour = ''; draft.ded = {}; persistDraft(); go('log', undefined, true); };
    all('[data-storage]').forEach(function (b) { b.onclick = function () { draft.storage = draft.storage === b.getAttribute('data-storage') ? '' : b.getAttribute('data-storage'); persistDraft(); go('log', undefined, true); }; });
    all('[data-colour]').forEach(function (b) { b.onclick = function () { draft.colour = draft.colour === b.getAttribute('data-colour') ? '' : b.getAttribute('data-colour'); persistDraft(); go('log', undefined, true); }; });
    if ($('colourOther')) $('colourOther').oninput = function () { draft.colourOther = this.value; persistDraft(); };
    if ($('battery')) $('battery').oninput = function () { draft.battery = this.value; draft.ded = {}; persistDraft(); refreshSummary(); };
    if ($('bunk')) $('bunk').onclick = function () { draft.batteryUnknownPart = !draft.batteryUnknownPart; this.classList.toggle('on', draft.batteryUnknownPart); persistDraft(); refreshSummary(); };
    if ($('pbat')) $('pbat').onclick = function () { draft.partsBattery = !draft.partsBattery; this.classList.toggle('on', draft.partsBattery); persistDraft(); refreshSummary(); };
    all('[data-fault]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-fault'); draft.faults[id] = !draft.faults[id]; b.classList.toggle('on', !!draft.faults[id]); persistDraft(); refreshSummary(); }; });
    all('[data-lens]').forEach(function (b) {
      b.onclick = function () {
        var key = b.getAttribute('data-lens') === 'lc' ? 'lensesCracked' : 'lensesExposed';
        draft[key] = Math.max(0, Math.min(4, draft[key] + parseInt(b.getAttribute('data-d'), 10)));
        $(key === 'lensesCracked' ? 'lcv' : 'lev').textContent = draft[key]; persistDraft(); refreshSummary();
      };
    });
    if ($('perfect')) $('perfect').onclick = function () {
      if (draft.battery === '') { alert('Enter the battery % first.'); return; }
      draft.faults = {}; draft.lensesCracked = 0; draft.lensesExposed = 0; draft.step = STEPS.length - 1; persistDraft(); go('log');
    };
    if ($('quote')) $('quote').oninput = function () { draft.quote = this.value; persistDraft(); updateTotalsOnly(); };
    if ($('notes')) $('notes').oninput = function () { draft.notes = this.value; persistDraft(); };
    if ($('back')) $('back').onclick = function () { draft.step = Math.max(0, draft.step - 1); persistDraft(); go('log'); };
    if ($('next')) $('next').onclick = function () {
      if (draft.step === 0 && !draft.model) { alert('Choose the model first.'); return; }
      if (draft.step === 1 && draft.battery !== '' && (isNaN(parseInt(draft.battery, 10)) || parseInt(draft.battery, 10) > 100 || parseInt(draft.battery, 10) < 1)) { alert('Battery % should be between 1 and 100.'); return; }
      draft.step = Math.min(STEPS.length - 1, draft.step + 1); persistDraft(); go('log');
    };
    if ($('save')) $('save').onclick = savePhone;
  }
  function refreshSummary() { if ($('sum')) renderSummary(); }

  function computeLines() {
    var pct = draft.battery === '' ? null : parseInt(draft.battery, 10);
    return D.suggest({
      model: draft.model, deds: catalogue.deds, batteryPct: isNaN(pct) ? null : pct,
      thirdPartyBattery: draft.batteryUnknownPart || draft.partsBattery,
      faults: selectedFaults(), lensesCracked: draft.lensesCracked, lensesExposed: draft.lensesExposed
    });
  }
  function lineState(line) { var s = draft.ded[line.id] || {}; return { include: line.required ? true : (s.include === undefined ? !(draft.meetupId || String(draft.quote || '').trim()) : s.include), cents: s.cents === undefined ? line.cents : s.cents }; }
  // "230-260", "230 to 260", "$230 - $260" or just "250" all work.
  function parseQuote(str) {
    var nums = (String(str).replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []).map(parseFloat);
    if (!nums.length) return null;
    var a = nums[0], b = nums.length > 1 ? nums[1] : nums[0];
    return { min: Math.round(Math.min(a, b) * 100), max: Math.round(Math.max(a, b) * 100) };
  }
  function totals() {
    var lines = computeLines(), sum = 0;
    lines.forEach(function (l) { var s = lineState(l); if (s.include) sum += s.cents; });
    var override = draft.dedTotal !== '' ? dollarsToCents(draft.dedTotal) : null;
    return { lines: lines, sum: sum, total: override === null ? sum : override, overridden: override !== null };
  }
  function overLimit(p) { return typeof p.quoted_max_cents === 'number' && p.price_paid_cents > p.quoted_max_cents; }
  // The limit is the top of the quote. Deductions are a guide for the price, not a firm cap.
  function maxPay(q) { return q ? q.max : null; }
  // The booking said the phone was damaged (cracked back, broken screen...) but it is being logged as mint: ask Declan to double check
  function bookingDamageWarn() { try { return bookingDamageWarn2(); } catch (e) { return ''; } }
  function bookingDamageWarn2() {
    if (!draft.meetupId || draft.type !== 'mint') return '';
    var m = meetups.filter(function (x) { return x.id === draft.meetupId; })[0]; if (!m) return '';
    var txt = Array.isArray(m.phones) && m.phones.length && m.phones[draft.meetupItem || 0] ? m.phones[draft.meetupItem || 0].issues : m.issues;
    if (!txt || !/crack|broke|smash|shatter|damag|dead|water|face ?id|camera|charging/i.test(String(txt))) return '';
    return '<div class="err" style="margin:8px 0">The booking says “' + esc(String(txt)) + '”, but you’re logging this as Mint. If it really is damaged, tap Damaged above and tick the fault. Double check before you save.</div>';
  }
  function renderSummary() {
    var t = totals(), q = parseQuote(draft.quote), suggestType = D.suggestType({ faults: selectedFaults(), lensesCracked: draft.lensesCracked, lensesExposed: draft.lensesExposed, batteryPct: draft.battery === '' || draft.battery == null || isNaN(parseFloat(draft.battery)) ? null : parseFloat(draft.battery) });
    if (!draft.typeTouched) draft.type = suggestType;
    var html = '';
    html += '<div class="card"><b>Deductions</b><div class="muted">' + ((draft.meetupId || String(draft.quote || '').trim()) ? 'The quote you gave already allows for the faults you knew about, so nothing is taken off. Tick a line only if you took extra off for something new you found at the meetup.' : 'What was wrong with it and what came off the price. Untick or change anything that doesn’t apply.') + '</div>';
    if (!t.lines.length) html += '<div class="muted" style="margin-top:6px">No faults ticked, so no deductions.</div>';
    t.lines.forEach(function (l) {
      var s = lineState(l);
      html += '<div class="dedrow"><button type="button" class="tog' + (s.include ? ' on' : '') + '" data-inc="' + l.id + '"' + (l.required ? ' disabled' : '') + '>' + (s.include ? '✓' : '') + '</button><div style="flex:1">' + esc(l.label) +
        (l.required ? '<small style="display:block">Always deducted under 80%</small>' : '') +
        (!l.priced ? '<small class="err" style="display:block">No set price for this model, ask Ethan, or type an amount</small>' : '') +
        '</div><input class="amt" type="number" inputmode="decimal" data-amt="' + l.id + '" value="' + (s.cents / 100) + '"></div>';
    });
    html += '<div class="row between" style="margin-top:12px"><span><b>Total deductions</b></span><span class="fixed" style="width:120px"><input id="dtotal" type="number" inputmode="decimal" value="' + (t.total / 100) + '" style="font-weight:800;font-size:18px"></span></div>' +
      '<div class="muted" id="dnote" style="margin-top:6px">' + dnote(t) + '</div></div>';
    html += '<div class="card"><label>Type</label><div class="seg" id="typeseg"><button type="button" data-type="damaged" class="' + (draft.type === 'damaged' ? 'on damaged' : '') + '">Damaged</button><button type="button" data-type="mint" class="' + (draft.type === 'mint' ? 'on mint' : '') + '">Mint</button></div>' +
      '<div class="hint">' + (draft.type === 'damaged' || profile.funded ? 'Ships to Ethan.' : 'You keep it.') + ' Suggested: ' + suggestType + (suggestType === 'mint' ? (profile.funded ? ' (no real faults)' : ' (you keep it and sell it yourself)') : ' (a real fault or a very bad battery, so it goes to Ethan)') + '. Not sure? Ask Ethan.</div>' +
      bookingDamageWarn() + '<label>Price paid ($)</label><input id="paid" type="number" inputmode="decimal" value="' + esc(draft.paid) + '"><div id="capwarn"></div><div id="commhint"></div></div>';
    html += '<div class="card"><b>Photo of the phone</b><div class="muted">Optional, but it makes the phones much easier to tell apart later.</div>' + (draftPhoto ? '<img class="pthumb big" alt="Your photo" src="' + draftPhoto + '">' : '') +
      '<div style="margin-top:10px"><button type="button" class="secondary small" id="takephoto">' + (draftPhoto ? 'Retake photo' : 'Take a photo') + '</button>' + (draftPhoto ? ' <button type="button" class="link" id="dropphoto">Remove</button>' : '') + '</div></div>';
    $('sum').innerHTML = html;
    $('takephoto').onclick = function () { pickPhoto(function (du) { draftPhoto = du; renderSummary(); }); };
    if ($('dropphoto')) $('dropphoto').onclick = function () { draftPhoto = null; renderSummary(); };
    all('[data-inc]').forEach(function (el) { el.onclick = function () { var id = el.getAttribute('data-inc'); var cur = lineState({ id: id, required: false, cents: 0 }); draft.ded[id] = Object.assign({}, draft.ded[id], { include: !cur.include }); persistDraft(); renderSummary(); }; });
    all('[data-amt]').forEach(function (el) { el.oninput = function () { var id = el.getAttribute('data-amt'); var c = dollarsToCents(el.value); draft.ded[id] = Object.assign({}, draft.ded[id], { cents: c === null ? 0 : c }); persistDraft(); updateTotalsOnly(); }; });
    $('dtotal').oninput = function () { draft.dedTotal = this.value; persistDraft(); updateTotalsOnly(true); };
    all('[data-type]').forEach(function (b) { b.onclick = function () { draft.type = b.getAttribute('data-type'); draft.typeTouched = true; persistDraft(); renderSummary(); }; });
    $('paid').oninput = function () { draft.paid = this.value; persistDraft(); updateTotalsOnly(); };
    wireReset(); updateTotalsOnly(draft.dedTotal !== '');
  }
  function dnote(t) { return t.overridden ? 'You changed this total (suggested ' + money(t.sum) + '). <button class="link" id="dreset" type="button">Reset</button>' : 'You can type a different total here if you need to.'; }
  function wireReset() { if ($('dreset')) $('dreset').onclick = function () { draft.dedTotal = ''; persistDraft(); renderSummary(); }; }
  // re-render only the numbers while typing, so the keyboard doesn't lose focus
  function updateTotalsOnly(fromTotalBox) {
    var t = totals(), q = parseQuote(draft.quote);
    var box = $('dtotal'); if (box && !fromTotalBox) box.value = t.total / 100;
    var note = $('dnote'); if (note) { note.innerHTML = dnote(t); wireReset(); }
    var hint = $('quotehint'); if (hint) hint.textContent = q ? (q.min === q.max ? 'Quote: ' + money(q.max) : 'Quote: ' + money(q.min) + ' to ' + money(q.max)) : 'Type it like 230-260, or just one price like 250.';
    var cap = maxPay(q, t.total), paid = dollarsToCents(draft.paid);
    refreshCommission(t);
    var warn = $('capwarn');
    if (warn) warn.innerHTML = (cap !== null && paid !== null && paid > cap) ? '<div class="err">This is ' + money(paid - cap) + ' over the top of the quote (' + money(cap) + '). You can still save it, Ethan will see it flagged.</div>' : '';
  }

  // For a mint phone: show Declan the commission this phone adds to his statement, worked out by the database (he never sees the price sheet)
  var commTimer = null, commSeq = 0;
  function refreshCommission(t) {
    var el = $('commhint'); if (!el) return;
    if (draft.type !== 'mint') { el.innerHTML = ''; return; }
    var paid = dollarsToCents(draft.paid), storage = draft.storage ? parseInt(draft.storage, 10) : null;
    if (!draft.model || !storage || paid === null) { el.innerHTML = '<div class="hint">Choose the storage and enter the price paid to see the commission on this phone.</div>'; return; }
    var seq = ++commSeq; clearTimeout(commTimer);
    commTimer = setTimeout(async function () {
      var out;
      try {
        var r = await sb.rpc('mint_commission_preview', { p_model: draft.model, p_storage: storage, p_paid_cents: paid });
        var d = r && r.data;
        out = d && d.known ? '<div class="hint" style="color:var(--text)">Commission to Ethan on this phone: <b>' + money(d.commission_cents) + '</b>. Ethan confirms the final amount.</div>' : '<div class="hint">Ethan will work out the commission on this one.</div>';
      } catch (e) { out = '<div class="hint">The commission shows when you are online. It goes on your statement either way.</div>'; }
      if (seq === commSeq && $('commhint')) $('commhint').innerHTML = out;
    }, 350);
  }

  var saving = false;
  function savePhone() {
    if (saving) return;
    var err = '';
    var q = parseQuote(draft.quote), qMin = q ? q.min : null, qMax = q ? q.max : null, paid = dollarsToCents(draft.paid), t = totals(), cap = maxPay(q, t.total);
    if (!draft.model) err = 'Choose the model.';
    else if (!q) err = 'Enter the quote for this phone, like 230-260.';
    else if (paid === null) err = 'Enter the price paid.';
    else if (draft.battery !== '' && (isNaN(parseInt(draft.battery, 10)) || parseInt(draft.battery, 10) > 100)) err = 'Battery % should be 1–100.';
    if (err) { if (draft.mode === 'steps' && draft.step !== STEPS.length - 1) { draft.step = STEPS.length - 1; persistDraft(); go('log'); } if ($('err')) $('err').textContent = err; else alert(err); return; }
    saving = true;
    var deductions = [];
    t.lines.forEach(function (l) { var s = lineState(l); if (s.include) deductions.push({ label: l.label, cents: s.cents }); });
    if (t.overridden && t.total !== t.sum) deductions.push({ label: 'Adjusted by Declan', cents: t.total - t.sum });
    var issues = selectedFaults().map(faultLabel);
    if (draft.lensesCracked) issues.push('Smashed camera lens x' + draft.lensesCracked);
    if (draft.lensesExposed) issues.push('Camera exposed x' + draft.lensesExposed);
    if (draft.batteryUnknownPart || draft.partsBattery) issues.push('Replaced / third-party battery');
    var colour = draft.colour === '__other' ? (draft.colourOther || null) : (draft.colour || null);
    var row = {
      id: uuid(), type: draft.type || 'damaged', model: draft.model, storage_gb: draft.storage ? parseInt(draft.storage, 10) : null, colour: colour,
      battery_pct: draft.battery === '' ? null : parseInt(draft.battery, 10), battery_unknown_part: !!draft.batteryUnknownPart,
      checklist: { third_party_battery: !!(draft.batteryUnknownPart || draft.partsBattery), faults: selectedFaults(), lenses_cracked: draft.lensesCracked, lenses_exposed: draft.lensesExposed },
      issues: issues, quoted_min_cents: qMin, quoted_max_cents: qMax, price_paid_cents: paid, deductions: deductions, total_deductions_cents: t.total,
      notes: draft.notes || null, status: 'bought', bought_at: new Date().toISOString()
    };
    if (draft.meetupId) { row.meetup_id = draft.meetupId; if (draft.meetupItem !== undefined) row.meetup_item = draft.meetupItem; }
    var from = draft.meetupId && meetups.filter(function (x) { return x.id === draft.meetupId; })[0];
    var already = (from && from.status === 'bought') || queue.some(function (i) { return i.kind === 'meetup' && i.id === draft.meetupId && i.patch.status === 'bought'; });
    queue.push({ kind: 'phone', row: row });
    if (draft.meetupId && !already) queue.push({ kind: 'meetup', id: draft.meetupId, patch: { status: 'bought', phone_id: row.id } });
    if (draftPhoto) { photoPut(row.id, draftPhoto); queue.push({ kind: 'photo', id: row.id }); draftPhoto = null; }
    setQueue(queue); draft = null; persistDraft(); saving = false; syncQueue();
    current = 'saved'; $actions.innerHTML = ''; renderTabs();
    shell('<div class="brand"><h1 class="ok">Saved ✓</h1></div><div class="card"><b>' + esc(row.model) + (row.storage_gb ? ' ' + storageText(row.storage_gb) : '') + '</b><div class="muted">' + esc(row.colour || '') + '</div><div style="margin-top:8px">Paid ' + money(row.price_paid_cents) + ' · <span class="pill ' + row.type + '">' + row.type + '</span></div></div>' +
      (navigator.onLine ? '' : '<p class="muted">No signal, it’s saved on your phone and will send by itself.</p>') +
      (ships(row) && readyToShip().length >= MIN_SHIP ? '<div class="tip"><b>You have ' + readyToShip().length + ' damaged phones, time to ship a batch!</b></div>' : '') +
      '<button id="again">Log another</button><div class="gap"></div><button class="secondary" id="home">Home</button>');
    $app.className = '';
    $('again').onclick = function () { go('log'); }; $('home').onclick = function () { go('home'); };
  }

  // ---------- phone photos ----------
  // One small photo per phone so it is easy to tell them apart later. Taken photos wait here (memory + IndexedDB, not localStorage)
  // until they have uploaded, so a bad signal never loses them.
  var photoMem = {}, draftPhoto = null, photoUrls = {}, photoTarget = null;
  function idbOpen() { return new Promise(function (res, rej) { try { var r = indexedDB.open('declan-photos', 1); r.onupgradeneeded = function () { r.result.createObjectStore('p'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; } catch (e) { rej(e); } }); }
  function idbDo(mode, fn) { return idbOpen().then(function (db) { return new Promise(function (res) { try { var tx = db.transaction('p', mode), rq = fn(tx.objectStore('p')); tx.oncomplete = function () { res(rq ? rq.result : null); }; tx.onerror = function () { res(null); }; } catch (e) { res(null); } }); }).catch(function () { return null; }); }
  function photoPut(id, dataUrl) { photoMem[id] = dataUrl; return idbDo('readwrite', function (st) { return st.put(dataUrl, id); }); }
  function photoGet(id) { if (photoMem[id]) return Promise.resolve(photoMem[id]); return idbDo('readonly', function (st) { return st.get(id); }); }
  function photoForget(id) { delete photoMem[id]; idbDo('readwrite', function (st) { return st.delete(id); }); }
  function dataUrlToBlob(u) { var parts = String(u).split(','), bin = atob(parts[1] || ''), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: 'image/jpeg' }); }
  // shrink to about 1000px wide so each photo is roughly 100 KB
  function compressPhoto(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 1000, sc = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('That photo couldn’t be read.')); };
      img.src = url;
    });
  }
  function photoPending(id) { return !!photoMem[id] || queue.some(function (i) { return i.kind === 'photo' && i.id === id; }); }
  function photoRow(p) {
    var has = !!p.photo_path || photoPending(p.id), mine = !isOwner() && !p._failed;
    if (!has && !mine) return '';
    return '<div class="photorow">' + (has ? '<img class="pthumb" alt="Photo of the phone" data-photo="' + esc(p.photo_path || '') + '" data-pid="' + esc(p.id) + '">' : '') +
      (mine ? '<button class="secondary small" type="button" data-photoadd="' + esc(p.id) + '">' + (has ? 'Change photo' : 'Add a photo') + '</button>' : '') + '</div>';
  }
  function showBigPhoto(src) {
    var d = document.createElement('div'); d.id = 'photoview'; d.innerHTML = '<img src="' + esc(src) + '" alt="Photo of the phone"><div>Tap to close</div>';
    d.onclick = function () { d.remove(); }; document.body.appendChild(d);
  }
  async function hydratePhotos() {
    var imgs = all('img[data-pid]');
    if (!imgs.length) return;
    var need = [];
    imgs.forEach(function (im) { var path = im.getAttribute('data-photo'); if (path && !photoUrls[path] && need.indexOf(path) < 0) need.push(path); });
    // a photo still waiting to upload shows straight from the phone
    for (var i = 0; i < imgs.length; i++) {
      var id = imgs[i].getAttribute('data-pid'), local = photoMem[id] || (queue.some(function (q) { return q.kind === 'photo' && q.id === id; }) ? await photoGet(id) : null);
      if (local) { imgs[i].src = local; imgs[i].onclick = (function (u) { return function () { showBigPhoto(u); }; })(local); imgs[i].setAttribute('data-done', '1'); }
    }
    if (need.length && sb && navigator.onLine) {
      try { var r = await sb.storage.from('phone-photos').createSignedUrls(need, 3600); (r.data || []).forEach(function (x) { if (x.signedUrl && x.path) photoUrls[x.path] = x.signedUrl; }); } catch (e) { /* offline: no thumbnails */ }
    }
    all('img[data-pid]').forEach(function (im) {
      var u = photoUrls[im.getAttribute('data-photo')];
      if (u && !im.getAttribute('data-done')) { im.src = u; im.onclick = function () { showBigPhoto(u); }; }
    });
  }
  function pickPhoto(cb) {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment'); inp.style.display = 'none';
    inp.onchange = async function () {
      var f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      try { cb(await compressPhoto(f)); } catch (e) { alert(e.message || 'That photo couldn’t be read.'); }
    };
    document.body.appendChild(inp); inp.click();
  }
  function bindPhotoButtons() {
    all('[data-photoadd]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-photoadd');
        pickPhoto(async function (du) {
          await photoPut(id, du); queue = queue.filter(function (i) { return !(i.kind === 'photo' && i.id === id); }); queue.push({ kind: 'photo', id: id });
          setQueue(queue); syncQueue(); go('phones', undefined, true);
        });
      };
    });
    hydratePhotos();
  }

  // ---------- my phones ----------
  var phoneFilter = 'all', phoneSearch = '', phonesView = 'stock', stockKind = 'mint', sentTick = {};
  function statusLabel(p) {
    if (p.type === 'mint' && p.status === 'bought' && !funded(p)) return p.sold_price_cents != null ? ['received', '✓ Sold'] : ['kept', isStaff() ? 'With ' + String((partnerById(p.partner_id) || { name: 'partner' }).name).split(' ')[0] : 'With you'];
    if (p.batch_id && p.status === 'bought') { var b = allBatches().filter(function (x) { return x.id === p.batch_id; })[0]; if (b) return STAGE_TEXT[batchStage(b)]; }
    return { bought: ['bought', 'Bought'], shipped: ['shipped', 'Shipped'], received: ['received', '✓ Received'] }[p.status] || ['bought', p.status];
  }
  // ---- what the partner is physically holding right now, mint and damaged apart (Declan, 29 Dec)
  function inStock(kind) {
    return allPhones().filter(function (p) {
      if (p.status !== 'bought') return false;
      if (kind === 'damaged') return ships(p);
      return !ships(p) && p.type === 'mint' && p.sold_price_cents == null;
    });
  }
  function phoneSeg(id, options, on) {
    return '<div class="seg" style="display:flex;margin-bottom:12px">' + options.map(function (o) { return '<button type="button" style="flex:1;min-width:0" class="' + (on === o[0] ? 'on' : '') + '" data-' + id + '="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function bindPhoneSegs() {
    all('[data-pview]').forEach(function (b) { b.onclick = function () { phonesView = b.getAttribute('data-pview'); go('phones', undefined, true); }; });
    all('[data-skind]').forEach(function (b) { b.onclick = function () { stockKind = b.getAttribute('data-skind'); go('phones', undefined, true); }; });
  }
  var LABELS_ON = false; // Ethan, 29 Dec: off until Declan has the label printer
  function labelBtn(p) { return LABELS_ON ? '<button class="secondary small" data-label="' + p.id + '">Label</button>' : ''; }
  function viewStock() {
    var mint = inStock('mint'), dmg = inStock('damaged'), list = stockKind === 'damaged' ? dmg : mint;
    Object.keys(sentTick).forEach(function (id) { if (!dmg.some(function (p) { return p.id === id; })) delete sentTick[id]; });
    var ticked = dmg.filter(function (p) { return sentTick[p.id]; }).length;
    var cards = list.map(function (p) {
      var b = p.batch_id ? allBatches().filter(function (x) { return x.id === p.batch_id; })[0] : null;
      var line = [p.colour || '', typeof p.battery_pct === 'number' && p.battery_pct > 1 ? 'Battery ' + p.battery_pct + '%' : '', 'Paid ' + money(p.price_paid_cents)].filter(Boolean).join(' · ');
      var faults = (p.issues || []).length ? '<div style="margin-top:6px;overflow-wrap:anywhere">' + esc(p.issues.join(', ')) + '</div>' : '';
      var note = p.notes ? '<div class="muted" style="margin-top:4px;overflow-wrap:anywhere">' + esc(p.notes) + '</div>' : '';
      var acts = stockKind === 'damaged'
        ? '<button type="button" class="chip' + (sentTick[p.id] ? ' on good' : '') + '" style="width:100%;margin-top:10px;text-align:center" data-tick="' + p.id + '">' + (sentTick[p.id] ? 'In this parcel' : 'Tick if you’ve sent it') + '</button><div class="acts">' + labelBtn(p) + '<button class="secondary small" data-edit="' + p.id + '">Edit</button></div>'
        : '<div class="acts"><button class="small" data-sold="' + p.id + '">Mark sold</button>' + labelBtn(p) + '<button class="secondary small" data-fb="' + p.id + '">Facebook description</button><button class="secondary small" data-edit="' + p.id + '">Edit</button></div>';
      return '<div class="card phonecard"><div class="name">' + esc(phoneName(p)) + '</div><div class="meta">' + esc(line) + '</div>' + faults + note + (b ? '<div class="muted" style="margin-top:4px">' + (b.label_sent_at ? 'Label ready, not sent yet' : 'Waiting for label') + '</div>' : '') + acts + '</div>';
    }).join('');
    var bottom = stockKind === 'damaged' && dmg.length
      ? '<div class="card"><button type="button" id="sentgo"' + (ticked ? '' : ' disabled') + '>' + (ticked ? 'I’ve sent ' + ticked + (ticked === 1 ? ' phone' : ' phones') + ' to Ethan' : 'Tick the phones you’ve sent') + '</button><div class="gap"></div><button type="button" class="secondary" id="tickall">' + (ticked === dmg.length ? 'Untick all' : 'Tick all ' + dmg.length) + '</button></div>' : '';
    shell('<h1>My phones</h1>' + phoneSeg('pview', [['stock', 'In stock'], ['all', 'Everything']], phonesView) +
      phoneSeg('skind', [['mint', 'Mint (' + mint.length + ')'], ['damaged', 'Damaged (' + dmg.length + ')']], stockKind) +
      (cards || '<div class="empty">' + (stockKind === 'damaged' ? 'No damaged phones with you.' : 'No mint phones with you.') + '</div>') + bottom);
    bindPhoneSegs();
    all('[data-edit]').forEach(function (b) { b.onclick = function () { go('edit', b.getAttribute('data-edit')); }; });
    all('[data-sold]').forEach(function (b) { b.onclick = function () { go('sold', b.getAttribute('data-sold')); }; });
    all('[data-fb]').forEach(function (b) { b.onclick = function () { go('fbdesc', b.getAttribute('data-fb')); }; });
    all('[data-label]').forEach(function (b) { b.onclick = function () { showLabel(allPhones().filter(function (p) { return p.id === b.getAttribute('data-label'); })[0]); }; });
    all('[data-tick]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-tick'); if (sentTick[id]) delete sentTick[id]; else sentTick[id] = 1; go('phones', undefined, true); }; });
    if ($('tickall')) $('tickall').onclick = function () { if (ticked === dmg.length) sentTick = {}; else dmg.forEach(function (p) { sentTick[p.id] = 1; }); go('phones', undefined, true); };
    if ($('sentgo')) $('sentgo').onclick = function () { markSent(dmg); };
  }
  // the parcel has gone: phones already in a label request mark that shipment posted, the rest become a new shipment that is posted
  function markSent(dmg) {
    var picked = dmg.filter(function (p) { return sentTick[p.id]; }); if (!picked.length) return;
    var old = {}, fresh = [];
    picked.forEach(function (p) { if (p.batch_id) old[p.batch_id] = 1; else fresh.push(p.id); });
    var total = fresh.length + dmg.filter(function (p) { return p.batch_id && old[p.batch_id]; }).length;
    if (!confirm('Have you sent ' + total + (total === 1 ? ' phone' : ' phones') + ' to Ethan? He is told straight away.')) return;
    var at = new Date().toISOString();
    if (fresh.length) { var id = uuid(); queue.push({ kind: 'batch', batch: { id: id, tracking_number: null, shipped_at: at }, phoneIds: fresh }); queue.push({ kind: 'posted', id: id, at: at }); }
    Object.keys(old).forEach(function (bid) { queue.push({ kind: 'posted', id: bid, at: at }); });
    sentTick = {}; setQueue(queue); syncQueue(); toast('Marked as sent'); go('phones', undefined, true);
  }
  // ---- a 50 x 30 mm label for the phone: model, colour, battery, what's wrong with it (no prices)
  function labelImage(p) {
    var c = document.createElement('canvas'), W = 400, H = 240; c.width = W; c.height = H;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000'; x.textBaseline = 'top';
    var font = function (px, bold) { x.font = (bold ? '700 ' : '500 ') + px + 'px -apple-system, Helvetica, Arial, sans-serif'; };
    var fit = function (text, y, px, bold) { font(px, bold); while (px > 16 && x.measureText(text).width > W - 24) { px--; font(px, bold); } x.fillText(text, 12, y, W - 24); };
    fit(phoneName(p), 10, 40, true);
    fit([p.colour || '', typeof p.battery_pct === 'number' && p.battery_pct > 1 ? 'Battery ' + p.battery_pct + '%' : ''].filter(Boolean).join('  ·  '), 60, 28, false);
    x.fillRect(12, 100, W - 24, 2);
    var faults = (p.issues || []).join(', ') || (p.type === 'mint' ? 'No issues' : 'Damaged'), px = 30, lines;
    do {
      font(px, true); lines = []; var cur = '';
      faults.split(' ').forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && x.measureText(t).width > W - 24) { lines.push(cur); cur = w; } else cur = t; });
      lines.push(cur); px -= 2;
    } while (lines.length * (px + 8) > H - 112 && px > 14);
    lines.forEach(function (l, i) { x.fillText(l, 12, 112 + i * (px + 8), W - 24); });
    return c.toDataURL('image/png');
  }
  function sheet(html) {
    var old = document.getElementById('bkask'); if (old) old.remove();
    var box = document.createElement('div'); box.id = 'bkask'; box.setAttribute('role', 'dialog');
    box.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:1000;background:var(--bg);overflow:auto;padding:calc(24px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom))';
    box.innerHTML = '<div style="max-width:520px;margin:0 auto">' + html + '</div>';
    document.body.appendChild(box);
    return box;
  }
  function showLabel(p) {
    if (!p) return;
    var url = labelImage(p);
    var box = sheet('<h1>Label</h1><div class="card"><img alt="Label for ' + esc(phoneName(p)) + '" src="' + url + '" style="display:block;width:100%;border:1px solid var(--line);border-radius:8px"><div class="muted" style="margin-top:10px">Share it to your label printer’s app, or save the picture and open it there.</div></div><button type="button" id="lbshare">Share or save label</button><div class="gap"></div><button type="button" class="secondary" id="lbdone">Done</button>');
    box.querySelector('#lbdone').onclick = function () { box.remove(); };
    box.querySelector('#lbshare').onclick = function () {
      var bin = atob(url.split(',')[1]), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var name = 'label-' + p.model.replace(/\W+/g, '-') + '.png', file = window.File ? new File([arr], name, { type: 'image/png' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () { /* cancelled */ }); return; }
      var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    };
  }
  VIEWS.phones = function () {
    if (!isStaff() && phonesView === 'stock') return viewStock();
    var phones = allPhones();
    var filters = [['all', 'All'], ['toship', 'To ship'], ['shipped', 'Shipped'], ['received', 'Received'], ['mint', 'Mint']];
    var shown = phones.filter(function (p) {
      if (phoneFilter === 'toship' && !(ships(p) && p.status === 'bought')) return false;
      if (phoneFilter === 'shipped' && p.status !== 'shipped') return false;
      if (phoneFilter === 'received' && p.status !== 'received') return false;
      if (phoneFilter === 'mint' && p.type !== 'mint') return false;
      var s = phoneSearch.toLowerCase();
      return !s || (p.model + ' ' + (p.colour || '') + ' ' + (p.notes || '')).toLowerCase().indexOf(s) > -1;
    });
    shell('<h1>' + (isOwner() ? pn() + '’s phones' : 'My phones') + '</h1>' + (isStaff() ? '' : phoneSeg('pview', [['stock', 'In stock'], ['all', 'Everything']], phonesView)) + (isOwner() ? stockCard() + receiveCard() : '') + '<input id="search" type="search" placeholder="Search model or colour" value="' + esc(phoneSearch) + '" style="margin-bottom:10px">' +
      '<div class="chips" style="margin-bottom:14px">' + filters.map(function (f) { return '<button type="button" class="chip' + (phoneFilter === f[0] ? ' on' : '') + '" data-filter="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      (function () { var recvd = phoneFilter === 'all' && !phoneSearch ? shown.filter(function (p) { return p.status === 'received'; }) : []; if (recvd.length) shown = shown.filter(function (p) { return p.status !== 'received'; }); window.__recvd = recvd; return ''; })() +
      (shown.length ? shown.map(function (p) {
        var st = statusLabel(p), canEdit = (!isOwner() && p.status === 'bought' && !p._failed) || (isOwner() && p.status !== 'received'), track = p.batch_id ? batchTracking(p.batch_id) : '';
        return '<div class="card phonecard"><div class="top"><div><div class="name">' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '</div><div class="meta">' + esc(p.colour || '') + (p.colour ? ' · ' : '') + fmtDate(p.bought_at) + '</div></div><span class="pill ' + p.type + '">' + p.type + '</span></div>' +
          '<div class="money"><span>Paid ' + money(p.price_paid_cents) + '</span><span class="muted">Quote ' + money(p.quoted_min_cents) + (p.quoted_max_cents !== p.quoted_min_cents ? '–' + money(p.quoted_max_cents) : '') + '</span></div>' +
          (p.total_deductions_cents ? '<div class="muted">Deductions ' + money(p.total_deductions_cents) + '</div>' : '') +
          damageLine(p) + bookedLine(p) +
          '<div style="margin-top:10px"><span class="pill ' + st[0] + '">' + st[1] + '</span>' + (overLimit(p) ? ' <span class="pill damaged">⚠ Over limit</span>' : '') + (p._failed ? ' <span class="err">couldn’t send</span>' : p._pending ? ' <span class="muted">waiting to send</span>' : '') + (track ? ' <span class="muted">· Tracking ' + esc(track) + '</span>' : '') + '</div>' +
          (p.type === 'mint' && p.sold_price_cents != null ? '<div style="margin-top:8px"><b>Sold for ' + money(p.sold_price_cents) + '</b> <span class="muted">· ' + (p.sold_price_cents - p.price_paid_cents >= 0 ? '+' : '') + money(p.sold_price_cents - p.price_paid_cents) + ' on what you paid</span>' + (priceFor(p) ? '<div class="muted">Recommended list was ' + money(priceFor(p).list_cents) + ' · ' + (p.sold_price_cents - priceFor(p).list_cents >= 0 ? '+' : '') + money(p.sold_price_cents - priceFor(p).list_cents) + '</div>' : '') + '</div>' : '') +
          (!isOwner() && p.type === 'mint' && !funded(p) && !p._failed ? '<div class="acts"><button class="small" data-sold="' + p.id + '">' + (p.sold_price_cents != null ? 'Change sale price' : 'Mark sold') + '</button>' + (p.sold_price_cents == null ? '<button class="secondary small" data-fb="' + p.id + '">Facebook description</button>' : '') + (canEdit && p.sold_price_cents == null ? '<button class="secondary small" data-edit="' + p.id + '">Edit</button><button class="secondary small" data-del="' + p.id + '" style="color:var(--red)">Delete</button>' : '') + '</div>'
            : canEdit ? '<div class="acts"><button class="secondary small" data-edit="' + p.id + '">' + (isOwner() ? 'Fix details' : 'Edit') + '</button>' + (isOwner() ? '' : '<button class="secondary small" data-del="' + p.id + '" style="color:var(--red)">Delete</button>') + '</div>' : '') + photoRow(p) + '</div>';
      }).join('') : '<div class="empty">' + (phones.length && !window.__recvd.length ? 'Nothing matches that.' : phones.length ? 'Nothing in hand. Everything has been received.' : 'No phones yet. Log your first one!') + '</div>') +
      (window.__recvd.length ? '<details class="fold"><summary>✓ Received by Ethan <b>' + window.__recvd.length + '</b></summary>' + window.__recvd.map(function (p) { return '<div class="card phonecard"><div class="top"><div><div class="name">' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '</div><div class="meta">' + esc(p.colour || '') + (p.colour ? ' · ' : '') + fmtDate(p.bought_at) + ' · paid ' + money(p.price_paid_cents) + '</div></div><span class="pill ' + p.type + '">' + p.type + '</span></div>' + (isOwner() ? '<div class="acts"><button class="secondary small" data-edit="' + p.id + '">Fix details</button></div>' : '') + '</div>'; }).join('') + '</details>' : ''));
    $('search').oninput = function () { phoneSearch = this.value; var pos = this.selectionStart; go('phones', undefined, true); var s = $('search'); s.focus(); s.setSelectionRange(pos, pos); };
    all('[data-filter]').forEach(function (b) { b.onclick = function () { phoneFilter = b.getAttribute('data-filter'); go('phones', undefined, true); }; });
    all('[data-edit]').forEach(function (b) { b.onclick = function () { go('edit', b.getAttribute('data-edit')); }; });
    all('[data-sold]').forEach(function (b) { b.onclick = function () { go('sold', b.getAttribute('data-sold')); }; });
    all('[data-fb]').forEach(function (b) { b.onclick = function () { go('fbdesc', b.getAttribute('data-fb')); }; });
    all('[data-del]').forEach(function (b) { b.onclick = function () { deletePhone(b.getAttribute('data-del')); }; });
    bindPhotoButtons();
    bindPhoneSegs();
    if (isOwner()) bindReceive();
  };
  // Ethan: what the seller was booked as (damage and quote from the booking) next to what the partner logged
  function bookedLine(p) {
    if (!isStaff()) return '';
    var m = meetups.filter(function (x) { return x.phone_id === p.id || x.id === p.meetup_id; })[0];
    if (!m) return '';
    var many = phonesOf(m), one = m;
    if (many) { one = many[p.meetup_item] || many.filter(function (x) { return String(p.model).indexOf(String(x.model).replace(/ \d+\s?(GB|TB)$/i, '')) === 0; })[0] || null; }
    if (!one) return '';
    var changed = one.quoted_min_cents !== p.quoted_min_cents || one.quoted_max_cents !== p.quoted_max_cents;
    return '<div style="margin-top:8px;padding:8px 10px;border:1px solid var(--line);border-radius:10px"><b>Booked as:</b> ' + esc(m.seller_name || '') + ' · ' + esc(one.model) +
      '<div style="overflow-wrap:anywhere">' + (one.issues ? esc(one.issues) : '<span class="muted">no issues listed</span>') + '</div>' +
      '<div class="muted">Booked quote ' + quoteRange(one) + (changed ? ' <span style="color:var(--amber)">· changed to ' + quoteRange(p) + ' when logged</span>' : '') + '</div></div>';
  }
  // the damage exactly as it was logged, plus battery health and any note
  function damageLine(p) {
    var d = (p.issues || []).slice(), batt = typeof p.battery_pct === 'number' && p.battery_pct > 1 ? 'Battery ' + p.battery_pct + '%' : '';
    var text = d.length ? '<b>Damage:</b> ' + esc(d.join(', ')) : p.type === 'damaged' ? '<b>Damage:</b> none ticked' : '';
    return (text || batt || p.notes ? '<div style="margin-top:8px">' + [text, batt].filter(Boolean).join(text && batt ? ' · ' : '') + (p.notes ? '<div class="muted">Note: ' + esc(p.notes) + '</div>' : '') + '</div>' : '');
  }
  // ---- Ethan: what every partner is holding right now (not just the partner picked above)
  function phoneName(p) { return p.model + (p.storage_gb ? ' ' + storageText(p.storage_gb) : ''); }
  function stockCard() {
    var rows = partnerOptions().map(function (pt) {
      var mine = serverPhones.filter(function (p) { return p.partner_id === pt.id; });
      var mint = mine.filter(function (p) { return p.type === 'mint' && !ships(p) && p.sold_price_cents == null; }), dmg = mine.filter(function (p) { return ships(p) && p.status !== 'received'; });
      if (!mint.length && !dmg.length) return '';
      var list = function (label, arr) { return arr.length ? '<div style="margin-top:6px"><b>' + label + ' (' + arr.length + ')</b><div class="muted">' + arr.map(function (p) { return esc(phoneName(p)) + ' · ' + money(p.price_paid_cents); }).join('<br>') + '</div></div>' : ''; };
      return '<div style="padding:10px 0;border-top:1px solid var(--line)"><b>' + esc(pt.name) + '</b>' + list('Mint, not sold yet', mint) + list('Damaged, not with you yet', dmg) + '</div>';
    }).join('');
    return '<details class="card" style="margin-bottom:14px"><summary><b>What all partners are holding</b></summary>' + (rows || '<div class="muted" style="margin-top:8px">Nothing at the moment.</div>') + '</details>';
  }
  // ---- Ethan: tick the damaged phones you are physically holding; they then appear in the Cash4Phones app and the week's statement
  function toReceive() { return allPhones().filter(function (p) { return ships(p) && p.status === 'bought' && !p.batch_id && !p._pending; }); }
  function receiveCard() {
    var list = toReceive(); if (!list.length) return '';
    return '<div class="card" style="margin-bottom:14px"><b>Got damaged phones from ' + esc(pn()) + ' in person?</b><div class="muted" style="margin:4px 0 8px">Tick only the ones in your hand. They then go into your Cash4Phones app (open its Inventory tab) and onto this week’s statement.</div>' +
      list.map(function (p) { return '<label class="row" style="gap:10px;justify-content:flex-start;align-items:center;margin:6px 0"><input type="checkbox" data-got="' + p.id + '" style="width:22px;height:22px;flex:none"><span>' + esc(phoneName(p)) + (p.colour ? ' · ' + esc(p.colour) : '') + ' · paid ' + money(p.price_paid_cents) + '</span></label>'; }).join('') +
      '<div class="err" id="goterr"></div><button id="gotbtn">I’ve got the ticked phones</button></div>';
  }
  function bindReceive() {
    if (!$('gotbtn')) return;
    $('gotbtn').onclick = async function () {
      var ids = all('[data-got]').filter(function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-got'); });
      if (!ids.length) { $('goterr').textContent = 'Tick at least one phone.'; return; }
      if (!navigator.onLine) { $('goterr').textContent = 'You need signal to do that.'; return; }
      if (!confirm('You are holding ' + ids.length + (ids.length === 1 ? ' phone' : ' phones') + '?')) return;
      this.disabled = true;
      var r = await sb.rpc('receive_by_hand', { p_ids: ids });
      if (r.error) { $('goterr').textContent = 'Couldn’t save: ' + r.error.message; this.disabled = false; return; }
      await refreshPhones(); go('phones', undefined, true);
    };
  }
  function deletePhone(id) {
    if (!confirm('Delete this phone? Only do this if you logged it by mistake.')) return;
    var qi = queue.filter(function (i) { return i.kind === 'phone' && i.row.id === id; })[0];
    if (qi) { queue = queue.filter(function (i) { return i !== qi && !((i.kind === 'edit' || i.kind === 'delete') && i.id === id); }); setQueue(queue); }
    else { queue.push({ kind: 'delete', id: id }); setQueue(queue); syncQueue(); }
    go('phones', undefined, true);
  }
  VIEWS.sold = function (id) {
    var p = allPhones().filter(function (x) { return x.id === id; })[0];
    if (!p) return go('phones');
    shell('<h1>Mark sold</h1><div class="card"><b>' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '</b><div class="muted">You paid ' + money(p.price_paid_cents) + '. Put in what it sold for.</div>' +
      '<label>Sold for ($)</label><input id="sp" type="number" inputmode="decimal" value="' + (p.sold_price_cents != null ? p.sold_price_cents / 100 : '') + '" autofocus><div class="err" id="err"></div></div>' +
      '<button id="save">Save</button><div class="gap"></div><button class="secondary" id="cancel">Cancel</button>' + (p.sold_price_cents != null ? '<div class="gap"></div><button class="link" id="unsell">It didn’t sell after all</button>' : ''));
    $('cancel').onclick = function () { go('phones'); };
    function put(cents, at) {
      var qi = queue.filter(function (i) { return i.kind === 'phone' && i.row.id === id; })[0], patch = { sold_price_cents: cents, sold_at: at };
      if (qi) { Object.assign(qi.row, patch); delete qi.failed; setQueue(queue); }
      else { queue = queue.filter(function (i) { return !(i.kind === 'edit' && i.id === id && 'sold_price_cents' in i.patch); }); queue.push({ kind: 'edit', id: id, patch: patch }); setQueue(queue); }
      syncQueue(); go('phones');
    }
    $('save').onclick = function () { var c = dollarsToCents($('sp').value); if (c === null || c < 0) { $('err').textContent = 'Enter what it sold for.'; return; } put(c, p.sold_at || new Date().toISOString()); };
    if ($('unsell')) $('unsell').onclick = function () { put(null, null); };
  };
  // Facebook Marketplace description, same wording rules as Ethan's first app (no bullet points, never states something he hasn't confirmed)
  function fbNaturalJoin(a) { return a.length < 2 ? (a[0] || '') : a.length === 2 ? a[0] + ' and ' + a[1] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function fbListing(inp) {
    var title = inp.model + (inp.storage ? ' - ' + inp.storage : '');
    var lines = [title + (inp.grade ? ', in ' + inp.grade.toLowerCase() + ' condition.' : '.'), ''];
    var faults = inp.faults.filter(function (f) { return inp.battery == null || !/battery/i.test(f); });
    function faultLine(f) { return /face id/i.test(f) && /(not work|doesn.t work|broken)/i.test(f) ? 'Face ID does not work (but password works perfectly fine!)' : f; }
    if (!faults.length) lines.push('All features are working perfectly 😊');
    else { faults.forEach(function (f) { lines.push(faultLine(f)); }); inp.working.forEach(function (w) { lines.push(w); }); }
    if (inp.battery != null && inp.battery >= 80) lines.push('Battery health is at ' + inp.battery + '%.');
    if (inp.noCracks) lines.push('No cracks or major damage.');
    if (inp.accessories.length) lines.push('Comes with ' + fbNaturalJoin(inp.accessories) + '.');
    lines.push('', 'Has been factory reset and ready for the next user.', 'Happy for you to check everything out for yourself before you buy 👌', '', 'We’ll take your old phone as a trade-in too.', 'Feel free to message with any questions.');
    if (inp.pickup) lines.push('Pickup ' + inp.pickup + '.');
    return { title: title, description: lines.join('\n') };
  }
  var fbState = {};
  function priceCard(p) {
    var pr = priceFor(p);
    if (!pr) return '<div class="card"><b>Recommended price</b><div class="muted" style="margin-top:6px">No price yet for this one. Ask Ethan.</div></div>';
    return '<div class="card"><b>Recommended price</b><div class="pricerow"><div><small>List it at</small><div class="big">' + money(pr.list_cents) + '</div></div><div><small>Lowest we’d suggest</small><div class="big">' + money(pr.lowest_cents) + '</div></div></div>' +
      (pr.estimate ? '<div class="hint">An estimate. There aren’t many recent sales of this one.</div>' : '') + '<div class="hint">Battery and the case don’t change the price. For a lowball, offer about $20 under the list price.</div></div>';
  }
  VIEWS.fbdesc = function (id) {
    var p = allPhones().filter(function (x) { return x.id === id; })[0];
    if (!p) return go('phones');
    var st = fbState[id] || (fbState[id] = { grade: '', noCracks: false, accessories: '', working: '' });
    var pickup = ''; try { pickup = localStorage.getItem('fb_pickup') || ''; } catch (e) { /* fine without it */ }
    var faults = p.issues || [], grades = ['', 'Mint', 'Excellent', 'Great', 'Good'];
    function list(t) { return t.split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
    function make() { return fbListing({ model: p.model, storage: p.storage_gb ? storageText(p.storage_gb) : '', battery: p.battery_pct, faults: faults, working: list(st.working), grade: st.grade, noCracks: st.noCracks, accessories: list(st.accessories), pickup: pickup.trim() }); }
    shell('<h1>Facebook description</h1>' +
      '<div class="card"><b>' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '</b><div class="muted">' + esc([p.colour, p.battery_pct != null ? 'battery ' + p.battery_pct + '%' : ''].filter(Boolean).join(' · ')) + (faults.length ? '<br>Faults: ' + esc(faults.join(', ')) : '') + '</div><div class="hint">Model, storage, colour, battery and faults come from what you logged.</div></div>' + priceCard(p) +
      '<div class="card"><label>Condition</label><div class="chips" id="gradechips">' + grades.map(function (g) { return '<button type="button" class="chip' + (st.grade === g ? ' on' : '') + '" data-grade="' + g + '">' + (g || 'Leave out') + '</button>'; }).join('') + '</div>' +
      '<label class="chk"><input type="checkbox" id="nocr"' + (st.noCracks ? ' checked' : '') + '><span>No cracks or major damage (only tick if it’s true)</span></label>' +
      '<label>Comes with (optional)</label><input id="acc" placeholder="e.g. box, charger" value="' + esc(st.accessories) + '">' +
      (faults.length ? '<label>Things that work (optional)</label><input id="wrk" placeholder="e.g. Face ID works, Cameras work" value="' + esc(st.working) + '">' : '') +
      '<label>Pickup suburb (optional)</label><input id="pk" placeholder="e.g. Kirwan 4817" value="' + esc(pickup) + '"><div class="hint">Saved on this phone for next time.</div></div>' +
      '<div class="card"><div class="row between"><b>Title</b><button class="secondary small fixed" id="cpt">Copy</button></div><div class="fbbox" id="fbt"></div></div>' +
      '<div class="card"><div class="row between"><b>Description</b><button class="small fixed" id="cpd">Copy</button></div><div class="fbbox" id="fbd"></div></div>' +
      '<button class="secondary" id="back">Back</button>');
    function paint() { var l = make(); $('fbt').textContent = l.title; $('fbd').textContent = l.description; }
    paint();
    all('[data-grade]').forEach(function (b) { b.onclick = function () { st.grade = b.getAttribute('data-grade'); all('[data-grade]').forEach(function (x) { x.classList.toggle('on', x === b); }); paint(); }; });
    $('nocr').onchange = function () { st.noCracks = this.checked; paint(); };
    $('acc').oninput = function () { st.accessories = this.value; paint(); };
    if ($('wrk')) $('wrk').oninput = function () { st.working = this.value; paint(); };
    $('pk').oninput = function () { pickup = this.value; try { localStorage.setItem('fb_pickup', pickup); } catch (e) { /* fine */ } paint(); };
    function copyBtn(btn, get) { btn.onclick = function () { var t = get(); copyText(t); var old = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(function () { btn.textContent = old; }, 1600); }; }
    copyBtn($('cpt'), function () { return make().title; });
    copyBtn($('cpd'), function () { return make().description; });
    $('back').onclick = function () { go('phones'); };
  };
  VIEWS.edit = function (id) {
    var p = allPhones().filter(function (x) { return x.id === id; })[0];
    if (!p) return go('phones');
    // mint / damaged can be fixed until the phone has been shipped or sold
    var canType = isOwner() ? (p.status !== 'received' && p.sold_price_cents == null) : (!p.batch_id && p.status === 'bought' && p.sold_price_cents == null), newType = p.type;
    shell('<h1>Edit phone</h1><div class="card"><b>' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '</b><div class="muted">You can fix mint or damaged, the quote, price paid and notes. Deductions stay as logged (' + money(p.total_deductions_cents || 0) + ').</div></div>' +
      (canType ? '<div class="card"><label>Is it mint or damaged?</label><div class="chips">' + [['mint', 'Mint'], ['damaged', 'Damaged']].map(function (t) { return '<button type="button" class="chip' + (p.type === t[0] ? ' on' : '') + '" data-etype="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div></div>' : '') +
      (isOwner() ? '<div class="card"><b>Fix what ' + esc(pn().split(' ')[0]) + ' logged</b><label>Storage</label><select id="estor">' + storageOptions(p.model, p.storage_gb) + '</select><label>Colour</label><input id="ecol" autocomplete="off" value="' + esc(p.colour || '') + '"><label>Battery health (%)</label><input id="ebat" type="number" inputmode="numeric" value="' + (p.battery_pct == null ? '' : p.battery_pct) + '"></div>' : '') +
      (p.status !== 'received' ? '<div class="card"><b>What’s wrong with it</b><div class="muted" style="margin:4px 0 8px;overflow-wrap:anywhere">' + ((p.issues || []).length ? esc(p.issues.join(', ')) : 'Nothing logged yet') + '</div><label>Add more damage (separate with commas)</label><input id="ed" autocomplete="off" placeholder="e.g. Blurry front camera, Does not turn on"></div>' : '') +
      '<div class="card"><label>Quote ($)</label><input id="eq" inputmode="text" value="' + esc(p.quoted_min_cents === p.quoted_max_cents ? p.quoted_max_cents / 100 : (p.quoted_min_cents / 100) + '-' + (p.quoted_max_cents / 100)) + '">' +
      '<label>Price paid ($)</label><input id="ep" type="number" inputmode="decimal" value="' + (p.price_paid_cents / 100) + '"><label>Notes</label><textarea id="en" rows="2">' + esc(p.notes || '') + '</textarea><div class="err" id="err"></div></div>' +
      '<button id="save">Save changes</button><div class="gap"></div><button class="secondary" id="cancel">Cancel</button>');
    $('cancel').onclick = function () { go('phones'); };
    all('[data-etype]').forEach(function (c) { c.onclick = function () { newType = c.getAttribute('data-etype'); all('[data-etype]').forEach(function (x) { x.classList.toggle('on', x === c); }); }; });
    $('save').onclick = function () {
      var q = parseQuote($('eq').value), paid = dollarsToCents($('ep').value);
      if (!q) { $('err').textContent = 'Enter the quote, like 230-260.'; return; }
      if (paid === null) { $('err').textContent = 'Enter the price paid.'; return; }
      var patch = { quoted_min_cents: q.min, quoted_max_cents: q.max, price_paid_cents: paid, notes: $('en').value.trim() || null };
      if (isOwner() && $('estor')) { var gbv = $('estor').value ? parseInt($('estor').value, 10) : null; if (gbv !== (p.storage_gb || null)) patch.storage_gb = gbv; var colv = $('ecol').value.trim() || null; if (colv !== (p.colour || null)) patch.colour = colv; var batv = $('ebat').value === '' ? null : parseInt($('ebat').value, 10); if (batv !== (p.battery_pct == null ? null : p.battery_pct)) patch.battery_pct = batv; }
      var extra = $('ed') ? $('ed').value.trim() : '';
      if (canType) {
        if (newType === 'damaged' && p.type === 'mint' && !extra && !(p.issues || []).length) { $('err').textContent = 'Say what is wrong with it under “Add more damage”.'; return; }
        patch.type = newType;
      }
      if (extra) patch.issues = (p.issues || []).concat(extra.split(',').map(function (x) { return x.trim(); }).filter(Boolean));
      var qi = queue.filter(function (i) { return i.kind === 'phone' && i.row.id === id; })[0];
      if (qi) { Object.assign(qi.row, patch); delete qi.failed; setQueue(queue); }
      else { queue = queue.filter(function (i) { return !(i.kind === 'edit' && i.id === id); }); queue.push({ kind: 'edit', id: id, patch: Object.assign({ edited_at: new Date().toISOString() }, patch) }); setQueue(queue); }
      syncQueue(); go('phones');
    };
  };

  // ---------- shipping ----------
  // Declan asks for a label once he has enough damaged phones; Ethan sends it; Declan prints, packs and posts;
  // Ethan marks it received. Each side sees where the shipment is up to.
  function batchPhones(id) { return allPhones().filter(function (p) { return p.batch_id === id; }); }
  // The text Declan sends Ethan to ask for a label: the phones, what he paid, and what he'll pack them in.
  function labelMessage(phones) {
    var n = phones.length, total = phones.reduce(function (a, p) { return a + (p.price_paid_cents || 0); }, 0);
    var lines = phones.map(function (p, i) { return (i + 1) + '. ' + p.model + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + (p.colour ? ' (' + p.colour + ')' : '') + ' - ' + ((p.issues || []).length ? p.issues.join(', ') : 'damage as logged') + ' - paid ' + money(p.price_paid_cents); });
    return 'Hey Ethan, it\'s ' + (profile.name || 'Declan') + ' 👋\n\nI\'ve got ' + n + ' damaged phone' + (n === 1 ? '' : 's') + ' ready to ship:\n\n' + lines.join('\n') +
      '\n\nTotal I\'ve paid: ' + money(total) + '\n\nCan you send me the postage label please? I\'ll pack them in ' + (n >= 10 ? 'a medium' : 'a small') + ' box with bubble wrap and post them as soon as I\'ve got it.\n\nThanks!';
  }
  function smsHref(body) { var n = phoneForLinks(); return n ? smsTo(n, body) : '#'; }
  VIEWS.ship = function () {
    var ready = readyToShip(), sel = {}; ready.forEach(function (p) { sel[p.id] = true; });
    var batches = allBatches(), asked = null; // asked = the phones in the message he just opened, waiting for "I sent it"
    function chosen() { return ready.filter(function (p) { return sel[p.id]; }); }
    function render() {
      var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
      var req = ready.length ? '<h2>Ready to ship</h2><div class="card"><div class="row between"><b>Damaged phones</b><span class="muted fixed">' + n + ' selected</span></div>' + ready.map(function (p) {
        return '<div style="margin-top:8px"><button type="button" class="chip' + (sel[p.id] ? ' on good' : '') + '" style="width:100%;border-radius:14px" data-p="' + p.id + '">' + esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : '') + '<small>' + esc(p.colour || '') + ' · paid ' + money(p.price_paid_cents) + '</small></button></div>';
      }).join('') + '</div><div class="card"><div class="bar"><i style="width:' + Math.min(100, Math.round(n / MIN_SHIP * 100)) + '%"></i></div><div class="muted">Ask for a label when you have ' + MIN_SHIP + ' or more. Ethan will send it to you.</div>' +
        (n > 0 && n < MIN_SHIP ? '<div style="margin-top:10px"><button type="button" class="chip' + (window._few ? ' on' : '') + '" id="few">Ethan said it’s OK to ship fewer than ' + MIN_SHIP + '</button></div>' : '') + '</div>' +
        (asked ? '<div class="card"><b>Did you send the message to Ethan?</b><div class="muted">Messages should have opened with everything written out. The message is also copied, so you can paste it if it didn’t.</div><div class="gap"></div><button id="sent">Yes, I sent it</button><div class="gap"></div><button class="secondary" id="again">Copy the message again</button><div class="gap"></div><button class="link" id="notyet">Not yet</button></div>'
          : n === 0 ? '<button disabled>Message Ethan for a label</button>' : '<a class="btnlink green" id="go" href="' + smsHref(labelMessage(chosen())) + '">Message Ethan for a label</a>') + '<div class="err" id="err"></div>' : '<div class="empty">No damaged phones waiting to ship.</div>';
      var mine = batches.length ? '<h2>Your shipments</h2>' + batches.map(function (b) {
        var st = batchStage(b), ph = batchPhones(b.id), t = STAGE_TEXT[st];
        var sentBtn = function (cls) { return '<div class="gap"></div><button class="' + cls + '" data-posted="' + b.id + '">I’ve sent the parcel</button>'; };
        var body = st === 'waiting' ? '<div class="muted">Ethan will text you the label. Once you’ve dropped the box at the Post Office, tap the button.</div>' + sentBtn('secondary')
          : st === 'label' ? '<div style="margin-top:8px"><b>Tracking ' + esc(b.tracking_number || '') + '</b></div><div class="muted">Print the label, pack the box and post it. Then tap the button.</div>' + sentBtn('')
          : st === 'posted' ? '<div class="muted" style="margin-top:6px">' + (b.tracking_number ? 'Tracking ' + esc(b.tracking_number) + ' · ' : '') + 'sent ' + fmtDate(b.posted_at) + (profile.funded ? '' : profile.pay_on_arrival ? '. Ethan pays you in one amount when it arrives.' : '. Ethan has been told to pay you the first half.') + '</div>'
          : '<div class="muted" style="margin-top:6px">Received by Ethan ' + fmtDate(b.received_at) + '</div>';
        return '<div class="card"><div class="row between"><b>' + ph.length + (ph.length === 1 ? ' phone' : ' phones') + '</b><span class="pill ' + t[0] + ' fixed">' + t[1] + '</span></div>' + body + (b._pending ? '<div class="muted">waiting to send</div>' : '') + '</div>';
      }).join('') : '';
      var payTip = profile.funded ? '' : profile.pay_on_arrival ? '<div class="tip"><b>You’re paid in one amount when the parcel arrives.</b> The sooner you ship, the sooner it gets to Ethan.</div>' : '<div class="tip"><b>You get half when you post it</b> and the other half when it arrives. The sooner you ship, the sooner you’re paid.</div>';
      shell('<h1>Ship</h1>' + payTip + '<a class="btnlink" href="ship-guide.html" style="margin-bottom:14px">How to pack &amp; post</a>' + (ready.length ? '<button type="button" class="secondary" id="alreadysent" style="margin-bottom:14px">I’ve already sent some phones</button>' : '') + req + mine);
      if ($('alreadysent')) $('alreadysent').onclick = function () { phonesView = 'stock'; stockKind = 'damaged'; go('phones'); };
      all('[data-p]').forEach(function (b) { b.onclick = function () { sel[b.getAttribute('data-p')] = !sel[b.getAttribute('data-p')]; render(); }; });
      if ($('few')) $('few').onclick = function () { window._few = !window._few; render(); };
      all('[data-posted]').forEach(function (b) { b.onclick = function () { if (!confirm('Have you dropped the box at the Post Office? Ethan is told straight away.')) return; queue.push({ kind: 'posted', id: b.getAttribute('data-posted'), at: new Date().toISOString() }); setQueue(queue); syncQueue(); go('ship', undefined, true); }; });
      if ($('go')) $('go').onclick = function (e) {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        if (ids.length < MIN_SHIP && !window._few) { e.preventDefault(); $('err').textContent = 'You need ' + MIN_SHIP + ' phones, or tick that Ethan said it’s OK.'; return; }
        copyText(labelMessage(chosen()));                 // the text opens in Messages; this is the backup
        asked = ids.slice();
        setTimeout(function () { render(); }, 500);       // let Messages open first
      };
      if ($('again')) $('again').onclick = function () { copyText(labelMessage(ready.filter(function (p) { return asked.indexOf(p.id) > -1; }))); $('again').textContent = 'Copied ✓'; };
      if ($('notyet')) $('notyet').onclick = function () { asked = null; render(); };
      if ($('sent')) $('sent').onclick = function () {
        // Now (and only now) the phones are marked as waiting for a label, so nothing is locked if he never sent the text.
        queue.push({ kind: 'batch', batch: { id: uuid(), tracking_number: null, shipped_at: new Date().toISOString() }, phoneIds: asked }); setQueue(queue);
        window._few = false; syncQueue(); go('ship');
      };
    }
    render();
  };

  // Ethan's side: send labels, mark received, note what he's paid.
  function paymentFor(id) { return payments.filter(function (p) { return p.batch_id === id; })[0] || {}; }
  function shipFromText(p) { return [p.ship_name, p.ship_street, [p.ship_suburb, p.ship_state, p.ship_postcode].filter(Boolean).join(' '), p.ship_phone].filter(Boolean).join('\n'); }
  function shipFromCard() {
    var v = viewingPartner(); if (!v) return '';
    if (!v.ship_street) return '<div class="card"><b>' + esc(v.name) + '’s address</b><div class="muted" style="margin-top:6px">Not added yet. They add it under My details.</div></div>';
    return '<div class="card"><div class="row between"><b>' + esc(v.name) + '’s address for the label</b><button class="secondary small fixed" id="copyship">Copy</button></div><div style="margin-top:8px;white-space:pre-line;overflow-wrap:anywhere">' + esc(shipFromText(v)) + '</div></div>';
  }

  // ---------- buyers: people who ask "do you sell phones?" (saved for Declan or Ethan to text) ----------
  var buyerRows = [], buyersLoaded = false, buyersErr = '', buyerEdit = '', buyerAdd = false, buyerDoneOpen = false;
  var BUYER_CITY = { townsville: 'Townsville', brisbane: 'Brisbane', other: 'Other' };
  function telHref(p) { var d = String(p || '').replace(/[^\d+]/g, ''); return d; }
  function buyerWho(id) { var x = partnersList.filter(function (q) { return q.id === id; })[0]; return x ? x.name : (id === (session && session.user && session.user.id) ? 'Me' : 'Not given to anyone'); }
  function buyerAssignees(sel) { return '<option value="">Nobody yet</option>' + partnersList.filter(function (x) { return !x.archived && x.role !== 'off' && x.role !== 'va'; }).map(function (x) { return '<option value="' + x.id + '"' + (sel === x.id ? ' selected' : '') + '>' + esc(x.name) + (x.role === 'owner' ? ' (me)' : '') + '</option>'; }).join(''); }
  function defaultAssignee(city) { var n = city === 'townsville' ? 'Declan' : ''; var x = partnersList.filter(function (q) { return !q.archived && (n ? q.name === n : q.role === 'owner'); })[0]; return x ? x.id : ''; }
  async function loadBuyers() {
    var r = await sb.from('buyer_leads').select('*').order('created_at', { ascending: false }).limit(300);
    if (r.error) { buyersErr = r.error.message; } else { buyerRows = r.data || []; buyersErr = ''; buyersLoaded = true; }
  }
  function buyerForm(b) {
    var city = b ? b.city : 'townsville';
    return '<div class="card"><label>Name</label><input id="bn" autocomplete="off" value="' + esc(b ? b.name : '') + '">' +
      '<label>Phone number</label><input id="bp" type="tel" inputmode="tel" autocomplete="off" placeholder="04…" value="' + esc(b ? b.phone || '' : '') + '">' +
      '<label>What they want</label><input id="bw" autocomplete="off" placeholder="e.g. iPhone 13, or a 16 or 17 series" value="' + esc(b ? b.wants : '') + '">' +
      '<label>Where</label><select id="bc"><option value="townsville"' + (city === 'townsville' ? ' selected' : '') + '>Townsville</option><option value="brisbane"' + (city === 'brisbane' ? ' selected' : '') + '>Brisbane</option><option value="other"' + (city === 'other' ? ' selected' : '') + '>Other</option></select>' +
      '<label>Who texts them</label><select id="ba">' + buyerAssignees(b ? b.assigned_to : defaultAssignee(city)) + '</select>' +
      '<label>Note (optional)</label><input id="bt" autocomplete="off" placeholder="budget, colour, when they are free" value="' + esc(b ? b.note : '') + '"><div class="gap"></div>' +
      '<div class="row"><button id="bsave">' + (b ? 'Save changes' : 'Save buyer') + '</button><button class="secondary" id="bcancel">Cancel</button></div><div class="err" id="berr"></div></div>';
  }
  function buyerCard(b) {
    var closed = b.status === 'sold' || b.status === 'dead';
    var href = telHref(b.phone);
    var mine = !isOwner() || !b.assigned_to || b.assigned_to === (session && session.user && session.user.id); // a buyer given to a partner is that partner's to text
    var pill = b.status === 'texted' ? ['bought', 'Texted'] : b.status === 'sold' ? ['mint', 'Sold'] : b.status === 'dead' ? ['', 'Not interested'] : ['shipped', 'To text'];
    var o = '<div class="card" data-buyer="' + b.id + '"><div class="row between"><b style="overflow-wrap:anywhere">' + esc(b.name) + '</b><span class="pill ' + pill[0] + ' fixed">' + pill[1] + '</span></div>' +
      '<div style="margin-top:4px;overflow-wrap:anywhere">' + esc(b.wants || 'No preference given') + '</div>' +
      '<div class="muted" style="margin-top:2px">' + esc(BUYER_CITY[b.city] || b.city) + (isOwner() ? ' · ' + esc(buyerWho(b.assigned_to)) : '') + ' · added ' + esc(fmtDate(b.created_at)) + (b.texted_at ? ' · texted ' + esc(fmtDate(b.texted_at)) : '') + '</div>' +
      (b.note ? '<div class="muted" style="overflow-wrap:anywhere">' + esc(b.note) + '</div>' : '') +
      '<div style="margin-top:6px;font-weight:700;overflow-wrap:anywhere">' + (b.phone ? esc(b.phone) : '<span class="muted">No number yet' + (isOwner() ? ' (tap Edit to add it)' : ', ask Ethan') + '</span>') + '</div>';
    if (!closed) {
      o += (mine ? '<div class="row" style="margin-top:10px">' + (href ? '<a class="btnlink green" href="sms:' + href + '">Text</a><a class="btnlink" href="tel:' + href + '">Call</a>' : '') + '</div>' : '<div class="muted" style="margin-top:8px">' + (b.status === 'new' ? esc(buyerWho(b.assigned_to)) + ' will text them.' : esc(buyerWho(b.assigned_to)) + ' has texted them.') + '</div>') +
        '<div class="row" style="margin-top:8px">' + (mine && b.status === 'new' ? '<button class="secondary" data-bst="texted|' + b.id + '">✓ I texted them</button>' : '') + '<button class="secondary" data-bst="sold|' + b.id + '">Sold</button></div>' +
        '<div class="row" style="margin-top:8px"><button class="secondary" data-bst="dead|' + b.id + '">Not interested</button>' + (isOwner() ? '<button class="secondary" data-bedit="' + b.id + '">Edit</button>' : '') + '</div>';
    } else {
      o += '<div class="row" style="margin-top:10px"><button class="secondary" data-bst="new|' + b.id + '">Put back to “To text”</button>' + (isOwner() ? '<button class="secondary" data-bdel="' + b.id + '">Delete</button>' : '') + '</div>';
    }
    return o + '</div>';
  }
  VIEWS.buyers = function () {
    var rows = buyerRows, open = rows.filter(function (b) { return b.status === 'new'; }), waiting = rows.filter(function (b) { return b.status === 'texted'; }), done = rows.filter(function (b) { return b.status === 'sold' || b.status === 'dead'; });
    var editing = buyerEdit ? rows.filter(function (b) { return b.id === buyerEdit; })[0] : null;
    shell('<h1>Buyers</h1><div class="muted" style="margin-bottom:10px">' + (isOwner() ? 'People who asked if you sell phones. Save their number and what they want, and give them to the person who will text them.' : 'People Ethan has passed to you. Text them about the phone they want.') + '</div>' +
      (isOwner() ? (buyerAdd ? '<h2>New buyer</h2>' + buyerForm(null) : (editing ? '<h2>Edit buyer</h2>' + buyerForm(editing) : '<button id="badd">＋ Add a buyer</button><div class="gap"></div>')) : '') +
      (buyersErr ? '<div class="err">Couldn’t load: ' + esc(buyersErr) + '</div>' : '') +
      (!buyersLoaded && !buyersErr ? '<span class="skel"></span><span class="skel"></span><span class="skel s2"></span>' : '') +
      (buyersLoaded ? '<h2>To text (' + open.length + ')</h2>' + (open.length ? open.map(buyerCard).join('') : '<div class="empty">Nobody waiting.</div>') +
        (waiting.length ? '<h2>Texted, waiting (' + waiting.length + ')</h2>' + waiting.map(buyerCard).join('') : '') +
        (done.length ? '<h2><button class="link" id="bdone">' + (buyerDoneOpen ? '▾' : '▸') + ' Finished (' + done.length + ')</button></h2>' + (buyerDoneOpen ? done.map(buyerCard).join('') : '') : '') : ''));
    var back = function () { buyerAdd = false; buyerEdit = ''; go('buyers', undefined, true); };
    if ($('badd')) $('badd').onclick = function () { buyerAdd = true; go('buyers', undefined, true); window.scrollTo(0, 0); };
    if ($('bcancel')) $('bcancel').onclick = back;
    if ($('bc')) $('bc').onchange = function () { if (buyerAdd) { var d = defaultAssignee($('bc').value); if (d) $('ba').value = d; } };
    if ($('bdone')) $('bdone').onclick = function () { buyerDoneOpen = !buyerDoneOpen; go('buyers', undefined, true); };
    if ($('bsave')) $('bsave').onclick = async function () {
      var name = $('bn').value.trim(), err = $('berr');
      if (!name) { err.textContent = 'Put their name in first.'; return; }
      if (!navigator.onLine) { err.textContent = 'You need signal to do that.'; return; }
      var row = { name: name, phone: $('bp').value.trim() || null, wants: $('bw').value.trim(), city: $('bc').value, assigned_to: $('ba').value || null, note: $('bt').value.trim() };
      var btn = $('bsave'); btn.disabled = true;
      var r = editing ? await sb.from('buyer_leads').update(row).eq('id', editing.id).select('id') : await sb.from('buyer_leads').insert(row).select('id');
      if (r.error || !(r.data || []).length) { err.textContent = 'Couldn’t save: ' + (r.error ? r.error.message : 'not allowed'); btn.disabled = false; return; }
      // a new buyer given to a partner = a push to that partner ("Boss said" is the standing rule for partner alerts)
      var gaveNew = row.assigned_to && row.assigned_to !== (session && session.user && session.user.id) && (!editing || editing.assigned_to !== row.assigned_to);
      // also tell them when a number is added or changed on a buyer already given to them (the number is what they need to text)
      var gaveNum = !gaveNew && editing && row.assigned_to && row.assigned_to !== (session && session.user && session.user.id) && row.phone && row.phone !== (editing.phone || '');
      if (gaveNew || gaveNum) { try { await sb.from('owner_reminders').insert({ remind_at: new Date().toISOString(), title: gaveNew ? 'Ethan: new buyer ' + row.name : 'Ethan: number added for ' + row.name, body: (row.wants ? row.name + ' wants ' + row.wants + '. ' : '') + (row.phone ? '' : 'Number to follow. ') + 'Open Buyers on the app to text them.', to_partner: row.assigned_to, url: './' }); } catch (e) { /* the buyer is saved either way */ } }
      buyerAdd = false; buyerEdit = ''; await loadBuyers(); toast(gaveNew || gaveNum ? 'Saved ✓ ' + buyerWho(row.assigned_to) + ' has been told' : 'Saved ✓'); go('buyers', undefined, true);
    };
    all('[data-bst]').forEach(function (b) {
      b.onclick = async function () {
        var x = b.getAttribute('data-bst').split('|'), st = x[0], id = x[1], now = new Date().toISOString();
        if (!navigator.onLine) { toast('You need signal to do that.'); return; }
        var patch = { status: st }; if (st === 'texted') patch.texted_at = now; if (st === 'sold' || st === 'dead') patch.closed_at = now; if (st === 'new') { patch.closed_at = null; }
        b.disabled = true;
        var r = await sb.from('buyer_leads').update(patch).eq('id', id).select('id');
        if (r.error || !(r.data || []).length) { toast('Couldn’t save: ' + (r.error ? r.error.message : 'not allowed')); b.disabled = false; return; }
        await loadBuyers(); toast(st === 'texted' ? 'Marked as texted ✓' : st === 'sold' ? 'Sold' : st === 'dead' ? 'Marked not interested' : 'Back to “To text”'); go('buyers', undefined, true);
      };
    });
    all('[data-bedit]').forEach(function (b) { b.onclick = function () { buyerEdit = b.getAttribute('data-bedit'); go('buyers', undefined, true); window.scrollTo(0, 0); }; });
    all('[data-bdel]').forEach(function (b) { b.onclick = async function () { if (!confirm('Delete this buyer for good?')) return; var r = await sb.from('buyer_leads').delete().eq('id', b.getAttribute('data-bdel')); if (r.error) { toast('Couldn’t delete: ' + r.error.message); return; } await loadBuyers(); go('buyers', undefined, true); }; });
    if (!buyersLoaded || !buyerRows.length) loadBuyers().then(function () { if (current === 'buyers' && !typingNow()) go('buyers', undefined, true); });
  };
  // a small card on Today (Ethan) and Home (partners): how many buyers are waiting for a text
  function buyersCardHtml() { return '<div id="buyerscard"></div>'; }
  async function fillBuyersCard() {
    var el = $('buyerscard'); if (!el || !sb || !session) return;
    var r = await sb.from('buyer_leads').select('id,status,assigned_to').in('status', ['new', 'texted']).limit(200);
    el = $('buyerscard'); if (!el || r.error) return;
    var rows = r.data || [], n = rows.filter(function (b) { return b.status === 'new'; }).length;
    if (!isOwner() && !rows.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="card tap" id="buyersgo"><div class="row between"><b>Buyers</b>' + (n ? '<span class="pill shipped fixed">' + n + ' to text</span>' : '<span class="muted fixed">' + (rows.length ? rows.length + ' waiting' : 'none waiting') + '</span>') + '</div></div>';
    $('buyersgo').onclick = function () { go('buyers'); };
  }

  VIEWS.oship = function () {
    var batches = allBatches();
    shell('<h1>Shipments</h1><div id="pushcard"></div>' + shipFromCard() + (batches.length ? batches.map(function (b) {
      var st = batchStage(b), ph = batchPhones(b.id), t = STAGE_TEXT[st], pay = paymentFor(b.id), total = ph.reduce(function (a, p) { return a + (p.price_paid_cents || 0); }, 0);
      var action = st === 'waiting' ? '<label>Tracking number from your label</label><input data-trk="' + b.id + '" autocapitalize="characters" autocomplete="off" placeholder="e.g. 34ABC123456"><div class="gap"></div><button data-label="' + b.id + '">Label sent to ' + esc(pn()) + '</button>'
        : st !== 'received' ? '<div class="muted" style="margin-top:6px">' + (b.tracking_number ? 'Tracking ' + esc(b.tracking_number) : 'No tracking number') + (st === 'posted' ? ' · sent ' + fmtDate(b.posted_at) : ' · waiting for ' + esc(pn()) + ' to post') + '</div><div class="gap"></div><button data-recv="' + b.id + '">Mark received</button>'
        : '<div class="muted" style="margin-top:6px">Tracking ' + esc(b.tracking_number || '') + ' · received ' + fmtDate(b.received_at) + '</div>';
      return '<div class="card"><div class="row between"><b>' + ph.length + ' phones · ' + money(total) + ' paid by ' + esc(pn()) + '</b><span class="pill ' + t[0] + ' fixed">' + t[1] + '</span></div>' +
        '<div class="muted" style="margin:6px 0">' + ph.map(function (p) { return esc(p.model) + (p.storage_gb ? ' ' + storageText(p.storage_gb) : ''); }).join(' · ') + '</div>' + action +
        '<label style="margin-top:14px">What you’ve paid ' + esc(pn()) + ' for this lot ($)</label><input type="number" inputmode="decimal" data-parr="' + b.id + '" value="' + (((pay.paid_on_ship_cents || 0) + (pay.paid_on_arrival_cents || 0)) / 100 || '') + '"><div class="muted" style="margin-top:4px">Owed for this lot: ' + money(total + withPickupFees(ph).reduce(function (t, p) { return t + (p.pickup_fee_cents != null ? p.pickup_fee_cents : ownerSettings().flat_cents); }, 0)) + ' (what ' + esc(pn()) + ' paid plus the fee per phone)</div><div class="gap"></div><button class="secondary" data-savepay="' + b.id + '">Save payments</button><div class="err" data-err="' + b.id + '"></div></div>';
    }).join('') : '<div class="empty">No shipments yet. When ' + esc(pn()) + ' asks for a label it shows up here.</div>'));
    function fail(id, msg) { var e = document.querySelector('[data-err="' + id + '"]'); if (e) e.textContent = msg; }
    if ($('copyship')) $('copyship').onclick = function () { copyText(shipFromText(viewingPartner())); this.textContent = 'Copied ✓'; };
    all('[data-label]').forEach(function (btn) {
      btn.onclick = async function () {
        var id = btn.getAttribute('data-label'), trk = document.querySelector('[data-trk="' + id + '"]').value.trim();
        if (!trk) { fail(id, 'Enter the tracking number first.'); return; }
        if (!navigator.onLine) { fail(id, 'You need signal to do that.'); return; }
        btn.disabled = true;
        var r = await sb.from('partner_batches').update({ tracking_number: trk, label_sent_at: new Date().toISOString() }).eq('id', id).select('id');
        if (r.error || !(r.data || []).length) { fail(id, 'Couldn’t save: ' + (r.error ? r.error.message : 'not allowed')); btn.disabled = false; return; }
        await refreshPhones(); go('oship', undefined, true);
      };
    });
    all('[data-recv]').forEach(function (btn) {
      btn.onclick = async function () {
        var id = btn.getAttribute('data-recv');
        if (!confirm('Mark this shipment as received?')) return;
        if (!navigator.onLine) { fail(id, 'You need signal to do that.'); return; }
        btn.disabled = true;
        var r2 = await sb.from('partner_phones').update({ status: 'received' }).eq('batch_id', id);
        if (r2.error) { fail(id, 'Couldn’t save: ' + r2.error.message); btn.disabled = false; return; }
        var r = await sb.from('partner_batches').update({ received_at: new Date().toISOString() }).eq('id', id).select('id');
        if (r.error) { fail(id, 'Couldn’t save: ' + r.error.message); btn.disabled = false; return; }
        await refreshPhones(); go('oship', undefined, true);
      };
    });
    all('[data-savepay]').forEach(function (btn) {
      btn.onclick = async function () {
        var id = btn.getAttribute('data-savepay'), c = dollarsToCents(document.querySelector('[data-parr="' + id + '"]').value), now = new Date().toISOString();
        if (!navigator.onLine) { fail(id, 'You need signal to do that.'); return; }
        var row = { batch_id: id, paid_on_ship_cents: null, paid_on_ship_at: null, paid_on_arrival_cents: c, paid_on_arrival_at: c === null ? null : now };
        var r = await sb.from('batch_payments').upsert(row, { onConflict: 'batch_id' });
        if (r.error) { fail(id, 'Couldn’t save: ' + r.error.message); return; }
        fail(id, ''); btn.textContent = 'Saved ✓'; await refreshPhones();
        renderPushCard();
  };
    });
  };

  // ---------- statement (Ethan only) ----------
  var stmtK = null;
  // phones Declan collected from a seller's place carry that booking's pickup fee ($40 or $50)
  function withPickupFees(list) {
    return list.map(function (p) { var m = p.meetup_id ? meetups.filter(function (x) { return x.id === p.meetup_id; })[0] : null; return m && m.pickup && m.pickup_fee_cents != null ? Object.assign({}, p, { pickup_fee_cents: m.pickup_fee_cents }) : p; });
  }
  function ownerSettings() { var s = ownerData.settings || {}; return { flat_cents: +s.damaged_flat_cents || 0, pct: +s.damaged_pct || 0, cap_cents: s.damaged_cap_cents ? +s.damaged_cap_cents : null, bonus_after: +s.damaged_bonus_after || 0, bonus_cents: +s.damaged_bonus_cents || 0 }; }
  function valuationMap() { var m = {}; (ownerData.valuations || []).forEach(function (v) { m[v.phone_id] = v; }); return m; }
  function buildStatement(k) {
    var settled = {}; mintSettled.forEach(function (x) { settled[x.phone_id] = x; });
    return S.statement(k, { payOnArrival: !!(viewingPartner() || {}).pay_on_arrival, settled: settled, phones: withPickupFees(allPhones()), batches: allBatches(), payments: payments, valuations: valuationMap(), ff: ownerData.ff, deds: catalogue.deds, bands: ownerData.bands, settings: ownerSettings() });
  }
  function fmtPeriod(p) { return 'Week to ' + new Date(p.date + 10 * 3600000).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function priceInput(kind, phoneId, current) { return '<div class="row" style="margin-top:6px"><input type="number" inputmode="decimal" data-val="' + kind + '" data-ph="' + phoneId + '" placeholder="' + (kind === 'expected' ? 'Expected sale $' : 'Price-sheet value $') + '" value="' + (current != null ? current / 100 : '') + '"><button class="secondary small fixed" data-saveval="' + phoneId + '" data-kind="' + kind + '">Save</button></div>'; }
  // The email to the partner about a posted parcel, laid out the way Ethan likes it.
  function parcelEmail(st, x) {
    var n = 0, name = function (p) { return p.model.replace(/^iPhone /, '') + (p.storage_gb ? ' ' + storageText(p.storage_gb).replace(' ', '') : '') + (p.colour ? ' ' + String(p.colour).trim().toLowerCase() : ''); };
    var L = ['Hi ' + pn().split(' ')[0] + ',', '', 'Here is every phone for this shipment and what I owe you. ' + (x.oneAmount ? 'We settle each shipment in one payment when it arrives.' : 'We settle each shipment: half when you post it, half when it arrives.'), '', 'DAMAGED, coming to me (what you paid + fee)'];
    x.lines.forEach(function (l) { L.push(++n + '. ' + name(l.phone) + ': ' + money(l.phone.price_paid_cents) + ' + ' + money(l.fee) + (l.pickup ? ' pickup fee' : '') + ' = ' + money(l.phone.price_paid_cents + l.fee)); });
    L.push('Total: ' + money(x.owed));
    if (x.takenOff) {
      L.push('', 'MINT, you are selling');
      st.mint.forEach(function (l) { L.push(++n + '. ' + name(l.phone) + ': paid ' + money(l.phone.price_paid_cents) + ', should sell for ' + money(l.sheet) + ', commission ' + money(l.fee)); });
      L.push('Total commission: ' + money(x.takenOff));
    }
    if (x.oneAmount) L.push('', 'WHAT I OWE YOU', money(x.owed) + ' in one payment when they arrive and check out', '', 'Ethan');
    else L.push('', 'WHAT I OWE YOU', x.takenOff ? money(x.owed) + ' - ' + money(x.takenOff) + ' = ' + money(x.owed - x.takenOff) : money(x.owed), money(x.half) + ' now that you have posted them', money(Math.max(0, x.owed - x.takenOff - x.half)) + ' when they arrive and check out', '', 'Ethan');
    return L.join('\n');
  }
  function parcelMailto(st, x) {
    var v = viewingPartner(), to = v && ownerData.settings ? ownerData.settings['email_' + v.id] || '' : '';
    return 'mailto:' + encodeURIComponent(to).replace('%40', '@') + '?subject=' + encodeURIComponent('What I owe you for this shipment') + '&body=' + encodeURIComponent(parcelEmail(st, x).replace(/\n/g, '\r\n'));
  }
  function statementText(st) {
    var L = [fmtPeriod(st.period), ''];
    (st.posted || []).forEach(function (x) { L.push('Parcel posted (' + x.count + ' phones): ' + money(x.owed) + (x.takenOff ? ' less commission ' + money(x.takenOff) : '') + (x.oneAmount ? ', paid in one amount when it arrives' : ', half now ' + money(x.half)) + (x.paid ? ', paid ' + money(x.paid) : '')); });
    st.damaged.forEach(function (d) { L.push('Damaged shipment (' + d.lines.length + ' phones): reimburse ' + money(d.reimburse) + ' + fees ' + money(d.fees) + ' = ' + money(d.owed) + ', paid ' + money(d.paid) + ', still owed ' + money(d.remaining)); });
    if (st.mint.length) L.push('Mint commission owed by ' + pn() + ': ' + money(st.declanOwes) + ' (' + st.mint.length + ' phones)');
    L.push('', st.net > 0 ? 'Net: Ethan pays ' + pn() + ' ' + money(st.net) : st.net < 0 ? 'Net: ' + pn() + ' pays Ethan ' + money(-st.net) : 'Net: even');
    return L.join('\n');
  }
  // "Damaged phones bought this month: 31 of 35 before the fee steps up" (this calendar month, Brisbane time).
  function stepUpNote() {
    var os = ownerSettings(); if (!os.bonus_after) return '';
    var keyOf = function (ms) { var d = new Date(ms + 10 * 3600000); return d.getUTCFullYear() + '-' + d.getUTCMonth(); };
    var nameOf = function (ms) { return new Date(ms + 10 * 3600000).toLocaleDateString('en-AU', { month: 'long', timeZone: 'UTC' }); };
    var now = Date.now(), d = new Date(now + 10 * 3600000), prev = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 10 * 3600000 - 1;
    var count = function (ms) { return allPhones().filter(function (p) { return p.type === 'damaged' && keyOf(new Date(p.bought_at).getTime()) === keyOf(ms); }).length; };
    var n = count(now);
    return '<div class="tip">Damaged phones bought in ' + nameOf(now) + ': <b>' + n + '</b>. In ' + nameOf(prev) + ': <b>' + count(prev) + '</b>.<div class="muted" style="margin-top:4px">' + (n > os.bonus_after ? 'Past ' + os.bonus_after + ' this month, so each one now pays ' + money(os.bonus_cents) + '.' : (os.bonus_after - n) + ' more in ' + nameOf(now) + ' until the fee goes up to ' + money(os.bonus_cents) + '.') + '</div></div>';
  }
  function paidMintHtml(st) {
    if (!st.paidMint.length) return '';
    var total = st.paidMint.reduce(function (a, l) { return a + l.fee; }, 0);
    return '<details class="card" style="margin-top:10px"><summary><b>Already paid · ' + st.paidMint.length + ' mint phones · ' + money(total) + '</b></summary>' + st.paidMint.map(function (l) {
      return '<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>' + esc(l.phone.model) + (l.phone.storage_gb ? ' ' + storageText(l.phone.storage_gb) : '') + '<span class="muted"> · bought ' + fmtDate(l.phone.bought_at) + '</span></span><b class="fixed">' + money(l.fee) + ' ✓</b></div>';
    }).join('') + '</details>';
  }

  // ---------- Ethan: funded partner (Aston) — Ethan's cash, every phone is Ethan's, flat fee per phone ----------
  var FUND_KIND = { sent: 'Sent to ' , returned: 'Sent back by ', fee_paid: 'Fees paid to ' };
  function fundsFor(pt) {
    var rows = funds.filter(function (f) { return f.partner_id === pt.id; }), phones = serverPhones.filter(function (x) { return x.partner_id === pt.id; });
    var sum = function (k) { return rows.filter(function (f) { return f.kind === k; }).reduce(function (a, f) { return a + f.cents; }, 0); };
    var spent = phones.reduce(function (a, x) { return a + (x.price_paid_cents || 0); }, 0), fee = pt.funded_fee_cents || 3000;
    var sent = sum('sent'), back = sum('returned'), feePaid = sum('fee_paid'), earned = phones.length * fee;
    return { rows: rows, phones: phones, fee: fee, sent: sent, back: back, feePaid: feePaid, spent: spent, earned: earned, holding: sent - spent - back, owed: earned - feePaid };
  }
  function fundedStatement(pt) {
    var f = fundsFor(pt), first = String(pt.name).split(' ')[0];
    var dmg = f.phones.filter(function (x) { return x.type === 'damaged'; }).length, mint = f.phones.length - dmg;
    var row = function (l, v, cls) { return '<div class="row between" style="padding:5px 0"><span>' + l + '</span><b class="' + (cls || '') + '" style="text-align:right">' + v + '</b></div>'; };
    shell('<h1>Statement</h1><div class="tip"><b>' + esc(first) + ' is funded by you.</b> Every phone he buys (mint or damaged) is yours and ships to you. He earns ' + money(f.fee) + ' for each phone. No commission, and you don’t pay back the price of the phone because it was your cash.</div>' +
      '<div class="card" style="text-align:center"><div class="muted">You owe ' + esc(first) + ' in fees</div><div class="big" style="color:' + (f.owed > 0 ? '#8ff0ab' : 'inherit') + '">' + money(f.owed) + '</div></div>' +
      '<div class="card"><b>Your cash</b>' + row('Sent to ' + esc(first), money(f.sent)) + row('Spent on ' + f.phones.length + ' phones (' + dmg + ' damaged, ' + mint + ' mint)', '−' + money(f.spent)) + (f.back ? row('Sent back to you or kept as fees', '−' + money(f.back)) : '') +
        '<div style="border-top:1px solid var(--line);margin-top:6px"></div>' + row(esc(first) + ' should be holding', money(f.holding), f.holding < 0 ? 'err' : 'ok') + (f.holding < 0 ? '<div class="muted">He has spent more than you sent. Send him more or check the prices.</div>' : '') + '</div>' +
      '<div class="card"><b>Fees</b>' + row(f.phones.length + ' phones × ' + money(f.fee), money(f.earned)) + row('Already paid', '−' + money(f.feePaid)) + '<div style="border-top:1px solid var(--line);margin-top:6px"></div>' + row('You owe him', money(f.owed)) +
        (f.owed > 0 ? '<div style="margin-top:8px"><button class="small secondary" id="ftook">He took the ' + money(f.owed) + ' from the cash</button> <button class="small secondary" id="fpaid">I paid him ' + money(f.owed) + '</button></div>' : '') + '</div>' +
      '<h2>Record money</h2><div class="card"><label>What happened</label><select id="fkind"><option value="sent">I sent ' + esc(first) + ' money</option><option value="returned">' + esc(first) + ' sent money back to me</option><option value="fee_paid">I paid ' + esc(first) + ' his fees</option></select>' +
        '<label>Amount ($)</label><input id="famt" type="number" inputmode="decimal"><label>Note (optional)</label><input id="fnote" autocomplete="off"><div class="err" id="ferr"></div><div class="gap"></div><button id="fsave">Save</button></div>' +
      '<h2>Money history</h2>' + (f.rows.length ? f.rows.slice().reverse().map(function (x) { return '<div class="card"><div class="row between"><b>' + esc(FUND_KIND[x.kind] || x.kind) + (x.kind === 'returned' ? 'you' : esc(first)) + '</b><b class="fixed">' + money(x.cents) + '</b></div><div class="muted">' + esc(fmtDate(x.at)) + (x.note ? ' · ' + esc(x.note) : '') + '</div></div>'; }).join('') : '<div class="empty">Nothing recorded yet.</div>') +
      '<h2>Phones (' + f.phones.length + ')</h2>' + (f.phones.length ? f.phones.slice().sort(function (a, b) { return new Date(b.bought_at) - new Date(a.bought_at); }).map(function (x) { return '<div class="card"><div class="row between"><b>' + esc(phoneName(x)) + '</b><span class="fixed">' + money(x.price_paid_cents) + '</span></div><div class="muted">' + fmtDate(x.bought_at) + ' · ' + esc(x.type) + ' · ' + esc((statusLabel(x) || [])[1] || x.status) + '</div></div>'; }).join('') : '<div class="empty">None yet.</div>'));
    var add = async function (kind, cents, note) {
      var r = await sb.from('partner_funds').insert({ partner_id: pt.id, kind: kind, cents: cents, note: note || null });
      if (r.error) { var e = $('ferr'); if (e) e.textContent = 'Could not save. Check your signal and try again.'; return false; }
      var fd = await sb.from('partner_funds').select('*').order('at', { ascending: true }); if (fd && !fd.error) { funds = fd.data; save('funds', funds); }
      return true;
    };
    $('fsave').onclick = async function () {
      var c = dollarsToCents($('famt').value); if (!c || c <= 0) { $('ferr').textContent = 'Type an amount, like 500.'; return; }
      if (await add($('fkind').value, c, $('fnote').value.trim())) go('ostatement', undefined, true);
    };
    if ($('ftook')) $('ftook').onclick = async function () { if (await add('fee_paid', f.owed, 'Fees taken from the cash he holds') && await add('returned', f.owed, 'Kept as his fees')) go('ostatement', undefined, true); };
    if ($('fpaid')) $('fpaid').onclick = async function () { if (await add('fee_paid', f.owed, 'Paid by transfer')) go('ostatement', undefined, true); };
  }
  VIEWS.ostatement = function () {
    var fvp = viewingPartner(); if (fvp && fvp.funded) return fundedStatement(fvp);
    if (stmtK === null) stmtK = S.currentPeriodIndex(Date.now());
    var st = buildStatement(stmtK), noData = !(ownerData.ff && ownerData.ff.length);
    var netHtml = st.net > 0 ? '<div class="big" style="color:#8ff0ab">You pay ' + esc(pn()) + ' ' + money(st.net) + '</div>' : st.net < 0 ? '<div class="big" style="color:#ffd27a">' + esc(pn()) + ' pays you ' + money(-st.net) + '</div>' : '<div class="big">Even</div>';
    shell('<h1>Statement</h1><div class="row between" style="margin-bottom:12px"><button class="secondary small fixed" id="prevk">‹</button><b style="text-align:center">' + fmtPeriod(st.period) + '</b><button class="secondary small fixed" id="nextk">›</button></div>' +
      (noData ? '<div class="tip">The price table hasn’t loaded yet. Open this once with signal.</div>' : '') + stepUpNote() +
      '<div class="card" style="text-align:center"><div class="muted">Still to settle</div>' + netHtml + (st.missing ? '<div style="color:var(--amber);margin-top:6px">⚠ ' + st.missing + (st.missing === 1 ? ' phone needs' : ' phones need') + ' a price from you, see below</div>' : '') + '</div>' +
      (st.posted.length ? '<h2>' + (st.posted[0].oneAmount ? 'Parcel posted · you pay when it arrives' : 'Parcel posted · pay half now') + '</h2>' + st.posted.map(function (x) {
        return '<div class="card"><b>' + x.count + (x.count === 1 ? ' phone' : ' phones') + '</b><div class="row between" style="margin-top:8px"><span>Cost plus fees</span><b class="fixed">' + money(x.owed) + '</b></div>' + (x.takenOff ? '<div class="row between"><span>Less commission</span><b class="fixed">−' + money(x.takenOff) + '</b></div>' : '') +
          (x.oneAmount ? '<div class="muted" style="margin-top:6px">' + esc(pn().split(' ')[0]) + ' is paid in one amount when this arrives. Nothing is due yet.</div>' : '<div class="row between"><b>First half</b><b class="fixed">' + money(x.half) + '</b></div><div class="muted" style="margin-top:6px">' + (x.due ? 'The other half is due when it arrives.' : 'First half paid ✓ The rest is due when it arrives.') + '</div>') + '<a class="btnlink" style="margin-top:10px" href="' + parcelMailto(st, x) + '">Email ' + esc(pn().split(' ')[0]) + ' the breakdown</a></div>';
      }).join('') : '') +
      '<h2>You owe ' + esc(pn()) + ' · damaged phones</h2>' + (st.damaged.length ? st.damaged.map(function (d) {
        return '<div class="card"><div class="row between"><b>' + d.lines.length + ' phones</b><span class="muted fixed">received ' + fmtDate(d.batch.received_at) + '</span></div>' + d.lines.map(function (l) {
          var ph = l.phone;
          return '<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row between"><span>' + esc(ph.model) + (ph.storage_gb ? ' ' + storageText(ph.storage_gb) : '') + '</span><b class="fixed">fee ' + money(l.fee) + '</b></div>' +
            '<div class="muted">Paid ' + money(ph.price_paid_cents) + (l.ordinal ? ' · #' + l.ordinal + ' damaged phone that month' : '') + (ownerSettings().pct ? ' · expected sale ' + (l.expected === null ? '<span style="color:var(--amber)">needs a price</span>' : money(l.expected) + (l.manual ? ' (you set it)' : '')) + (l.profit === null ? '' : ' · profit ' + money(l.profit)) : '') + '</div>' +
            (ownerSettings().pct && (l.needsPrice || l.manual) ? priceInput('expected', ph.id, l.manual ? l.expected : null) : '') + '</div>';
        }).join('') +
          '<div class="row between" style="margin-top:10px"><span>Reimburse what he paid</span><b class="fixed">' + money(d.reimburse) + '</b></div><div class="row between"><span>Fees</span><b class="fixed">' + money(d.fees) + '</b></div>' +
          '<div class="row between"><span>Already paid</span><b class="fixed">−' + money(d.paid) + '</b></div><div class="row between"><b>Still to pay</b><b class="fixed">' + money(d.remaining) + '</b></div></div>';
      }).join('') : '<div class="empty">Nothing to pay for damaged phones.</div>') +
      '<h2>' + esc(pn()) + ' owes you · mint phones</h2>' + (st.mint.length ? '<div class="card">' + st.mint.map(function (l) {
        var ph = l.phone;
        return '<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row between"><span>' + esc(ph.model) + (ph.storage_gb ? ' ' + storageText(ph.storage_gb) : '') + '</span><b class="fixed">' + (l.fee === null ? '—' : money(l.fee)) + '</b></div>' +
          '<div class="muted">Paid ' + money(ph.price_paid_cents) + ' · price sheet ' + (l.sheet === null ? '<span style="color:var(--amber)">needs a price</span>' : money(l.sheet)) + (l.spread === null ? '' : ' · spread ' + money(l.spread)) + '</div>' +
          (l.needsPrice || (valuationMap()[ph.id] || {}).sheet_price_cents != null ? priceInput('sheet', ph.id, (valuationMap()[ph.id] || {}).sheet_price_cents) : '') + '</div>';
      }).join('') + '<div class="row between" style="margin-top:10px"><b>Commission owed</b><b class="fixed">' + money(st.declanOwes) + '</b></div></div>' : '<div class="empty">No commission waiting.</div>') + paidMintHtml(st) +
      (st.posted.length && !st.ethanOwes ? (st.net && !st.posted[0].oneAmount ? '<div class="gap"></div><button id="payhalf">✓ I’ve paid the first half</button><div class="err" id="halferr"></div>' : '') :
      st.net || st.declanOwes || st.ethanOwes ? '<div class="gap"></div><button id="settle">✓ Done, we’ve settled this up</button><div class="muted" style="margin-top:4px">Tap after the money has been sent. It marks everything above as paid.</div><div class="err" id="settleerr"></div>' : '') +
      '<div class="gap"></div><button id="copy" class="secondary">Copy statement</button><div class="gap"></div><button class="secondary" id="rates">Change rates</button>');
    $('prevk').onclick = function () { stmtK--; go('ostatement', undefined, true); };
    $('nextk').onclick = function () { stmtK++; go('ostatement', undefined, true); };
    $('copy').onclick = function () { var t = statementText(st); if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { $('copy').textContent = 'Copied ✓'; }); else prompt('Copy this:', t); };
    $('rates').onclick = function () { go('orates'); };
    if ($('settle')) $('settle').onclick = async function () {
      if (st.mint.some(function (l) { return l.fee === null; })) { $('settleerr').textContent = 'A mint phone still needs a price first (see above).'; return; }
      if (!navigator.onLine) { $('settleerr').textContent = 'You need signal to do that.'; return; }
      if (!confirm((st.net > 0 ? 'Have you paid ' + pn() + ' ' + money(st.net) + '?' : st.net < 0 ? 'Has ' + pn() + ' paid you ' + money(-st.net) + '?' : 'Mark it all as settled?'))) return;
      this.disabled = true;
      var now = new Date().toISOString(), err = null;
      var pays = st.damaged.filter(function (d) { return d.remaining; }).map(function (d) { var old = paymentFor(d.batch.id); return { batch_id: d.batch.id, paid_on_ship_cents: old.paid_on_ship_cents == null ? null : old.paid_on_ship_cents, paid_on_ship_at: old.paid_on_ship_at || null, paid_on_arrival_cents: (old.paid_on_arrival_cents || 0) + d.remaining, paid_on_arrival_at: now }; });
      pays = pays.concat(halfRows(now));
      if (pays.length) err = (await sb.from('batch_payments').upsert(pays, { onConflict: 'batch_id' })).error;
      if (!err && st.mint.length) err = (await sb.from('mint_settled').upsert(st.mint.map(function (l) { return { phone_id: l.phone.id, fee_cents: l.fee, settled_at: now }; }), { onConflict: 'phone_id' })).error;
      if (err) { $('settleerr').textContent = 'Couldn’t save: ' + err.message; this.disabled = false; return; }
      await refreshPhones(); go('ostatement', undefined, true);
    };
    function halfRows(now) { return st.posted.filter(function (x) { return x.due; }).map(function (x) { var old = paymentFor(x.batch.id); return { batch_id: x.batch.id, paid_on_ship_cents: (old.paid_on_ship_cents || 0) + x.due, paid_on_ship_at: now, paid_on_arrival_cents: old.paid_on_arrival_cents == null ? null : old.paid_on_arrival_cents, paid_on_arrival_at: old.paid_on_arrival_at || null }; }); }
    if ($('payhalf')) $('payhalf').onclick = async function () {
      if (!navigator.onLine) { $('halferr').textContent = 'You need signal to do that.'; return; }
      if (!confirm('Have you paid ' + pn() + ' ' + money(st.net) + '?')) return;
      this.disabled = true;
      var r = await sb.from('batch_payments').upsert(halfRows(new Date().toISOString()), { onConflict: 'batch_id' });
      if (r.error) { $('halferr').textContent = 'Couldn’t save: ' + r.error.message; this.disabled = false; return; }
      await refreshPhones(); go('ostatement', undefined, true);
    };
    all('[data-saveval]').forEach(function (b) {
      b.onclick = async function () {
        var id = b.getAttribute('data-saveval'), kind = b.getAttribute('data-kind'), inp = document.querySelector('[data-val="' + kind + '"][data-ph="' + id + '"]'), cents = dollarsToCents(inp.value);
        if (!navigator.onLine) { alert('You need signal to do that.'); return; }
        var row = { phone_id: id, updated_at: new Date().toISOString() }, old = valuationMap()[id] || {};
        row.expected_sale_cents = kind === 'expected' ? cents : (old.expected_sale_cents == null ? null : old.expected_sale_cents);
        row.sheet_price_cents = kind === 'sheet' ? cents : (old.sheet_price_cents == null ? null : old.sheet_price_cents);
        var r = await sb.from('phone_valuations').upsert(row, { onConflict: 'phone_id' });
        if (r.error) { alert('Couldn’t save: ' + r.error.message); return; }
        await refreshPhones(); go('ostatement', undefined, true);
      };
    });
  };
  VIEWS.orates = function () {
    var os = ownerSettings(), bands = (ownerData.bands || []).slice().sort(function (a, b) { return a.band_no - b.band_no; });
    shell('<h1>Rates</h1><div class="card"><b>Damaged phones: fee to Declan</b><div class="muted">You pay back what he paid, plus a fee for each phone.</div><label>Fee per phone ($)</label><input id="rflat" type="number" inputmode="decimal" value="' + os.flat_cents / 100 + '">' +
      '<div class="row"><div><label>After this many damaged phones in a month</label><input id="rafter" type="number" inputmode="numeric" value="' + (os.bonus_after || '') + '" placeholder="e.g. 35"></div><div><label>…the rest of the month pays ($)</label><input id="rbonus" type="number" inputmode="decimal" value="' + (os.bonus_cents ? os.bonus_cents / 100 : '') + '" placeholder="e.g. 35"></div></div><div class="hint">Leave both empty for one flat fee all month.</div></div>' +
      '<div class="card"><b>Mint phones: commission by spread</b><div class="muted">Spread = price-sheet value minus what Declan paid.</div>' + bands.map(function (b) {
        return '<div class="row" style="margin-top:10px"><div>' + (b.min_spread_cents == null ? '<label>Under the next band</label><input disabled value="from $0 (or less)">' : '<label>Spread from ($)</label><input type="number" inputmode="decimal" data-bmin="' + b.band_no + '" value="' + b.min_spread_cents / 100 + '">') + '</div><div><label>Commission ($)</label><input type="number" inputmode="decimal" data-bfee="' + b.band_no + '" value="' + b.fee_cents / 100 + '"></div></div>';
      }).join('') + '</div><div class="err" id="err"></div><button id="save">Save rates</button><div class="gap"></div><button class="secondary" id="back">Back</button>');
    $('back').onclick = function () { go('ostatement'); };
    $('save').onclick = async function () {
      if (!navigator.onLine) { $('err').textContent = 'You need signal to do that.'; return; }
      var flat = dollarsToCents($('rflat').value);
      if (flat === null) { $('err').textContent = 'Enter the flat fee.'; return; }
      var after = $('rafter').value === '' ? 0 : parseInt($('rafter').value, 10), bonus = $('rbonus').value === '' ? 0 : dollarsToCents($('rbonus').value);
      if (isNaN(after) || bonus === null) { $('err').textContent = 'Check the step-up numbers.'; return; }
      var r = await sb.from('owner_settings').upsert([{ key: 'damaged_flat_cents', value: String(flat) }, { key: 'damaged_pct', value: '0' }, { key: 'damaged_bonus_after', value: String(after) }, { key: 'damaged_bonus_cents', value: String(bonus) }], { onConflict: 'key' });
      if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; return; }
      await sb.from('app_settings').upsert([{ key: 'fee_damaged_cents', value: String(flat) }, { key: 'fee_bonus_after', value: String(after) }, { key: 'fee_bonus_cents', value: String(bonus) }], { onConflict: 'key' }); // so partners see the same numbers
      var brows = bands.map(function (b) { var mi = document.querySelector('[data-bmin="' + b.band_no + '"]'), fe = document.querySelector('[data-bfee="' + b.band_no + '"]'); return { band_no: b.band_no, min_spread_cents: mi ? dollarsToCents(mi.value) : null, fee_cents: dollarsToCents(fe.value) }; });
      if (brows.some(function (b) { return b.fee_cents === null || (b.band_no !== 1 && b.min_spread_cents === null); })) { $('err').textContent = 'Fill in every band.'; return; }
      r = await sb.from('commission_bands').upsert(brows, { onConflict: 'band_no' });
      if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; return; }
      await refreshPhones(); go('ostatement');
    };
  };


  // ---------- live deals: a new listing appears in the open app the second it is stored, even if the phone buzz is late ----------
  var dealsChan = null;
  function startDealsLive() {
    if (!sb || !sb.channel || !isOwner() || dealsChan) return;
    try {
      dealsChan = sb.channel('deals-live').on('postgres_changes', { event: '*', schema: 'public', table: 'deals' }, function (p) {
        var d = p && p.new; if (!d || !d.listing_id) return;
        var i = -1; deals.forEach(function (x, k) { if (x.listing_id === d.listing_id) i = k; });
        var fresh = i < 0;
        if (fresh) deals.unshift(d); else deals[i] = Object.assign({}, deals[i], d);
        save('deals', deals); renderTabs();
        if (fresh && window.DealsRule && window.DealsRule.isBuzz(d)) toast((window.DealsRule.isConsole(d) ? '' : window.DealsRule.isMint(d) ? '' : '') + (d.model || 'New deal') + (d.asking != null ? ' · $' + Math.round(d.asking) : ''));
        if ((current === 'odeals' || current === 'otoday' || isDealView(current)) && !typingNow()) softRefresh();
        updateBadge();
      }).subscribe();
    } catch (e) { dealsChan = null; }
  }
  function restartDealsLive() { try { if (dealsChan && sb && sb.removeChannel) sb.removeChannel(dealsChan); } catch (e) { /* fine */ } dealsChan = null; startDealsLive(); }
  // is THIS phone really set up to get alerts? (the thing that quietly goes wrong on iPhones)
  async function pushHealth(el) {
    if (!el) return;
    var set = function (h) { if ($('dhealth')) $('dhealth').innerHTML = el === 'bare' ? h.replace(/^ · /, '') : h; };
    try {
      if (!pushSupported()) { set(' · <b style="color:var(--amber)">⚠ open this from the Home Screen icon to get buzzes</b>'); return; }
      if (Notification.permission !== 'granted') { set(' · <b style="color:var(--red)">⚠ buzzes are off on this phone</b>'); return; }
      var reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
      if (!sub) { set(' · <button type="button" class="link" id="dfix" style="color:var(--amber)">⚠ not registered, tap to fix</button>'); if ($('dfix')) $('dfix').onclick = async function () { this.textContent = 'Fixing…'; await ensurePush(); pushHealth(el); }; return; }
      var failed = deals.filter(function (d) { return d.buzz_failed && Date.now() - new Date(d.found_at).getTime() < 86400000; }).length;
      set(failed ? ' · <b style="color:var(--amber)">⚠ ' + failed + ' buzz' + (failed === 1 ? '' : 'es') + ' didn’t reach a phone today</b>' : ' · <span style="color:var(--green)">this phone is registered ✓</span>');
    } catch (e) { /* leave it */ }
  }
  // ---------- push notifications (meetup booked / one hour to go) ----------
  function b64ToBytes(b64) { var raw = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }
  function pushSupported() { return !!(window.CONFIG && window.CONFIG.VAPID_PUBLIC_KEY) && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  async function pushSubscribe() {
    var reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(window.CONFIG.VAPID_PUBLIC_KEY) });
    var j = sub.toJSON();
    // the phone now belongs to whoever is logged in on it (a plain save is blocked when the phone was last used by another login)
    var app = DEALS_APP ? 'deals' : CONSOLE_APP ? 'consoles' : 'hq';
    var r = await sb.rpc('claim_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_app: app });
    if (r.error) r = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_id: session.user.id, app: app }, { onConflict: 'endpoint' });
    return !r.error;
  }
  // Quietly keeps this phone's saved subscription fresh each time the app opens (only once alerts are on).
  async function ensurePush() {
    if (!pushSupported() || Notification.permission !== 'granted' || !session || !session.user || !navigator.onLine) return;
    try { await pushSubscribe(); } catch (e) { /* try again next launch */ }
  }
  var pushHtml = load('pushhtml', '');
  function paintPush(el, html) { if (el.innerHTML && pushHtml === html) { bindPush(); return; } { el.innerHTML = html; try { localStorage.setItem(PFX + 'pushhtml', JSON.stringify(html)); } catch (e) { /* fine */ } pushHtml = html; bindPush(); } }
  async function renderPushCard() {
    var el = $('pushcard');
    if (!el || !(window.CONFIG && window.CONFIG.VAPID_PUBLIC_KEY)) return;
    if (pushHtml && !el.innerHTML) { el.innerHTML = pushHtml; bindPush(); }
    var what = CONSOLE_APP ? 'when Ethan books a pickup, and an hour before it to send the seller your message' : DEALS_APP ? 'for every new deal, one alert per listing, the moment it is found' : isOwner() ? 'when Declan asks for a label or posts a batch, and an hour before each meetup' : isVA() ? 'when a quote is due for a follow-up, when a meetup has no outcome, and when the partner sets their free times' : 'the moment Ethan books a meetup, and another one an hour before';
    if (!pushSupported() || !isStandalone()) { paintPush(el, '<div class="tip"><b>Want alerts?</b> ' + (isAndroidMode() ? 'Install the app first (Chrome ⋮ menu › Install app), open it from its icon, then turn alerts on here.' : 'Add the app to your Home Screen first (Share ⬆︎ → Add to Home Screen), open it from the icon, then turn alerts on here.') + '</div>'); return; }
    if (Notification.permission === 'denied') { paintPush(el, '<div class="tip">Alerts are blocked. ' + (isAndroidMode() ? 'Press and hold the app icon, tap <b>App info</b> › <b>Notifications</b> and turn them on.' : 'Turn them on in <b>Settings › Notifications › Cash for Phones</b>.') + '</div>'); return; }
    var on = false;
    try { var reg = await navigator.serviceWorker.ready; on = Notification.permission === 'granted' && !!(await reg.pushManager.getSubscription()); } catch (e) { /* ignore */ }
    if (on) { paintPush(el, '<div class="muted" style="margin:0 2px 12px">Alerts are on, you’ll get one ' + what + '.</div>'); return; }
    paintPush(el, '<div class="card"><b>Alerts</b><div class="muted">Get a notification ' + what + '.</div><div class="gap"></div><button id="pushon">Turn on alerts</button><div class="err" id="pusherr"></div></div>');
  }
  function bindPush() {
    var btn = $('pushon'); if (!btn) return;
    btn.onclick = async function () {
      $('pusherr').textContent = '';
      try {
        var perm = await Notification.requestPermission();
        if (perm !== 'granted') { $('pusherr').textContent = (isAndroidMode() ? 'Alerts weren’t allowed. Press and hold the app icon, tap App info › Notifications to change this.' : 'Alerts weren’t allowed. You can change this in Settings › Notifications.'); return; }
        if (!(await pushSubscribe())) { $('pusherr').textContent = 'Couldn’t save that. Check your signal and try again.'; return; }
        renderPushCard();
      } catch (e) { $('pusherr').textContent = 'Couldn’t turn alerts on: ' + (e && e.message ? e.message : 'try again'); }
    };
  }

  // ---------- meetups ----------
  function sortedMeetups() { return allMeetups().slice().sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); }); }
  function calendarCard() {
    var tok = profile.calendar_token || settings.calendar_token;
    if (!tok || isOwner()) return '';
    var url = window.CONFIG.SUPABASE_URL.replace(/^https?:\/\//, 'webcal://') + '/functions/v1/calendar?token=' + tok;
    if (isAndroidMode()) {
      var https = window.CONFIG.SUPABASE_URL + '/functions/v1/calendar?token=' + tok;
      return '<div class="card"><b>Google Calendar (optional)</b><div class="muted">Your meetups can show up in Google Calendar too. On a computer, open calendar.google.com, click <b>+</b> next to <b>Other calendars</b>, choose <b>From URL</b>, paste the link below and click <b>Add calendar</b>. It then appears in the Google Calendar app on your phone. Google can take a few hours to show changes, so rely on the alerts and the list below for anything last-minute. Reminders come from the Google Calendar settings for this calendar.</div><div class="gap"></div><button class="small" data-calcopy="' + esc(https) + '">Copy calendar link</button></div>';
    }
    return '<div class="card"><b>Apple Calendar</b><div class="muted">Add this once. Every meetup Ethan books then appears in your calendar by itself, with a reminder. Changes can take a little while to show up, so check this list for anything last-minute.</div><div class="gap"></div><a class="btnlink green" href="' + url + '">Add to Apple Calendar</a></div>';
  }
  function nextMeetupCard() {
    var now = new Date(), mine = sortedMeetups().filter(function (m) { return m.status === 'booked'; });
    var next = mine.filter(function (m) { return new Date(m.starts_at) >= now; })[0];
    var overdue = mine.filter(function (m) { return new Date(m.starts_at) < now; }).length;
    var html = '';
    if (overdue) html += '<div class="tip" id="nextm"><b>' + overdue + (overdue === 1 ? ' meetup needs' : ' meetups need') + ' an answer.</b> Log the phone you bought, or mark it No sale / No show. Tap here.</div>';
    if (next) html += '<div class="card" id="nextm" style="cursor:pointer"><div class="muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.08em;font-size:12px">Next meetup</div><div class="name" style="font-size:18px;font-weight:800;margin-top:4px">' + fmtWhen(next.starts_at, next.partner_id, next.location) + '</div><div>' + esc(next.seller_name) + ' · ' + esc(next.model) + '</div>' + (next.location ? '<div class="muted">' + esc(next.location) + '</div>' : '') + '</div>';
    return html;
  }
  // Google review link (Ethan sets it in app_settings). Partners ask every seller once they've been paid.
  function reviewUrl() { return String((cityName() === 'Perth' ? settings.review_url_perth : settings.review_url) || '').trim(); } // Perth has no Google listing yet, so never send its sellers to the Townsville one
  function reviewCard() {
    if (isOwner() || !reviewUrl()) return '';
    return '<div class="card"><b>Google review link</b><div class="muted" style="margin-top:2px">Ask every seller once they’ve been paid. Show them this, or send it to them.</div><div class="row" style="margin-top:10px;gap:8px"><button class="small" data-review="share">Share link</button><button class="secondary small" data-review="copy">Copy link</button></div></div>';
  }
  document.addEventListener('click', function (e) {
    var cb = e.target && e.target.closest ? e.target.closest('[data-calcopy]') : null;
    if (cb) { var link = cb.getAttribute('data-calcopy'); try { navigator.clipboard.writeText(link).then(function () { cb.textContent = 'Copied ✓'; }, function () { cb.textContent = link; }); } catch (err) { cb.textContent = link; } return; }
  });
  document.addEventListener('click', function (e) {
    var ib = e.target && e.target.closest ? e.target.closest('#doinstall') : null;
    if (ib && installPrompt) { installPrompt.prompt(); installPrompt.userChoice.then(function () { installPrompt = null; ib.closest('.tip').remove(); }).catch(function () { /* ignore */ }); return; }
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-review]') : null, u = reviewUrl();
    if (!b || !u) return;
    if (b.getAttribute('data-review') === 'copy') { try { navigator.clipboard.writeText(u); b.textContent = 'Copied ✓'; } catch (err) { b.textContent = u; } }
    else if (navigator.share) navigator.share({ title: 'Leave us a review', url: u }).catch(function () { /* cancelled */ });
    else window.location.href = u;
  });
  function telFor(n) { var d = String(n || '').replace(/[^\d+]/g, ''); if (d.charAt(0) === '0') d = '+61' + d.slice(1); return d; }
  // how long a booked meetup keeps the partner busy: 10 minutes, or a round trip plus 10 if he has to drive to the seller's place
  function busyLen(m) { return 10 + (m && m.pickup ? 2 * (Number(m.pickup_drive_min) || 20) : 0); }
  // next open times for a partner, taken from the times they put in the app, minus meetups already booked (skipId = the meetup being moved)
  function openTimes(pid, skipId, fromKey) {
    var p = partnerById(pid), out = []; if (!p) return out;
    var tz = p.timezone || 'Australia/Brisbane';
    function dayOfIso(iso) { var q = tzParts(new Date(iso).getTime(), tz); return q.year + '-' + q.month + '-' + q.day; }
    for (var d = 0; d < (fromKey ? 14 : 7) && out.length < 3; d++) {
      var key = dayKey(d, tz), a = availFor(p, key); if ((fromKey && key < fromKey) || !a || !a.ok) continue;
      var wins = a.wins || [[a.start, a.end]];
      var bk = meetups.filter(function (x) { return x.partner_id === pid && x.status === 'booked' && x.id !== skipId && dayOfIso(x.starts_at) === key; }).map(function (x) { var q = tzParts(new Date(x.starts_at).getTime(), tz), st = (+q.hour % 24) * 60 + +q.minute; return [st, st + busyLen(x)]; }).sort(function (x, y) { return x[0] - y[0]; });
      var nowMin = null; if (d === 0) { var np = tzParts(Date.now(), tz); nowMin = Math.ceil(((+np.hour % 24) * 60 + +np.minute + 90) / 30) * 30; } // today only if there is still time
      var open = [];
      wins.forEach(function (w) { var cur = nowMin !== null ? Math.max(w[0], nowMin) : w[0]; bk.forEach(function (b) { if (b[0] >= w[1] || b[1] <= cur) return; if (b[0] > cur) open.push([cur, b[0]]); cur = Math.max(cur, b[1]); }); if (cur < w[1]) open.push([cur, w[1]]); });
      open = open.filter(function (x) { return x[1] - x[0] >= 10; });
      if (open.length) out.push({ key: key, label: d === 0 ? 'today' : new Date(key + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }), text: open.map(function (x) { return hmText(x[0]) + ' and ' + hmText(x[1]); }).join(' or ') });
    }
    return out;
  }
  // Ethan, 29 Dec 2026: 10am-12pm lost half its sellers, 1-3pm held best. Offer 1 pm first, then fill 10 minutes apart after it.
  // a partner's own app has no list of partners, only their own profile
  function slotPartner(pid) { return partnerById(pid) || (session && session.user && session.user.id === pid ? Object.assign(myPartner(), { timezone: profile.timezone }) : null); }
  function bestSlots(pid, day, skipId, n) {
    var p = slotPartner(pid); if (!p) return [];
    var a = availFor(p, day), tz = p.timezone || 'Australia/Brisbane';
    if (a && !a.ok) return [];
    var taken = meetups.filter(function (x) { return x.partner_id === pid && x.status === 'booked' && x.id !== skipId; }).map(function (x) { var q = tzParts(new Date(x.starts_at).getTime(), tz); return q.year + '-' + q.month + '-' + q.day === day ? (+q.hour % 24) * 60 + +q.minute : null; }).filter(function (t) { return t !== null; });
    var tue = new Date(day + 'T12:00:00Z').getUTCDay() === 2, order = [], out = [], t;
    for (t = 780; t <= 1080; t += 10) order.push(t);
    for (t = 770; t >= 600; t -= 10) order.push(t);
    var now = tzParts(Date.now(), tz), soonest = day === dayKey(0, tz) ? (+now.hour % 24) * 60 + +now.minute + 60 : 0;
    for (var i = 0; i < order.length && out.length < (n || 4); i++) {
      t = order[i];
      if (t < soonest || (a && !inWins(a, t))) continue;
      var close = taken.filter(function (b) { return Math.abs(b - t) < 10; }).length;
      if (close >= (tue && t === 780 ? 2 : 1)) continue;
      out.push(t);
    }
    return out;
  }
  function slotDayName(day, tz) { return day === dayKey(0, tz) ? 'today' : day === dayKey(1, tz) ? 'tomorrow' : new Date(day + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }); }
  function nextSlots(pid, skipId, fromKey, days, perDay) {
    var p = slotPartner(pid), out = []; if (!p) return out;
    var tz = p.timezone || 'Australia/Brisbane';
    for (var d = 0; d < 14 && out.length < days * perDay; d++) {
      var key = dayKey(d, tz); if (fromKey && key < fromKey) continue;
      var got = bestSlots(pid, key, skipId, perDay); got.forEach(function (t) { out.push({ day: key, min: t, label: slotDayName(key, tz) + ' ' + hmText(t) }); });
    }
    return out;
  }
  // drafted text for a seller who missed the meetup (why = 'noshow') or asked to move it ('resched'), with the partner's free times already in it
  function rescheduleTxt(m, why) {
    // one name only: the business ("Cash for Phones Townsville"), never a person's name
    var pt = partnerById(m.partner_id), city = String(pt && pt.city_name || '').trim(), own = forOwnerMeetup(m) && (isSale(m) || m.via === 'marketplace'), brand = own ? String(pt && pt.name || 'Ethan').split(' ')[0] + ' from Marketplace' : 'Cash for Phones' + (city ? ' ' + city : ''), first = String(m.seller_name || '').split(' ')[0] || 'there';
    var fromKey = null; if (why === 'resched' && /next week/i.test(m.reschedule_note || '')) { var ptz = (pt && pt.timezone) || 'Australia/Brisbane', wd = new Date(dayKey(0, ptz) + 'T12:00:00Z').getUTCDay(); fromKey = dayKey((8 - wd) % 7 || 7, ptz); } // next Monday
    var opts = openTimes(m.partner_id, m.id, fromKey), place = /for you to choose|tbc|to be confirmed/i.test(m.location || '') ? '' : (m.location || '');
    var phoneWord = /^\d/.test(String(m.model).trim()) ? 'iPhone ' + m.model : m.model;
    if (m.pickup) place = ''; // we go to them, so no meeting spot
    // two real times to choose between, not a wide window (Ethan's own only when he has put his free times in)
    var picks = (forDeclan(m) || (forOwnerMeetup(m) && opts.length)) && !m.pickup && !privateBuy(m) ? nextSlots(m.partner_id, m.id, fromKey, 2, 1) : [];
    if (picks.length) {
      var offer = ' Does ' + picks.map(function (o) { return o.label; }).join(' or ') + ' work' + (place ? ' at ' + place : '') + '? Or send me another time.';
      return why === 'noshow' ? 'Hey ' + first + ', it’s ' + brand + '. Looks like we missed each other, no stress! ' + (isSale(m) ? 'The ' + phoneWord + ' is still available.' : (own ? 'I’m' : 'We’re') + ' still keen to buy your ' + phoneWord + '.') + offer : 'Hey ' + first + ', no worries at all, it’s ' + brand + '.' + offer;
    }
    var times = opts.length ? (m.pickup ? ' We can come to you ' : own ? ' I can do ' : ' We can do ') + opts.map(function (o) { return o.label + ' between ' + o.text; }).join(', or ') + (place ? ' at ' + place : '') + '. Which suits you best?' : (fromKey ? ' What day and time next week suits you' : ' What day and time suits you') + (place ? ' to meet at ' + place : '') + '?';
    if (privateBuy(m)) {
      var mine = opts.length ? (m.pickup ? ' I can come to you ' : ' I can do ') + opts.map(function (o) { return o.label + ' between ' + o.text; }).join(', or ') + (place ? ' at ' + place : '') + '. Which suits you best?' : ' What day and time suits you?';
      return why === 'noshow' ? 'Hey ' + first + ', looks like we missed each other, no stress! I’m still keen on your ' + phoneWord + '.' + mine : 'Hey ' + first + ', no worries at all.' + mine;
    }
    return why === 'noshow' ? 'Hey ' + first + ', it’s ' + brand + '. Looks like we missed each other, no stress! ' + (isSale(m) ? 'The ' + phoneWord + ' is still available.' : (own ? 'I’m still keen to buy your ' : 'We’re still keen to buy your ') + phoneWord + '.') + times : 'Hey ' + first + ', no worries at all, it’s ' + brand + '.' + times;
  }
  // TEMPORARY, Ethan's Sydney trip (Burwood meetups before TEMP_SPOT_UNTIL): people are booked back to back, so his texts say he may be with someone else, exactly where to wait and what he is wearing.
  // The spot and shirt are typed on My meetups and kept on this phone. Delete this block, busyCard and bindBusy after the trip.
  function busyDay(m) { return !isSale(m) && forOwnerMeetup(m) && /westfield\s+burwood/i.test(m.location || '') && new Date(m.starts_at) < new Date(TEMP_SPOT_UNTIL + 'T00:00:00+11:00'); }
  // The spot and shirt Ethan picked on 26 Dec go in once; whatever he types on the card afterwards wins
  function busyLoad() {
    var b = load('busyday', {}) || {};
    if (!b.set) { b = { spot: 'Starbucks at the main Burwood Road entrance', wear: b.wear || 'black', set: 1 }; save('busyday', b); }
    return b;
  }
  function busyInfo() {
    var b = busyLoad(), spot = String(b.spot || '').trim().replace(/^(just\s+)?outside\s+(of\s+)?/i, '').replace(/[.\s]+$/, ''), wear = String(b.wear || '').trim().replace(/[.\s]+$/, '').replace(/^(a|an)\s+/i, '');
    if (wear && !/shirt|tee|hoodie|jumper|jacket|polo|singlet|top\b/i.test(wear)) wear += ' shirt';
    if (wear) wear = (/^[aeiou]/i.test(wear) ? 'an ' : 'a ') + wear.charAt(0).toLowerCase() + wear.slice(1);
    return { spot: spot, wear: wear };
  }
  function busyTexts(m, first, me, clock, day, place, pin, bring, resetLine) {
    var b = busyInfo(), many = phonesOf(m), wearing = b.wear ? ' I’ll be in ' + b.wear + '.' : '';
    return {
      morning: 'Hey ' + first + '! It’s ' + me + ' from Cash for Phones. Just confirming your meetup ' + day + ' at ' + clock + ' at ' + place + '.' + pin + (b.spot ? ' We’ll meet just outside ' + b.spot + '.' : ' We’ll meet just outside, I’ll send you the exact spot before then.') + ' Bring ' + bring + ' and I’ll pay cash on the spot after a quick check.' + resetLine + ' I’ve got a few meetups back to back, so I might be with someone else and slow to reply. Reply YES to confirm, or message me if the time needs to change.',
      hour: 'Hey ' + first + ', it’s ' + me + '. See you at ' + clock + ' at ' + place + (b.spot ? ', just outside ' + b.spot + '.' : '. I’ll send you the exact spot shortly.') + wearing + ' I’ve got meetups back to back, so I may be with another person and won’t be able to reply straight away. ' + (b.spot ? 'When you get here just wait at that spot and I’ll come to you as soon as I’m free.' : 'I’ll be with you as soon as I’m free.') + ' Please have the phone' + (many ? 's' : '') + ' charged and factory reset.',
      arrive: 'Hey ' + first + ', it’s ' + me + '. I’m here at ' + place + (b.spot ? ', just outside ' + b.spot : '') + '.' + (b.wear ? ' I’m in ' + b.wear + '.' : '') + ' If I’m with someone when you get here, just wait close by and I’ll come to you next.'
    };
  }
  function busyCard() {
    if (!ownerMeetups().some(function (m) { return m.status === 'booked' && busyDay(m) && new Date(m.starts_at).getTime() > Date.now() - 3600000; })) return '';
    var b = busyLoad();
    return '<div class="gap"></div><div class="card"><b>Burwood meetup details</b><div class="muted" style="margin-top:4px">These go into your morning, 1-hour and arrived messages.</div>' +
      '<label>Where, just outside…</label><input id="bzspot" autocomplete="off" maxlength="90" placeholder="e.g. the main entrance" value="' + esc(b.spot || '') + '">' +
      '<label>Shirt colour</label><input id="bzwear" autocomplete="off" maxlength="40" placeholder="e.g. black" value="' + esc(b.wear || '') + '"><div class="hint" id="bzhint"></div></div>';
  }
  function bindBusy() {
    if (!$('bzspot')) return;
    var hint = function () { var b = busyInfo(), miss = [b.spot ? '' : 'the spot', b.wear ? '' : 'your shirt'].filter(Boolean); $('bzhint').textContent = miss.length ? 'Still needs ' + miss.join(' and ') + ' before you send the 1-hour messages.' : 'Saved ✓ Your messages have both.'; };
    var typed = function () {
      save('busyday', { spot: $('bzspot').value, wear: $('bzwear').value, set: 1 }); hint();
      // the buttons already on screen pick up the new wording straight away
      ownerMeetups().forEach(function (m) {
        var card = $('mu-' + m.id); if (!card || m.status !== 'booked' || !busyDay(m)) return;
        var box = document.createElement('div'); box.innerHTML = sellerButtons(m);
        ['[data-msent="morning"]', '[data-msent="hour"]', '[data-arrive]'].forEach(function (q) { var a = card.querySelector(q), f = box.querySelector(q); if (a && f) a.setAttribute('href', f.getAttribute('href')); });
      });
    };
    $('bzspot').oninput = typed; $('bzwear').oninput = typed; hint();
  }
  // Drafted texts for the seller: one to confirm the time (the app alerts Declan an hour before) and one for when he arrives
  function sellerButtons(m) {
    var staff = isStaff(), pt = staff ? partnerById(m.partner_id) : null;
    var tel = telFor(m.seller_contact), me = staff ? String(pt && pt.name || 'Cash for Phones').split(' ')[0] : (profile.name || 'Declan'), first = String(m.seller_name || '').split(' ')[0] || 'there';
    var phoneLine = '<div class="muted" style="margin-top:4px">' + esc(m.seller_contact) + '</div>';
    if (!staff && m.status !== 'booked') return '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><a class="btnlink" href="tel:' + tel + '">Call</a></div>' + phoneLine;
    if (m.status !== 'booked' || (forOwnerMeetup(m) && new Date(m.starts_at).getTime() < Date.now() - 3600000)) { var ns = staff && m.status === 'no_show'; return '<div class="row wraps" style="margin-top:8px;gap:8px;flex-wrap:wrap">' + (ns ? '<a class="btnlink green" href="' + smsTo(tel, rescheduleTxt(m, 'noshow')) + '">Reschedule message</a>' : '') + '<a class="btnlink' + (ns ? '' : ' green') + '" href="sms:' + tel + '">Message ' + esc(first) + '</a><a class="btnlink" href="tel:' + tel + '">Call</a>' + (ns && isOwner() ? '<button class="secondary small" data-mrebook="' + m.id + '">Rebook</button>' : '') + '</div>' + phoneLine; }
    var tz = meetTz(m.location, pt && pt.timezone || undefined), d = new Date(m.starts_at), clock = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: tz }),
      isToday = d.toLocaleDateString('en-CA', { timeZone: tz }) === new Date().toLocaleDateString('en-CA', { timeZone: tz }),
      day = isToday ? 'today' : 'on ' + d.toLocaleDateString('en-AU', { weekday: 'long', timeZone: tz });
    var place = /for you to choose|tbc|to be confirmed/i.test(m.location || '') ? '' : (m.location || '');
    var myMap = mapUrlFor(m, staff ? pt : { meet_location: profile.meet, meet_map_url: profile.mapurl });
    var spot = place ? ' at ' + place : '', pin = myMap ? ' Pin: ' + myMap : place ? ' Pin: https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place) : ' I’ll send you the exact spot.';
    var phoneWord = /^\d/.test(String(m.model).trim()) ? 'iPhone ' + m.model : m.model;
    // asked in the morning so it is done at home: away from home an iPhone can make them wait an hour to sign out
    var isPhone = !!phonesOf(m) || /iphone|^\s*\d/i.test(String(m.model)), them = phonesOf(m) ? 'them' : 'it';
    // 30 Dec: if the day-before text went out, the morning one doesn't repeat the pin or "reply YES"; factory reset is only in the booking, day-before and 1-hour texts
    var eveSent = newTexts(m) && !!m.day_before_sent_at, mPin = eveSent ? '' : pin, askYes = eveSent ? '' : ' Reply YES to confirm, or message me if the time needs to change.';
    var resetLine = isPhone ? ' Important: please factory reset ' + them + ' at home before you come (Settings > General > Transfer or Reset iPhone), and bring ' + them + ' charged.' : ' If it could be factory reset before you leave home, that’d be great.';
    var morningTxt = 'Morning ' + first + '! It’s ' + me + ' from Cash for Phones. Just confirming your meetup ' + day + ' at ' + clock + spot + '.' + pin + ' Bring ' + (phonesOf(m) ? (phonesOf(m).length === 2 ? 'both phones' : 'all ' + phonesOf(m).length + ' phones') + ' (' + phonesOf(m).map(function (x) { return x.model; }).join(', ') + ')' : 'your ' + phoneWord) + ' and I’ll pay cash on the spot after a quick check.' + resetLine + ' Reply YES to confirm, or message me if the time needs to change.';
    var hourTxt = 'Hey ' + first + ', it’s ' + me + '. See you in about an hour, ' + clock + spot + '. Message me when you’re close and I’ll come and find you.';
    var arriveTxt = 'Hey ' + first + ', it’s ' + me + '. I’ve just arrived' + spot + '.';
    if (isSale(m)) {
      var city = String((staff ? pt && pt.city_name : profile.city_name) || '').trim(), brand = 'Cash for Phones' + (city ? ' ' + city : ''), price = m.quoted_max_cents ? '$' + Math.round(m.quoted_max_cents / 100) : '';
      var own = forOwnerMeetup(m), who2 = own ? me + ' from Marketplace' : brand; // Ethan sells on Facebook as himself
      morningTxt = 'Morning ' + first + '! It’s ' + who2 + (own ? ' about the ' + phoneWord + ' I’m selling' : '') + '. Just confirming you’re collecting ' + (own ? 'it' : 'the ' + phoneWord) + ' ' + day + ' at ' + clock + spot + '.' + mPin + ' Cash on pickup' + (price ? ' (' + price + ')' : '') + '.' + (eveSent ? '' : own ? ' Just checking that still works for you?' : askYes);
      hourTxt = 'Hey ' + first + ', it’s ' + who2 + '. See you in about an hour, ' + clock + spot + '. Message me when you’re close and I’ll come and find you.';
      arriveTxt = 'Hey ' + first + ', it’s ' + who2 + '. I’ve just arrived' + spot + '.';
    }
    if (!isSale(m) && m.via === 'marketplace' && forOwnerMeetup(m)) { // Ethan buying a Marketplace listing as himself
      var mpPrice = m.quoted_min_cents && m.quoted_min_cents === m.quoted_max_cents ? ' ($' + Math.round(m.quoted_max_cents / 100) + ')' : '';
      morningTxt = 'Morning ' + first + '! It’s ' + me + ' from Marketplace about the ' + phoneWord + '. Just confirming I’m still good to pick it up ' + day + ' at ' + clock + spot + '.' + mPin + ' I’ll have the cash ready' + mpPrice + '.' + (newTexts(m) ? '' : resetLine) + askYes;
      hourTxt = 'Hey ' + first + ', it’s ' + me + ' from Marketplace. See you in about an hour, ' + clock + spot + '. Message me if anything changes.';
      arriveTxt = 'Hey ' + first + ', it’s ' + me + ' from Marketplace. I’ve just arrived' + spot + '.';
    }
    if (privateBuy(m)) {
      var at = m.pickup ? '' : spot;
      morningTxt = 'Morning ' + first + '! Just confirming I’m still good to pick up ' + theItem(m) + ' ' + day + ' at ' + clock + at + '.' + (m.pickup ? '' : mPin) + ' I’ll have the cash ready.' + (newTexts(m) ? '' : resetLine) + askYes;
      hourTxt = 'Hey ' + first + ', see you in about an hour, ' + clock + at + '. Message me if anything changes.';
      arriveTxt = 'Hey, I’m here for ' + theItem(m) + '.';
    }
    if (isPhone && !isSale(m)) hourTxt += ' Please make sure ' + (phonesOf(m) ? 'they’re' : 'it’s') + ' factory reset and charged before you leave home.';
    // normal buying texts, shorter: every detail still there, one thing per line (Ethan's Marketplace ones keep their own wording)
    if (newTexts(m) && !isSale(m) && !privateBuy(m) && !(forOwnerMeetup(m) && m.via === 'marketplace')) {
      var when = clock + (place ? ', ' + place : ''), many = phonesOf(m);
      var bring = many ? (many.length === 2 ? 'both phones' : 'all ' + many.length + ' phones') + ' (' + many.map(function (x) { return x.model; }).join(', ') + ')' : 'your ' + phoneWord;
      morningTxt = 'Morning ' + first + ', it’s ' + me + ' from Cash for Phones.\n' + (isToday ? 'Today' : day.slice(3)) + ' ' + when + '.' + (eveSent ? '' : '\n' + pin.trim()) + '\n\nBring ' + bring + '. Cash on the spot after a quick check.' + (eveSent ? '' : '\n\nReply YES, or send me another time.');
      hourTxt = 'Hey ' + first + ', it’s ' + me + '. See you in about an hour: ' + when + '.' + (isPhone ? '\nPlease make sure ' + (many ? 'they’re' : 'it’s') + ' factory reset and charged before you leave home.' : '') + '\nMessage me when you’re close and I’ll find you.';
    }
    if (busyDay(m)) {
      var bt = busyTexts(m, first, me, clock, day, place, pin, phonesOf(m) ? (phonesOf(m).length === 2 ? 'both phones' : 'all ' + phonesOf(m).length + ' phones') + ' (' + phonesOf(m).map(function (x) { return x.model; }).join(', ') + ')' : 'your ' + phoneWord, resetLine);
      morningTxt = bt.morning; hourTxt = bt.hour; arriveTxt = bt.arrive;
    }
    // every meetup still to come keeps its "you're booked in" text (it carries the calendar link); it's only green a day or more out
    var ahead = d.toLocaleDateString('en-CA', { timeZone: tz }) > new Date().toLocaleDateString('en-CA', { timeZone: tz }), bookedBtn = '';
    if ((ahead || d.getTime() > Date.now()) && (staff || !forDeclan(m))) {
      var was = false; try { was = !!localStorage.getItem(bookedKey(m)); } catch (e) { }
      bookedBtn = '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><a class="btnlink ' + (was || !ahead ? '' : 'green') + '" data-booked="' + bookedKey(m) + '" href="' + smsTo(tel, bookedText(m)) + '">Booking confirmation' + (was ? ' ✓' : '') + '</a></div>';
    }
    var sentAt = function (iso) { return iso ? ' ✓' : ''; };
    var soon = d.getTime() - Date.now() <= 75 * 60000; // only the text that is due next is green
    var msgBtn = function (kind, txt, label, at) { return '<a class="btnlink ' + (at || (ahead && newTexts(m) && kind !== 'daybefore') || (kind === 'morning' && soon) || (kind === 'hour' && !soon) ? '' : 'green') + '" data-msent="' + kind + '" data-mid="' + m.id + '" href="' + smsTo(tel, txt) + '">' + label + sentAt(at) + '</a>'; };
    // the afternoon before a meetup (Declan, 29 Dec): most no-shows had simply forgotten
    var tomorrow = d.toLocaleDateString('en-CA', { timeZone: tz }) === dayKey(1, tz);
    if (tomorrow && newTexts(m)) {
      var ownEve = forOwnerMeetup(m), saleEve = isSale(m), cityEve = String((staff ? pt && pt.city_name : profile.city_name) || '').trim();
      var fromEve = privateBuy(m) ? '' : ownEve && (saleEve || m.via === 'marketplace') ? me + ' from Marketplace' : saleEve ? 'Cash for Phones' + (cityEve ? ' ' + cityEve : '') : me + ' from Cash for Phones';
      var eveFor = function (hello) {
        return hello + ' ' + first + (fromEve ? ', it’s ' + fromEve : '') + '. Just a reminder about tomorrow' + (saleEve ? ', you’re collecting the ' + phoneWord : '') + ':\n' + clock + (place ? ', ' + place : '') + '.\n' + pin.trim() + '\n\n' +
          (isPhone && !saleEve ? 'Tonight, make sure ' + (them === 'them' ? 'they’re' : 'it’s') + ' factory reset and charged.\n\n' : '') + 'Reply YES to lock it in, or send me another time.';
      };
      var pmHref = smsTo(tel, eveFor('Afternoon')), nightHref = smsTo(tel, eveFor('Evening')), night = isNight(tz);
      bookedBtn += '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><a class="btnlink ' + (m.day_before_sent_at ? '' : 'green') + '" data-msent="daybefore" data-mid="' + m.id + '" data-tz="' + esc(tz || '') + '" data-pm="' + esc(pmHref) + '" data-night="' + esc(nightHref) + '" href="' + esc(night ? nightHref : pmHref) + '">' + (night ? 'Night message' : 'Afternoon message') + sentAt(m.day_before_sent_at) + '</a></div>';
    }
    return (m.reschedule_requested_at ? '' : bookedBtn + '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">' + msgBtn('morning', morningTxt, 'Morning message', m.morning_sent_at) + msgBtn('hour', hourTxt, '1-hour message', m.hour_sent_at) + '</div>') +
      '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><a class="btnlink" data-arrive="1" href="' + smsTo(tel, arriveTxt) + '">I’ve arrived</a><a class="btnlink" href="tel:' + tel + '">Call</a></div>' + phoneLine;
  }
  function isNight(tz) { var t = tzParts(Date.now(), tz || 'Australia/Brisbane'); return (+t.hour % 24) * 60 + +t.minute >= 17 * 60 + 30; }
  // the card may have been drawn before 5:30pm: pick the wording at the moment it is tapped
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-night]') : null;
    if (a) a.setAttribute('href', a.getAttribute(isNight(a.getAttribute('data-tz')) ? 'data-night' : 'data-pm'));
  }, true);
  // tapping a drafted-message button records that it was sent (so the card shows a tick and Ethan can see who is being reminded)
  // Aston: a last look at who it goes to and what it says before any seller message opens (wrong taps have happened)
  document.addEventListener('click', function (e) {
    var l = e.target && e.target.closest ? e.target.closest('a[href^="sms:"]') : null;
    if (!l || !isVA()) return;
    var m = String(l.getAttribute('href')).match(/^sms:([^?&]*)[?&]body=(.*)$/);
    if (!m) return;
    var last9 = function (n) { return String(n || '').replace(/\D/g, '').slice(-9); };
    if (last9(settings.ethan_phone) && last9(m[1]) === last9(settings.ethan_phone)) return;
    var text = ''; try { text = decodeURIComponent(m[2]); } catch (x) { text = m[2]; }
    if (!confirm('Check the name and time before you send.\n\nTo: ' + m[1] + '\n\n' + text)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-msent]') : null;
    if (!b) return;
    var kind = b.getAttribute('data-msent'), patch = {}; patch[kind === 'morning' ? 'morning_sent_at' : kind === 'daybefore' ? 'day_before_sent_at' : 'hour_sent_at'] = new Date().toISOString();
    queue.push({ kind: 'meetup', id: b.getAttribute('data-mid'), patch: patch }); setQueue(queue); syncQueue();
    setTimeout(function () { if (current === 'meetups') go('meetups', undefined, true); }, 900);
  });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-booked]') : null;
    if (!b) return;
    markBooked(b.getAttribute('data-booked'));
    b.classList.remove('green'); if (b.textContent.indexOf('✓') < 0) b.textContent += ' ✓';
    if (current === 'otoday') setTimeout(function () { if (current === 'otoday') go('otoday', undefined, true); }, 900);
  });
  // "Outcome missing": a booked meetup that started 30+ minutes ago with no result logged yet
  // a meetup booked for Ethan himself has no outcome to log here (he keeps those in his own app)
  // scroll to a meetup card and flash it; the list may still be loading after a notification tap, so try for a few seconds
  function focusMeetupCard(id) {
    var tries = 0, t = setInterval(function () {
      var el = document.getElementById('mu-' + id); tries++;
      if (el) { clearInterval(t); el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 2500); }
      else if (tries > 20) clearInterval(t);
    }, 300);
  }
  function forOwnerMeetup(m) { var p = partnerById(m.partner_id); return !!(p && p.role === 'owner'); }
  function outcomeMissing(m) { return m.status === 'booked' && !m.reschedule_requested_at && !forOwnerMeetup(m) && Date.now() - new Date(m.starts_at).getTime() >= 30 * 60000; }
  // owner / VA: one tap opens a text to the partner asking how it went (only if the partner's number is saved)
  function chaseButton(m) {
    if (!outcomeMissing(m)) return '';
    var p = partnerById(m.partner_id), tz = p && p.timezone || 'Australia/Brisbane', first = p ? String(p.name).split(' ')[0] : 'there';
    var clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    var txt = 'Hey ' + first + ', how did the ' + clock + ' meetup with ' + m.seller_name + ' go? Log the phone, or tap No sale / No show in the app.';
    return p && p.ship_phone ? '<a class="btnlink green small" href="' + smsTo(telFor(p.ship_phone), txt) + '">Text ' + esc(first) + '</a>' : '';
  }
  // each phone on its own line with its own quote; the partner logs them one at a time
  function meetupPhones(m) {
    var logged = {}; allPhones().forEach(function (p) { if (p.meetup_id === m.id && p.meetup_item !== null && p.meetup_item !== undefined) logged[p.meetup_item] = true; });
    var canLog = !isStaff() && !isSale(m) && (m.status === 'booked' || (m.status === 'bought' && Date.now() - new Date(m.starts_at).getTime() < 3 * 86400000));
    return phonesOf(m).map(function (x, i) {
      return '<div class="mphone" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line)"><div style="overflow-wrap:anywhere"><b>' + (i + 1) + '. ' + esc(x.model) + '</b></div><div>' + (isSale(m) ? 'Price ' : 'Pay ') + quoteRange(x) + '</div>' +
        (x.issues ? '<div class="muted" style="overflow-wrap:anywhere">' + esc(x.issues) + '</div>' : '') +
        (logged[i] ? '<div style="color:var(--green)">✓ Logged</div>' : canLog ? '<button class="small" style="margin-top:6px" data-mlog="' + m.id + '" data-mitem="' + i + '">Log phone ' + (i + 1) + '</button>' : '') + '</div>';
    }).join('');
  }
  // ---------- seller details: the GST second-hand goods records (name + address per phone) ----------
  // The seller scans a QR (seller.html?m=<meetup id>) and fills a form; it lands in seller_details, which only Ethan can read. Partners only see a "received" tick.
  var sellerTicks = load('sellerticks', []);
  async function loadSellerTicks() {
    try { var r = await sb.rpc('seller_ticks'); if (r && !r.error && Array.isArray(r.data)) { sellerTicks = r.data.map(function (x) { return typeof x === 'string' ? x : String(Object.values(x)[0]); }); save('sellerticks', sellerTicks); } } catch (e) { /* offline: keep what we had */ }
  }
  function sellerUrl(id) { return new URL('seller.html' + (id ? '?m=' + encodeURIComponent(id) : ''), location.href.split('#')[0]).href; }
  function meetupDamaged(m) {
    var txt = [m.issues].concat(Array.isArray(m.phones) ? m.phones.map(function (x) { return x.issues; }) : []).filter(Boolean).join(' ');
    return /crack|broke|smash|shatter|damag|dead|water|face ?id|camera|charging|screen|back glass|lens/i.test(txt);
  }
  // Ethan: every purchase. A partner: only damaged phones (their mint phones are their own), or all phones if Ethan funds them.
  function needsSeller(m) {
    if (isSale(m) || isVA() || (m.status !== 'booked' && m.status !== 'bought')) return false;
    if (!isOwner()) return false; // 14 Dec: Ethan only for now. Partners (damaged phones / funded) get it only when Ethan says so: then change this to: return isOwner() || !!profile.funded || meetupDamaged(m);
    return true;
  }
  function sellerRow(m) {
    if (!needsSeller(m)) return '';
    var got = sellerTicks.indexOf(m.id) > -1;
    return '<div class="row between" style="margin-top:8px;gap:8px"><span class="muted">' + (got ? '<b style="color:var(--green)">✓ Seller details received</b>' : 'Seller details not received yet') + '</span><button type="button" class="small" data-sd="' + esc(m.id) + '">' + (got && isOwner() ? 'View' : 'Show QR') + '</button></div>';
  }
  function loadQrLib() {
    return new Promise(function (res, rej) {
      if (window.qrcode) return res();
      var sc = document.createElement('script'); sc.src = 'vendor/qrcode.min.js'; sc.onload = function () { res(); }; sc.onerror = function () { rej(new Error('qr')); }; document.head.appendChild(sc);
    });
  }
  async function qrSvg(url) {
    await loadQrLib();
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    var n = q.getModuleCount(), cell = 8, size = (n + 8) * cell, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + ((c + 4) * cell) + ',' + ((r + 4) * cell) + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" style="width:100%;max-width:260px;height:auto;display:block;margin:0 auto;background:#fff;border-radius:8px" role="img" aria-label="QR code"><path d="' + d + '" fill="#000"/></svg>';
  }
  function closeSheet() { var o = $('sheet'); if (o) o.parentNode.removeChild(o); }
  function sheetShell(inner) {
    closeSheet();
    var o = document.createElement('div'); o.id = 'sheet';
    o.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(0,0,0,.7);overflow-y:auto;-webkit-overflow-scrolling:touch;padding:calc(env(safe-area-inset-top) + 14px) 14px 40px';
    o.innerHTML = '<div class="card" style="max-width:520px;margin:0 auto">' + inner + '<button type="button" class="secondary" id="sheetx" style="margin-top:12px">Close</button></div>';
    document.body.appendChild(o);
    $('sheetx').onclick = closeSheet;
    return o;
  }
  function copyText(t, btn) {
    var done = function () { if (btn) { var o = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(function () { btn.textContent = o; }, 1500); } };
    var copied = false; // the old way first: it runs inside the tap, which is when a phone allows copying
    try { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length); copied = document.execCommand('copy'); ta.remove(); } catch (e) { /* the new way below */ }
    var failed = function () { if (copied) done(); else window.prompt('Copy this', t); };
    try { navigator.clipboard.writeText(t).then(done, failed); } catch (e) { failed(); }
  }
  async function openSellerSheet(id) {
    var m = meetups.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    var url = sellerUrl(id), got = sellerTicks.indexOf(id) > -1, svg = '';
    try { svg = await qrSvg(url); } catch (e) { svg = '<div class="err">Couldn’t draw the QR code. Use the link below.</div>'; }
    var row = null;
    if (isOwner() && got) { try { var rr = await sb.from('seller_details').select('*').eq('meetup_id', id).maybeSingle(); if (rr && !rr.error) row = rr.data; } catch (e) { row = null; } }
    var inner = '<h2 style="margin-top:0">Seller details</h2><div class="muted" style="margin-bottom:10px">' + esc(m.seller_name) + ' · ' + esc(m.model) + '</div>' +
      (got ? '<div style="color:var(--green);font-weight:700;margin-bottom:10px">✓ Details received</div>' : '<div class="muted" style="margin-bottom:10px">Ask the seller to scan this with their camera and fill in the form. They don’t need an account.</div>') +
      (got && !row ? '' : svg) +
      '<div class="muted" style="margin-top:10px;overflow-wrap:anywhere;font-size:.8rem">' + esc(url) + '</div><button type="button" class="secondary" id="sdcopy" style="margin-top:8px">Copy link</button>';
    if (row) {
      var yn = function (v) { return v ? 'Yes' : 'No'; };
      inner += '<h2 style="margin-top:18px">Their details</h2><div style="overflow-wrap:anywhere">' +
        '<div><b>' + esc(row.seller_name) + '</b></div><div>' + esc(row.seller_address) + '</div>' + (row.seller_mobile ? '<div>' + esc(row.seller_mobile) + '</div>' : '') +
        '<div class="muted" style="margin-top:6px">17 or older: ' + yn(row.is_17_plus) + ' · Owns the phone: ' + yn(row.owns_phone) + '</div>' +
        (row.owns_phone ? '' : '<div style="margin-top:6px"><b>Owner:</b> ' + esc(row.owner_name) + ', ' + esc(row.owner_address) + '<br><b>How they got it:</b> ' + esc(row.how_acquired) + '</div>') +
        '<div class="muted" style="margin-top:6px">Signed “' + esc(row.signed_name) + '” on ' + esc(new Date(row.signed_at).toLocaleString('en-AU')) + '</div></div>' +
        '<label>IMEI <span class="muted">(optional)</span></label><input id="sdimei" inputmode="numeric" maxlength="20" value="' + esc(row.imei || '') + '">' +
        '<label>Price paid ($)</label><input id="sdprice" inputmode="decimal" value="' + esc(row.price_cents != null ? (row.price_cents / 100) : (m.quoted_max_cents ? Math.round(m.quoted_max_cents / 100) : '')) + '">' +
        '<label>ID sighted <span class="muted">(optional)</span></label><input id="sdidt" maxlength="60" placeholder="e.g. Driver licence" value="' + esc(row.id_type || '') + '">' +
        '<label>Note <span class="muted">(optional)</span></label><input id="sdidn" maxlength="200" value="' + esc(row.id_note || '') + '">' +
        '<div class="err" id="sderr"></div><button type="button" id="sdsave" style="margin-top:8px">Save</button>';
    }
    sheetShell(inner);
    $('sdcopy').onclick = function () { copyText(url, this); };
    if (row) $('sdsave').onclick = async function () {
      var pr = String($('sdprice').value).replace(/[^0-9.]/g, ''), cents = pr === '' ? null : Math.round(parseFloat(pr) * 100);
      if (cents !== null && !(cents >= 0)) { $('sderr').textContent = 'Check the price.'; return; }
      $('sdsave').disabled = true;
      var u = await sb.from('seller_details').update({ imei: $('sdimei').value.trim() || null, price_cents: cents, id_type: $('sdidt').value.trim() || null, id_note: $('sdidn').value.trim() || null }).eq('id', row.id);
      if (u.error) { $('sderr').textContent = 'Couldn’t save: ' + u.error.message; $('sdsave').disabled = false; return; }
      closeSheet();
    };
  }
  // Ethan's records panel: the wallet-card QR (asks which phone), loose entries to link to a meetup, and the accountant's CSV
  function sellerPanel() {
    return '<div class="card" style="margin-top:12px"><b>Seller records (GST)</b><div class="muted" style="margin-top:4px">Name and address for every phone. Only you can see the addresses.</div>' +
      '<div class="acts" style="margin-top:8px"><button type="button" class="small" id="sdcard">Wallet-card QR</button><button type="button" class="small secondary" id="sdcsv">Download CSV</button></div><div id="sdloose"></div></div>';
  }
  // a leading = + - @ would run as a formula in Excel (sellers type these fields); plain numbers are left alone
  function csvCell(v) { var t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t) && !/^[+-]?[\d\s().]*$/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  async function fetchSellerRows() { var r = await sb.from('seller_details').select('*').order('signed_at', { ascending: false }).limit(2000); return r && !r.error ? r.data : null; }
  function bindSellerPanel() {
    if (!$('sdcard')) return;
    $('sdcard').onclick = async function () {
      var url = sellerUrl(''), svg = ''; try { svg = await qrSvg(url); } catch (e) { svg = ''; }
      sheetShell('<h2 style="margin-top:0">Wallet card QR</h2><div class="muted" style="margin-bottom:10px">This one is the same for every seller. They say which phone and when, and you match it up here.</div>' + svg + '<div class="muted" style="margin-top:10px;overflow-wrap:anywhere;font-size:.8rem">' + esc(url) + '</div><button type="button" class="secondary" id="sdcopy" style="margin-top:8px">Copy link</button>');
      $('sdcopy').onclick = function () { copyText(url, this); };
    };
    $('sdcsv').onclick = async function () {
      var btn = this; btn.disabled = true; var rows = await fetchSellerRows(); btn.disabled = false;
      if (!rows) { alert('Couldn’t load the records. Check your signal.'); return; }
      var head = ['Date signed', 'Meeting date', 'Phone', 'IMEI', 'Price paid', 'Seller name', 'Seller address', 'Seller mobile', '17 or older', 'Owns the phone', 'Owner name', 'Owner address', 'How they got it', 'ID sighted', 'ID note', 'Signed name', 'Note (loose entries)'];
      var lines = [head.map(csvCell).join(',')];
      rows.forEach(function (x) {
        var mm = meetups.filter(function (y) { return y.id === x.meetup_id; })[0], price = x.price_cents != null ? x.price_cents : (mm && mm.quoted_max_cents ? mm.quoted_max_cents : null);
        lines.push([new Date(x.signed_at).toLocaleDateString('en-AU'), mm ? new Date(mm.starts_at).toLocaleDateString('en-AU') : '', mm ? mm.model : '', x.imei || '', price != null ? (price / 100).toFixed(2) : '', x.seller_name, x.seller_address, x.seller_mobile || '', x.is_17_plus ? 'Yes' : 'No', x.owns_phone ? 'Yes' : 'No', x.owner_name || '', x.owner_address || '', x.how_acquired || '', x.id_type || '', x.id_note || '', x.signed_name, x.phone_note || ''].map(csvCell).join(','));
      });
      var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'seller-records.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    loadLooseSellers();
  }
  async function loadLooseSellers() {
    var box = $('sdloose'); if (!box) return;
    var rows = await fetchSellerRows(); if (!rows) return;
    var loose = rows.filter(function (x) { return !x.meetup_id; }); if (!loose.length || !$('sdloose')) { box.innerHTML = ''; return; }
    var recent = meetups.filter(function (x) { return !isSale(x) && x.status !== 'cancelled' && forOwnerMeetup(x); }).sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); }).slice(0, 30);
    box.innerHTML = '<div style="margin-top:12px"><b>Not matched yet (' + loose.length + ')</b></div>' + loose.map(function (x) {
      return '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line);overflow-wrap:anywhere"><b>' + esc(x.seller_name) + '</b> · ' + esc(x.phone_note || '') + '<div class="muted">' + esc(new Date(x.signed_at).toLocaleString('en-AU')) + '</div>' +
        '<select data-link="' + esc(x.id) + '" style="margin-top:6px"><option value="">Match to a meetup…</option>' + recent.map(function (y) { return '<option value="' + esc(y.id) + '">' + esc(y.seller_name + ' · ' + y.model + ' · ' + new Date(y.starts_at).toLocaleDateString('en-AU')) + '</option>'; }).join('') + '</select></div>';
    }).join('');
    all('[data-link]').forEach(function (sel) {
      sel.onchange = async function () {
        if (!sel.value) return; sel.disabled = true;
        var u = await sb.from('seller_details').update({ meetup_id: sel.value }).eq('id', sel.getAttribute('data-link'));
        if (u.error) { alert('Couldn’t match it: ' + u.error.message.replace(/unique.*/i, 'that meetup already has details')); sel.disabled = false; sel.value = ''; return; }
        await loadSellerTicks(); loadLooseSellers(); softRefresh();
      };
    });
  }
  document.addEventListener('click', function (ev) { var b = ev.target && ev.target.closest && ev.target.closest('[data-sd]'); if (b) openSellerSheet(b.getAttribute('data-sd')); });

  // 24 Dec: what is being paid and what is wrong with it, big enough to read at a glance (Ethan and partners see the same)
  function dealLines(m) {
    var sale = isSale(m), many = phonesOf(m), price = m.quoted_max_cents ? (sale ? 'Selling for ' : 'Pay ') + quoteRange(m) + (many ? ' total' : '') : 'No price saved';
    return '<div class="dealline' + (m.quoted_max_cents ? '' : ' none') + '">' + price + '</div>' + (many ? '' : m.issues ? '<div class="issueline"><b>' + (sale ? 'About:' : 'Issues:') + '</b> ' + esc(m.issues) + '</div>' : sale ? '' : '<div class="issueline muted">Issues: none noted</div>');
  }
  function meetupCard(m) {
    var st = MEETUP_STATUS[m.status] || ['bought', m.status], owner = isStaff(), booked = m.status === 'booked', late = booked && !m.reschedule_requested_at && new Date(m.starts_at) < new Date(), many = phonesOf(m);
    if (isSale(m) && m.status === 'bought') st = ['received', '✓ Sold'];
    if (booked && outcomeMissing(m)) st = ['shipped', 'Outcome missing'];
    var sale = isSale(m), acts = '';
    if (owner && booked) acts = '<div class="acts">' + (forOwnerMeetup(m) ? '<button class="small" data-mans="bought" data-id="' + m.id + '">' + (sale ? '✓ Sold' : '✓ Bought') + '</button><button class="secondary small" data-mans="no_sale" data-id="' + m.id + '">No sale</button><button class="secondary small" data-mans="no_show" data-id="' + m.id + '">No show</button>' : chaseButton(m) + (new Date(m.starts_at) < new Date() ? '<button class="secondary small" data-mans="no_show" data-id="' + m.id + '">No show</button>' : '') + (m.reschedule_requested_at ? '' : '<button class="secondary small" data-resched="' + m.id + '">' + (sale ? 'Buyer wants to reschedule' : 'Seller wants to reschedule') + '</button>')) + '<button class="secondary small" data-medit="' + m.id + '">Edit</button><button class="secondary small" data-mcancel="' + m.id + '" style="color:var(--red)">' + (sale ? 'Cancel sale' : 'Cancel meetup') + '</button></div>';
    if (!owner && booked) acts = '<div class="acts">' + (sale ? '<button class="small" data-mans="bought" data-id="' + m.id + '">✓ Sold</button>' : many ? '' : '<button class="small" data-mlog="' + m.id + '">Log this phone</button>') + '<button class="secondary small" data-mans="no_sale" data-id="' + m.id + '">No sale</button><button class="secondary small" data-mans="no_show" data-id="' + m.id + '">No show</button>' + (reviewUrl() && !privateBuy(m) ? '<button class="secondary small" data-review="share">Review link</button>' : '') + '</div>' + (m.reschedule_requested_at ? '' : '<div class="acts" style="margin-top:8px"><button class="secondary small" data-resched="' + m.id + '">' + (sale ? 'Buyer wants to reschedule' : 'Seller wants to reschedule') + '</button></div>') + (sale ? '<div class="acts" style="margin-top:8px"><button class="secondary small" data-medit="' + m.id + '">Edit</button><button class="secondary small" data-mcancel="' + m.id + '" style="color:var(--red)">Cancel sale</button></div>' : '');
    // marked No show by mistake (or they turned up late): put the booking back so the phones can be logged
    if (!sale && m.status === 'no_show' && Date.now() - new Date(m.starts_at).getTime() < 7 * 86400000) acts = '<div class="acts"><button class="secondary small" data-mans="booked" data-id="' + m.id + '">They did show up</button></div>';
    if (!owner && !isStaff() && !sale && forDeclan(m) && (booked || (m.status === 'no_show' && Date.now() - new Date(m.starts_at).getTime() < 7 * 86400000))) acts += '<div class="acts"><button class="secondary small" data-mmove="' + m.id + '">Locked a new time on the phone</button></div>';
    return '<div class="card phonecard" id="mu-' + m.id + '"><div class="top"><div><div class="name">' + fmtWhen(m.starts_at, m.partner_id, m.location) + '</div><div class="meta">' + (late ? '<span style="color:var(--amber)">Did this happen? </span>' : '') + (many ? many.length + ' phones' : esc(m.model)) + '</div></div><span class="pill ' + st[0] + '">' + st[1] + '</span></div>' +
      '<div style="margin-top:8px">' + (sale ? '<span style="color:var(--green)">Selling · </span>' : m.via === 'marketplace' ? '<span style="color:var(--amber)">Marketplace · </span>' : '') + (forOwnerMeetup(m) ? '<span style="color:var(--amber)">' + (isOwner() ? 'Your meetup' : 'For Ethan') + ' · </span>' : '') + '<b>' + esc(m.seller_name) + '</b></div>' +
      dealLines(m) + (many ? meetupPhones(m) : '') +
      (m.seller_contact ? sellerButtons(m) : '') +
      (m.location ? '<div style="margin-top:6px"><a class="maplink" href="' + ((function () { var pp = partnerById(m.partner_id), mu = mapUrlFor(m, isStaff() ? pp : { meet_location: profile.meet, meet_map_url: profile.mapurl }); return mu || mapsLink(m.location); })()) + '">' + esc(m.location) + '</a></div>' : '') +
      (m.notes ? '<div class="muted" style="margin-top:4px">' + esc(m.notes) + '</div>' : '') +
      (m._pending ? '<div class="muted" style="margin-top:6px">waiting to send</div>' : '') + (sale && m.status === 'bought' && forOwnerMeetup(m) ? '<div class="muted" style="margin-top:6px">' + (m.stock_synced_at ? (m.stock_note ? '⚠️ ' + esc(m.stock_note) : '✓ Recorded in your app as sold') : m.stock_item_id ? 'Recording it in your app…' : 'Not linked to your stock: record the sale in your own app') + '</div>' : '') + reschedBox(m) + sellerRow(m) + acts + reviewBox(m) + '</div>';
  }
  // ---- seller asked to reschedule (they message the partner's own account, so the partner taps this and Ethan / the VA rebook it)
  function reschedBox(m) {
    if (m.status !== 'booked' || !m.reschedule_requested_at) return '';
    var first = String(m.seller_name || '').split(' ')[0] || 'them', note = m.reschedule_note ? ' They said: “' + esc(m.reschedule_note) + '”.' : '';
    if (isStaff()) return '<div class="tip" style="margin-top:10px;border-color:var(--amber)"><b style="color:var(--amber)">' + esc(first) + ' asked to reschedule.</b>' + note + '<div class="muted" style="margin-top:4px">Agree a new time with them, then move the meetup. ' + esc((partnerById(m.partner_id) || { name: 'The partner' }).name.split(' ')[0]) + ' gets an alert when you do.</div><div class="acts" style="margin-top:8px">' + (m.seller_contact ? '<a class="btnlink green" href="' + smsTo(telFor(m.seller_contact), rescheduleTxt(m, 'resched')) + '">1. Text ' + esc(first) + ' new times</a>' : '') + '<button class="small" data-medit="' + m.id + '">2. Put in the new time</button></div></div>';
    var tel = telFor(m.seller_contact), txt = 'Hey ' + first + ', no worries! Let me check my diary and I’ll confirm a new time shortly.';
    return '<div class="tip" style="margin-top:10px;border-color:var(--amber)"><b style="color:var(--amber)">Reschedule requested.</b>' + note + '<div class="muted" style="margin-top:4px">This only sends an alert. The booking doesn’t move until Ethan or Aston changes it in the VA app, and you’ll get an alert with the new time. Keep this booking until then.</div>' +
      '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">' + (m.seller_contact ? '<a class="btnlink" href="' + smsTo(tel, txt) + '">Tell ' + esc(first) + ' you’re sorting it</a>' : '') + '<button class="secondary small" data-reschedclear="' + m.id + '">Cancel request</button></div></div>';
  }
  // ---- after a phone is bought: "did you ask for a Google review?" (one tap to say yes, or a drafted text with the link)
  function reviewBox(m) {
    if (m.status !== 'bought' || forOwnerMeetup(m) || privateBuy(m)) return '';
    if (m.review_sent_at) return '<div class="muted" style="margin-top:8px">Review ' + (m.review_how === 'texted' ? 'link texted' : 'asked') + ' ✓</div>';
    if (isStaff()) return '<div class="muted" style="margin-top:8px">No review asked yet</div>';
    if (!reviewUrl()) return '';
    var first = String(m.seller_name || '').split(' ')[0] || 'there';
    return '<div class="tip" style="margin-top:10px"><b>Did you ask ' + esc(first) + ' for a Google review?</b><div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button class="small" data-revdone="' + m.id + '">Yes, I asked ✓</button><button class="secondary small" data-revtext="' + m.id + '">' + (m.seller_contact ? 'No, text them the link' : 'No, share the link') + '</button></div></div>';
  }
  function reviewText(m) {
    var me = profile.name || 'Declan', first = String(m.seller_name || '').split(' ')[0] || 'there';
    return 'Hey ' + first + ', it’s ' + me + ' from Cash for Phones. Thanks again for today! We’re growing our Google reviews. Would you mind leaving us a quick one? It only takes a minute: ' + reviewUrl();
  }
  var showOldMeetups = false;
  function meetupSections(opts) {
    var now = new Date(), list = (opts && opts.list) || sortedMeetups(), booked = list.filter(function (m) { return m.status === 'booked'; });
    var upcoming = booked.filter(function (m) { return new Date(m.starts_at) >= now; });
    var toClose = booked.filter(function (m) { return new Date(m.starts_at) < now && ((opts && opts.mine) || !forOwnerMeetup(m)); });
    // finished and cancelled meetups only show the last 7 days, so the list never piles up; "Show older" opens the rest
    var finished = list.filter(function (m) { return m.status !== 'booked'; }).reverse(), cutoff = Date.now() - 7 * 86400000;
    var shown = showOldMeetups ? finished.slice(0, 100) : finished.filter(function (m) { return new Date(m.starts_at).getTime() >= cutoff; });
    var done = shown.filter(function (m) { return m.status !== 'cancelled'; }), cancelled = shown.filter(function (m) { return m.status === 'cancelled'; }), older = finished.length - shown.length;
    // 15 Dec: today's meetups come FIRST (Declan had to scroll past old ones), then the old ones that still need an answer, then later days
    var dayOf = function (d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: (profile && profile.timezone) || 'Australia/Brisbane' }); }, todayKey = dayOf(now);
    var today = upcoming.filter(function (m) { return dayOf(m.starts_at) === todayKey; }), later = upcoming.filter(function (m) { return dayOf(m.starts_at) !== todayKey; });
    return (today.length ? '<h2>Today</h2>' + (toClose.length ? '<div class="muted" style="margin:-4px 0 8px">⚠ ' + toClose.length + (toClose.length === 1 ? ' meetup from before needs' : ' meetups from before need') + ' an answer, below.</div>' : '') + today.map(meetupCard).join('') : '') +
      (toClose.length ? '<h2>Needs an answer</h2>' + toClose.map(meetupCard).join('') : '') +
      (later.length || !today.length ? '<h2>' + (today.length ? 'Later' : 'Upcoming') + '</h2>' + (later.length ? later.map(meetupCard).join('') : '<div class="empty">No meetups booked.</div>') : '') +
      (done.length ? '<details class="fold"' + (showOldMeetups ? ' open' : '') + '><summary>✓ Done' + (showOldMeetups ? '' : ' · last 7 days') + ' <b>' + done.length + '</b></summary>' + done.map(meetupCard).join('') + '</details>' : '') +
      (cancelled.length ? '<details class="fold"><summary>Cancelled' + (showOldMeetups ? '' : ' · last 7 days') + ' <b>' + cancelled.length + '</b></summary>' + cancelled.map(meetupCard).join('') + '</details>' : '') +
      (older > 0 || showOldMeetups ? '<div style="margin-top:12px"><button type="button" class="link" id="moldtoggle">' + (showOldMeetups ? 'Hide older meetups' : 'Show ' + older + ' older') + '</button></div>' : '');
  }
  function bindMeetupActions() {
    if ($('moldtoggle')) $('moldtoggle').onclick = function () { showOldMeetups = !showOldMeetups; go(current, undefined, true); };
    all('[data-mlog]').forEach(function (b) { b.onclick = function () { var i = b.getAttribute('data-mitem'); startLogFromMeetup(b.getAttribute('data-mlog'), i === null ? null : +i); }; });
    all('[data-mans]').forEach(function (b) {
      b.onclick = function () {
        var st = b.getAttribute('data-mans'), id = b.getAttribute('data-id'), mm = meetups.filter(function (x) { return x.id === id; })[0], sl = isSale(mm), soldCents = null;
        if (sl && st === 'bought') {
          var pr = prompt('What did it sell for? ($)', String(Math.round((mm.quoted_max_cents || 0) / 100)));
          if (pr === null) return;
          soldCents = Math.round(parseFloat(String(pr).replace(/[^\d.]/g, '')) * 100);
          if (!(soldCents > 0)) { alert('Type the price it sold for, like 400.'); return; }
        } else if (st === 'booked') {
          if (!confirm('Did they turn up after all? This puts the booking back so you can log what you bought.')) return;
        } else if (!confirm(sl ? (st === 'bought' ? 'Mark this phone as sold?' : st === 'no_sale' ? 'Mark this as No sale (you met but they didn’t buy)?' : 'Mark this as No show (the buyer didn’t turn up)?') : (st === 'bought' ? 'Mark this meetup as bought?' : st === 'no_sale' ? 'Mark this as No sale (you met but didn’t buy)?' : 'Mark this as No show (the seller didn’t turn up)?'))) return;
        queue.push({ kind: 'meetup', id: id, patch: soldCents ? { status: st, quoted_min_cents: soldCents, quoted_max_cents: soldCents } : { status: st } }); setQueue(queue); syncQueue(); go(isOwner() ? current : 'meetups', undefined, true);
      };
    });
    all('[data-resched]').forEach(function (b) {
      b.onclick = function () {
        var note = prompt('What did the seller ask for? For example “Thursday after 3pm” or “same time tomorrow”. Leave blank if they didn’t say.', '');
        if (note === null) return;
        queue.push({ kind: 'meetup', id: b.getAttribute('data-resched'), patch: { reschedule_requested_at: new Date().toISOString(), reschedule_note: String(note).trim().slice(0, 200) || null } });
        setQueue(queue); syncQueue(); go(isOwner() ? current : 'meetups', undefined, true);
      };
    });
    all('[data-reschedclear]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Cancel the reschedule request? The meetup stays as booked.')) return;
        queue.push({ kind: 'meetup', id: b.getAttribute('data-reschedclear'), patch: { reschedule_requested_at: null, reschedule_note: null } });
        setQueue(queue); syncQueue(); go('meetups', undefined, true);
      };
    });
    all('[data-revdone]').forEach(function (b) {
      b.onclick = function () { queue.push({ kind: 'meetup', id: b.getAttribute('data-revdone'), patch: { review_sent_at: new Date().toISOString(), review_how: 'asked' } }); setQueue(queue); syncQueue(); go('meetups', undefined, true); };
    });
    all('[data-revtext]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-revtext'), m = allMeetups().filter(function (x) { return x.id === id; })[0];
        if (!m || !reviewUrl()) return;
        queue.push({ kind: 'meetup', id: id, patch: { review_sent_at: new Date().toISOString(), review_how: 'texted' } }); setQueue(queue); syncQueue();
        if (m.seller_contact) window.location.href = smsTo(telFor(m.seller_contact), reviewText(m));
        else if (navigator.share) navigator.share({ title: 'Leave us a review', text: reviewText(m) }).catch(function () { /* cancelled */ });
        else try { navigator.clipboard.writeText(reviewText(m)); alert('Copied. Paste it to the seller.'); } catch (e) { alert(reviewText(m)); }
        setTimeout(function () { go('meetups', undefined, true); }, 400);
      };
    });
    all('[data-medit]').forEach(function (b) { b.onclick = function () { go(isVA() ? 'vabook' : isOwner() ? 'obook' : 'pbook', b.getAttribute('data-medit')); }; });
    all('[data-mmove]').forEach(function (b) { b.onclick = function () { var mv = meetups.filter(function (x) { return x.id === b.getAttribute('data-mmove'); })[0]; if (mv) moveSheet(mv); }; });
    all('[data-mrebook]').forEach(function (b) {
      b.onclick = function () {
        var m = meetups.filter(function (x) { return x.id === b.getAttribute('data-mrebook'); })[0]; if (!m) return;
        window.__bookFor = forOwnerMeetup(m) ? 'me' : null; window.__bookKindNext = m.kind === 'sell' ? 'sell' : (m.via === 'marketplace' ? 'buy_mp' : 'buy');
        if (!forOwnerMeetup(m)) { viewing = m.partner_id; save('viewing', viewing); }
        window.__bookPrefill = { sn: m.seller_name || '', sc: m.seller_contact || '', sl: /for you to choose|tbc|to be confirmed/i.test(m.location || '') ? '' : (m.location || ''), sx: m.notes || '', phone: { model: m.model, issues: m.issues || '', quoted_min_cents: m.quoted_min_cents, quoted_max_cents: m.quoted_max_cents } };
        go('obook');
      };
    });
    all('[data-mcancel]').forEach(function (b) {
      b.onclick = async function () {
        var cm = meetups.filter(function (x) { return x.id === b.getAttribute('data-mcancel'); })[0];
        if (!confirm(isSale(cm) ? 'Cancel this sale? The buyer is not told, so message them first.' : 'Cancel this meetup? It disappears from their calendar.')) return;
        if (!navigator.onLine) { alert('You need signal to do that.'); return; }
        var r = await sb.from('partner_meetups').update({ status: 'cancelled' }).eq('id', b.getAttribute('data-mcancel')).select('id');
        if (r.error) { alert('Couldn’t cancel: ' + r.error.message); return; }
        await refreshPhones(); go(isVA() ? 'vameetups' : isOwner() ? 'omeetups' : 'meetups', undefined, true);
      };
    });
  }
  // Declan has the seller on the phone: pick the new time there and then, the booking moves and Ethan is told
  function moveSheet(m) {
    var tz = profile.timezone || 'Australia/Brisbane', slots = nextSlots(m.partner_id, m.id, null, 3, 2);
    var box = sheet('<h1>New time</h1><div class="card"><b>' + esc(m.seller_name) + '</b><div class="muted" style="margin:4px 0 10px">Ask while you’ve got them on the phone. 1 pm first.</div><div class="chips">' +
      slots.map(function (o) { return '<button type="button" class="chip" data-slot="' + o.day + 'T' + hmInput(o.min) + '">' + esc(o.label) + '</button>'; }).join('') +
      '</div><label>Or another time</label><input id="mvw" type="datetime-local"><div class="err" id="mverr"></div></div><button type="button" id="mvsave">Lock it in</button><div class="gap"></div><button type="button" class="secondary" id="mvcancel">Cancel</button>');
    all('[data-slot]', box).forEach(function (b) { b.onclick = function () { box.querySelector('#mvw').value = b.getAttribute('data-slot'); all('[data-slot]', box).forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    box.querySelector('#mvcancel').onclick = function () { box.remove(); };
    box.querySelector('#mvsave').onclick = async function () {
      var v = box.querySelector('#mvw').value, err = box.querySelector('#mverr'), at = v ? zonedToUtc(v, tz) : null;
      if (!at || at.getTime() <= Date.now()) { err.textContent = 'Pick a time that is still to come.'; return; }
      if (!navigator.onLine) { err.textContent = 'You need signal to do that.'; return; }
      this.disabled = true;
      var r = await sb.rpc('partner_move_meetup', { p_id: m.id, p_starts: at.toISOString() });
      if (r.error) { err.textContent = 'Couldn’t move it: ' + r.error.message; this.disabled = false; return; }
      await refreshPhones(); box.remove(); go('meetups', undefined, true);
      var moved = meetups.filter(function (x) { return x.id === m.id; })[0] || Object.assign({}, m, { starts_at: at.toISOString() });
      askConfirm(moved.seller_name, moved.seller_contact, bookedText(moved), bookedKey(moved));
    };
  }
  function startLogFromMeetup(id, item) {
    var m = meetups.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    if (draft && draft.model && !confirm('You have another phone half-logged. Replace it with this one?')) return;
    draft = newDraft(); draft.meetupId = id;
    var one = phonesOf(m) && item !== null && item !== undefined ? phonesOf(m)[item] : null;
    if (one) draft.meetupItem = item;
    var found = splitModel((one || m).model);
    if (found) { draft.model = found.name; draft.storage = found.gb; }
    draft.quote = quoteText((one || m).quoted_min_cents, (one || m).quoted_max_cents);
    persistDraft(); go('log');
  }
  VIEWS.meetups = function () {
    shell('<h1>Meetups</h1><div id="pushcard"></div>' + '<button class="secondary" id="newsale" style="margin-bottom:10px">＋ Book a sale (a buyer is collecting a phone from you)</button>' + calendarCard() + reviewCard() + meetupSections());
    bindMeetupActions(); renderPushCard();
    if ($('newsale')) $('newsale').onclick = function () { go('pbook'); };
  };
  // partner side: book a SALE (a buyer collects a phone from the partner). Their own booking: reminders and texts are worded for a buyer.
  VIEWS.pbook = function (id) {
    var m = id ? meetups.filter(function (x) { return x.id === id; })[0] : null; bookKind = 'sell';
    var tz = profile.timezone || 'Australia/Brisbane', myId = session && session.user && session.user.id;
    shell('<h1>' + (m ? 'Edit sale' : 'Book a sale') + '</h1><div class="card">' +
      '<div class="hint">A buyer is collecting a phone from you. You get the same reminder alerts as a purchase, and the texts you send are worded for a buyer.</div>' +
      '<label>Buyer’s name</label><input id="sn" autocomplete="off" value="' + esc(m ? m.seller_name : '') + '">' +
      '<label>Buyer’s phone number (needed to book)</label><input id="sc" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 0412 345 678" value="' + esc(m ? m.seller_contact || '' : '') + '">' +
      '<div id="pblocks">' + phoneBlock(m ? m : null) + '</div>' +
      '<label>Date and time</label><input id="sw" type="datetime-local" value="' + (m ? toZonedInput(m.starts_at, tz) : '') + '">' +
      '<label>Where are you meeting?</label><input id="sl" autocomplete="off" placeholder="e.g. Stockland Aitkenvale, food court" value="' + esc(m ? m.location || '' : profile.meet || '') + '">' +
      '<label>Notes (optional)</label><textarea id="sx" rows="2">' + esc(m ? m.notes || '' : '') + '</textarea>' +
      '<div class="err" id="err"></div></div><button id="save">' + (m ? 'Save changes' : 'Book the sale') + '</button><div class="gap"></div><button class="secondary" id="cancel">Cancel</button>');
    bindPhoneBlocks();
    $('cancel').onclick = function () { go('meetups'); };
    $('save').onclick = async function () {
      var list = readPhoneBlocks(), when = $('sw').value ? zonedToUtc($('sw').value, tz) : null, err = '';
      if (!$('sn').value.trim()) err = 'Enter the buyer’s name.';
      else if (String($('sc').value).replace(/\D/g, '').length < 8) err = 'Enter the buyer’s phone number. A sale can’t be booked without it.';
      else if (!list.length || !list[0].model) err = 'Choose the phone model.';
      else if (!list[0].quote) err = 'Enter the price, like 400.';
      else if (!when || isNaN(when)) err = 'Pick the date and time.';
      else if (!$('sl').value.trim()) err = 'Enter where you’re meeting.';
      else if (!navigator.onLine) err = 'You need signal to book a sale.';
      else if (!myId) err = 'You’re not signed in.';
      if (err) { $('err').textContent = err; return; }
      $('save').disabled = true;
      var fields = Object.assign({ seller_name: $('sn').value.trim(), seller_contact: $('sc').value.trim(), starts_at: when.toISOString(), location: $('sl').value.trim(), notes: $('sx').value.trim() || null }, phoneFields(list.slice(0, 1)));
      var r = m ? await sb.from('partner_meetups').update(fields).eq('id', id).select('id') : await sb.from('partner_meetups').insert(Object.assign({ id: uuid(), partner_id: myId, status: 'booked', kind: 'sell' }, fields));
      if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; $('save').disabled = false; return; }
      await refreshPhones(); go('meetups');
    };
  };

  // owner side: book Declan's meetups
  // ---------- Ethan's Today screen: every partner in one place ----------
  function todayData() {
    var now = Date.now(), parts = partnerOptions().concat(partnersList.filter(function (p) { return p.role === 'owner'; })), todo = [], today = [], tomorrow = [], free = [];
    var settled = {}; mintSettled.forEach(function (x) { settled[x.phone_id] = x; });
    var patches = {}; queue.forEach(function (i) { if (i.kind === 'meetup') patches[i.id] = Object.assign(patches[i.id] || {}, i.patch); });
    var list = meetups.map(function (m) { return patches[m.id] ? Object.assign({}, m, patches[m.id]) : m; }).sort(function (x, y) { return new Date(x.starts_at) - new Date(y.starts_at); });
    parts.forEach(function (p) {
      var first = String(p.name).split(' ')[0], tz = p.timezone || 'Australia/Brisbane';
      var mine = list.filter(function (m) { return m.partner_id === p.id; }), phones = serverPhones.filter(function (x) { return x.partner_id === p.id; }), batches = serverBatches.filter(function (x) { return x.partner_id === p.id; });
      var d0 = dayKey(0, tz), d1 = dayKey(1, tz);
      mine.forEach(function (m) {
        if (m.status === 'cancelled') return;
        var mz = meetTz(m.location, tz), k = new Date(m.starts_at).toLocaleDateString('en-CA', { timeZone: mz }), row = { m: m, p: p, first: first, tz: mz };
        if (k === d0) today.push(row); else if (k === d1) tomorrow.push(row);
        if (m.status === 'booked' && !m.reschedule_requested_at && now - new Date(m.starts_at).getTime() >= 30 * 60000 && now - new Date(m.starts_at).getTime() < 4 * 86400000) todo.push({ p: p, view: 'omeetups', text: first + ': no result yet for ' + m.seller_name + ' (' + fmtWhen(m.starts_at, p.id, m.location) + ')' });
        if (m.status === 'booked' && m.reschedule_requested_at) todo.push({ p: p, view: 'omeetups', sm: m, why: 'resched', text: first + ': ' + m.seller_name + ' wants to reschedule' });
      });
      // a no-show in the last 3 days with no new booking for the same seller: keep it on the to-do list until Ethan rebooks (or it ages out)
      mine.forEach(function (m) {
        if (m.status !== 'no_show' || p.role === 'owner' || now - new Date(m.starts_at).getTime() > 3 * 86400000) return;
        var again = mine.some(function (x) { return x.id !== m.id && x.status === 'booked' && x.seller_contact === m.seller_contact; });
        if (!again) todo.push({ p: p, view: 'omeetups', sm: m, why: 'noshow', text: first + ': ' + m.seller_name + ' didn’t turn up. Send the reschedule text or rebook' });
      });
      if (p.role === 'owner') return; // Ethan's own meetups only: no parcels, statement or free times for him
      var inHand = phones.filter(function (x) { return ships(x) && x.status !== 'received'; });
      batches.forEach(function (b) {
        if (b.received_at) return;
        todo.push({ p: p, view: 'oship', text: b.posted_at ? first + '’s parcel is on the way. Mark it received when it arrives' : b.label_sent_at ? first + ' has a label but hasn’t posted yet' : first + ' is waiting for a label' });
      });
      var loose = inHand.filter(function (x) { return !x.batch_id; });
      if (loose.length) todo.push({ p: p, view: 'phones', text: first + ' has ' + loose.length + (p.funded ? (loose.length === 1 ? ' phone' : ' phones') : (loose.length === 1 ? ' damaged phone' : ' damaged phones')) + ' you don’t have yet' });
      if (p.funded) { var ff = fundsFor(p); if (ff.owed > 0) todo.push({ p: p, view: 'ostatement', text: 'You owe ' + first + ' ' + money(ff.owed) + ' in fees. He holds ' + money(ff.holding) + ' of your cash' }); }
      else if (ownerData.ff && ownerData.ff.length) {
        var st = S.statement(S.currentPeriodIndex(now), { payOnArrival: !!p.pay_on_arrival, settled: settled, phones: withPickupFees(phones), batches: batches, payments: payments, valuations: valuationMap(), ff: ownerData.ff, deds: catalogue.deds, bands: ownerData.bands, settings: ownerSettings() });
        if (st.net > 0) todo.push({ p: p, view: 'ostatement', text: 'You owe ' + first + ' ' + money(st.net) });
        else if (st.net < 0) todo.push({ p: p, view: 'ostatement', text: first + ' owes you ' + money(-st.net) });
      }
      var recent = mine.some(function (m) { return now - new Date(m.starts_at).getTime() < 14 * 86400000; }), a0 = availFor(p, d0), a1 = availFor(p, d1);
      if (recent || a0 || a1) free.push({ p: p, first: first, a0: a0, a1: a1 });
    });
    var byTime = function (x, y) { return new Date(x.m.starts_at) - new Date(y.m.starts_at); };
    return { todo: todo, today: today.sort(byTime), tomorrow: tomorrow.sort(byTime), free: free };
  }
  // ---------- Ethan: copy-and-paste messages ----------
  var COPIES = [];
  function copyCard(label, text, ready) {
    COPIES.push(text);
    return '<div class="card"><b>' + esc(label) + '</b><div style="margin:6px 0 10px;white-space:pre-wrap;overflow-wrap:anywhere">' + esc(text) + '</div><button class="small" data-copyi="' + (COPIES.length - 1) + '"' + (ready === false ? ' disabled' : '') + '>' + (ready === false ? 'Fill in the box above first' : 'Copy') + '</button></div>';
  }
  function bindCopies() {
    all('[data-copyi]').forEach(function (b) { b.onclick = function () { copyText(COPIES[+b.getAttribute('data-copyi')]); b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); }; });
  }
  var msgFill = { spot: null, time: '', range: '', offer: '', faults: '' }, msgGroup = 'Start';
  VIEWS.omsgs = function () {
    var C = window.VACORE; COPIES = [];
    if (!C) { shell('<h1>Seller messages</h1><div class="empty">Close and reopen the app once, then try again.</div>'); return; }
    var townsville = partnerOptions().filter(function (p) { return p.city_name === 'Townsville'; })[0];
    if (msgFill.spot === null) msgFill.spot = (townsville && townsville.meet_location) || '';
    var range = msgFill.range.replace(/[^\d-]/g, '').split('-').filter(Boolean);
    var quote = range.length === 2 ? '$' + range[0] + '-$' + range[1] : range.length === 1 ? '$' + range[0] : '';
    var vals = { spot: msgFill.spot, time: msgFill.time, offer: msgFill.offer.replace(/\D/g, ''), price: msgFill.offer ? '$' + msgFill.offer.replace(/\D/g, '') : '', review: (settings && settings.review_url) || '' };
    var groups = C.LIB.map(function (g) { return g.group; });
    var cards = '';
    if (msgGroup === 'Quote') {
      cards = copyCard('Quote, good condition', 'Hey mate, we’d usually be around ' + (quote || '$___') + ' for that model if the rest is in good condition. Would that work for you?', !!quote) +
        copyCard('Quote with faults', 'Hey mate, we’d usually be around ' + (quote || '$___') + ' for that model taking into account the ' + (msgFill.faults || '___') + '. Would that work for you?', !!quote && !!msgFill.faults);
    } else {
      var g = C.LIB.filter(function (x) { return x.group === msgGroup; })[0] || C.LIB[0];
      cards = g.items.map(function (it) { return copyCard(it.l, C.fill(it.t, vals), !C.missing(it, vals).length); }).join('');
    }
    var field = function (id, label, value, ph) { return '<label>' + label + '</label><input id="' + id + '" autocomplete="off" value="' + esc(value) + '" placeholder="' + esc(ph) + '">'; };
    shell('<h1>Seller messages</h1><div class="chips" style="margin-bottom:12px">' + groups.map(function (n) { return '<button type="button" class="chip' + (n === msgGroup ? ' on' : '') + '" data-mg="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>' +
      '<details class="card"' + (msgGroup === 'Quote' ? ' open' : '') + '><summary><b>Fill-ins (spot, time, price)</b></summary>' + field('f_spot', 'Meeting spot', msgFill.spot, 'e.g. Cambridge Park') + field('f_range', 'Quote ($)', msgFill.range, 'e.g. 150-210') + field('f_faults', 'Faults (for the quote)', msgFill.faults, 'e.g. cracked back, bad battery') + field('f_time', 'Time you are offering', msgFill.time, 'e.g. 4:15pm') + field('f_offer', 'Offer or price ($)', msgFill.offer, 'e.g. 220') + '</details>' +
      cards + '<div class="gap"></div><button class="secondary" id="back">Back to Today</button>');
    bindCopies();
    all('[data-mg]').forEach(function (b) { b.onclick = function () { msgGroup = b.getAttribute('data-mg'); go('omsgs', undefined, true); }; });
    [['f_spot', 'spot'], ['f_range', 'range'], ['f_faults', 'faults'], ['f_time', 'time'], ['f_offer', 'offer']].forEach(function (f) { var el = $(f[0]); el.onchange = function () { msgFill[f[1]] = el.value.trim(); go('omsgs', undefined, true); }; });
    $('back').onclick = function () { go('otoday'); };
  };
  // ---------- Ethan: partner outreach (the wording comes from the private database, not from this file) ----------
  VIEWS.ooutreach = function () {
    var d = ownerPages.outreach; COPIES = [];
    if (!d) { shell('<h1>Partner outreach</h1><div class="empty">Not loaded yet. Open this once with signal.</div><div class="gap"></div><button class="secondary" id="back">Back to Today</button>'); $('back').onclick = function () { go('otoday'); }; return; }
    var list = function (tag, items) { return items && items.length ? '<' + tag + ' style="padding-left:20px;margin:6px 0">' + items.map(function (x) { return '<li style="margin:6px 0;overflow-wrap:anywhere">' + esc(x) + '</li>'; }).join('') + '</' + tag + '>' : ''; };
    shell('<h1>' + esc(d.title) + '</h1><div class="tip">' + esc(d.intro) + '</div>' + d.sections.map(function (s) {
      var body = list('ol', s.numbered) + list('ul', s.bullets);
      return '<h2>' + esc(s.title) + '</h2>' + (s.copy || []).map(function (c) { return copyCard(c.label, c.text); }).join('') + (body ? '<div class="card">' + body + '</div>' : '');
    }).join('') + '<div class="gap"></div><button id="askit">Ask the AI about this</button><div class="gap"></div><button class="secondary" id="back">Back to Today</button>');
    bindCopies();
    $('askit').onclick = function () { go('ask'); };
    $('back').onclick = function () { go('otoday'); };
  };

  // ---------- Ethan: broken phones found by the Pi scraper (HQ buzzes only for the worth-it ones, see deals-rule.js) ----------
  function dealMoney(n) { return n == null ? '?' : (Math.round(+n) < 0 ? '-$' : '$') + Math.abs(Math.round(+n)).toLocaleString('en-AU'); }
  function dealAgo(iso) {
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 2) return 'just now'; if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60); if (h < 24) return h + ' hr ago';
    var d = Math.round(h / 24); return d + (d === 1 ? ' day ago' : ' days ago');
  }
  var DH = { ic: ic, esc: esc, money: dealMoney, ago: dealAgo, booked: function (d) {
    var who = String(d.seller_name || '').trim().toLowerCase(); if (!who) return '';
    var m = meetups.filter(function (x) { return x.status === 'booked' && !isSale(x) && String(x.seller_name || '').trim().toLowerCase() === who; }).sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); })[0];
    return m ? '<div class="muted">' + esc(fmtWhen(m.starts_at, m.partner_id, m.location)) + '</div>' + dealLines(m) : '';
  } };
  // a listing nobody touched for 8 hours is probably sold (Ethan's own taps: sold ones were found sold 4 to 10 hours after the alert): it moves out of the lists so they only show what is still worth a message
  function dealStale(d) { return Date.now() - new Date(d.found_at).getTime() > 8 * 3600000; }
  // phones Ethan never buys (iCloud / Activation locked, or will not turn on) are kept in the database but never shown
  function dealUnbuyable(d) { return !!(window.DealsRule && (window.DealsRule.isLocked(d) || window.DealsRule.isDead(d) || (d.asking != null && Number(d.asking) < 40))); }
  function dealBroken(d) { return window.DealsRule ? window.DealsRule.isBroken(d) && !dealUnbuyable(d) : d.kind === 'damaged'; }
  // 16 Dec: separate categories like the broken ones. Mint = a clean phone at or near max buy; Console = a PS5 / Xbox / Switch at or near walk-away.
  function dealMint(d) { return !!(window.DealsRule && window.DealsRule.isMint(d) && !window.DealsRule.isConsole(d) && !dealUnbuyable(d)); }
  function dealConsole(d) { return !!(window.DealsRule && window.DealsRule.isMint(d) && window.DealsRule.isConsole(d) && !dealUnbuyable(d)); }
  function dealAny(d) { return dealBroken(d) || dealMint(d) || dealConsole(d); }
  function dealHot(d) { return d.hot === true || (d.hot === undefined && window.DealsRule && window.DealsRule.isHot(d)); }
  // finished listings Ethan acted on; ones the system hid itself (phone shops, models he does not buy) are not history he wants to see
  function dealDone(d) { return ['bought', 'skipped', 'gone'].indexOf(d.status) > -1 && !/^(auto-hidden|Phone shop)/.test(d.notes || ''); }
  function dealActive(d) { return d.status === 'messaged' || d.status === 'replied' || d.status === 'booked' || (d.status === 'new' && !!d.opened_at && !dealUnbuyable(d)); }
  function dealFresh(d) { return d.status === 'new' && !dealStale(d) && !d.availability && !dealUnbuyable(d); }
  // the card at the top of Today: the broken phones worth a message, right there
  function freshDeals() {
    return deals.filter(function (d) { return dealAny(d) && d.status === 'new' && !d.availability && Date.now() - new Date(d.found_at).getTime() < 8 * 3600000; })
      .sort(function (a, b) { return (dealHot(b) ? 1 : 0) - (dealHot(a) ? 1 : 0) || new Date(b.found_at) - new Date(a.found_at); });
  }
  function dealsCard() {
    var fresh = freshDeals();
    var nB = fresh.filter(dealBroken).length, nM = fresh.filter(dealMint).length, nC = fresh.filter(dealConsole).length;
    var last = deals.filter(dealAny).sort(function (a, b) { return new Date(b.found_at) - new Date(a.found_at); })[0];
    var rows = fresh.slice(0, 3).map(function (d) { return window.DealsUI.row(d, DH); }).join('');
    var active = deals.filter(function (d) { return dealAny(d) && dealActive(d) && !d.availability && Date.now() - new Date(d.found_at).getTime() < 7 * 86400000; });
    var activeLine = active.length ? '<div class="dl-active" data-openactive="1"><b>' + active.length + ' in progress:</b> ' + esc(active.slice(0, 3).map(function (d) { return (d.seller_name || 'Seller').split(' ')[0] + ' (' + String(d.model || 'iPhone').replace('iPhone ', '') + ')'; }).join(', ')) + (active.length > 3 ? ' + ' + (active.length - 3) + ' more' : '') + ' ›</div>' : '';
    return '<div class="card dl" data-opendeals="1"><div class="row between"><b style="font-size:18px">Deals</b><span class="pill ' + (fresh.length ? 'bought' : 'kept') + ' fixed">' + (fresh.length ? fresh.length + ' new' : 'none right now') + '</span></div>' + (fresh.length ? '<div class="muted" style="margin-top:4px">' + [nB ? nB + ' broken' : '', nM ? nM + ' mint' : '', nC ? nC + (nC === 1 ? ' console' : ' consoles') : ''].filter(Boolean).join(' · ') + '</div>' : '') +
      (rows || '<div class="muted" style="margin-top:8px">Nothing new in the last day.' + (last ? ' Last one ' + esc(dealAgo(last.found_at)) + '.' : '') + '</div>') +
      (fresh.length > 3 ? '<div class="muted" style="margin-top:6px">+ ' + (fresh.length - 3) + ' more</div>' : '') + activeLine + '<div class="muted" style="margin-top:8px">Tap to see them all ›</div></div>';
  }
  function dealName(d) { return [d.model || d.title || 'iPhone', d.storage_gb ? d.storage_gb + 'GB' : ''].filter(Boolean).join(' '); }
  // inPlace: keep the card where it is (redrawn with its new buttons) instead of redrawing the whole list, so after "I sent it" the chase reminder buttons are right there
  async function setDeal(id, patch, inPlace) {
    var d = deals.filter(function (x) { return x.listing_id === id; })[0]; if (!d) return;
    var old = {}; Object.keys(patch).forEach(function (k) { old[k] = d[k]; d[k] = patch[k]; });
    save('deals', deals);
    var redraw = function () {
      var el = document.getElementById('dl-' + id);
      if (inPlace && el) { var tmp = document.createElement('div'); tmp.innerHTML = window.DealsUI.card(d, DH, dealHot(d)); var fresh = tmp.firstChild; el.parentNode.replaceChild(fresh, el); bindDealCard(fresh); }
      else go(DEALS_APP ? (isDealView(current) ? current : 'dnew') : current === 'dcard' ? 'dcard' : 'odeals', undefined, true);
    };
    redraw();
    if (DEALS_APP && patch.status && patch.status !== 'new') clearSentAsk(id);
    var r = await sb.from('deals').update(patch).eq('listing_id', id);
    if (r.error) { Object.keys(old).forEach(function (k) { d[k] = old[k]; }); save('deals', deals); go(DEALS_APP ? (isDealView(current) ? current : 'dnew') : current === 'dcard' ? 'dcard' : 'odeals', undefined, true); alert('Could not save that. Check your signal and try again.'); }
  }
  // scroll to a deal card and flash it (a notification tap lands on the exact phone)
  // which list holds a given listing right now
  function filterFor(d) {
    if (!dealAny(d)) return 'other';
    if (dealFresh(d) || dealActive(d)) return dealMint(d) ? 'mint' : dealConsole(d) ? 'console' : 'all';
    return ['bought', 'skipped', 'gone'].indexOf(d.status) > -1 ? 'done' : 'old';
  }
  function focusDealCard(id) {
    var tries = 0, switched = false, t = setInterval(function () {
      var el = document.getElementById('dl-' + id); tries++;
      if (el) { clearInterval(t); el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 2500); return; }
      // the listing arrived after the screen opened and is not in the list showing: switch to the list that has it
      var d = deals.filter(function (x) { return x.listing_id === id; })[0];
      if (d && !switched && current === 'odeals') { var f = filterFor(d); if (f !== dealFilter) { switched = true; dealFilter = f; dealCity = 'all'; go('odeals', undefined, true); } }
      if (tries > 40) clearInterval(t);
    }, 300);
  }
  function bindDealCard(root) {
    var find = function (id) { return deals.filter(function (x) { return x.listing_id === id; })[0]; };
    all('[data-dgo]', root).forEach(function (b) {
      // a real link: iOS can hand a tapped link to the Facebook app, which a scripted window.open could not. Copy the opener, then let the tap follow the link.
      if (b.__dgo) return; b.__dgo = 1;
      b.addEventListener('click', function () {
        var d = find(b.getAttribute('data-dgo')); if (!d) return;
        var box = b.closest('.dc').querySelector('[data-dmsg]'), text = box ? box.textContent : '';
        if (text) copyText(text);
        if (DEALS_APP && d.status === 'new') save('dealsAsk', { id: d.listing_id, t: Date.now() });
        if (!d.opened_at) { d.opened_at = new Date().toISOString(); save('deals', deals); sb.from('deals').update({ opened_at: d.opened_at }).eq('listing_id', d.listing_id).then(function () {}); }
      });
    });
    all('[data-offer]', root).forEach(function (b) {
      b.onclick = function () {
        var c = b.closest('.dc'), id = c.id.replace(/^dl-/, ''), d = find(id); if (!d) return;
        d.message = window.DealsUI.stepOffer(d.message || '', +b.getAttribute('data-offer')); d.suggested_offer = null; // in this screen only, not saved
        var tmp = document.createElement('div'); tmp.innerHTML = window.DealsUI.card(d, DH, dealHot(d)); var fresh = tmp.firstChild;
        c.parentNode.replaceChild(fresh, c); bindDealCard(fresh);
      };
    });
    all('[data-ds]', root).forEach(function (b) { b.onclick = function () {
      var x = b.getAttribute('data-ds').split('|'), now = new Date().toISOString(), patch = { status: x[1], status_at: now };
      var col = { messaged: 'messaged_at', replied: 'replied_at', booked: 'booked_at', bought: 'bought_at' }[x[1]]; if (col) patch[col] = now;
      var dd = find(x[0]), prevP = dd ? { status: dd.status, status_at: dd.status_at } : null;
      if (dd && col) prevP[col] = dd[col] || null;
      setDeal(x[0], patch, DEALS_APP ? current === 'dcard' : ['messaged', 'replied', 'booked'].indexOf(x[1]) > -1);
      if (DEALS_APP && current !== 'dcard' && prevP) toastUndo({ messaged: 'Moved to Chasing', replied: 'Marked as replied', booked: 'Marked as booked', bought: 'Marked as bought ✓', skipped: 'Skipped', gone: 'Marked as gone', 'new': 'Put back in New' }[x[1]] || 'Saved', function () { setDeal(x[0], prevP); });
    }; });
    all('[data-dbook]', root).forEach(function (b) {
      b.onclick = function () {
        var d = find(b.getAttribute('data-dbook')); if (!d) return;
        var tv = /townsville/i.test(d.city || ''), faults = (Array.isArray(d.faults) ? d.faults : []).filter(function (f) { return !/battery health flagged/i.test(f); }).join(', ');
        window.__bookFor = null;
        if (window.DealsRule && window.DealsRule.isConsole(d) && window.CONSOLES && window.CONSOLES.bookFromDeal(d)) return;
        if (tv) { var dp = partnerOptions().filter(function (p) { return /townsville/i.test((p.price_city || '') + ' ' + (p.city_name || '')); })[0]; if (dp) { viewing = dp.id; save('viewing', viewing); } } else window.__bookFor = 'me';
        window.__bookKindNext = 'buy_mp';
        var offer = d.suggested_offer ? Number(d.suggested_offer) : null;
        // the quote on the booking is the most Declan may pay, so his Log screen lets him enter the agreed price (and he can pay less)
        window.__bookPrefill = { pickup: tv, suburb: tv ? String(d.suburb || '').replace(/^~/, '') : '', sn: d.seller_name || '', phone: { model: (d.model || '') + (d.storage_gb ? ' ' + d.storage_gb + 'GB' : ''), issues: faults, quoted_min_cents: offer ? offer * 100 : null, quoted_max_cents: offer ? offer * 100 : null },
          sx: tv ? 'Ethan agreed up to $' + (offer || '?') + ' on Facebook' + (faults ? ' for: ' + faults : '') + '. Pay less if you can: get it as cheap as you can and take money off for anything wrong. Never pay more than $' + (offer || '?') + '. The main thing is to get the phone.' + (d.drive_min != null ? ' Your pickup fee for this one: $' + window.DealsUI.pickupFee(d) + '.' : '') + ' ' + d.url
            : 'Facebook: ' + dealName(d) + (offer ? ', offered $' + offer : '') + '. ' + d.url };
        go('obook');
      };
    });
    all('[data-dfollow]', root).forEach(function (b) {
      var taps = 0;
      b.onclick = function () { var d = find(b.getAttribute('data-dfollow')); if (!d) return; copyText(window.DealsUI.followUp(d, taps++)); b.textContent = '✓ Copied. Tap again for a different one'; };
    });
    all('[data-dblock]', root).forEach(function (b) {
      b.onclick = async function () {
        var d = find(b.getAttribute('data-dblock')); if (!d || !d.seller_name) return;
        if (!confirm('Never alert you for ' + d.seller_name + ' again, and hide all their listings?\n\nOnly do this for phone shops.')) return;
        var cur = (ownerData.settings || {}).deals_blocked_sellers, list = []; try { list = JSON.parse(cur || '[]'); } catch (e) { list = []; }
        if (list.indexOf(d.seller_name) < 0) list.push(d.seller_name);
        var r = await sb.from('owner_settings').upsert({ key: 'deals_blocked_sellers', value: JSON.stringify(list) }, { onConflict: 'key' });
        if (r.error) { alert('Could not save that. Check your signal and try again.'); return; }
        ownerData.settings = Object.assign({}, ownerData.settings, { deals_blocked_sellers: JSON.stringify(list) });
        deals.filter(function (x) { return x.seller_name === d.seller_name && x.status === 'new'; }).forEach(function (x) { setDeal(x.listing_id, { status: 'skipped', status_at: new Date().toISOString(), notes: 'Phone shop (blocked)' }); });
      };
    });
    all('[data-dsub]', root).forEach(function (i) {
      i.onchange = async function () {
        var d = find(i.getAttribute('data-dsub')); if (!d) return;
        var sub = i.value.trim(), patch = { suburb: sub || null, drive_km: null, drive_min: null };
        if (sub && /^(brisbane|townsville)$/i.test(d.city || '')) {
          try { var r = await sb.functions.invoke('drive', { body: { suburb: sub, city: String(d.city).toLowerCase() } }); if (r && r.data && r.data.found) { patch.drive_km = r.data.km; patch.drive_min = r.data.min; } } catch (e) { /* the suburb is still saved */ }
        }
        setDeal(d.listing_id, patch, true);
      };
    });
    all('[data-dnote]', root).forEach(function (i) { i.onchange = function () { setDeal(i.getAttribute('data-dnote'), { notes: i.value.trim() || null }); }; });
    all('[data-dremind]', root).forEach(function (b) {
      b.onclick = async function () {
        var x = b.getAttribute('data-dremind').split('|'), d = find(x[0]); if (!d) return;
        var at = new Date(Date.now() + 3 * 3600000);
        // 9am Brisbane (11pm UTC the day before), even when the phone is on overseas time
        if (x[1] !== '3h') { var b10 = new Date(Date.now() + 10 * 3600000); at = new Date(Date.UTC(b10.getUTCFullYear(), b10.getUTCMonth(), b10.getUTCDate() + (x[1] === '2d' ? 2 : 1), -1)); }
        var first = d.seller_name ? String(d.seller_name).split(' ')[0] : 'the seller';
        var r = await sb.from('owner_reminders').insert({ remind_at: at.toISOString(), title: 'Chase ' + first + ' · ' + dealName(d), body: (d.notes ? d.notes + '. ' : '') + 'Check if ' + first + ' replied, or message them again. ' + String(d.url || '').replace(/^https:\/\/(www\.)?/, ''), url: './hq.html?go=deals&l=' + encodeURIComponent(d.listing_id) });
        b.textContent = r.error ? 'Could not set it' : 'Reminder set ✓'; b.disabled = !r.error;
      };
    });
  }
  // ======== The Deals app screens (19 Dec): New / Chasing / Book / History / More ========
  var DEAL_VIEWS = ['odeals', 'dnew', 'dchase', 'dhist', 'dmore', 'dcard'];
  function isDealView(v) { return DEAL_VIEWS.indexOf(v) > -1; }
  var dealsLoaded = deals.length > 0, alertBad = false, histFilter = 'bought', shownMore = {};
  var CHASE_AFTER = 3 * 3600000, newest = function (a, b) { return new Date(b.found_at) - new Date(a.found_at); };
  function mutedNow() { return (ownerData.settings || {}).deals_alerts === 'off'; }
  function dealTab(d) { return dealActive(d) ? 'dchase' : dealDone(d) ? 'dhist' : 'dnew'; }
  function lastTouch(d) { return new Date(d.messaged_at || d.status_at || d.opened_at || d.found_at).getTime(); }
  // needs a move from you: they replied, you sent it over 3 hours ago with no reply, or you opened it and never marked it sent
  function needsChase(d) { return d.status === 'replied' || (d.status === 'messaged' && Date.now() - lastTouch(d) > CHASE_AFTER) || (d.status === 'new' && !!d.opened_at); }
  function chaseCount() { return deals.filter(function (d) { return dealActive(d) && needsChase(d) && Date.now() - new Date(d.found_at).getTime() < 10 * 86400000; }).length; }
  function fillOpener(d) { if (d.message && d.status === 'new' && window.DealsUI.tidyOpener) d.message = window.DealsUI.tidyOpener(d.message); if (!d.message && d.status === 'new' && dealBroken(d) && window.DealsUI.fallbackMessage) { var m = window.DealsUI.fallbackMessage(d); if (m) { d.message = m; d.message_fallback = true; } } }
  function fallbackFill() { deals.forEach(fillOpener); }
  function dealsHead(title, sub, noStrip) { return '<div class="dl-head"><h1>' + title + '</h1><button type="button" class="dl-ref" id="drefresh" aria-label="Refresh">↻</button></div>' + (sub ? '<div class="dl-sub">' + sub + '</div>' : '') + (noStrip ? '' : '<div id="dstrip" class="dl-warn" hidden></div>'); }
  function ageText(ms) { var m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : Math.round(m / 1440) + ' days ago'; }
  function bindDealsHead() {
    var r = $('drefresh'); if (r) r.onclick = function () { var b = this; b.classList.add('spin'); Promise.resolve(refreshPhones()).then(function () { setTimeout(function () { b.classList.remove('spin'); softRefresh(); }, 600); }); };
    alertStrip(); updateBadge();
  }
  async function alertProblem() {
    if (mutedNow()) return { msg: 'Deal alerts are switched off. Listings still arrive silently.', more: 'Turn on' };
    if (!pushSupported()) return { msg: '⚠ Open this from its Home Screen icon to get alerts.' };
    if (Notification.permission !== 'granted') return { msg: '⚠ Alerts are off on this phone.', more: 'Fix' };
    try {
      var reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
      if (!sub) { await ensurePush(); sub = await reg.pushManager.getSubscription(); if (!sub) return { msg: '⚠ This phone is not registered for alerts yet.', more: 'Fix' }; }
    } catch (e) { /* leave it */ }
    return null;
  }
  async function alertStrip() {
    var p = await alertProblem(); var was = alertBad; alertBad = !!p; if (was !== alertBad) renderTabs();
    var el = $('dstrip'); if (!el) return;
    if (!p) { el.hidden = true; return; }
    el.hidden = false; el.innerHTML = esc(p.msg) + (p.more ? ' <button type="button" class="link" id="dfixgo">' + esc(p.more) + '</button>' : '');
    if ($('dfixgo')) $('dfixgo').onclick = function () { go('dmore'); };
  }
  // a row of equal buttons with the count on top and the name underneath, so four of them always fit across a small phone
  function seg(items, active, attr) { return '<div class="dc-seg">' + items.map(function (i) { return '<button type="button" class="' + (active === i[0] ? 'on' : '') + '" ' + attr + '="' + i[0] + '"><b>' + (i[3] || '') + i[2] + '</b><span>' + i[1] + '</span></button>'; }).join('') + '</div>'; }
  function moreBtn(key, total, step) { return total > (shownMore[key] || step) ? '<div class="gap"></div><button class="secondary" data-dmore="' + key + '|' + step + '">Show ' + Math.min(step, total - (shownMore[key] || step)) + ' more (' + (total - (shownMore[key] || step)) + ' left)</button>' : ''; }
  function bindMore() { all('[data-dmore]').forEach(function (b) { b.onclick = function () { var x = b.getAttribute('data-dmore').split('|'); shownMore[x[0]] = (shownMore[x[0]] || +x[1]) + +x[1]; go(current, undefined, true); }; }); }
  function dealSearchBox() { return '<input type="search" class="dc-search" id="dsearch" autocomplete="off" placeholder="Search seller, model or suburb">'; }
  function bindDealSearch() {
    var i = $('dsearch'); if (!i) return;
    i.oninput = function () { var q = i.value.trim().toLowerCase(); all('.dc').forEach(function (c) { c.parentNode && (c.style.display = !q || c.textContent.toLowerCase().indexOf(q) > -1 ? '' : 'none'); }); };
  }
  // swipe a card to the left to clear it; up and down still scrolls the page
  function swipeAway(card, done) {
    var x0 = null, y0 = 0, dx = 0, on = false, swallow = false;
    card.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; on = false; swallow = false; }, { passive: true });
    card.addEventListener('touchmove', function (e) {
      if (x0 === null) return;
      var t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
      if (!on) { if (Math.abs(my) > 10) { x0 = null; return; } if (mx > -12) return; on = true; card.style.transition = 'none'; }
      e.preventDefault(); dx = Math.min(0, mx); card.style.transform = 'translateX(' + dx + 'px)'; card.style.opacity = String(Math.max(.35, 1 + dx / 260));
    }, { passive: false });
    var end = function () {
      x0 = null; if (!on) return;
      swallow = true; card.style.transition = 'transform .2s cubic-bezier(.23,1,.32,1), opacity .2s';
      if (dx < -90) { card.style.transform = 'translateX(-110%)'; card.style.opacity = '0'; setTimeout(done, 190); }
      else { card.style.transform = ''; card.style.opacity = ''; }
    };
    card.addEventListener('touchend', end); card.addEventListener('touchcancel', end);
    card.addEventListener('click', function (e) { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true); // a swipe is not a tap
  }
  // one list of everyone still to be sent their booking text (the one with the calendar link); a row goes once it's tapped
  function confirmList() {
    var out = meetups.filter(function (m) {
      if (m.status !== 'booked' || m.reschedule_requested_at || !m.seller_contact || !partnerById(m.partner_id) || !newTexts(m) || new Date(m.starts_at).getTime() < Date.now()) return false;
      try { return !localStorage.getItem(bookedKey(m)); } catch (e) { return true; }
    }).sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
    if (!out.length) return '';
    return '<h2>Calendar links to send (' + out.length + ')</h2><div class="card">' + out.map(function (m) {
      var pt = partnerById(m.partner_id), tz = meetTz(m.location, pt.timezone || 'Australia/Brisbane');
      var when = new Date(m.starts_at).toLocaleString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      return '<div class="oldrow"><span>' + esc(m.seller_name) + '<small>' + esc(when) + ' · ' + esc(pt.role === 'owner' ? 'you' : String(pt.name).split(' ')[0]) + '</small></span><a class="btnlink green sendbk" data-booked="' + bookedKey(m) + '" href="' + smsTo(telFor(m.seller_contact), bookedText(m)) + '">Send</a></div>';
    }).join('') + '</div>';
  }
  function calButton() { return window.HQPLUS ? '<div class="gap"></div><button type="button" class="secondary tocal">Calendar view</button>' : ''; }
  function toastUndo(text, fn) {
    try {
      var old = document.querySelector('.toast'); if (old) old.remove();
      var t = document.createElement('div'); t.className = 'toast toast-undo'; t.setAttribute('role', 'status');
      var sp = document.createElement('span'); sp.textContent = text; var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Undo';
      b.onclick = function () { t.remove(); fn(); }; t.appendChild(sp); t.appendChild(b); document.body.appendChild(t);
      setTimeout(function () { if (t.parentNode) t.remove(); }, 7000);
    } catch (e) { toast(text); }
  }
  // you tapped "Copy opener and open Facebook": when you come back, one tap records that you sent it
  function clearSentAsk(id) { var a = load('dealsAsk', null); if (a && (!id || a.id === id)) save('dealsAsk', null); var el = $('sentask'); if (el && (!id || (a && a.id === id))) el.remove(); }
  function renderSentAsk() {
    var old = $('sentask'); if (old) old.remove();
    var a = load('dealsAsk', null); if (!DEALS_APP || !a) return;
    if (Date.now() - a.t > 45 * 60000) { save('dealsAsk', null); return; }
    var d = deals.filter(function (x) { return x.listing_id === a.id; })[0];
    if (!d || d.status !== 'new') { save('dealsAsk', null); return; }
    if (!session || ['login', 'obook', 'dealsblock'].indexOf(current) > -1) return;
    var first = d.seller_name ? String(d.seller_name).split(' ')[0] : 'the seller';
    var el = document.createElement('div'); el.id = 'sentask'; el.className = 'sentask';
    el.innerHTML = '<div class="sa-t"><b>Did you message ' + esc(first) + '?</b><span>' + esc(dealName(d)) + '</span></div><div class="sa-b"><button type="button" class="small" id="sa-y">✓ Yes, sent</button><button type="button" class="secondary small" id="sa-n">Not yet</button></div>';
    document.body.appendChild(el);
    $('sa-y').onclick = function () { var now = new Date().toISOString(); el.remove(); save('dealsAsk', null); setDeal(d.listing_id, { status: 'messaged', status_at: now, messaged_at: now }, current === 'dcard'); toastUndo('Moved to Chasing', function () { setDeal(d.listing_id, { status: 'new', status_at: d.status_at || null, messaged_at: null }); }); };
    $('sa-n').onclick = function () { el.remove(); save('dealsAsk', null); };
  }
  function funnelHtml() {
    var cut = Date.now() - 14 * 86400000, win = deals.filter(dealBroken).filter(function (d) { return new Date(d.found_at).getTime() > cut; });
    var n = function (f) { return win.filter(f).length; };
    var lags = win.filter(function (d) { return d.opened_at; }).map(function (d) { return (new Date(d.opened_at) - new Date(d.found_at)) / 60000; }).sort(function (a, b) { return a - b; });
    var med = lags.length ? Math.round(lags[Math.floor(lags.length / 2)]) : null;
    var cell = function (v, l) { return '<span><b>' + v + '</b>' + l + '</span>'; };
    return '<div class="card"><b>Broken phones, last 14 days</b><div class="dc-fn dc-fn3">' + cell(win.length, 'alerts') + cell(n(function (d) { return d.opened_at || d.messaged_at; }), 'opened') + cell(n(function (d) { return d.messaged_at; }), 'messaged') + cell(n(function (d) { return d.replied_at; }), 'replied') + cell(n(function (d) { return d.booked_at; }), 'booked') + cell(n(function (d) { return d.bought_at; }), 'bought') + '</div>' +
      '<div class="muted" style="text-align:center">' + (med != null ? 'You open a listing a median ' + (med < 60 ? med + ' min' : Math.round(med / 60) + ' hr') + ' after its alert' : 'No listing opened yet') + '</div></div>';
  }

  // ---- NEW: alerts you have not touched yet, newest first ----
  VIEWS.dnew = function () {
    var cat = ['all', 'broken', 'mint', 'console', 'other'].indexOf(dealFilter) > -1 ? dealFilter : (dealFilter = 'all'), inCity = function (d) { return dealCity === 'all' || d.city === dealCity; };
    fallbackFill();
    var fresh = deals.filter(function (d) { return dealAny(d) && dealFresh(d) && !dealActive(d); });
    var other = deals.filter(function (d) { return !dealAny(d) && dealFresh(d); });
    var counts = { all: fresh.length, broken: fresh.filter(dealBroken).length, mint: fresh.filter(dealMint).length, console: fresh.filter(dealConsole).length, other: other.length };
    var match = function (d) { return cat === 'all' ? dealAny(d) : cat === 'broken' ? dealBroken(d) : cat === 'mint' ? dealMint(d) : cat === 'console' ? dealConsole(d) : !dealAny(d); };
    var list = (cat === 'other' ? other : fresh.filter(match)).filter(inCity).sort(newest);
    var pending = deals.filter(function (d) { return dealAny(d) && d.status === 'new' && d.availability === 'pending' && inCity(d); }).sort(newest);
    var older = deals.filter(function (d) { return cat !== 'other' && match(d) && dealAny(d) && d.status === 'new' && dealStale(d) && !d.availability && !dealActive(d) && inCity(d); }).sort(newest);
    var seenAt = +load('dealsSeen', 0) || Date.now() - 3 * 3600000;
    deals.forEach(function (d) { d._new = dealAny(d) && dealFresh(d) && !dealActive(d) && new Date(d.found_at).getTime() > seenAt; });
    clearTimeout(window.__dealsSeenT); window.__dealsSeenT = setTimeout(function () { if (current === 'dnew') save('dealsSeen', Date.now()); }, 7000);
    var cities = []; deals.forEach(function (d) { if (d.city && cities.indexOf(d.city) < 0) cities.push(d.city); });
    var chip = function (id, label, n) { return '<button type="button" class="chip' + (cat === id ? ' on' : '') + '" data-df="' + id + '">' + label + (n != null ? ' (' + n + ')' : '') + '</button>'; };
    var last = fresh.slice().sort(newest)[0];
    var sub = !dealsLoaded && !deals.length ? 'Loading…' : counts.all ? counts.all + ' new · last alert ' + ageText(new Date(last.found_at).getTime()) : 'Nothing new right now';
    var card = function (d) { return window.DealsUI.card(d, DH, false); }, cap = shownMore.new || 25;
    var empty = !dealsLoaded && !deals.length ? 'Loading your deals…' : deals.length ? 'Nothing in this list. New alerts land here the moment they are found.' : 'No deals yet. The Pi sends them here as it finds them.';
    shell(dealsHead('New', sub) +
      seg([['all', 'All', counts.all], ['broken', 'Broken', counts.broken, ''], ['mint', 'Mint', counts.mint, ''], ['console', 'Consoles', counts.console, '']].concat(counts.other ? [['other', 'Other', counts.other]] : []), cat, 'data-df') +
      (cities.length > 1 ? '<div class="dc-city">' + ['all'].concat(cities).map(function (c) { return '<button type="button" class="' + (dealCity === c ? 'on' : '') + '" data-dc="' + esc(c) + '">' + (c === 'all' ? 'All cities' : esc(c)) + '</button>'; }).join('') + '</div>' : '') +
      (list.length ? list.slice(0, cap).map(card).join('') + moreBtn('new', list.length, 25) : (!dealsLoaded && !deals.length ? '<span class="skel"></span><span class="skel"></span><span class="skel s2"></span>' : '<div class="empty">' + empty + '</div>')) +
      (pending.length ? '<details class="dl-older"><summary>⏳ Marked pending on Facebook (' + pending.length + ')</summary>' + pending.slice(0, 20).map(card).join('') + '</details>' : '') +
      (older.length ? '<details class="dl-older"><summary>Older, may be sold (' + older.length + ')</summary>' + older.slice(0, 40).map(card).join('') + '</details>' : ''));
    bindDealCard(document); bindDealsHead(); bindMore();
    all('[data-df]').forEach(function (b) { b.onclick = function () { dealFilter = b.getAttribute('data-df'); shownMore = {}; go('dnew', undefined, true); }; });
    all('[data-dc]').forEach(function (b) { b.onclick = function () { dealCity = b.getAttribute('data-dc'); shownMore = {}; go('dnew', undefined, true); }; });
  };

  // ---- CHASING: everything you have opened or messaged, with what needs a move first ----
  VIEWS.dchase = function () {
    var act = deals.filter(function (d) { return dealActive(d) && !(d.availability === 'sold' || d.availability === 'gone'); });
    var recent = act.filter(function (d) { return Date.now() - new Date(d.found_at).getTime() < 10 * 86400000; }), old = act.filter(function (d) { return recent.indexOf(d) < 0; });
    var byTouch = function (a, b) { return lastTouch(b) - lastTouch(a); };
    var groups = [
      ['Opened, not marked as sent', function (d) { return d.status === 'new'; }],
      ['They replied', function (d) { return d.status === 'replied'; }],
      ['Time to chase', function (d) { return d.status === 'messaged' && Date.now() - lastTouch(d) > CHASE_AFTER; }],
      ['Meetup booked', function (d) { return d.status === 'booked'; }],
      ['⏳ Waiting for a reply', function (d) { return d.status === 'messaged' && Date.now() - lastTouch(d) <= CHASE_AFTER; }]
    ];
    var card = function (d) { return window.DealsUI.card(d, DH, false); }, html = '', used = [];
    groups.forEach(function (g) { var l = recent.filter(g[1]).sort(byTouch); l.forEach(function (d) { used.push(d); }); if (l.length) html += '<h2>' + g[0] + ' (' + l.length + ')</h2>' + l.map(card).join(''); });
    if (old.length) html += '<details class="dl-older"><summary>Older than 10 days (' + old.length + ')</summary>' + old.sort(byTouch).slice(0, 30).map(card).join('') + '</details>';
    var n = recent.length, need = chaseCount();
    shell(dealsHead('Chasing', n ? n + ' in progress' + (need ? ' · ' + need + ' need a move' : '') : '') + (act.length ? dealSearchBox() : '') +
      (html || '<div class="empty">Nothing in progress. Tap “I sent it” on a deal and it moves here, so you can chase it, book it and buy it.</div>'));
    bindDealCard(document); bindDealsHead(); bindDealSearch();
  };

  // ---- HISTORY: what you bought, skipped and lost, and how the last 14 days went ----
  VIEWS.dhist = function () {
    var done = deals.filter(dealDone), by = function (st) { return done.filter(function (d) { return d.status === st; }).sort(function (a, b) { return new Date(b.status_at || b.found_at) - new Date(a.status_at || a.found_at); }); };
    var sets = { bought: by('bought'), skipped: by('skipped'), gone: by('gone') };
    if (!sets[histFilter]) histFilter = 'bought';
    var chip = function (id, label) { return '<button type="button" class="chip' + (histFilter === id ? ' on' : '') + '" data-hf="' + id + '">' + label + ' (' + sets[id].length + ')</button>'; };
    var l = sets[histFilter], cap = shownMore.hist || 30, card = function (d) { return window.DealsUI.card(d, DH, false); };
    shell(dealsHead('History', '') + funnelHtml() + seg([['bought', 'Bought', sets.bought.length, ''], ['skipped', 'Skipped', sets.skipped.length], ['gone', 'Gone', sets.gone.length]], histFilter, 'data-hf') + (l.length ? dealSearchBox() : '') +
      (l.length ? l.slice(0, cap).map(card).join('') + moreBtn('hist', l.length, 30) : '<div class="empty">Nothing here yet.</div>'));
    bindDealCard(document); bindDealsHead(); bindMore(); bindDealSearch();
    all('[data-hf]').forEach(function (b) { b.onclick = function () { histFilter = b.getAttribute('data-hf'); shownMore = {}; go('dhist', undefined, true); }; });
  };

  // ---- MORE: alerts, blocked sellers, account ----
  VIEWS.dmore = function () {
    var muted = mutedNow(), blocked = []; try { blocked = JSON.parse((ownerData.settings || {}).deals_blocked_sellers || '[]'); } catch (e) { blocked = []; }
    shell(dealsHead('More', '', true) + '<div id="pushcard"></div>' +
      '<div class="card"><div class="row between"><b>Deal alerts</b><span class="pill ' + (muted ? 'kept' : 'bought') + ' fixed">' + (muted ? 'Off' : 'On') + '</span></div>' +
      '<div class="muted" style="margin-top:6px">' + (muted ? 'Listings still arrive here silently, with no buzz.' : 'One alert per listing, the moment it is found. Brisbane and Townsville: broken phones, mint phones and consoles.') + '</div><div class="muted" id="dhealth" style="margin-top:6px"></div><div class="gap"></div>' +
      '<button class="' + (muted ? '' : 'secondary') + '" id="dmute">' + (muted ? 'Turn alerts on' : 'Turn alerts off') + '</button></div>' +
      '<div class="card"><b>If alerts stack on top of each other</b><div class="muted" style="margin-top:6px">iPhone Settings › Notifications › Deals › Notification Grouping › Off. Then every alert shows on its own. Also check Sounds and Banners are on, and add Deals to your Focus modes if you use them.</div></div>' +
      '<div class="card"><b>Blocked sellers (phone shops)</b>' + (blocked.length ? blocked.map(function (b, i) { return '<div class="row between" style="margin-top:8px"><span style="overflow-wrap:anywhere">' + esc(b) + '</span><button type="button" class="secondary small fixed" data-unblock="' + i + '">Unblock</button></div>'; }).join('') : '<div class="muted" style="margin-top:6px">None. Block a seller from the More section of a deal card.</div>') + '</div>' +
      '<div class="row" style="margin-top:18px"><span class="muted">' + esc(profile.name || 'Ethan') + ' · ' + esc(versionText(VERSION)) + '</span><button class="link" id="out" style="text-align:right">Log out</button></div>');
    bindDealsHead(); pushHealth('bare'); renderPushCard();
    $('dmute').onclick = async function () {
      var next = muted ? 'on' : 'off', r = await sb.from('owner_settings').upsert({ key: 'deals_alerts', value: next });
      if (r.error) { alert('Could not change that. Check your signal.'); return; }
      ownerData.settings = Object.assign({}, ownerData.settings, { deals_alerts: next }); save('ownerdata', ownerData); go('dmore', undefined, true);
    };
    all('[data-unblock]').forEach(function (b) { b.onclick = async function () {
      var list = blocked.slice(); var name = list.splice(+b.getAttribute('data-unblock'), 1)[0];
      if (!confirm('Alert you for ' + name + ' again?')) return;
      var r = await sb.from('owner_settings').upsert({ key: 'deals_blocked_sellers', value: JSON.stringify(list) }, { onConflict: 'key' });
      if (r.error) { alert('Could not save that. Check your signal.'); return; }
      ownerData.settings = Object.assign({}, ownerData.settings, { deals_blocked_sellers: JSON.stringify(list) }); save('ownerdata', ownerData); go('dmore', undefined, true);
    }; });
    $('out').onclick = async function () { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; current = ''; clearCaches(); go('login'); };
  };

  // ---- one deal on its own screen: what a tapped alert opens, so the exact card is always right there (no hunting through the list) ----
  var dcardId = null, dcardState = {};
  function fetchDeal(id) {
    return sb.from('deals').select('*').eq('listing_id', id).maybeSingle().then(function (r) {
      if (r && r.error) throw r.error;
      var row = r && r.data; if (!row) return null;
      var i = -1; deals.forEach(function (x, k) { if (x.listing_id === id) i = k; });
      if (i < 0) deals.unshift(row); else deals[i] = Object.assign({}, deals[i], row);
      save('deals', deals); return row;
    });
  }
  VIEWS.dcard = function (id) {
    if (id) dcardId = id;
    var d = deals.filter(function (x) { return x.listing_id === dcardId; })[0];
    // always ask the database for the freshest copy once per visit (price drops, sold, pending), and for the whole card if the phone has not got it yet
    if (dcardId && !dcardState[dcardId] && sb && navigator.onLine) {
      var lid = dcardId; dcardState[lid] = 'loading';
      fetchDeal(lid).then(function (row) { dcardState[lid] = row ? 'ok' : 'missing'; }, function () { dcardState[lid] = d ? 'ok' : 'error'; }).then(function () { if (current === 'dcard' && dcardId === lid && !typingNow()) softRefresh(); });
    }
    var st = dcardState[dcardId], body;
    if (d) {
      fillOpener(d);
      body = window.DealsUI.card(d, DH, dealHot(d));
    }
    else if (st === 'missing') body = '<div class="empty">That listing is not in your list any more. It may be old, or it was removed.</div>';
    else if (st === 'error' || !navigator.onLine) body = '<div class="empty">Could not load that listing. Check your signal.</div><div class="gap"></div><button id="dretry">Try again</button>';
    else body = '<span class="skel"></span><span class="skel"></span><span class="skel s2"></span>';
    shell('<div class="dl-head"><h1>Deal</h1></div><button class="secondary" id="dall">← Back to the list</button><div class="gap"></div>' + body);
    bindDealCard(document);
    $('dall').onclick = function () { dealFilter = 'all'; dealCity = 'all'; go(DEALS_APP ? dealTab(d || {}) : 'odeals'); };
    if ($('dretry')) $('dretry').onclick = function () { delete dcardState[dcardId]; go('dcard', dcardId, true); };
    if (d && !d.opened_at && current === 'dcard') { /* opening the card is not "opened the listing": that happens when you tap Open on Facebook */ }
    updateBadge();
  };
  VIEWS.dealsblock = function () {
    shell('<div class="brand"><h1>Deals app</h1><div class="sub">Owner only</div></div><div class="card">This app is for Ethan’s deal alerts. This login is not set up for it.<div class="gap"></div><button id="dout">Log out</button></div>');
    $('dout').onclick = async function () { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; current = ''; clearCaches(); go('login'); };
  };
  // number on the app icon = new alerts you have not opened yet (last 24 hours)
  function updateBadge() {
    if (!DEALS_APP || !('setAppBadge' in navigator)) return;
    var n = deals.filter(function (d) { return d.status === 'new' && !d.opened_at && !d.availability && d.buzzed_at && Date.now() - new Date(d.buzzed_at).getTime() < 86400000; }).length;
    try { (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {}); } catch (e) { /* not supported */ }
  }
  VIEWS.odeals = function () {
    fallbackFill();
    var muted = (ownerData.settings || {}).deals_alerts === 'off';
    var broken = deals.filter(dealBroken);
    var counts = {
      all: deals.filter(function (d) { return dealAny(d) && (dealFresh(d) || dealActive(d)); }).length,
      broken: broken.filter(function (d) { return dealFresh(d) || dealActive(d); }).length,
      pending: broken.filter(function (d) { return d.status === 'new' && d.availability === 'pending'; }).length,
      messaged: deals.filter(dealActive).length,
      done: deals.filter(dealDone).length,
      mint: deals.filter(function (d) { return dealMint(d) && (dealFresh(d) || dealActive(d)); }).length,
      console: deals.filter(function (d) { return dealConsole(d) && (dealFresh(d) || dealActive(d)); }).length,
      other: deals.filter(function (d) { return !dealAny(d) && dealFresh(d); }).length,
      old: deals.filter(function (d) { return d.status === 'new' && dealStale(d); }).length
    };
    var cities = []; deals.forEach(function (d) { if (d.city && cities.indexOf(d.city) < 0) cities.push(d.city); });
    var list = deals.filter(function (d) {
      if (dealCity !== 'all' && d.city !== dealCity) return false;
      switch (dealFilter) {
        case 'all': return dealAny(d) && (dealFresh(d) || dealActive(d));
        case 'broken': return dealBroken(d) && (dealFresh(d) || dealActive(d));
        case 'pending': return dealBroken(d) && d.status === 'new' && d.availability === 'pending';
        case 'messaged': return dealActive(d);
        case 'done': return dealDone(d);
        case 'mint': return dealMint(d) && (dealFresh(d) || dealActive(d));
        case 'console': return dealConsole(d) && (dealFresh(d) || dealActive(d));
        case 'other': return !dealAny(d) && dealFresh(d);
        case 'old': return d.status === 'new' && dealStale(d);
        default: return true;
      }
    }).sort(function (a, b) { return new Date(b.found_at) - new Date(a.found_at); });
    var seenAt = +load('dealsSeen', 0) || Date.now() - 3 * 3600000;
    deals.forEach(function (d) { d._new = dealAny(d) && dealFresh(d) && !dealActive(d) && new Date(d.found_at).getTime() > seenAt; });
    // you have looked once the screen has been open for a few seconds: from then on those listings are not "new" any more
    clearTimeout(window.__dealsSeenT); window.__dealsSeenT = setTimeout(function () { if (current === 'odeals') save('dealsSeen', Date.now()); }, 7000);
    var cut = Date.now() - 14 * 86400000, win = broken.filter(function (d) { return new Date(d.found_at).getTime() > cut; });
    var n = function (f) { return win.filter(f).length; };
    var opened = n(function (d) { return d.opened_at || d.messaged_at; }), sent = n(function (d) { return d.messaged_at; }), replied = n(function (d) { return d.replied_at; }), booked = n(function (d) { return d.booked_at; }), bought = n(function (d) { return d.status === 'bought'; });
    var lags = win.filter(function (d) { return d.opened_at; }).map(function (d) { return (new Date(d.opened_at) - new Date(d.found_at)) / 60000; }).sort(function (a, b) { return a - b; });
    var med = lags.length ? Math.round(lags[Math.floor(lags.length / 2)]) : null;
    var funnel = '<div class="dc-funnel"><div class="dc-fn"><span><b>' + win.length + '</b>alerts</span><span><b>' + opened + '</b>opened</span><span><b>' + sent + '</b>messaged</span><span><b>' + bought + '</b>bought</span></div>' +
      '<div class="muted" style="text-align:center">Last 14 days' + (med != null ? ' · you open a listing a median ' + (med < 60 ? med + ' min' : Math.round(med / 60) + ' hr') + ' after its alert' : '') + '</div></div>';
    var chip = function (id, label, n) { return '<button type="button" class="chip' + (dealFilter === id ? ' on' : '') + '" data-df="' + id + '">' + label + (n != null ? ' (' + n + ')' : '') + '</button>'; };
    var empty = deals.length ? 'Nothing in this list.' : 'No deals yet. The Pi sends them here as it finds them.';
    shell('<div class="dl-head"><h1>Deals</h1><button type="button" class="dl-ref" id="drefresh" aria-label="Refresh">↻</button></div>' + (DEALS_APP ? '<div id="pushcard"></div>' : '') +
      '<div class="dl-sticky"><div class="dl-alerts">' + (muted ? 'Alerts are off, listings still arrive silently' : 'Alerts on · Brisbane and Townsville') + '<span id="dhealth"></span> · <button type="button" class="link" id="dmute">' + (muted ? 'Turn on' : 'Turn off') + '</button></div>' +
      '<div class="dc-chips dc-scroll dc-one">' + chip('all', 'All', counts.all) + chip('broken', 'Broken', counts.broken) + chip('mint', 'Mint', counts.mint) + chip('console', 'Consoles', counts.console) + chip('messaged', 'In progress', counts.messaged) + (counts.pending ? chip('pending', '⏳ Pending', counts.pending) : '') + chip('done', 'Done', counts.done) + (counts.other ? chip('other', 'Other', counts.other) : '') + '</div>' +
      (cities.length > 1 ? '<div class="dc-city">' + ['all'].concat(cities).map(function (c) { return '<button type="button" class="' + (dealCity === c ? 'on' : '') + '" data-dc="' + esc(c) + '">' + (c === 'all' ? 'All cities' : esc(c)) + '</button>'; }).join('') + '</div>' : '') + '</div>' +
      (function () {
        var card = function (d) { return window.DealsUI.card(d, DH, false); };
        var catView = ['all', 'broken', 'mint', 'console'].indexOf(dealFilter) > -1;
        if (!catView) return list.length ? list.map(card).join('') : '<div class="empty">' + empty + '</div>';
        // the listings you have not touched come first, newest on top; the ones you are already chasing sit underneath; older ones that may be sold are folded away
        var fresh = list.filter(function (d) { return !dealActive(d); }), mine = list.filter(dealActive);
        var inCat = function (d) { return dealFilter === 'broken' ? dealBroken(d) : dealFilter === 'mint' ? dealMint(d) : dealFilter === 'console' ? dealConsole(d) : dealAny(d); };
        var older = deals.filter(function (d) { return inCat(d) && d.status === 'new' && dealStale(d) && (dealCity === 'all' || d.city === dealCity); }).sort(function (a, b) { return new Date(b.found_at) - new Date(a.found_at); });
        return (fresh.length ? fresh.map(card).join('') : '<div class="empty">' + (mine.length ? 'Nothing new. You are chasing ' + mine.length + ' below.' : 'Nothing new. Buzzes land here the moment they arrive.') + '</div>') +
          (mine.length ? '<h2>In progress (' + mine.length + ')</h2>' + mine.map(card).join('') : '') +
          (older.length ? '<details class="dl-older"><summary>Older, may be sold (' + older.length + ')</summary>' + older.slice(0, 40).map(card).join('') + '</details>' : '');
      })() +
      '<div class="gap"></div>' + (DEALS_APP ? '<div class="row" style="margin-top:6px"><span class="muted">' + esc(profile.name || 'Ethan') + ' · ' + esc(versionText(VERSION)) + '</span><button class="link" id="out" style="text-align:right">Log out</button></div>' : '<button class="secondary" id="back">Back to Today</button>'));
    bindDealCard(document); pushHealth(true);
    if (DEALS_APP) { $('out').onclick = async function () { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; current = ''; clearCaches(); go('login'); }; renderPushCard(); }
    $('drefresh').onclick = function () { var b = this; b.classList.add('spin'); Promise.resolve(refreshPhones()).then(function () { setTimeout(function () { b.classList.remove('spin'); softRefresh(); }, 1200); }); };
    all('[data-df]').forEach(function (b) { b.onclick = function () { dealFilter = b.getAttribute('data-df'); go('odeals', undefined, true); }; });
    all('[data-dc]').forEach(function (b) { b.onclick = function () { dealCity = b.getAttribute('data-dc'); go('odeals', undefined, true); }; });
    $('dmute').onclick = async function () {
      var next = muted ? 'on' : 'off', r = await sb.from('owner_settings').upsert({ key: 'deals_alerts', value: next });
      if (r.error) { alert('Could not change that. Check your signal.'); return; }
      ownerData.settings = ownerData.settings || {}; ownerData.settings.deals_alerts = next; save('ownerdata', ownerData); go('odeals', undefined, true);
    };
    if ($('back')) $('back').onclick = function () { go('otoday'); };
    updateBadge();
  };
  VIEWS.otoday = function () {
    var d = todayData();
    var go1 = function (p, view) { return ' data-gop="' + p.id + '|' + view + '" style="cursor:pointer"'; };
    var meetRow = function (r) {
      if (r.p.role === 'owner') return meetupCard(r.m);
      var m = r.m, st = MEETUP_STATUS[m.status] || ['bought', m.status], clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: r.tz, hour: 'numeric', minute: '2-digit' });
      return '<div class="card"' + (r.p.role === 'owner' ? ' data-gob="' + m.id + '" style="cursor:pointer"' : go1(r.p, 'omeetups')) + '><div class="row between"><b>' + esc(clock) + ' · ' + esc(r.p.role === 'owner' ? 'You' : r.first) + '</b><span class="pill ' + st[0] + ' fixed">' + st[1] + '</span></div>' +
        '<div style="margin-top:4px;overflow-wrap:anywhere">' + esc(m.seller_name) + ' · ' + (phonesOf(m) ? phonesOf(m).length + ' phones' : esc(m.model)) + '</div>' + dealLines(m) +
        (phonesOf(m) ? phonesOf(m).map(function (x) { return '<div class="muted" style="overflow-wrap:anywhere">' + esc(x.model) + ' · ' + quoteRange(x) + (x.issues ? ' · ' + esc(x.issues) : '') + '</div>'; }).join('') : '') +
        (m.status === 'booked' ? '<div class="muted" style="margin-top:4px">' + (m.morning_sent_at ? 'Morning message sent ✓' : 'Morning message not sent') + (m.hour_sent_at ? ' · 1-hour sent ✓' : '') + '</div>' : '') + '</div>';
    };
    // items Ethan has ticked off stay hidden for 3 days (they come back only if the wording changes, e.g. a different amount owed)
    var dis = load('needsDismissed', {}), nowT = Date.now(); Object.keys(dis).forEach(function (k) { if (dis[k] < nowT) delete dis[k]; });
    var todoShown = d.todo.filter(function (t) { return !dis[t.text]; });
    // a seller to move (asked to reschedule, or didn't turn up): step 1 texts them, step 2 saves the new time, both right on the to-do
    var texted = load('sellerTexted', {});
    var textKey = function (t) { return t.sm.id + t.why + (t.sm.reschedule_requested_at || ''); };
    var needCard = function (t, i) {
      var tick = '<button type="button" class="needs-x fixed" data-dismiss="' + i + '" aria-label="Done, hide this">✓</button>';
      if (!t.sm) return '<div class="card tap needs" data-need="' + i + '"' + go1(t.p, t.view) + '><div class="row between"><span style="overflow-wrap:anywhere">' + esc(t.text) + '</span>' + tick + '</div></div>';
      var m = t.sm, moved = t.why === 'resched', first = String(m.seller_name || '').split(' ')[0] || 'them', sent = texted[textKey(t)];
      return '<div class="card tap needs" data-need="' + i + '" data-smscard="' + i + '" style="cursor:pointer"><div class="row between"><b style="overflow-wrap:anywhere">' + esc(t.text.replace('. Send the reschedule text or rebook', '')) + '</b>' + tick + '</div>' +
        '<div class="muted" style="margin-top:4px;overflow-wrap:anywhere">Booked ' + esc(fmtWhen(m.starts_at, t.p.id, m.location)) + (moved && m.reschedule_note ? ' · They said “' + esc(m.reschedule_note) + '”' : '') + '</div>' +
        (m.seller_contact ? '<a class="btnlink' + (sent ? '' : ' green') + '" data-smsgo="' + i + '" style="margin-top:10px" href="' + smsTo(telFor(m.seller_contact), rescheduleTxt(m, t.why)) + '">1. Text ' + esc(first) + (sent ? ' again' : ' new times') + '</a>' : '') +
        '<button type="button" class="' + (sent || !m.seller_contact ? '' : 'secondary') + '" style="margin-top:8px" ' + (moved ? 'data-newtime="' + m.id + '"' : 'data-mrebook="' + m.id + '"') + '>2. Put in the new time</button>' +
        '<div class="muted" style="margin-top:8px">' + (sent ? '✓ Message opened. When they pick a time, tap 2.' : 'The message is written for you, just press send.') + '</div></div>';
    };
    // what's next sits on top, then what needs doing; deals and tools come after
    var now = Date.now(), upNext = d.today.concat(d.tomorrow).filter(function (r) { return r.m.status === 'booked' && new Date(r.m.starts_at).getTime() > now - 45 * 60000; })[0];
    var rest = function (list) { return list.filter(function (r) { return r !== upNext; }); };
    var until = function (r) {
      var mins = Math.round((new Date(r.m.starts_at).getTime() - Date.now()) / 60000);
      if (mins <= 0) return 'now';
      if (d.tomorrow.indexOf(r) > -1) return 'tomorrow';
      return mins < 60 ? 'in ' + mins + ' min' : 'in ' + Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + (mins % 60) + ' min' : '');
    };
    var con0 = window.CONSOLES ? window.CONSOLES.dayCards(0) : '', con1 = window.CONSOLES ? window.CONSOLES.dayCards(1) : '';
    // every meetup tomorrow as one short list at the top, so none of them hide further down the page
    var glance = d.tomorrow.length ? '<h2>Tomorrow · ' + d.tomorrow.length + (d.tomorrow.length === 1 ? ' meetup' : ' meetups') + '</h2><div class="card glance">' + d.tomorrow.map(function (r) {
      var m = r.m, more = [m.location, r.p.role === 'owner' ? '' : r.first + '’s', m.status === 'booked' ? '' : m.status.replace('_', ' ')].filter(Boolean).join(' · ');
      return '<button type="button" class="glance-row" data-glance="' + (r === upNext ? 'h-next' : 'h-tom') + '"><b>' + esc(new Date(m.starts_at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: r.tz })) + '</b><span><strong>' + esc(m.seller_name) + '</strong> · ' + esc(phonesOf(m) ? phonesOf(m).length + ' phones' : m.model) + (more ? '<small>' + esc(more) + '</small>' : '') + '</span></button>';
    }).join('') + '</div>' : '';
    var nextCard = upNext ? '<h2 id="h-next">Next up · ' + until(upNext) + '</h2>' + meetRow(upNext) : '', nextIsTomorrow = upNext && d.tomorrow.indexOf(upNext) > -1;
    var todayRest = rest(d.today).map(meetRow).join('') + con0, tomorrowRest = rest(d.tomorrow).map(meetRow).join('') + con1;
    var stat = function (id, n, label) { return '<button type="button" class="stat' + (n ? '' : ' zero') + '" id="' + id + '"><b>' + n + '</b><span>' + label + '</span></button>'; };
    var tool = function (id, icon, label) { return '<button type="button" class="secondary tool" id="' + id + '">' + ic(icon) + '<span>' + label + '</span></button>'; };
    var plus = window.HQPLUS;
    var stops = d.today.filter(function (r) { return r.p.role === 'owner' && r.m.status === 'booked' && r.m.location && new Date(r.m.starts_at).getTime() > now - 45 * 60000; }).map(function (r) { return r.m.location; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var route = stops.length > 1 ? '<a class="btnlink" style="margin-top:10px" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(stops[stops.length - 1]) + '&waypoints=' + encodeURIComponent(stops.slice(0, -1).join('|')) + '">' + ic('map-pin') + 'Route for your ' + stops.length + ' meetups</a>' : '';
    shell('<div class="row between"><h1 style="margin-bottom:0">Today</h1>' + (plus ? plus.searchButton() : '') + '</div><div class="today-date">' + esc(new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })) + '</div><div id="pushcard"></div>' +
      '<div class="stats">' + stat('st-todo', todoShown.length, 'to do') + stat('st-meet', d.today.length, d.today.length === 1 ? 'meetup today' : 'meetups today') + stat('st-deals', freshDeals().length, 'new deals') + '</div>' +
      (nextIsTomorrow ? glance + nextCard : nextCard + glance) + route + confirmList() + (plus ? plus.strip() : '') +
      '<h2 id="h-needs">Needs you</h2>' + (todoShown.length ? todoShown.map(needCard).join('') + '<div class="hint swipehint">Swipe one left to hide it.</div>' : '<div class="empty slim">All clear. Nothing waiting on you.</div>') +
      '<h2 id="h-meet">' + (upNext && d.today.indexOf(upNext) > -1 ? 'Later today' : 'Meetups today') + '</h2>' + (todayRest || '<div class="empty slim">' + (upNext && d.today.indexOf(upNext) > -1 ? 'Nothing else today.' : 'None today.') + '</div>') +
      (tomorrowRest || !d.tomorrow.length ? '<h2 id="h-tom">Tomorrow' + (d.tomorrow.length ? ' · texts and details' : '') + '</h2>' + (tomorrowRest || '<div class="empty slim">None booked yet.</div>') : '') +
      '<h2>Deals and buyers</h2>' + dealsCard() + (window.CONSOLES ? window.CONSOLES.card() : '') + buyersCardHtml() +
      '<h2>Tools</h2><div class="tools">' + tool('tmsgs', 'message-circle', 'Seller messages') + tool('toutreach', 'users', 'Partner outreach') + tool('tship', 'package', 'Parcels from partners') + tool('task', 'bot', 'AI helper') + '</div>');
    var jump = function (id) { var el = $(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $('st-todo').onclick = function () { jump('h-needs'); };
    $('st-meet').onclick = function () { jump('h-meet'); };
    all('[data-glance]').forEach(function (b) { b.onclick = function () { jump(b.getAttribute('data-glance')); }; });
    $('st-deals').onclick = function () { dealFilter = 'all'; dealCity = 'all'; go('odeals'); };
    bindMeetupActions();
    var hideTodo = function (i, card) {
      var t = todoShown[i]; if (!t) return;
      var dd = load('needsDismissed', {}); dd[t.text] = Date.now() + 3 * 86400000; save('needsDismissed', dd);
      var redraw = function () { if (current === 'otoday') go('otoday', undefined, true); };
      if (card) { card.classList.add('leaving'); setTimeout(redraw, 220); } else redraw();
      toastUndo('Hidden for 3 days', function () { var x = load('needsDismissed', {}); delete x[t.text]; save('needsDismissed', x); redraw(); });
    };
    all('[data-dismiss]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); hideTodo(+b.getAttribute('data-dismiss'), b.closest('.card')); }; });
    all('[data-need]').forEach(function (card) { swipeAway(card, function () { hideTodo(+card.getAttribute('data-need'), null); }); });
    all('[data-smsgo]').forEach(function (a) { a.onclick = function (e) { e.stopPropagation(); var t = todoShown[+a.getAttribute('data-smsgo')]; if (!t) return; var all2 = load('sellerTexted', {}); all2[textKey(t)] = Date.now(); save('sellerTexted', all2); setTimeout(function () { if (current === 'otoday') go('otoday', undefined, true); }, 800); }; });
    all('[data-smscard]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('a,button')) return; var a = c.querySelector('[data-smsgo]'); if (a) a.click(); }; });
    all('[data-newtime]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var m = meetups.filter(function (x) { return x.id === b.getAttribute('data-newtime'); })[0]; if (!m) return; viewing = m.partner_id; save('viewing', viewing); go('obook', m.id); }; });
    all('[data-gop]').forEach(function (c) { c.onclick = function () { var x = c.getAttribute('data-gop').split('|'); viewing = x[0]; save('viewing', viewing); go(x[1]); }; });
    $('tship').onclick = function () { go('oship'); };
    $('task').onclick = function () { go('ask'); };
    all('[data-opendeals]').forEach(function (c) { c.onclick = function () { dealFilter = 'all'; dealCity = 'all'; go('odeals'); }; });
    all('[data-openactive]').forEach(function (c) { c.onclick = function (e) { e.stopPropagation(); dealFilter = 'messaged'; dealCity = 'all'; go('odeals'); }; });
    all('[data-opendeal]').forEach(function (c) { c.onclick = function (e) { e.stopPropagation(); var id = c.getAttribute('data-opendeal'); dealFilter = 'all'; dealCity = 'all'; go('odeals'); focusDealCard(id); }; });
    $('tmsgs').onclick = function () { go('omsgs'); };
    fillBuyersCard();
    $('toutreach').onclick = function () { go('ooutreach'); };
    renderPushCard();
    if (plus) plus.bindToday();
  };
  // Ethan's own meetups, all in one place (cards with the texts, call, map and outcome buttons)
  function ownerMeetups() {
    var patches = {}; queue.forEach(function (i) { if (i.kind === 'meetup') patches[i.id] = Object.assign(patches[i.id] || {}, i.patch); });
    return meetups.map(function (m) { return patches[m.id] ? Object.assign({}, m, patches[m.id], { _pending: true }) : m; }).filter(forOwnerMeetup).sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
  }
  // ---- search every booking (name, number, phone or place), for rebooking someone without scrolling for them
  var meetupQuery = '';
  function loose(s) { return String(s || '').toLowerCase().replace(/([a-z])\1+/g, '$1'); } // "Tamika" finds "Tammika"
  function findMeetups(q) {
    var digits = q.replace(/\D/g, '').replace(/^61/, '0'), byNumber = digits.length >= 4 && /^[\d\s+()-]+$/.test(q.trim()), words = loose(q).split(/\s+/).filter(Boolean);
    var patches = {}; queue.forEach(function (i) { if (i.kind === 'meetup') patches[i.id] = Object.assign(patches[i.id] || {}, i.patch); });
    return meetups.map(function (m) { return patches[m.id] ? Object.assign({}, m, patches[m.id], { _pending: true }) : m; }).filter(function (m) {
      if (byNumber) return String(m.seller_contact || '').replace(/\D/g, '').replace(/^61/, '0').indexOf(digits) > -1;
      var p = partnerById(m.partner_id), hay = loose([m.seller_name, m.model, m.location, m.notes, p && p.name].join(' '));
      return words.every(function (w) { return hay.indexOf(w) > -1; });
    }).sort(function (a, b) { return new Date(b.starts_at) - new Date(a.starts_at); });
  }
  function searchBox() { return '<input id="msearch" type="search" autocomplete="off" autocapitalize="none" placeholder="Search bookings: name, number or phone" value="' + esc(meetupQuery) + '" style="margin-bottom:12px"><div id="mfound"></div>'; }
  function bindSearch() {
    var box = $('msearch'), found = $('mfound'), rest = $('mrest'); if (!box) return;
    var draw = function () {
      var q = meetupQuery.trim(); rest.hidden = !!q;
      if (!q) { found.innerHTML = ''; return; }
      var list = findMeetups(q);
      found.innerHTML = !list.length ? '<div class="empty">No booking matches “' + esc(q) + '”.</div>' :
        '<div class="muted" style="margin-bottom:8px">' + list.length + (list.length === 1 ? ' booking' : ' bookings') + (list.length > 25 ? ', newest 25 shown' : '') + '</div>' + list.slice(0, 25).map(function (m) {
          var p = partnerById(m.partner_id), card = meetupCard(m).replace(' id="mu-', ' data-mu="');
          return '<div style="margin-bottom:14px">' + card +
            (p && !forOwnerMeetup(m) ? '<div class="muted" style="margin:6px 0">' + esc(p.name) + '’s booking</div>' : '') +
            (m.status !== 'booked' && card.indexOf('data-mrebook') > -1 ? '' : '<button type="button" ' + (m.status === 'booked' ? 'data-medit' : 'data-mrebook') + '="' + m.id + '">' + (m.status === 'booked' ? 'Change the time' : 'Book again') + '</button>') + '</div>';
        }).join('');
      bindMeetupActions();
    };
    box.oninput = function () { meetupQuery = box.value; draw(); };
    draw();
  }
  VIEWS.omine = function () {
    shell('<h1>My meetups</h1>' + searchBox() + '<div id="mrest"><div id="pushcard"></div><button id="book">＋ Book a meetup</button>' + calButton() + busyCard() + meetupSections({ list: ownerMeetups(), mine: true }) + '<div class="gap"></div><button class="secondary" id="toship">Parcels from partners</button>' + '</div>');
    $('book').onclick = function () { window.__bookFor = 'me'; go('obook'); };
    $('toship').onclick = function () { go('oship'); };
    renderPushCard();
    bindMeetupActions(); bindBusy(); bindSearch();
  };
  VIEWS.omeetups = function () {
    shell('<h1>' + pn() + '’s meetups</h1>' + searchBox() + '<div id="mrest"><div id="pushcard"></div>' + availOwnerCard() + agreementOwnerCard() + onbOwnerCard() + '<button id="book">＋ Book a meetup</button>' + calButton() + '<div class="gap"></div><button class="secondary" id="tstmt">What I owe ' + esc(pn().split(' ')[0]) + '</button>' + meetupSections() + sellerPanel() +
      '</div>' +
      '<div class="row" style="margin-top:18px"><span class="muted">' + esc(profile.name || 'Ethan') + ' · owner · ' + esc(versionText(VERSION)) + '</span><button class="link" id="out" style="text-align:right">Log out</button></div>');
    $('book').onclick = function () { go('obook'); };
    $('tstmt').onclick = function () { go('ostatement'); };
    all('[data-wkm]').forEach(function (c) { c.onclick = function () { go('obook', c.getAttribute('data-wkm')); }; });
    bindOnbOwner(); bindAgreementsOwner();
    renderPushCard();
    $('out').onclick = async function () { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; current = ''; clearCaches(); go('login'); };
    bindMeetupActions(); bindSellerPanel(); bindSearch();
  };
  function toLocalInput(iso) { var d = new Date(iso), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  // the saved text is the same as before, e.g. "iPhone 14 Pro 256GB"
  function splitModel(text) {
    var t = String(text || '').trim(), found = null;
    catalogue.models.forEach(function (x) {
      if (t === x.name) found = { name: x.name, gb: '' };
      (x.storage_tiers || []).forEach(function (g) { if (t === x.name + ' ' + storageText(g)) found = { name: x.name, gb: String(g) }; });
    });
    return found;
  }
  function storageOptions(name, gb) {
    var row = catalogue.models.filter(function (x) { return x.name === name; })[0];
    return '<option value="">Not sure</option>' + (row ? (row.storage_tiers || []).map(function (g) { return '<option value="' + g + '"' + (String(g) === String(gb) ? ' selected' : '') + '>' + storageText(g) + '</option>'; }).join('') : '');
  }
  // one block per phone, each with its own model, faults and quote
  var CONSOLE_NAMES = ['PS5 Disc', 'PS5 Digital', 'PS5 Slim Disc', 'PS5 Slim Digital', 'PS5 Pro', 'Xbox Series S 512GB', 'Xbox Series S 1TB', 'Xbox Series X', 'Xbox Series X Digital', 'Switch OLED', 'Switch', 'Switch Lite', 'Switch 2'];
  function consoleOptions(cur) { return '<optgroup label="Consoles">' + CONSOLE_NAMES.map(function (n) { return '<option value="' + esc(n) + '"' + (cur === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</optgroup>'; }
  // Series first, then model (so nobody scrolls the whole list). Series = the phone generation, plus Consoles when selling.
  function seriesGroups() {
    var groups = {}, order = [];
    catalogue.models.forEach(function (m) { var g = genOf(m.name); if (!groups[g.label]) { groups[g.label] = { key: g.key, items: [] }; order.push(g.label); } groups[g.label].items.push(m); });
    order.sort(function (a, b) { return groups[b].key - groups[a].key; });
    return { groups: groups, order: order };
  }
  function seriesOf(name) {
    if (!name) return '';
    if (CONSOLE_NAMES.indexOf(name) > -1) return 'Consoles';
    var f = splitModel(name); return f ? genOf(f.name).label : '';
  }
  function seriesOptions(cur, sale) {
    var sg = seriesGroups(), labels = sg.order.slice(); if (sale) labels.push('Consoles');
    return '<option value="">Choose the series…</option>' + labels.map(function (l) { return '<option value="' + esc(l) + '"' + (l === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
  }
  function modelSelOptions(series, current, sale) {
    var names = [];
    if (series === 'Consoles') names = CONSOLE_NAMES.slice();
    else if (series) { var g = seriesGroups().groups[series]; names = g ? g.items.slice().reverse().map(function (c) { return c.name; }) : []; }
    var f = splitModel(current), cur = f ? f.name : current;
    return '<option value="">Choose the model…</option>' + names.map(function (n) { return '<option value="' + esc(n) + '"' + (cur === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '<option value="__other"' + (current && !f && CONSOLE_NAMES.indexOf(current) < 0 ? ' selected' : '') + '>' + (sale ? 'Not a phone: Switch, console, other (type it)' : 'Other (type it)') + '</option>';
  }
  // Pick a model (or console) in a booking block from code: sets the series, then the model. Returns false if the name isn't in the lists.
  function setBlockModel(blk, name) {
    var ser = blk.querySelector('.pm-ser'), ms = blk.querySelector('.pm-sel'), sr = seriesOf(name);
    if (!ser || !ms || !sr) return false;
    if (!Array.prototype.some.call(ser.options, function (o) { return o.value === sr; })) return false;
    ser.value = sr; ms.innerHTML = modelSelOptions(sr, name, bookKind === 'sell'); ms.value = CONSOLE_NAMES.indexOf(name) > -1 ? name : splitModel(name).name; ms.dispatchEvent(new Event('change'));
    return true;
  }
  function phoneBlock(x) {
    var current = x && x.model || '', f = splitModel(current), isCon = CONSOLE_NAMES.indexOf(current) > -1, other = !!current && !f && !isCon;
    return '<div class="pblock" style="margin-top:6px;padding-bottom:6px;border-bottom:1px solid var(--line)"><div class="row between pb-head" hidden><b class="pb-title"></b><button type="button" class="link pb-remove">Remove</button></div>' +
      '<label class="pm-ml">' + (bookKind === 'sell' ? 'What are you selling?' : 'Phone model') + '</label><select class="pm-ser">' + seriesOptions(seriesOf(current), bookKind === 'sell') + '</select><select class="pm-sel" style="margin-top:8px">' + modelSelOptions(seriesOf(current), current, bookKind === 'sell') + '</select>' +
      '<div class="pm-gbwrap"' + (other || isCon || !current ? ' hidden' : '') + '><label>Storage</label><select class="pm-gb">' + storageOptions(f ? f.name : '', f ? f.gb : '') + '</select></div>' +
      '<div class="pm-otherwrap"' + (other || bookKind === 'sell' ? '' : ' hidden') + '><label class="pm-ol">' + (bookKind === 'sell' ? 'Or type it yourself (anything, e.g. Nintendo Switch OLED)' : 'Type the phone') + '</label><input class="pm-other" autocomplete="off" placeholder="' + (bookKind === 'sell' ? 'e.g. Nintendo Switch OLED' : '') + '" value="' + esc(other ? current : '') + '"></div>' +
      '<label class="pm-il">' + (bookKind === 'sell' ? 'About it (optional)' : 'Issues') + '</label><textarea class="pm-issues" rows="2" placeholder="' + (bookKind === 'sell' ? 'e.g. battery 90%, comes with case.' : 'e.g. cracked screen, battery 82%') + '">' + esc(x && x.issues || '') + '</textarea>' +
      '<label class="pm-ql">' + (bookKind === 'sell' ? 'Price you’re selling it for ($)' : bookVia === 'marketplace' ? 'Price you agreed to pay ($)' : 'Quote for this phone ($)') + '</label><input class="pm-quote" inputmode="text" placeholder="' + (bookKind === 'sell' ? 'e.g. 400' : bookVia === 'marketplace' ? 'e.g. 230' : 'e.g. 230-260') + '" value="' + esc(x && typeof x.quoted_min_cents === 'number' ? quoteText(x.quoted_min_cents, x.quoted_max_cents) : '') + '"></div>';
  }
  function bindPhoneBlocks() {
    var blocks = all('.pblock');
    blocks.forEach(function (el, i) {
      var q = function (c) { return el.querySelector(c); };
      q('.pb-head').hidden = blocks.length < 2; q('.pb-title').textContent = 'Phone ' + (i + 1);
      q('.pb-remove').onclick = function () { el.parentNode.removeChild(el); bindPhoneBlocks(); };
      q('.pm-ser').onchange = function () { var ms = q('.pm-sel'); ms.innerHTML = modelSelOptions(this.value, '', bookKind === 'sell'); ms.dispatchEvent(new Event('change')); };
      q('.pm-sel').onchange = function () {
        var other = this.value === '__other';
        var isC = CONSOLE_NAMES.indexOf(this.value) > -1;
        q('.pm-otherwrap').hidden = !other && bookKind !== 'sell'; q('.pm-gbwrap').hidden = other || isC || !this.value;
        if (!other) q('.pm-gb').innerHTML = storageOptions(isC ? '' : this.value, '');
      };
    });
  }
  function readPhoneBlocks() {
    return all('.pblock').map(function (el) {
      var q = function (c) { return el.querySelector(c); }, v = q('.pm-sel').value, quote = parseQuote(q('.pm-quote').value);
      var typed = q('.pm-other').value.trim(); return { model: (v === '__other' || (bookKind === 'sell' && typed)) ? typed : v ? v + (q('.pm-gb').value ? ' ' + storageText(+q('.pm-gb').value) : '') : '', issues: q('.pm-issues').value.trim(), quote: quote };
    });
  }
  // what gets saved: the usual single fields (a summary when there are several) plus the per-phone list
  function phoneFields(list) {
    var rows = list.map(function (x) { return { model: x.model, issues: x.issues || null, quoted_min_cents: x.quote.min, quoted_max_cents: x.quote.max }; });
    if (rows.length === 1) return Object.assign({ phones: null }, rows[0]);
    return {
      model: rows.map(function (x) { return x.model; }).join(' + '),
      issues: rows.filter(function (x) { return x.issues; }).map(function (x) { return x.model + ': ' + x.issues; }).join(' · ') || null,
      quoted_min_cents: rows.reduce(function (t, x) { return t + x.quoted_min_cents; }, 0), quoted_max_cents: rows.reduce(function (t, x) { return t + x.quoted_max_cents; }, 0),
      phones: rows
    };
  }
  // a meetup is a PURCHASE (kind 'buy', the default) or a SALE (kind 'sell': a buyer collects a phone from Ethan or a partner)
  var bookKind = 'buy', bookVia = 'lead'; // bookVia: 'lead' (someone messaged the business) or 'marketplace' (Ethan is buying a Marketplace listing as himself)
  function isSale(m) { return !!(m && m.kind === 'sell'); }
  // a partner's saved map link is for their USUAL meeting spot only; any other place typed on a meetup gets a search link for that place (13 Dec: Lachy's McDonald's meetup went out with the World Gym pin)
  function mapUrlFor(m, spot) {
    var loc = String(m && m.location || '').trim().toLowerCase(), usual = String(spot && spot.meet_location || '').trim().toLowerCase(), url = spot && spot.meet_map_url || '';
    return url && usual && loc && (loc === usual || loc.indexOf(usual) > -1 || usual.indexOf(loc) > -1) ? url : '';
  }
  // Ethan's own phones in stock (from his native app, through the owner-only 'stock' function)
  var stockItems = null, stockAt = 0;
  async function loadStock() {
    if (stockItems && Date.now() - stockAt < 300000) return stockItems;
    try { var r = await sb.functions.invoke('stock', { body: { action: 'list' } }); if (r.error || !r.data || !Array.isArray(r.data.items)) return null; stockItems = r.data.items; stockAt = Date.now(); return stockItems; } catch (e) { return null; }
  }
  function stockLabel(it) { return String(it.phone_model || '') + (it.storage_gb ? ' ' + storageText(it.storage_gb) : '') + (it.colour ? ' ' + String(it.colour).trim() : '') + (it.battery_health_percent ? ' · ' + it.battery_health_percent + '%' : '') + (it.issues ? ' · ' + it.issues : '') + ' · paid $' + Math.round((it.purchase_cost_cents || 0) / 100); }
  function whenLabel(p) {
    var city = p && (p.role === 'owner' ? 'Brisbane' : p.city_name);
    return 'Date and time' + (city ? ' (' + city + ' time)' : '');
  }
  VIEWS.obook = function (id) {
    var m = id ? meetups.filter(function (x) { return x.id === id; })[0] : null;
    if (m) { bookKind = m.kind || 'buy'; bookVia = m.via || 'lead'; } else { var kn = window.__bookKindNext || 'buy'; window.__bookKindNext = null; bookKind = kn === 'sell' ? 'sell' : 'buy'; bookVia = kn === 'buy_mp' ? 'marketplace' : 'lead'; }
    var who = m ? partnerById(m.partner_id) : viewingPartner(), forMe = window.__bookFor === 'me'; window.__bookFor = null;
    if (!m && forMe) who = partnersList.filter(function (p) { return p.role === 'owner'; })[0] || who;
    var tz = who ? (who.timezone || 'Australia/Brisbane') : 'Australia/Brisbane';
    var canPaste = !m && !!window.HQPLUS;
    shell('<h1>' + (m ? 'Edit meetup' : 'Book a meetup') + '</h1>' + (canPaste ? '<div class="card"><label>Paste their message (optional)</label><textarea id="chat" rows="3" placeholder="e.g. tomorrow 4pm at Stockland, 0412 345 678, $250"></textarea><div class="hint" id="chath">It fills in the time, number, phone, price and place for you.</div></div>' : '') + '<div class="card">' +
      ((m ? !!who && isOwner() && bookOptions().length > 1 : bookOptions().length > 1 || consoleBookList().length) ? '<label>Booking for</label><select id="sp">' + (m && who && !bookOptions().some(function (p) { return p.id === who.id; }) ? bookOptions().concat(who) : bookOptions()).slice().sort(function (a, b) { return (b.role === 'owner') - (a.role === 'owner') || String(b.app_seen_at || '').localeCompare(String(a.app_seen_at || '')); }).map(function (p) { return '<option value="' + p.id + '"' + (who && who.id === p.id ? ' selected' : '') + '>' + esc(bookName(p)) + (p.role !== 'owner' && p.city_name ? ' · ' + esc(p.city_name) : '') + '</option>'; }).join('') + (m ? [] : consoleBookList()).map(function (p) { return '<option value="c:' + p.id + '">' + esc(p.name) + ' · consoles</option>'; }).join('') + '</select>' : '') +
      (!m ? '<label>Buying or selling?</label><select id="mk"><option value="buy">Buying</option><option value="buy_mp"' + (bookKind === 'buy' && bookVia === 'marketplace' ? ' selected' : '') + '>Buying off Marketplace</option><option value="sell"' + (bookKind === 'sell' ? ' selected' : '') + '>Selling</option></select>' : '') +
      '<div id="stockwrap" hidden><label>Which item from your stock?</label><select id="stk"><option value="">Loading your stock…</option></select><div class="hint" id="stkh">Only items marked for Marketplace are listed. Pick one so tapping Sold marks it sold in your app. Picking a console fills in what you’re selling.</div></div>' +
      '<label id="lsn">Seller’s name</label><input id="sn" autocomplete="off" value="' + esc(m ? m.seller_name : '') + '">' +
      '<label id="lsc">Seller’s phone number (needed to book)</label><input id="sc" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 0412 345 678" value="' + esc(m ? m.seller_contact || '' : '') + '"><div class="hint" id="hsc">The partner gets this on their meetup card so they can message the seller. A meetup can’t be booked without it.</div>' +
      '<div id="pblocks">' + (m ? (phonesOf(m) || [m]) : [window.__bookPrefill && window.__bookPrefill.phone && window.__bookPrefill.phone.model ? window.__bookPrefill.phone : null]).map(phoneBlock).join('') + '</div>' +
      '<button type="button" class="secondary" id="addphone" style="margin-top:10px">＋ Add another phone</button>' +
      '<label id="swlabel">' + esc(whenLabel(who)) + '</label><input id="sw" type="datetime-local" value="' + (m ? toZonedInput(m.starts_at, typedTz(m.location, tz)) : '') + '"><div id="slots" class="chips" style="margin-top:8px"></div><div class="hint" id="tzh"></div><div class="hint" id="avh"></div>' +
      '<div id="spkwrap" hidden><label style="display:flex;gap:10px;align-items:center;margin-top:12px"><input type="checkbox" id="spk" style="width:auto"> Declan collects it from the seller’s place (pickup fee)</label><div id="spksub" hidden><label>Seller’s street address</label><input id="sadr" autocomplete="off" placeholder="e.g. 12 Example Street" value="' + esc(m && m.pickup && m.location && m.location !== m.pickup_suburb && !/address to come/i.test(m.location) ? m.location : '') + '"><div class="hint">Goes on the meetup card with a Map link. Leave it empty if you don’t have it yet, and add it with Edit later.</div><label>Seller’s suburb</label><input id="ssub" autocomplete="off" placeholder="e.g. Kirwan" value="' + esc(m ? m.pickup_suburb || '' : (window.__bookPrefill && window.__bookPrefill.suburb) || '') + '"><div class="hint" id="spkh"></div></div></div>' +
      '<div id="wherewrap"><label>Where are they meeting?</label><select id="slp" hidden style="margin-bottom:8px"></select><input id="sl" autocomplete="off" placeholder="e.g. Stockland Aitkenvale, food court" value="' + esc(m ? m.location || '' : '') + '"></div>' +
      '<label id="snlabel">Notes for ' + esc(who ? who.name : 'them') + ' (optional)</label><textarea id="sx" rows="2">' + esc(m ? m.notes || '' : '') + '</textarea>' +
      '<div class="err" id="err"></div></div><button id="save">' + (m ? 'Save changes' : 'Book it') + '</button><div class="gap"></div><button class="secondary" id="cancel">Cancel</button>' + (m ? '<div class="gap"></div><button class="secondary" id="delbook" style="color:var(--red)">Delete this booking</button>' : ''));
    $('cancel').onclick = function () { backFromBooking(m); };
    if ($('delbook')) $('delbook').onclick = async function () {
      if (allPhones().some(function (p) { return p.meetup_id === id; })) { alert('A phone has already been logged from this booking, so it can’t be deleted.'); return; }
      if (!confirm('Delete the booking with ' + m.seller_name + '? This can’t be undone, and no more reminders will go to them.')) return;
      var r = await sb.from('partner_meetups').delete().eq('id', id).select('id');
      if (r.error || !r.data || !r.data.length) { alert('Couldn’t delete it. Check your signal and try again.'); return; }
      await refreshPhones(); go('omeetups');
    };
    // picking the consoles partner swaps to the console form (it keeps Buying or Selling)
    if ($('sp')) $('sp').addEventListener('change', function (e) { if (this.value.indexOf('c:') === 0) { e.stopImmediatePropagation(); window.CONSOLES.book(this.value.slice(2), bookKind); } });
    // every choice on show: as a dropdown it looked like a fixed box, and picking Declan was easy to miss
    if ($('sp')) (function (sel) {
      var row = document.createElement('div'); row.className = 'chips'; row.id = 'spchips';
      var mark = function () { Array.prototype.forEach.call(row.children, function (b) { b.classList.toggle('on', b.getAttribute('data-sp') === sel.value); }); };
      Array.prototype.forEach.call(sel.options, function (o) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = o.textContent; b.setAttribute('data-sp', o.value);
        b.onclick = function () { if (sel.value === o.value) return; sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); mark(); };
        row.appendChild(b);
      });
      sel.hidden = true; sel.parentNode.insertBefore(row, sel.nextSibling); mark();
    })($('sp'));
    if (!m && window.__bookPrefill) { var pf = window.__bookPrefill; window.__bookPrefill = null; if ($('sn') && pf.sn) $('sn').value = pf.sn; if ($('sc') && pf.sc) $('sc').value = pf.sc; if ($('sl') && pf.sl) $('sl').value = pf.sl; if ($('sx') && pf.sx) $('sx').value = pf.sx; }
    function applyKind() {
      var sale = bookKind === 'sell';
      if ($('lsn')) $('lsn').textContent = sale ? 'Buyer’s name' : 'Seller’s name';
      if ($('lsc')) $('lsc').textContent = sale ? 'Buyer’s phone number (needed to book)' : 'Seller’s phone number (needed to book)';
      if ($('hsc')) $('hsc').textContent = sale ? 'The reminder texts are written for a buyer collecting what you’re selling. A meetup can’t be booked without a number.' : 'The partner gets this on their meetup card so they can message the seller. A meetup can’t be booked without it.';
      var mp = !sale && bookVia === 'marketplace';
      all('.pm-ml').forEach(function (l) { l.textContent = sale ? 'What are you selling?' : 'Phone model'; });
      all('.pm-ol').forEach(function (l) { l.textContent = sale ? 'Or type it yourself (anything, e.g. Nintendo Switch OLED)' : 'Type the phone'; });
      all('.pblock').forEach(function (b) { var sl = b.querySelector('.pm-sel'), ow = b.querySelector('.pm-otherwrap'); if (ow && sl) ow.hidden = !(sale || sl.value === '__other'); });
      all('.pm-other').forEach(function (q) { q.placeholder = sale ? 'e.g. Nintendo Switch OLED' : ''; });
      all('.pm-sel option[value="__other"]').forEach(function (o) { o.textContent = sale ? 'Not a phone: Switch, console, other (type it)' : 'Other (type it)'; });
      all('.pblock').forEach(function (b) {
        var ser = b.querySelector('.pm-ser'), ms = b.querySelector('.pm-sel'); if (!ser || !ms) return;
        var cur = ser.value, hasC = Array.prototype.some.call(ser.options, function (o) { return o.value === 'Consoles'; });
        if (sale === hasC) return;
        if (!sale && cur === 'Consoles') { ser.innerHTML = seriesOptions('', false); ms.innerHTML = modelSelOptions('', '', false); ms.dispatchEvent(new Event('change')); }
        else ser.innerHTML = seriesOptions(cur, sale);
      });
      all('.pm-il').forEach(function (l) { l.textContent = sale ? 'About it (optional)' : 'Issues'; });
      all('.pm-issues').forEach(function (q) { q.placeholder = sale ? 'e.g. battery 90%, comes with case.' : 'e.g. cracked screen, battery 82%'; });
      all('.pm-ql').forEach(function (l) { l.textContent = sale ? 'Price you’re selling it for ($)' : mp ? 'Price you agreed to pay ($)' : 'Quote for this phone ($)'; });
      all('.pm-quote').forEach(function (q) { q.placeholder = sale ? 'e.g. 400' : mp ? 'e.g. 230' : 'e.g. 230-260'; });
      var mpp = $('sp') ? partnerById($('sp').value) : who;
      if ($('hsc') && mp) $('hsc').textContent = mpp && mpp.role !== 'owner' ? 'The texts for the seller have no name and no business on them, so it reads like a private buyer. A meetup can’t be booked without a number.' : 'The reminder texts go out as you (Ethan from Marketplace) and say you are picking the phone up. A meetup can’t be booked without a number.';
      if ($('spkwrap')) $('spkwrap').hidden = sale || !isPickupPartner();
      if ($('mk')) $('mk').value = bookKind === 'sell' ? 'sell' : bookVia === 'marketplace' ? 'buy_mp' : 'buy';
      var pk = $('sp') ? partnerById($('sp').value) : who, wantStock = sale && !!(pk && pk.role === 'owner');
      if ($('stockwrap')) { $('stockwrap').hidden = !wantStock; if (wantStock && !$('stk').dataset.loaded) fillStock(); }
    }
    async function fillStock() {
      var sel = $('stk'); sel.dataset.loaded = '1';
      var items = await loadStock();
      if (!items) { sel.innerHTML = '<option value="">Couldn’t load your stock: record the sale in your own app</option>'; return; }
      // a sale already linked to something no longer marked for Marketplace keeps its link
      var kept = m && m.stock_item_id && !items.some(function (x) { return x.id === m.stock_item_id; }) ? '<option value="' + esc(m.stock_item_id) + '" selected>The item already linked</option>' : '';
      sel.innerHTML = '<option value="">' + (items.length ? 'Not linked (I’ll record it myself)' : 'Nothing is marked for Marketplace right now') + '</option>' + kept + items.map(function (it) { return '<option value="' + esc(it.id) + '"' + (m && m.stock_item_id === it.id ? ' selected' : '') + '>' + esc(stockLabel(it)) + '</option>'; }).join('');
      sel.onchange = function () {
        var it = items.filter(function (x) { return x.id === sel.value; })[0]; if (!it) return;
        var blk = document.querySelector('.pblock'); if (!blk) return;
        var ms = blk.querySelector('.pm-sel');
        if (ms && setBlockModel(blk, it.phone_model)) {
          var gb = blk.querySelector('.pm-gb'); if (gb && it.storage_gb) { gb.value = String(it.storage_gb); }
        } else if (ms && !/^iphone/i.test(String(it.phone_model || '')) && it.phone_model) {
          ms.value = '__other'; ms.dispatchEvent(new Event('change')); var ot = blk.querySelector('.pm-other'); if (ot) ot.value = it.phone_model;
        }
        var iss = blk.querySelector('.pm-issues'); if (iss && !iss.value.trim()) iss.value = [it.battery_health_percent ? 'battery ' + it.battery_health_percent + '%' : '', it.issues || ''].filter(Boolean).join(', ');
      };
    }
    if ($('mk')) $('mk').onchange = function () { bookKind = this.value === 'sell' ? 'sell' : 'buy'; bookVia = this.value === 'buy_mp' ? 'marketplace' : 'lead'; applyKind(); };
    bindPhoneBlocks(); applyKind();
    if ($('chat')) $('chat').oninput = function () {
      var got = window.HQPLUS.readChat(this.value), did = [], set = function (el, v) { if (!el || v == null) return false; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; };
      if (got.when && set($('sw'), got.when)) did.push('time');
      if (got.phone && set($('sc'), got.phone)) did.push('number');
      var blk = document.querySelector('.pblock');
      if (blk && got.model) {
        // use the price list's own spelling (mini / Mini), and type it in if the list doesn't have that model
        var known = catalogue.models.filter(function (x) { return x.name.toLowerCase() === got.model.toLowerCase(); })[0];
        if (known && setBlockModel(blk, known.name)) { did.push('phone'); if (got.storage) set(blk.querySelector('.pm-gb'), String(got.storage)); }
        else {
          var ser = blk.querySelector('.pm-ser'), ms = blk.querySelector('.pm-sel'), sr = (got.model.match(/iPhone (\d+)/) || [])[1];
          var fam = sr && ser ? Array.prototype.filter.call(ser.options, function (o) { return o.value.indexOf('iPhone ' + sr + ' ') === 0; })[0] : null;
          if (fam && ms) { set(ser, fam.value); if (set(ms, '__other') && set(blk.querySelector('.pm-other'), got.model)) did.push('phone'); }
        }
      }
      if (blk && got.price && set(blk.querySelector('.pm-quote'), got.price)) did.push('price');
      if (got.place && set($('sl'), got.place)) did.push('place');
      $('chath').textContent = did.length ? 'Filled in: ' + did.join(', ') + '. Check them before you book.' : 'It fills in the time, number, phone, price and place for you.';
    };
    $('addphone').onclick = function () { $('pblocks').insertAdjacentHTML('beforeend', phoneBlock(null)); bindPhoneBlocks(); };
    // the best free times, one tap each (Declan and Ethan's own; the 1 pm finding comes from Declan's numbers)
    function slotChips(p, v) {
      var el = $('slots'); if (!el) return;
      if (!p || !(p.role === 'owner' || /^declan/i.test(p.name || ''))) { el.innerHTML = ''; return; }
      var day = v ? v.slice(0, 10) : '', list = day ? bestSlots(p.id, day, m && m.id, 4).map(function (t) { return { day: day, min: t, label: hmText(t) }; }) : nextSlots(p.id, m && m.id, dayKey(1, p.timezone), 3, 1);
      el.innerHTML = list.map(function (o) { return '<button type="button" class="chip" data-bslot="' + o.day + 'T' + hmInput(o.min) + '">' + esc(o.label) + '</button>'; }).join('');
      all('[data-bslot]', el).forEach(function (b) { b.onclick = function () { $('sw').value = b.getAttribute('data-bslot'); availHint(); }; });
    }
    // what the partner said about the day you're booking
    function availHint() {
      var p = $('sp') ? partnerById($('sp').value) : who, v = $('sw').value; slotChips(p, v); if (!p) return null;
      if (p.role === 'owner') { $('avh').textContent = ''; return null; } // booking for yourself: no one to check with
      if (!v) { $('avh').textContent = ''; return null; }
      var a = availFor(p, v.slice(0, 10)), mins = inputMin(v.slice(11)), out = false;
      if (!a) { $('avh').innerHTML = '<span class="muted">' + esc(p.name) + ' hasn’t said when he’s free that day.</span>' + askTimesLink(p, v.slice(0, 10), 'maplink'); return null; }
      out = !a.ok || (mins !== null && !inWins(a, mins));
      var ask = '';
      if (out && p.ship_phone) { var tf = new Date(v).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }); ask = ' <a class="maplink" href="' + smsTo(telFor(p.ship_phone), 'Hey ' + String(p.name).split(' ')[0] + ', a seller can only do ' + tf + ' (' + new Date(v.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'long' }) + '). Can you make that time?') + '">Text to ask</a>'; }
      $('avh').innerHTML = (out ? '<span style="color:var(--amber)">⚠ ' : '<span style="color:var(--green)">✓ ') + esc(p.name) + ': ' + esc(a.text) + '</span>' + ask;
      return out ? a : null;
    }
    $('sw').onchange = availHint; $('sw').oninput = availHint; availHint();
    // the partner's usual meeting spot goes in for you (you can still change it)
    var lastSpot = m && who && who.meet_location || '';
    function fillSpot() { var p = $('sp') ? partnerById($('sp').value) : who; if ((!m || (p && p.id !== m.partner_id)) && p && p.meet_location && (!$('sl').value || $('sl').value === lastSpot)) { $('sl').value = p.meet_location; } lastSpot = p && p.meet_location || ''; }
    function spotPerson() { return $('sp') ? partnerById($('sp').value) : who; }
    // where they're meeting as it will be saved ("somewhere else in Sydney" gets ", Sydney" on the end)
    // on a pickup the place is the seller's own address (or their suburb until Ethan has it)
    function collecting() { return !!($('spk') && $('spk').checked && !$('spksub').hidden); }
    function sellerPlace() {
      var a = $('sadr').value.trim(), sub = $('ssub').value.trim();
      if (!a) return sub;
      return sub && a.toLowerCase().indexOf(sub.toLowerCase()) < 0 ? a + ', ' + sub : a;
    }
    function spot() { if (collecting()) return sellerPlace() || 'Seller’s place (address to come)'; var v = $('sl').value.trim(); if (!$('slp').hidden && $('slp').value === 'syd' && v && !meetTz(v, '')) v += ', Sydney'; return v; }
    function spotTz() { if (collecting()) return spot(); return !$('slp').hidden && $('slp').value === 'syd' ? 'x, Sydney' : spot(); }
    function timeLabel() {
      var loc = spotTz(), syd = !!meetTz(loc, '');
      $('swlabel').textContent = syd ? 'Date and time (Sydney time)' : whenLabel(spotPerson());
      $('tzh').textContent = tzHint($('sw').value, loc);
    }
    function spotUi() {
      var p = spotPerson(), usual = (p && p.meet_location) || '', today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Brisbane' }), on = !!(p && p.role === 'owner' && usual && today <= TEMP_SPOT_UNTIL);
      $('slp').hidden = !on;
      if (!on) { if (!m && meetTz($('sl').value, '')) $('sl').value = usual; $('sl').hidden = false; timeLabel(); return; }
      var away = today < TEMP_SPOT_UNTIL;
      if (!m && (!$('sl').value || (away && $('sl').value === usual))) $('sl').value = away ? TEMP_SPOT : usual;
      var v = $('sl').value, pick = /westfield\s+burwood/i.test(v) ? TEMP_SPOT : meetTz(v, '') ? 'syd' : !away && v === usual ? usual : 'other';
      var opts = (away ? [] : [[usual, usual]]).concat([[TEMP_SPOT, TEMP_SPOT], ['syd', 'Somewhere else in Sydney (type it)'], ['other', away ? 'Somewhere in Brisbane (type it)' : 'Somewhere else (type it)']]);
      $('slp').innerHTML = opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === pick ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
      $('sl').hidden = pick !== 'other' && pick !== 'syd'; timeLabel();
    }
    $('slp').onchange = function () { var typed = this.value === 'other' || this.value === 'syd'; $('sl').value = typed ? '' : this.value; $('sl').hidden = !typed; if (typed) $('sl').focus(); timeLabel(); };
    $('sl').oninput = timeLabel;
    $('sw').addEventListener('input', timeLabel); $('sw').addEventListener('change', timeLabel);
    if ($('sp')) $('sp').onchange = function () { var np = spotPerson(); $('snlabel').textContent = 'Notes for ' + (np ? np.name : 'them') + ' (optional)'; availHint(); fillSpot(); spotUi(); };
    fillSpot(); spotUi();
    // Townsville pickups: the suburb sets Declan's fee ($40 if the seller is under a 20 minute drive from him, else $50; no suburb yet = $50)
    var pickFee = 5000, pickMin = null;
    function isPickupPartner() { var p = $('sp') ? partnerById($('sp').value) : who; return !!p && p.role !== 'owner' && /townsville/i.test((p.price_city || '') + ' ' + (p.city_name || '')); }
    function pickupUi() {
      var on = isPickupPartner() && bookKind !== 'sell'; $('spkwrap').hidden = !on; $('spksub').hidden = !on || !$('spk').checked; $('wherewrap').hidden = on && $('spk').checked;
    }
    async function pickupCalc() {
      var sub = $('ssub').value.trim(); pickFee = 5000; pickMin = null;
      if (!sub) { $('spkh').textContent = 'No suburb yet: counted as $50. Add it when you have the address.'; return; }
      $('spkh').textContent = 'Working out the drive…';
      try { var r = await sb.functions.invoke('drive', { body: { suburb: sub, city: 'townsville' } }); var d = r && r.data; if (d && d.found) { pickFee = d.fee_cents; pickMin = d.min; $('spkh').textContent = d.min + ' min drive from Declan, ' + Math.round(d.km) + ' km: fee ' + money(d.fee_cents) + '.'; } else $('spkh').textContent = 'Couldn’t find that suburb: counted as $50.'; }
      catch (e) { $('spkh').textContent = 'Couldn’t work it out just now: counted as $50.'; }
    }
    var pf0 = window.__bookPrefill || {};
    if (m ? m.pickup : pf0.pickup) $('spk').checked = true;
    $('spk').onchange = function () { pickupUi(); if ($('spk').checked) pickupCalc(); };
    $('ssub').onchange = pickupCalc;
    // an address with the suburb on the end fills the suburb in, so the pickup fee is still worked out
    $('sadr').onchange = function () {
      var bits = this.value.split(',').map(function (x) { return x.replace(/\b(QLD|Queensland|\d{4})\b/gi, '').trim(); }).filter(Boolean);
      if (bits.length > 1 && !$('ssub').value.trim()) { $('ssub').value = bits[bits.length - 1]; pickupCalc(); }
    };
    if ($('sp')) { var oldSp = $('sp').onchange; $('sp').onchange = function () { oldSp.call(this); pickupUi(); applyKind(); }; }
    pickupUi(); if ($('spk').checked && !$('spksub').hidden) pickupCalc();
    var newId = uuid(); // one id per form, so saving twice can't book twice
    $('save').onclick = async function () {
      var picked = $('sp') ? partnerById($('sp').value) : who, ptz = picked ? (picked.timezone || 'Australia/Brisbane') : tz;
      var list = readPhoneBlocks(), which = function (i) { return list.length > 1 ? ' for phone ' + (i + 1) : ''; }, noModel = -1, noQuote = -1, when = $('sw').value ? zonedToUtc($('sw').value, typedTz(spot(), ptz)) : null, declan = picked, err = '';
      list.forEach(function (x, i) { if (!x.model && noModel < 0) noModel = i; if (!x.quote && noQuote < 0) noQuote = i; });
      var sellMode = bookKind === 'sell';
      if (!$('sn').value.trim()) err = sellMode ? 'Enter the buyer’s name.' : 'Enter the seller’s name.';
      else if (String($('sc').value).replace(/\D/g, '').length < 8) err = (sellMode ? 'Enter the buyer’s phone number.' : 'Enter the seller’s phone number.') + ' A meetup can’t be booked without it.';
      else if (!list.length) err = 'Add a phone.';
      else if (noModel > -1) err = sellMode ? 'Choose what you’re selling' + which(noModel) + ', or pick “Not a phone” and type it.' : 'Choose the phone model' + which(noModel) + '.';
      else if (noQuote > -1) err = sellMode ? 'Enter the price' + which(noQuote) + ', like 400.' : 'Enter the quote' + which(noQuote) + ', like 230-260.';
      else if (!when || isNaN(when)) err = 'Pick the date and time.';
      else if (!collecting() && !$('sl').value.trim()) err = 'Enter where they’re meeting.';
      else if (collecting() && !sellerPlace()) err = 'Enter the seller’s address or suburb.';
      else if (!declan) err = 'Their login isn’t set up yet.';
      else if (!navigator.onLine) err = 'You need signal to book a meetup.';
      if (err) { $('err').textContent = err; return; }
      var outside = availHint(); if (outside && !confirm('That’s outside ' + (picked ? picked.name : 'their') + '’s free times (' + outside.text + '). Book it anyway?')) return;
      $('save').disabled = true;
      var isPick = isPickupPartner() && bookKind !== 'sell' && $('spk').checked; if (isPick && pickMin === null && $('ssub').value.trim()) await pickupCalc();
      var stockId = bookKind === 'sell' && $('stockwrap') && !$('stockwrap').hidden && $('stk') ? ($('stk').value || null) : null;
      var fields = Object.assign(stockId !== null || (m && m.stock_item_id) ? { stock_item_id: stockId } : {}, { seller_name: $('sn').value.trim(), seller_contact: $('sc').value.trim(), starts_at: when.toISOString(), location: spot(), notes: $('sx').value.trim() || null, pickup: isPick, pickup_suburb: isPick ? ($('ssub').value.trim() || null) : null, pickup_drive_min: isPick ? pickMin : null, pickup_fee_cents: isPick ? pickFee : null }, phoneFields(list));
      var made = Object.assign({ id: newId, partner_id: declan.id, status: 'booked', kind: bookKind, via: bookKind === 'sell' ? 'lead' : bookVia }, fields);
      var wasAt = m ? new Date(m.starts_at).getTime() : 0, wasPlace = m ? (m.location || '') : ''; // read before saving
      // a no-show (or dropped) meetup given a new time is booked again
      if (m && ['no_show', 'no_sale', 'cancelled'].indexOf(m.status) > -1 && wasAt !== when.getTime() && when.getTime() > Date.now()) fields.status = 'booked';
      // moved to someone else: saved first and on its own, so they get it as a new meetup (and its reminders), not as a change
      if (m && declan.id !== m.partner_id) {
        var again = m.status === 'booked' || fields.status === 'booked' ? { created_at: new Date().toISOString(), notified_new_at: null, reminded_at: null, day_before_reminded_at: null, morning_reminded_at: null, outcome_reminded_at: null, outcome_alerted_at: null } : {};
        var mv = await sb.from('partner_meetups').update(Object.assign({ partner_id: declan.id }, again)).eq('id', id).select('id');
        if (mv.error || !mv.data || !mv.data.length) { $('err').textContent = 'Couldn’t move it. Check your signal and try again.'; $('save').disabled = false; return; }
      }
      var r = m ? await sb.from('partner_meetups').update(fields).eq('id', id).select('id') : await sb.from('partner_meetups').insert(made);
      // same form saved again after a dropped reply: the first one landed, so change that booking instead of adding another
      if (!m && r.error && r.error.code === '23505') r = await sb.from('partner_meetups').update(fields).eq('id', made.id).select('id');
      if (r.error) { $('err').textContent = 'Couldn’t save: ' + r.error.message; $('save').disabled = false; return; }
      await refreshPhones();
      if (!m) { go(isOwner() && forOwnerMeetup(made) ? 'omine' : 'omeetups'); if (isOwner()) askConfirm(made.seller_name, made.seller_contact, bookedText(made), bookedKey(made)); return; }
      if (!isOwner() || DEALS_APP) return go('omeetups');
      // a new time or place: back to where it was opened from, with the new text ready to send
      var now2 = meetups.filter(function (x) { return x.id === id; })[0] || Object.assign({}, m, fields);
      var newTime = wasAt !== when.getTime(), newPlace = wasPlace !== (fields.location || '');
      backFromBooking(now2);
      if ((newTime || newPlace) && now2.status === 'booked' && when.getTime() > Date.now() && now2.seller_contact && newTexts(now2)) askConfirm(now2.seller_name, now2.seller_contact, bookedText(now2), bookedKey(now2), newTime ? 'Time changed ✓' : 'Place changed ✓');
    };
  };

  // ---------- boot ----------
  // Opens the screen a notification or link points at. qs = the link's query ("?go=deals&l=<listing>", "?go=meetups&m=<id>" ...).
  var pendingDeep = null;
  // The service worker leaves the tapped alert's link here when it hands it to an app that is already open. If the message to the page was lost (iPhone freezes pages), the app finds the link when it wakes.
  async function consumeTap() {
    if (!('caches' in window)) return;
    try {
      var c = await caches.open('c4p-tap'), r = await c.match('tap'); if (!r) return;
      var t = await r.json(); await c.delete('tap');
      if (!t || !t.url || Date.now() - t.t > 120000) return;
      var u = new URL(t.url, location.href); if (u.pathname !== location.pathname) return; // it was meant for the other app
      if (!isOwner() && !DEALS_APP) { pendingDeep = u.searchParams; return; }
      runDeep(u.searchParams);
    } catch (e) { /* ignore */ }
  }
  // a new version can reload the app just after an alert is tapped; keep the link so it still lands on that screen
  var lastDeep = null;
  function reloadKeepingTap() { if (lastDeep && Date.now() - lastDeep.t < 15000) { var q = lastDeep.q; lastDeep = null; location.replace(location.pathname + '?' + q); } else location.reload(); }
  function runDeep(qs) {
    var deep = qs.get('go');
    if (!deep && DEALS_APP && (qs.get('l') || qs.get('f'))) deep = 'deals';
    if (!deep) return;
    lastDeep = { q: qs.toString(), t: Date.now() };
    if (deep === 'consoles') { window.__consoleFocus = qs.get('c'); if (VIEWS.consoles) go(CONSOLE_APP ? 'cpick' : 'consoles'); else window.__wantConsoles = true; return; }
    if (isVA() && deep === 'followups') go('vafollow');
    if (isVA() && deep === 'meetups') go('vameetups');
    if (deep === 'meetups' && !isOwner() && !isVA()) go('meetups');
    // notification taps open the exact screen: Ethan's own meetup -> Mine, a partner's -> Partners on that partner; the card is scrolled into view once it has loaded
    if (deep === 'meetups' && isOwner()) {
      var dq = qs, dm = dq.get('m'), dpp = dq.get('p');
      if (dq.get('own')) go('omine'); else { if (dpp) { viewing = dpp; save('viewing', viewing); } go('omeetups'); }
      if (dm) focusMeetupCard(dm);
    } else if (deep === 'meetups' && qs.get('m')) focusMeetupCard(qs.get('m'));
    if (deep === 'avail' && !isOwner()) go('avail');
    if (deep === 'ship') go(isOwner() ? 'oship' : 'ship');
    if (deep === 'deals' && (isOwner() || DEALS_APP)) { var dl = qs.get('l'); dealFilter = qs.get('f') === 'chase' ? 'messaged' : 'all'; dealCity = 'all';
      if (dl) { delete dcardState[dl]; go('dcard', dl); } else go('odeals'); }
    if (deep === 'statement' && isOwner()) { var dp = qs.get('p'); if (dp) { viewing = dp; save('viewing', viewing); } stmtK = null; go('ostatement'); }
  }
  async function boot() {
    if (CONSOLE_APP && !window.CONSOLES) await new Promise(function (r) { var t = setInterval(function () { if (window.CONSOLES) { clearInterval(t); r(); } }, 20); }); // consoles.js loads after this file
    if (window.BRAND && window.BRAND.va && !window.VA) await new Promise(function (r) { var t = setInterval(function () { if (window.VA) { clearInterval(t); r(); } }, 20); }); // the VA page loads va.js after this file
    if ('serviceWorker' in navigator) {
      var had = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(function () {});
      // a tapped notification while the app is already open: the service worker hands us the link and we open that screen (more reliable on iPhone than reloading the page)
      navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'resub') { ensurePush(); return; }
      if (e.data && e.data.type === 'deeplink') { try { if ('caches' in window) caches.open('c4p-tap').then(function (c) { return c.delete('tap'); }).catch(function () {}); runDeep(new URL(e.data.url, location.href).searchParams); } catch (x) { /* ignore a bad link */ } } });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!had) { had = true; return; } // first install, nothing to refresh
        // A new version is ready. Don't reload while Declan is looking at the screen (that's the flash): wait until he leaves the app or goes Home.
        if ((document.hidden || Date.now() - resumedAt < 8000) && !midForm()) reloadCovered(); else pendingReload = true;
      });
    }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* not supported */ }
    document.addEventListener('focusin', function (e) { var t = e.target; if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox'))) document.body.classList.add('kb'); });
    setInterval(function () { var a = document.activeElement; if (document.body.classList.contains('kb') && !(a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox')))) document.body.classList.remove('kb'); }, 1500);
    document.addEventListener('focusout', function () { setTimeout(function () { var a = document.activeElement; if (!(a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox')))) document.body.classList.remove('kb'); }, 80); });
    if (!window.CONFIG || !window.CONFIG.SUPABASE_URL) { shell('<h1>Not set up yet</h1><p class="muted">Tell Ethan the app isn’t connected.</p>'); return; }
    sb = window.supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } });
    session = await liveSession();
    if (!session && hasStoredLogin()) session = { offlineUntilSignal: true };
    renderBanner();
    if (!session) return go('login');
    // a VA login left in this browser (the VA app and the partner apps share one address) must not open a partner page: it has no VA screens and used to leave a blank page
    if (isVA() && !(window.BRAND && window.BRAND.va) && !CONSOLE_APP) { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; clearCaches(); renderBanner(); return go('login', 'This browser was logged in as the VA. Log in below with your buying login. (The VA app on its own Home Screen icon keeps its own login.)'); }
    routeToMyCity();
    go(homeView());
    // HQ only: a home screen app has no browser pull-to-refresh, so add it (the library is only loaded by hq.html)
    if (window.PullToRefresh) window.PullToRefresh.init({
      mainElement: '#app', distThreshold: 70, distMax: 90, distReload: 55,
      instructionsPullToRefresh: 'Pull to refresh', instructionsReleaseToRefresh: 'Let go to refresh', instructionsRefreshing: 'Refreshing',
      shouldPullToRefresh: function () { return isOwner() && window.scrollY <= 0 && ['otoday', 'omine', 'omeetups', 'phones', 'oship', 'odeals'].indexOf(current) > -1 && !typingNow(); },
      onRefresh: function () { return Promise.all([refreshPhones(), window.CONSOLES ? window.CONSOLES.refresh() : null]); }
    });
    // remembered for the service worker, so a tapped alert opens in HQ and not the partner page
    try { if ('caches' in window && /\/hq\.html$/.test(location.pathname)) caches.open('c4p-app').then(function (c) { return c.put('home', new Response('hq.html')); }).catch(function () {}); } catch (e) { /* not supported */ }
    var deepQs = new URLSearchParams(location.search), deep = deepQs.get('go');
    runDeep(deepQs);
    // the saved profile can be missing at the very first moment (new install, cleared storage): a tapped alert must still open its screen once we know it is Ethan
    if (deep && !isOwner() && !DEALS_APP && ['deals', 'statement', 'meetups'].indexOf(deep) > -1) pendingDeep = deepQs;
    if (deep === 'agreement' && !isOwner()) loadProfile().then(function () { if (profile.agreement_version) go('agreement'); });
    if (deep || (DEALS_APP && (deepQs.get('l') || deepQs.get('f')))) history.replaceState(null, '', location.pathname);
    consumeTap();
    if (DEALS_APP) { setTimeout(renderSentAsk, 600); setInterval(function () { if (!document.hidden && ['dnew', 'dchase', 'dhist'].indexOf(current) > -1 && !typingNow() && !(document.activeElement && document.activeElement.id === 'dsearch')) go(current, undefined, true); }, 60000); } // ages ("3 min ago") keep counting
    loadCatalogue(); loadProfile().then(function () { startDealsLive(); if (pendingDeep) { var q = pendingDeep; pendingDeep = null; if (isOwner()) runDeep(q); else go(homeView()); } }); refreshPhones(); syncQueue(); ensurePush();
    window.addEventListener('online', function () { loadCatalogue(); loadProfile(); syncQueue(); renderBanner(); });
    window.addEventListener('offline', renderBanner);
    window.addEventListener('pageshow', function (e) { if (e.persisted) setTimeout(function () { if (!document.querySelector('#app .view') && session) location.reload(); }, 500); });
    var hiddenAt = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { hiddenAt = Date.now(); if (pendingReload && !midForm()) location.reload(); return; }
      var away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
      resumedAt = Date.now(); consumeTap(); if (DEALS_APP) setTimeout(renderSentAsk, 350); syncQueue(); refreshPhones(); ensurePush(); restartDealsLive(); // if iOS dropped the alert registration while the app was closed, put it back the moment the app opens
      // Coming back from Facebook / Messenger (the app can be starved of memory while they are open) can leave a blank white page. If the screen is empty a moment after returning, reload it.
      setTimeout(function () { if (!document.hidden && !document.querySelector('#app .view') && session) reloadKeepingTap(); }, 700);
      // A phone keeps the app frozen in memory, so reopening it shows the OLD version (old tabs, old screens you can tap) until the new one loads: that was the glitch.
      // After a real break, cover the whole screen the instant the app comes back, ask whether there is a newer version, and either reload straight into it or take the cover off. Nothing old can be tapped.
      var cover = null;
      if (away > 15000 && !midForm()) {
        cover = document.createElement('div');
        cover.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;font:600 16px -apple-system,system-ui,sans-serif;color:#9aa6b8;background:' + (getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#070d1a') + ';';
        document.body.appendChild(cover);
        setTimeout(function () { if (cover && cover.parentNode && !cover.textContent) cover.textContent = 'Updating…'; }, 700);
      }
      var dropCover = function () { if (cover && cover.parentNode) cover.remove(); cover = null; };
      var giveUp = setTimeout(dropCover, 3000); // slow or no signal: never leave the screen covered
      var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null; if (ctl) setTimeout(function () { ctl.abort(); }, 2800);
      fetch('config.js', { cache: 'no-store', signal: ctl ? ctl.signal : undefined }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        clearTimeout(giveUp);
        var m = /APP_VERSION\s*:\s*['"]([^'"]+)['"]/.exec(t || '');
        if (m && m[1] && m[1] !== VERSION && !document.hidden) {
          if (midForm()) { pendingReload = true; dropCover(); return; }
          if (!cover) { cover = document.createElement('div'); cover.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;font:600 16px -apple-system,system-ui,sans-serif;color:#9aa6b8;background:' + (getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#070d1a') + ';'; document.body.appendChild(cover); }
          cover.textContent = 'Updating…'; reloadKeepingTap(); setTimeout(dropCover, 5000);
        } else dropCover();
      }).catch(function () { clearTimeout(giveUp); dropCover(); });
      if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }).catch(function () {});
    });
    try { sb.rpc('seen_version', { p_version: VERSION }).then(function () {}, function () {}); } catch (e) { /* offline */ }
    setInterval(syncQueue, 30000);
    setInterval(function () { if (isVA() && !document.hidden && navigator.onLine) refreshPhones(); }, 60000); // Aston: pick up the partner's new times and bookings within a minute
  }
  // Helpers for va.js (Aston's screens). Getters, because the underlying lists are replaced as data arrives.
  window.APP = {
    esc: esc, $: $, all: all, toast: toast, shell: shell, go: go, VIEWS: VIEWS, uuid: uuid, money: money, load: load, save: save, smsTo: smsTo, telFor: telFor, mapsLink: mapsLink,
    sb: function () { return sb; }, session: function () { return session; }, profile: function () { return profile; }, settings: function () { return settings; },
    meetups: function () { return meetups; }, allMeetups: allMeetups, partners: function () { return partnersList; }, setPartners: function (l) { partnersList = l; save('partners', l); },
    avail: function () { return avail; }, availFor: availFor, inWins: inWins, dayKey: dayKey, hmText: hmText, inputMin: inputMin, partnerById: partnerById, viewingPartner: viewingPartner,
    timesTable: timesTable, forOwnerMeetup: forOwnerMeetup, zonedToUtc: zonedToUtc, toZonedInput: toZonedInput, meetTz: meetTz, typedTz: typedTz, tzHint: tzHint, askConfirm: askConfirm, tzParts: tzParts, fmtWhen: fmtWhen, meetupSections: meetupSections, bindMeetupActions: bindMeetupActions, availOwnerCard: availOwnerCard,
    ic: ic, bookedText: bookedText, bookedKey: bookedKey, newTexts: newTexts, deals: function () { return deals; }, phones: function () { return serverPhones; }, isOwner: isOwner,
    refreshPhones: refreshPhones, renderPushCard: renderPushCard, typingNow: typingNow, current: function () { return current; }, renderBanner: renderBanner, versionText: function () { return versionText(VERSION); },
    logout: async function () { try { await sb.auth.signOut(); } catch (e) { /* offline */ } session = null; current = ''; clearCaches(); go('login'); }
  };
  boot();
})();
