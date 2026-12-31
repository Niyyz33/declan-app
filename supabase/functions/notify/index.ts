// Sends the meetup push notifications to Declan's phone: one straight away when Ethan books, and one an hour
// before. Called every minute by a database schedule (pg_cron). Protected by a secret in the URL because the
// caller isn't a logged-in user. Deploy with: supabase functions deploy notify --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { Statement } from './statement-lib.ts';
import { matchMeetups, matchSales, matchDeals } from './match.js';

const when = (iso: string, tz: string) => new Date(iso).toLocaleString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (!url.searchParams.get('token') || url.searchParams.get('token') !== Deno.env.get('NOTIFY_TOKEN')) return new Response('Not found', { status: 404 });
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // THE BACKSTOP: the same person is never sent the same alert twice within 20 hours, whatever else goes wrong.
  // Every alert is written to push_log BEFORE it is sent; if it can't be written, it isn't sent.
  // The key is the alert's tag (without any timestamp) plus its wording; the countdown in a title doesn't count.
  async function firstTime(userId: string, payload: Record<string, string>) {
    const key = `${payload.dedupe ?? String(payload.tag ?? '').replace(/-\d{12,}$/, '')}|${payload.body ?? ''}`.slice(0, 600);
    const { data: seen, error } = await db.from('push_log').select('sent_at').eq('user_id', userId).eq('key', key).gte('sent_at', new Date(Date.now() - 20 * 3600000).toISOString()).limit(1);
    if (error || (seen && seen.length)) return false;
    const { error: logError } = await db.from('push_log').insert({ user_id: userId, key });
    return !logError;
  }

  async function send(userId: string | null, payload: Record<string, string>, always = false) {
    if (userId && !always && !(await firstTime(userId, payload))) return 0;
    const { dedupe: _drop, ...message } = payload;
    const q = db.from('push_subscriptions').select('*');
    const { data: subs } = await (userId ? q.eq('user_id', userId) : q);
    let sent = 0;
    // 19 Dec: the Deals app is its own home-screen app. Deal alerts (chase list, daily summary, deal reminders) go only to it once it is installed; every other alert stays in HQ.
    const isDealMsg = /go=deals/.test(String(message.url ?? ''));
    const all = subs ?? [], dealApp = all.filter((x: { app?: string }) => x.app === 'deals'), hqApp = all.filter((x: { app?: string }) => x.app !== 'deals' && x.app !== 'consoles'); // Cash for Consoles gets console alerts only
    const targets = isDealMsg ? (dealApp.length ? dealApp : hqApp) : hqApp;
    for (const s of targets) {
      const body = s.app === 'deals' && isDealMsg ? { ...message, url: String(message.url).replace('./hq.html?go=deals&', './deals.html?').replace('./hq.html?go=deals', './deals.html') } : message;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(body));
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); // phone unsubscribed
      }
    }
    return sent;
  }

  // Who each partner is (name + time zone), so alerts use their own clock and name.
  const { data: people } = await db.from('partners').select('id,name,timezone,role,default_avail_enabled,default_avail_start_min,default_avail_end_min,default_avail_changed_at,default_avail_notified_at,avail_asked_on,avail_prompts_from,va_can_book');
  type Person = { id: string; name: string; timezone: string; role: string; default_avail_enabled: boolean; default_avail_start_min: number | null; default_avail_end_min: number | null; default_avail_changed_at: string | null; default_avail_notified_at: string | null; avail_asked_on: string | null; avail_prompts_from: string | null; va_can_book: boolean };
  const who = (id: string) => (people ?? []).find((p: { id: string }) => p.id === id) as Person | undefined;
  // meetups at Ethan's temporary Sydney spot use Sydney time
  const mtz = (m: { partner_id: string; location?: string | null }) => /westfield\s+burwood|,\s*sydney\b/i.test(m.location ?? '') ? 'Australia/Sydney' : (who(m.partner_id)?.timezone ?? 'Australia/Brisbane');
  async function ownerIds() { const { data } = await db.from('partners').select('id').eq('role', 'owner'); return (data ?? []).map((o: { id: string }) => o.id); }
  async function sendOwners(payload: Record<string, string>) { let n = 0; for (const id of await ownerIds()) n += await send(id, payload); return n; }
  // the VA (Aston) gets the alerts for the partners he looks after
  async function vaIds() { const { data } = await db.from('partners').select('id').eq('role', 'va'); return (data ?? []).map((o: { id: string }) => o.id); }
  async function sendVAs(payload: Record<string, string>) { let n = 0; for (const id of await vaIds()) n += await send(id, payload); return n; }

  // Manual test: ?test=1 sends a test notification to every subscribed phone.
  if (url.searchParams.get('test')) {
    const n = await send(null, { title: 'Cash for Phones', body: 'Test notification — alerts are working ✓', url: './?go=meetups', tag: 'test' }, true);
    return Response.json({ test: true, sent: n });
  }

  // Manual message: ?msg=text&to=Quinn[&title=...] sends one custom alert to that partner's phone(s).
  if (url.searchParams.get('msg')) {
    const target = (people ?? []).find((p: { name: string }) => p.name.toLowerCase() === (url.searchParams.get('to') ?? '').toLowerCase());
    if (!target) return Response.json({ error: 'Unknown partner' }, { status: 400 });
    const n = await send(target.id, { title: url.searchParams.get('title') ?? 'Message from Ethan', body: url.searchParams.get('msg')!, url: './', tag: 'msg-' + Date.now() }, true);
    return Response.json({ message: true, sent: n });
  }

  const now = Date.now();
  let sentNew = 0, sentSoon = 0;
  // meetups booked for Ethan himself (the VA can book those too): he gets ONE alert, and no "outcome missing" nagging because he logs those in his own app
  const forOwner = (partnerId: string) => who(partnerId)?.role === 'owner';
  // deep link that opens the right screen on the right meetup: owners land on Mine (their own) or Partners (a partner's); partners and the VA land on their meetups
  const link = (m: { id: string; partner_id: string }, toOwner: boolean) => `./?go=meetups&m=${m.id}` + (toOwner ? (forOwner(m.partner_id) ? '&own=1' : '&p=' + m.partner_id) : '');
  // 1. brand-new bookings
  const quoteOf = (q: any) => `$${Math.round(q.quoted_min_cents / 100)}${q.quoted_max_cents !== q.quoted_min_cents ? '-$' + Math.round(q.quoted_max_cents / 100) : ''}`;
  const moneyOf = (m: any) => !m.quoted_max_cents ? '' : `${m.kind === 'sell' ? 'Selling for' : 'Pay'} ${quoteOf(m)}`;
  const facts = (m: any) => [moneyOf(m), m.issues ? `${m.kind === 'sell' ? 'About' : 'Issues'}: ${String(m.issues).slice(0, 90)}` : ''].filter(Boolean).join('. ');
  const { data: fresh } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('notified_new_at', null).gt('created_at', new Date(now - 86400000).toISOString());
  for (const m of fresh ?? []) {
    const selfSale = m.kind === 'sell' && !!m.created_by && m.created_by === m.partner_id; // the partner booked their own sale: no alert to themselves
    if (selfSale && !forOwner(m.partner_id)) sentNew += await sendOwners({ title: `${(who(m.partner_id)?.name ?? 'Partner').split(' ')[0]} booked a sale`, body: `${when(m.starts_at, mtz(m))} — ${m.model} to ${m.seller_name} for ${quoteOf(m)}${m.location ? ' at ' + m.location : ''}`, url: link(m, true), tag: 'psale-' + m.id });
    if (!forOwner(m.partner_id) && !selfSale) sentNew += await send(m.partner_id, { title: m.kind === 'sell' ? 'New sale booked' : 'New meetup booked', body: `${when(m.starts_at, mtz(m))} — ${m.model} (${m.seller_name})${m.location ? ' at ' + m.location : ''}. ${facts(m)}`, url: './?go=meetups', tag: 'new-' + m.id });
    await db.from('partner_meetups').update({ notified_new_at: new Date().toISOString() }).eq('id', m.id);
    const by = m.created_by ? who(m.created_by) : undefined;
    if (by && by.role === 'va') await sendOwners({ title: `${by.name} booked ${who(m.partner_id)?.name ?? 'a partner'}`, body: `${when(m.starts_at, mtz(m))} — ${m.model} (${m.seller_name}) quote ${Array.isArray(m.phones) && m.phones.length > 1 ? m.phones.map((p: any) => quoteOf(p)).join(' and ') : quoteOf(m)}`, url: './?go=meetups', tag: 'vabook-' + m.id });
  }
  // 2. one hour to go (or less, if it was booked at short notice)
  const { data: soon } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('reminded_at', null).gt('starts_at', new Date(now).toISOString()).lte('starts_at', new Date(now + 3600000).toISOString());
  for (const m of soon ?? []) {
    const mins = Math.max(1, Math.round((new Date(m.starts_at).getTime() - now) / 60000));
    const word = m.kind === 'sell' ? 'Sale' : 'Meetup', title = mins >= 55 ? `${word} in 1 hour` : `${word} in ${mins} minutes`, body = `${m.model} with ${m.seller_name}. ${facts(m)}${m.location ? ' — ' + m.location : ''}`;
    const tz = mtz(m), clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    // with a seller number on the booking: tell the partner to message them and check they're still good
    const pTitle = m.seller_contact ? `${title}: message ${m.seller_name}` : title, pBody = m.seller_contact ? `${m.model}. ${facts(m)}. Check they’re still good for ${clock}.` : body;
    sentSoon += await send(m.partner_id, { title: pTitle, body: pBody, url: link(m, forOwner(m.partner_id)), tag: 'soon-' + m.id, dedupe: 'soon-' + m.id + m.starts_at });
    if (!forOwner(m.partner_id)) await sendOwners({ title: (who(m.partner_id)?.name ?? 'Partner') + ': ' + title.toLowerCase(), body, url: link(m, true), tag: 'osoon-' + m.id, dedupe: 'osoon-' + m.id + m.starts_at });
    await db.from('partner_meetups').update({ reminded_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 1b. the morning-of reminder to message the seller (8am the partner's time; later if the meetup is early; skipped if it was booked after that): a push to the partner, the app has the drafted text
  let sentMorning = 0;
  const tzOffsetMs = (ms: number, tz: string) => { const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)); const g = (k: string) => parseInt(f.find((x) => x.type === k)!.value, 10); return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(ms / 1000) * 1000; };
  const { data: morn } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('morning_reminded_at', null).gt('starts_at', new Date(now).toISOString()).lte('starts_at', new Date(now + 36 * 3600000).toISOString());
  for (const m of morn ?? []) {
    const w = who(m.partner_id), tz = mtz(m), meetMs = new Date(m.starts_at).getTime();
    const day = new Date(m.starts_at).toLocaleDateString('en-CA', { timeZone: tz }), [yy, mo, dd] = day.split('-').map((x: string) => parseInt(x, 10));
    const guess = Date.UTC(yy, mo - 1, dd, 8, 0, 0); let eight = guess - tzOffsetMs(guess, tz); eight = guess - tzOffsetMs(eight, tz);
    const target = Math.max(eight - 60 * 60000, Math.min(eight, meetMs - 150 * 60000)); // 8am, or 2.5h before an early meetup, never before 7am
    if (now < target) continue; // not yet
    const booked = new Date(m.created_at).getTime();
    let n = 0;
    if (booked < target && meetMs - now > 75 * 60000) {
      const first = String(m.seller_name || '').split(' ')[0] || 'the seller', clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
      const payload = { title: `Morning message: text ${first}`, body: `${m.kind === 'sell' ? 'Sale' : 'Meetup'} at ${clock}${m.location ? ' at ' + m.location : ''}. ${m.model}. ${facts(m)}. Tap to send the confirmation text.`, url: link(m, forOwner(m.partner_id)), tag: 'morn-' + m.id, dedupe: 'morn-' + m.id + m.starts_at };
      n = await send(m.partner_id, payload);
      if (!n && w?.va_can_book && !forOwner(m.partner_id)) n = await sendVAs(payload);
      sentMorning += n;
    }
    await db.from('partner_meetups').update({ morning_reminded_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 1c. the day before (Declan's meetups and Ethan's own): most no-shows had simply forgotten. From 4:30pm (until 8pm) the partner's time; the app has the drafted text.
  let sentEve = 0;
  const { data: eve } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('day_before_reminded_at', null).gt('starts_at', new Date(now).toISOString()).lte('starts_at', new Date(now + 48 * 3600000).toISOString());
  for (const m of eve ?? []) {
    const w = who(m.partner_id), tz = mtz(m);
    const mine = forOwner(m.partner_id); // Declan's meetups and Ethan's own
    if (!mine && !/^declan/i.test(w?.name ?? '')) continue;
    const dayIn = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz });
    const [hh, mm] = new Date(now).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':').map(Number);
    const mins = hh * 60 + mm;
    if (dayIn(Date.parse(m.starts_at)) !== dayIn(now + 86400000) || mins < 16 * 60 + 30 || mins >= 20 * 60) continue;
    if (now - Date.parse(m.change_at ?? m.created_at) < 2 * 3600000) continue; // only just booked: the confirmation has only just gone
    const first = String(m.seller_name || '').split(' ')[0] || 'the seller', clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    sentEve += await send(m.partner_id, { title: `${mine ? 'Remind' : 'Ethan: remind'} ${first} about tomorrow`, body: `${clock}${m.location ? ' at ' + m.location : ''}. ${m.model}. Tap to send the reminder message.`, url: link(m, mine), tag: 'eve-' + m.id, dedupe: 'eve-' + m.id + m.starts_at });
    await db.from('partner_meetups').update({ day_before_reminded_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 2a. Ethan or the VA moved, relocated or cancelled a meetup the partner already knew about -> tell the partner (90s after the last edit, so a few quick edits are one alert)
  let sentChanged = 0;
  const { data: changed } = await db.from('partner_meetups').select('*').not('change_at', 'is', null).is('change_alerted_at', null).lt('change_at', new Date(now - 90000).toISOString()).gt('change_at', new Date(now - 86400000).toISOString());
  for (const m of changed ?? []) {
    if (m.kind === 'sell' && m.created_by && m.created_by === m.partner_id) { await db.from('partner_meetups').update({ change_alerted_at: new Date().toISOString() }).eq('id', m.id); continue; } // their own edit
    const tz = mtz(m);
    const dayKeyOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
    const dayWord = (iso: string) => { const k = dayKeyOf(iso), t0 = dayKeyOf(new Date(now).toISOString()), t1 = dayKeyOf(new Date(now + 86400000).toISOString()); return k === t0 ? 'today' : k === t1 ? 'tomorrow' : new Date(iso).toLocaleDateString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }); };
    const clockOf = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    const was = m.moved_from_at ?? m.starts_at, who2 = m.seller_name ?? 'the seller';
    let title = '', body = '';
    // a meetup whose time has already passed (e.g. an old one tidied away) is not worth an alert: nobody is turning up to it
    // (but an old one REBOOKED to a time still to come is: 29 Dec 2026, Ben and Mark's new times were skipped silently)
    const rebooked = m.status === 'booked' && new Date(m.starts_at).getTime() > now;
    if (new Date(was).getTime() < now && !rebooked) { await db.from('partner_meetups').update({ change_alerted_at: new Date().toISOString() }).eq('id', m.id); continue; }
    if (m.change_kind === 'cancelled' || m.status === 'cancelled') {
      title = 'Meetup cancelled'; body = `Your ${clockOf(was)} meetup ${dayWord(was)} with ${who2} (${m.model}) has been cancelled.`;
    } else if (m.status === 'booked') {
      const movedTime = new Date(m.starts_at).getTime() !== new Date(was).getTime(), movedSpot = (m.location ?? '') !== (m.moved_from_location ?? '');
      if (movedTime) { title = 'Meetup moved'; body = `Your ${clockOf(was)} meetup ${dayWord(was)} with ${who2} has been moved to ${dayWord(m.starts_at)} at ${clockOf(m.starts_at)}${movedSpot && m.location ? ', at ' + m.location : ''}.`; }
      else if (movedSpot) { title = 'Meetup spot changed'; body = `Your ${clockOf(m.starts_at)} meetup ${dayWord(m.starts_at)} with ${who2} is now at ${m.location || 'a new spot'}.`; }
    }
    if (title) sentChanged += await send(m.partner_id, { title, body, url: link(m, forOwner(m.partner_id)), tag: 'chg-' + m.id + '-' + now });
    const marked = await db.from('partner_meetups').update({ change_alerted_at: new Date().toISOString() }).eq('id', m.id);
    if (marked.error) console.error('could not mark change alert', m.id, marked.error.message);
  }
  // 2b. 30 minutes after the start and still "booked" (no outcome logged, and the seller has not asked to reschedule): nudge the partner once to log it, or tap No sale / No show
  let sentOutcome = 0;
  const { data: overdue } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('reschedule_requested_at', null).is('outcome_reminded_at', null).lte('starts_at', new Date(now - 30 * 60000).toISOString()).gt('starts_at', new Date(now - 86400000).toISOString());
  for (const m of overdue ?? []) {
    if (forOwner(m.partner_id)) { await db.from('partner_meetups').update({ outcome_reminded_at: new Date().toISOString() }).eq('id', m.id); continue; }
    const tz = mtz(m), clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    sentOutcome += await send(m.partner_id, { title: m.kind === 'sell' ? `Did the ${clock} sale go ahead?` : `How did the ${clock} meetup go?`, body: m.kind === 'sell' ? `${m.model} to ${m.seller_name}. Tap Sold, No sale or No show.` : `${m.model} with ${m.seller_name}. Log the phone, or tap No sale or No show.`, url: link(m, forOwner(m.partner_id)), tag: 'out-' + m.id, dedupe: 'out-' + m.id + m.starts_at });
    await db.from('partner_meetups').update({ outcome_reminded_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 2c. 60 minutes after the start and still "booked": tell Ethan (and the VA) the outcome is missing, so they can text the partner
  let sentChase = 0;
  const { data: stale } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('reschedule_requested_at', null).is('outcome_alerted_at', null).lte('starts_at', new Date(now - 60 * 60000).toISOString()).gt('starts_at', new Date(now - 86400000).toISOString());
  for (const m of stale ?? []) {
    if (forOwner(m.partner_id)) { await db.from('partner_meetups').update({ outcome_alerted_at: new Date().toISOString() }).eq('id', m.id); continue; }
    const w = who(m.partner_id), tz = mtz(m), clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    const chase = { title: (w?.name ?? 'Partner') + ': outcome missing', body: `${clock} meetup with ${m.seller_name} (${m.model}). Tap to text ${(w?.name ?? 'them').split(' ')[0]}.`, url: link(m, true), tag: 'chase-' + m.id, dedupe: 'chase-' + m.id + m.starts_at };
    sentChase += await sendOwners(chase);
    if (w?.va_can_book) sentChase += await sendVAs(chase);
    await db.from('partner_meetups').update({ outcome_alerted_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 2d. the seller messaged the partner asking to reschedule and the partner tapped "Seller wants to reschedule" -> tell Ethan and the VA to rebook it (90s settle, so an edited note is one alert)
  let sentResched = 0;
  const { data: resched } = await db.from('partner_meetups').select('*').eq('status', 'booked').not('reschedule_requested_at', 'is', null).is('reschedule_alerted_at', null).lt('reschedule_requested_at', new Date(now - 20000).toISOString()).gt('reschedule_requested_at', new Date(now - 86400000 * 3).toISOString());
  for (const m of resched ?? []) {
    if (forOwner(m.partner_id)) { await db.from('partner_meetups').update({ reschedule_alerted_at: new Date().toISOString() }).eq('id', m.id); continue; }
    const w = who(m.partner_id), tz = mtz(m), first = (w?.name ?? 'Partner').split(' ')[0];
    const alert = { title: `${first}: ${m.kind === 'sell' ? 'buyer' : 'seller'} wants to reschedule`, body: `${m.seller_name} (${m.model}), booked ${when(m.starts_at, tz)}.${m.reschedule_note ? ' They said: "' + String(m.reschedule_note).slice(0, 120) + '".' : ''} Tap to rebook.`, url: link(m, true), tag: 'resch-' + m.id + '-' + new Date(m.reschedule_requested_at).getTime() };
    sentResched += await sendOwners(alert);
    if (w?.va_can_book) sentResched += await sendVAs(alert);
    await db.from('partner_meetups').update({ reschedule_alerted_at: new Date().toISOString() }).eq('id', m.id);
  }
  // 2e. a second nudge to the partner 90 minutes after the start if the meetup is still "booked" (one send, the 20-hour backstop stops repeats)
  let sentOutcome2 = 0;
  const { data: still } = await db.from('partner_meetups').select('*').eq('status', 'booked').is('reschedule_requested_at', null).lte('starts_at', new Date(now - 90 * 60000).toISOString()).gt('starts_at', new Date(now - 86400000).toISOString());
  for (const m of still ?? []) {
    if (forOwner(m.partner_id)) continue;
    const tz = mtz(m), clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    sentOutcome2 += await send(m.partner_id, { title: `Still need a result: ${clock} meetup`, body: m.kind === 'sell' ? `${m.seller_name} (${m.model}). Tap Sold, No sale, or No show if they didn't turn up.` : `${m.seller_name} (${m.model}). Tap Log phone, No sale, or No show if they didn't turn up.`, url: link(m, false), tag: 'out2-' + m.id, dedupe: 'out2-' + m.id + m.starts_at });
  }
  // 2f. the partner tapped "No show": tell Ethan (and the VA) straight away so the reschedule text can go out while the seller is still keen
  let sentNoShow = 0;
  // partners often mark it a day or two late, so look back two weeks (dedupe stops repeats)
  const { data: nos } = await db.from('partner_meetups').select('*').eq('status', 'no_show').gte('updated_at', new Date(now - 60 * 60000).toISOString()).gt('starts_at', new Date(now - 14 * 86400000).toISOString());
  for (const m of nos ?? []) {
    if (forOwner(m.partner_id)) continue;
    const w = who(m.partner_id), tz = mtz(m), first = (w?.name ?? 'Partner').split(' ')[0], clock = new Date(m.starts_at).toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    const alert = { title: `${m.seller_name} didn't turn up`, body: `${first}'s ${clock} meetup (${m.model}). Tap to send a reschedule text.`, url: link(m, true), tag: 'noshow-' + m.id, dedupe: 'noshow-' + m.id + m.starts_at };
    sentNoShow += await sendOwners(alert);
    if (w?.va_can_book) sentNoShow += await sendVAs(alert);
  }
  // 2g. a sale of Ethan's OWN phone was marked Sold in HQ -> mark that exact phone sold in his native app (inventory_items), then tell him.
  // His app's own sync then fills the Sold for / Profit cells on the sales sheet.
  let sentSold = 0;
  const stockUrl = Deno.env.get('APP_SYNC_URL'), stockKey = Deno.env.get('APP_SYNC_KEY');
  if (stockUrl && stockKey) {
    const { data: soldSales } = await db.from('partner_meetups').select('*').eq('kind', 'sell').eq('status', 'bought').not('stock_item_id', 'is', null).is('stock_synced_at', null).gt('starts_at', new Date(now - 14 * 86400000).toISOString());
    for (const m of soldSales ?? []) {
      if (!forOwner(m.partner_id)) continue;
      const hdr = { apikey: stockKey, Authorization: `Bearer ${stockKey}`, 'Content-Type': 'application/json', 'x-c4p-key': Deno.env.get('APP_SYNC_SECRET') ?? '' };
      const res = await fetch(`${stockUrl}/inventory_items?id=eq.${encodeURIComponent(m.stock_item_id)}&status=eq.in_stock`, { method: 'PATCH', headers: { ...hdr, Prefer: 'return=representation' }, body: JSON.stringify({ status: 'sold', sold_price_cents: m.quoted_max_cents, sold_platform: 'facebook', sold_buyer: m.seller_name, sold_paid: true, sold_at: new Date().toISOString() }) });
      if (!res.ok) { console.error('stock sale sync failed', m.id, res.status); continue; } // try again next minute
      const rows = await res.json();
      const found = Array.isArray(rows) && rows.length > 0;
      await db.from('partner_meetups').update({ stock_synced_at: new Date().toISOString(), stock_note: found ? null : 'That phone was not in stock in your app (already sold or removed). Check it.' }).eq('id', m.id);
      sentSold += await sendOwners({ title: found ? 'Recorded in your app' : 'Couldn’t record the sale in your app', body: found ? `${m.model} sold to ${m.seller_name} for $${Math.round(m.quoted_max_cents / 100)}.` : `${m.model} sold to ${m.seller_name}: that phone was not in stock in your app. Please check it.`, url: link(m, true), tag: 'sold-' + m.id });
    }
  }
  // 2h. the other direction: what he logs in his native app ticks itself off in HQ, so he never enters a thing twice.
  let ticked = 0;
  if (stockUrl && stockKey) {
    const read = async (query: string) => {
      const res = await fetch(`${stockUrl}/inventory_items?select=id,phone_model,storage_gb,purchase_cost_cents,sold_price_cents,status,source,notes,seller_name,created_at&${query}`, { headers: { apikey: stockKey, Authorization: `Bearer ${stockKey}`, 'x-c4p-key': Deno.env.get('APP_SYNC_SECRET') ?? '' } });
      return res.ok ? await res.json() : [];
    };
    const since = new Date(now - 14 * 86400000).toISOString();
    const { data: open } = await db.from('partner_meetups').select('*').eq('status', 'booked').gt('starts_at', since);
    const mine = (open ?? []).filter((m: { partner_id: string }) => forOwner(m.partner_id));
    const buys = mine.filter((m: { kind: string; starts_at: string }) => m.kind !== 'sell' && Date.parse(m.starts_at) < now);
    const sales = mine.filter((m: { kind: string; stock_item_id: string | null }) => m.kind === 'sell' && m.stock_item_id);
    const { data: waiting } = await db.from('deals').select('listing_id,model,storage_gb,asking,found_at,status,bought_item').in('status', ['messaged', 'replied', 'booked']).gt('found_at', new Date(now - 10 * 86400000).toISOString());
    const recent = buys.length || (waiting ?? []).length ? await read(`created_at=gte.${since}&limit=1000`) : [];
    if (buys.length && recent.length) {
      const { data: had } = await db.from('partner_meetups').select('stock_item_id').not('stock_item_id', 'is', null).gt('starts_at', new Date(now - 60 * 86400000).toISOString());
      for (const hit of matchMeetups(buys, recent, (had ?? []).map((h: { stock_item_id: string }) => h.stock_item_id), now)) {
        const { error } = await db.from('partner_meetups').update({ status: 'bought', stock_item_id: hit.item }).eq('id', hit.meetup).eq('status', 'booked');
        if (!error) ticked++;
      }
    }
    if ((waiting ?? []).length && recent.length) {
      const { data: had } = await db.from('deals').select('bought_item').not('bought_item', 'is', null);
      for (const hit of matchDeals(waiting ?? [], recent, (had ?? []).map((h: { bought_item: string }) => h.bought_item))) {
        const { error } = await db.from('deals').update({ status: 'bought', bought_at: hit.at, status_at: hit.at, bought_item: hit.item }).eq('listing_id', hit.listing);
        if (!error) ticked++;
      }
    }
    if (sales.length) {
      const rows = await read(`id=in.(${sales.map((m: { stock_item_id: string }) => encodeURIComponent(m.stock_item_id)).join(',')})`);
      for (const hit of matchSales(sales, rows)) {
        const { error } = await db.from('partner_meetups').update({ status: 'bought', quoted_min_cents: hit.cents, quoted_max_cents: hit.cents, stock_synced_at: new Date().toISOString() }).eq('id', hit.meetup).eq('status', 'booked');
        if (!error) ticked++;
      }
    }
  }
  // 3b. damaged phones Ethan now has in hand -> copy into his Cash4Phones app inventory (it imports new in-stock rows by itself).
  // Nothing is sent before "received", so phones that are bought but not in his hand never reach the app or the Eric list.
  let toInventory = 0;
  const syncUrl = Deno.env.get('APP_SYNC_URL'), syncKey = Deno.env.get('APP_SYNC_KEY');
  if (syncUrl && syncKey) {
    const { data: got } = await db.from('partner_phones').select('*').eq('type', 'damaged').eq('status', 'received').order('bought_at', { ascending: false }).limit(200);
    const { data: done } = await db.from('partner_phone_pushes').select('phone_id');
    const already = new Set((done ?? []).map((d: { phone_id: string }) => d.phone_id));
    const todo = (got ?? []).filter((x: { id: string }) => !already.has(x.id));
    if (todo.length) {
      const { data: os } = await db.from('owner_settings').select('key,value');
      const S: Record<string, number> = {}; for (const r of os ?? []) S[r.key] = parseInt(r.value, 10) || 0;
      for (const ph of todo) {
        // which damaged phone this was in its Brisbane month (the fee steps up after N)
        const d = new Date(new Date(ph.bought_at).getTime() + 10 * 3600000), monthStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 10 * 3600000).toISOString();
        const { count } = await db.from('partner_phones').select('id', { count: 'exact', head: true }).eq('partner_id', ph.partner_id).eq('type', 'damaged').gte('bought_at', monthStart).lte('bought_at', ph.bought_at);
        let fee = S.damaged_bonus_after && S.damaged_bonus_cents && (count ?? 0) > S.damaged_bonus_after ? S.damaged_bonus_cents : (S.damaged_flat_cents || 0);
        // collected from the seller's place: that booking's own pickup fee replaces the flat one, as on the statement
        if (ph.meetup_id) {
          const { data: mu } = await db.from('partner_meetups').select('pickup,pickup_fee_cents').eq('id', ph.meetup_id).maybeSingle();
          if (mu?.pickup && mu.pickup_fee_cents != null) fee = mu.pickup_fee_cents;
        }
        const from = String(who(ph.partner_id)?.name ?? 'Partner').split(' ')[0];
        const row = {
          id: ph.id, phone_model: ph.model, storage_gb: ph.storage_gb, colour: ph.colour,
          battery_health_percent: ph.battery_pct && ph.battery_pct > 1 ? ph.battery_pct : null,
          issues: (ph.issues ?? []).join(', '), purchase_cost_cents: ph.price_paid_cents + fee, purchased_at: ph.bought_at,
          notes: `From ${from}: paid $${ph.price_paid_cents / 100} + $${fee / 100} fee`, status: 'in_stock',
        };
        const res = await fetch(`${syncUrl}/inventory_items`, { method: 'POST', headers: { apikey: syncKey, Authorization: `Bearer ${syncKey}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal', 'x-c4p-key': Deno.env.get('APP_SYNC_SECRET') ?? '' }, body: JSON.stringify(row) });
        if (res.ok) { await db.from('partner_phone_pushes').insert({ phone_id: ph.id }); toInventory++; }
        else console.error('inventory push failed', res.status, (await res.text()).slice(0, 200));
      }
    }
  }
  // 2e. Ethan's own reminders (owner_reminders): due ones go to his phone, once
  let reminders = 0;
  const { data: due } = await db.from('owner_reminders').select('*').is('sent_at', null).lte('remind_at', new Date(now).toISOString()).limit(20);
  for (const r of due ?? []) {
    if (r.to_partner) {
      // A one-off note to a partner: AT MOST ONCE. It is ticked off first; only the run that ticked it may send, and only to
      // their newest phone sign-up, so an old sign-up can't make it arrive twice. Over a day late = not sent.
      const { data: claimed, error } = await db.from('owner_reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.id).is('sent_at', null).select('id');
      if (error || !claimed?.length || now - new Date(r.remind_at).getTime() > 86400000) continue;
      const { data: theirs } = await db.from('push_subscriptions').select('*').eq('user_id', r.to_partner).order('created_at', { ascending: false });
      // console alerts go to Cash for Consoles, everything else to their other app (falls back to whatever they have)
      const wants = /consoles\.html/.test(String(r.url ?? ''));
      const fits = (theirs ?? []).filter((x: { app?: string }) => (x.app === 'consoles') === wants);
      const newest = (fits.length ? fits : theirs ?? []).slice(0, 1);
      for (const s of newest ?? []) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: r.title, body: r.body, url: r.url || './', tag: 'rem-' + r.id })); reminders++; }
        catch (e) { console.error('partner reminder failed', r.id, (e as { statusCode?: number }).statusCode); }
      }
      continue;
    }
    const n = await sendOwners({ title: r.title, body: r.body, url: r.url || './', tag: 'rem-' + r.id });
    // only ticked off once it actually reached a phone; given up on after a day so it can't hang around
    if (n || now - new Date(r.remind_at).getTime() > 86400000) { await db.from('owner_reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.id); reminders += n; }
  }
  // 2f. Broken-phone chase list: once a day from 9am Brisbane, the sellers Ethan opened or messaged in the last 3 days who have no outcome yet (nothing marked bought, skipped or gone)
  const bris = new Date(now + 10 * 3600000), brisDay = bris.toISOString().slice(0, 10), brisHour = bris.getUTCHours();
  if (brisHour >= 9 && brisHour < 20) {
    const { data: lastChase } = await db.from('owner_settings').select('value').eq('key', 'chase_digest_day').maybeSingle();
    if (!lastChase || lastChase.value !== brisDay) {
      await db.from('owner_settings').upsert({ key: 'chase_digest_day', value: brisDay }, { onConflict: 'key' }); // ticked off first so it can only go once
      const { data: open } = await db.from('deals').select('seller_name,model,storage_gb,status,opened_at').or('status.in.(messaged,replied,booked),and(status.eq.new,opened_at.not.is.null)').is('availability', null).gte('found_at', new Date(now - 3 * 86400000).toISOString()).order('found_at', { ascending: false }).limit(20);
      if (open && open.length) {
        const names = open.slice(0, 4).map((d: { seller_name: string | null; model: string | null }) => `${(d.seller_name ?? 'Seller').split(' ')[0]} (${(d.model ?? 'iPhone').replace('iPhone ', '')})`).join(', ');
        await sendOwners({ title: `Chase ${open.length} seller${open.length > 1 ? 's' : ''}`, body: names + (open.length > 4 ? ` and ${open.length - 4} more` : '') + '. Tap to see who to message again.', url: './hq.html?go=deals&f=chase', tag: 'chase-' + brisDay });
      }
    }
  }
  // 2g. Held broken-phone buzzes: once 2 minutes have passed since the last buzz, everything held during a burst goes out as ONE summary
  const { count: recentDealBuzz } = await db.from('deals').select('listing_id', { count: 'exact', head: true }).gte('buzzed_at', new Date(now - 110000).toISOString());
  if (!recentDealBuzz) {
    const { data: held } = await db.from('deals').select('listing_id,city,model,storage_gb,asking,eric_price,suggested_offer,hot,status,availability').eq('buzz_pending', true).order('found_at', { ascending: false }).limit(30);
    if (held && held.length) {
      const stamp = new Date().toISOString();
      await db.from('deals').update({ buzz_pending: false, buzzed_at: stamp }).in('listing_id', held.map((d: { listing_id: string }) => d.listing_id));
      const live = held.filter((d: { status: string; availability: string | null }) => d.status === 'new' && !d.availability).sort((a: { hot: boolean }, b: { hot: boolean }) => Number(b.hot) - Number(a.hot));
      const { data: dmute } = await db.from('owner_settings').select('value').eq('key', 'deals_alerts').maybeSingle();
      if (live.length && !(dmute && dmute.value === 'off')) {
        const m = (n: number | null) => (n == null ? '?' : '$' + Math.round(n));
        const line = (d: { hot: boolean; model: string | null; storage_gb: number | null; asking: number | null; eric_price: number | null; suggested_offer: number | null }) => `${d.hot ? '🔥 ' : ''}${(d.model ?? 'iPhone').replace('iPhone ', '')}${d.storage_gb ? ' ' + d.storage_gb : ''} ${m(d.asking)}${d.eric_price != null ? ', Eric ~' + m(d.eric_price) : ''}${d.suggested_offer != null ? ', offer ' + m(d.suggested_offer) : ''}`;
        const one = live.length === 1 ? live[0] : null;
        await sendOwners(one
          ? { title: `${one.hot ? '🔥' : '🔧'} ${(one.city ?? '').toUpperCase()} · ${(one.model ?? 'iPhone')}${one.storage_gb ? ' ' + one.storage_gb + 'GB' : ''} · ${m(one.asking)}`, body: line(one), url: './hq.html?go=deals&l=' + encodeURIComponent(one.listing_id), tag: 'deal-' + one.listing_id }
          : { title: `${live.length} more broken phones`, body: live.slice(0, 3).map(line).join(' · ') + (live.length > 3 ? ` · +${live.length - 3} more` : ''), url: './hq.html?go=deals', tag: 'deals-batch-' + Math.floor(now / 60000) });
      }
    }
  }
  // 2h. End-of-day line at 8pm Brisbane: how today's broken-phone alerts went
  if (brisHour >= 20 && brisHour < 22) {
    const { data: lastSum } = await db.from('owner_settings').select('value').eq('key', 'daily_summary_day').maybeSingle();
    if (!lastSum || lastSum.value !== brisDay) {
      await db.from('owner_settings').upsert({ key: 'daily_summary_day', value: brisDay }, { onConflict: 'key' });
      const dayStart = new Date(Date.UTC(bris.getUTCFullYear(), bris.getUTCMonth(), bris.getUTCDate()) - 10 * 3600000).toISOString();
      const cnt = async (col: string) => (await db.from('deals').select('listing_id', { count: 'exact', head: true }).gte(col, dayStart)).count ?? 0;
      const [alerts, opened, messaged, bought] = [await cnt('buzzed_at'), await cnt('opened_at'), await cnt('messaged_at'), await cnt('bought_at')];
      if (alerts) await sendOwners({ title: 'Broken phones today', body: `${alerts} alerts · opened ${opened} · messaged ${messaged} · bought ${bought}`, url: './hq.html?go=deals&f=chase', tag: 'daysum-' + brisDay });
    }
  }
  // 3. shipping: Ethan sent the label -> tell Declan; Declan posted it -> tell Ethan
  let ship = 0;
  const count = async (batchId: string) => (await db.from('partner_phones').select('id', { count: 'exact', head: true }).eq('batch_id', batchId)).count ?? 0;
  // (Label requests no longer send Ethan an app alert: Declan texts him from the app instead.)
  const { data: labelled } = await db.from('partner_batches').select('*').not('label_sent_at', 'is', null).is('notified_label_at', null);
  for (const b of labelled ?? []) {
    ship += await send(b.partner_id, { title: 'Your label is ready', body: 'Print it, pack the box and post it, then tap “I’ve sent the parcel”.', url: './?go=ship', tag: 'label-' + b.id });
    await db.from('partner_batches').update({ notified_label_at: new Date().toISOString() }).eq('id', b.id);
  }
  // What Ethan should pay now for a posted parcel. null if it can't be worked out, or the partner is funded with Ethan's cash.
  async function halfDue(b: any): Promise<number | null> {
    const { data: pt } = await db.from('partners').select('funded, pay_on_arrival').eq('id', b.partner_id).maybeSingle();
    if (!pt || pt.funded) return null;
    const { data: rawPhones } = await db.from('partner_phones').select('*').eq('partner_id', b.partner_id);
    const { data: pickups } = await db.from('partner_meetups').select('id,pickup_fee_cents').eq('partner_id', b.partner_id).eq('pickup', true);
    const pickupFee: Record<string, number> = {};
    for (const m of pickups ?? []) if (m.pickup_fee_cents != null) pickupFee[m.id] = m.pickup_fee_cents;
    const phones = (rawPhones ?? []).map((p: any) => (p.meetup_id && pickupFee[p.meetup_id] != null ? { ...p, pickup_fee_cents: pickupFee[p.meetup_id] } : p));
    const ids = (phones ?? []).map((p: any) => p.id);
    const { data: batches } = await db.from('partner_batches').select('*').eq('partner_id', b.partner_id);
    const [pay, val, ff, bands, os, done] = await Promise.all([
      db.from('batch_payments').select('*').in('batch_id', (batches ?? []).map((x: any) => x.id)),
      db.from('phone_valuations').select('*').in('phone_id', ids),
      db.from('expected_prices').select('*'),
      db.from('commission_bands').select('*'),
      db.from('owner_settings').select('*'),
      db.from('mint_settled').select('*').in('phone_id', ids),
    ]);
    if (pay.error || val.error || ff.error || bands.error || os.error || done.error) return null;
    const s: Record<string, string> = {};
    (os.data ?? []).forEach((x: any) => { s[x.key] = x.value; });
    const st = Statement.statement(Statement.currentPeriodIndex(Date.now()), {
      payOnArrival: !!pt.pay_on_arrival, phones, batches, payments: pay.data, ff: ff.data, deds: [], bands: bands.data,
      valuations: Object.fromEntries((val.data ?? []).map((v: any) => [v.phone_id, v])),
      settled: Object.fromEntries((done.data ?? []).map((v: any) => [v.phone_id, v])),
      settings: { flat_cents: +s.damaged_flat_cents || 0, pct: +s.damaged_pct || 0, bonus_after: +s.damaged_bonus_after || 0, bonus_cents: +s.damaged_bonus_cents || 0 },
    });
    const x = st.posted.find((p: any) => p.batch.id === b.id);
    return x && !st.missing ? x.due : null;
  }
  const { data: posted } = await db.from('partner_batches').select('*').not('posted_at', 'is', null).is('notified_posted_at', null);
  for (const b of posted ?? []) {
    const due = await halfDue(b).catch(() => null);
    const partner = who(b.partner_id)?.name ?? 'Partner';
    const n = await count(b.id);
    if (due) ship += await sendOwners({ title: `${partner} sent the parcel: pay $${(due / 100).toLocaleString('en-AU')} now`, body: `${n} phones. That's the first half. Tap to see it and email ${partner.split(' ')[0]}.`, url: `./?go=statement&p=${b.partner_id}`, tag: 'posted-' + b.id });
    else ship += await sendOwners({ title: partner + ' sent the parcel', body: `${n} phones · tracking ${b.tracking_number ?? ''}`, url: './?go=ship', tag: 'posted-' + b.id });
    await db.from('partner_batches').update({ notified_posted_at: new Date().toISOString() }).eq('id', b.id);
  }
  // 4. a partner ticked off every step of the "Start here" checklist -> tell Ethan (once; again only if they un-tick and finish again)
  let checklist = 0;
  const { count: stepCount } = await db.from('onboarding_items').select('id', { count: 'exact', head: true });
  if (stepCount) {
    const { data: ppl } = await db.from('partners').select('id,name,checklist_done_notified_at').eq('role', 'partner');
    for (const p of ppl ?? []) {
      const { count: done } = await db.from('onboarding_progress').select('item_id', { count: 'exact', head: true }).eq('partner_id', p.id);
      if ((done ?? 0) >= stepCount && !p.checklist_done_notified_at) {
        checklist += await sendOwners({ title: p.name + ' finished the checklist', body: 'All ' + stepCount + ' steps are ticked. Open the app to sign them off.', url: './?go=meetups', tag: 'checklist-' + p.id });
        await db.from('partners').update({ checklist_done_notified_at: new Date().toISOString() }).eq('id', p.id);
      } else if ((done ?? 0) < stepCount && p.checklist_done_notified_at) {
        await db.from('partners').update({ checklist_done_notified_at: null }).eq('id', p.id);
      }
    }
  }
  // 6. a quote is a day old and still waiting: tell the VA to send the one follow-up
  let followUps = 0;
  const { data: dueLeads } = await db.from('va_leads').select('*').eq('status', 'quoted').is('alerted_at', null).lte('follow_up_due_at', new Date(now).toISOString());
  for (const l of dueLeads ?? []) {
    followUps += await sendVAs({ title: 'Follow up: ' + l.label, body: `${l.model ?? 'iPhone'}${l.quote_text ? ' quoted ' + l.quote_text : ''}. Tap to copy the message.`, url: './?go=followups', tag: 'fu-' + l.id });
    await db.from('va_leads').update({ alerted_at: new Date().toISOString() }).eq('id', l.id);
  }
  let availPings = 0, asked = 0;
  // 7. availability: the partner said when they're free -> tell Ethan (so he knows when to send leads)
  const hm = (min: number) => { const h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am', h12 = h % 12 === 0 ? 12 : h % 12; return h12 + ':' + String(m).padStart(2, '0') + ' ' + ap; };
  const dayLabel = (day: string, tz: string) => { const today = new Date().toLocaleDateString('en-CA', { timeZone: tz }); return day === today ? 'today' : new Date(day + 'T12:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }); };
  const { data: avs } = await db.from('partner_availability').select('*').is('notified_at', null).gte('set_at', new Date(now - 86400000).toISOString()).lt('set_at', new Date(now - 90000).toISOString()).order('day'); // wait 90s after the last edit so one change = one alert
  const byPartner = new Map<string, Array<{ partner_id: string; day: string; available: boolean; start_min: number | null; end_min: number | null; extra?: number[][] | null }>>();
  for (const a of avs ?? []) { const l = byPartner.get(a.partner_id) ?? []; l.push(a); byPartner.set(a.partner_id, l); }
  const wt = (a: { start_min: number | null; end_min: number | null; extra?: number[][] | null }) => [[a.start_min ?? 0, a.end_min ?? 0], ...(a.extra ?? [])].map((w) => `${hm(w[0])} to ${hm(w[1])}`).join(' and ');
  for (const [pid, list] of byPartner) {
    const w = who(pid), tz = w?.timezone ?? 'Australia/Brisbane', name = w?.name ?? 'Partner';
    const yes = list.filter((a) => a.available), no = list.filter((a) => !a.available);
    let title: string, body: string;
    if (list.length === 1) {
      const a = list[0], day = dayLabel(a.day, tz);
      title = a.available ? `${name} is free ${day}` : `${name} is not available ${day}`;
      body = a.available ? `${wt(a)}. Good time to send leads.` : 'No leads for them that day.';
    } else {
      title = `${name} set ${list.length} days`;
      body = (yes.length ? `Free ${yes.length} of them (${wt(yes[0])} on ${dayLabel(yes[0].day, tz)}). ` : '') + (no.length ? `Not available on ${no.length}. ` : '') + 'Open the app to see each day.';
    }
    availPings += await sendOwners({ title, body, url: './?go=meetups', tag: 'avail-' + pid + list[0].day });
    if (w?.va_can_book) availPings += await sendVAs({ title, body, url: './?go=meetups', tag: 'vaavail-' + pid + list[0].day });
    for (const a of list) await db.from('partner_availability').update({ notified_at: new Date().toISOString() }).eq('partner_id', pid).eq('day', a.day);
  }
  for (const p of (people ?? []) as Person[]) {
    if (p.role !== 'partner') continue;
    if (p.default_avail_changed_at && (!p.default_avail_notified_at || p.default_avail_changed_at > p.default_avail_notified_at)) {
      availPings += await sendOwners({ title: p.default_avail_enabled ? `${p.name} is free every day` : `${p.name} turned off “same time every day”`, body: p.default_avail_enabled ? `${hm(p.default_avail_start_min ?? 0)} to ${hm(p.default_avail_end_min ?? 0)}. Good time to send leads.` : 'They will set their times day by day.', url: './?go=meetups', tag: 'avail-default-' + p.id });
      await db.from('partners').update({ default_avail_notified_at: new Date().toISOString() }).eq('id', p.id);
    }
    // 8. each morning (from 8am their time) ask the partner for today's times, unless they use "same time every day"
    const tz = p.timezone ?? 'Australia/Brisbane', today = new Date().toLocaleDateString('en-CA', { timeZone: tz }), hour = parseInt(new Date().toLocaleString('en-AU', { timeZone: tz, hour: 'numeric', hour12: false }), 10) % 24;
    if (hour >= 8 && hour < 13 && p.avail_asked_on !== today && !(p.avail_prompts_from && today < p.avail_prompts_from)) {
      if (!p.default_avail_enabled) {
        const { count: has } = await db.from('partner_availability').select('day', { count: 'exact', head: true }).eq('partner_id', p.id).eq('day', today);
        if (!has) asked += await send(p.id, { title: 'What time are you free today?', body: 'Tap to tell Ethan when you can do meetups.', url: './?go=avail', tag: 'ask-avail-' + today });
      }
      await db.from('partners').update({ avail_asked_on: today }).eq('id', p.id);
    }
  }
  return Response.json({ newBookings: sentNew, oneHour: sentSoon, morning: sentMorning, dayBefore: sentEve, toInventory, reminders, ticked, changed: sentChanged, reschedule: sentResched, outcomeReminders: sentOutcome, outcomeReminders2: sentOutcome2, soldSynced: sentSold, noShowAlerts: sentNoShow, outcomeChase: sentChase, followUps, shipping: ship, checklist, availPings, asked });
});
