// Turns a route's real elevation profile into the way Dad gives directions:
// dips, hills, "it'll flatten out", and what the hill is doing when you turn.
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

function context(P, d, prevD, beyond) { // what is the hill doing where you turn?
  const back = Math.max(prevD, d - 700); if (d - back < 60) return 'plain'; const h = P.at(d), near = P.at(Math.max(back, d - 130)); let lo = h, hi = h; for (let x = back; x < d; x += P.st) { const e = P.at(x); if (e < lo) lo = e; if (e > hi) hi = e; }
  const L = Math.min(130, d - back), g = (h - near) / FT / L * 100, more = beyond ? beyond.rise : 0;
  if (g > 2.4) return more > 9 ? 'up' : 'top'; if (g < -2.4) return more < -9 ? 'down' : 'bottom';
  if (hi - h > 22 && h - lo < 8) return L > 100 && more > -8 ? 'bottom' : 'plain'; if (h - lo > 22 && hi - h < 8 && more < 8) return 'top';
  if ((hi - h > 14 || h - lo > 14) && Math.abs(g) < 1.4) return 'flat'; return 'plain';
}
const r10 = (x) => Math.max(10, Math.round(Math.abs(x) / 10) * 10).toLocaleString('en-US');
export const miles = (m) => (m < 160 ? Math.max(50, Math.round(m * FT / 50) * 50) + ' ft' : (m / MI).toFixed(m < 16000 ? 1 : 0) + ' mi');
const SHORT = [[/\bNortheast\b/g, 'NE'], [/\bNorthwest\b/g, 'NW'], [/\bSoutheast\b/g, 'SE'], [/\bSouthwest\b/g, 'SW'], [/\bNorth\b/g, 'N'], [/\bSouth\b/g, 'S'], [/\bEast\b/g, 'E'], [/\bWest\b/g, 'W'], [/\bStreet\b/g, 'St'], [/\bAvenue\b/g, 'Ave'], [/\bRoad\b/g, 'Rd'], [/\bBoulevard\b/g, 'Blvd'], [/\bDrive\b/g, 'Dr'], [/\bPlace\b/g, 'Pl'], [/\bLane\b/g, 'Ln'], [/\bCourt\b/g, 'Ct'], [/\bParkway\b/g, 'Pkwy'], [/\bHighway\b/g, 'Hwy']];
export const short = (s) => SHORT.reduce((q, [a, b]) => q.replace(a, b), s || '');

export function narrate(route, { phrases, fromHome = false, destination = 'your spot' } = {}) {
  const P = smooth(route), used = {}, count = {}; for (const k in phrases) { const b = k.replace(/\.\d+$/, ''); count[b] = (count[b] || 0) + 1; }
  const say = (k) => { const n = count[k]; if (!n) throw new Error('no phrase ' + k); used[k] = (used[k] ?? (Math.round(route.dist) + k.length) % n - 1) + 1; const id = `${k}.${used[k] % n + 1}`; return { id, text: phrases[id] }; };
  const men = route.men.slice(), steps = []; let lastFar = -9;
  const leg = (i) => { // describe the ground from maneuver i to the next
    const a = i < 0 ? 0 : men[i].d, b = i + 1 < men.length ? men[i + 1].d : route.dist, L = b - a, out = [], next = men[i + 1]; const m = i < 0 ? null : men[i]; if (m && m.type === 'ferry') return out; if (L < 70) return out;
    const fs = features(P, a, b, L < 500 ? 1 : L < 1300 ? 3 : L < 4000 ? 4 : L < 30000 ? 5 : 6); let prev = null;
    fs.forEach((f, q) => {
      let k = f.k; const d = dirOf(/^(dip|bump|roll)/.test(k) ? 'flat' : k), pd = prev && !/^(dip|bump|roll)/.test(prev.k) ? dirOf(prev.k) : 0; const len = f.b - f.a;
      if (k === 'flat') k = len > 6000 ? 'flat.long' : prev && pd ? 'flat' : prev && !/^(dip|bump)/.test(prev.k) ? null : prev ? 'flat' : L < 220 ? null : 'flat.stay';
      else if (d && d === pd && !/long/.test(k + prev.k)) { const x = RANK[k.split('.')[1]] - RANK[prev.k.split('.')[1]]; k = (d > 0 ? 'up' : 'down') + (x > 0 ? '.more' : '.less'); }
      if (k) { const s = k === 'up.more' && RANK[f.k.split('.')[1]] - RANK[prev.k.split('.')[1]] < 2 ? { id: 'up.more.1', text: phrases['up.more.1'] } : say(k); out.push({ ...s, d: f.a, k: f.k, rise: f.rise, len, mid: f.mid }); } prev = f;
    });
    for (const s of route.spans) if (s.k === 'tunnel' && s.b - s.a > 250 && s.a >= a - 5 && s.a < b) out.push({ ...say('tunnel'), d: s.a, k: 'tunnel' }); else if (s.k === 'bridge' && s.b - s.a > 900 && s.a >= a - 5 && s.a < b) out.push({ ...say('bridge'), d: s.a, k: 'bridge' });
    const li = route.lights.filter((x) => x > a + 40 && x < b - 45); if (next && next.ctl === 'light' && li.length && L < 5000) out.push({ ...say('lights.' + Math.min(3, li.length > 3 ? 3 : li.length === 1 ? 1 : 2)), d: li[0], k: 'lights' });
    return out.sort((x, y) => x.d - y.d);
  };
  const climb = (a, b) => { let u = 0, w = 0; for (let x = a + P.st; x <= b; x += P.st) { const e = P.at(x) - P.at(x - P.st); if (e > 0) u += e; else w -= e; } return { up: u, down: w }; };
  const push = (o, i) => { const a = i < 0 ? 0 : men[i].d, b = i + 1 < men.length ? men[i + 1].d : route.dist; o.beats = leg(i); o.d = a; o.len = b - a; o.elev = P.at(a); Object.assign(o, climb(a, b)); steps.push(o); };
  push({ type: 'start', dir: 'straight', lead: [say(fromHome ? 'start.home' : 'start')], road: short(route.first) }, -1);
  men.forEach((m, i) => {
    const prevD = i ? men[i - 1].d : 0, lead = []; let ctx = 'plain';
    if (m.type === 'turn') { ctx = context(P, m.d, prevD, m.beyond); lead.push(m.sharp ? say('turn.sharp.' + m.dir) : say(`turn.${ctx}.${m.ctl || 'none'}.${m.dir}`)); if (m.beyond && i - lastFar > 1 && !m.sharp && (ctx === 'plain' || ctx === 'flat' || (ctx === 'bottom' && m.beyond.rise > 0) || (ctx === 'top' && m.beyond.rise < 0)) && Math.abs(m.beyond.rise) >= 12) { lead.push(say(m.beyond.rise > 0 ? 'far.up' : 'far.down')); lastFar = i; } }
    else if (m.type === 'exit') { ctx = context(P, m.d, prevD, null); lead.push(m.dir === 'left' ? say('exit.left') : say('exit.' + ctx)); }
    else if (m.type === 'fork') lead.push(say('fork.' + m.dir)); else if (m.type === 'ramp') lead.push(say('ramp.' + m.dir)); else lead.push(say(m.type));
    push({ type: m.type, dir: m.dir, ctl: m.ctl, ctx, lead, road: m.ref || short(m.name) }, i);
  });
  const h0 = P.at(0), h1 = P.at(route.dist), df = h1 - h0; const end = { type: 'arrive', dir: route.side || 'straight', lead: [say(route.side ? 'arrive.' + route.side : 'arrive'), say(df > 50 ? 'end.higher' : df < -50 ? 'end.lower' : 'end.same')], beats: [], d: route.dist, len: 0, elev: h1, up: 0, down: 0, road: destination }; steps.push(end);
  for (const s of steps) { s.dad = [...s.lead, ...s.beats].map((x) => x.text).join(' '); s.plain = plain(s, destination); }
  let hi = 0, lo = 0; for (let i = 1; i < P.n; i++) { if (P.h[i] > P.h[hi]) hi = i; if (P.h[i] < P.h[lo]) lo = i; }
  return { steps, P, total: climb(0, route.dist), high: { d: hi * P.st, h: P.h[hi] }, low: { d: lo * P.st, h: P.h[lo] }, start: h0, end: h1 };
}

