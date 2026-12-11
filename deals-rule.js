// Which broken-phone listings are worth a buzz. Pure logic so it can be tested; supabase/functions/deals/build-lib.sh copies it into the edge function.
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
  function value(d) { var v = d.eric_price != null ? Number(d.eric_price) : d.ben_price != null ? Number(d.ben_price) : null; return v != null && isFinite(v) && v > 0 ? v : null; }
  function isHot(d, ratio) {
    if (!d || d.kind !== 'damaged') return false;
    var city = String(d.city || '').toLowerCase(); if (city !== 'brisbane' && city !== 'townsville') return false;
    var n = modelNumber(d.model); if (n === null || n < 12) return false;
    var ask = d.asking != null ? Number(d.asking) : null; if (ask == null || !isFinite(ask) || ask < 50) return false;
    var faults = Array.isArray(d.faults) ? d.faults.map(String) : [];
    if (faults.some(function (f) { return /activation|icloud/i.test(f); })) return false;
    if (faults.length && faults.every(function (f) { return /^(unclear|minor cosmetic)/i.test(f); })) return false;
    var v = value(d); if (v === null) return false;
    return ask <= v * (ratio || RATIO);
  }
  // the opening message's offer, e.g. "can pick up for $70" -> 70 (the scraper's own suggested_offer wins when it sends one)
  function offerOf(d) {
    if (d && d.suggested_offer != null && isFinite(Number(d.suggested_offer))) return Number(d.suggested_offer);
    var m = /\$\s?(\d[\d,]*)/.exec((d && d.message) || ''); return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
  }
  var api = { RATIO: RATIO, isHot: isHot, value: value, offerOf: offerOf, modelNumber: modelNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DealsRule = api;
})(typeof window !== 'undefined' ? window : this);
