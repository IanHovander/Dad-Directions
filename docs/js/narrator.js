// Turns a route's real elevation profile into the way Dad gives directions:
// dips, hills, "it'll flatten out", and what the hill is doing when you turn.
import { placeName, placeSlug, named } from './place.js';
const FT = 3.28084, MI = 1609.344, STEP = 20;

export function smooth(route) { // evenly spaced, lightly smoothed profile
  const n = Math.max(2, Math.round(route.dist / STEP) + 1), st = route.dist / (n - 1), raw = new Float32Array(n); let j = 0;
  for (let i = 0; i < n; i++) { const d = i * st; while (j < route.pd.length - 2 && route.pd[j + 1] < d) j++; const a = route.pd[j], b = route.pd[j + 1], t = b > a ? Math.max(0, Math.min(1, (d - a) / (b - a))) : 0; raw[i] = route.pe[j] + (route.pe[j + 1] - route.pe[j]) * t; }
  const sig = Math.min(180, 45 + route.dist / 400) / st, R = Math.ceil(sig * 2.5), w = []; for (let k = -R; k <= R; k++) w.push(Math.exp(-k * k / (2 * sig * sig)));
  const h = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, q = 0; for (let k = -R; k <= R; k++) { const x = Math.max(0, Math.min(n - 1, i + k)); s += raw[x] * w[k + R]; q += w[k + R]; } h[i] = s / q; }
  return { h, st, n, at(d) { const x = Math.max(0, Math.min(n - 1, d / st)), i = Math.min(n - 2, Math.floor(x)); return h[i] + (h[i + 1] - h[i]) * (x - i); } };
}

function rdp(P, a, b, eps, out) {
  let m = 0, k = -1; const s = (P.h[b] - P.h[a]) / (b - a || 1);
  for (let i = a + 1; i < b; i++) { const e = Math.abs(P.h[i] - P.h[a] - s * (i - a)); if (e > m) { m = e; k = i; } }
  if (m > eps) { rdp(P, a, k, eps, out); out.push(k); rdp(P, k, b, eps, out); }
}
const kindOf = (rise, len) => {
  const g = rise / FT / len * 100, a = Math.abs(g), r = Math.abs(rise), dir = rise > 0 ? 'up' : 'down';
  if (len > 2500 && r > 130 && a < 2.2) return dir + '.long';
  if (a < 1.1 || r < 7) return 'flat';
  return dir + (a < 3.4 ? '.slight' : a < 6.2 ? '.med' : a < 10 ? '.steep' : '.vsteep');
};
const RANK = { slight: 1, long: 1, med: 2, steep: 3, vsteep: 4 }, dirOf = (k) => (k === 'flat' ? 0 : k[0] === 'u' ? 1 : -1);

// hills, dips and flats between two points on the route
export function features(P, d0, d1, max) {
  const a = Math.round(d0 / P.st), b = Math.max(a + 1, Math.round(d1 / P.st)); let eps = 6, fs;
  for (let tries = 0; tries < 40; tries++, eps *= 1.22) {
    const ix = []; rdp(P, a, b, eps, ix); const c = [a, ...ix, b]; fs = [];
    for (let i = 1; i < c.length; i++) {
      const s = c[i - 1] * P.st, e = c[i] * P.st, rise = P.h[c[i]] - P.h[c[i - 1]], k = kindOf(rise, e - s), p = fs[fs.length - 1];
      if (p && (p.k === k || (k === 'flat' && e - s < 60))) { p.b = e; p.rise += rise; p.k = p.k === 'flat' ? 'flat' : kindOf(p.rise, p.b - p.a); } else fs.push({ k, a: s, b: e, rise });
    }
    for (let i = 0; i < fs.length - 1; i++) { // fold down+up into a dip, up+down into a rise
      const x = fs[i], y = fs[i + 1], dx = dirOf(x.k), dy = dirOf(y.k); if (!dx || !dy || dx === dy || /long/.test(x.k + y.k)) continue;
      const p = Math.abs(x.rise), q = Math.abs(y.rise), L = y.b - x.a, sm = Math.max(p, q) < 42 && L < 1100, bg = Math.min(p, q) > 38 && Math.max(p, q) < Math.min(p, q) * 1.7 && L < 2600;
      if (sm || bg) fs.splice(i, 2, { k: (dx < 0 ? 'dip' : 'bump') + (sm ? '.s' : '.b'), a: x.a, b: y.b, rise: x.rise + y.rise, mid: p });
    }
    if (fs.length <= max) break;
  }
  const small = fs.filter((f) => /^(dip|bump)\.s$/.test(f.k)).length; if (small > 1 && small >= fs.length - 1) return [{ k: 'roll', a: d0, b: d1, rise: P.at(d1) - P.at(d0) }];
  return fs;
}

