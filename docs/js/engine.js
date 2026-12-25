// Routing + search over data files bundled with the site. Runs in a Web Worker
// in the browser and directly in Node for the tests.
const KY = 110950, KX = 111320 * Math.cos(47.6076 * Math.PI / 180);
const FW = 1, BW = 2, LINK = 4, RND = 8, BRIDGE = 16, TUNNEL = 32, FERRY = 64, PRIV = 128, STOP_FROM = 256, STOP_TO = 512;
const MOTORWAY = 0, TRUNK = 1, FERRYCLS = 9;
const T = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array, int32: Int32Array };

export function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const out = { meta }, base = 4 + n;
  for (const [k, t, off, len] of meta.sections) out[k] = new T[t](buf, base + off, len);
  return out;
}
const cumsum = (a) => { const o = new Int32Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; o[i] = s; } return o; };
function varints(bytes) {
  let p = 0;
  return { get p() { return p; }, set p(v) { p = v; }, next() { let v = 0, m = 1, b; do { b = bytes[p++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v % 2 ? -(v + 1) / 2 : v / 2; } };
}

export class Roads {
  constructor(buf) {
    const d = unpack(buf); this.names = d.meta.names; this.refs = d.meta.refs;
    this.lng = cumsum(d.nlng); this.lat = cumsum(d.nlat); this.nel = d.nel; this.nflag = d.nflag;
    this.from = cumsum(d.efrom); const E = this.E = this.from.length, N = this.N = this.lng.length;
    this.to = new Int32Array(E); for (let i = 0; i < E; i++) this.to[i] = this.from[i] + d.eto[i];
    this.name = d.ename; this.ref = d.eref; this.cls = d.ecls; this.spd = d.espd; this.flag = d.eflag; this.len = d.elen;
    // geometry and elevation offsets
    this.geomB = d.geom; this.elevB = d.elev; this.gOff = new Uint32Array(E); this.eOff = new Uint32Array(E);
    this.up = new Uint16Array(E); this.down = new Uint16Array(E);
    let r = varints(d.geom);
    for (let i = 0; i < E; i++) { this.gOff[i] = r.p; const n = r.next() * 2; let p = r.p; for (let k = 0; k < n; k++) while (d.geom[p++] & 128); r.p = p; }
    r = varints(d.elev);
    for (let i = 0; i < E; i++) {
      this.eOff[i] = r.p; const n = r.next(); let h = this.nel[this.from[i]], u = 0, w = 0;
      for (let k = 0; k <= n; k++) { const nh = k < n ? h + r.next() : this.nel[this.to[i]]; if (nh > h) u += nh - h; else w += h - nh; h = nh; }
      this.up[i] = u; this.down[i] = w;
    }
    // adjacency: outgoing directed edges (2*e = forward, 2*e+1 = backward)
    const cnt = new Uint32Array(N + 1), all = new Uint8Array(N);
    for (let i = 0; i < E; i++) { if (this.flag[i] & FW) cnt[this.from[i] + 1]++; if (this.flag[i] & BW) cnt[this.to[i] + 1]++; all[this.from[i]]++; all[this.to[i]]++; }
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    const pos = cnt.slice(), out = new Int32Array(cnt[N]);
    for (let i = 0; i < E; i++) { if (this.flag[i] & FW) out[pos[this.from[i]]++] = 2 * i; if (this.flag[i] & BW) out[pos[this.to[i]]++] = 2 * i + 1; }
    this.aOff = cnt; this.adj = out; this.deg = all;
    this.ban = new Map();
    for (let i = 0; i < d.restr.length; i += 2) { const a = d.restr[i]; if (!this.ban.has(a)) this.ban.set(a, new Set()); this.ban.get(a).add(d.restr[i + 1]); }
    // headings (quantised to 2 degrees) leaving each end of each edge
    this.hF = new Uint8Array(E); this.hT = new Uint8Array(E);
    for (let i = 0; i < E; i++) { const g = this.coords(i); this.hF[i] = head(g, 18) / 2; this.hT[i] = head(g.slice().reverse(), 18) / 2; }
    this.buildGrid(); this.gen = 0; const M = 2 * E;
    this.dist = new Float32Array(M); this.prev = new Int32Array(M); this.seen = new Uint32Array(M);
  }
  coords(i) { // integer 1e-5 degrees
    const r = varints(this.geomB); r.p = this.gOff[i]; const n = r.next(); let x = this.lng[this.from[i]], y = this.lat[this.from[i]]; const o = [[x, y]];
    for (let k = 0; k < n; k++) { x += r.next(); y += r.next(); o.push([x, y]); }
    o.push([this.lng[this.to[i]], this.lat[this.to[i]]]); return o;
  }
  elevs(i) { // feet, evenly spaced along the edge
    const r = varints(this.elevB); r.p = this.eOff[i]; const n = r.next(); let h = this.nel[this.from[i]]; const o = [h];
    for (let k = 0; k < n; k++) { h += r.next(); o.push(h); }
    o.push(this.nel[this.to[i]]); return o;
  }
  buildGrid() {
    const S = this.cs = 500, a = this.lng, b = this.lat; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < this.N; i++) { if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i]; if (b[i] < y0) y0 = b[i]; if (b[i] > y1) y1 = b[i]; }
    x0 -= 3000; y0 -= 3000; const W = this.gw = Math.ceil((x1 + 3000 - x0) / S), H = this.gh = Math.ceil((y1 + 3000 - y0) / S); this.gx = x0; this.gy = y0;
    const keys = [], ids = [];
    for (let i = 0; i < this.E; i++) {
      if (this.flag[i] & (FERRY | TUNNEL)) continue; if (this.cls[i] === MOTORWAY || (this.flag[i] & LINK && this.cls[i] <= TRUNK)) continue;
      const g = this.coords(i), s = new Set();
      for (let k = 1; k < g.length; k++) { const [ax, ay] = g[k - 1], [bx, by] = g[k], n = Math.ceil(Math.max(Math.abs(ax - bx), Math.abs(ay - by)) / 250) || 1; for (let q = 0; q <= n; q++) s.add(Math.floor((ay + (by - ay) * q / n - y0) / S) * W + Math.floor((ax + (bx - ax) * q / n - x0) / S)); }
      for (const c of s) { keys.push(c); ids.push(i); }
    }
    const off = new Uint32Array(W * H + 1); for (const c of keys) off[c + 1]++; for (let i = 0; i < W * H; i++) off[i + 1] += off[i];
    const p = off.slice(), v = new Int32Array(ids.length); for (let i = 0; i < ids.length; i++) v[p[keys[i]]++] = ids[i];
    this.gOffs = off; this.gIds = v;
  }
  // nearest drivable road to a lng/lat. heading (deg) optionally biases the match.
  snap(lng, lat, heading = null, maxM = 6000) {
    const X = lng * 1e5, Y = lat * 1e5, cx = Math.floor((X - this.gx) / this.cs), cy = Math.floor((Y - this.gy) / this.cs); let best = null; const seen = new Set();
    for (let r = 0; r < 20; r++) {
      if (best && best.d < (r - 1) * this.cs * 0.75) break;
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || x < 0 || y < 0 || x >= this.gw || y >= this.gh) continue;
        const c = y * this.gw + x;
        for (let k = this.gOffs[c]; k < this.gOffs[c + 1]; k++) {
          const e = this.gIds[k]; if (seen.has(e)) continue; seen.add(e); const g = this.coords(e); let acc = 0;
          for (let j = 1; j < g.length; j++) {
            const ax = (g[j - 1][0] - X) * KX / 1e5, ay = (g[j - 1][1] - Y) * KY / 1e5, bx = (g[j][0] - X) * KX / 1e5, by = (g[j][1] - Y) * KY / 1e5, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-6;
            const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (L * L))), px = ax + dx * t, py = ay + dy * t; let d = Math.hypot(px, py), pen = this.flag[e] & PRIV ? 8 : 0;
            const seg = Math.atan2(dx, dy) * 180 / Math.PI;
            if (heading != null) { let df = Math.abs(((seg - heading) % 360 + 540) % 360 - 180); if (this.flag[e] & BW) df = Math.min(df, 180 - df); pen += df * 0.25; }
            if (!best || d + pen < best.d) best = { e, d: d + pen, m: d, off: acc + L * t, side: Math.sign(dx * -ay - dy * -ax), sq: Math.abs(dx * -ay - dy * -ax) / (L * Math.hypot(px, py) || 1e-6), lng: (X + px * 1e5 / KX) / 1e5, lat: (Y + py * 1e5 / KY) / 1e5, seg };
            acc += L;
          }
          if (best && best.e === e && !best.f) { best.f = Math.max(0, Math.min(1, best.off / (acc || 1))); }
        }
      }
    }
    return best && best.m <= maxM ? best : null;
  }
  end(d) { return d & 1 ? this.from[d >> 1] : this.to[d >> 1]; }
  start(d) { return d & 1 ? this.to[d >> 1] : this.from[d >> 1]; }
  // change in heading at the junction between directed edges a -> b, right positive
  turn(a, b) {
    const inH = ((a & 1 ? this.hF[a >> 1] : this.hT[a >> 1]) * 2 + 180) % 360, outH = (b & 1 ? this.hT[b >> 1] : this.hF[b >> 1]) * 2;
    return ((outH - inH) % 360 + 540) % 360 - 180;
  }
  secs(d) { const e = d >> 1; return this.cls[e] === FERRYCLS ? this.len[e] / 6.3 : this.len[e] / (this.spd[e] * 0.447 * (this.cls[e] <= TRUNK ? 0.93 : 0.8)); }
  cost(d, mode) {
    const e = d >> 1; let t = this.secs(d); if (this.flag[e] & PRIV) t = t * 1.5 + 30; if (mode === 0) return t;
    const u = d & 1 ? this.down[e] : this.up[e], w = d & 1 ? this.up[e] : this.down[e];
    if (mode === 1) return t + u * 1.1 + w * 0.35;
    const g = Math.min(1, (u + w) / (this.len[e] * 3.28) / 0.07); return t * (1 - 0.62 * g) + (this.cls[e] <= TRUNK ? t * 0.5 : 0); // hill seeker
  }
  // the closest point on every road within m meters, nearest first
  around(lng, lat, m) {
    const X = lng * 1e5, Y = lat * 1e5, cx = Math.floor((X - this.gx) / this.cs), cy = Math.floor((Y - this.gy) / this.cs), r = Math.ceil(m / (this.cs * 0.75)), seen = new Set(), out = [];
    for (let y = Math.max(0, cy - r); y <= Math.min(this.gh - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(this.gw - 1, cx + r); x++) for (let k = this.gOffs[y * this.gw + x]; k < this.gOffs[y * this.gw + x + 1]; k++) {
      const e = this.gIds[k]; if (seen.has(e)) continue; seen.add(e); const g = this.coords(e); let acc = 0, b = null;
      for (let j = 1; j < g.length; j++) { const ax = (g[j - 1][0] - X) * KX / 1e5, ay = (g[j - 1][1] - Y) * KY / 1e5, dx = (g[j][0] - g[j - 1][0]) * KX / 1e5, dy = (g[j][1] - g[j - 1][1]) * KY / 1e5, L = Math.hypot(dx, dy) || 1e-6, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (L * L))), px = ax + dx * t, py = ay + dy * t, d = Math.hypot(px, py), c = dx * -ay - dy * -ax; if (!b || d < b.m) b = { e, d, m: d, off: acc + L * t, side: Math.sign(c), sq: Math.abs(c) / (L * d || 1e-6), lng: (X + px * 1e5 / KX) / 1e5, lat: (Y + py * 1e5 / KY) / 1e5, seg: Math.atan2(dx, dy) * 180 / Math.PI }; acc += L; }
      if (b.m <= m) { b.f = Math.max(0, Math.min(1, b.off / (acc || 1))); out.push(b); }
    }
    return out.sort((p, q) => p.m - q.m);
  }
  key(e) { const i = this.name[e]; return (this.keys ||= new Map()).get(i) ?? (this.keys.set(i, expand(this.names[i] || '')), this.keys.get(i)); }
  // Where you can pull in: the road in the address if it's close by, otherwise the nearest one. A business on a corner can be reached from either road.
  access(p, street = '', corner = false) {
    const L = this.around(p.lng, p.lat, 250), first = this.snap(p.lng, p.lat); if (!first || !L.length) return first ? [first] : []; const want = expand(street), bare = (s) => s.replace(/ (?:[a-z]|\d+)$/, '').replace(/\b(?:north|south|east|west|northeast|northwest|southeast|southwest)\b/g, '').replace(/\s+/g, ' ').trim(), on = (f) => L.find((c) => !(this.flag[c.e] & LINK) && f(this.key(c.e))), loose = bare(want), front = (want && (on((k) => k === want) || (loose && on((k) => k && bare(k) === loose)))) || first, out = [front]; if (!corner) return out;
    const used = new Set([this.key(front.e)]); for (const c of L) {
      const k = this.key(c.e); if (c.m > Math.min(130, Math.max(60, front.m + 35)) || !k || used.has(k) || this.flag[c.e] & (LINK | PRIV | BRIDGE | TUNNEL) || this.cls[c.e] < 2 || this.cls[c.e] > 5) continue; used.add(k);
      if (!L.some((o) => o.e !== c.e && o.m < c.m && !(this.flag[o.e] & PRIV) && this.key(o.e) !== k && this.crosses(p, c, o.e))) out.push({ ...c, pen: 15 }); if (out.length > 2) break; // not if there's another road in between
    }
    return out;
  }
  crosses(p, c, e) { const g = this.coords(e), P = [p.lng * 1e5, p.lat * 1e5], Q = [c.lng * 1e5, c.lat * 1e5], o = (a, b, z) => Math.sign((b[0] - a[0]) * (z[1] - a[1]) - (b[1] - a[1]) * (z[0] - a[0])); for (let i = 1; i < g.length; i++) if (o(P, Q, g[i - 1]) !== o(P, Q, g[i]) && o(g[i - 1], g[i], P) !== o(g[i - 1], g[i], Q)) return true; return false; }
  // mode: 0 fastest, 1 flattest, 2 most hills. a and b are results of snap(), or lists of them from access().
  route(from, to, mode = 0, startHeading = null) {
    const As = [].concat(from), Bs = [].concat(to);
    if (++this.gen > 4e9) { this.seen.fill(0); this.gen = 1; }
    const { dist, prev, seen, gen } = this, V = 29 * (mode === 2 ? 1 / 0.38 : 1), G = Bs.map((b) => [b.lng * 1e5, b.lat * 1e5]), h = (n) => { let m = Infinity; for (const g of G) m = Math.min(m, Math.hypot((this.lng[n] - g[0]) * KX, (this.lat[n] - g[1]) * KY)); return m / 1e5 / V; };
    const heap = new Heap(), hc = new Map(), goal = new Map(); for (const b of Bs) { if (this.flag[b.e] & FW) goal.set(2 * b.e, b); if (this.flag[b.e] & BW) goal.set(2 * b.e + 1, b); }
    const push = (d, c, p) => { if (seen[d] === gen && dist[d] <= c) return; seen[d] = gen; dist[d] = c; prev[d] = p; heap.push(d, c + h(this.end(d))); };
    let best = Infinity, bestS = null; // bestS: {last directed edge}
    const uPen = (d, a) => { if (startHeading == null) return 0; const s = (a.seg + (d & 1 ? 180 : 0)); return Math.abs(((s - startHeading) % 360 + 540) % 360 - 180) > 100 ? 90 : 0; };
    const begin = new Map(); for (const a of As) {
      const starts = []; if (this.flag[a.e] & FW) starts.push([2 * a.e, 1 - a.f]); if (this.flag[a.e] & BW) starts.push([2 * a.e + 1, a.f]); const extra = a.pen || 0;
      for (const b of Bs) if (a.e === b.e) for (const [d] of starts) { const s = d & 1 ? a.f - b.f : b.f - a.f; if (s >= 0) { const c = this.cost(d, mode) * s + uPen(d, a) + extra + (b.pen || 0); if (c < best) { best = c; bestS = { direct: d, a, b }; } } }
      for (const [d, f] of starts) { begin.set(d, a); push(d, this.cost(d, mode) * f + uPen(d, a) + extra, -1); }
    }
    let pops = 0;
    while (heap.n) {
      const f = heap.topKey(), d = heap.pop(); if (f >= best) break; const c = dist[d], n = this.end(d); if (hc.has(d)) continue; hc.set(d, 1); pops++;
      const ban = this.ban.get(d), lit = this.nflag[n] & 1 ? 9 : 0, stop = this.flag[d >> 1] & (d & 1 ? STOP_FROM : STOP_TO) || this.nflag[n] & 2 ? 5 : 0;
      for (let k = this.aOff[n]; k < this.aOff[n + 1]; k++) {
        const o = this.adj[k]; if (ban && ban.has(o)) continue; if ((o ^ 1) === d && this.deg[n] > 1) continue;
        const t = this.turn(d, o), at = Math.abs(t); let pen = lit + stop; if (this.deg[n] > 2) pen += at < 35 ? 0 : at > 150 ? 60 : t < 0 ? 9 : 4;
        if (this.flag[o >> 1] & FERRY && !(this.flag[d >> 1] & FERRY)) pen += 1500;
        const nc = c + pen;
        const b = goal.get(o); if (b) { const g = nc + this.cost(o, mode) * (o & 1 ? 1 - b.f : b.f) + (b.pen || 0); if (g < best) { best = g; bestS = { last: o, from: d, b }; } }
        push(o, nc + this.cost(o, mode), d);
      }
    }
    if (!bestS) return null;
    if (bestS.direct != null) return this.describe([bestS.direct], bestS.a, bestS.b);
    const path = [bestS.last]; for (let d = bestS.from; d !== -1; d = prev[d]) path.push(d); path.reverse(); return this.describe(path, begin.get(path[0]), bestS.b);
  }
  describe(path, a, b) {
    const pts = [], cum = [], pd = [], pe = [], men = []; let D = 0, secs = 0; const last = path.length - 1; const nodeAt = [];
    path.forEach((d, i) => {
      const e = d >> 1; let g = this.coords(e), h = this.elevs(e); if (d & 1) { g = g.reverse(); h = h.reverse(); }
      let f0 = 0, f1 = 1; if (i === 0) f0 = d & 1 ? 1 - a.f : a.f; if (i === last) f1 = d & 1 ? 1 - b.f : b.f; if (f1 < f0) f1 = f0;
      const L = this.len[e]; if (f0 > 0 || f1 < 1) g = cut(g, f0, f1);
      const segL = L * (f1 - f0); let q = 0; const gl = [0]; for (let k = 1; k < g.length; k++) { q += Math.hypot((g[k][0] - g[k - 1][0]) * KX, (g[k][1] - g[k - 1][1]) * KY) / 1e5; gl.push(q); }
      const sc = q ? segL / q : 0; g.forEach((p, k) => { if (k === 0 && pts.length) return; pts.push([p[0] / 1e5, p[1] / 1e5]); cum.push(D + gl[k] * sc); });
      const m = h.length - 1; const at = (f) => { const x = f * m, j = Math.min(m - 1, Math.floor(x)); return h[j] + (h[j + 1] - h[j]) * (x - j); };
      if (i === 0) { pd.push(D); pe.push(at(f0)); } for (let k = 0; k <= m; k++) { const f = k / m; if (f > f0 + 1e-6 && f < f1 - 1e-6) { pd.push(D + (f - f0) * L); pe.push(h[k]); } } pd.push(D + segL); pe.push(at(f1));
      nodeAt.push(D); D += segL; const n = this.end(d); secs += this.secs(d) * (f1 - f0); if (i < last) { if (this.nflag[n] & 1) secs += 9; if (this.flag[e] & FERRY && !(this.flag[path[i + 1] >> 1] & FERRY)) secs += 600; }
    });
    const nm = (d) => this.names[this.name[d >> 1]], rf = (d) => this.refs[this.ref[d >> 1]], fwy = (d) => this.cls[d >> 1] === MOTORWAY && !(this.flag[d >> 1] & LINK), link = (d) => (this.flag[d >> 1] & LINK) > 0, fl = (d, f) => (this.flag[d >> 1] & f) > 0;
    const ctl = (i) => { const n = this.end(path[i]), d = path[i]; if (this.nflag[n] & 1) return 'light'; for (const x of [i + 1, i - 1]) if (path[x] != null && x < last && this.len[path[Math.max(x, i)] >> 1] < 32 && this.nflag[this.end(path[x])] & 1) return 'light'; return fl(d, d & 1 ? STOP_FROM : STOP_TO) || this.nflag[n] & 2 ? 'stop' : null; };
    const add = (i, o) => men.push({ d: nodeAt[i + 1], i, name: nm(path[Math.min(last, o.to ?? i + 1)]), ref: rf(path[Math.min(last, o.to ?? i + 1)]), ...o });
    const nextFwy = (i) => { for (let k = i; k <= last && link(path[k]); k++) if (path[k + 1] != null && fwy(path[k + 1])) return k + 1; return -1; };
    const ferryAhead = (i) => { for (let k = i, L = 0; k <= last && L < 1200; L += this.len[path[k] >> 1], k++) if (fl(path[k], FERRY)) return true; return false; };
    for (let i = 0; i < last; i++) {
      const p = path[i], o = path[i + 1], n = this.end(p);
      if (fl(o, FERRY) && !fl(p, FERRY)) { let k = i + 1; while (k < last && fl(path[k + 1], FERRY)) k++; add(i, { type: 'ferry', dir: 'straight', to: i + 1 }); i = k - 1 > i ? k - 1 : i; continue; }
      if (fl(p, FERRY)) { if (!fl(o, FERRY)) add(i, { type: 'offferry', dir: 'straight' }); continue; }
      if (o === (p ^ 1)) { add(i, { type: 'uturn', dir: 'left' }); continue; }
      if (this.deg[n] <= 2) continue;
      const t = this.turn(p, o), at = Math.abs(t); let alts = []; for (let k = this.aOff[n]; k < this.aOff[n + 1]; k++) { const x = this.adj[k]; if (x !== o && x >> 1 !== p >> 1) alts.push({ x, t: this.turn(p, x) }); }
      if (!alts.length && at < 60) continue;
      // freeway on / off
      if (link(o) && !link(p) && !fwy(p) && ferryAhead(i + 1)) { if (at > 45) add(i, { type: 'turn', dir: t < 0 ? 'left' : 'right', ctl: ctl(i) }); continue; }
      if (link(o) && !link(p)) {
        const k = nextFwy(i + 1);
        if (fwy(p) || (this.cls[p >> 1] <= TRUNK && at < 40)) { const main = alts.filter((q) => !link(q.x)).sort((x, y) => Math.abs(x.t) - Math.abs(y.t))[0]; add(i, { type: 'exit', dir: main && this.leftOf(p, o, main.x) ? 'left' : 'right', to: k > 0 ? k : i + 1, toFwy: k > 0 }); continue; }
        if (k > 0) { add(i, { type: 'ramp', dir: at < 25 ? 'straight' : t < 0 ? 'left' : 'right', to: k, ctl: ctl(i) }); continue; }
        // slip lane: judge the turn across the whole link
        let j = i + 1, L = 0; while (j < last && link(path[j])) { L += this.len[path[j] >> 1]; j++; }
        if (L < 260) { let s = this.turn(path[i], path[i + 1]); for (let q = i + 1; q < j; q++) s += this.turnBend(path[q]) + this.turn(path[q], path[q + 1]); if (Math.abs(s) >= 40) add(i, { type: 'turn', dir: s < 0 ? 'left' : 'right', to: j, ctl: ctl(i) }); i = j - 1; continue; }
      }
      if (fwy(o) && !fwy(p)) { if (!link(p)) add(i, { type: 'ramp', dir: 'straight', to: i + 1 }); continue; }
      const straight = alts.filter((q) => Math.abs(q.t) < 40), cl = (x) => this.cls[x >> 1], same = nm(p) === nm(o) && nm(p) !== '' || (rf(p) && rf(p) === rf(o));
      if (at < 40) { // fork or carry on
        const rival = straight.filter((q) => Math.abs(q.t - t) < 50 && (cl(q.x) <= cl(o) + 1) && !(same && nm(q.x) !== nm(p) && Math.abs(q.t) >= at) && (Math.abs(q.t) < at + 12));
        if (rival.length && !(fwy(p) && fwy(o) && rival.every((q) => link(q.x))) && !(same && !rival.some((q) => nm(q.x) === nm(p)))) add(i, { type: 'fork', dir: rival.every((q) => this.leftOf(p, o, q.x)) ? 'left' : rival.every((q) => !this.leftOf(p, o, q.x)) ? 'right' : 'middle', ctl: ctl(i) });
        continue;
      }
      if (same && at < 115 && cl(o) <= cl(p) && !straight.some((q) => cl(q.x) <= cl(o))) continue; // the road just bends
      if (link(p) && link(o) && at < 60) continue;
      const nx = path[i + 2], sh = this.len[o >> 1]; // short jog across a divided road counts as one turn
      if (nx != null && sh < 34 && i + 1 < last) { const t2 = this.turn(o, nx), sum = t + t2; if (Math.abs(t2) > 45) { if (Math.sign(t) === Math.sign(t2)) { add(i, { type: 'uturn', dir: t < 0 ? 'left' : 'right', to: i + 2, ctl: ctl(i) }); i++; continue; } if (Math.abs(sum) < 30) { i++; continue; } } }
      add(i, { type: 'turn', dir: t < 0 ? 'left' : 'right', sharp: at > 135, ctl: ctl(i) });
    }
    for (const m of men) if (m.type === 'turn') m.beyond = this.beyond(path[m.i], path[m.i + 1]);
    for (const m of men) if (!m.name && !m.ref && /exit|fork|ramp/.test(m.type)) for (let k = m.i + 1, L = 0; k <= last && L < 1500; L += this.len[path[k] >> 1], k++) if (!link(path[k]) && (nm(path[k]) || rf(path[k]))) { m.toward = nm(path[k]) || rf(path[k]); break; } // what the ramp leads to
    for (const m of men) if (/exit|fork/.test(m.type) && this.exits) { const p = path[m.i], g = this.coords(p >> 1), c = p & 1 ? g[0] : g[g.length - 1]; for (let x = -2; x < 3 && !m.exit; x++) for (let y = -2; y < 3 && !m.exit; y++) m.exit = this.exits[`${Math.round(c[0]) + x},${Math.round(c[1]) + y}`]; } // the number on the exit sign
    const spans = []; path.forEach((d, i) => { const k = fl(d, FERRY) ? 'ferry' : fl(d, TUNNEL) ? 'tunnel' : fl(d, BRIDGE) ? 'bridge' : null; if (k && i < last + 1) { const s = nodeAt[i], x = i < last ? nodeAt[i + 1] : D, pr = spans[spans.length - 1]; if (pr && pr.k === k && s - pr.b < 60) pr.b = x; else spans.push({ k, a: s, b: x }); } });
    const lights = path.slice(0, last).map((d, i) => this.nflag[this.end(d)] & 1 ? nodeAt[i + 1] : -1).filter((x) => x >= 0).filter((x, i, q) => !i || x - q[i - 1] > 45);
    const drive = []; path.forEach((d, i) => { const e = d >> 1, v = this.len[e] / Math.max(0.1, this.secs(d)), bank = fwy(d) || link(d) || this.cls[e] <= TRUNK, p = drive[drive.length - 1]; if (fl(d, FERRY)) drive.push({ a: nodeAt[i], v: 0 }); else if (!p || Math.abs(p.v - v) > 0.5 || p.bank !== bank) drive.push({ a: nodeAt[i], v, bank }); });
    const ld = path[last], side = b.m < 4 || b.sq < 0.5 ? null : (ld & 1 ? -b.side : b.side) > 0 ? 'left' : 'right';
    let out = a.m < 8 || a.sq < 0.6 ? null : (path[0] & 1 ? -a.side : a.side) > 0 ? 'left' : 'right'; const p100 = pts.slice(0, 12).map((p) => [p[0] * 1e5, p[1] * 1e5]), firstHeading = head(p100, 40); // which way you pull out onto the road
    if (out) { const turn = ((firstHeading - head(p100, 3)) % 360 + 540) % 360 - 180 + (out === 'right' ? 90 : -90); if (Math.abs(turn) < 32) out = null; else if (Math.abs(turn) < 180) out = turn > 0 ? 'right' : 'left'; } // the road bends right at the driveway, so go by where it's heading
    return { dist: D, secs, pts, cum, pd, pe, out, outBy: a.m, men: men.map(({ i, to, ...m }) => m), spans, lights, drive, side, first: nm(path[0]), last: nm(ld), firstHeading, via: this.via(path) };
  }
  turnBend(d) { const e = d >> 1, i = this.hF[e] * 2, o = (this.hT[e] * 2 + 180) % 360, t = ((o - i) % 360 + 540) % 360 - 180; return d & 1 ? -t : t; }
  // where you'd be m metres after taking this edge and then carrying straight on
  ahead(d, m) { let L = 0, last = null; for (let k = 0; k < 12 && d != null; k++) { const g = this.coords(d >> 1); if (d & 1) g.reverse(); for (const c of g) { const p = [c[0] * KX, c[1] * KY]; if (last) { const s = Math.hypot(p[0] - last[0], p[1] - last[1]); if (s && L + s >= m) { const f = (m - L) / s; return [last[0] + (p[0] - last[0]) * f, last[1] + (p[1] - last[1]) * f]; } L += s; } last = p; } const n = this.end(d); let b = null, bt = 40; for (let q = this.aOff[n]; q < this.aOff[n + 1]; q++) { const x = this.adj[q]; if (x >> 1 === d >> 1) continue; const t = Math.abs(this.turn(d, x)); if (t < bt) { bt = t; b = x; } } d = b; } return last; }
  leftOf(p, a, b) { const g = this.coords(p >> 1), c = p & 1 ? g[0] : g[g.length - 1], o = [c[0] * KX, c[1] * KY], A = this.ahead(a, 8e6), B = this.ahead(b, 8e6); return (B[0] - o[0]) * (A[1] - o[1]) - (B[1] - o[1]) * (A[0] - o[0]) > 0; } // is road a on the left of road b, 80 m past the split?
  // what the road does if you miss the turn: elevation change over ~280 m straight on
  beyond(p, skip) {
    let d = p, L = 0; const h0 = this.nel[this.end(p)]; let h = h0;
    for (let k = 0; k < 12 && L < 280; k++) { const n = this.end(d); let b = null, bt = 38; for (let q = this.aOff[n]; q < this.aOff[n + 1]; q++) { const x = this.adj[q]; if (x === skip || x >> 1 === d >> 1) continue; const t = Math.abs(this.turn(d, x)); if (t < bt) { bt = t; b = x; } } if (b == null) break; d = b; const el = this.elevs(d >> 1), ln = this.len[d >> 1]; if (d & 1) el.reverse(); const f = Math.min(1, (280 - L) / ln); h = el[Math.round(f * (el.length - 1))]; L += ln * f; }
    return L > 120 ? { len: L, rise: h - h0 } : null;
  }
  via(path) { const m = new Map(); for (const d of path) { const e = d >> 1, k = this.refs[this.ref[e]] || this.names[this.name[e]]; if (k) m.set(k, (m.get(k) || 0) + this.len[e] * (this.cls[e] <= TRUNK ? 1.5 : 1)); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]); }
}
function head(g, m) { let L = 0, k = 1, x = g[0][0], y = g[0][1]; for (; k < g.length; k++) { const s = Math.hypot((g[k][0] - g[k - 1][0]) * KX, (g[k][1] - g[k - 1][1]) * KY) / 1e5; if (L + s >= m) { const f = (m - L) / s; x = g[k - 1][0] + (g[k][0] - g[k - 1][0]) * f; y = g[k - 1][1] + (g[k][1] - g[k - 1][1]) * f; break; } L += s; x = g[k][0]; y = g[k][1]; } return (Math.atan2((x - g[0][0]) * KX, (y - g[0][1]) * KY) * 180 / Math.PI + 360) % 360; }
function cut(g, f0, f1) {
  const c = [0]; for (let i = 1; i < g.length; i++) c.push(c[i - 1] + Math.hypot((g[i][0] - g[i - 1][0]) * KX, (g[i][1] - g[i - 1][1]) * KY)); const L = c[c.length - 1] || 1, a = f0 * L, b = f1 * L;
  const at = (s) => { let i = 1; while (i < g.length - 1 && c[i] < s) i++; const t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [g[i - 1][0] + (g[i][0] - g[i - 1][0]) * t, g[i - 1][1] + (g[i][1] - g[i - 1][1]) * t]; };
  return [at(a), ...g.filter((_, i) => c[i] > a + 1 && c[i] < b - 1), at(b)];
}
class Heap {
  constructor() { this.k = []; this.v = []; this.n = 0; } topKey() { return this.k[0]; }
  push(v, k) { let i = this.n++; const K = this.k, V = this.v; while (i > 0) { const p = (i - 1) >> 2; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, r = V[0], k = K[--this.n], v = V[this.n]; let i = 0; for (;;) { let c = 4 * i + 1; if (c >= this.n) break; let m = c; for (let j = c + 1; j < c + 4 && j < this.n; j++) if (K[j] < K[m]) m = j; if (K[m] >= k) break; K[i] = K[m]; V[i] = V[m]; i = m; } K[i] = k; V[i] = v; return r; }
}

// ---------- search ----------
const AB = { theatre: 'theater', centre: 'center', n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest', st: 'street', str: 'street', ave: 'avenue', av: 'avenue', rd: 'road', dr: 'drive', blvd: 'boulevard', ln: 'lane', ct: 'court', pl: 'place', hwy: 'highway', pkwy: 'parkway', cir: 'circle', ter: 'terrace', trl: 'trail', hs: 'high school', mt: 'mount', ft: 'fort', mtn: 'mountain', ctr: 'center', univ: 'university' };
export const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ'’.]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const expand = (s) => norm(s).split(' ').map((w) => AB[w] || w).join(' ');
const mi = (x, y, c) => Math.hypot((x - c[0]) * KX, (y - c[1]) * KY) / 1609.344;
export class Search {
  constructor(places, addr) {
    const p = unpack(places); this.pn = p.meta.names.split('\n'); this.pk = this.pn.map((s) => ' ' + expand(s).replace(/^the (?=.)/, '')); this.px = cumsum(p.x); this.py = cumsum(p.y); this.pc = p.cat; this.pcity = p.city; this.imp = p.imp; this.cats = p.meta.cats; this.ps = p.st; this.pst = p.meta.streets.split('\n'); this.pcities = p.meta.cities;
    const a = unpack(addr); this.st = a.meta.streets.split('\n'); this.sk = this.st.map((s) => ' ' + expand(s)); this.ac = a.meta.cities; this.ack = this.ac.map(norm); this.as = a.street; this.acity = a.city;
    const r = varints(a.data), n = a.street.length; this.blocks = new Array(n); let x = 0, y = 0;
    for (let i = 0; i < n; i++) { const c = r.next(), b = new Int32Array(c * 3); let q = 0; for (let k = 0; k < c; k++) { b[k * 3] = q += r.next(); x += r.next(); y += r.next(); b[k * 3 + 1] = x; b[k * 3 + 2] = y; } this.blocks[i] = b; }
    this.byStreet = new Map(); for (let i = 0; i < n; i++) { const s = this.as[i]; if (!this.byStreet.has(s)) this.byStreet.set(s, []); this.byStreet.get(s).push(i); }
  }
  find(q, near = [-122.1522, 47.6076], limit = 8) {
    const out = [], ll = q.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/); if (ll) return [{ name: 'Dropped pin', sub: `${(+ll[1]).toFixed(5)}, ${(+ll[2]).toFixed(5)}`, lat: +ll[1], lng: +ll[2], cat: 'pin' }];
    const raw = q.replace(/(,\s*(wa|washington)|\bwa)\b\s*(\d{5})?\s*$/i, '').replace(/[\s,]+98\d{3}\s*$/, ''); const e = expand(raw); if (!e) return out; const tk = e.split(' ');
    const m = raw.match(/^\s*(\d{1,5})[a-z]?\s+(.+)$/i);
    if (m) { // street address
      const num = +m[1]; let rest = expand(m[2].split(',')[0]).split(' '), cityQ = m[2].includes(',') ? norm(m[2].split(',').slice(1).join(' ')) : null; const tries = [[rest, cityQ]]; if (!cityQ) for (let k = 1; k <= 3 && rest.length - k >= 1; k++) tries.push([rest.slice(0, -k), rest.slice(-k).join(' ')]);
      for (const [r, cq] of tries) for (let i = 0; i < this.sk.length; i++) {
        const s = this.sk[i]; if (!tokens(s, r)) continue;
        for (const j of this.byStreet.get(i) || []) { if (cq && !this.ack[this.acity[j]].startsWith(cq)) continue; const h = this.locate(j, num); if (!h) continue; out.push({ name: `${num} ${this.st[i]}`, sub: this.ac[this.acity[j]] + ', WA', lng: h[0], lat: h[1], cat: 'address', s: 60 - h[2] / 12 + (cq ? 12 : 0) - (s.length - r.join(' ').length) * 0.8 - Math.min(30, mi(h[0], h[1], near) * 0.9) }); }
      }
    }
    this.extra ||= (() => { const cat = this.cats.map((c) => ` ${c.replace(/_/g, ' ')}${KIND[c] ? ' ' + KIND[c] : ''}`), city = this.pcities.map((c) => ' ' + norm(c)); return { cat, city }; })();
    const scan = (tk, off = 0) => { // every word has to be in the name, or be the town or the kind of place ("crossroads mall", "costco issaquah")
      const must = tk.filter((t) => !SMALL.has(t)), words = must.length ? must : tk, len = words.join(' ').length, full = ' ' + tk.join(' ').replace(/^the (?=.)/, ''), hit = [], twin = new Map();
      for (let i = 0; i < this.pk.length; i++) {
        const k = this.pk[i]; let inName = 0, inTown = 0, inKind = 0, front = 0, ok = true;
        for (let t = 0; t < words.length; t++) { const f = ' ' + words[t], at = k.indexOf(f); if (at >= 0) { inName++; if (!t && !at) front = 1; } else if (words[t].length > 2 && this.extra.city[this.pcity[i]].includes(f)) inTown++; else if (words[t].length > 2 && this.extra.cat[this.pc[i]].includes(f)) inKind++; else { ok = false; break; } }
        if (!ok || !inName) continue; const x = this.px[i] / 1e5, y = this.py[i] / 1e5, exact = k === full || (inName < words.length && words.filter((t) => k.includes(' ' + t)).join(' ').length === k.length - 1), big = this.imp[i] - 1; let more = 0;
        if (exact && big) { const g = k + '|' + this.pcity[i]; more = twin.get(g); if (more === undefined) twin.set(g, more = 1); else twin.set(g, ++more); }
        hit.push({ i, name: this.pn[i], sub: this.pcities[this.pcity[i]], lng: x, lat: y, cat: this.cats[this.pc[i]], g: more ? k + '|' + this.pcity[i] : null, s: 30 + front * 8 + off + (exact ? 24 : 0) + big * 5 + inTown * 3 + (inKind && big ? 2 : 0) + (inKind && this.cats[this.pc[i]] !== 'shopping_mall' && KIND[this.cats[this.pc[i]]]?.split(' ').some((w) => k.includes(' ' + w)) ? 5 : 0) + (exact && this.cats[this.pc[i]] === 'peak' ? 18 : 0) + (STORES.has(this.cats[this.pc[i]]) ? 4 : 0) - inKind * 3 - (k.length - len) * 0.25 - Math.min(30, mi(x, y, near) * 0.75) });
      }
      for (const h of hit) if (h.g) h.s += Math.min(12, 4 * Math.log2(twin.get(h.g))); return hit; };
    let hits = scan(tk);
    if (m && !hits.length && !out.length && m[2].length > 3) return this.find(m[2], near, limit); // no such number: offer the street or place itself
    if (!hits.length && !out.length && !m) { const fixed = tk.flatMap((t) => this.spell(t)); if (fixed.join() !== tk.join()) hits = scan(fixed, -4); if (!hits.length && fixed.length > 1 && !this.sk.some((k) => tokens(k, fixed))) for (let d = fixed.length - 1; d >= 0 && !hits.length; d--) if (fixed.some((t, i) => i !== d && t.length > 3)) hits = scan(fixed.filter((_, i) => i !== d), -10); }
    out.push(...hits);
    if (!m) { for (let i = 0; i < this.sk.length; i++) { const w = tokens(this.sk[i], tk); if (!w) continue; for (const j of this.byStreet.get(i) || []) { const b = this.blocks[j], k = Math.floor(b.length / 6) * 3, x = b[k + 1] / 1e5, y = b[k + 2] / 1e5; out.push({ name: this.st[i], sub: this.ac[this.acity[j]] + ', WA', lng: x, lat: y, cat: 'street', s: 14 + w * 6 - (this.sk[i].length - e.length) * 0.4 - Math.min(30, mi(x, y, near)) }); } } }
    out.sort((a, b) => b.s - a.s); const seen = new Set(), res = [];
    for (const o of out) { const k = o.name.toLowerCase() + '|' + (o.cat === 'address' || o.cat === 'street' ? o.sub : Math.round(o.lat * 150) + ',' + Math.round(o.lng * 100)); if (seen.has(k)) continue; seen.add(k); o.mi = mi(o.lng, o.lat, near); delete o.s; res.push(o); if (res.length >= limit) break; }
    return res;
  }
  spell(t) { // nearest real word for a typo, or two words run together
    if (!this.vocab) { this.vocab = new Map(); for (const l of [this.pk, this.sk]) for (const k of l) for (const w of k.split(' ')) if (w.length > 2) this.vocab.set(w, (this.vocab.get(w) || 0) + 1); for (const c of this.extra.cat) for (const w of c.split(' ')) if (w.length > 2) this.vocab.set(w, (this.vocab.get(w) || 0) + 5); }
    if (t.length < 4 || /\d/.test(t)) return [t]; const n = this.vocab.get(t) || 0, many = 20 * (n + 1);
    for (let i = 4; i <= t.length - 3; i++) if ((this.vocab.get(t.slice(0, i)) || 0) > many && (this.vocab.get(t.slice(i)) || 0) > many) return [t.slice(0, i), t.slice(i)];
    if (n > 1) return [t]; for (const w of this.vocab.keys()) if (w.startsWith(t)) return [t];
    let best = t, bs = 0; const lim = t.length > 7 ? 2 : 1; for (const [w, n] of this.vocab) { if (Math.abs(w.length - t.length) > lim || w[0] !== t[0]) continue; const e = edits(w, t, lim); if (e > lim) continue; const v = Math.log2(n + 1) - e * 6 + 20; if (v > bs) { bs = v; best = w; } } return [best];
  }
  locate(j, num) { // find a house number, or work it out from its neighbors on the same side of the street
    const b = this.blocks[j], n = b.length / 3; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m * 3] < num) lo = m + 1; else hi = m; } if (lo < n && b[lo * 3] === num) return [b[lo * 3 + 1] / 1e5, b[lo * 3 + 2] / 1e5, 0];
    const side = (i) => (b[i * 3] - num) % 2 === 0; let p = lo - 1, q = lo; while (p >= 0 && num - b[p * 3] < 320 && !side(p)) p--; while (q < n && b[q * 3] - num < 320 && !side(q)) q++; const okP = p >= 0 && num - b[p * 3] < 320 && side(p), okQ = q < n && b[q * 3] - num < 320 && side(q);
    if (!okP && !okQ) { p = lo > 0 ? lo - 1 : lo; if (lo < n && Math.abs(b[lo * 3] - num) < Math.abs(b[p * 3] - num)) p = lo; } else if (!okP) p = q; else if (okQ && b[q * 3] - b[p * 3] <= 320) { const t = (num - b[p * 3]) / (b[q * 3] - b[p * 3]), off = Math.min(num - b[p * 3], b[q * 3] - num); return [(b[p * 3 + 1] + (b[q * 3 + 1] - b[p * 3 + 1]) * t) / 1e5, (b[p * 3 + 2] + (b[q * 3 + 2] - b[p * 3 + 2]) * t) / 1e5, Math.min(off, 30)]; } else if (okQ && b[q * 3] - num < num - b[p * 3]) p = q;
    const off = Math.abs(b[p * 3] - num); return off > 160 ? null : [b[p * 3 + 1] / 1e5, b[p * 3 + 2] / 1e5, off];
  }
  // the street in a place's address, so directions end on the right road and not the one behind it
  streetOf(p) { const m = /^\d{1,5}[a-z]?\s+(\S.*)$/i.exec(p.name || ''); if (p.cat === 'address' && m) return m[1]; const X = p.lng * 1e5, Y = p.lat * 1e5; for (let i = 0; i < this.px.length; i++) if (Math.abs(this.px[i] - X) < 25 && Math.abs(this.py[i] - Y) < 25 && this.pn[i] === p.name) return this.pst[this.ps[i]]; return m ? m[1] : ''; }
  nearest(lng, lat, maxMi = 0.06) { let b = null, bd = maxMi; const X = lng * 1e5, Y = lat * 1e5; for (let i = 0; i < this.px.length; i++) { if (Math.abs(this.px[i] - X) > 150 || Math.abs(this.py[i] - Y) > 100) continue; const c = this.cats[this.pc[i]]; if (c === 'city' || c === 'neighborhood') continue; const d = mi(this.px[i] / 1e5, this.py[i] / 1e5, [lng, lat]); if (d < bd) { bd = d; b = { name: this.pn[i], sub: this.pcities[this.pcity[i]], cat: c, lng: this.px[i] / 1e5, lat: this.py[i] / 1e5 }; } } return b; }
}
const SMALL = new Set(['the', 'of', 'at', 'in', 'a', 'and', 'on', 'to', 'near']);
const STORES = new Set(['superstore', 'wholesaler', 'warehouse_club_store', 'department_store', 'grocery_store', 'hardware_home_and_garden_store']);
const KIND = { shopping_mall: 'mall shopping center', hospital: 'medical center', college_university: 'campus', airport: 'airport', ferry_service: 'ferry terminal dock', stadium_arena: 'stadium arena', superstore: 'store', grocery_store: 'store market', coffee_shop: 'cafe coffee', gas_station: 'gas' };
function edits(a, b, lim) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); lo = Math.min(lo, q[j]); } if (lo > lim) return lo; p = q; } return p[b.length]; }
// all query words must start a word in the text; returns 1..2 (2 = matches from the front)
function tokens(text, tk) { let first = 0; for (let i = 0; i < tk.length; i++) { const p = text.indexOf(' ' + tk[i]); if (p < 0) return 0; if (i === 0 && p === 0) first = 1; } return 1 + first; }
