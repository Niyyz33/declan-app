// "PS5 for Marco": the scraper POSTs Sydney PS5 listings here (action "ingest", header x-ps5-key); Marco's page
// reads/hides listings and registers his phone for alerts (the page's secret token in the body). No accounts.
// Deploy with: supabase functions deploy ps5 --remote=udkbhgzmmnrwmadqakia --no-verify-jwt --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { messageFor, offerFor, wanted } from './rules.ts';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-ps5-key', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const same = (a: string, b: string) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !isFinite(n) ? null : n; };

// distance is from the Five Dock suburb centre. Only suburb names are sent to the map services.
const HOME = { lat: -33.8666, lng: 151.1290 };
const UA = { 'User-Agent': 'cash4phones-hq/1.0' };
const far = (p: { lat: number; lng: number }) => Math.hypot((p.lat - HOME.lat) * 111, (p.lng - HOME.lng) * 92);
// deno-lint-ignore no-explicit-any
async function distance(db: any, suburb: string | null): Promise<{ km: number; min: number } | null> {
  const name = String(suburb || '').split(',')[0].replace(/[^\p{L}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!name || name.length > 40 || name === 'sydney') return null;
  const key = 'syd:' + name;
  let p: { lat: number; lng: number } | null = null;
  const { data: hit } = await db.from('suburb_cache').select('lat,lng').eq('name', key).maybeSingle();
  if (hit) { if (hit.lat == null) return null; p = { lat: hit.lat, lng: hit.lng }; }
  else {
    let answered = false;
    try {
      const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&countryCode=AU&name=' + encodeURIComponent(name), { headers: UA, signal: AbortSignal.timeout(3500) });
      if (r.ok) { const j = await r.json(); answered = true; p = (j.results ?? []).filter((x: { admin1?: string }) => x.admin1 === 'New South Wales').map((x: { latitude: number; longitude: number }) => ({ lat: x.latitude, lng: x.longitude })).filter((q: { lat: number; lng: number }) => far(q) < 90).sort((a: { lat: number; lng: number }, b: { lat: number; lng: number }) => far(a) - far(b))[0] ?? null; }
    } catch { /* try the backup */ }
    if (!p) {
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=au&viewbox=150.5,-33.4,151.4,-34.2&bounded=1&q=' + encodeURIComponent(name + ', New South Wales'), { headers: UA, signal: AbortSignal.timeout(3500) });
        if (r.ok) { const j = await r.json(); answered = true; if (j[0]) p = { lat: Number(j[0].lat), lng: Number(j[0].lon) }; }
      } catch { /* no distance this time */ }
    }
    if (p || answered) await db.from('suburb_cache').upsert({ name: key, lat: p?.lat ?? null, lng: p?.lng ?? null }, { onConflict: 'name' });
  }
  if (!p) return null;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${HOME.lng},${HOME.lat};${p.lng},${p.lat}?overview=false`, { headers: UA, signal: AbortSignal.timeout(3500) });
    const rt = r.ok ? (await r.json())?.routes?.[0] : null;
    return rt ? { km: Math.round(rt.distance / 100) / 10, min: Math.max(1, Math.round(rt.duration / 60)) } : null;
  } catch { return null; }
}

// Facebook photo links stop working after a few days: keep a copy
// deno-lint-ignore no-explicit-any
async function keepPhoto(db: any, id: string, url: string): Promise<string | null> {
  if (!/^https:\/\/[a-z0-9.-]+\.fbcdn\.net\//i.test(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return url;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > 3_000_000) return url;
    const name = 'ps5-' + id.replace(/[^a-z0-9]/gi, '') + '.jpg';
    const { error } = await db.storage.from('console-photos').upload(name, bytes, { contentType: 'image/jpeg', upsert: true });
    return error ? url : db.storage.from('console-photos').getPublicUrl(name).data.publicUrl;
  } catch { return url; }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const viewToken = Deno.env.get('PS5_VIEW_TOKEN') ?? '';

  if (b.action === 'ingest') {
    if (!same(req.headers.get('x-ps5-key') ?? '', Deno.env.get('PS5_WRITE_KEY') ?? '')) return json({ error: 'not allowed' }, 401);
    const id = String(b.listing_id ?? '').slice(0, 120), url = String(b.url ?? ''), title = String(b.title ?? '').slice(0, 300), asking = num(b.asking);
    if (!id || !/^https:\/\//.test(url)) return json({ error: 'listing_id and an https url are required' }, 400);
    const no = wanted(title, asking);
    if (no) return json({ ok: true, new: false, skipped: no });
    const { data: old } = await db.from('ps5_listings').select('listing_id,asking').eq('listing_id', id).maybeSingle();
    if (old && Number(old.asking) <= asking!) return json({ ok: true, new: false });
    const suburb = b.location ? String(b.location).slice(0, 120) : null;
    const d = await distance(db, suburb);
    const offer = offerFor(asking!);
    const row_seller = b.seller_first ? String(b.seller_first).slice(0, 60) : null;
    const row = {
      listing_id: id, title, asking, url, suburb, km: d?.km ?? null, drive_min: d?.min ?? null,
      image_url: await keepPhoto(db, id, String(b.image_url ?? '')), seller_first: row_seller,
      found_at: b.found_at ? new Date(String(b.found_at)).toISOString() : new Date().toISOString(), offer, message: messageFor(offer, row_seller),
    };
    const { error } = old ? await db.from('ps5_listings').update(row).eq('listing_id', id) : await db.from('ps5_listings').insert(row);
    if (error) return json({ error: error.message }, 500);
    let pushed = 0;
    const { data: subs } = await db.from('ps5_push_subs').select('*');
    if (subs && subs.length) {
      webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
      const payload = JSON.stringify({
        title: `${old ? 'Price drop: ' : ''}PS5 · $${Math.round(asking!)}`,
        body: [suburb?.split(',')[0], d ? d.km + ' km away' : null].filter(Boolean).join(' · ') || 'New listing',
        url: `https://niyyz33.github.io/declan-app/ps5-${viewToken}/`, tag: 'ps5-' + id,
      });
      for (const s of subs) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); pushed++; }
        catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await db.from('ps5_push_subs').delete().eq('endpoint', s.endpoint); }
      }
    }
    return json({ ok: true, new: true, pushed, km: d?.km ?? null });
  }

  if (!same(String(b.token ?? ''), viewToken)) return json({ error: 'not found' }, 404);
  if (b.action === 'list') {
    const { data, error } = await db.from('ps5_listings').select('listing_id,title,asking,url,suburb,km,drive_min,image_url,found_at,offer,message').eq('done', false).gte('found_at', new Date(Date.now() - 14 * 864e5).toISOString()).order('found_at', { ascending: false }).limit(100);
    if (error) return json({ error: error.message }, 500);
    return json({ listings: data });
  }
  if (b.action === 'done') {
    const { error } = await db.from('ps5_listings').update({ done: true }).eq('listing_id', String(b.listing_id ?? ''));
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === 'subscribe') {
    const s = (b.subscription ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return json({ error: 'bad subscription' }, 400);
    const { error } = await db.from('ps5_push_subs').upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  return json({ error: 'unknown action' }, 400);
});
