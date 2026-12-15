// Tests for statement.js. All prices below are made-up numbers, not Ethan's real chart.
const assert = require('assert');
const S = require('./statement.js');
const AEST = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 10, mi); // a Brisbane wall-clock time

// ---- weekly periods: every Sunday from 6 Sep 2026
const ds = (k) => new Date(S.period(k).date + 10 * 3600000).toISOString().slice(0, 10);
assert.deepStrictEqual([1, 2, 12, 13].map(ds), ['2026-09-13', '2026-09-20', '2026-11-29', '2026-12-06']);
assert.strictEqual(S.currentPeriodIndex(AEST(2026, 12, 4, 15)), 13, '4 Dec belongs to the 6 Dec statement');
assert.strictEqual(S.currentPeriodIndex(AEST(2026, 11, 29, 23, 59)), 12, 'a phone logged ON the statement day is in that statement');
assert.strictEqual(S.currentPeriodIndex(AEST(2026, 11, 30, 0, 1)), 13, 'the next day starts the next week');

// ---- made-up price table + chart
const ff = [{ model: 'Phone A', storage_gb: 128, ff_price_cents: 30000, multiplier: 1.0 }, { model: 'Phone A', storage_gb: 256, ff_price_cents: 32000, multiplier: 1.0 }, { model: 'Phone B', storage_gb: 128, ff_price_cents: 60000, multiplier: 0.9 }, { model: 'Phone C', storage_gb: 128, ff_price_cents: 10000, multiplier: 0.9 }];
const deds = [
  { model: 'Phone A', fault: 'Broken Screen', deduction_cents: 4000 }, { model: 'Phone A', fault: 'Broken Back', deduction_cents: 6000 },
  { model: 'Phone A', fault: 'Bad Battery (below 85%)', deduction_cents: 3000 }, { model: 'Phone A', fault: 'Per Lens Smashed', deduction_cents: 500 },
  { model: 'Phone B', fault: 'Broken Screen', deduction_cents: 10000 }, { model: 'Phone C', fault: 'Broken Screen', deduction_cents: 9000 },
];
const ph = (o) => Object.assign({ id: Math.random().toString(36).slice(2), type: 'damaged', model: 'Phone A', storage_gb: 128, battery_pct: 95, checklist: { faults: [] }, price_paid_cents: 10000, bought_at: new Date(AEST(2026, 12, 6, 10)).toISOString() }, o);

// ---- expected sale price
assert.strictEqual(S.expectedSale(ph({}), ff, deds), 30000, 'no faults = full price x multiplier');
assert.strictEqual(S.expectedSale(ph({ storage_gb: 256 }), ff, deds), 32000, 'storage row picked');
assert.strictEqual(S.expectedSale(ph({ checklist: { faults: ['screen_broken', 'screen_scratched'] } }), ff, deds), 26000, 'screen faults only deduct once');
assert.strictEqual(S.expectedSale(ph({ checklist: { faults: ['screen_third_party', 'back_broken'] } }), ff, deds), 20000, 'third-party screen counts as broken screen');
assert.strictEqual(S.expectedSale(ph({ battery_pct: 80 }), ff, deds), 27000, 'battery under 85% deducts even if not ticked');
assert.strictEqual(S.expectedSale(ph({ checklist: { faults: [], lenses_cracked: 2, lenses_exposed: 1 } }), ff, deds), 28500, 'lenses use the per-lens chart value');
assert.strictEqual(S.expectedSale(ph({ model: 'Phone B', checklist: { faults: ['screen_broken'] } }), ff, deds), Math.round(0.9 * 50000), 'multiplier applied');
assert.strictEqual(S.expectedSale(ph({ model: 'Phone C', checklist: { faults: ['screen_broken'] } }), ff, deds), 5000, 'floor of $50');
assert.strictEqual(S.expectedSale(ph({ model: 'Not In Table' }), ff, deds), null, 'uncovered model => null');
assert.strictEqual(S.expectedSale(ph({ storage_gb: 512 }), ff, deds), null, 'storage not in table => null');
assert.strictEqual(S.expectedSale(ph({ storage_gb: null }), ff, deds), 30000, 'unknown storage uses the base tier');

