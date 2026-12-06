// "Xbox for James": the scraper POSTs new Xbox listings here (action "ingest", header x-xbox-key); James's page
// reads/hides listings and registers his phone for push (the page's secret token in the body). No accounts.
// Deploy with: supabase functions deploy xbox --remote=udkbhgzmmnrwmadqakia --no-verify-jwt --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-xbox-key', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const same = (a: string, b: string) => { if (!a || !b || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === '' || !isFinite(n) ? null : n; };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const viewToken = Deno.env.get('XBOX_VIEW_TOKEN') ?? '';

  // ---- scraper -> new listing (+ push to James)
  if (b.action === 'ingest') {
    if (!same(req.headers.get('x-xbox-key') ?? '', Deno.env.get('XBOX_WRITE_KEY') ?? '')) return json({ error: 'not allowed' }, 401);
    const id = String(b.listing_id ?? '').slice(0, 120);
    const url = String(b.url ?? '');
    if (!id || !/^https:\/\//.test(url)) return json({ error: 'listing_id and an https url are required' }, 400);
    const model = String(b.model ?? '').toUpperCase().startsWith('X') ? 'X' : 'S';
    const row = {
      listing_id: id, model, title: b.title ? String(b.title).slice(0, 300) : null, asking: num(b.asking), url,
      location: b.location ? String(b.location).slice(0, 120) : null, seller_first: b.seller_first ? String(b.seller_first).slice(0, 60) : null,
      found_at: b.found_at ? new Date(String(b.found_at)).toISOString() : new Date().toISOString(),
      offer: num(b.offer), message: b.message ? String(b.message).slice(0, 1000) : null, typical: num(b.typical),
    };
    const { data: ins, error } = await db.from('xbox_listings').upsert(row, { onConflict: 'listing_id', ignoreDuplicates: true }).select('listing_id');
    if (error) return json({ error: error.message }, 500);
    if (!ins || !ins.length) return json({ ok: true, new: false }); // already known: no second alert
    let pushed = 0;
    const { data: subs } = await db.from('xbox_push_subs').select('*');
    if (subs && subs.length) {
      webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
      const under = row.asking != null && row.typical ? Math.round((1 - row.asking / row.typical) * 100) : null;
      const payload = JSON.stringify({
        title: `Xbox Series ${model}${row.asking != null ? ' · $' + Math.round(row.asking) : ''}`,
        body: [under != null && under > 0 ? `${under}% under typical` : null, row.location].filter(Boolean).join(' · ') || 'New listing',
        url: `https://niyyz33.github.io/declan-app/xbox-${viewToken}/`, tag: 'xbox-' + id,
      });
      for (const s of subs) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); pushed++; }
        catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await db.from('xbox_push_subs').delete().eq('endpoint', s.endpoint); }
      }
    }
    return json({ ok: true, new: true, pushed });
  }

  // ---- James's page (needs the page's secret token)
  if (!same(String(b.token ?? ''), viewToken)) return json({ error: 'not found' }, 404);
  if (b.action === 'list') {
    const { data, error } = await db.from('xbox_listings').select('listing_id,model,title,asking,url,location,seller_first,found_at,offer,message,typical').eq('done', false).order('found_at', { ascending: false }).limit(100);
    if (error) return json({ error: error.message }, 500);
    return json({ listings: data });
  }
  if (b.action === 'done') {
    const { error } = await db.from('xbox_listings').update({ done: true }).eq('listing_id', String(b.listing_id ?? ''));
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (b.action === 'subscribe') {
    const s = (b.subscription ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return json({ error: 'bad subscription' }, 400);
    const { error } = await db.from('xbox_push_subs').upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  return json({ error: 'unknown action' }, 400);
});
