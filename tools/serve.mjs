// Local preview: node tools/serve.mjs  ->  http://localhost:8080
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(new URL('../docs', import.meta.url).pathname), port = +process.env.PORT || 8080;
const T = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', mp3: 'audio/mpeg', woff2: 'font/woff2' };
http.createServer((q, s) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)), f = p.endsWith('/') || p === root ? path.join(p, 'index.html') : p; if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('Not found'); }
  const n = fs.statSync(f).size, h = { 'Content-Type': T[f.split('.').pop()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (m) { const a = +m[1], b = Math.min(n - 1, m[2] ? +m[2] : n - 1); s.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${b}/${n}`, 'Content-Length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(s); } else { s.writeHead(200, { ...h, 'Content-Length': n }); fs.createReadStream(f).pipe(s); }
}).listen(port, () => console.log(`http://localhost:${port}`));
