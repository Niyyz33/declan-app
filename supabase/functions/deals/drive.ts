// Drive distance and time from Ethan's home SUBURB to a listing's suburb, on the fastest route (which takes the toll motorways and tunnels, as he drives).
// Only suburb names leave the system (never a street address). Free services: OpenStreetMap Nominatim to find the suburb centre, OSRM for the route. Suburb centres are cached.
// deno-lint-ignore-file no-explicit-any
const UA = { 'User-Agent': 'cash4phones-hq/1.0' };
const clean = (s: string) => s.replace(/^~/, '').replace(/[^\p{L}\p{N}\s'.-]/gu, ' ').replace(/\s+/g, ' ').trim();

async function centre(db: any, suburb: string): Promise<{ lat: number; lng: number } | null> {
  const name = clean(suburb).toLowerCase(); if (!name || name.length > 50) return null;
  const { data: hit } = await db.from('suburb_cache').select('lat,lng').eq('name', name).maybeSingle();
  if (hit && hit.lat != null) return { lat: hit.lat, lng: hit.lng };
  if (hit) return null; // looked up before and not found
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=au&q=' + encodeURIComponent(name + ', Queensland, Australia'), { headers: UA, signal: AbortSignal.timeout(3500) });
    const j = await r.json();
    const lat = j && j[0] ? Number(j[0].lat) : null, lng = j && j[0] ? Number(j[0].lon) : null;
    await db.from('suburb_cache').upsert({ name, lat, lng }, { onConflict: 'name' });
    return lat != null && isFinite(lat) ? { lat, lng: lng! } : null;
  } catch { return null; }
}

export async function driveFromHome(db: any, suburb: string | null): Promise<{ km: number; min: number } | null> {
  if (!suburb) return null;
  const { data: home } = await db.from('owner_settings').select('value').eq('key', 'home_suburb').maybeSingle();
  if (!home?.value) return null;
  const a = await centre(db, String(home.value)), b = await centre(db, suburb);
  if (!a || !b) return null;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, { headers: UA, signal: AbortSignal.timeout(3500) });
    const j = await r.json(); const rt = j?.routes?.[0];
    if (!rt) return null;
    return { km: Math.round(rt.distance / 100) / 10, min: Math.max(1, Math.round(rt.duration / 60)) };
  } catch { return null; }
}
