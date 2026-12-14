// Seller details form (GST second-hand goods records). PUBLIC: no login. Receives the seller page's form and stores it in seller_details with the service role,
// because the public key has no access to that table. Checks every field again here. Never returns stored data (only ok / a plain error).
// Deploy WITHOUT login check: supabase functions deploy seller --no-verify-jwt --remote=udkbhgzmmnrwmadqakia --use-api --yes
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'Something went wrong. Please try again.' }, 400); }
  if (b.action === 'info') { // the page asks for the seller's own mobile (typed by Ethan on the meetup) so it can be filled in. Only the mobile, only while no details are on file.
    const id = clean(b.m, 40); if (!UUID.test(id)) return json({});
    const dbi = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: mt } = await dbi.from('partner_meetups').select('seller_contact').eq('id', id).maybeSingle();
    if (!mt || !mt.seller_contact) return json({});
    const { data: had } = await dbi.from('seller_details').select('id').eq('meetup_id', id).maybeSingle();
    return json(had ? {} : { mobile: clean(mt.seller_contact, 40) });
  }
  if (clean(b.website, 50)) return json({ ok: true }); // hidden trap field: a bot filled it, pretend it worked
  const name = clean(b.name, 120), address = clean(b.address, 300), mobile = clean(b.mobile, 40), signed = clean(b.signed, 120);
  const owns = b.owns === true, over17 = b.over17 === true;
  const ownerName = clean(b.owner_name, 120), ownerAddress = clean(b.owner_address, 300), how = clean(b.how, 400), note = clean(b.phone_note, 200);
  const meetup = clean(b.m, 40);
  if (name.length < 2) return json({ error: 'Please enter your full name.' }, 400);
  if (address.length < 8) return json({ error: 'Please enter your full home address.' }, 400);
  if (mobile && mobile.replace(/\D/g, '').length < 8) return json({ error: 'That mobile number looks too short.' }, 400);
  if (b.over17 !== true && b.over17 !== false) return json({ error: 'Please say whether you are 17 or older.' }, 400);
  if (b.owns !== true && b.owns !== false) return json({ error: 'Please say whether you own this phone.' }, 400);
  if (!owns && (ownerName.length < 2 || ownerAddress.length < 8 || how.length < 3)) return json({ error: 'If it isn’t your phone, we need the owner’s name, their address and how you got it.' }, 400);
  if (b.declared !== true) return json({ error: 'Please tick the box to confirm your details are true and correct.' }, 400);
  if (signed.length < 2) return json({ error: 'Please type your name to sign.' }, 400);
  if (meetup && !UUID.test(meetup)) return json({ error: 'This link looks wrong. Please scan the code again.' }, 400);
  if (!meetup && note.length < 3) return json({ error: 'Please say which phone you are selling and when you are meeting.' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  if (meetup) {
    const { data: mt } = await db.from('partner_meetups').select('id').eq('id', meetup).maybeSingle();
    if (!mt) return json({ error: 'This link isn’t active. Please ask for a new code.' }, 404);
    const { data: had } = await db.from('seller_details').select('id').eq('meetup_id', meetup).maybeSingle();
    if (had) return json({ error: 'Your details were already received. If something needs fixing, just tell us when we meet.' }, 409);
  }
  const { error } = await db.from('seller_details').insert({
    meetup_id: meetup || null, seller_name: name, seller_address: address, seller_mobile: mobile || null, is_17_plus: over17, owns_phone: owns,
    owner_name: owns ? null : ownerName, owner_address: owns ? null : ownerAddress, how_acquired: owns ? null : how, declared: true, signed_name: signed, phone_note: note || null,
  });
  if (error) { console.error('seller insert failed', error.message); return json({ error: 'Sorry, that didn’t save. Please try again.' }, 500); }
  return json({ ok: true });
});
