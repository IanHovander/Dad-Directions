// When Dad speaks, and how fast the preview drives. A real drive and the preview share the same rules,
// so every line comes at the same spot on the road in both.
import { lead, main, beats } from './narrator.js';
export const guess = (it) => 0.2 + it.text.length * 0.056; // seconds a line takes, before its clip has loaded
const GAP = 0.19, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// the usual speed of the road at each point, in meters a second
export function speeds(p) { const D = p.drive?.length ? p.drive : [{ a: 0, v: 13 }]; return (d) => { let lo = 0, hi = D.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (D[m].a <= d + 1) lo = m; else hi = m - 1; } return D[lo].v || 9; }; }

// everything he'll say after setting off, in order, with how many seconds ahead of the spot to start
export function script(p, names, road = speeds(p)) {
  const items = []; p.steps.forEach((s, i) => {
    if (i && s.type !== 'arrive') { const type = p.men[i - 1]?.type, fast = ['exit', 'fork', 'ramp'].includes(type), L = lead(s, names); const say = main(s, names).reduce((t, x) => t + guess(x) + GAP, 0); items.push({ k: 'turn', i, d: s.d, s, fast, say, all: L.reduce((t, x) => t + guess(x) + GAP, 0), ahead: Math.max(fast ? 13 : 10, say + 3) }); if (fast) items.push({ k: 'early', i, d: s.d, s }); }
    beats(s, names, true).forEach((b, j) => items.push({ k: 'beat', i, j, d: b.d, b, s, ahead: b.k === 'curve' ? 7 : 3 }));
  });
  const T = items.filter((x) => x.k === 'turn'); let need = 0, next = null; for (let i = T.length - 1; i >= 0; i--) { const x = T[i], least = x.say + 2.5, gap = next ? (next.d - x.d) / road(x.d) : 1e9; need = Math.max(least, next ? x.all + need - gap : 0); x.ahead = Math.max(x.ahead, need); next = x; } // two turns close together: start the first one sooner
  return items;
}
// how far ahead of the spot, in meters, at this speed
export const reach = (x, v) => (v = Math.max(v, 5), x.k === 'turn' ? Math.max(90, v * x.ahead) : Math.max(x.b.k === 'curve' ? 45 : 25, v * x.ahead));
export const arriving = (v) => 31 + Math.max(0, v - 4) * 1.8; // "right there on your right", about 100 ft early

// Preview speed. s: { d, v, dist, road(d), left: seconds of talking to go, opening: still on his first sentence,
//   next: meters until his next line starts, turn: meters to the turn ahead (Infinity if none), told: he's telling you about that turn now }
export function cruise(s, dt) {
  const road = s.road(s.d), brisk = clamp(road * 1.35, 9, 42), slow = Math.max(4, road * 0.55); let want;
  if (s.opening) want = 0; // hear which way to go, then pull out
  else if (s.left > 0) { want = Math.min(brisk, Math.max(slow, s.next / s.left)); if (s.told) want = Math.min(want, Math.max(1.5, (s.turn - 12) / s.left)); } // let him finish before the next thing
  else { const gap = Math.max(0, Math.min(s.next, s.turn) - brisk); want = Math.min(260, Math.max(road * 6, gap / 14), brisk + gap / 1.3); } // nothing to say for a while: get on with it
  if (s.turn < 130) want = Math.min(want, Math.sqrt(100 + 12 * Math.max(0, s.turn - 8))); // ease into the turn
  if (s.dist - s.d < 60) want = Math.min(want, 3 + (s.dist - s.d) / 2.4);
  const up = s.left > 0 ? 9 : 26; return want > s.v ? Math.min(want, s.v + up * dt) : s.v + (want - s.v) * (1 - Math.exp(-7 * dt));
}
