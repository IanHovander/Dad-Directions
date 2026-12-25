import fs from 'fs'; import zlib from 'zlib';
export const ab = (f) => { const b = zlib.gunzipSync(fs.readFileSync(new URL('../docs/data/' + f, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
