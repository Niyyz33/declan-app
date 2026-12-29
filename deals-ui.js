// Broken-phone cards for the HQ deals screen and the Today card. Pure string building (no app state) so the layout can be previewed and tested on its own.
// h = { esc, money, ago } supplied by app.js.
(function (root) {
  var R = root.DealsRule || (typeof require !== 'undefined' ? require('./deals-rule.js') : null);

  var KIND = { deal: ['flame', 'Deal'], damaged: ['wrench', 'Broken'], review: ['triangle-alert', 'Check it'], near: ['piggy-bank', 'Near miss'], check: ['circle-help', 'Too cheap?'] };
  function ic(h, n) { return h.ic ? h.ic(n) : ''; } // Lucide line icons, drawn by the app

  function name(d) { return [d.model || d.title || 'iPhone', d.storage_gb ? d.storage_gb + 'GB' : ''].filter(Boolean).join(' '); }
  function faultsOf(d) { return Array.isArray(d.faults) ? d.faults.map(String) : []; }
  // the chips and the Today row leave out the scraper's "battery flagged" marker (the battery % is in the note)
  function shownFaults(d) { return faultsOf(d).filter(function (f) { return !/battery health flagged/i.test(f); }); }

  // the buyer value, who it comes from, what the opener offers, and what is left if the seller says yes
  function numbers(d) {
    var v = R.value(d), who = 'Eric';
    var ask = d.asking != null ? Number(d.asking) : null, offer = R.offerOf(d);
    return { value: v, who: who, ask: ask, offer: offer, gap: v != null && ask != null ? ask - v : null, left: v != null && offer != null ? v - offer : null };
  }

  // what Declan is paid to collect a phone that Ethan agreed: $40 if the seller is under a 20 minute drive from him, $50 if further
  function pickupFee(d) { return R.pickupFee(d); }

  function photo(d, h, size) {
    var ok = d.image_url && /^https:\/\//.test(d.image_url);
    return '<a class="dc-photo" style="width:' + size + 'px;height:' + size + 'px" href="' + h.esc(d.url) + '" target="_blank" rel="noopener" aria-label="Open the listing">' +
      (ok ? '<img src="' + h.esc(d.image_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '<span class="dc-ph">' + ic(h, 'smartphone') + '</span></a>';
  }

  // "today" until 5:15 pm Brisbane, then "tomorrow"
  function pickupDay(now) { var b = new Date((now || new Date()).getTime() + 10 * 3600000); return b.getUTCHours() * 60 + b.getUTCMinutes() > 17 * 60 + 15 ? 'tomorrow' : 'today'; }
  // Openers saved before 23 Dec: put them in the current structure, and drop the "what's the damage?" ones. Also keeps today/tomorrow right.
  function tidyOpener(text, now) {
    if (!text || /what'?s the damage/i.test(text)) return null;
    return text.replace(/can pick up(?: today| tomorrow)? for \$/, 'can pick up ' + pickupDay(now) + ' for $').replace(/ Can leave shortly\./, '');
  }

  // The one first-message structure (Ethan, 23 Dec 2026), the same as the scraper's: it always states the price and the damage.
  // Used when the scraper sent none. No price, or damage we cannot name, means no message. Never a "what's the damage?" one.
  // The offer is the most that keeps his $50 minimum profit, and under $20 is not worth sending.
  function fallbackMessage(d, now) {
    var v = R.value(d); if (v == null) return null;
    var ask = d.asking != null ? Number(d.asking) : null;
    var offer = v - 50; if (ask != null) offer = Math.min(offer, ask - 20);
    offer = Math.floor(offer / 10) * 10; if (offer < 20) return null;
    var f = faultsOf(d).join(' ').toLowerCase(), parts = [];
    if (/back/.test(f)) parts.push('back'); if (/screen|display/.test(f)) parts.push('screen'); if (/lens/.test(f)) parts.push('camera lens'); else if (/camera/.test(f)) parts.push('camera');
    if (/charg/.test(f)) parts.push('charging port'); if (/face ?id/.test(f)) parts.push('Face ID'); if (/speaker/.test(f)) parts.push('speaker');
    if (!parts.length) return null;
    var verb = /Face ID|charging port|speaker/.test(parts.join(' ')) ? 'repaired' : 'replaced';
    var what = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
    var first = d.seller_name ? String(d.seller_name).split(' ')[0] : '';
    return (first ? 'Hey ' + first + '!' : 'Hey!') + ' super interested and can pick up ' + pickupDay(now) + ' for $' + offer + ' as we\'ll have to get the ' + what + ' ' + verb + ' \ud83d\ude01 Does that work for you?';
  }

  // varied follow-ups for a seller who has gone quiet (the same one each time looks like a bot)
  var FOLLOW = [
    function (f, m) { return 'Hey ' + f + '! Just checking in on the ' + m + ', is it still available? \ud83d\ude01'; },
    function (f, m) { return 'Hey ' + f + ', still got the ' + m + '? Still keen if so \ud83d\udc4d'; },
    function (f, m) { return 'Hi ' + f + '! Any luck deciding on the ' + m + '? Happy to sort it whenever suits.'; },
    function (f, m) { return 'Hey ' + f + ', circling back on the ' + m + '. Let me know if you are still selling \ud83d\ude01'; },
    function (f, m) { return 'Hey ' + f + '! Is the ' + m + ' still up for grabs? Keen to get it sorted.'; }
  ];
  function followUp(d, n) {
    var f = d.seller_name ? String(d.seller_name).split(' ')[0] : 'there', m = d.model ? String(d.model) : 'phone', h = 0, id = String(d.listing_id || '');
    for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return FOLLOW[(h + (n || 0)) % FOLLOW.length](f, m);
  }

  // the Asking / buyer price / Your offer tiles (or the one-line version once you have messaged) already carry the asking price, so the big price line is left out
  function showsNums(d) { return R.isBroken(d) && R.value(d) != null && d.availability !== 'pending'; }
  // one full card. opts.message is the current opening text (so the offer stepper survives a redraw).
  function card(d, h, hotFlag) {
    var n = numbers(d), faults = shownFaults(d), k = KIND[d.kind] || KIND.deal, hot = hotFlag !== undefined ? hotFlag : !!d.hot, broken = R.isBroken(d);
    var isCon = R.isConsole ? R.isConsole(d) : false, cat = isCon ? ['gamepad-2', 'Console'] : broken ? KIND.damaged : (d.kind === 'deal' || d.kind === 'near') ? ['gem', 'Mint'] : k; // 17 Dec: categories, no 'worth a message'
    var finished = d.status === 'bought' || d.status === 'skipped' || d.status === 'gone';
    var o = '<div class="dc' + (hot ? ' hot' : '') + (d.status !== 'new' ? ' done' : '') + '" id="dl-' + h.esc(d.listing_id) + '">';
    var hasPhoto = d.image_url && /^https:\/\//.test(d.image_url);
    o += '<div class="dc-top' + (hasPhoto ? '' : ' nophoto') + '">' + (hasPhoto ? photo(d, h, 64) : '') + '<div class="dc-main">' +
      '<div class="dc-tags">' + (d._new ? '<span class="dc-newpill">NEW</span>' : '') + (d.availability === 'pending' ? '<span class="dc-kind">' + ic(h, 'hourglass') + 'Pending</span>' : '<span class="dc-kind">' + ic(h, cat[0]) + cat[1] + '</span>') +
      '<span class="dc-where">' + h.esc(d.city || '') + ' · ' + h.esc(h.ago(d.found_at)) + '</span>' + (d.status === 'new' && Date.now() - new Date(d.found_at).getTime() > 2 * 3600000 ? '<span class="dc-old">' + ic(h, 'clock') + 'may be sold</span>' : '') + '</div>' +
      '<div class="dc-name">' + h.esc(name(d)) + '</div>' + (d.suburb ? '<div class="dc-sub">' + ic(h, 'map-pin') + h.esc(d.suburb) + (d.drive_km != null ? ' · ' + h.esc(Math.round(+d.drive_km)) + ' km · ' + h.esc(d.drive_min) + (/townsville/i.test(d.city || '') ? ' min from Declan · pickup fee $' + pickupFee(d) : ' min via tolls') : '') + '</div>' : '') +
      (showsNums(d) ? '' : '<div class="dc-price"><b>' + h.money(d.asking) + '</b>' + (d.prior_asking ? ' <span class="dc-drop">↓ was ' + h.money(d.prior_asking) + '</span>' : '') + '</div>') + '</div></div>';

    if (d.availability === 'pending') o += '<div class="dc-gap">Marked pending on Facebook. You get a buzz if it comes back.</div>';
    if (broken && n.value != null) {
      if ((d.status === 'messaged' || d.status === 'replied' || d.status === 'booked' || finished)) o += '<div class="dc-gap">Asked <b>' + h.money(n.ask) + '</b>' + (d.prior_asking ? ' <span class="dc-drop">↓ was ' + h.money(d.prior_asking) + '</span>' : '') + ' · ' + n.who + ' <b>~' + h.money(n.value) + '</b> · your offer <b>' + (n.offer != null ? h.money(n.offer) : '?') + '</b></div>';
      else {
      o += '<div class="dc-nums"><div><span>Asking</span><b>' + h.money(n.ask) + '</b>' + (d.prior_asking ? '<span class="dc-drop">↓ was ' + h.money(d.prior_asking) + '</span>' : '') + '</div><div><span>' + n.who + ' pays</span><b>~' + h.money(n.value) + '</b></div><div><span>Your offer</span><b>' + (n.offer != null ? h.money(n.offer) : '?') + '</b></div></div>';
      var tvFee = R.isTownsville(d) ? pickupFee(d) : 0, netLeft = n.left != null ? n.left - tvFee : null;
      var line = n.left != null ? 'At your offer you make about <b class="' + (netLeft >= 50 ? 'ok' : 'dc-over') + '">' + h.money(netLeft) + '</b>' + (tvFee ? ' after Declan\'s $' + tvFee + ' fee' : '') : '';
      if (n.gap != null && n.gap > 0) line += (line ? ' · ' : '') + '<span class="muted">seller wants ' + h.money(n.gap) + ' over ' + n.who + '</span>';
      if (line) o += '<div class="dc-gap">' + line + '</div>';
      }
    } else if (!broken) {
      var bits = [];
      if (isCon && d.suggested_offer != null) bits.push('Open at <b>' + h.money(d.suggested_offer) + '</b>');
      if (d.max_buy != null) bits.push((isCon ? 'Walk away at ' : 'Max buy ') + '<b>' + h.money(d.max_buy) + '</b>');
      if (d.spread != null) bits.push('Spread <b class="' + (+d.spread >= 0 ? 'ok' : 'dc-over') + '">' + h.money(d.spread) + '</b>');
      if (bits.length) o += '<div class="dc-gap">' + bits.join(' · ') + '</div>';
    } else {
      o += '<div class="dc-gap muted">No buyer price on file for this one.</div>';
    }

    if (faults.length) o += '<div class="dc-faults">' + faults.map(function (f) { return '<span class="dc-f' + (/activation|icloud/i.test(f) ? ' bad' : '') + '">' + h.esc(f) + '</span>'; }).join('') + '</div>';
    var who = [];
    if (d.seller_name) who.push(d.seller_url && /^https:\/\//.test(d.seller_url) ? '<a href="' + h.esc(d.seller_url) + '" target="_blank" rel="noopener">' + h.esc(d.seller_name) + ' ›</a>' : h.esc(d.seller_name));
    if (d.listed_text) who.push(h.esc(String(d.listed_text).replace(/^Listed /i, 'listed ')) + ' when found');
    if (who.length) o += '<div class="dc-seller">' + who.join(' · ') + '</div>';
    var noteParts = String(d.note || '').split(' | ').filter(function (p) { return p && !(broken && /max buy price|^Saves you|just under your|at or under your max/i.test(p)); });
    if (noteParts.some(function (p) { return /^Battery \d+%:/.test(p); })) noteParts = noteParts.filter(function (p) { return !/^Battery health \d+%$/.test(p); });
    var hints = R && R.sellerHints ? R.sellerHints(d.description, d.note) : [];
    hints.forEach(function (x) { noteParts.push(x); });
    if (noteParts.length) o += '<div class="dc-notes">' + noteParts.map(function (p) { return '<span class="dc-np' + (/protector|phone shop|may not turn on|no eric price|long shot|^Seller wrote/i.test(p) ? ' warn' : '') + '">' + h.esc(p) + '</span>'; }).join('') + '</div>';
    var extra = d.description ? '<details class="dc-desc" open><summary>What the seller wrote</summary><div>' + h.esc(d.description) + '</div></details>' : '';

    var msgHtml = '';
    if (d.message) {
      msgHtml = '<div class="dc-msgwrap"><div class="dc-msghead"><span>Your opener</span>' +
        (n.offer != null && d.status === 'new' ? '<span class="dc-step"><button type="button" class="dc-sb" data-offer="-10" aria-label="Offer $10 less">−10</button><button type="button" class="dc-sb" data-offer="10" aria-label="Offer $10 more">+10</button></span>' : '') +
        '</div><div class="dc-msg" data-dmsg>' + h.esc(d.message) + '</div></div>';
    }
    var inProgress = (d.status === 'messaged' || d.status === 'replied' || d.status === 'booked');
    if (!inProgress) o += msgHtml;

    var id = h.esc(d.listing_id);
    var btn = function (st, label, cls) { return '<button type="button" class="' + (cls || 'secondary') + ' small" data-ds="' + id + '|' + st + '">' + label + '</button>'; };
    if (d.status === 'new') {
      o += (/^https:\/\//.test(d.url || '') ? '<a class="btnlink green dc-go" data-dgo="' + id + '" href="' + h.esc(d.url) + '" target="_blank" rel="noopener">' + (d.message ? ic(h, 'send') + 'Copy opener and open Facebook' : 'Open on Facebook') + '</a>' : '') +
        '<div class="dc-row">' + btn('messaged', '✓ I sent it') + btn('skipped', 'Skip') + btn('gone', 'Gone') + '</div>';
    } else if (d.status === 'messaged' || d.status === 'replied' || d.status === 'booked') {
      var step = { messaged: 'Sent ' + h.ago(d.messaged_at || d.status_at), replied: 'They replied', booked: 'Meetup booked' }[d.status];
      o += '<div class="dc-prog"><b>' + step + '</b></div>' + (d.status === 'booked' && h.booked ? h.booked(d) : '') + '<a class="btnlink" href="' + h.esc(d.url) + '" target="_blank" rel="noopener">Open the chat on Facebook</a><div class="dc-row"><button type="button" class="small" data-dbook="' + id + '">📅 Book the meetup</button></div><div class="dc-row">' +
        (d.status === 'messaged' ? btn('replied', 'They replied', '') + btn('skipped', 'No reply') : d.status === 'replied' ? btn('booked', 'Meetup booked', '') + btn('skipped', 'No luck') : btn('bought', 'Bought it', '') + btn('skipped', 'No luck')) +
        btn('gone', 'Gone') + '</div>';
    } else {
      o += '<div class="dc-prog"><b>' + ({ bought: '✅ Bought', skipped: 'Skipped', gone: 'Gone or sold' }[d.status] || h.esc(d.status)) + '</b> <span class="muted">' + h.esc(h.ago(d.status_at || d.bought_at || d.found_at)) + (d.notes ? ' · ' + h.esc(d.notes) : '') + '</span></div><div class="dc-row">' + btn('new', 'Put back in New') + '</div>';
    }
    if (d.status === 'messaged' || d.status === 'replied' || d.status === 'booked') o += '<div class="dc-chase"><button type="button" class="secondary small" data-dfollow="' + id + '">📋 Copy a follow-up message</button><span class="muted" style="display:block;margin-top:8px">Remind me to chase:</span><div class="dc-row">' +
      '<button type="button" class="secondary small" data-dremind="' + id + '|3h">In 3 hours</button><button type="button" class="secondary small" data-dremind="' + id + '|tom">Tomorrow 9am</button><button type="button" class="secondary small" data-dremind="' + id + '|2d">In 2 days</button></div></div>';
    if (d.seller_name && d.status === 'new') extra += '<div class="dc-row"><button type="button" class="link small" data-dblock="' + id + '">🚫 Never alert me for ' + h.esc(String(d.seller_name).split(' ')[0]) + ' (phone shop)</button></div>';
    if (d.status !== 'bought' && d.status !== 'gone' && d.status !== 'skipped') extra += '<div class="dc-subrow"><input class="dc-subin" data-dsub="' + id + '" autocomplete="off" placeholder="Suburb, once the seller says (shows the drive)" value="' + h.esc(String(d.suburb || '').replace(/^~/, '')) + '"></div>';
    extra += '<input class="dc-notein" data-dnote="' + id + '" autocomplete="off" placeholder="Note (e.g. meet 5pm)" value="' + h.esc(d.notes || '') + '">';
    if (inProgress) extra = msgHtml + extra;
    if (finished) return o + '</div>';
    o += d.status === 'new' ? '<details class="dc-more"><summary>More' + (d.description ? ': what they wrote' : '') + ', note, block seller</summary>' + extra + '</details>' : inProgress ? '<details class="dc-more"><summary>Opener, notes</summary>' + extra + '</details>' : extra;
    return o + '</div>';
  }

  // one compact row for the Today card
  function row(d, h) {
    var n = numbers(d);
    return '<div class="dl-row" data-opendeal="' + h.esc(d.listing_id) + '">' + photo(d, h, 46) + '<span class="dl-t"><b>' + h.esc(name(d)) + ' · ' + h.money(d.asking) + '</b><span class="muted">' +
      h.esc([n.value != null ? n.who + ' ~' + h.money(n.value) : '', n.offer != null ? 'offer ' + h.money(n.offer) : '', shownFaults(d).slice(0, 2).join(', '), h.ago(d.found_at)].filter(Boolean).join(' · ')) + '</span></span></div>';
  }

  // the offer stepper: change the first dollar amount in the opener by delta (never below $10)
  function stepOffer(text, delta) {
    var m = /\$\s?(\d[\d,]*)/.exec(text); if (!m) return text;
    var cur = parseInt(m[1].replace(/,/g, ''), 10), next = Math.max(10, cur + delta);
    return text.slice(0, m.index) + '$' + next + text.slice(m.index + m[0].length);
  }

  var api = { pickupFee: pickupFee, followUp: followUp, fallbackMessage: fallbackMessage, tidyOpener: tidyOpener, card: card, row: row, name: name, numbers: numbers, stepOffer: stepOffer, KIND: KIND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealsUI = api;
})(typeof window !== 'undefined' ? window : this);
