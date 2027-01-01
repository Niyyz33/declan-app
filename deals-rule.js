// Which listings are broken phones (all buzz) and which of those are worth a message first (hot). Pure logic so it can be tested; supabase/functions/deals/build-lib.sh copies it into the edge function.
// Ethan (11 Dec 2026): alert only for broken phones, Brisbane and Townsville. The scraper flags every damaged listing, about 10 a day, mostly overpriced.
// A listing is "hot" when it is a broken iPhone 12 or newer, not locked, with a known buyer value (Eric's price, else Ben's), and the asking price is at most
// RATIO x that value (he messages listings up to about 1.5x, because his opener is a low offer). Everything else is still stored and shown, just silently.
(function (root) {
  var RATIO = 1.6;
  function modelNumber(model) {
    var m = /^iPhone (\d+)/.exec(model || ''); if (m) return parseInt(m[1], 10);
    if (/^iPhone Air/.test(model || '')) return 17;
    return null;
  }
  // Eric's price only: Ben's sheet is for good phones and gave wrong numbers for broken ones (the scraper no longer prices a broken phone from it)
  function value(d) { var v = d.eric_price != null ? Number(d.eric_price) : null; return v != null && isFinite(v) && v > 0 ? v : null; }
  function faultsOf(d) { return Array.isArray(d && d.faults) ? d.faults.map(String) : []; }
  function inArea(d) { var city = String((d && d.city) || '').toLowerCase(); return city === 'brisbane' || city === 'townsville'; }
  function isLocked(d) { return faultsOf(d).some(function (f) { return /activation|icloud/i.test(f); }); }
  // Ethan (11 Dec night): he never buys a phone that will not turn on (cannot check the factory reset over Marketplace), so those never buzz
  function isDead(d) { return faultsOf(d).some(function (f) { return /won'?t (turn|power|boot|switch) ?on|doesn'?t (turn|power|boot|switch) ?on|not (turning|powering) on|no power|dead|boot ?loop|won'?t start|wont turn on/i.test(f); }); }
  // Ethan (11 Dec evening): every broken phone in Brisbane and Townsville is a broken phone, including near misses the scraper filed under another kind.
  // Broken = the scraper said damaged, or the listing names a real fault (battery alone does not count).
  function isBroken(d) {
    if (!d || !inArea(d)) return false;
    if (d.kind === 'damaged') return true;
    return faultsOf(d).some(function (f) { return !/battery/i.test(f) && !/^(unclear|minor cosmetic)/i.test(f); });
  }
  // Declan collects Townsville phones that Ethan agreed: $40 if the seller is under a 20 minute drive from him, $50 if further (or unknown)
  function pickupFee(d) { return d && d.drive_min != null && Number(d.drive_min) < 20 ? 40 : 50; }
  var TSV_MIN_NET = 50; // after Declan's fee, a Townsville phone still has to leave Ethan at least this much at his offer
  function isTownsville(d) { return String((d && d.city) || '').toLowerCase() === 'townsville'; }
  // 15 Dec 2026 (Ethan): MINT phones buzz too. The scraper sets kind 'deal' and max_buy (Ethan's confirmed max-buy table, minimum profit $100 Brisbane / $120 Townsville).
  // Buzz when the ask is at or under max_buy. Under $100 is junk, and under 50% of max_buy is almost always a scam, so both stay silent.
  // Ethan (15 Dec): a phone is MINT with battery 75% or better, and a replaced screen or other replaced part is still mint (it sells on Marketplace with the replaced part).
  // Anything else wrong with it makes it a broken phone. Battery below 75% is not mint.
  var MINT_MIN_BATTERY = 75;
  function realFaults(d) { return faultsOf(d).filter(function (f) { return !/battery/i.test(f) && !/replac|third.?party|aftermarket|refurb/i.test(f) && !/^(unclear|minor cosmetic)/i.test(f); }); }
  // consoles come through the same 'deal' flow (15 Dec 2026): PS5, Xbox Series S/X, Switch. max_buy = Ethan's walk-away price (resale minus $100).
  function isConsole(d) { return /\b(ps5|ps4|playstation|xbox|switch|nintendo)\b/i.test(String((d && (d.model || d.title)) || '')) && !/^iphone/i.test(String((d && d.model) || '')); }
  function isMint(d) {
    if (!d || !inArea(d) || (d.kind !== 'deal' && d.kind !== 'near') || isLocked(d) || isDead(d) || realFaults(d).length) return false;
    var bp = batteryPercent([d.title, d.description, d.note].filter(Boolean).join(' '));
    if (bp !== null && bp < MINT_MIN_BATTERY) return false;
    var ask = d.asking != null ? Number(d.asking) : null, mx = d.max_buy != null ? Number(d.max_buy) : null;
    if (ask == null || mx == null || !isFinite(ask) || !isFinite(mx) || mx <= 0) return false;
    // 18 Dec 2026 (Ethan): consoles buzz whatever the ask. The scraper already applies his rule (Brisbane: ask at most open / 0.75; Townsville: every listing),
    // and sends the real walk-away price as max_buy, so the ask can be well over it. Under $60 is junk (games, accessories).
    if (isConsole(d)) return d.kind === 'deal' && ask >= 60;
    // 16 Dec (Ethan): a 'near' listing a little over max buy (5%, at least $20) buzzes too, so he can offer lower
    var room = d.kind === 'near' ? Math.max(20, mx * 0.05) : 0;
    return ask >= Math.min(100, Math.max(40, mx * 0.5)) && ask >= mx * 0.5 && ask <= mx + room;   // an $80 iPhone 11 max buy still buzzes // under half of max buy is almost always a scam (e.g. a $250 16 Pro Max)
  }
  // every broken phone buzzes, except locked ones (cannot be resold) and junk under $40; mint phones under their max buy buzz as well
  // 24 Dec 2026 (Ethan: "for Townsville phones ... notify me for all phones"): every Townsville iPhone buzzes, whatever it
  // asks and whatever the margin. Still quiet: 'check' (likely scam, new account, unknown suburb), locked, won't turn on, under $40.
  function isTownsvillePhone(d) {
    if (!isTownsville(d) || isConsole(d) || ['deal', 'near', 'damaged', 'review'].indexOf(d.kind) < 0 || isLocked(d) || isDead(d)) return false;
    var ask = d.asking != null ? Number(d.asking) : null;
    return !(ask != null && isFinite(ask) && ask < 40);
  }
  function isBuzz(d) {
    // 1 Jan 2027 (Ethan: console buzzes bury the phone ones; loosen when he has more money to spend): a console only buzzes
    // when it asks at or under the walk-away price (max_buy). The rest are still listed.
    if (isConsole(d)) return isMint(d) && Number(d.asking) <= Number(d.max_buy);
    if (isTownsvillePhone(d)) return true;
    if (isMint(d)) return true;
    if (!isBroken(d) || isLocked(d) || isDead(d)) return false;
    var ask = d.asking != null ? Number(d.asking) : null; if (ask != null && isFinite(ask) && ask < 40) return false;
    if (isTownsville(d)) { var off = offerOf(d), v = value(d); if (off != null && v != null && v - off - pickupFee(d) < TSV_MIN_NET) return false; }
    return true;
  }
  function isHot(d, ratio) {
    if (!isBroken(d) || isLocked(d) || isDead(d)) return false;
    var n = modelNumber(d.model); if (n === null || n < 11) return false;
    var ask = d.asking != null ? Number(d.asking) : null; if (ask == null || !isFinite(ask) || ask < 50) return false;
    var faults = faultsOf(d);
    if (faults.length && faults.every(function (f) { return /^(unclear|minor cosmetic)/i.test(f); })) return false;
    var v = value(d); if (v === null) return false;
    if (isTownsville(d)) { var off = offerOf(d); if (off != null && v - off - pickupFee(d) < TSV_MIN_NET) return false; } // not worth a message if Declan's fee eats the profit
    return ask <= v * (ratio || RATIO);
  }
  // the opening message's offer, e.g. "can pick up for $70" -> 70 (the scraper's own suggested_offer wins when it sends one)
  function offerOf(d) {
    if (d && d.suggested_offer != null && isFinite(Number(d.suggested_offer))) return Number(d.suggested_offer);
    var m = /\$\s?(\d[\d,]*)/.exec((d && d.message) || ''); return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
  }
  // Safety net for the scraper's description reader (13 Dec 2026, a seller's 15 Pro: "Battery life is 79%" was missed and the quote ignored it).
  // Same rules as extract_battery_health in the scraper's parser: the first percentage clearly about the battery, 40 to 100.
  var BATT_KEY = /(?:batt?e?ry|batery|batter(?=\s*(?:health|heath|life))|\bbh\b|\bb\/h\b|max(?:imum)?\s+capacity)/g;
  var BATT_LINK = /^\s*(?:health|heath|life|capacity|level|max|maximum|status|is|was|at|of|about|approx|approximately|around|currently|sits|reads|shows|has|a|the|now|only|still|=|:|-|–|~|@|,|\(|\)|\.)\s*/;
  function batteryPercent(text) {
    var s = String(text || '').toLowerCase().replace(/％/g, '%').replace(/\b(?:percent|pct)\b/g, '%').replace(/(^|[^\d])%(\d{2,3})(?!\d)/g, '$1$2%');
    var found = [], m;
    function accept(v, pos, before, after) {
      if (v < 40 || v > 100) return;
      if (/\$\s*$/.test(before) || /^\s*(?:mah|gb|tb|g\b|hours?|hrs?|days?|cycles?)/.test(after)) return;
      if (/charg/.test(after.slice(0, 14)) || /charg\w*\s*(?:to|up to|at)\s*$/.test(before.slice(-16))) return;
      found.push([pos, v]);
    }
    var re1 = /(?<![\d$])(?<!\d\.)(\d{2,3})\s*\+?\s*(%)?\s*(?:max(?:imum)?\s+)?(batt?e?ry|bh\b|b\/h\b|health|capacity)/g;
    while ((m = re1.exec(s))) {
      var st = m.index;
      if (m[2] || m[3] === 'bh' || m[3] === 'b/h') accept(parseInt(m[1], 10), st, s.slice(0, st), s.slice(m.index + m[0].length));
    }
    var k; BATT_KEY.lastIndex = 0;
    while ((k = BATT_KEY.exec(s))) {
      var pos = k.index + k[0].length, rest = s.slice(pos);
      var loose = /^[^0-9%]{0,40}?(?<![\d$])(?<!\d\.)(\d{2,3})(?:\s*[-–]\s*(\d{2,3}))?\s*\+?\s*%/.exec(rest);
      if (loose) {
        var lo = loose[2] ? Math.min(parseInt(loose[1], 10), parseInt(loose[2], 10)) : parseInt(loose[1], 10);
        accept(lo, k.index, s.slice(0, pos + loose.index), s.slice(pos + loose[0].length));
        continue;
      }
      var q = pos, n = 0, lm;
      while (n < 6 && (lm = BATT_LINK.exec(s.slice(q))) && lm[0].length) { q += lm[0].length; n++; }
      var strict = /^\s*(\d{2,3})(?![\d,])\s*(?:-\s*(\d{2,3}))?\s*\+?/.exec(s.slice(q));
      var wide = s.slice(k.index, q).replace(/\s+/g, ' ');
      if (strict && !/\d[.]$/.test(s.slice(0, q).replace(/\s+$/, '')) && /health|heath|capacity|\bbh\b|b\/h|max/.test(wide)) {
        var lo2 = strict[2] ? Math.min(parseInt(strict[1], 10), parseInt(strict[2], 10)) : parseInt(strict[1], 10);
        accept(lo2, k.index, s.slice(0, q), s.slice(q + strict[0].length));
      }
    }
    if (!found.length) return null;
    found.sort(function (a, b) { return a[0] - b[0]; });
    return found[0][1];
  }
  // details in the seller's own words that the card should always show, whatever the scraper picked up
  function sellerHints(description, note) {
    var out = [], t = String(description || ''), n = String(note || '');
    var b = batteryPercent(t);
    if (b != null && !/battery/i.test(n)) out.push('Seller wrote: battery ' + b + '%' + (b < 85 ? ' (not in this price, check it)' : ''));
    if (/is unlocked \(y\/n\)\s*no\b|\b(?:telstra|optus|vodafone|boost|carrier|network|sim)[ -]locked\b|\blocked to (?:telstra|optus|vodafone|a carrier|network)\b|\bnot unlocked\b|\bnetwork lock/i.test(t) && !/no (?:icloud|sim) lock/i.test(t)) out.push('Seller wrote: network locked? (check)');
    return out;
  }

  var api = { batteryPercent: batteryPercent, sellerHints: sellerHints, RATIO: RATIO, isHot: isHot, isBroken: isBroken, isBuzz: isBuzz, isMint: isMint, isConsole: isConsole, isDead: isDead, pickupFee: pickupFee, isTownsville: isTownsville, isLocked: isLocked, value: value, offerOf: offerOf, modelNumber: modelNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealsRule = api;
})(typeof window !== 'undefined' ? window : this);
