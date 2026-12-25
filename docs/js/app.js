import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { Protocol, PMTiles } from '../vendor/pmtiles.mjs';
import { style, addImages, gradeColor } from './mapstyle.js';
import { I, man, catIcon } from './icons.js';
import { profile, ft, heightAt, gradeAt } from './chart.js';
import { Voice } from './voice.js';
import { miles, short, lead, beats } from './narrator.js';
import { named } from './place.js';
import { Decode } from './decode.js';
import { Nav } from './nav.js';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SCHOOL = { lng: -122.1522, lat: 47.6076 }, REACH = 75;
export const milesBetween = (a, b) => Math.hypot((a.lng - b.lng) * 75060, (a.lat - b.lat) * 110950) / 1609.344;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ubw.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ubw.' + k, JSON.stringify(v)); } catch {} } };

// ---- background worker: roads, search, narration ----
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), waits = new Map(); let seq = 0;
worker.onmessage = ({ data }) => { if (data.progress != null) { $('loadbar').style.width = 4 + data.progress * 96 + '%'; return; } const w = waits.get(data.id); waits.delete(data.id); if (data.err) w?.[1](new Error(data.err)); else w?.[0](data.ok); };
worker.onerror = () => { $('loadmsg').textContent = "This didn't load. Check your connection and reload the page."; };
export const ask = (fn, ...args) => new Promise((ok, no) => { waits.set(++seq, [ok, no]); worker.postMessage({ id: seq, fn, args }); });

export const app = { view: 'explore', me: null, home: store.get('home', null), voice: new Voice(), names: store.get('names', true), store, from: null, to: null, place: null, plans: [], plan: null };
app.voice.mode = store.get('voice', 'dad');
let ours = location.hash; if (!history.state) history.replaceState({ base: 1 }, '');
const deeper = () => { if (!history.state?.in) history.pushState({ in: 1 }, ''); };
export function setHash(h) { history.replaceState(history.state, '', location.pathname + location.search + (h ? '#' + h : '')); ours = location.hash; }
export function setView(v) { if (v !== 'explore') deeper(); app.view = v; document.body.dataset.view = v; $('sheet').classList.remove('tall'); }
export const isPhone = () => innerWidth <= 760;
let toastT; export function toast(m, ms = 4200) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => ($('toast').hidden = true), ms); }

