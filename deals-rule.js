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
  // every broken phone buzzes, except locked ones (cannot be resold) and junk under $40
  function isBuzz(d) {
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
  var api = { RATIO: RATIO, isHot: isHot, isBroken: isBroken, isBuzz: isBuzz, isDead: isDead, pickupFee: pickupFee, isTownsville: isTownsville, isLocked: isLocked, value: value, offerOf: offerOf, modelNumber: modelNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealsRule = api;
})(typeof window !== 'undefined' ? window : this);
