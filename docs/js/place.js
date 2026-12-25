// How he'd say the name of a place: "Best Wok", not "Best Wok - Bellevue, LLC"
const SAME = { 'united states postal service': 'Post Office', 'us post office': 'Post Office', 'united states post office': 'Post Office', 'usps': 'Post Office', 'starbucks coffee company': 'Starbucks', 'starbucks coffee': 'Starbucks', 'costco wholesale': 'Costco', 'mcdonalds': "McDonald's", 'the home depot': 'Home Depot', 'ups access point location': 'UPS', "lowe's home improvement": "Lowe's", 'seattle-tacoma international airport': 'SeaTac Airport' };
const TAIL = /[\s,]+(?:L\.?L\.?C\.?|P\.?L\.?L\.?C\.?|L\.?L\.?P\.?|Inc\.?|Incorporated|Corp\.?|Corporation|Co\.|Ltd\.?|P\.?S\.?|P\.?C\.?|P\.?A\.?|D\.?D\.?S\.?|D\.?M\.?D\.?|M\.?D\.?|D\.?O\.?|D\.?C\.?|D\.?V\.?M\.?|O\.?D\.?|D\.?P\.?M\.?|N\.?D\.?|Ph\.?D\.?|L\.?M\.?P\.?|L\.?Ac\.?|A\.?R\.?N\.?P\.?|C\.?P\.?A\.?|M\.?S\.?D\.?|WA|Washington|USA)$/i;
export function placeName(name) {
  let s = String(name || '').replace(/[®™©]/g, '').replace(/[’‘`]/g, "'").replace(/\s*[([].*?[)\]]/g, '').split(/\s+[-–—|•:]+\s+|\s*[|•]\s*|,\s+(?=(?:a|an|the)\s)/)[0].replace(/\s+/g, ' ').trim();
  for (let was = ''; was !== s;) { was = s; if (/\s\S/.test(s)) s = s.replace(s.includes(',') ? TAIL : /[\s,]+(?:L\.?L\.?C\.?|P\.?L\.?L\.?C\.?|Inc\.?|Corp\.?|Ltd\.?)$/i, '').replace(/[,\s]+$/, ''); }
  s = s.replace(/\s*[#№]\s*\d+$/, ''); return SAME[s.toLowerCase()] || (/[a-z0-9]/i.test(s) ? s : '');
}
export const placeSlug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
// a dropped pin, "your location" and a plain address have no name to say
export const named = (p) => !!p && !p.me && !/^(pin|address|street|corner|intersection)$/.test(p.cat || '') && !/^\d{1,5}[a-z]?\s+\S.*\b(st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|pl|place|way|blvd|boulevard|hwy|highway|pkwy|parkway|cir|circle|ter|terrace|loop|trail)\b/i.test(p.name || '') && !/^-?\d+\.\d+/.test(p.name || '');