// ---- map ----
const proto = new Protocol(); maplibregl.addProtocol('pmtiles', proto.tile);
{ // Read the map file in small pieces. If a web host can't do that, load it once and slice it here.
  const url = new URL('../data/map.pmtiles', import.meta.url).href; let whole = null;
  proto.add(new PMTiles({ getKey: () => url, async getBytes(o, n) {
    if (!whole) { const r = await fetch(url, { headers: { range: `bytes=${o}-${o + n - 1}` } }); if (r.status === 206) return { data: await r.arrayBuffer() }; if (!r.ok) throw new Error(`Map file: ${r.status}`); whole ||= r.blob(); }
    return { data: await (await whole).slice(o, o + n).arrayBuffer() };
  } }));
}
maplibregl.setWorkerUrl?.(new URL('../vendor/maplibre-gl-worker.mjs', import.meta.url).href);
let contours = null;
try { const dem = new window.mlcontour.DemSource({ url: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', encoding: 'terrarium', maxzoom: 13, worker: true }); dem.setupMaplibre(maplibregl); contours = dem.contourProtocolUrl({ multiplier: 3.28084, thresholds: { 10: [500, 2500], 11: [200, 1000], 12: [100, 500], 13: [40, 200], 14: [20, 100], 15: [20, 100] }, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours' }); } catch (e) { console.warn('No contour lines:', e); }
const st = style(contours), circle = []; for (let i = 0; i <= 120; i++) { const a = i / 60 * Math.PI, r = REACH * 1609.344; circle.push([SCHOOL.lng + r * Math.cos(a) / 75060, SCHOOL.lat + r * Math.sin(a) / 110950]); }
st.sources.reach = { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circle } } };
const start = app.home || SCHOOL;
export const map = app.map = new maplibregl.Map({ container: 'map', style: st, center: [start.lng, start.lat], zoom: 13, minZoom: 6.5, maxZoom: 19, maxBounds: [[-125.6, 45.7], [-118.7, 49.5]], attributionControl: false, maxPitch: 75, canvasContextAttributes: { antialias: true } });
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right'); map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 90 }), isPhone() ? 'bottom-left' : 'bottom-right');
map.on('error', (e) => console.warn('map:', e.error?.message || e));
const mapReady = new Promise((r) => { map.once('style.load', () => { addImages(map); routeLayers(); r(); }); });
map.once('load', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
function routeLayers() {
  const empty = { type: 'FeatureCollection', features: [] }, before = 'roadn2', W = (a, b) => ['interpolate', ['linear'], ['zoom'], 9, a, 16, b];
  map.addSource('alt', { type: 'geojson', data: empty }); map.addSource('route', { type: 'geojson', data: empty, lineMetrics: true });
  map.addLayer({ id: 'alt', type: 'line', source: 'alt', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['coalesce', ['get', 'color'], '#6f7a70'], 'line-width': W(4, 9), 'line-opacity': ['coalesce', ['get', 'op'], 0.6] } }, before);
  map.addLayer({ id: 'route0', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1d2a22', 'line-width': W(8, 16) } }, before);
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-width': W(5, 11), 'line-gradient': ['step', ['line-progress'], '#8b8f86', 1, '#8b8f86'] } }, before);
}
const line = (pts, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: pts } });
let wantRoute, wantAlts; // asked for before the map was ready
export function drawRoute(p) { // each stretch coloured by how steep it is
  const src = map.getSource('route'); wantRoute = p; if (!src) { mapReady.then(() => wantRoute === p && drawRoute(p)); return; } if (!p) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
  const n = Math.min(220, Math.max(12, Math.round(p.dist / 60))), g = ['step', ['line-progress'], gradeColor(gradeAt(p.prof, 0))]; let last = g[2]; for (let i = 1; i < n; i++) { const c = gradeColor(gradeAt(p.prof, (i + 0.5) / n * p.dist)); if (c !== last) { g.push(i / n, c); last = c; } } if (g.length < 4) g.push(1, last);
  src.setData(line(p.pts)); map.setPaintProperty('route', 'line-gradient', g);
}
export const drawAlts = (list) => { wantAlts = list; const src = map.getSource('alt'); if (!src) { mapReady.then(() => wantAlts === list && drawAlts(list)); return; } src.setData({ type: 'FeatureCollection', features: list.map((p) => line(p.pts, { color: p.color, op: p.op })) }); };
export function fit(pts, max = 16) { const b = new maplibregl.LngLatBounds(); pts.forEach((p) => b.extend(p)); const ph = isPhone(); map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.fitBounds(b, { padding: ph ? { top: 90, left: 44, right: 92, bottom: Math.min(innerHeight * 0.52, 480) } : { top: 70, left: 460, right: 90, bottom: 70 }, maxZoom: max, duration: 700 }); }
export const pinEl = (color, txt = '') => { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = `<svg viewBox="0 0 34 42"><path d="M17 41C28 27 32 22 32 15.500A15 15 0 0 0 2 15.500C2 22 6 27 17 41z" fill="${color}" stroke="#fff" stroke-width="2"/>${txt ? `<text x="17" y="22" text-anchor="middle" font-size="17" font-weight="800" fill="#fff" font-family="Overpass">${txt}</text>` : '<circle cx="17" cy="15.500" r="5" fill="#fff"/>'}</svg>`; return e; };
export const marker = (p, el, anchor = 'bottom') => new maplibregl.Marker({ element: el, anchor }).setLngLat([p.lng, p.lat]).addTo(map);
const marks = {}; export const mark = (k, p, el, anchor) => { marks[k]?.remove(); marks[k] = p ? marker(p, el, anchor) : null; return marks[k]; };