// curves you would feel at the speed that road is driven, and what the hill does inside them
export function curves(route, P) {
  const DS = 10, n = Math.floor(route.dist / DS) + 1, X = new Float64Array(n), Y = new Float64Array(n), out = []; if (n < 12 || !route.drive) return out;
  for (let i = 0, j = 1; i < n; i++) { const d = i * DS; while (j < route.cum.length - 1 && route.cum[j] < d) j++; const a = route.cum[j - 1], b = route.cum[j], t = b > a ? Math.min(1, (d - a) / (b - a)) : 0, p = route.pts[j - 1], q = route.pts[j]; X[i] = (p[0] + (q[0] - p[0]) * t) * 75060; Y[i] = (p[1] + (q[1] - p[1]) * t) * 110950; }
  const blur = (V, sig) => { const R = Math.ceil(sig * 2.5), w = [], o = new Float64Array(V.length); for (let k = -R; k <= R; k++) w.push(Math.exp(-k * k / (2 * sig * sig))); for (let i = 0; i < V.length; i++) { let s = 0, q = 0; for (let k = -R; k <= R; k++) { const x = i + k; if (x < 0 || x >= V.length) continue; s += V[x] * w[k + R]; q += w[k + R]; } o[i] = s / q; } return o; };
  const x = blur(X, 1.6), y = blur(Y, 1.6), k = new Float64Array(n); for (let i = 1; i < n - 1; i++) { const h0 = Math.atan2(x[i] - x[i - 1], y[i] - y[i - 1]), h1 = Math.atan2(x[i + 1] - x[i], y[i + 1] - y[i]); let t = h1 - h0; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; k[i] = t / DS; }
  for (const m of route.men) if (/turn|ramp|ferry/.test(m.type)) for (let i = Math.max(0, Math.floor((m.d - 55) / DS)); i <= Math.min(n - 1, Math.ceil((m.d + 55) / DS)); i++) k[i] = 0; // that bend is the turn itself
  const c = blur(k, 1.6); let q = 0, run = null; const runs = [];
  for (let i = 0; i < n; i++) {
    while (q < route.drive.length - 1 && route.drive[q + 1].a <= i * DS) q++; const { v, bank } = route.drive[q], pull = v * v * Math.abs(c[i]), sg = Math.sign(c[i]);
    if (pull > 0.5) { if (!run || run.sg !== sg || i - run.j > 5) runs.push(run = { sg, i, j: i, ang: 0, pull: 0, bank: false, v: 0 }); run.j = i; run.ang += Math.abs(c[i]) * DS * 180 / Math.PI; if (pull > run.pull) run.pull = pull; run.bank ||= !!bank; run.v = Math.max(run.v, v); }
  }
  for (const u of runs) if (u.j - u.i >= 5 && ((u.ang >= 24 && u.pull >= 1) || (u.ang >= 40 && u.pull >= 0.65))) {
    const a = u.i * DS, b = u.j * DS, h0 = P.at(a), h1 = P.at(b); let lo = h0, hi = h0; for (let d = a; d <= b; d += DS) { const h = P.at(d); if (h < lo) lo = h; if (h > hi) hi = h; }
    const g = (h1 - h0) / FT / (b - a) * 100, dip = Math.min(h0, h1) - lo, over = hi - Math.max(h0, h1), hill = dip > 4 && dip > over ? 'dip' : over > 4 ? 'over' : g > 1.6 && h1 - h0 > 6 ? 'up' : g < -1.6 && h0 - h1 > 6 ? 'down' : 'flat';
    out.push({ a, b, dir: u.sg > 0 ? 'right' : 'left', ang: u.ang, pull: u.pull, lean: u.bank && u.pull > 1.7 && u.ang > 30 && u.v > 13, hill, rise: h1 - h0, mid: Math.max(dip, over), score: u.ang / 30 + u.pull + (hill === 'dip' || hill === 'over' ? 2 : 0) });
  }
  return out;
}

