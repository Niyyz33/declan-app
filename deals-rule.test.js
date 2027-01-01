var R = require('./deals-rule.js'), assert = require('assert');
var base = { kind: 'damaged', city: 'Brisbane', model: 'iPhone 14', asking: 450, eric_price: 305, faults: ['Cracked screen'] };
assert.strictEqual(R.isHot(base), true, 'real broken 14 at 1.48x is hot');
assert.strictEqual(R.isHot(Object.assign({}, base, { asking: 520 })), false, 'over 1.6x is not');
assert.strictEqual(R.isHot(Object.assign({}, base, { kind: 'near', faults: [] })), false, 'a near miss with no fault is not broken');
assert.strictEqual(R.isHot(Object.assign({}, base, { kind: 'near' })), true, 'a near miss with a real fault counts as broken');
assert.strictEqual(R.isBroken(Object.assign({}, base, { kind: 'deal', faults: ['Bad battery (below 85%)'] })), false, 'battery alone is not broken');
assert.strictEqual(R.isHot(Object.assign({}, base, { city: 'Sydney' })), false, 'only Brisbane and Townsville');
assert.strictEqual(R.isHot(Object.assign({}, base, { city: 'townsville' })), true, 'Townsville counts');
assert.strictEqual(R.isHot(Object.assign({}, base, { model: 'iPhone 11', asking: 250, eric_price: 170 })), true, 'iPhone 11 is bought at the lowest');
assert.strictEqual(R.isHot(Object.assign({}, base, { model: 'iPhone XR' })), false, 'XR has no number so never hot, but it still buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { model: 'iPhone XR', eric_price: null })), true, 'every broken phone buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { model: null, eric_price: null, asking: 200 })), true, 'no model still buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { faults: ['Activation Lock'] })), false, 'locked never buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { asking: 30 })), false, 'under $40 is junk');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { city: 'Sydney' })), false, 'other cities never buzz');
assert.strictEqual(R.isHot(Object.assign({}, base, { model: null })), false, 'no model, no buzz');
assert.strictEqual(R.isHot(Object.assign({}, base, { eric_price: null })), false, 'no value, no buzz');
assert.strictEqual(R.isHot(Object.assign({}, base, { eric_price: null, ben_price: 300 })), false, 'Ben is never used for a broken phone');
assert.strictEqual(R.isHot(Object.assign({}, base, { faults: ['Activation Lock'] })), false, 'locked phones never buzz');
assert.strictEqual(R.isHot(Object.assign({}, base, { faults: ['Unclear issue (needs inspection)'] })), false, 'unclear only is not enough');
assert.strictEqual(R.isHot(Object.assign({}, base, { faults: ['Unclear issue (needs inspection)', 'Cracked back'] })), true);
assert.strictEqual(R.isHot(Object.assign({}, base, { asking: 30 })), false, 'under $50 is junk');
assert.strictEqual(R.isHot({ kind: 'damaged', city: 'Brisbane', model: 'iPhone Air', asking: 700, eric_price: 600, faults: ['Cracked back'] }), true, 'Air counts as newest');
assert.strictEqual(R.offerOf({ message: 'Hey Ashley! can pick up for $70 😁 Does that work?' }), 70);
assert.strictEqual(R.offerOf({ message: 'x $1,200 y', suggested_offer: 250 }), 250);
assert.strictEqual(R.offerOf({ message: 'no number' }), null);
assert.strictEqual(R.isBuzz(Object.assign({}, base, { faults: ["Won't turn on"] })), false, 'dead phones never buzz');
assert.strictEqual(R.isBuzz(Object.assign({}, base, { faults: ['Dead (will not boot)'] })), false);
assert.strictEqual(R.isBuzz(Object.assign({}, base, { faults: ['Cracked back', 'Turns on fine'] })), true, 'a phone that turns on still buzzes');
assert.strictEqual(R.isBroken(Object.assign({}, base, { faults: ["Won't turn on"] })), true, 'still listed, just silent');
var tv = { kind: 'damaged', city: 'Townsville', model: 'iPhone 14', asking: 400, eric_price: 300, suggested_offer: 190, faults: ['Cracked back'] };
assert.strictEqual(R.isBuzz(tv), true, 'Townsville: 300 - 190 - 50 fee = 60 left, still worth it');
assert.strictEqual(R.isBuzz(Object.assign({}, tv, { suggested_offer: 230 })), true, 'Townsville: every phone buzzes, whatever the margin (24 Dec)');
var tvNear = { kind: 'near', city: 'Townsville', model: 'iPhone 13', asking: 2000, max_buy: 230, faults: [] };
assert.strictEqual(R.isBuzz(tvNear), true, 'Townsville: a phone far over max buy still buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, tvNear, { city: 'Brisbane' })), false, 'Brisbane unchanged');
assert.strictEqual(R.isBuzz(Object.assign({}, tvNear, { kind: 'check' })), false, 'likely scams stay quiet');
assert.strictEqual(R.isBuzz(Object.assign({}, tvNear, { faults: ['iCloud locked'] })), false, 'locked stays quiet');
assert.strictEqual(R.isBuzz(Object.assign({}, tvNear, { faults: ["Won't turn on"] })), false, 'dead stays quiet');
assert.strictEqual(R.isBuzz(Object.assign({}, tvNear, { asking: 1 })), false, 'under $40 stays quiet');
assert.strictEqual(R.isBuzz({ kind: 'deal', city: 'Brisbane', model: 'iPhone 11', asking: 70, max_buy: 80, faults: [] }), true, 'an $80 iPhone 11 max buy buzzes');
assert.strictEqual(R.isBuzz(Object.assign({}, tv, { suggested_offer: 205, drive_min: 10 })), true, 'a short drive means a 40 dollar fee: 300 - 205 - 40 = 55 left');

// ---- battery wordings from real listings (13 Dec 2026): same table as the scraper's parser tests ----
var BATT = [
  ['Battery life is 79% Asking $600 cash', 79], ['Battery life is 80% last checked', 80], ['battery has a 75% max capacity', 75], ['battery capacity 76%', 76],
  ['Battery Health: 86%', 86], ['Battery health is at 77% If the post is up', 77], ['Battery health - 81%', 81], ['Battery health was at 77% before factory resetting', 77],
  ['Battery at approx 80%', 80], ['Battery maximum capacity 92%', 92], ['Battery max capacity 55% so will need a new one', 55], ['Battery Capacity at 76%', 76],
  ['Batter health - Normal (88%)', 88], ['New Battery heath 100% New rear camera lens', 100], ['Battery health 100 percent, 0 cycle', 100], ['Battery \u{1F50B} %78 No cracks', 78],
  ['90+ % battery health', 90], ['85% Max Battery Life', 85], ['83% battery capacity 128gb space', 83], ['Battery health 83% 256 gb', 83], ['bh 79', 79], ['79 BH', 79], ['bh: 82', 82],
  ['Battery health 80-85%', 80], ['the battery maximum capacity is 71% (see photos)', 71], ['Battery at 62%', 62], ['128GB 77% Battery Health', 77], ['.85% battery life .Only had 1 owner', 85],
  ['battery life 2 days', null], ['battery lasts all day 64GB', null], ['battery 4000mAh', null], ['comes with a battery pack 100% charged', null], ['charged to 100% battery', null],
  ['$320 without battery replacement $450 with replaced battery', null], ['battery health good 64GB', null], ['battery replaced 6 months ago', null], ['battery is good', null],
  ['storage capacity 128', null], ['battery 20 hours', null]
];
BATT.forEach(function (c) { assert.strictEqual(R.batteryPercent(c[0]), c[1], 'battery: ' + c[0]); });
assert.deepStrictEqual(R.sellerHints('Battery life is 79% Asking $600', ''), ['Seller wrote: battery 79% (not in this price, check it)']);
assert.deepStrictEqual(R.sellerHints('Battery life is 79%', 'Battery 79%: -$15'), [], 'no duplicate when the scraper already noted the battery');
assert.deepStrictEqual(R.sellerHints('Battery health 90%', ''), ['Seller wrote: battery 90%']);
assert.ok(R.sellerHints('Is unlocked (Y/N) No Selling my iPhone', '').some(function (x) { return /network locked/.test(x); }), 'carrier lock wording');
assert.deepStrictEqual(R.sellerHints('No iCloud lock / No SIM lock', ''), [], 'no false lock hint');
console.log('deals-rule tests passed');

// ---- mint phones (15 Dec 2026): buzz when a clean 'deal' is at or under max_buy ----
var mint = { kind: 'deal', city: 'Brisbane', model: 'iPhone 14', asking: 220, max_buy: 230, faults: [] };
assert.strictEqual(R.isMint(mint), true, 'ask under max buy buzzes');
assert.strictEqual(R.isBuzz(mint), true);
assert.strictEqual(R.isHot(mint), false, 'mint is not a broken-phone hot');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 230 })), true, 'exactly max buy still counts');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 235 })), false, 'over max buy is silent');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 60, max_buy: 230 })), false, 'under $100 is junk');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 90, max_buy: 600 })), false, 'under half of max buy is a scam');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 250, max_buy: 750 })), false, 'a $250 16 Pro Max (33% of max buy) is a scam');
assert.strictEqual(R.isMint(Object.assign({}, mint, { asking: 120, max_buy: 230 })), true, 'a real bargain at 52% still buzzes');
assert.strictEqual(R.isMint(Object.assign({}, mint, { kind: 'near', asking: 250 })), true, 'a near miss within 5% (at least $20) of max buy buzzes');
assert.strictEqual(R.isMint(Object.assign({}, mint, { kind: 'near', asking: 260 })), false, 'a near miss well over max buy stays silent');
assert.strictEqual(R.isMint(Object.assign({}, mint, { kind: 'check' })), false, 'checks stay silent');
assert.strictEqual(R.isMint(Object.assign({}, mint, { city: 'Sydney' })), false, 'only Brisbane and Townsville');
assert.strictEqual(R.isMint(Object.assign({}, mint, { faults: ['Cracked back'] })), false, 'a fault makes it a broken phone, not a mint one');
assert.strictEqual(R.isMint(Object.assign({}, mint, { faults: ['Activation locked'] })), false, 'locked never buzzes');
assert.strictEqual(R.isMint(Object.assign({}, mint, { max_buy: null })), false, 'no max buy means no alert');
assert.strictEqual(R.isBuzz(Object.assign({}, mint, { kind: 'deal', city: 'Townsville', asking: 200, max_buy: 210 })), true, 'Townsville too');
assert.strictEqual(R.isMint(Object.assign({}, mint, { faults: ['Replaced / third-party screen'] })), true, 'a replaced screen is still mint');
assert.strictEqual(R.isMint(Object.assign({}, mint, { faults: ['Battery health flagged (not priced)'] })), true, 'battery flag alone is still mint');
assert.strictEqual(R.isMint(Object.assign({}, mint, { description: 'Battery health 76%' })), true, '76% battery is mint');
assert.strictEqual(R.isMint(Object.assign({}, mint, { description: 'Battery health 75%' })), true, '75% is the cut-off, still mint');
assert.strictEqual(R.isMint(Object.assign({}, mint, { description: 'Battery health 74%' })), false, 'under 75% is not mint');
assert.strictEqual(R.isMint(Object.assign({}, mint, { faults: ['Replaced / third-party screen', 'Cracked back'] })), false, 'a replaced screen plus a real fault is broken');
var con = { kind: 'deal', city: 'Brisbane', model: 'PS5 Slim disc', title: 'PS5 slim with 2 controllers', asking: 650, max_buy: 790, faults: [] };
assert.strictEqual(R.isConsole(con), true, 'a PS5 is a console');
assert.strictEqual(R.isMint(con), true, 'a console at or under walk-away buzzes');
assert.strictEqual(R.isMint(Object.assign({}, con, { asking: 800 })), true, 'a console over walk-away still buzzes (18 Dec: the scraper applies the ask ceiling)');
assert.strictEqual(R.isMint(Object.assign({}, con, { asking: 867, max_buy: 700 })), true, 'ask well over walk-away buzzes');
assert.strictEqual(R.isMint(Object.assign({}, con, { asking: 40 })), false, 'a console under $60 is junk');
assert.strictEqual(R.isMint(Object.assign({}, con, { kind: 'near' })), false, 'only kind deal for consoles');
['Brisbane', 'Townsville'].forEach(function (city) {
  assert.strictEqual(R.isBuzz(Object.assign({}, con, { city: city, asking: con.max_buy })), true, 'a console at walk-away buzzes in ' + city);
  assert.strictEqual(R.isBuzz(Object.assign({}, con, { city: city, asking: con.max_buy + 10 })), false, 'a console over walk-away is quiet in ' + city);
  assert.strictEqual(R.isBuzz(Object.assign({}, con, { city: city, kind: 'damaged', asking: 100, faults: ['no power'] })), false, 'a broken console is quiet in ' + city);
});
assert.strictEqual(R.isConsole({ model: 'iPhone 14', title: 'iPhone 14 switch to felix' }), false, 'an iPhone is not a console');
assert.strictEqual(R.isConsole({ model: 'Xbox Series S', title: 'Xbox' }), true);
assert.strictEqual(R.isMint(Object.assign({}, con, { city: 'Sydney' })), false, 'only Brisbane and Townsville');
console.log('mint tests passed');