// ---- sheet ----
const sheet = $('sheet'); export function openSheet(html) { sheet.innerHTML = '<div class="grab"></div>' + html; sheet.hidden = false; sheet.scrollTop = 0; }
let gy = null; sheet.addEventListener('pointerdown', (e) => { if (e.target.closest('.grab')) gy = e.clientY; }); addEventListener('pointerup', (e) => { if (gy == null) return; const d = e.clientY - gy; gy = null; if (Math.abs(d) < 8) sheet.classList.toggle('tall'); else sheet.classList.toggle('tall', d < 0); });
sheet.addEventListener('scroll', () => { if (isPhone() && sheet.scrollTop > 30) sheet.classList.add('tall'); }, { passive: true });

// ---- explore ----
export function explore() { setView('explore'); sheet.hidden = true; $('results').hidden = true; $('q').value = ''; $('qClear').hidden = true; mark('place'); mark('a'); mark('b'); mark('scrub'); drawRoute(null); drawAlts([]); app.plan = null; app.place = null; app.voice.stop(); setHash(''); chips(); }
const near = () => { const c = map.getCenter(); return [c.lng, c.lat]; };
function chips() {
  const list = [app.home && { t: 'Home', i: I.home, f: () => showPlace(app.home) }, { t: 'Decode Dad', i: I.quiz, hot: 1, f: () => decode.open() }, { t: 'Food', i: I.food, q: 'restaurant' }, { t: 'Groceries', i: I.cart, q: 'market' }, { t: 'Parks', i: I.tree, q: 'park' }, { t: 'Gas', i: I.gas, q: 'chevron' }].filter(Boolean);
  $('chips').innerHTML = ''; for (const c of list) { const b = document.createElement('button'); b.className = 'chip' + (c.hot ? ' hot' : ''); b.innerHTML = c.i + `<span>${esc(c.t)}</span>`; b.onclick = c.f || (() => { $('q').value = c.t; $('qClear').hidden = false; suggest(c.q, $('results'), showPlace); }); $('chips').append(b); }
}
const dist = (m) => (m < 0.1 ? 'here' : m < 10 ? m.toFixed(1) + ' mi' : Math.round(m) + ' mi');
let sN = 0; async function suggest(q, box, pick, { extras = true } = {}) {
  const n = ++sN; let list; if (!q.trim()) { list = [app.me && extras && { ...app.me, name: 'Your location', sub: '', cat: 'pin', me: 1 }, app.home && { ...app.home, sub: 'Home', cat: 'home' }, ...store.get('recent', [])].filter(Boolean).slice(0, 7); } else list = await ask('search', q, near(), 8); if (n !== sN) return;
  box.innerHTML = ''; box.hidden = false; if (!list.length) { box.innerHTML = q.trim() ? `<div class="none">Dad's never heard of it. Try the street address, or press and hold on the map.</div>` : `<div class="none">Try a place, a street, or an address.</div>`; return; }
  for (const r of list) { const b = document.createElement('button'); b.className = 'res'; b.innerHTML = `<span class="i">${r.cat === 'home' ? I.home : r.me ? I.loc : r.recent ? I.clock : catIcon(r.cat || '')}</span><span class="t"><b>${esc(r.name)}</b><small>${esc(r.sub || (r.cat || '').replace(/_/g, ' '))}</small></span><span class="d">${r.mi != null ? dist(r.mi) : ''}</span>`; b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => { box.hidden = true; if (q.trim()) store.set('recent', [{ ...r, recent: 1, mi: undefined }, ...store.get('recent', []).filter((x) => x.name !== r.name || x.sub !== r.sub)].slice(0, 6)); pick(r); }; box.append(b); }
}
function wire(inp, box, pick, o) { let t; inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => suggest(inp.value, box, pick, o), 90); }); inp.addEventListener('focus', () => { inp.select?.(); suggest(inp.dataset.set === inp.value ? '' : inp.value, box, pick, o); }); inp.addEventListener('keydown', (e) => { const bs = [...box.querySelectorAll('.res')], i = bs.findIndex((b) => b.classList.contains('on')); if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); if (i >= 0) bs[i].click(); else suggest(inp.value, box, pick, o).then(() => box.querySelector('.res')?.click()); inp.blur(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[i]?.classList.remove('on'); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.classList.add('on'); } else if (e.key === 'Escape') { box.hidden = true; inp.blur(); } }); inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) box.hidden = true; }, 160)); }