function context(P, d, prevD, beyond, look = 700) { // what is the hill doing where you turn?
  const back = Math.max(prevD, d - look); if (d - back < 60) return 'plain'; const h = P.at(d), near = P.at(Math.max(back, d - 130)); let lo = h, hi = h; for (let x = back; x < d; x += P.st) { const e = P.at(x); if (e < lo) lo = e; if (e > hi) hi = e; }
  const L = Math.min(130, d - back), g = (h - near) / FT / L * 100, more = beyond ? beyond.rise : 0;
  if (g > 2.4) return more > 9 ? 'up' : 'top'; if (g < -2.4) return more < -9 ? 'down' : 'bottom';
  if (hi - h > 22 && h - lo < 8) return L > 100 && more > -8 ? 'bottom' : 'plain'; if (h - lo > 22 && hi - h < 8 && more < 8) return 'top';
  if ((hi - h > 14 || h - lo > 14) && Math.abs(g) < 1.4) return 'flat'; return 'plain';
}
export const miles = (m) => (m < 160 ? Math.max(50, Math.round(m * FT / 50) * 50) + ' ft' : (m / MI).toFixed(m < 16000 ? 1 : 0) + ' mi');
// the way he'd put a distance: a quarter mile, half a mile, a mile and a half
const FAR = [[152.4, 'ft500'], [213.4, 'ft700'], [304.8, 'ft1000'], ...[['025', 0.25], ['033', 1 / 3], ['05', 0.5], ['075', 0.75], ['1', 1], ['1h', 1.5], ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60].map((n) => [String(n), n])].map(([k, n]) => [n * MI, 'mi' + k])];
export const about = (m) => FAR.reduce((b, x) => (Math.abs(Math.log(x[0] / m)) < Math.abs(Math.log(b[0] / m)) ? x : b));
export const DIST = Object.fromEntries(FAR.map(([m, k]) => [k, m]));
const SHORT = [[/\bNortheast\b/g, 'NE'], [/\bNorthwest\b/g, 'NW'], [/\bSoutheast\b/g, 'SE'], [/\bSouthwest\b/g, 'SW'], [/\bNorth\b/g, 'N'], [/\bSouth\b/g, 'S'], [/\bEast\b/g, 'E'], [/\bWest\b/g, 'W'], [/\bStreet\b/g, 'St'], [/\bAvenue\b/g, 'Ave'], [/\bRoad\b/g, 'Rd'], [/\bBoulevard\b/g, 'Blvd'], [/\bDrive\b/g, 'Dr'], [/\bPlace\b/g, 'Pl'], [/\bLane\b/g, 'Ln'], [/\bCourt\b/g, 'Ct'], [/\bParkway\b/g, 'Pkwy'], [/\bHighway\b/g, 'Hwy']];
export const short = (s) => SHORT.reduce((q, [a, b]) => q.replace(a, b), s || '');

// the way people here say it: "405", "520", "Highway 202", or just the street name
const FWY = { 'I-405': '405', 'I-705': '705', 'SR 520': '520', 'SR 522': '522', 'SR 167': '167' }, sayRef = (r) => FWY[r] || r.replace(/^(SR|US) /, 'Highway ');
// the way people around here say it: Northeast 8th Street is "NE 8th" and 148th Avenue Northeast is just "148th". Places, courts and named roads keep their endings.
const brief = (s) => s.replace(/^(\d+(?:st|nd|rd|th)) (?:Ave|Avenue)(?: (?:[NS][EW]?|[EW]))?$/i, '$1').replace(/^((?:[NS][EW]?|[EW]) )?(\d+(?:st|nd|rd|th)) (?:St|Ave|Street|Avenue)(?= (?:[NS][EW]?|[EW])$|$)/i, '$1$2');
export function roadName(m) {
  const num = /^(?:State Route|State Highway|Washington State Route|US Highway|U\.?S\.? Route|Interstate|SR|US|I)[ -](\d+)/i, clean = (s) => { if (/^\d+\s*-\s*\d+$/.test(s || '')) return ''; /* house numbers typed in as a road name */ const x = s && num.exec(s); return x ? sayRef(/^i/i.test(s) ? 'I-' + x[1] : 'SR ' + x[1]) : brief(short(s || '')); };
  return /exit|fork|ramp/.test(m.type) ? (m.ref ? sayRef(m.ref) : clean(m.name || m.toward)) : clean(m.name) || (m.ref ? sayRef(m.ref) : '');
}