// ---- damaged fee = flat + pct of expected profit (never below 0), optional cap
const st = { flat_cents: 3000, pct: 10, cap_cents: null };
assert.deepStrictEqual(S.damagedFee(30000, 10000, st), { fee: 5000, profit: 20000, needsPrice: false }, '$30 + 10% of $200');
assert.strictEqual(S.damagedFee(8000, 10000, st).fee, 3000, 'a loss pays only the flat $30');
assert.strictEqual(S.damagedFee(null, 10000, st).needsPrice, true);
assert.strictEqual(S.damagedFee(null, 10000, st).fee, 3000);
assert.strictEqual(S.damagedFee(100000, 10000, st).fee, 12000, 'no cap');
assert.strictEqual(S.damagedFee(100000, 10000, Object.assign({}, st, { cap_cents: 10000 })).fee, 10000, 'cap applies');

// ---- flat fee (pct 0): same fee every phone, no price needed
assert.deepStrictEqual(S.damagedFee(null, 25000, { flat_cents: 3000, pct: 0 }), { fee: 3000, profit: null, needsPrice: false }, 'flat $30, nothing to guess');
assert.strictEqual(S.damagedFee(99999, 1, { flat_cents: 3000, pct: 0 }).fee, 3000);

// ---- mint commission bands (made-up)
const bands = [{ min_spread_cents: null, fee_cents: 3000 }, { min_spread_cents: 10000, fee_cents: 4500 }, { min_spread_cents: 20000, fee_cents: 7000 }];
assert.strictEqual(S.mintCommission(-500, bands), 3000, 'negative spread uses the lowest band');
assert.strictEqual(S.mintCommission(9999, bands), 3000);
assert.strictEqual(S.mintCommission(10000, bands), 4500, 'boundary belongs to the upper band');
assert.strictEqual(S.mintCommission(50000, bands), 7000);
assert.strictEqual(S.mintCommission(null, bands), null);