const inReach = (p) => milesBetween(p, SCHOOL) <= REACH;
export async function showPlace(p, move = true) {
  setView('place'); app.place = p; drawRoute(null); drawAlts([]); mark('a'); mark('b'); mark('scrub'); $('results').hidden = true; $('q').value = p.name; $('qClear').hidden = false; mark('place', p, pinEl('#c4441c')); if (move) map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), p.cat === 'city' ? 12 : 15), padding: isPhone() ? { bottom: innerHeight * 0.4 } : { left: 400, bottom: 0 }, duration: 900 });
  const ref = app.home || app.me, [h, r] = await Promise.all([ask('height', p), ref ? ask('height', ref) : null]); if (app.place !== p) return; const df = h && r ? Math.round((h.h - r.h) / 10) * 10 : null, who = app.home ? 'the house' : 'where you are';
  openSheet(`<button class="ic x" id="px" aria-label="Close">${I.close}</button><h1>${esc(p.name)}</h1><div class="sub">${esc([p.sub, p.cat && !/^(pin|address|street|home)$/.test(p.cat) ? p.cat.replace(/_/g, ' ') : ''].filter(Boolean).join(', '))}</div>
  ${h ? `<div class="elev"><b>${ft(h.h)}</b><span>${df == null ? 'above sea level' : Math.abs(df) < 20 ? `About as high up as ${who}.` : `${Math.abs(df).toLocaleString('en-US')} ft ${df > 0 ? 'higher up' : 'lower down'} than ${who}.`}</span></div>` : ''}
  <div class="acts"><button class="btn pri" id="pd">${I.dir}Directions</button><button class="btn" id="ph">${I.home}${app.home && app.home.lng === p.lng && app.home.lat === p.lat ? 'This is home' : 'Set as home'}</button><button class="btn" id="ps">${I.share}Share</button></div>${inReach(p) ? '' : `<p class="note">That's more than ${REACH} miles from Sammamish High School. Dad doesn't know the roads out there.</p>`}`);
  $('px').onclick = explore; $('pd').onclick = () => directions(app.home && app.home.lng === p.lng ? null : undefined, p); $('ps').onclick = () => share(p); $('ph').onclick = () => { app.home = { name: p.cat === 'pin' ? 'Home' : p.name, sub: p.sub || '', lng: p.lng, lat: p.lat, cat: 'home' }; store.set('home', app.home); toast('Got it. That\'s the house.'); homeMark(); showPlace(p, false); };
}
function homeMark() { if (!app.home) return mark('home'); const e = document.createElement('div'); e.className = 'letter'; e.style.background = '#24503c'; e.innerHTML = I.home; e.querySelector('svg').style.width = '18px'; e.style.paddingTop = 0; mark('home', app.home, e, 'center').getElement().onclick = (ev) => { ev.stopPropagation(); if (app.view !== 'nav' && app.view !== 'decode') showPlace(app.home); }; }
async function share(p) { const u = `${location.origin}${location.pathname}#to=${p.lat.toFixed(5)},${p.lng.toFixed(5)},${encodeURIComponent(p.name)}`; try { if (navigator.share) await navigator.share({ title: p.name, url: u }); else { await navigator.clipboard.writeText(u); toast('Link copied.'); } } catch {} }

// ---- directions ----
const HERE = () => (app.me ? { ...app.me, name: 'Your location', me: 1 } : null);
export function directions(from, to) {
  if (from === undefined) from = HERE() || app.home || null; app.from = from; app.to = to ?? null; setView('route'); $('results').hidden = true; mark('place'); $('panel').insertBefore($('results'), null); app.voice.preload([]); app.plans = []; app.plan = null; planSheet(); if (!app.from && app.to) locate(true).then((p) => { if (p && !app.from && app.view === 'route') { app.from = HERE(); compute(); } }); compute();
}
const MODES = [['Fastest', 'the way anybody would go'], ['Flattest', 'fewest hills'], ["Dad's favorite", 'as many hills as he can find']];
async function compute() { planSheet(); if (!app.from || !app.to) { focusEnd(app.from ? 'eb' : 'ea'); return; } const a = app.from, b = app.to, atHome = (p) => !!app.home && milesBetween(p, app.home) < 0.12, fromHome = atHome(a), toHome = b === app.home || b.cat === 'home' || (!named(b) && atHome(b)); for (const p of [a, b]) if (!inReach(p)) { app.err = `${p.name} is more than ${REACH} miles from Sammamish High School. Dad only does directions around home.`; planSheet(); return; }
  app.err = null; try { const ps = await Promise.all([0, 1, 2].map((m) => ask('plan', a, b, m, { fromHome, toHome }))); if (a !== app.from || b !== app.to) return; if (!ps[0]) app.err = "Dad can't find a road between those two."; app.plans = ps.filter(Boolean); app.plan = app.plans[0] || null; } catch (e) { app.err = 'Something went wrong working that out. Try again.'; } planSheet(); showPlan(true); }
