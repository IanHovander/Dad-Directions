import { Roads, Search } from './engine.js';
import { narrate, smooth, features } from './narrator.js';
let R, S, phrases, should, places, ready;
const base = new URL('../data/', import.meta.url);
async function load(name, size, tick) {
  const r = await fetch(new URL(name, base)); if (!r.ok) throw new Error(`Could not load ${name}`); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tick(Math.min(n, size)); }
  const b = new Blob(parts), h = new Uint8Array(await b.slice(0, 2).arrayBuffer()); // some hosts already unzip .gz files
  return h[0] === 0x1f && h[1] === 0x8b ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b.arrayBuffer();
}
function init() {
  return ready ||= (async () => {
    const got = {}, sizes = { 'roads.bin.gz': 5.2e6, 'places.bin.gz': 2.05e6, 'addr.bin.gz': 3.4e6 }, all = Object.values(sizes).reduce((a, b) => a + b), t = (k) => (v) => { got[k] = v; postMessage({ progress: Object.values(got).reduce((a, b) => a + b, 0) / all }); };
    const ph = fetch(new URL('../voice/phrases.json', base)).then((r) => r.json()), sh = fetch(new URL('../voice/should.json', base)).then((r) => (r.ok ? r.json() : [])).catch(() => []), pl = fetch(new URL('../voice/places.json', base)).then((r) => (r.ok ? r.json() : [])).catch(() => []), ex = fetch(new URL('exits.json', base)).then((r) => r.json()).catch(() => ({})); const [a, b, c] = await Promise.all(Object.entries(sizes).map(([k, s]) => load(k, s, t(k)))); R = new Roads(a); R.exits = await ex; S = new Search(b, c); phrases = await ph; should = new Set(await sh); places = new Set(await pl); return true;
  })();
}
// a place is reached from the road in its address; where you are now, or a dropped pin, is just the nearest road
const ends = (p, h) => { if (p.me || h != null || p.cat === 'pin') { const s = R.snap(p.lng, p.lat, h); return s ? [s] : []; } const st = S.streetOf(p); return R.access(p, st, p.cat !== 'address' && !/^\d{1,5}[a-z]?\s+\S/i.test(p.name || '')); };
function plan(a, b, mode, o = {}) {
  const A = ends(a, o.heading), B = ends(b); if (!A.length || !B.length) return null; const r = R.route(A, B, mode, o.heading ?? null); if (!r) return null;
  const n = narrate(r, { phrases, fromHome: !!o.fromHome, moving: o.heading != null, onRoad: !!a.me && A[0].m < 25, every: !!o.every, should, places, to: b, toHome: !!o.toHome, began: o.began }); const P = n.P; const { ...route } = r; delete route.pd; delete route.pe;
  return { ...route, mode, steps: n.steps, prof: { h: P.h, st: P.st }, total: n.total, high: n.high, low: n.low, start: n.start, end: n.end, from: a, to: b, toHome: !!o.toHome };
}
// how recognisable is this route from its hills alone? 0..1
function character(p) {
  const f = p.steps.flatMap((s) => s.beats).map((b) => b.k).filter((k) => k !== 'lights' && k !== 'tilt'), hill = f.filter((k) => !/^flat|roll/.test(k)), kinds = new Set(hill).size, range = p.high.h - p.low.h, flat = f.length ? 1 - hill.length / f.length : 1, turns = p.steps.filter((s) => s.ctx && s.ctx !== 'plain').length;
  return Math.min(1, kinds / 5) * 0.35 + Math.min(1, range / 300) * 0.3 + (1 - flat) * 0.15 + Math.min(1, turns / 2) * 0.2;
}
const shape = (p) => { const n = 40, o = []; for (let i = 0; i < n; i++) o.push(p.prof.h[Math.round(i * (p.prof.h.length - 1) / (n - 1))] - p.prof.h[0]); return o; };
const differ = (a, b) => { const x = shape(a), y = shape(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / x.length); };
const FUN = /^(park|high_school|middle_school|elementary_school|library|shopping_mall|golf_course|museum|hospital|beach|lake|college_university|stadium_arena|marina|community_center|warehouse_club|movie_theater|fire_station|coffee_shop|state_park|skate_park|zoo|farmers_market)$/;
const milesOf = (a, b) => Math.hypot((a.lng - b.lng) * 75060, (a.lat - b.lat) * 110950) / 1609.344;
function puzzle({ center, radius, min, max, choices = 1, avoid = [] }) {
  const pool = []; for (let i = 0; i < S.px.length; i++) { const x = S.px[i] / 1e5, y = S.py[i] / 1e5; if (milesOf({ lng: x, lat: y }, center) < radius && FUN.test(S.cats[S.pc[i]]) && S.pn[i].length < 40) pool.push({ name: S.pn[i], sub: S.pcities[S.pcity[i]], lng: x, lat: y, cat: S.cats[S.pc[i]] }); }
  const pick = () => pool[Math.floor(Math.random() * pool.length)], good = [], t0 = performance.now(); let tries = 0;
  while (tries++ < 500 && good.length < (choices > 1 ? 26 : 8) && !(performance.now() - t0 > 2500 && good.length >= choices * 3)) { const a = pick(), b = pick(), d = milesOf(a, b); if (d < min || d > max || avoid.includes(a.name) || a.name === b.name) continue; const p = plan(a, b, 0, { every: true }); if (!p || p.dist > max * 1609 * 1.8 || p.steps.length > 9 || p.steps.length < 3 || p.steps.some((s) => s.type === 'ferry')) continue; p.score = character(p); if (p.score > 0.5) good.push(p); }
  good.sort((a, b) => b.score - a.score); if (!good.length) return null; const ans = good[Math.floor(Math.random() * Math.min(4, good.length))]; if (choices === 1) return { answer: ans, options: [ans] };
  const opts = [ans]; for (const p of good.slice().sort(() => Math.random() - 0.5)) { if (opts.length >= choices) break; if (opts.every((q) => differ(p, q) > 38 && milesOf(p.from, q.from) > 0.5)) opts.push(p); }
  opts.sort(() => Math.random() - 0.5); return { answer: ans, options: opts, index: opts.indexOf(ans) };
}
function height(p) { const s = R.snap(p.lng, p.lat, null, 4000); if (!s) return null; const h = R.elevs(s.e), x = s.f * (h.length - 1), i = Math.min(h.length - 2, Math.floor(x)); return { h: h[i] + (h[i + 1] - h[i]) * (x - i), m: s.m, road: R.names[R.name[s.e]] }; }
const API = { init, search: (q, near, n) => S.find(q, near, n), plan, puzzle, height, nearest: (p) => S.nearest(p.lng, p.lat) };
onmessage = async ({ data: { id, fn, args } }) => { try { await init(); postMessage({ id, ok: await API[fn](...args) }); } catch (e) { console.error(e); postMessage({ id, err: String(e.message || e) }); } };
