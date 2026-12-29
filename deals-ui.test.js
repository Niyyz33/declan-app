var UI = require('./deals-ui.js'), R = require('./deals-rule.js'), assert = require('assert');
var h = { esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }, money: function (n) { return n == null ? '?' : '$' + Math.round(+n); }, ago: function () { return '5 min ago'; } };
var d = { listing_id: '123', city: 'Brisbane', kind: 'damaged', status: 'new', model: 'iPhone 14', storage_gb: 128, asking: 450, eric_price: 305, faults: ['Cracked screen', '<b>x</b>'], message: 'Hey! can pick up for $205 😁', url: 'https://www.facebook.com/marketplace/item/123/', seller_name: 'Ash <script>', hot: true };
var html = UI.card(d, h, true);
assert(/class="dc-kind">Broken</.test(html) && !/Worth a message/.test(html) && /iPhone 14 128GB/.test(html) && /Eric pays/.test(html) && /\$205/.test(html), 'card shows model, Eric price and offer');
assert(/seller wants \$145 over Eric/.test(html), 'gap is asking minus Eric price');
assert(/you make about <b class="ok">\$100<\/b>/.test(html), 'left = Eric price minus offer');
assert(!/<b>x<\/b>/.test(html) && !/<script>/.test(html), 'seller text is escaped');
assert(/data-dgo="123"/.test(html) && /data-ds="123\|messaged"/.test(html), 'main buttons present');
assert(UI.stepOffer('can pick up for $205 ok', -10) === 'can pick up for $195 ok');
assert(UI.stepOffer('for $15', -10) === 'for $10', 'offer never below $10');
assert(UI.stepOffer('no price', 10) === 'no price');
var drop = UI.card(Object.assign({}, d, { prior_asking: 499, status: 'messaged' }), h, false);
assert(/was \$499/.test(drop) && /Open the chat on Facebook/.test(drop) && !/Worth a message/.test(drop));
var near = UI.card({ listing_id: '9', kind: 'near', status: 'new', city: 'Brisbane', model: 'iPhone 15', asking: 500, max_buy: 480, spread: -20, faults: [], url: 'https://x.y/', found_at: '2026-12-11' }, h, false);
assert(/Max buy/.test(near) && !/Eric pays/.test(near));
assert(/dl-row/.test(UI.row(d, h)));
var fb = UI.fallbackMessage({ model: 'iPhone 13 Pro', asking: 300, eric_price: 85, faults: ['Cracked back', 'Camera lens cracked'], seller_name: 'Sophie Lang', city: 'Brisbane' });
assert.ok(/^Hey Sophie! super interested and can pick up (today|tomorrow) for \$30 as we'll have to get the back and camera lens replaced \ud83d\ude01 Does that work for you\?$/.test(fb), fb);
var at = function (iso) { return UI.fallbackMessage({ asking: 300, eric_price: 200, faults: ['Cracked screen'] }, new Date(iso)); };
assert.strictEqual(at('2026-12-23T17:00:00+10:00'), "Hey! super interested and can pick up today for $150 as we'll have to get the screen replaced \ud83d\ude01 Does that work for you?");
assert(/ tomorrow for /.test(at('2026-12-23T17:30:00+10:00')));
assert.strictEqual(UI.fallbackMessage({ asking: 300, eric_price: 200, faults: ['Water damage'] }), null, 'damage we cannot name: no message');
assert.strictEqual(UI.questionMessage, undefined);
var noon = new Date('2026-12-23T12:00:00+10:00');
assert.strictEqual(UI.tidyOpener("Hey Al! super interested and can pick up for $70 as we'll have to get the back replaced \ud83d\ude01 Does that work for you? Can leave shortly.", noon), "Hey Al! super interested and can pick up today for $70 as we'll have to get the back replaced \ud83d\ude01 Does that work for you?");
assert.strictEqual(UI.tidyOpener("Hey Coco! Interested in your iPhone 16 Pro, can pick up today with cash \ud83d\ude01 What's the damage?", noon), null);
assert(/pick up today for \$130/.test(UI.tidyOpener('Hey Bell! super interested and can pick up tomorrow for $130 \ud83d\ude01 Does that work for you?', noon)));
assert.strictEqual(UI.fallbackMessage({ asking: 300, eric_price: 60, faults: ['Cracked back'] }), null, 'under $20 is not worth a message');
assert.strictEqual(UI.fallbackMessage({ asking: 300, faults: ['Cracked back'] }), null, 'no value, no fallback');
assert.strictEqual(UI.pickupFee({ drive_min: 12 }), 40); assert.strictEqual(UI.pickupFee({ drive_min: 25 }), 50); assert.strictEqual(UI.pickupFee({ drive_min: 20 }), 50);

// the card shows what the seller wrote about the battery even when the scraper's note has no battery (Ashton Green, 13 Dec 2026)
var hint = Object.assign({}, d, { description: 'Back glass has a little crack. Battery life is 79% Asking $600 cash', note: '' });
assert(/Seller wrote: battery 79%/.test(UI.card(hint, h, true)), 'card shows the battery the seller wrote');
assert(!/Seller wrote: battery/.test(UI.card(Object.assign({}, hint, { note: 'Battery 79%: -$15' }), h, true)), 'no duplicate when the scraper already has it');
console.log('deals-ui tests passed');

// 19 Dec: finished cards are compact, and the big price line is left out when the tiles already show it
(function () {
  var DealsUI = require('./deals-ui.js'), h = { esc: function (x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }, money: function (v) { return v == null ? '?' : '$' + Math.round(v); }, ago: function () { return '1 hr ago'; } };
  var base = { listing_id: 'X1', kind: 'damaged', city: 'Brisbane', model: 'iPhone 14', storage_gb: 128, asking: 200, eric_price: 330, suggested_offer: 160, faults: ['cracked screen'], url: 'https://facebook.com/x', status: 'new', found_at: new Date().toISOString() };
  var fresh = DealsUI.card(base, h, false);
  var assert = require('assert');
  assert(!/class="dc-price"/.test(fresh) && /Asking/.test(fresh), 'tiles carry the price, no separate price line');
  var done = DealsUI.card(Object.assign({}, base, { status: 'bought', status_at: new Date().toISOString() }), h, false);
  assert(/Bought/.test(done) && /Put back in New/.test(done) && !/dc-notein/.test(done) && !/data-dnote/.test(done), 'finished cards drop the note box and extras');
  var noValue = DealsUI.card(Object.assign({}, base, { eric_price: null }), h, false);
  assert(/class="dc-price"/.test(noValue), 'with no buyer price the price line stays');
  console.log('deals-ui compact card tests passed');
})();
