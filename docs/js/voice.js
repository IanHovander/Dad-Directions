// Plays Dad's lines in order. Falls back to the phone's own voice for any line without a clip.
import { guess } from './pace.js';
export class Voice {
  constructor() { this.mode = 'dad'; this.q = []; this.busy = false; this.buf = new Map(); this.clips = new Set(); this.token = 0; this.len = new Map(); this.hush = 0; this.ready = Promise.all([['clips', ''], ['roads', 'road/'], ['should', 'should/'], ['exits', 'exit/'], ['places', 'place/']].map(([f, at]) => fetch(`voice/${f}.json`).then((r) => (r.ok ? r.json() : [])).then((a) => { for (const x of a) this.clips.add(at + x); }).catch(() => {}))); }
  unlock() { // browsers only allow sound after a tap
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) this.ctx = new C(); } if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.primed && window.speechSynthesis) { this.primed = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  }
  async clip(id) { if (this.buf.has(id)) return this.buf.get(id); const p = fetch(`voice/${id}.mp3`).then((r) => { if (!r.ok) throw new Error('missing clip'); return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)).then((b) => { this.len.set(id, b.duration); return b; }); this.buf.set(id, p); p.catch(() => this.buf.delete(id)); return p; }
  preload(items) { if (this.ctx && this.mode === 'dad') for (const i of items) if (this.clips.has(i.id)) this.clip(i.id).catch(() => {}); }
  stop() { this.token++; this.q = []; this.busy = false; this.hush = 0; this.now = null; try { this.src?.stop(); } catch {} this.src = null; if (window.speechSynthesis) speechSynthesis.cancel(); }
  // items: [{id, text}]. Resolves once everything queued here has been said (or stopped).
  say(items, { interrupt = false, onitem } = {}) { if (interrupt) this.stop(); if (this.mode === 'off') { this.hush = Math.max(performance.now(), this.hush) + items.reduce((t, x) => t + this.takes(x), 0) * 1000; return Promise.resolve(); } return new Promise((done) => { items.forEach((it, i) => this.q.push({ it, onitem, done: i === items.length - 1 ? done : null })); if (!items.length) done(); this.run(); }); }
  takes(it) { return (this.len.get(it.id) ?? guess(it)) + 0.19; }
  // seconds of talking still to come (with the sound off, the time it would have taken)
  left() { const t = performance.now(); if (this.mode === 'off') return Math.max(0, this.hush - t) / 1000; if (!this.busy) return 0; const n = this.now; return (n ? (n.end ? Math.max(0.05, (n.end - t) / 1000) : this.takes(n.it)) : 0) + this.q.reduce((s, x) => s + this.takes(x.it), 0); }
  // forget lines about the hills that are still waiting, when something more important comes up
  skipHills() { this.q = this.q.filter((x) => { if (x.it.k == null) return true; x.done?.(); return false; }); }
  async run() {
    if (this.busy) return; this.busy = true; const t = this.token;
    while (this.q.length && t === this.token) { const { it, onitem, done } = this.q.shift(); this.now = { it }; onitem?.(it); const his = it.id?.startsWith('place/'); /* the name of the place is only ever said in his voice */ try { if (this.mode === 'dad' && this.clips.has(it.id) && this.ctx) await this.play(it.id, t); else if (!his) await this.phone(it.text, t); } catch { if (!his) await this.phone(it.text, t); } done?.(); if (t === this.token) await new Promise((r) => setTimeout(r, it.join ? 30 : 190)); }
    if (t === this.token) { this.busy = false; this.now = null; }
  }
  async play(id, t) { const b = await this.clip(id); if (t !== this.token) return; await new Promise((r) => { const s = this.src = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.onended = r; s.start(); if (this.now) this.now.end = performance.now() + b.duration * 1000; setTimeout(r, b.duration * 1000 + 700); }); }
  phone(text, t) { return new Promise((r) => { if (!window.speechSynthesis || t !== this.token) return r(); const u = new SpeechSynthesisUtterance(speakable(text)); u.lang = 'en-US'; u.rate = 0.95; const v = speechSynthesis.getVoices().filter((x) => /^en[-_]US/i.test(x.lang)); if (v.length) u.voice = v.find((x) => x.default) || v[0]; u.onend = u.onerror = r; speechSynthesis.speak(u); setTimeout(r, 1500 + text.length * 95); }); }
}
const speakable = (s) => s.replace(/\bNE\b/g, 'Northeast').replace(/\bNW\b/g, 'Northwest').replace(/\bSE\b/g, 'Southeast').replace(/\bSW\b/g, 'Southwest').replace(/\bSt\b/g, 'Street').replace(/\bAve\b/g, 'Avenue').replace(/\bRd\b/g, 'Road').replace(/\bBlvd\b/g, 'Boulevard').replace(/\bPl\b/g, 'Place').replace(/\bLn\b/g, 'Lane').replace(/\bCt\b/g, 'Court').replace(/\bPkwy\b/g, 'Parkway').replace(/\bHwy\b/g, 'Highway').replace(/\bSR\b/g, 'State Route').replace(/(\d) ft\b/g, '$1 feet').replace(/ [NSEW] (?=[A-Z0-9])/g, (m) => ({ N: ' North ', S: ' South ', E: ' East ', W: ' West ' }[m.trim()]));
