// What counts as a listing Marco wants: a working PS5 WITH A DISC DRIVE, $750 or less.
export const MAX = 750, FLOOR = 300;
export function wanted(title: string, asking: number | null): string | null {
  const t = String(title || '').toLowerCase();
  if (asking == null || !isFinite(asking)) return 'no price';
  if (asking > MAX) return 'over the limit';
  if (asking < FLOOR) return 'too cheap to be a console';
  if (/\b(ps ?4|ps ?3|xbox|switch)\b/.test(t) && !/\b(ps ?5|playstation ?5)\b/.test(t)) return 'not a PS5';
  if (!/\b(ps ?5|playstation)\b/.test(t)) return 'not a PS5';
  if (/digital/.test(t) && !/dis[ck] (edition|version|drive|console|model)|(with|has) (a )?dis[ck]/.test(t)) return 'digital';
  if (/\b(wanted|wtb|looking for|swap|for parts|spares|faulty|not working|broken|no power|repair)\b/.test(t)) return 'not for sale or not working';
  if (/\b(portal|psvr|vr ?2)\b/.test(t) && !/console|dis[ck] edition/.test(t)) return 'accessory';
  if (/\b(controller|headset|game|games|charger|charging|stand|cover|faceplate|skin|camera|remote)\b/.test(t) && !/console|dis[ck]|slim|bundle|with|\+|&|and /.test(t)) return 'accessory';
  return null;
}
export const offerFor = (asking: number) => Math.min(MAX, Math.floor(asking * 0.85 / 10) * 10);
// no names on purpose: it reads like any private buyer
export const messageFor = (offer: number) => `Hi, is the PS5 still available? Would you take $${offer}? I can pick it up this week.`;
