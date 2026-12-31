// Ethan's own stock, for the "Which phone from your stock?" box on a sale he books for himself.
// Only the ones marked for Marketplace (the sell_advice line starts with it), since those are what he sells in person.
// Owner only (login verified). Reads the native app's inventory_items (status in_stock) with the server-side keys; never writes.
// Deploy WITH login verification: supabase functions deploy stock --remote=udkbhgzmmnrwmadqakia --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tidy } from './clean.js';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: auth } = await db.auth.getUser(token);
  if (!auth?.user) return json({ error: 'Not signed in' }, 401);
  const { data: me } = await db.from('partners').select('role').eq('id', auth.user.id).maybeSingle();
  if (!me || me.role !== 'owner') return json({ error: 'Not allowed' }, 403);
  const url = Deno.env.get('APP_SYNC_URL'), key = Deno.env.get('APP_SYNC_KEY');
  if (!url || !key) return json({ error: 'Stock link is not set up' }, 500);
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'x-c4p-key': Deno.env.get('APP_SYNC_SECRET') ?? '' };
  // HQ's Money screen: what was bought and sold. No seller names or notes leave the database.
  const body = await req.json().catch(() => ({}));
  if (body?.action === 'money') {
    const m = await fetch(`${url}/inventory_items?select=id,phone_model,storage_gb,colour,battery_health_percent,purchase_cost_cents,purchased_at,sold_price_cents,sold_at,sold_paid,sold_platform,status,shipped_at&status=in.(in_stock,sold,shipped)&order=purchased_at.desc&limit=2000`, { headers });
    if (!m.ok) return json({ error: 'Could not read sales' }, 502);
    return json({ rows: await m.json() });
  }
  // HQ on the laptop, "My stock": what he holds and what is on its way to a buyer. No sale prices or profit.
  // Its own action name: the booking form already asks for 'list' and expects the Marketplace items below.
  if (body?.action === 'held') {
    const l = await fetch(`${url}/inventory_items?select=id,phone_model,storage_gb,colour,battery_health_percent,issues,purchase_cost_cents,purchased_at,status,shipped_to,sell_advice&status=in.(in_stock,shipped)&order=purchased_at.desc&limit=1000`, { headers });
    if (!l.ok) return json({ error: 'Could not read stock' }, 502);
    return json({ rows: (await l.json()).map(tidy) });
  }
  const r = await fetch(`${url}/inventory_items?select=id,phone_model,storage_gb,colour,battery_health_percent,issues,purchase_cost_cents,purchased_at&status=eq.in_stock&sell_advice=ilike.Marketplace*&order=purchased_at.desc&limit=200`, { headers });
  if (!r.ok) return json({ error: 'Could not read stock' }, 502);
  return json({ items: (await r.json()).map(tidy) });
});
