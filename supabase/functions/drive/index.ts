// Drive time from a partner's pickup area to a seller's suburb, for the booking form ("is this a $40 or $50 pickup?").
// POST { suburb, city } with the logged-in user's token. Returns { km, min, fee_cents }. Only suburb names go to the outside map services.
// Deploy: supabase functions deploy drive --remote=udkbhgzmmnrwmadqakia --use-api --yes   (copy of ../deals/drive.ts, keep them in step)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { driveFromHome } from './drive.ts';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: { suburb?: string; city?: string } = {};
  try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const suburb = String(b.suburb ?? '').trim().slice(0, 50), city = String(b.city ?? 'townsville').toLowerCase();
  if (!suburb) return json({ error: 'suburb required' }, 400);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const dr = await driveFromHome(db, suburb, city);
  if (!dr) return json({ ok: true, found: false, fee_cents: 5000 });
  return json({ ok: true, found: true, km: dr.km, min: dr.min, fee_cents: dr.min < 20 ? 4000 : 5000 });
});
