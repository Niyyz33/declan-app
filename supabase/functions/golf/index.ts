// "Golf irons for Dad": the scraper POSTs new Callaway Quantum iron listings here (action "ingest", header x-golf-key);
// the page reads/hides listings and registers phones for push (the page's secret token in the body). No accounts.
// Deploy with: supabase functions deploy golf --remote=udkbhgzmmnrwmadqakia --no-verify-jwt --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-golf-key', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const same = (a: string, b: string) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !isFinite(n) ? null : n; };
const text = (v: unknown, max: number) => (v ? String(v).slice(0, max) : null);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const viewToken = Deno.env.get('GOLF_VIEW_TOKEN') ?? '';

  // ---- scraper -> new listing (+ push to every phone that turned alerts on)
  if (b.action === 'ingest') {
    if (!same(req.headers.get('x-golf-key') ?? '', Deno.env.get('GOLF_WRITE_KEY') ?? '')) return json({ error: 'not allowed' }, 401);
    const id = String(b.listing_id ?? '').slice(0, 120);
    const url = String(b.url ?? '');
    if (!id || !/^https:\/\//.test(url)) return json({ error: 'listing_id and an https url are required' }, 400);
    const image = typeof b.image_url === 'string' && /^https:\/\//.test(b.image_url) ? b.image_url.slice(0, 2000) : null;
    const row = {
      listing_id: id, title: text(b.title, 300), asking: num(b.asking), url, location: text(b.location, 120), city: text(b.city, 60),
      seller_first: text(b.seller_first, 60), found_at: b.found_at ? new Date(String(b.found_at)).toISOString() : new Date().toISOString(),
      message: text(b.message, 1000), summary: text(b.summary, 400), image_url: image,
    };
    const { data: ins, error } = await db.from('golf_listings').upsert(row, { onConflict: 'listing_id', ignoreDuplicates: true }).select('listing_id');
    if (error) return json({ error: error.message }, 500);
    if (!ins || !ins.length) return json({ ok: true, new: false }); // already known: no second alert
    let pushed = 0;
    const { data: subs } = await db.from('golf_push_subs').select('*');
    if (subs && subs.length) {
      webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
      const payload = JSON.stringify({
        title: `Callaway Quantum irons${row.asking != null ? ' · $' + Math.round(row.asking) : ''}`,
        body: [row.city, row.location].filter(Boolean).join(' · ') || 'New listing',
        url: `https://niyyz33.github.io/declan-app/golf-${viewToken}/`, tag: 'golf-' + id,
      });
      for (const s of subs) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); pushed++; }
        catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await db.from('golf_push_subs').delete().eq('endpoint', s.endpoint); }
      }
    }
    return json({ ok: true, new: true, pushed });
  }

  // ---- the page (needs the page's secret token)
  if (!same(String(b.token ?? ''), viewToken)) return json({ error: 'not found' }, 404);
  if (b.action === 'list') {
    const { data, error } = await db.from('golf_listings').select('listing_id,title,asking,url,location,city,seller_first,found_at,message,summary,image_url').eq('done', false).order('found_at', { ascending: false }).limit(100);
    if (error) return json({ error: error.message }, 500);
    return json({ listings: data });
  }
  if (b.action === 'done') {
    const { error } = await db.from('golf_listings').update({ done: true }).eq('listing_id', String(b.listing_id ?? ''));
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === 'subscribe') {
    const s = (b.subscription ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return json({ error: 'bad subscription' }, 400);
    const { error } = await db.from('golf_push_subs').upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  return json({ error: 'unknown action' }, 400);
});
