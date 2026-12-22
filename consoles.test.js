// node consoles.test.js
const assert = require('assert'), C = require('./consoles.js');
assert.deepStrictEqual(C.tally([{ status: 'bought', commission_cents: 5500 }, { status: 'sold', commission_cents: 3000 }, { status: 'booked', commission_cents: null }, { status: 'cancelled' }], [{ kind: 'lent', cents: 60000 }, { kind: 'repaid', cents: 20000 }]), { lent: 60000, commission: 8500, repaid: 20000, owed: 48500 });
assert.strictEqual(C.tally([], []).owed, 0);
const m = { 'PS5 Pro 2TB': 'PS5 Pro', 'PS5 slim digital edition': 'PS5 Slim Digital', 'Ps5 Slim 1tb': 'PS5 Slim Disc', 'PlayStation 5 console': 'PS5 Disc', 'PS5 digital': 'PS5 Digital', 'Xbox series X - 1TB plus headset': 'Xbox Series X', 'Xbox Series S 1TB black': 'Xbox Series S 1TB', 'Xbox series s': 'Xbox Series S 512GB', 'Nintendo Switch 2 Console (UNOPENED)': 'Switch 2', 'Nintendo Switch Lite': 'Switch Lite', 'Switch OLED white': 'Switch OLED', 'Nintendo Switch Console Bundle': 'Switch', 'Xbox One': '', 'iPhone 13': '' };
for (const k in m) assert.strictEqual(C.modelFromText(k), m[k], k);
const t = C.listingText('Switch OLED', { pads: 1, cables: true, dock: true, box: false, games: 'Mario Kart' });
assert.ok(t.startsWith('Nintendo Switch OLED for sale.') && t.includes('the Joy-Cons, the dock, the charger and games: Mario Kart') && !/[—–]/.test(t));
assert.ok(!C.listingText('PS5 Disc', { pads: 0, games: '' }).includes('Comes with'));
const now = new Date('2026-12-23T01:00:00Z'), msg = C.confirmText({ model: 'PS5 Disc', seller_name: 'Sam Lee', location: 'Stockland', pickup_at: '2026-12-23T05:00:00Z' }, now);
assert.ok(msg.startsWith('Hi Sam, just confirming I’m still good to pick up the PS5 Disc today at 3:00pm at Stockland.') && msg.endsWith('Cash for Phones Townsville') && !/Aston|Ethan|[—–]/.test(msg), msg);
console.log('consoles tests passed');
