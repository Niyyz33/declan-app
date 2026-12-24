// node consoles.test.js
const assert = require('assert'), C = require('./consoles.js');
assert.deepStrictEqual(C.tally([{ status: 'bought', commission_cents: 5500 }, { status: 'sold', commission_cents: 3000 }, { status: 'booked', commission_cents: null }, { status: 'cancelled' }], [{ kind: 'lent', cents: 60000 }, { kind: 'repaid', cents: 20000 }]), { lent: 60000, repaid: 20000, commission: 3000, toCome: 5500, held: 0, profit: -3000, owed: 43000, cash: 43000 });
assert.strictEqual(C.tally([], []).owed, 0);
const m = { 'PS5 Pro 2TB': 'PS5 Pro', 'PS5 slim digital edition': 'PS5 Slim Digital', 'Ps5 Slim 1tb': 'PS5 Slim Disc', 'PlayStation 5 console': 'PS5 Disc', 'PS5 digital': 'PS5 Digital', 'Xbox series X - 1TB plus headset': 'Xbox Series X', 'Xbox Series S 1TB black': 'Xbox Series S 1TB', 'Xbox series s': 'Xbox Series S 512GB', 'Nintendo Switch 2 Console (UNOPENED)': 'Switch 2', 'Nintendo Switch Lite': 'Switch Lite', 'Switch OLED white': 'Switch OLED', 'Nintendo Switch Console Bundle': 'Switch', 'Xbox One': '', 'iPhone 13': '' };
for (const k in m) assert.strictEqual(C.modelFromText(k), m[k], k);
const t = C.listingText('Switch OLED', { pads: 1, cables: true, dock: true, box: false, games: 'Mario Kart' });
assert.ok(t.startsWith('Nintendo Switch OLED for sale.') && t.includes('the Joy-Cons, the dock, the charger and games: Mario Kart') && !/[—–]/.test(t));
assert.ok(!C.listingText('PS5 Disc', { pads: 0, games: '' }).includes('Comes with'));
const now = new Date('2026-12-23T01:00:00Z'), msg = C.confirmText({ model: 'PS5 Disc', seller_name: 'Sam Lee', location: 'Stockland', pickup_at: '2026-12-23T05:00:00Z' }, now);
assert.ok(msg.startsWith('Hi Sam, just confirming I’m still good to pick up the PS5 Disc today at 3:00pm at Stockland.') && msg.endsWith('Cash for Phones Townsville') && !/Aston|Ethan|[—–]|reset/.test(msg), msg);
assert.strictEqual(C.hereText('PS5 Disc', false, 'Sam Lee'), 'Hi Sam, I’m here for the PS5 Disc now.');
assert.strictEqual(C.listingTitle('PS5 Disc', { pads: 2, games: 'FC 27' }), 'PS5 Disc with 2 controllers and games');
assert.strictEqual(C.listingTitle('Switch OLED', { pads: 1, dock: true }), 'Nintendo Switch OLED with dock');
assert.ok(!/pick ?up/i.test(C.listingText('PS5 Disc', { pads: 1 })));
// $2,000 budget, a $600 PS5 bought, sold for $750, $655 paid back
const sent = { id: 'a', kind: 'lent', cents: 200000, at: '2026-12-01' }, ps5 = { model: 'PS5 Disc', status: 'bought', paid_cents: 60000, commission_cents: 5500, bought_at: '2026-12-02' };
let x = C.tally([ps5], [sent]); assert.deepStrictEqual([x.owed, x.cash, x.held, x.toCome], [200000, 140000, 60000, 5500]);
const gone = Object.assign({}, ps5, { status: 'sold', sold_cents: 75000, sold_at: '2026-12-05' });
x = C.tally([gone], [sent]); assert.deepStrictEqual([x.owed, x.cash, x.held, x.profit], [205500, 205500, 0, 9500]);
x = C.tally([gone], [sent, { id: 'b', kind: 'repaid', cents: 65500, at: '2026-12-06' }]); assert.deepStrictEqual([x.owed, x.cash], [140000, 140000]);
const h = C.history([gone], [sent]); assert.deepStrictEqual(h.map(e => e.total), [205500, 200000, 200000]);
assert.deepStrictEqual([C.nextGoal(0), C.nextGoal(10000), C.nextGoal(95000), C.nextGoal(-500)], [10000, 25000, 100000, 10000]);
assert.ok(C.reviewText('buy', 'Sam Lee', 'L').startsWith('Hi Sam,') && C.reviewText('sell', '', 'L').includes('L') && !/Ethan|Aston/.test(C.reviewText('buy', 'Sam', 'L')));
const nowT = Date.parse('2026-12-23'), L = (o) => Object.assign({ city: 'Townsville', status: 'new', title: 'Xbox series s', model: 'Xbox Series S', found_at: '2026-12-22' }, o);
assert.strictEqual(C.openListings([L({}), L({ city: 'Brisbane' }), L({ status: 'gone' }), L({ availability: 'sold' }), L({ title: 'PS4', model: 'PS4' }), L({ found_at: '2026-10-01' })], nowT).length, 1);
assert.strictEqual(C.openListings([L({}), L({ city: 'Brisbane' })], nowT, true).length, 2);
console.log('consoles tests passed');
