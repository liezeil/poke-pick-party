#!/usr/bin/env node
'use strict';
// Dependency-free PNG icon generator: rounded green square with a white pill glyph.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const outDir = path.resolve(__dirname, '..', 'extension', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// signed distance to a rounded rect centered at (cx,cy) with half-size (hx,hy), radius r
function sdRound(x, y, cx, cy, hx, hy, r) {
  const dx = Math.abs(x - cx) - (hx - r), dy = Math.abs(y - cy) - (hy - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function render(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const s = size;
  for (let y = 0; y < s; y++) {
    raw[y * (s * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < s; x++) {
      const px = x + 0.5, py = y + 0.5;
      // 4x4 supersampling for antialiasing
      let bg = 0, fg = 0, bar = 0;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const sx = x + (i + 0.5) / 4, sy = y + (j + 0.5) / 4;
        if (sdRound(sx, sy, s / 2, s / 2, s / 2, s / 2, s * 0.22) <= 0) bg++;
        if (sdRound(sx, sy, s / 2, s / 2, s * 0.36, s * 0.2, s * 0.2) <= 0) fg++;
        if (sdRound(sx, sy, s / 2, s / 2, s * 0.22, s * 0.04, s * 0.04) <= 0) bar++;
      }
      const a = bg / 16, f = fg / 16, b = bar / 16;
      // green bg (#1a7f37), white pill, green bar inside pill (the "•••" / tier text)
      let r = 26, g = 127, bl = 55;
      r += (255 - r) * f; g += (255 - g) * f; bl += (255 - bl) * f;
      r += (26 - r) * b; g += (127 - g) * b; bl += (55 - bl) * b;
      const o = y * (s * 4 + 1) + 1 + x * 4;
      raw[o] = Math.round(r); raw[o + 1] = Math.round(g); raw[o + 2] = Math.round(bl); raw[o + 3] = Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s, 0); ihdr.writeUInt32BE(s, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(outDir, 'icon' + size + '.png'), render(size));
}
console.log('gen-icons: wrote icons to ' + outDir);
