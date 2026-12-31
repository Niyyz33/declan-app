// Keeps HQ in step with Ethan's native app, so he only ever enters a thing once.
// Pure rules (tested by match.test.js); the database work is in index.ts.
const plain = (model) => String(model || '').replace(/\s*\b\d+\s?(GB|TB)\b.*$/i, '').trim().toLowerCase();
const gbOf = (model) => { const m = /\b(\d+)\s?(GB|TB)\b/i.exec(String(model || '')); return m ? Number(m[1]) * (m[2].toUpperCase() === 'TB' ? 1024 : 1) : null; };
// a phone he bought himself (not handed over by a partner, not a $0 leftover, not a double)
const ownBuy = (it) => (it.purchase_cost_cents || 0) > 0 && it.status !== 'duplicate' && !String(it.notes || '').startsWith('From ');

// His own booked purchases whose time has passed: a matching phone added to the app around then means he bought it.
export function matchMeetups(meetups, items, usedIds, now) {
  const used = new Set(usedIds), out = [];
  const due = meetups.filter((m) => { const t = Date.parse(m.starts_at); return t < now && t > now - 14 * 86400000; }).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  // Every booking and phone that could belong together, then the best pairs first: the seller's name if he typed it,
  // then the closest time. Booking by booking, an older one could take the phone meant for a later one.
  const first = (name) => String(name || '').trim().toLowerCase().split(/\s+/)[0];
  const pairs = [];
  for (const m of due) {
    const wanted = Array.isArray(m.phones) && m.phones.length ? m.phones.map((p) => p.model) : [m.model];
    for (const it of items) {
      if (used.has(it.id) || !ownBuy(it)) continue;
      const fits = wanted.some((w) => plain(w) === plain(it.phone_model) && (gbOf(w) === null || !it.storage_gb || gbOf(w) === it.storage_gb));
      if (!fits) continue;
      const gap = Date.parse(it.created_at) - Date.parse(m.starts_at);
      if (gap < -2 * 3600000 || gap > 36 * 3600000) continue;
      const theirs = first(it.seller_name), named = theirs && first(m.seller_name);
      if (named && theirs !== named) continue; // a phone with someone else's name on it is not from this seller
      pairs.push({ m, it, named: named ? 0 : 1, away: Math.abs(gap) });
    }
  }
  const done = new Set();
  for (const p of pairs.sort((a, b) => a.named - b.named || a.away - b.away)) {
    if (done.has(p.m.id) || used.has(p.it.id)) continue;
    done.add(p.m.id); used.add(p.it.id); out.push({ meetup: p.m.id, item: p.it.id });
  }
  return out;
}

// A sale he booked in HQ and linked to a phone, then marked sold in the app instead: tick the booking off too.
export function matchSales(meetups, items) {
  return meetups.flatMap((m) => {
    const it = items.find((x) => x.id === m.stock_item_id);
    return it && it.status === 'sold' && it.sold_price_cents != null ? [{ meetup: m.id, cents: it.sold_price_cents }] : [];
  });
}

// Deals he had messaged about: a matching phone bought afterwards, at no more than the asking price, means he got it.
export function matchDeals(deals, items, usedIds) {
  const used = new Set(usedIds), taken = new Set(), out = [];
  for (const it of [...items].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    if (used.has(it.id) || !ownBuy(it) || it.source === 'Business Suite') continue;
    let best = null;
    for (const d of deals) {
      if (taken.has(d.listing_id) || d.bought_item || !['messaged', 'replied', 'booked'].includes(d.status)) continue;
      if (plain(d.model) !== plain(it.phone_model) || (d.storage_gb != null && it.storage_gb != null && Number(d.storage_gb) !== Number(it.storage_gb))) continue;
      if (d.asking != null && it.purchase_cost_cents / 100 > Number(d.asking) + 20) continue;
      const gap = Date.parse(it.created_at) - Date.parse(d.found_at);
      if (gap >= 0 && gap <= 10 * 86400000 && (!best || gap < best.gap)) best = { gap, d };
    }
    if (best) { taken.add(best.d.listing_id); out.push({ listing: best.d.listing_id, item: it.id, at: it.created_at }); }
  }
  return out;
}