const focusEnd = (id) => { if (!isPhone()) $(id)?.focus(); };
export const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60 ? (m % 60) + ' min' : ''}`; };
const same = (p, q) => p !== q && Math.abs(p.dist - q.dist) < 30 && Math.abs(p.total.up - q.total.up) < 12;
let chart; function planSheet() {
  const p = app.plan, tall = sheet.classList.contains('tall'), top = p ? 0 : 0;
  openSheet(`<button class="ic x" id="rx" aria-label="Close directions">${I.close}</button><div class="ends"><i class="dot"></i><input id="ea" placeholder="From where?" aria-label="Starting point" autocomplete="off" spellcheck="false" value="${esc(app.from?.name || '')}"><button class="ic swap" id="sw" aria-label="Swap start and end">${I.swap}</button><i class="dot b"></i><input id="eb" placeholder="To where?" aria-label="Destination" autocomplete="off" spellcheck="false" value="${esc(app.to?.name || '')}"></div><div id="eres" hidden style="margin:0 -18px 10px"></div>
  ${app.err ? `<p class="note">${esc(app.err)}</p>` : ''}${!p && !app.err && app.from && app.to ? '<p class="note">Thinking about the hills…</p>' : ''}
  ${p ? `<div class="acts"><button class="btn pri wide" id="go">${I.go}Start</button><button class="btn wide" id="hear">${I.play}Hear it</button><button class="btn" id="demo">Preview drive</button></div>
  <div class="opts">${app.plans.map((q) => { const dup = app.plans.find((o) => o.mode < q.mode && same(o, q)); return dup ? '' : `<button class="opt" data-m="${q.mode}" aria-pressed="${q === p}"><b>${MODES[q.mode][0]}</b><span class="tm">${mins(q.secs)}</span><small>${miles(q.dist)}, climbs ${ft(q.total.up)} and drops ${ft(q.total.down)}${q.via.length ? `. Via ${esc(short(q.via[0]))}` : ''}</small></button>`; }).join('')}</div>
  <div id="prof"></div><div class="key"><span><i style="background:#c4441c"></i>climbing</span><span><i style="background:#8b8f86"></i>flat</span><span><i style="background:#1d6a86"></i>dropping</span></div>
  <div class="seg" role="group" aria-label="How to give directions"><button id="m0" aria-pressed="${!app.names}">Just the hills</button><button id="m1" aria-pressed="${app.names}">Names and miles too</button></div><ol class="steps">${steps(p)}</ol>` : ''}`);
  if (tall) sheet.classList.add('tall'); $('rx').onclick = () => { const t = app.to; app.err = null; if (t) { drawRoute(null); showPlace(t); } else explore(); }; $('sw').onclick = () => { [app.from, app.to] = [app.to, app.from]; app.plan = null; app.plans = []; compute(); };
  for (const [id, k] of [['ea', 'from'], ['eb', 'to']]) { $(id).dataset.set = app[k]?.name || ''; wire($(id), $('eres'), (r) => { app[k] = r; app.plan = null; app.plans = []; app.err = null; compute(); }); }
  if (!p) return; chart = profile($('prof'), p.prof, { turns: p.men.map((m) => m.d), onmove: (d) => scrub(p, d) });
  $('m0').onclick = () => setNames(false); $('m1').onclick = () => setNames(true); $('hear').onclick = () => hear(p, $('hear'), app.names); $('go').onclick = () => nav.start(p, false); $('demo').onclick = () => nav.start(p, true);
  sheet.querySelectorAll('.opt').forEach((b) => (b.onclick = () => { app.plan = app.plans.find((q) => q.mode === +b.dataset.m); app.voice.stop(); planSheet(); showPlan(false); })); sheet.querySelectorAll('.steps button').forEach((b, i) => (b.onclick = () => { const s = p.steps[i], c = at(p, s.d); map.flyTo({ center: c, zoom: 16.5, padding: isPhone() ? { bottom: innerHeight * 0.42 } : { left: 400 } }); }));
}
export const steps = (p) => p.steps.map((s) => `<li><button><span class="i">${man(s)}</span><span><p>${esc(app.names ? s.named : s.dad)}</p><small>${s.type === 'arrive' ? ft(s.elev) + ' up' : app.names ? `${miles(s.len)}, starting at ${ft(s.elev)}` : `Starting at ${ft(s.elev)}`}</small></span></button></li>`).join('');
function setNames(v) { app.names = v; store.set('names', v); const y = sheet.scrollTop; planSheet(); sheet.scrollTop = y; }
export function at(p, d) { let i = 1; while (i < p.cum.length - 1 && p.cum[i] < d) i++; const a = p.cum[i - 1], b = p.cum[i], t = b > a ? Math.max(0, Math.min(1, (d - a) / (b - a))) : 0; return [p.pts[i - 1][0] + (p.pts[i][0] - p.pts[i - 1][0]) * t, p.pts[i - 1][1] + (p.pts[i][1] - p.pts[i - 1][1]) * t]; }
function scrub(p, d) { if (d == null) return mark('scrub'); const c = at(p, d); if (!marks.scrub) { const e = document.createElement('div'); e.className = 'scrub'; mark('scrub', { lng: c[0], lat: c[1] }, e, 'center'); } marks.scrub.setLngLat(c); }
export function showPlan(move) { const p = app.plan; mapReady.then(() => { if (app.plan !== p) return; drawRoute(p); drawAlts(app.plans.filter((q) => q !== p).map((q) => ({ pts: q.pts }))); if (!p) return; mark('a', p.from.me ? null : { lng: p.pts[0][0], lat: p.pts[0][1] }, dotEl(), 'center'); mark('b', p.to, pinEl('#c4441c')); if (move) fit(p.pts); }); if (p) setHash(`from=${p.from.lat.toFixed(5)},${p.from.lng.toFixed(5)},${encodeURIComponent(p.from.name)}&to=${p.to.lat.toFixed(5)},${p.to.lng.toFixed(5)},${encodeURIComponent(p.to.name)}`); }
export const dotEl = () => { const e = document.createElement('div'); e.className = 'scrub'; e.style.borderColor = '#24503c'; return e; };
export const lines = (s, names) => [...lead(s, names), ...beats(s, names)];
export function hear(p, btn = $('hear'), names = false) { // read the whole route aloud, following along in the list
  const v = app.voice; if (btn?.dataset.on) { v.stop(); btn.dataset.on = ''; btn.innerHTML = I.play + 'Hear it'; sheet.querySelectorAll('.steps li.on').forEach((l) => l.classList.remove('on')); return; }
  if (v.mode === 'off') { v.mode = 'dad'; store.set('voice', 'dad'); } v.unlock(); v.stop(); if (btn) { btn.dataset.on = 1; btn.innerHTML = I.stop + 'Stop'; } const all = p.steps.flatMap((s, i) => lines(s, names).map((x) => ({ ...x, step: i }))); v.preload(all);
  v.say(all, { onitem: (it) => { const li = sheet.querySelectorAll('.steps li'); li.forEach((l, i) => { const on = i === it.step; if (on && !l.classList.contains('on') && btn?.id === 'hear') l.scrollIntoView({ block: 'start', behavior: 'smooth' }); l.classList.toggle('on', on); }); } }).then(() => { if (btn?.isConnected && btn.dataset.on) { btn.dataset.on = ''; btn.innerHTML = I.play + 'Hear it'; sheet.querySelectorAll('.steps li.on').forEach((l) => l.classList.remove('on')); } });
}

// ---- where am I ----
export function locate(quiet) { return new Promise((r) => { if (!navigator.geolocation) { if (!quiet) toast("This phone won't say where it is."); return r(null); } navigator.geolocation.getCurrentPosition((g) => { setMe(g.coords); r(app.me); }, (e) => { if (!quiet) toast(e.code === 1 ? 'Location is turned off for this page. Turn it on in your browser settings, or type where you are.' : "Can't get your location right now."); r(null); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }); }); }
export function setMe(c) { app.me = { lng: c.longitude, lat: c.latitude }; if (app.view !== 'nav') { const e = document.createElement('div'); e.className = 'me'; if (marks.me) marks.me.setLngLat([app.me.lng, app.me.lat]); else mark('me', app.me, e, 'center'); } else mark('me'); }

// ---- buttons ----
const icons = { menuBtn: I.menu, qClear: I.close, dirBtn: I.dir, layersBtn: I.layers, tiltBtn: I.three, compassBtn: I.north, locBtn: I.loc, zin: I.plus, zout: I.minus, navmute: I.sound }; for (const k in icons) $(k).innerHTML = icons[k];
$('zin').onclick = () => map.zoomIn(); $('zout').onclick = () => map.zoomOut(); $('compassBtn').onclick = () => map.easeTo({ bearing: 0, pitch: 0 }); map.on('rotate', () => { $('compassBtn').hidden = Math.abs(map.getBearing()) < 1; $('compassBtn').firstChild.style.transform = `rotate(${-map.getBearing()}deg)`; });
$('locBtn').onclick = async () => { const p = await locate(); if (p) map.flyTo({ center: [p.lng, p.lat], zoom: 15 }); };
$('tiltBtn').onclick = () => { const on = !map.getTerrain(); map.setTerrain(on ? { source: 'dem3d', exaggeration: 1.8 } : null); map.easeTo({ pitch: on ? 54 : 0, bearing: on ? -20 : 0, duration: 900 }); $('tiltBtn').setAttribute('aria-pressed', on); };
let hills = store.get('hills', true); const setHills = () => { for (const l of ['contour', 'contourl', 'hill']) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', hills ? 'visible' : 'none'); $('layersBtn').setAttribute('aria-pressed', hills); }; $('layersBtn').onclick = () => { hills = !hills; store.set('hills', hills); setHills(); toast(hills ? 'Hills on.' : "Hills off. Dad's disappointed.", 2000); }; mapReady.then(setHills);
$('dirBtn').onclick = () => directions(undefined, app.place); $('qClear').onclick = () => { explore(); $('q').focus(); }; wire($('q'), $('results'), (r) => showPlace(r)); $('q').addEventListener('input', () => ($('qClear').hidden = !$('q').value));
$('scrim').onclick = () => { $('scrim').hidden = $('menu').hidden = true; };
export function menu() {
  $('scrim').hidden = $('menu').hidden = false; const v = app.voice.mode; $('menu').innerHTML = `<h1>Uphill Both Ways</h1><div class="sub">Directions the way Dad gives them.</div><h2>Who gives directions</h2><div class="seg">${[['dad', 'Dad'], ['phone', 'Phone'], ['off', 'Nobody']].map(([k, t]) => `<button data-v="${k}" aria-pressed="${v === k}">${t}</button>`).join('')}</div><button class="btn" id="tryv">${I.play}Try the voice</button><h2>What to say</h2><div class="seg"><button data-n="0" aria-pressed="${!app.names}">Just the hills</button><button data-n="1" aria-pressed="${app.names}">Names and miles too</button></div><p class="note">With names and miles on, Dad also says which road each turn is and how far to go. A few small streets come out in the phone's voice.</p><h2>Game</h2><button class="btn warm" id="mdec">${I.quiz}Decode Dad</button><h2>Home</h2><p class="note" style="margin-top:0">${app.home ? esc(app.home.name) : 'Not set yet. Look up the house, then tap Set as home.'}</p>${app.home ? '<button class="btn" id="hclr">Forget home</button>' : ''}<h2>Good to know</h2><p class="note" style="margin-top:0">Covers ${REACH} miles around Sammamish High School. No live traffic or closures. Watch the road and the signs, and trust them over Dad.</p><p class="note">Roads, places and addresses © OpenStreetMap contributors and Overture Maps Foundation. Elevation from USGS and Terrain Tiles.</p>`;
  $('menu').querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { app.voice.stop(); app.voice.mode = b.dataset.v; store.set('voice', b.dataset.v); menu(); })); $('menu').querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => { app.names = b.dataset.n === '1'; store.set('names', app.names); menu(); if (app.view === 'route') planSheet(); })); $('tryv').onclick = () => { app.voice.unlock(); app.voice.say([{ id: 'dip.s.1', text: "You'll go down a slight little dip, and back up." }, { id: 'flat.1', text: "And it'll flatten out." }], { interrupt: true }); }; $('mdec').onclick = () => { $('scrim').click(); decode.open(); }; if ($('hclr')) $('hclr').onclick = () => { app.home = null; store.set('home', null); homeMark(); chips(); menu(); };
}
$('menuBtn').onclick = () => { deeper(); menu(); };
const drop = async (e) => { if (!['explore', 'place'].includes(app.view)) return; const p = { lng: e.lngLat.lng, lat: e.lngLat.lat }, [n, h] = await Promise.all([ask('nearest', p), ask('height', p)]); showPlace({ ...p, name: n?.name && milesBetween(n, p) < 0.02 ? n.name : h?.road ? 'Near ' + h.road : 'Dropped pin', sub: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, cat: 'pin' }, false); };
map.on('contextmenu', drop); let holdT; map.on('touchstart', (e) => { clearTimeout(holdT); if (e.points.length === 1) holdT = setTimeout(() => drop(e), 550); }); for (const k of ['touchmove', 'touchend', 'touchcancel', 'movestart']) map.on(k, () => clearTimeout(holdT));
map.on('click', async (e) => { if (!['explore', 'place'].includes(app.view)) return; const f = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: ['poi', 'peak', 'parkn'] })[0]; if (f) { const g = f.geometry.type === 'Point' ? f.geometry.coordinates : [e.lngLat.lng, e.lngLat.lat]; showPlace({ name: f.properties.n, sub: '', cat: f.layer.id === 'peak' ? 'peak' : 'place', lng: g[0], lat: g[1] }, false); } else if (app.view === 'place') explore(); });

