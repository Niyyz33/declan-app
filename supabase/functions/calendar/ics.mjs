// Builds one partner's Apple Calendar feed ("<Name> Meetups") from their meetup rows. Pure function so it can be tested.
const esc = (t) => String(t == null ? '' : t).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Calendar lines must be folded at 75 bytes; fold on characters with headroom for multi-byte ones.
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 70) { out.push(rest.slice(0, 70)); rest = ' ' + rest.slice(70); }
  out.push(rest);
  return out.join('\r\n');
}
const dollars = (c) => '$' + (c / 100).toLocaleString('en-AU', { maximumFractionDigits: 2 });

export function buildIcs(meetups, nowMs, who = { name: 'Declan', city: 'Townsville', tz: 'Australia/Brisbane' }) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cash for Phones ' + who.city + '//' + who.name + ' Meetups//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc(who.name + ' Meetups'), 'X-WR-TIMEZONE:' + who.tz, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M',
  ];
  for (const m of meetups) {
    if (m.status === 'cancelled') continue;
    const start = new Date(m.starts_at), end = new Date(start.getTime() + (m.pickup ? 10 + 2 * (Number(m.pickup_drive_min) || 20) : 15) * 60000); // 15 min at the meeting spot (they are booked 10 min apart); a pickup blocks the round trip
    const quote = m.quoted_min_cents === m.quoted_max_cents ? dollars(m.quoted_max_cents) : dollars(m.quoted_min_cents) + '-' + dollars(m.quoted_max_cents);
    const sell = m.kind === 'sell', desc = [(sell ? 'Buyer: ' : 'Seller: ') + m.seller_name, m.seller_contact ? (sell ? 'Buyer phone: ' : 'Seller phone: ') + m.seller_contact : '', 'Phone: ' + m.model, (sell ? 'Selling for: ' : 'Quote: ') + quote, m.issues ? 'Issues: ' + m.issues : '', m.notes ? 'Notes: ' + m.notes : ''].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT', 'UID:' + m.id + '@cashforphones.' + who.city.toLowerCase().replace(/[^a-z]/g, ''), 'DTSTAMP:' + stamp(m.updated_at || m.created_at || nowMs),
      'DTSTART:' + stamp(start), 'DTEND:' + stamp(end),
      'SUMMARY:' + esc((m.kind === 'sell' ? 'Sale: ' : 'Meetup: ') + m.model + ' (' + m.seller_name + ')'),
      ...(m.location ? ['LOCATION:' + esc(m.location)] : []),
      'DESCRIPTION:' + esc(desc), 'STATUS:CONFIRMED', 'TRANSP:OPAQUE',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Meetup in 1 hour', 'TRIGGER:-PT1H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Meetup in 15 minutes', 'TRIGGER:-PT15M', 'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// ---- one meetup for the SELLER to add to their own calendar, from the link in the booking text.
// Only a time and a place: no names, no numbers, and nothing is read from the database.
function tzOffset(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
// 7 pm the evening before, in the meetup's own time zone
export function nightBefore(startMs, tz) {
  const off = tzOffset(startMs, tz), d = new Date(startMs + off);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - 1, 19) - off;
}
export function buildSellerIcs(q, nowMs) {
  const t = Number(q.t), start = t * 1000;
  if (!/^\d{10}$/.test(String(q.t)) || Math.abs(start - nowMs) > 400 * 86400000) return null;
  const tz = /^Australia\/[A-Za-z_]+$/.test(q.z || '') ? q.z : 'Australia/Brisbane';
  const place = String(q.p || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120);
  let night;
  try { night = nightBefore(start, tz); } catch { return null; }
  const title = q.b === '1' ? 'Cash for Phones meetup' : 'Phone meetup';
  const alarm = (trigger, text) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(text), trigger, 'END:VALARM'];
  let hash = 0; for (const c of place) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Phone meetup//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', 'UID:meetup-' + t + '-' + hash + '@phonemeetup', 'DTSTAMP:' + stamp(nowMs), 'DTSTART:' + stamp(start), 'DTEND:' + stamp(start + 15 * 60000),
    'SUMMARY:' + esc(title), ...(place ? ['LOCATION:' + esc(place)] : []), 'DESCRIPTION:' + esc('Need to change the time? Just reply to the text message.'), 'STATUS:CONFIRMED',
    ...(night > nowMs ? alarm('TRIGGER;VALUE=DATE-TIME:' + stamp(night), 'Phone meetup tomorrow') : []),
    ...alarm('TRIGGER:-PT2H', 'Phone meetup in 2 hours'),
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