// the last thing he says: how much higher or lower than the start, or how high above sea level when that's about the same
const FEET = [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200, 1500, 1800, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500];
export const ending = (change, height) => { const near = (h) => FEET.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a)); return Math.abs(change) >= 40 ? `end.${change > 0 ? 'up' : 'down'}${near(Math.abs(change))}` : height < 25 ? 'end.sea0' : 'end.sea' + near(height); };

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// what he says at a turn, with or without which road it is
// "Just keep going" runs on into what comes next, so there the name waits until he's said which way he's facing
const runsOn = (s) => s.lead.length > 1 && /^start(\.home)?\.\d$/.test(s.lead[0].id);
export const lead = (s, names) => (s.last ? [...s.lead, ...(names && s.place ? [s.place] : []), s.last] : names && s.name && runsOn(s) ? [...s.lead, s.name] : names && (s.name || s.num) && s.lead.length ? [...(s.num && s.short ? [] : [s.lead[0]]), ...(s.num ? [s.num] : []), ...(s.name ? [s.name] : []), ...s.lead.slice(1)] : s.lead);
// the part he has to get out before the turn
export const main = (s, names) => { const L = lead(s, names); return runsOn(s) ? L : L.slice(0, L.length - Math.max(0, s.lead.length - 1)); };
// what he says between turns: with names on, how far it is, then the hills coming up to the next turn. "Half a mile more" only makes sense while driving
// "It's pretty flat through here" is only true once he's there. Said ahead of time it's "you'll go down the hill, and about two miles later, when it's pretty flat, you'll take a right"
export const beats = (s, names, driving) => {
  const hills = driving ? s.beats : s.beats.filter((x) => !x.here), J = s.join; if (J && !names) return [...J.gist, ...hills, ...(driving || !J.gist.length ? [] : [J.flat])];
  if (J) return [...J.gist, ...(driving ? [...J.ahead, ...[...s.dist.filter((x) => x.more), ...hills].sort((x, y) => x.d - y.d)] : hills)];
  return names && s.dist?.length ? [...s.dist.filter((x) => !x.more), ...[...s.dist.filter((x) => x.more && driving), ...hills].sort((x, y) => x.d - y.d)] : hills;
};
// a whole step the way he'd tell it before you set off, all in one go
export const tell = (s, names) => { let L = lead(s, names); if (names && s.pre) { const [a, ...rest] = s.alt ? [s.alt, ...L.slice(1)] : L; L = [s.pre, { ...a, text: a.text[0].toLowerCase() + a.text.slice(1) }, ...rest]; } return [...L, ...beats(s, names)]; };
// north, south, east, west when it's close to one, otherwise in between
export const compass = (h) => { h = (h % 360 + 360) % 360; const q = Math.round(h / 90), off = Math.abs(h - q * 90); return off <= 27 ? 'nesw'[q % 4] : ['ne', 'se', 'sw', 'nw'][Math.floor(h / 90) % 4]; };
function headingOver(route, a, b) { // compass bearing of the road between two distances, or null if it bends
  const at = (d) => { let lo = 1, hi = route.cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (route.cum[m] < d) lo = m + 1; else hi = m; } const t = Math.max(0, Math.min(1, (d - route.cum[lo - 1]) / ((route.cum[lo] - route.cum[lo - 1]) || 1))), p = route.pts[lo - 1], q = route.pts[lo]; return [(p[0] + (q[0] - p[0]) * t) * 75060, (p[1] + (q[1] - p[1]) * t) * 110950]; };
  const x = at(a), y = at((a + b) / 2), z = at(b), h = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI; return Math.abs(((h(y, z) - h(x, y)) % 360 + 540) % 360 - 180) > 24 ? null : h(x, z);
}