// the "elevation as a supplement" version: street names plus feet
function plain(s, destination) {
  const on = s.road ? ` onto ${s.road}` : '', at = s.ctl === 'light' ? ' at the light' : s.ctl === 'stop' ? ' at the stop sign' : '', W = { bottom: 'At the bottom of the hill, ', top: 'At the top of the hill, ', up: 'Partway up the hill, ', down: 'Partway down the hill, ', flat: 'Where it flattens out, ' }[s.ctx] || '';
  const cap = (x) => x[0].toUpperCase() + x.slice(1); let t;
  if (s.type === 'start') t = s.road ? `Start on ${s.road}` : 'Start driving'; else if (s.type === 'turn') t = cap(`${W}turn ${s.dir}${at}${on}`); else if (s.type === 'exit') t = cap(`${W}take the exit${s.dir === 'left' ? ' on the left' : ''}${s.road ? ' for ' + s.road : ''}`); else if (s.type === 'ramp') t = `${s.dir === 'straight' ? 'Get' : cap(s.dir) + ' turn'} onto ${s.road || 'the freeway'}`; else if (s.type === 'fork') t = `Keep ${s.dir === 'middle' ? 'to the middle' : s.dir}${s.road ? ' for ' + s.road : ''}`; else if (s.type === 'uturn') t = `Make a U-turn${at}`; else if (s.type === 'ferry') t = `Board the ${s.road || 'ferry'}`; else if (s.type === 'offferry') t = `Drive off the ferry${on}`; else t = `Arrive at ${destination}${s.dir !== 'straight' ? ', on the ' + s.dir : ''}`;
  const e = s.beats.map((b) => { const r = r10(b.rise || 0), k = b.k; if (/^up/.test(k)) return `climb ${r} ft`; if (/^down/.test(k)) return `drop ${r} ft`; if (/^dip/.test(k)) return `dip ${r10(b.mid)} ft and come back up`; if (/^bump/.test(k)) return `go over a ${r10(b.mid)} ft rise`; if (k === 'flat') return 'level out'; if (k === 'roll') return 'roll up and down'; if (k === 'tunnel') return 'go through the tunnel'; if (k === 'bridge') return 'cross the bridge'; return null; }).filter(Boolean);
  const u = e.filter((x, i) => x !== e[i - 1]); return t + '.' + (u.length ? ' ' + cap(u.length > 1 ? u.slice(0, -1).join(', ') + ', then ' + u[u.length - 1] : u[0]) + '.' : '');
}
