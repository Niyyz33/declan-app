// Serves each partner's "<Name> Meetups" calendar feed. They subscribe once (webcal link shown in the app) and
// iOS keeps it up to date. Protected by a long secret token stored on their partners row, not by login, because
// Apple Calendar can't log in. Deploy with: supabase functions deploy calendar --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildIcs, buildSellerIcs } from './ics.mjs';

Deno.serve(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  // the seller's "add to calendar" link: a time and a place from the link itself, nothing from the database
  if (q.has('t')) {
    const ics = buildSellerIcs(Object.fromEntries(q), Date.now());
    if (!ics) return new Response('Not found', { status: 404 });
    return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="phone-meetup.ics"', 'Cache-Control': 'no-cache' } });
  }
  const token = q.get('token') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: partner } = token ? await db.from('partners').select('id,name,city_name,timezone,role').eq('calendar_token', token).maybeSingle() : { data: null };
  // a partner who has been switched off loses their calendar feed too
  if (!partner || partner.role === 'off') return new Response('Not found', { status: 404 });
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data } = await db.from('partner_meetups').select('*').eq('partner_id', partner.id).neq('status', 'cancelled').gte('starts_at', since).order('starts_at');
  return new Response(buildIcs(data ?? [], Date.now(), { name: partner.name, city: partner.city_name, tz: partner.timezone }), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
});
