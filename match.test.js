const assert = require('assert');
(async () => {
  const { matchMeetups, matchSales, matchDeals } = await import('./supabase/functions/notify/match.js');
  const now = Date.parse('2026-12-31T12:00:00Z'), at = (h) => new Date(now + h * 3600000).toISOString();
  const item = (id, model, gb, more) => Object.assign({ id, phone_model: model, storage_gb: gb, purchase_cost_cents: 30000, created_at: at(-1), status: 'in_stock', notes: null, source: null }, more);
  const meet = (id, model, h, more) => Object.assign({ id, model, starts_at: at(h) }, more);
  // a Pro is not a Pro Max, and storage must agree
  assert.deepStrictEqual(matchMeetups([meet('m', 'iPhone 14 Pro Max 256GB', -2)], [item('a', 'iPhone 14 Pro', 256)], [], now), []);
  assert.deepStrictEqual(matchMeetups([meet('m', 'iPhone 14 Pro 256GB', -2)], [item('a', 'iPhone 14 Pro', 128)], [], now), []);
  assert.deepStrictEqual(matchMeetups([meet('m', 'iPhone 14 Pro 256GB', -2)], [item('a', 'iPhone 14 Pro', 256)], [], now), [{ meetup: 'm', item: 'a' }]);
  // one phone ticks off one meetup; partner phones, free phones and used phones never count; future meetups are left alone
  assert.strictEqual(matchMeetups([meet('m1', 'iPhone 13', -3), meet('m2', 'iPhone 13', -2)], [item('a', 'iPhone 13', 128)], [], now).length, 1);
  assert.deepStrictEqual(matchMeetups([meet('m', 'iPhone 13', -2)], [item('a', 'iPhone 13', 128, { notes: 'From Declan: x' }), item('b', 'iPhone 13', 128, { purchase_cost_cents: 0 }), item('c', 'iPhone 13', 128)], ['c'], now), []);
  assert.deepStrictEqual(matchMeetups([meet('m', 'iPhone 13', 3)], [item('a', 'iPhone 13', 128)], [], now), []);
  assert.strictEqual(matchMeetups([meet('m', 'iPhone 12', -2, { phones: [{ model: 'iPhone 12 64GB' }, { model: 'iPhone 13 128GB' }] })], [item('a', 'iPhone 13', 128)], [], now).length, 1);
  assert.deepStrictEqual(matchSales([{ id: 's', stock_item_id: 'a' }], [item('a', 'iPhone 13', 128, { status: 'sold', sold_price_cents: 45000 })]), [{ meetup: 's', cents: 45000 }]);
  assert.deepStrictEqual(matchSales([{ id: 's', stock_item_id: 'a' }], [item('a', 'iPhone 13', 128)]), []);
  // the phone goes to the booking with the seller's name on it, not to an older one that happens to fit
  assert.deepStrictEqual(matchMeetups([meet('old', 'iPhone 15', -26, { seller_name: 'Western' }), meet('new', 'iPhone 15', -2, { seller_name: 'Faith' })], [item('a', 'iPhone 15', 128, { seller_name: 'Faith' })], [], now), [{ meetup: 'new', item: 'a' }]);
  // no name typed: the closest booking gets it
  assert.deepStrictEqual(matchMeetups([meet('old', 'iPhone 15', -26), meet('new', 'iPhone 15', -2)], [item('a', 'iPhone 15', 128)], [], now), [{ meetup: 'new', item: 'a' }]);
  const deal = (status, asking) => ({ listing_id: 'L', model: 'iPhone 13', storage_gb: 128, asking, found_at: at(-30), status, bought_item: null });
  assert.strictEqual(matchDeals([deal('messaged', 320)], [item('a', 'iPhone 13', 128)], []).length, 1);
  assert.strictEqual(matchDeals([deal('new', 320)], [item('a', 'iPhone 13', 128)], []).length, 0);
  assert.strictEqual(matchDeals([deal('messaged', 200)], [item('a', 'iPhone 13', 128)], []).length, 0);
  console.log('two-app matching tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
