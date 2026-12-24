// iPhone deals from the Pi scraper -> HQ. POST {action:"ingest", ...deal} with header x-deals-key.
// Stores the deal (once per listing_id), buzzes Ethan's phone for EVERY broken phone in Brisbane and Townsville (DealsRule.isBuzz); the worth-a-message ones (DealsRule.isHot) get a fire, and re-buzzes if the seller drops the price.
// Every other kind (deal / near / check / review) and every junk broken listing is stored silently.
// Deploy with: supabase functions deploy deals --remote=udkbhgzmmnrwmadqakia --no-verify-jwt --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { DealsRule } from './rule-lib.ts';
import { driveFromHome } from './drive.ts';

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const same = (a: string, b: string) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// Brisbane suburb from the listing text when the scraper didn't send one: "Pickup from Moorooka", "Pick up Manly West 4179". Only after a pickup-style word, and only a suburb we already have a drive time for. Marked with "~" (a guess).
let SUB_NAMES: { at: number; names: Map<string, string> } | null = null;
async function suburbNames(db: any): Promise<Map<string, string>> {
  if (SUB_NAMES && Date.now() - SUB_NAMES.at < 3600000) return SUB_NAMES.names;
  const { data } = await db.from('suburb_cache').select('name').not('drive_km', 'is', null).not('name', 'like', 'tsv:%').limit(3000);
  const names = new Map<string, string>();
  for (const x of (data ?? []) as { name: string }[]) { const n = String(x.name).toLowerCase(); names.set(n, n); names.set(n.replace(/\s+/g, ''), n); } // "north lakes" is also found when written "northlakes"
  SUB_NAMES = { at: Date.now(), names };
  return names;
}
function guessSuburb(text: string, names: Map<string, string>): string | null {
  const re = /\b(?:pick ?-?up|collect(?:ion)?|located|location|based|lives? in|near|suburb)\b\W{0,3}(?:from |in |at |is |the )?([A-Za-z][A-Za-z'-]*(?: [A-Za-z][A-Za-z'-]*){0,2})/gi;
  for (const m of text.matchAll(re)) {
    const words = m[1].toLowerCase().split(' ');
    for (let n = Math.min(3, words.length); n >= 1; n--) {
      const cand = words.slice(0, n).join(' ');
      const hit = names.get(cand) ?? names.get(cand.replace(/\s+/g, ''));
      if (hit) return hit.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  return null;
}
const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !isFinite(n) ? null : n; };
const str = (v: unknown, n: number) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, n));
const money = (n: number | null) => (n == null ? '?' : '$' + Math.round(n).toLocaleString('en-AU'));
const KINDS = ['deal', 'damaged', 'review', 'near', 'check'];
const EMOJI: Record<string, string> = { deal: '🔥', damaged: '🔧', review: '⚠️', near: '💰', check: '❓' };