// ---- a whole statement, with netting and a manual price
const b1 = { id: 'b1', received_at: new Date(AEST(2026, 12, 9, 12)).toISOString() }, b2 = { id: 'b2', received_at: new Date(AEST(2026, 12, 20, 12)).toISOString() };
const d1 = ph({ id: 'd1', batch_id: 'b1' }), d2 = ph({ id: 'd2', batch_id: 'b1', model: 'Uncovered' });
const m1 = ph({ id: 'm1', type: 'mint', price_paid_cents: 24000, bought_at: new Date(AEST(2026, 12, 7, 9)).toISOString() }), m2 = ph({ id: 'm2', type: 'mint', model: 'Uncovered', price_paid_cents: 15000, bought_at: new Date(AEST(2026, 12, 8, 9)).toISOString() });
const old = ph({ id: 'old', type: 'mint', bought_at: new Date(AEST(2026, 11, 20, 9)).toISOString() }), d3 = ph({ id: 'd3', batch_id: 'b2' });
const ctx = { settled: { old: { fee_cents: 4500 } }, phones: [d1, d2, m1, m2, old, d3], batches: [b1, b2], payments: [{ batch_id: 'b1', paid_on_ship_cents: 6000, paid_on_arrival_cents: 0 }], valuations: { d2: { expected_sale_cents: 20000 }, m2: { sheet_price_cents: 40000 } }, ff, deds, bands, settings: st };
const s = S.statement(14, ctx); // the 13 Dec statement (week)
assert.strictEqual(s.mint.length, 2, 'unpaid mint phones only');
assert.strictEqual(s.paidMint.length, 1, 'a paid one is listed separately');
assert.strictEqual(S.statement(14, Object.assign({}, ctx, { settled: {} })).mint.length, 3, 'an unpaid phone from an earlier week stays on');
assert.strictEqual(s.mint.find((l) => l.phone.id === 'm1').spread, 6000, 'sheet 300 - paid 240');
assert.strictEqual(s.mint.find((l) => l.phone.id === 'm1').fee, 3000);
assert.strictEqual(s.mint.find((l) => l.phone.id === 'm2').fee, 7000, 'manual sheet price 400 - 150 = 250 spread');
// the spread is the price-sheet value minus what was paid. Deductions typed on the phone never change it (they can be edited by whoever logs it)
const mw = ph({ id: 'mw', type: 'mint', price_paid_cents: 17000, total_deductions_cents: 7000, bought_at: new Date(AEST(2026, 12, 7, 9)).toISOString() });
const sw = S.statement(14, Object.assign({}, ctx, { phones: [mw] }));
assert.strictEqual(sw.mint[0].sheet, 30000);
assert.strictEqual(sw.mint[0].spread, 13000, '300 - paid 170, deductions ignored');
assert.strictEqual(s.damaged.length, 1, 'a batch received later is not on yet');
const dl = s.damaged[0];
assert.strictEqual(dl.reimburse, 20000);
assert.strictEqual(dl.fees, 5000 + (3000 + 1000), 'd1 $50 + d2 ($30 + 10% of $100 manual)');
assert.strictEqual(dl.owed, 29000);
assert.strictEqual(dl.remaining, 23000, 'minus the $60 already paid');
assert.strictEqual(s.declanOwes, 10000);
assert.strictEqual(s.net, 23000 - 10000, 'Ethan pays Declan the difference');
assert.strictEqual(s.missing, 0);
assert.strictEqual(S.statement(14, Object.assign({}, ctx, { valuations: {} })).missing, 2, 'uncovered phones are flagged as needing a price');
assert.strictEqual(S.statement(15, ctx).damaged.length, 2, 'b2 lands in the week ending 20 Dec; b1 is still unpaid so it stays');
const flat = S.statement(14, Object.assign({}, ctx, { valuations: {}, settings: { flat_cents: 3000, pct: 0 } }));
assert.strictEqual(flat.damaged[0].fees, 6000, 'two phones x $30');
assert.strictEqual(flat.damaged[0].remaining, 20000 + 6000 - 6000, 'reimburse + fees - already paid');
assert.strictEqual(flat.damaged[0].lines.every((l) => !l.needsPrice && l.expected === null), true);
// ---- step-up fee: $30 for the first 35 damaged phones bought in a month, $35 from the 36th on
const step = { flat_cents: 3000, pct: 0, bonus_after: 35, bonus_cents: 3500 };
assert.strictEqual(S.damagedFee(null, 1, step, 35).fee, 3000, 'the 35th is still $30');
assert.strictEqual(S.damagedFee(null, 1, step, 36).fee, 3500, 'the 36th is $35');
assert.strictEqual(S.damagedFee(null, 1, Object.assign({}, step, { bonus_after: 0 }), 99).fee, 3000, 'no step-up configured => flat');
const mk = (id, iso, type) => ({ id, type: type || 'damaged', bought_at: iso, price_paid_cents: 10000, model: 'Phone A', checklist: { faults: [] } });
const nov = []; for (let i = 1; i <= 38; i++) nov.push(mk('n' + i, new Date(AEST(2026, 11, 1 + (i % 28), 9, i)).toISOString()));
const ords = S.monthOrdinals(nov.concat([mk('m1', new Date(AEST(2026, 11, 5, 9)).toISOString(), 'mint')]));
assert.strictEqual(Object.keys(ords).length, 38, 'mint phones are not counted');
assert.strictEqual(Math.max(...Object.values(ords)), 38);
assert.strictEqual(Object.values(ords).filter((o) => o > 35).length, 3, 'three phones are past the 35th');
// month boundary is Brisbane time: 1 Dec 00:30 Brisbane starts a NEW month even though it is still 30 Nov in UTC
const edge = S.monthOrdinals([mk('a', new Date(AEST(2026, 11, 30, 23, 30)).toISOString()), mk('b', new Date(AEST(2026, 12, 1, 0, 30)).toISOString())]);
assert.deepStrictEqual([edge.a, edge.b], [1, 1], 'new Brisbane month restarts the count');
// phones are counted in the order bought, not the order of the list
const shuffled = S.monthOrdinals([mk('late', new Date(AEST(2026, 11, 20, 9)).toISOString()), mk('early', new Date(AEST(2026, 11, 2, 9)).toISOString())]);
assert.deepStrictEqual([shuffled.early, shuffled.late], [1, 2]);
console.log('statement tests passed');

