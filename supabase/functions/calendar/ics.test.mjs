import { buildIcs, buildSellerIcs, nightBefore } from './ics.mjs';
import assert from 'node:assert';
const ics = buildIcs([
  { id: 'a1', seller_name: 'Sam', model: 'iPhone 14 Pro, 256GB', issues: 'cracked screen; battery 82%', quoted_min_cents: 23000, quoted_max_cents: 26000, starts_at: '2026-11-05T05:30:00.000Z', location: 'Stockland Aitkenvale, food court', notes: 'Wear a red top', status: 'booked', updated_at: '2026-11-03T10:00:00Z' },
  { id: 'b2', seller_name: 'Cancelled Person', model: 'iPhone 12', quoted_min_cents: 10000, quoted_max_cents: 10000, starts_at: '2026-11-06T05:30:00.000Z', status: 'cancelled' },
], Date.now());
assert(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
assert(ics.includes('DTSTART:20261105T053000Z'), 'start time in UTC');
assert(ics.includes('DTEND:20261105T054500Z'), '15 minute event');
const pk = buildIcs([{ id: 'p1', seller_name: 'Pat', model: 'iPhone 13', quoted_min_cents: 10000, quoted_max_cents: 10000, starts_at: '2026-11-05T05:30:00.000Z', status: 'booked', pickup: true, pickup_drive_min: 20 }], Date.now());
assert(pk.includes('DTEND:20261105T062000Z'), 'pickup blocks the round trip: 10 + 2 x 20 = 50 minutes');
assert(ics.includes('SUMMARY:Meetup: iPhone 14 Pro\\, 256GB (Sam)'), 'commas escaped');
assert(!ics.includes('Cancelled Person'), 'cancelled meetups are left out');
assert(ics.includes('TRIGGER:-PT1H') && ics.includes('TRIGGER:-PT15M'), 'reminders');
assert(ics.split('\r\n').every((l) => l.length <= 75), 'lines folded');
assert(ics.includes('X-WR-CALNAME:Declan Meetups') && ics.includes('X-WR-TIMEZONE:Australia/Brisbane') && ics.includes('UID:a1@cashforphones.townsville'), 'default is Declan in Townsville (his existing calendar keeps working)');
const mel = buildIcs([{ id: 'm1', seller_name: 'Lee', model: 'iPhone 15', quoted_min_cents: 40000, quoted_max_cents: 40000, starts_at: '2027-03-06T04:00:00.000Z', status: 'booked' }], Date.now(), { name: 'Quinn', city: 'Melbourne', tz: 'Australia/Melbourne' });
assert(mel.includes('X-WR-CALNAME:Quinn Meetups') && mel.includes('X-WR-TIMEZONE:Australia/Melbourne') && mel.includes('UID:m1@cashforphones.melbourne'), 'Melbourne feed uses its own name, time zone and id');
const sale = buildIcs([{ id: 's1', seller_name: 'Pat', model: 'iPhone 13', quoted_min_cents: 40000, quoted_max_cents: 40000, starts_at: '2026-11-05T05:30:00.000Z', status: 'booked', kind: 'sell' }], Date.now());
assert(sale.includes('SUMMARY:Sale: iPhone 13 (Pat)') && sale.includes('Buyer: Pat') && sale.includes('Selling for: $400'), 'a sale is labelled as a sale');
// the seller's own calendar link: 10 am Fri 1 Jan 2027 in Brisbane
const at = Date.parse('2027-01-01T00:00:00Z'), now = Date.parse('2026-12-29T00:00:00Z');
assert.equal(new Date(nightBefore(at, 'Australia/Brisbane')).toISOString(), '2026-12-31T09:00:00.000Z', '7 pm the night before');
const me = buildSellerIcs({ t: String(at / 1000), p: 'Stockland, food court', b: '1' }, now);
assert(me.includes('DTSTART:20270101T000000Z') && me.includes('SUMMARY:Cash for Phones meetup') && me.includes('LOCATION:Stockland\\, food court'));
assert(me.includes('TRIGGER;VALUE=DATE-TIME:20261231T090000Z') && me.includes('TRIGGER:-PT2H'), 'night before and 2 hours before');
assert(!buildSellerIcs({ t: String(at / 1000) }, at - 3600000).includes('VALUE=DATE-TIME'), 'no night-before alert when booked on the day');
assert(!buildSellerIcs({ t: String(at / 1000), p: 'x\r\nBEGIN:VEVENT' }, now).includes('\r\nBEGIN:VEVENT\r\nBEGIN'), 'a place cannot add lines');
assert.equal(buildSellerIcs({ t: 'abc' }, now), null); assert.equal(buildSellerIcs({ t: '1000000000' }, now), null);
console.log('calendar feed tests passed');