// Sends the buzz for one deal. event: new | drop | back (a pending listing is available again).
async function buzz(db: any, row: any, event: 'new' | 'drop' | 'back', prevAsking: number | null) {
  const id = row.listing_id, faults: string[] = Array.isArray(row.faults) ? row.faults : [];
  // muted? (Ethan can switch alerts off in the Deals screen; deals still arrive silently)
  const { data: mute } = await db.from('owner_settings').select('value').eq('key', 'deals_alerts').maybeSingle();
  if (mute && mute.value === 'off') return { pushed: 0, muted: true };
  const { data: owners } = await db.from('partners').select('id').eq('role', 'owner');
  const ids = (owners ?? []).map((o: { id: string }) => o.id);
  const { data: subs } = ids.length ? await db.from('push_subscriptions').select('*').in('user_id', ids) : { data: [] };
  let pushed = 0; const codes: string[] = [];
  // 19 Dec: once the Deals app is installed (its phone registers app = 'deals'), deal alerts go ONLY there; until then they keep going to HQ.
  const dealsSubs = (subs ?? []).filter((s: { app?: string }) => s.app === 'deals');
  const targets = dealsSubs.length ? dealsSubs : (subs ?? []);
  if (targets.length) {
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
    const name = [row.model ?? row.title ?? 'iPhone', row.storage_gb ? row.storage_gb + 'GB' : null].filter(Boolean).join(' ');
    const bits: (string | null)[] = [];
    if (event === 'back') bits.push('Available again');
    if (event === 'drop') bits.push(`Price dropped ${money(prevAsking)} → ${money(row.asking)}`);
    bits.push(row.eric_price != null ? `Eric ~${money(row.eric_price)}` : row.ben_price != null ? `Ben ~${money(row.ben_price)}` : null);
    const offer = DealsRule.offerOf(row); if (offer != null) bits.push(`offer ${money(offer)}`);
    // what is left if the seller says yes (Eric's price minus the offer, minus Declan's fee in Townsville): the one number that says whether to open it
    const val = DealsRule.value(row);
    if (DealsRule.isBroken(row) && val != null && offer != null) { const left = val - offer - (DealsRule.isTownsville(row) ? DealsRule.pickupFee(row) : 0); bits.push(`you make ~${money(left)}`); }
    if (row.suburb) bits.push(row.drive_km != null ? `${String(row.suburb).replace(/^~/, '')} ${Math.round(row.drive_km)} km, ${row.drive_min} min` : String(row.suburb));
    if (DealsRule.isMint(row)) bits.push(`${DealsRule.isConsole(row) ? 'console, walk away' : 'mint, max buy'} ${money(row.max_buy)}`);
    // Townsville buzzes for every phone (24 Dec): say plainly when the ask is over the max buy, so it isn't read as a bargain
    else if (!DealsRule.isBroken(row) && row.max_buy != null && row.asking != null && Number(row.asking) > Number(row.max_buy)) bits.push(`over your max buy ${money(row.max_buy)}`);
    if (faults.length) bits.push(faults.slice(0, 3).join(', '));
    // when the listing went up and when this buzz left the server, so a late buzz on the phone can be told apart from a late listing
    bits.push((row.listed_text ? String(row.listed_text).replace(/^Listed /i, 'listed ') + ' · ' : '') + 'sent ' + new Date().toLocaleTimeString('en-AU', { timeZone: 'Australia/Brisbane', hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', ''));
    // icon badge on the Deals app = alerts sent in the last day that you have not opened yet
    let badge = 0;
    try { const { count } = await db.from('deals').select('listing_id', { count: 'exact', head: true }).eq('status', 'new').is('opened_at', null).is('availability', null).not('buzzed_at', 'is', null).gte('buzzed_at', new Date(Date.now() - 86400000).toISOString()); badge = (count ?? 0) + 1; } catch { badge = 1; }
    const tag = 'deal-' + id + (event === 'drop' ? '-drop' : event === 'back' ? '-back' : '');
    const mk = (url: string) => JSON.stringify({
      title: `${event === 'back' ? '🔄' : DealsRule.isMint(row) ? (DealsRule.isConsole(row) ? '🎮' : '💎') : DealsRule.isBroken(row) ? '🔧' : '📱'} ${(row.city ?? '').toUpperCase()} · ${name}${row.asking != null ? ' · ' + money(row.asking) : ''}`.replace('  ', ' '),
      body: bits.filter(Boolean).join(' · ') || (DealsRule.isMint(row) ? (DealsRule.isConsole(row) ? 'Console' : 'Mint phone') : DealsRule.isBroken(row) ? 'Broken phone' : 'Phone'),
      url, tag, badge,
    });
    const hqUrl = './hq.html?go=deals&l=' + encodeURIComponent(id), dealsUrl = './deals.html?l=' + encodeURIComponent(id);
    const payloads = { hq: mk(hqUrl), deals: mk(dealsUrl) };
    for (const s of targets) {
      const payload = s.app === 'deals' ? payloads.deals : payloads.hq;
      // urgency 'high' = delivered straight away even when the phone is saving power (the default can be held back); a deal that is 15 minutes late is not worth buzzing about
      // one quick retry for a network hiccup (a dead subscription, 404/410, is cleaned up straight away)
      for (let attempt = 0; attempt < 2; attempt++) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { urgency: 'high', TTL: 900 }); pushed++; break; }
        catch (e) {
          const c = (e as { statusCode?: number }).statusCode; codes.push(String(c ?? 'err'));
          if (c === 404 || c === 410) { await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); break; }
          if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
        }
      }
    }
  }
  try { await db.from('push_log').insert({ source: 'deals', ref: id, subs: subs?.length ?? 0, sent: pushed, codes: codes.join(',') || null }); } catch { /* logging must never stop a buzz */ }
  return { pushed, muted: false, subs: subs?.length ?? 0 };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!same(req.headers.get('x-deals-key') ?? '', Deno.env.get('DEALS_WRITE_KEY') ?? '')) return json({ error: 'not allowed' }, 401);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const AV = ['pending', 'sold', 'gone', 'available'];
  if (b.action === 'availability') {
    // the scraper saw the listing again: pending, sold, gone (removed) or available. Sold and gone listings drop out of the lists; a pending one that comes back buzzes again.
    const lid = str(b.listing_id, 120), av = String(b.availability ?? '');
    if (!lid || !AV.includes(av)) return json({ error: 'listing_id and availability (pending, sold, gone, available) are required' }, 400);
    const db2 = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: cur } = await db2.from('deals').select('*').eq('listing_id', lid).maybeSingle();
    if (!cur) return json({ ok: true, known: false });
    if (cur.availability === av) return json({ ok: true, same: true });
    const patch: Record<string, unknown> = { availability: av === 'available' ? null : av, availability_at: new Date().toISOString() };
    if ((av === 'sold' || av === 'gone') && cur.status === 'new') { patch.status = 'gone'; patch.status_at = new Date().toISOString(); }
    await db2.from('deals').update(patch).eq('listing_id', lid);
    let pushed = 0;
    if (av === 'available' && (cur.availability === 'pending') && cur.status === 'new' && DealsRule.isBuzz(cur)) pushed = (await buzz(db2, cur, 'back', null)).pushed;
    return json({ ok: true, availability: av, pushed });
  }
  if (b.action === 'open_listings') {
    // for the scraper's availability rechecks: listings Ethan has not handled yet (status new) from the last N hours, and every pending one
    const hrs = Math.min(Math.max(Number(b.hours) || 3, 1), 72);
    const db4 = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const since = new Date(Date.now() - hrs * 3600000).toISOString();
    const cols = 'listing_id,url,city,found_at,status,availability,asking,hot';
    const q = b.hot_only
      ? db4.from('deals').select(cols).eq('status', 'new').eq('hot', true).is('availability', null).gte('found_at', since)
      : db4.from('deals').select(cols).or(`and(status.eq.new,found_at.gte.${since}),availability.eq.pending`);
    const { data: rows } = await q.order('found_at', { ascending: false }).limit(300);
    return json({ ok: true, listings: rows ?? [] });
  }
  if (b.action === 'requote') {
    // the scraper re-priced a listing HQ already holds (new Eric table, better reading of the description): update the numbers and the opener, never buzz
    const lid = str(b.listing_id, 120); if (!lid) return json({ error: 'listing_id required' }, 400);
    const db3 = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: cur } = await db3.from('deals').select('*').eq('listing_id', lid).maybeSingle();
    if (!cur) return json({ ok: true, known: false });
    const patch: Record<string, unknown> = {};
    const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
    for (const k of ['eric_price', 'ben_price', 'suggested_offer', 'asking', 'storage_gb', 'max_buy', 'spread']) if (has(k)) patch[k] = num(b[k]);
    for (const [k, n] of [['message', 1200], ['note', 300], ['model', 80], ['description', 1500], ['listed_text', 120], ['title', 300]] as [string, number][]) if (has(k)) patch[k] = str(b[k], n);
    if (has('suburb')) { const sv = String(b.suburb ?? ''); patch.suburb = /^~?\s*(brisbane( city)?|townsville( city)?|queensland|qld|australia)\s*$/i.test(sv) ? null : str(sv, 60); if (!patch.suburb) { patch.drive_km = null; patch.drive_min = null; } }
    if (has('faults')) patch.faults = Array.isArray(b.faults) ? b.faults.map((f) => String(f).slice(0, 80)).slice(0, 12) : [];
    if (has('kind') && KINDS.includes(String(b.kind))) patch.kind = String(b.kind);
    if (has('suburb') && patch.suburb && ['brisbane', 'townsville'].includes(String(cur.city ?? '').toLowerCase())) { const dr = await driveFromHome(db3, String(patch.suburb), String(cur.city).toLowerCase()); if (dr) { patch.drive_km = dr.km; patch.drive_min = dr.min; } }
    patch.hot = DealsRule.isHot({ ...cur, ...patch }, undefined);
    const { error } = await db3.from('deals').update(patch).eq('listing_id', lid);
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, requoted: true });
  }
  if (b.action !== 'ingest') return json({ error: 'unknown action' }, 400);
  const id = str(b.listing_id, 120), url = String(b.url ?? '');
  if (!id || !/^https:\/\//.test(url)) return json({ error: 'listing_id and an https url are required' }, 400);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const faults = Array.isArray(b.faults) ? b.faults.map((f) => String(f).slice(0, 80)).slice(0, 12) : typeof b.faults === 'string' && b.faults ? [String(b.faults).slice(0, 200)] : [];
  const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'deal';
  const row = {
    listing_id: id, city: str(b.city, 60), kind, title: str(b.title, 300), model: str(b.model, 80),
    storage_gb: num(b.storage_gb), faults, asking: num(b.asking), max_buy: num(b.max_buy), spread: num(b.spread), fee: num(b.fee),
    eric_price: num(b.eric_price), ben_price: num(b.ben_price), note: str(b.note, 300), message: str(b.message, 1200), url,
    seller_name: str(b.seller_name, 80), image_url: /^https:\/\//.test(String(b.image_url ?? '')) ? String(b.image_url).slice(0, 1000) : null,
    suburb: /^~?\s*(brisbane( city)?|townsville( city)?|queensland|qld|australia)\s*$/i.test(String(b.suburb ?? '')) ? null : str(b.suburb, 60), suggested_offer: num(b.suggested_offer), description: str(b.description, 1500), listed_text: str(b.listed_text, 120), seller_url: /^https:\/\//.test(String(b.seller_url ?? '')) ? String(b.seller_url).slice(0, 500) : null,
    hot: false,
    availability: AV.includes(String(b.availability)) && b.availability !== 'available' ? String(b.availability) : null,
    found_at: b.found_at ? new Date(String(b.found_at)).toISOString() : new Date().toISOString(),
  };

  const { data: ratioRow } = await db.from('owner_settings').select('value').eq('key', 'deals_ratio').maybeSingle();
  const ratio = ratioRow && isFinite(Number(ratioRow.value)) && Number(ratioRow.value) > 0 ? Number(ratioRow.value) : undefined; // Ethan can loosen or tighten the 1.6x rule
  row.hot = DealsRule.isHot(row, ratio);

  // Phone shops are not who Ethan buys from (they hold firm on price). Only a seller Ethan blocked is stored silently and hidden. Shop wording or 3+ listings of 2+ models in a week only adds a "Maybe a phone shop" note to the card, and it still buzzes.
  let shopWhy: string | null = null;
  const { data: blk } = await db.from('owner_settings').select('value').eq('key', 'deals_blocked_sellers').maybeSingle();
  const blocked: string[] = (() => { try { return JSON.parse(blk?.value ?? '[]'); } catch { return []; } })();
  const nm = String(row.seller_name ?? '').trim().toLowerCase();
  let maybeShop: string | null = null; // only a hint on the card: wrongly hiding a real seller costs money, so guesses never hide anything
  if (nm && blocked.some((x) => String(x).trim().toLowerCase() === nm)) shopWhy = 'blocked seller';
  else if (/\bwarranty\b|\bBH\b|tax invoice|\bABN\b|\bshop\b|\bwe (sell|offer|buy)\b|\bour store\b/i.test(`${row.title ?? ''} ${row.description ?? ''}`)) maybeShop = 'shop wording (warranty / BH / invoice)';
  else if (nm) {
    const { data: mine } = await db.from('deals').select('model').eq('seller_name', row.seller_name).gte('found_at', new Date(Date.now() - 7 * 86400000).toISOString());
    const models = new Set([...(mine ?? []).map((x: { model: string | null }) => x.model ?? ''), row.model ?? '']);
    if ((mine ?? []).length + 1 >= 3 && models.size >= 2) maybeShop = 'sells many phones (3+ listings in a week)';
  }

  if (!row.suburb && String(row.city ?? '').toLowerCase() === 'brisbane') { const g = guessSuburb(`${row.title ?? ''} ${row.description ?? ''}`, await suburbNames(db)); if (g) row.suburb = '~' + g; }
  if (row.suburb && ['brisbane', 'townsville'].includes(String(row.city ?? '').toLowerCase())) { const dr = await driveFromHome(db, row.suburb, String(row.city).toLowerCase()); if (dr) { (row as Record<string, unknown>).drive_km = dr.km; (row as Record<string, unknown>).drive_min = dr.min; } }
  // a listing that says BOTH "warranty" and "tax invoice" / ABN / BH is a shop: it stays on the list with the note but never buzzes (one of those words alone still buzzes)
  const shopText = `${row.title ?? ''} ${row.description ?? ''}`, strongShop = /\bwarranty\b/i.test(shopText) && /tax invoice|\bABN\b|\bBH\b|\binvoice\b/i.test(shopText);
  if (strongShop) row.note = [row.note, 'Phone shop wording (warranty + invoice): no alert'].filter(Boolean).join(' | ');
  // details the seller wrote that the scraper's reader can miss (battery percentage, network lock): always show them on the card
  for (const hint of DealsRule.sellerHints(String(row.description ?? ''), String(row.note ?? ''))) row.note = [row.note, hint].filter(Boolean).join(' | ');
  if (maybeShop) row.note = [row.note, 'Maybe a phone shop: ' + maybeShop].filter(Boolean).join(' | ');
  const { data: existing } = await db.from('deals').select('listing_id,asking,status,availability').eq('listing_id', id).maybeSingle();
  let event: 'new' | 'drop' | 'back' | 'same' = 'new';
  if (!existing) {
    const { error } = await db.from('deals').insert(shopWhy ? ({ ...row, status: 'skipped', status_at: new Date().toISOString(), notes: 'Phone shop: ' + shopWhy } as Record<string, unknown>) : row);
    if (error) return json({ error: error.message }, 500);
  } else if (existing.availability && !row.availability) {
    // it was pending (or sold/removed) and the scraper is posting it again as available: put it back in the list and buzz
    event = 'back';
    const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && k !== 'found_at' && !(Array.isArray(v) && !v.length)));
    const { error } = await db.from('deals').update({ ...patch, availability: null, availability_at: new Date().toISOString(), status: existing.status === 'gone' || existing.status === 'skipped' ? 'new' : existing.status, status_at: null }).eq('listing_id', id);
    if (error) return json({ error: error.message }, 500);
  } else if (row.asking != null && existing.asking != null && row.asking < Number(existing.asking)) {
    event = 'drop';
    const patch = Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && k !== 'found_at' && !(Array.isArray(v) && !v.length))); // never blank out fields a later post leaves out
    const { error } = await db.from('deals').update({ ...patch, prior_asking: existing.asking, status: existing.status === 'gone' || existing.status === 'skipped' ? 'new' : existing.status, status_at: null }).eq('listing_id', id);
    if (error) return json({ error: error.message }, 500);
  } else return json({ ok: true, new: false });

  // every broken phone in Brisbane and Townsville buzzes (locked and junk excluded); other kinds are stored silently
  if (shopWhy || strongShop || row.availability || !DealsRule.isBuzz(row)) return json({ ok: true, new: event === 'new', price_drop: event === 'drop', pushed: 0, hot: false });
  // 17 Dec (Ethan): every alert buzzes the moment it lands, one buzz per listing. No burst holding: a delayed buzz costs him money.
  const r = await buzz(db, row, event, existing ? Number(existing.asking) : null);
  await db.from('deals').update({ buzzed_at: new Date().toISOString(), buzz_pending: false }).eq('listing_id', id);
  const pushed = r.pushed;
  if (!r.muted && pushed === 0) await db.from('deals').update({ buzz_failed: true }).eq('listing_id', id); // shows as a warning in the app
  if (r.muted) return json({ ok: true, new: event === 'new', pushed: 0, muted: true });
  // buzz_failed: a buzz was due but no phone got it (the Pi falls back to Pushover on this)
  return json({ ok: true, new: event === 'new', price_drop: event === 'drop', pushed, hot: true, buzz_failed: pushed === 0 });
});