// Half when posted, half on arrival; commission comes off the parcel once, so the halves match.
{
  const S2 = require('./statement.js'), at = '2026-12-08T02:00:00Z';
  const bands2 = [{ min_spread_cents: null, fee_cents: 3000 }, { min_spread_cents: 25000, fee_cents: 10000 }];
  const dmg = { id: 'x1', type: 'damaged', batch_id: 'bb', price_paid_cents: 50000, bought_at: at };
  const mnt = { id: 'x2', type: 'mint', price_paid_cents: 30000, bought_at: at };
  const c = (batch, payments, settled) => ({ phones: [dmg, mnt], batches: [batch], payments, settled: settled || {}, valuations: { x2: { sheet_price_cents: 55000 } }, ff: [], deds: [], bands: bands2, settings: { flat_cents: 3000 } });
  const k = S2.currentPeriodIndex(new Date(at).getTime());
  let r = S2.statement(k, c({ id: 'bb', posted_at: at }, []));
  assert.strictEqual(r.net, 21500, 'half of (530 - 100) when posted');
  r = S2.statement(k, c({ id: 'bb', posted_at: at }, [{ batch_id: 'bb', paid_on_ship_cents: 21500 }]));
  assert.strictEqual(r.net, 0, 'nothing more until it arrives');
  r = S2.statement(k, c({ id: 'bb', posted_at: at, received_at: at }, [{ batch_id: 'bb', paid_on_ship_cents: 21500 }]));
  assert.strictEqual(r.net, 21500, 'the other half on arrival');
  console.log('half-and-half tests passed');
}

// ---- Townsville pickups: a phone Declan collected carries its own fee ($40 or $50) instead of the flat $30
{
  const S3 = require('./statement.js'), at = '2026-12-08T02:00:00Z';
  const a = { id: 'p1', type: 'damaged', batch_id: 'pb', price_paid_cents: 20000, bought_at: at, pickup_fee_cents: 4000 };
  const b = { id: 'p2', type: 'damaged', batch_id: 'pb', price_paid_cents: 10000, bought_at: at, pickup_fee_cents: 5000 };
  const c = { id: 'p3', type: 'damaged', batch_id: 'pb', price_paid_cents: 10000, bought_at: at };
  const ctx = { phones: [a, b, c], batches: [{ id: 'pb', posted_at: at }], payments: [], settled: {}, valuations: {}, ff: [], deds: [], bands: [{ min_spread_cents: null, fee_cents: 3000 }], settings: { flat_cents: 3000 } };
  const r = S3.statement(S3.currentPeriodIndex(new Date(at).getTime()), ctx);
  // owed = 200+100+100 paid + 40 + 50 + 30 fees = 520, half = 260
  assert.strictEqual(r.net, 26000, 'pickup fees 40 and 50 plus the normal 30 are all counted, then half is due');
  console.log('pickup fee tests passed');
}

// ---- Declan is paid ONE amount when a parcel arrives (payOnArrival): nothing due on posting, the full amount once received; other partners still half/half
{
  const S4 = require('./statement.js'), at = '2026-12-08T02:00:00Z';
  const a = { id: 'p1', type: 'damaged', batch_id: 'pb', price_paid_cents: 20000, bought_at: at };
  const b = { id: 'p2', type: 'damaged', batch_id: 'pb', price_paid_cents: 10000, bought_at: at };
  const mk = (batch, pay) => ({ phones: [a, b], batches: [batch], payments: [], settled: {}, valuations: {}, ff: [], deds: [], bands: [{ min_spread_cents: null, fee_cents: 3000 }], settings: { flat_cents: 3000 }, payOnArrival: pay });
  const k = S4.currentPeriodIndex(new Date(at).getTime());
  let r = S4.statement(k, mk({ id: 'pb', posted_at: at }, true));
  assert.strictEqual(r.net, 0, 'posted: nothing due yet for a pay-on-arrival partner');
  assert.strictEqual(r.posted[0].half, 0);
  assert.strictEqual(r.posted[0].oneAmount, true);
  r = S4.statement(k, mk({ id: 'pb', posted_at: at, received_at: at }, true));
  assert.strictEqual(r.net, 36000, 'arrived: the whole 300 paid + 2 x 30 fee = 360 is owed in one go');
  r = S4.statement(k, mk({ id: 'pb', posted_at: at }, false));
  assert.strictEqual(r.net, 18000, 'other partners: half of 360 is due when posted');
  console.log('pay-on-arrival tests passed');
}
