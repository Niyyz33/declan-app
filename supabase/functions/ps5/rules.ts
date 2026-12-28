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
// Ethan's console opener, word for word: the seller's first name, today until 5:15 pm (Sydney) then tomorrow
export function pickupDay(now = new Date()) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  return h * 60 + m > 17 * 60 + 15 ? 'tomorrow' : 'today';
}
export function messageFor(offer: number, seller?: string | null, now?: Date) {
  const first = String(seller || '').trim().split(/\s+/)[0];
  return `${first ? 'Hey ' + first + '!' : 'Hey!'} super interested in the PS5, can pick up ${pickupDay(now)} for $${offer} cash \u{1F601} Does that work for you?`;
}
