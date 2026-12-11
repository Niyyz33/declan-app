// Drive distance and time from Ethan's home SUBURB to a listing's suburb, on the fastest route (which takes the toll motorways and tunnels, as he drives).
// Only suburb names leave the system (never a street address). Free services: OpenStreetMap Nominatim to find the suburb centre, OSRM for the route. Suburb centres are cached.
// deno-lint-ignore-file no-explicit-any
const UA = { 'User-Agent': 'cash4phones-hq/1.0' };
const clean = (s: string) => s.replace(/^~/, '').replace(/[^\p{L}\p{N}\s'.-]/gu, ' ').replace(/\s+/g, ' ').trim();

// Brisbane's centre: suburb names repeat across Queensland (there is a Springfield 360 km away), so only a match near Brisbane is believed
const BNE = { lat: -27.4698, lng: 153.0251 }, TSV = { lat: -19.2590, lng: 146.8169 };
const REF = (city: string) => (city === 'townsville' ? TSV : BNE);
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const r = (x: number) => x * Math.PI / 180, dl = r(b.lat - a.lat), dg = r(b.lng - a.lng); const q = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2; return 6371 * 2 * Math.asin(Math.sqrt(q)); };
const nearRef = (p: { lat: number; lng: number }, ref: { lat: number; lng: number }) => isFinite(p.lat) && isFinite(p.lng) && km(p, ref) <= 110;

async function centre(db: any, suburb: string, city: string): Promise<{ lat: number; lng: number } | null> {
  const name = clean(suburb).toLowerCase(); if (!name || name.length > 50) return null;
  // sellers split joined names ("Sunny Bank" for Sunnybank): if the spaced name is unknown, try it joined
  const first = await centreOf(db, name, city);
  if (!first && name.includes(' ')) return await centreOf(db, name.replace(/\s+/g, ''), city);
  return first;
}

async function centreOf(db: any, name: string, city: string): Promise<{ lat: number; lng: number } | null> {
  const ref = REF(city), cacheKey = city === 'townsville' ? 'tsv:' + name : name;
  const { data: hit } = await db.from('suburb_cache').select('lat,lng').eq('name', cacheKey).maybeSingle();
  if (hit && hit.lat != null) return { lat: hit.lat, lng: hit.lng };
  if (hit) return null; // looked up before and not found
  let found: { lat: number; lng: number } | null = null, answered = false;
  // 1) Open-Meteo's free geocoder (no key, fine for a server), 2) OpenStreetMap Nominatim as a backup
  try {
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&countryCode=AU&name=' + encodeURIComponent(name), { headers: UA, signal: AbortSignal.timeout(3500) });
    if (!r.ok) throw new Error('open-meteo HTTP ' + r.status);
    const j = await r.json(); answered = true;
    const near = (j.results ?? []).filter((x: any) => String(x.admin1 ?? '') === 'Queensland').map((x: any) => ({ lat: Number(x.latitude), lng: Number(x.longitude) })).filter((p: any) => nearRef(p, ref)).sort((a: any, b: any) => km(a, ref) - km(b, ref));
    if (near[0]) found = near[0];
  } catch (e) { await db.from('owner_settings').upsert({ key: 'drive_last_error', value: String((e as Error).message ?? e).slice(0, 200) }, { onConflict: 'key' }); }
  if (!found) {
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=au&q=' + encodeURIComponent(name + ', Queensland, Australia') + '&viewbox=152.5,-27.0,153.6,-28.2', { headers: UA, signal: AbortSignal.timeout(3500) });
      if (!r.ok) throw new Error('nominatim HTTP ' + r.status);
      const j = await r.json(); answered = true;
      const p = j && j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
      if (p && nearRef(p, ref)) found = p;
    } catch (e) { await db.from('owner_settings').upsert({ key: 'drive_last_error', value: String((e as Error).message ?? e).slice(0, 200) }, { onConflict: 'key' }); }
  }
  if (found && isFinite(found.lat)) { await db.from('suburb_cache').upsert({ name: cacheKey, lat: found.lat, lng: found.lng }, { onConflict: 'name' }); return found; }
  if (answered) await db.from('suburb_cache').upsert({ name: cacheKey, lat: null, lng: null }, { onConflict: 'name' }); // a place neither service knows: do not ask again
  return null;
}

export async function driveFromHome(db: any, suburb: string | null, cityIn = 'brisbane'): Promise<{ km: number; min: number } | null> {
  if (!suburb) return null;
  const city = String(cityIn).toLowerCase();
  // Brisbane: from Ethan's home suburb. Townsville: from where Declan does his pickups.
  const { data: home } = await db.from('owner_settings').select('value').eq('key', city === 'townsville' ? 'home_suburb_townsville' : 'home_suburb').maybeSingle();
  if (!home?.value) return null;
  // the ready-made list (every Greater Brisbane suburb, worked out once from the home suburb) answers without calling any outside service
  const { data: base } = await db.from('owner_settings').select('value').eq('key', 'drive_cache_home').maybeSingle();
  if (city !== 'townsville' && base?.value && String(base.value).toLowerCase() === clean(String(home.value)).toLowerCase()) {
    const nm = clean(suburb).toLowerCase();
    for (const key of [nm, nm.replace(/\s+/g, '')]) {
      const { data: c } = await db.from('suburb_cache').select('drive_km,drive_min').eq('name', key).maybeSingle();
      if (c && c.drive_km != null) return { km: Number(c.drive_km), min: Number(c.drive_min) };
    }
  }
  const a = await centre(db, String(home.value), city), b = await centre(db, suburb, city);
  if (!a || !b) return null;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, { headers: UA, signal: AbortSignal.timeout(3500) });
    if (!r.ok) throw new Error('osrm HTTP ' + r.status);
    const j = await r.json(); const rt = j?.routes?.[0];
    if (!rt) return null;
    return { km: Math.round(rt.distance / 100) / 10, min: Math.max(1, Math.round(rt.duration / 60)) };
  } catch (e) { await db.from('owner_settings').upsert({ key: 'drive_last_error', value: String((e as Error).message ?? e).slice(0, 200) }, { onConflict: 'key' }); return null; }
}
