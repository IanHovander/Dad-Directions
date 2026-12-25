import fs from 'fs'; import { ab } from './load.mjs'; import { Roads, Search } from '../docs/js/engine.js'; import { narrate } from '../docs/js/narrator.js';
const phrases = JSON.parse(fs.readFileSync(new URL('../docs/voice/phrases.json', import.meta.url)));
const R = new Roads(ab('roads.bin.gz')), S = new Search(ab('places.bin.gz'), ab('addr.bin.gz'));
R.exits = JSON.parse(fs.readFileSync(new URL('../docs/data/exits.json', import.meta.url)));
for (const p of (process.argv[2] || 'sammamish high school>crossroads bellevue;sammamish high school>glendale country club;sammamish high school>pike place marketfront;sammamish high school>bainbridge island museum of art').split(';')) {
  const [a, b] = p.split('>').map((q) => S.find(q)[0]); const r = R.route(R.access(a, S.streetOf(a), a.cat !== 'address'), R.access(b, S.streetOf(b), b.cat !== 'address'), 0), n = narrate(r, { phrases });
  console.log(`\n=== ${a.name} -> ${b.name}  ${(r.dist / 1609).toFixed(1)}mi up ${Math.round(n.total.up)} down ${Math.round(n.total.down)}`); for (const s of n.steps) console.log(`${(s.d / 1609).toFixed(2)} [${s.ctx || ''}] ${s.dad}\n      ${s.named}`);
}