const nav = new Nav(app), decode = new Decode(app); app.nav = nav; app.decode = decode; app.explore = explore; window.ubw = app;
function fromHash() { const h = new URLSearchParams(location.hash.slice(1)), g = (k) => { const v = h.get(k); if (!v) return null; const [la, ln, ...n] = v.split(','); return isFinite(la) && isFinite(ln) ? { lat: +la, lng: +ln, name: n.join(',') || 'Dropped pin', sub: '' } : null; }; const a = g('from'), b = g('to'); if (a && b) directions(a, b); else if (b) showPlace(b); else if (location.hash === '#decode') decode.open(); }
ask('init').then(() => { $('loading').classList.add('off'); setTimeout(() => ($('loading').hidden = true), 400); chips(); homeMark(); app.ready = true; fromHash(); if (navigator.permissions) navigator.permissions.query({ name: 'geolocation' }).then((s) => { if (s.state === 'granted') locate(true); }).catch(() => {}); }).catch((e) => { $('loadmsg').textContent = "This didn't load. Check your connection and reload the page."; console.error(e); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw\b/.test(location.search))) navigator.serviceWorker.register('sw.js').catch(() => {});
// A shared link opened while the app is already open only changes the part after #, so load it.
addEventListener('hashchange', () => { if (location.hash !== ours) location.reload(); });
addEventListener('popstate', (e) => { // Back button: undo one step in the app, like closing the sheet
  if (!e.state?.base) return; setHash(''); if (!$('menu').hidden) { $('scrim').click(); return; } const v = app.view;
  if (v === 'nav') nav.stop(); else if (v === 'decode') decode.close(); else if (v === 'route' && app.to) { app.err = null; showPlace(app.to); } else if (v !== 'explore') explore(); else history.back();
});