export function narrate(route, { phrases, fromHome = false, moving = false, onRoad = false, every = false, should = new Set(), places = new Set(), to = null, toHome = false, began = null, rnd = Math.random } = {}) {
  const P = smooth(route), used = {}, count = {}; for (const k in phrases) { const b = k.replace(/\.\d+$/, ''); count[b] = (count[b] || 0) + 1; }
  const say = (k) => { const n = count[k]; if (!n) throw new Error('no phrase ' + k); used[k] = (used[k] ?? (Math.round(route.dist) + k.length) % n - 1) + 1; const id = `${k}.${used[k] % n + 1}`; return { id, text: phrases[id] }; };
  const men = route.men.slice(), steps = [], bends = curves(route, P); let lastFar = -9, lastTip = -9, leans = 0;
  const bendBefore = (d, prevD, gap) => bends.findLast((c) => c.a > prevD && d - c.b > 15 && d - c.b < gap && c.ang > 30);
  const where = men.map((m, i) => { if (m.type !== 'turn') return 'plain'; const prevD = i ? men[i - 1].d : 0, c = context(P, m.d, prevD, m.beyond), b = c === 'plain' && !m.sharp && bendBefore(m.d, prevD, 230); return b ? (m.d - b.b < 80 ? 'bend' : 'curve') : c; }); // what the road is doing at each turn
  const D = route.drive?.length ? route.drive : [{ a: 0, v: 13 }], speed = (d) => D.findLast((x) => x.a <= d + 1)?.v || 9, secs = (a, b) => { let t = 0; for (let x = a; x < b; x += 25) t += Math.min(25, b - x) / speed(x); return t; };
  // where he starts describing the road: just the last stretch before the next turn, not every twist along the way. The game needs all of it
  const near = (a, b) => { const L = b - a, v = speed(b - Math.min(L / 2, 300)), W = Math.max(400, v * 45), far = Math.max(700, v * 80); if (every || L <= W * 1.4) return a; return L > far && features(P, b - W, b, 2).every((f) => f.k === 'flat') && !bends.some((c) => c.a >= b - W && c.b <= b) ? b - far : b - W; };
  const span = (a, b) => { let lo = 1e9, hi = -1e9; for (let x = a; x <= b; x += P.st) { const e = P.at(x); lo = Math.min(lo, e); hi = Math.max(hi, e); } return hi - lo; }; // feet between the lowest and highest point
  const leg = (i) => { // describe the ground from maneuver i to the next
    const from = i < 0 ? 0 : men[i].d, b = i + 1 < men.length ? men[i + 1].d : route.dist, a = near(from, b), L = b - a, part = !every, out = [], next = men[i + 1]; const m = i < 0 ? null : men[i]; if (m && m.type === 'ferry') return out; if (L < 70) return out;
    const fs = features(P, a, b, L < 500 ? 1 : part ? 2 : L < 1300 ? 3 : L < 4000 ? 4 : L < 30000 ? 5 : 6); let prev = null;
    fs.forEach((f, q) => {
      let k = f.k; const d = dirOf(/^(dip|bump|roll)/.test(k) ? 'flat' : k), pd = prev && !/^(dip|bump|roll)/.test(prev.k) ? dirOf(prev.k) : 0; const len = f.b - f.a;
      if (k === 'flat') k = len > 6000 ? 'flat.long' : prev && pd ? 'flat' : prev && !/^(dip|bump)/.test(prev.k) ? null : prev ? 'flat' : L < 220 ? null : 'flat.stay';
      else if (d && d === pd && !/long/.test(k + prev.k)) { const x = RANK[k.split('.')[1]] - RANK[prev.k.split('.')[1]]; k = (d > 0 ? 'up' : 'down') + (x > 0 ? '.more' : '.less'); }
      if (k) { const s = k === 'up.more' && RANK[f.k.split('.')[1]] - RANK[prev.k.split('.')[1]] < 2 ? { id: 'up.more.1', text: phrases['up.more.1'] } : k === 'flat.stay' && a > from ? { id: 'flat.stay.1', text: phrases['flat.stay.1'] } : say(k); out.push({ ...s, d: f.a, k: f.k, rise: f.rise, len, mid: f.mid, ...(k === 'flat.stay' && a - from > 200 && (span(from, a) > 30 || features(P, from, a, 3).some((x) => x.k !== 'flat')) ? { here: true } : {}) }); } prev = f;
    });
    // curves, worked in with the hills: "it'll curve to the left and it'll dip, and then straighten out"
    let cs = bends.filter((c) => c.a >= a && c.b <= b - 10 && c.a < b - 60), bends3 = [], at = next && where[i + 1] === 'bend' ? bendBefore(b, a, 230) : null; for (const c of cs) { const g = bends3[bends3.length - 1], p = g && g[g.length - 1]; if (p && c.a - p.b < 130 && p.dir !== c.dir && p.ang < 150 && c.ang < 150) g.push(c); else bends3.push([c]); }
    bends3 = bends3.map((g) => ({ g, a: g[0].a, b: g[g.length - 1].b, score: Math.max(...g.map((c) => c.score)) + g.length - 1 })).sort((p, q) => q.score - p.score).slice(0, part || L < 1300 ? 1 : L < 5000 ? 2 : L < 30000 ? 3 : 4).sort((p, q) => p.a - q.a); const heard = new Set(); let leant = false;
    for (const { g, a: ca, b: cb } of bends3) {
      if (at && g.includes(at) && (g.length > 1 || !/up|down|flat/.test(at.hill) || (at.hill === 'flat' && at.ang > 60))) continue; // the turn is right in that curve, so it won't straighten out first
      const c = g[0], last = at === c, key = g.length > 2 ? 'curve.many' : g.length === 2 ? 'curve.ess.' + c.dir : c.ang > 170 ? 'curve.loop.' + c.dir : `curve.${/up|down/.test(c.hill) && Math.abs(c.rise) / FT / (c.b - c.a) >= 0.05 ? 'steep' : ''}${c.hill}.${c.dir}`; if (heard.has(key) && /flat|many|ess/.test(key)) continue; heard.add(key);
      if (g.length === 1 && c.hill !== 'flat') { const w = out.findIndex((o) => o.len && /^(up|down|dip|bump)/.test(o.k) && !/long/.test(o.k) && Math.min(o.d + o.len, cb + 40) - Math.max(o.d, ca - 40) > 0.6 * o.len); if (w >= 0) out.splice(w, 1); } // the curve already says it
      const gentle = last && !/steep/.test(key) ? key + '.2' : /flat/.test(key) && `${key}.${c.ang < 48 ? 2 : 1}`; out.push({ ...(gentle ? { id: gentle, text: phrases[gentle] } : say(key)), d: ca, k: 'curve', to: cb, dir: c.dir, hill: g.length > 1 ? 'flat' : c.hill, turns: g.length, loop: c.ang > 170, rise: c.rise, mid: c.mid });
      if (g.length === 1 && c.lean && !leant && leans++ % 2 === 0 && (leant = true)) out.push({ ...say('tilt.' + c.dir), d: ca + 1, k: 'tilt' });
    }
    for (const s of route.spans) if (s.k === 'tunnel' && s.b - s.a > 250 && s.a >= a - 5 && s.a < b) out.push({ ...say('tunnel'), d: s.a, k: 'tunnel' }); else if (s.k === 'bridge' && s.b - s.a > 900 && s.a >= a - 5 && s.a < b) out.push({ ...say('bridge'), d: s.a, k: 'bridge' });
    const li = route.lights.filter((x) => x > a + 40 && x < b - 45); if (next && next.ctl === 'light' && li.length && L < 5000) out.push({ ...say('lights.' + Math.min(3, li.length > 3 ? 3 : li.length === 1 ? 1 : 2)), d: li[0], k: 'lights' });
    return out.sort((x, y) => x.d - y.d);
  };
  // how far to go: "go about half a mile", and nearer the turn on a long stretch, "go about half a mile more"
  const howFar = (i, hills) => {
    const a = i < 0 ? 0 : men[i].d, b = i + 1 < men.length ? men[i + 1].d : route.dist, L = b - a, out = []; if ((i >= 0 && men[i].type === 'ferry') || L < 122 || secs(a, b) < 14) return out;
    const [, k] = about(L); out.push({ ...say('dist.' + k), d: a, k: 'dist', to: b });
    const v = speed(b - Math.min(L / 2, 400)), fast = v > 20, wants = fast ? [L > 40000 && ['mi10'], L > 19000 && ['mi5'], L > 5200 && ['mi1', 'mi2']] : [L > 19000 && ['mi5'], L > 1400 && ['mi05', 'mi025']];
    const busy = hills.map((h) => { const u = speed(h.d), t = h.d - u * (h.k === 'curve' ? 7 : 3); return [t, t + u * (0.4 + h.text.length * 0.056)]; });
    for (const w of wants) if (w) { let best = null; w.forEach((q, n) => { for (const s of [0, -0.05, 0.05, -0.1, 0.1]) { const x = b - DIST[q] * (1 + s), u = speed(x), p = x - 3 * u, e = p + 2.2 * u; if (x - a < Math.max(500, L * 0.4)) continue; const cost = busy.reduce((c, [f, g]) => c + Math.max(0, Math.min(e, g) - Math.max(p, f)) / u, 0) + n * 0.4 + Math.abs(s) * 4; if (!best || cost < best.cost) best = { cost, q, x }; } }); if (best) out.push({ ...say('more.' + best.q), d: best.x, k: 'dist', to: b, more: true }); } // a spot where he isn't already talking about a hill
    return out;
  };
  const climb = (a, b) => { let u = 0, w = 0; for (let x = a + P.st; x <= b; x += P.st) { const e = P.at(x) - P.at(x - P.st); if (e > 0) u += e; else w -= e; } return { up: u, down: w }; };
  const push = (o, i) => { const a = i < 0 ? 0 : men[i].d, b = i + 1 < men.length ? men[i + 1].d : route.dist; o.beats = leg(i); o.dist = howFar(i, o.beats); o.d = a; o.len = b - a; o.elev = P.at(a); Object.assign(o, climb(a, b)); steps.push(o); };
  // which way to pull out: "just go out to the left", or "you'll be facing east", or both
  const way = compass(route.firstHeading), out = onRoad ? null : route.out, any = (k) => { const x = `${k}.${1 + Math.floor(rnd() * count[k])}`; return { id: x, text: phrases[x] }; }, dice = rnd(); let lastFace = -1;
  const begin = moving ? [say('start')] : !out ? (fromHome ? [say('start.home'), any('face.' + way)] : [any('start.face.' + way)]) : dice < 0.25 ? (fromHome ? [say('start.home'), any('face.' + way)] : [any('start.face.' + way)]) : [any((fromHome ? 'start.home.' : 'start.') + out), ...(dice < 0.6 ? [any('face.' + way)] : [])];
  push({ type: 'start', dir: out || 'straight', lead: begin, said: moving ? '' : roadName({ type: 'turn', name: route.first }) }, -1);
  men.forEach((m, i) => {
    const prevD = i ? men[i - 1].d : 0, lead = []; let ctx = 'plain';
    if (m.type === 'turn') { ctx = where[i]; lead.push(m.sharp ? say('turn.sharp.' + m.dir) : say(`turn.${ctx}.${m.ctl || 'none'}.${m.dir}`)); const nd = i + 1 < men.length ? men[i + 1].d : route.dist, g = nd - m.d > 110 ? (P.at(m.d + 110) - P.at(m.d + 20)) / FT / 90 * 100 : 0;
      const tip = Math.abs(g) > 3.4 && i - lastTip > 1 && !(g > 0 ? ['up', 'top'] : ['down', 'bottom']).includes(ctx), far = m.beyond && i - lastFar > 1 && !m.sharp && (ctx === 'plain' || ctx === 'flat' || ctx === 'curve' || ctx === 'bend' || (ctx === 'bottom' && m.beyond.rise > 0) || (ctx === 'top' && m.beyond.rise < 0)) && Math.abs(m.beyond.rise) >= 12;
      if (tip && (!far || Math.abs(g) > 5)) { lead.push(say(g > 0 ? 'tip.up' : 'tip.down')); lastTip = i; } // what the turn feels like
      else if (far) { lead.push(say(m.beyond.rise > 0 ? 'far.up' : 'far.down')); lastFar = i; }
      else if (nd - m.d > 140 && i - lastFace > 1 && rnd() < 0.2) { const h = headingOver(route, m.d + 25, m.d + 130); if (h != null) { lead.push(any('face.' + compass(h))); lastFace = i; } } }
    else if (m.type === 'exit') { ctx = context(P, m.d, prevD, null, 1500); if (ctx === 'plain' && bendBefore(m.d, prevD, 600)) ctx = 'curve'; const two = `exit.${ctx}.2`; lead.push(m.dir === 'left' ? say('exit.left') : m.exit && /top|bottom/.test(ctx) ? { id: two, text: phrases[two] } : say('exit.' + ctx)); }
    else if (m.type === 'fork') lead.push(say('fork.' + m.dir)); else if (m.type === 'ramp') lead.push(say('ramp.' + m.dir)); else lead.push(say(m.type));
    const num = m.exit && { id: 'exit/' + m.exit.toLowerCase(), text: `You'll take exit ${m.exit}.` };
    push({ type: m.type, ...(num ? { num, short: m.type === 'exit' && m.dir !== 'left' && /plain|up|down/.test(ctx) } : {}), dir: m.dir, ctl: m.ctl, ctx, lead, said: /ferry|uturn/.test(m.type) ? '' : roadName(m) }, i);
  });
  const h0 = began ?? P.at(0), h1 = P.at(route.dist); // after a missed turn, "where you started" is still where the trip began
  const end = { type: 'arrive', dir: route.side || 'straight', lead: [say(route.side ? 'arrive.' + route.side : 'arrive')], beats: [], dist: [], d: route.dist, len: 0, elev: h1, up: 0, down: 0, last: say(ending(h1 - h0, h1)) }; steps.push(end);
  const spot = every ? '' : toHome ? "You're home" : named(to) ? placeName(to.name) : ''; if (spot && places.has(placeSlug(spot))) end.place = { id: 'place/' + placeSlug(spot), text: spot + '.' }; // "that's it. Best Wok." Only names he's recorded, and never in the game, where it's the answer
  steps.forEach((s, i) => { // only the end of the stretch is flat: say what comes before it, and how far along that is
    const n = steps[i + 1], f = s.beats.find((x) => x.here), key = 'later.' + s.dist[0]?.id.split('.')[1]; if (!n || !f || !count[key] || n.type === 'ferry' || (n.ctx || 'plain') !== 'plain' || s.beats.some((x) => x !== f && x.k !== 'lights')) return;
    const put = (k) => ({ ...say(k), d: s.d, k: 'dist' }), rise = P.at(f.d) - P.at(s.d), x = features(P, s.d, f.d, 1), town = s.len < 9000 && s.len / secs(s.d, s.d + s.len) < 22; // on the freeway it's just "go twenty miles"
    const gist = !town ? [] : Math.abs(rise) >= 40 && Math.abs(rise) > 0.6 * span(s.d, f.d) ? [put(rise < 0 ? 'gist.down' : 'gist.up')] : x.length === 1 && /^(dip|bump|roll)/.test(x[0].k) ? [put(x[0].k)] : [];
    const end = n.type === 'arrive' ? (route.side ? 'there.' + route.side : 'there') : n.type === 'turn' ? 'close.' + n.dir : n.type === 'exit' && n.dir !== 'left' ? 'close.exit' : '', later = { ...put(key), join: true }, close = end && put(end); if (close) later.full = close.full = `${later.text} ${close.text}`;
    s.join = { gist, ahead: close ? [later, close] : s.dist.filter((q) => !q.more), flat: { id: 'flat.2', text: phrases['flat.2'], d: f.d, k: 'flat' } }; n.pre = later; if (n.type === 'arrive') n.alt = close;
  });
  let lastSaid = '', guessed = false; for (const s of steps) if (s.said) { if (s.said === lastSaid && s.type === 'fork') s.said = ''; else lastSaid = s.said; if (s.said) { const k = slug(s.said); guessed = !guessed && should.has(k) && s.type === 'turn' && rnd() < 0.6; s.name = guessed ? { id: 'should/' + k, text: `It should be ${s.said}.` } : { id: 'road/' + k, text: `That's ${s.said}.` }; } } // which road that is
  for (const s of steps) { s.named = tell(s, true).map((x) => x.text).join(' '); s.dad = tell(s, false).map((x) => x.text).join(' '); }
  let hi = 0, lo = 0; for (let i = 1; i < P.n; i++) { if (P.h[i] > P.h[hi]) hi = i; if (P.h[i] < P.h[lo]) lo = i; }
  return { steps, P, total: climb(0, route.dist), high: { d: hi * P.st, h: P.h[hi] }, low: { d: lo * P.st, h: P.h[lo] }, start: h0, end: h1 };
}
