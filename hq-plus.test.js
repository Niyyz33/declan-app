var P = require('./hq-plus.js'), assert = require('assert');
var row = function (o) { return Object.assign({ status: 'sold', purchase_cost_cents: 10000, sold_price_cents: 15000, sold_at: '2026-12-29T02:00:00Z', sold_paid: true, sold_platform: 'eric', purchased_at: '2026-12-01T00:00:00Z' }, o); };
var s = P.summarise([row({}), row({ sold_paid: false }), row({ sold_at: '2026-11-10T02:00:00Z' }), row({ status: 'in_stock', sold_price_cents: null, sold_at: null }), row({ status: 'duplicate', sold_price_cents: null })], '2026-12-29T10:00:00Z');
assert.strictEqual(s.month, 10000); assert.strictEqual(s.soldMonth, 2); assert.strictEqual(s.lastMonthToDate, 5000);
assert.strictEqual(s.weeks.length, 8); assert.strictEqual(s.weeks[7].start, '2026-12-28'); assert.strictEqual(s.weeks[7].cents, 10000);
assert.strictEqual(s.owedCents, 15000); assert.strictEqual(s.owed[0].who, 'eric'); assert.strictEqual(s.stock, 1); assert.strictEqual(s.stockCents, 10000); assert.strictEqual(s.old[0].days, 28);
var chrono; try { chrono = require('/tmp/none'); } catch (e) { chrono = null; }
var g = P.readChat('can do the iPhone 14 Pro 128gb for $250, my number is 0412 345 678', new Date(), chrono);
assert.strictEqual(g.phone, '0412345678'); assert.strictEqual(g.price, '250'); assert.strictEqual(g.model, 'iPhone 14 Pro'); assert.strictEqual(g.storage, 128);
assert.strictEqual(P.readChat('13 pm cracked', new Date(), chrono).model, 'iPhone 13 Pro Max');
assert.ok(!P.readChat('see you at 11 pm', new Date(), chrono).model, 'a time is not a phone');
assert.strictEqual(P.readChat('meet at Stockland Aitkenvale food court', new Date(), chrono).place, 'Stockland Aitkenvale food court');
console.log('hq-plus tests passed');

var g1 = P.monthGrid('2027-01'); assert.strictEqual(g1.indexOf('2027-01-01'), 4, '1 Jan 2027 is a Friday'); assert.strictEqual(g1.filter(Boolean).length, 31);
assert.strictEqual(P.addMonths('2026-12', 1), '2027-01'); assert.strictEqual(P.addMonths('2027-01', -1), '2026-12');
console.log('calendar tests passed');
