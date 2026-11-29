// Procedural 64x64 gift illustrations on a type-colored backdrop. Original pixel drawings, no logos or text.
import { TEX, GIFT_ART } from './keys.js';
import { C, makeCanvas, px, ellipse, line, rng, registerCanvas } from './draw.js';
import { shade, tint, mix } from './palettes.js';
import { outlinePass } from './characters.js';

const S = GIFT_ART;
const INK = C.ink;
// rounded-corner rect (corner pixels cut)
const rr = (c, col, x, y, w, h) => { px(c, col, x + 1, y, w - 2, h); px(c, col, x, y + 1, w, h - 2); };
function thick(c, col, x0, y0, x1, y1, t) { // thick line using squares
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) px(c, col, Math.round(x0 + ((x1 - x0) * i) / n) - (t >> 1), Math.round(y0 + ((y1 - y0) * i) / n) - (t >> 1), t, t);
}

// ---------- backdrop ----------
function backdrop(c, info) {
  const top = tint(info.color, 0.45), mid = info.color, low = mix(info.color, info.dark, 0.5);
  px(c, top, 0, 0, S, 22); px(c, mid, 0, 22, S, 22); px(c, low, 0, 44, S, 20);
  for (let x = 0; x < S; x += 2) { px(c, mid, x + (x % 4 ? 0 : 1), 20, 1, 1); px(c, low, x + (x % 4 ? 0 : 1), 42, 1, 1); } // dither seams
  const r = rng(info.icon.length * 7 + 3), faint = shade(info.color, 0.14), light = tint(info.color, 0.6);
  switch (info.icon) {
    case 'gear': [[10, 12, 9], [54, 52, 11]].forEach(([x, y, rad]) => { ellipse(c, faint, x, y, rad, rad); ellipse(c, mid, x, y, rad - 3, rad - 3); for (let a = 0; a < 8; a++) px(c, faint, Math.round(x + Math.cos(a * 0.785) * (rad + 2)) - 1, Math.round(y + Math.sin(a * 0.785) * (rad + 2)) - 1, 3, 3); }); break;
    case 'fist': for (let a = 0; a < 16; a++) line(c, a % 2 ? light : faint, 32, 30, Math.round(32 + Math.cos(a * 0.3927) * 46), Math.round(30 + Math.sin(a * 0.3927) * 46)); break;
    case 'snowflake': for (let i = 0; i < 16; i++) px(c, C.white, (r() * 62) | 0, (r() * 44) | 0, i % 3 ? 1 : 2, i % 3 ? 1 : 2); ellipse(c, C.snow, 32, 66, 40, 14); break;
    case 'wing': [[12, 10, 8, 3], [50, 18, 9, 3], [40, 8, 6, 2]].forEach(([x, y, rx, ry]) => { ellipse(c, C.white, x, y, rx, ry); ellipse(c, C.white, x - 4, y - 2, rx - 3, ry); }); break;
    case 'leaf': ellipse(c, shade(info.color, 0.2), 14, 58, 26, 14); ellipse(c, shade(info.color, 0.1), 52, 60, 22, 12); for (let i = 0; i < 10; i++) px(c, light, (r() * 62) | 0, 46 + ((r() * 16) | 0), 1, 2); break;
    case 'flame': for (let i = 0; i < 14; i++) px(c, i % 2 ? '#ffd860' : '#fff0a0', (r() * 62) | 0, (r() * 50) | 0, 1, 1 + (i % 2)); break;
    case 'bolt': [[8, 4], [52, 24], [14, 30]].forEach(([x, y]) => { px(c, light, x + 2, y, 3, 2); px(c, light, x, y + 2, 3, 2); px(c, light, x + 2, y + 4, 3, 2); }); break;
    default: for (let i = 0; i < 12; i++) { const x = (r() * 60) | 0, y = (r() * 40) | 0; px(c, light, x, y, 1, 3); px(c, light, x - 1, y + 1, 3, 1); }
  }
  px(c, shade(info.dark, 0.2), 0, 52, S, 12); px(c, low, 0, 52, S, 1); // floor strip
}

// ---------- item drawers (draw on transparent layer; outline added later) ----------
function shorts(body, trim, long = 22) {
  return (c) => {
    const dk = shade(body, 0.22), lt = tint(body, 0.35), end = 20 + long;
    px(c, body, 14, 14, 36, 16); px(c, body, 14, 30, 16, end - 30); px(c, body, 34, 30, 16, end - 30);
    px(c, dk, 14, 28, 16, 2); px(c, dk, 34, 28, 16, 2); px(c, dk, 30, 30, 4, 1);
    px(c, shade(body, 0.3), 14, 14, 36, 6); px(c, trim, 14, 14, 36, 1); px(c, lt, 14, 15, 36, 1);       // waistband
    px(c, C.white, 30, 18, 1, 6); px(c, C.white, 33, 18, 1, 6); px(c, C.white, 30, 24, 1, 1); px(c, C.white, 33, 24, 1, 1);  // drawstring
    px(c, dk, 14, end - 3, 16, 3); px(c, dk, 34, end - 3, 16, 3);                                            // hems
    px(c, trim, 15, 22, 2, end - 24); px(c, trim, 47, 22, 2, end - 24);                                      // side panels
    px(c, lt, 20, 22, 1, 5); px(c, lt, 43, 22, 1, 5);
  };
}
function tank(body, trim) {
  return (c) => {
    rr(c, body, 18, 20, 28, 34);
    px(c, body, 20, 8, 5, 14); px(c, body, 39, 8, 5, 14);
    px(c, C.ink, 25, 8, 14, 3); ellipse(c, '#cfd8e8', 32, 10, 6, 5); px(c, body, 25, 6, 14, 3);
    ellipse(c, '#cfd8e8', 32, 9, 5, 4);
    px(c, trim, 18, 34, 28, 3); px(c, trim, 18, 50, 28, 4); px(c, shade(body, 0.15), 18, 24, 3, 28); px(c, shade(body, 0.15), 43, 24, 3, 28);
    ellipse(c, '#d8ee4a', 32, 28, 3, 3); px(c, C.white, 30, 27, 4, 1);
  };
}
function crewneck(c) {
  const g = '#b9bfcd', gd = shade(g, 0.2);
  rr(c, g, 17, 16, 30, 36); // body
  thick(c, g, 17, 18, 6, 40, 9); thick(c, g, 47, 18, 58, 40, 9);
  px(c, gd, 17, 48, 30, 4); px(c, gd, 2, 40, 9, 3); px(c, gd, 53, 40, 9, 3);
  ellipse(c, gd, 32, 16, 8, 4); ellipse(c, '#e7ebf3', 32, 17, 6, 3);
  ellipse(c, '#d8ee4a', 32, 33, 8, 8); ellipse(c, '#a8c820', 33, 34, 6, 6); ellipse(c, '#d8ee4a', 32, 33, 6, 6);
  line(c, C.white, 26, 28, 30, 33); line(c, C.white, 30, 33, 28, 39); line(c, C.white, 38, 28, 34, 33); line(c, C.white, 34, 33, 36, 39);
}
function racquet(c) {
  const ca = Math.cos(0.65), sa = Math.sin(0.65), cx = 40, cy = 22;
  for (let y = 0; y < 50; y++) for (let x = 20; x < 64; x++) {
    const dx = x - cx, dy = y - cy, u = dx * ca + dy * sa, v = -dx * sa + dy * ca, d = (u * u) / (13 * 13) + (v * v) / (17 * 17);
    if (d <= 1 && d > 0.62) px(c, d > 0.85 ? '#1d4f9a' : '#2a7fe0', x, y);
    else if (d <= 0.62 && (((Math.round(u) % 4) + 4) % 4 === 0 || ((Math.round(v) % 4) + 4) % 4 === 0)) px(c, '#f4f1ea', x, y);
  }
  thick(c, '#1d4f9a', 31, 33, 26, 41, 3); thick(c, '#2b2b36', 26, 41, 10, 58, 5); thick(c, '#f4f1ea', 24, 44, 22, 46, 2); thick(c, '#f4f1ea', 18, 51, 16, 53, 2);
}
// wristwatch: {dial, bezel, bezel2, strap, steel, hands, marks, sunburst, gmt, sub}
function watch(o) {
  return (c) => {
    const st = o.steel ? ['#aab4c4', '#7c8798'] : [o.strap, shade(o.strap, 0.25)];
    px(c, st[0], 24, 0, 16, 20); px(c, st[0], 24, 44, 16, 20);
    for (let y = o.steel ? 2 : 3; y < 62; y += o.steel ? 4 : 5) { if (y > 16 && y < 48) continue; px(c, st[1], 24, y, 16, 1); if (!o.steel) { px(c, tint(o.strap, 0.4), 26, y + 2, 1, 1); px(c, tint(o.strap, 0.4), 37, y + 2, 1, 1); } }
    if (o.steel) { px(c, st[1], 31, 0, 2, 20); px(c, st[1], 31, 44, 2, 20); }
    px(c, '#ccd4e0', 47, 29, 4, 6); px(c, '#8a95a8', 47, 33, 4, 1);                              // crown
    ellipse(c, o.case || '#c8d0dc', 32, 32, 17, 17);
    for (let a = 0; a < 360; a += 3) {                                                           // bezel ring
      const x = 32 + Math.cos((a * Math.PI) / 180) * 15, y = 32 + Math.sin((a * Math.PI) / 180) * 15;
      px(c, a > 90 && a < 270 && o.bezel2 ? o.bezel2 : o.bezel, Math.round(x) - 1, Math.round(y) - 1, 3, 3);
    }
    ellipse(c, shade(o.dial, 0.35), 32, 32, 12, 12); ellipse(c, o.dial, 32, 32, 11, 11);
    if (o.sunburst) for (let a = 0; a < 360; a += 15) line(c, tint(o.dial, 0.25), 32, 32, Math.round(32 + Math.cos((a * Math.PI) / 180) * 11), Math.round(32 + Math.sin((a * Math.PI) / 180) * 11));
    for (let h = 0; h < 12; h++) { const a = (h * Math.PI) / 6; px(c, o.marks, Math.round(32 + Math.cos(a) * 9) - (h % 3 ? 0 : 1), Math.round(32 + Math.sin(a) * 9) - (h % 3 ? 0 : 1), h % 3 ? 1 : 2, h % 3 ? 1 : 2); }
    if (o.sub) { ellipse(c, shade(o.dial, 0.2), 32, 38, 3, 3); px(c, o.hands, 32, 36, 1, 3); }
    line(c, o.hands, 32, 32, 32, 24); line(c, o.hands, 32, 32, 38, 36); px(c, o.hands, 31, 31, 3, 3);
    if (o.gmt) line(c, '#e03a3a', 32, 32, 25, 27);
    px(c, 'rgba(255,255,255,0.35)', 24, 24, 5, 2); px(c, 'rgba(255,255,255,0.25)', 25, 26, 2, 3);
  };
}
function suitcase(c) {
  const b = '#35466e', l = '#4a6094', d = '#222e4c';
  px(c, '#9aa3b4', 22, 2, 3, 12); px(c, '#9aa3b4', 39, 2, 3, 12); px(c, '#2b2b36', 20, 2, 24, 4);
  rr(c, b, 12, 12, 40, 44); for (let x = 18; x < 50; x += 7) { px(c, l, x, 14, 2, 40); px(c, d, x + 2, 14, 1, 40); }
  px(c, '#8a95a8', 12, 12, 40, 2); px(c, '#8a95a8', 12, 54, 40, 2); px(c, '#c8d0dc', 12, 12, 4, 4); px(c, '#c8d0dc', 48, 12, 4, 4);
  px(c, '#c8d0dc', 12, 52, 4, 4); px(c, '#c8d0dc', 48, 52, 4, 4); rr(c, '#c8d0dc', 26, 24, 12, 4); px(c, '#2b2b36', 28, 25, 8, 2);
  ellipse(c, '#2b2b36', 18, 59, 3, 3); ellipse(c, '#2b2b36', 46, 59, 3, 3); px(c, C.white, 17, 58, 1, 1);
}
function cardHolder(c) {
  const b = '#2d3a63', l = '#46568a';
  rr(c, '#f4f1ea', 20, 12, 20, 14); rr(c, '#e8b8c8', 27, 14, 22, 14); px(c, '#c88aa0', 30, 20, 8, 1);
  rr(c, b, 10, 24, 44, 30);
  for (let i = -30; i < 50; i += 6) { line(c, l, 10 + i, 24, 10 + i + 30, 54); line(c, l, 54 - i, 24, 54 - i - 30, 54); }
  px(c, b, 10, 24, 44, 1); rr(c, shade(b, 0.25), 10, 24, 44, 8); px(c, C.gold, 10, 31, 44, 1);
  ellipse(c, C.gold, 32, 36, 4, 4); ellipse(c, '#ffe28a', 32, 35, 2, 2); px(c, C.goldDark, 31, 38, 3, 1);
  px(c, shade(b, 0.3), 10, 52, 44, 2);
}
function golf(c) {
  const g = '#2f6a38', gl = '#4a9a4e', gd = '#1f4a28';
  [[22, 18, 18, 8, '#c8d0dc'], [30, 14, 12, 16, '#2b2b36'], [38, 14, 16, 22, '#c8d0dc']].forEach(([x, y, , , col], i) => { thick(c, '#8a95a8', x, 24, x + (i - 1) * 4, 8, 2); rr(c, col, x + (i - 1) * 4 - 3, 4 + i % 2 * 2, 7, 5); });
  thick(c, '#3a3446', 24, 38, 14, 60, 2); thick(c, '#3a3446', 40, 38, 50, 60, 2);
  for (let y = 22; y < 56; y++) { const w = 20 - Math.floor((y - 22) * 0.1); px(c, g, 32 - Math.floor(w / 2) - 2, y, w + 4, 1); }
  px(c, gl, 22, 24, 4, 30); px(c, gd, 40, 24, 4, 30); rr(c, '#3a3446', 20, 20, 24, 5);
  px(c, C.white, 22, 36, 20, 3); rr(c, C.red, 25, 42, 14, 10); px(c, C.redDark, 25, 50, 14, 2); px(c, C.gold, 31, 42, 2, 3);
  thick(c, '#5a3a22', 22, 26, 42, 50, 2);
  ellipse(c, C.white, 54, 55, 3, 3); px(c, '#c8c8d0', 55, 56, 1, 1); px(c, C.red, 52, 58, 5, 1);
}
function skis(c) {
  [['#2a7fe0', 8, 58, 44, 4], ['#f4f1ea', 20, 60, 56, 6]].forEach(([col, x0, y0, x1, y1], i) => {
    thick(c, '#2b2b36', x0 - 1, y0 + 1, x1 + 1, y1 + 1, 7); thick(c, col, x0, y0, x1, y1, 5); thick(c, i ? '#2a7fe0' : '#f4f1ea', x0 + 3, y0 - 3, x1 - 2, y1 + 2, 1);
    px(c, col, x1 - 1, y1 - 4, 4, 3);
  });
  px(c, '#2b2b36', 26, 28, 8, 5); px(c, C.red, 27, 29, 6, 2);
  rr(c, '#d9534f', 38, 36, 20, 18); rr(c, '#2b2b36', 38, 46, 22, 8); px(c, C.white, 40, 38, 14, 2); px(c, '#2b2b36', 42, 42, 12, 2); px(c, '#c8d0dc', 44, 50, 10, 1); px(c, C.gold, 48, 38, 3, 2);
  px(c, '#8a95a8', 41, 40, 2, 8);
}
function jacket(c) {
  const b = '#2a8fa0', d = '#1a6070', l = '#4cb4c4';
  rr(c, b, 16, 20, 32, 36); thick(c, b, 17, 22, 5, 50, 11); thick(c, b, 47, 22, 59, 50, 11);
  px(c, d, 2, 48, 11, 4); px(c, d, 51, 48, 11, 4); px(c, d, 16, 52, 32, 4);
  ellipse(c, d, 32, 16, 12, 9); ellipse(c, b, 32, 17, 10, 8); ellipse(c, '#0f4a58', 32, 19, 6, 5); ellipse(c, l, 25, 11, 3, 2);
  px(c, '#0f4a58', 31, 22, 2, 34); px(c, '#e8b83c', 31, 24, 2, 4); px(c, d, 20, 30, 9, 1); px(c, d, 20, 31, 1, 7); px(c, d, 28, 31, 1, 7); px(c, shade(b, 0.1), 21, 32, 7, 5);
  px(c, l, 18, 24, 2, 26); px(c, d, 44, 24, 2, 28); px(c, '#e8b83c', 36, 44, 2, 3);
}
function camera(c) {
  px(c, '#8a95a8', 40, 11, 7, 9); px(c, '#2b2b36', 41, 12, 5, 7); px(c, '#4cb4c4', 42, 13, 3, 3);
  rr(c, '#2b2b36', 6, 20, 52, 28); rr(c, '#c8d0dc', 6, 20, 52, 7); px(c, '#f4f1ea', 6, 20, 52, 1);
  px(c, '#3e3e4c', 6, 30, 10, 16); [32, 35, 38, 41, 44].forEach((y) => px(c, '#2b2b36', 7, y, 8, 1));
  px(c, C.white, 12, 15, 7, 5); px(c, '#ffe28a', 13, 16, 5, 3); px(c, C.red, 52, 15, 4, 5); px(c, '#c8d0dc', 22, 16, 8, 4);
  ellipse(c, '#c8d0dc', 36, 34, 14, 14); ellipse(c, '#4a4a58', 36, 34, 12, 12); ellipse(c, '#1c2a4a', 36, 34, 9, 9); ellipse(c, '#2a4a8a', 36, 34, 6, 6); ellipse(c, '#4a7ac8', 35, 33, 3, 3);
  px(c, C.white, 31, 29, 3, 2); px(c, C.white, 41, 40, 2, 1); px(c, '#c8d0dc', 50, 24, 6, 4); px(c, '#8a95a8', 50, 27, 6, 1);
  px(c, '#2b2b36', 6, 46, 52, 2);
}
function ps5(c) {
  rr(c, '#f4f6fb', 26, 4, 8, 52); rr(c, '#f4f6fb', 40, 4, 8, 52); px(c, '#c8d0dc', 26, 40, 8, 16); px(c, '#c8d0dc', 40, 40, 8, 16);
  px(c, '#2b2b3a', 33, 6, 8, 52); px(c, '#4a5ad0', 34, 54, 6, 2); px(c, '#1f1f2b', 36, 8, 2, 40);
  rr(c, '#e8ecf4', 24, 56, 26, 4); px(c, '#9aa3b4', 24, 59, 26, 1);
  // game case with sunset art (no title text)
  rr(c, '#232338', 2, 20, 22, 32); px(c, '#ff7ac8', 4, 22, 18, 10); px(c, '#ffb04a', 4, 30, 18, 6); px(c, '#4ff0ff', 4, 36, 18, 8);
  ellipse(c, '#fff0a0', 13, 33, 5, 5); px(c, '#232338', 4, 34, 18, 1); px(c, '#232338', 4, 37, 18, 1); px(c, '#232338', 4, 47, 18, 4); px(c, C.white, 6, 48, 6, 1);
  // controller
  rr(c, '#f4f6fb', 44, 40, 18, 12); ellipse(c, '#f4f6fb', 47, 49, 4, 5); ellipse(c, '#f4f6fb', 59, 49, 4, 5); px(c, '#2b2b3a', 49, 42, 10, 5); ellipse(c, '#2b2b3a', 49, 47, 2, 2); ellipse(c, '#2b2b3a', 57, 47, 2, 2);
  px(c, '#4a5ad0', 52, 41, 4, 1);
}
function parachute(c) {
  const cols = [C.red, C.white, C.blue, C.white, C.red, C.white, C.blue];
  for (let y = 4; y < 28; y++) for (let x = 6; x < 58; x++) {
    const dx = x - 32, dy = y - 28; if ((dx * dx) / (26 * 26) + (dy * dy) / (24 * 24) > 1) continue;
    px(c, cols[Math.min(6, Math.floor((x - 6) / 7.5))], x, y);
  }
  [6, 13, 21, 28, 36, 43, 51].forEach((x) => px(c, C.ink, x, 25 + (x % 2), 1, 3));
  px(c, 'rgba(255,255,255,0.4)', 14, 8, 10, 2);
  [8, 20, 32, 44, 56].forEach((x) => line(c, '#e8e0cc', x, 28, 32, 44));
  rr(c, '#e0a020', 28, 44, 8, 8); px(c, '#2b2b36', 28, 48, 8, 2); ellipse(c, C.skin, 32, 41, 3, 3); px(c, '#d9534f', 29, 38, 6, 2);
  thick(c, '#e0a020', 28, 45, 24, 36, 2); thick(c, '#e0a020', 36, 45, 40, 36, 2);
  thick(c, '#3a3a52', 29, 52, 26, 60, 3); thick(c, '#3a3a52', 35, 52, 38, 60, 3);
}
function boxingGloves(c) {
  const k = '#26262e', kl = '#4a4a5a', kd = '#121218', g = '#d0a050', gl = '#f4d08a', gd = '#8a6028';
  // side-view glove: wide padded fist leaning forward over a narrower cuff
  const glove = (ox, oy, gold) => {
    ellipse(c, k, ox + 12, oy + 12, 12, 11);                                          // padded fist
    px(c, k, ox + 3, oy + 14, 18, 9);
    ellipse(c, kl, ox + 8, oy + 4, 5, 2); px(c, kl, ox + 2, oy + 8, 2, 7);            // shine
    if (gold) {                                                                       // gold palm + thumb facing us
      ellipse(c, g, ox + 15, oy + 15, 7, 6); ellipse(c, gl, ox + 13, oy + 12, 3, 2);
      line(c, gd, ox + 9, oy + 19, ox + 20, oy + 19); line(c, gd, ox + 15, oy + 9, ox + 15, oy + 19);
    } else {
      for (let x = ox + 8; x < ox + 22; x += 3) px(c, kl, x, oy + 14, 1, 1);          // perforated panel
      line(c, kd, ox + 6, oy + 19, ox + 21, oy + 19);                                 // finger seam
    }
    rr(c, k, ox + 4, oy + 23, 16, 16);                                                // cuff
    px(c, g, ox + 4, oy + 27, 16, 5); px(c, gl, ox + 4, oy + 27, 16, 1); px(c, gd, ox + 4, oy + 31, 16, 1); // strap
    px(c, kl, ox + 5, oy + 33, 1, 5); px(c, kd, ox + 4, oy + 37, 16, 2);
  };
  glove(33, 6, false);
  glove(8, 13, true);
}
function jersey(c) {
  const b = '#22222a', d = '#141418', t = '#c8ccd4', w = '#f4f1ea';
  // body + shoulder straps, scooped armholes
  px(c, b, 22, 4, 7, 12); px(c, b, 35, 4, 7, 12);
  rr(c, b, 13, 14, 38, 44);
  for (let y = 14; y < 30; y++) { const cut = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 14) / 16) ** 2)) * 8); c.clearRect(13, y, cut, 1); c.clearRect(51 - cut, y, cut, 1); }
  for (let y = 14; y < 30; y++) { const cut = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 14) / 16) ** 2)) * 8); px(c, t, 13 + cut, y, 2, 1); px(c, t, 49 - cut, y, 2, 1); }
  px(c, t, 21, 4, 2, 11); px(c, t, 41, 4, 2, 11);                                    // strap piping
  c.clearRect(29, 4, 6, 4); for (let y = 4; y < 14; y++) { const hw = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 4) / 10) ** 2)) * 6); c.clearRect(32 - hw, y, hw * 2, 1); px(c, t, 32 - hw - 1, y, 1, 1); px(c, t, 32 + hw, y, 1, 1); }
  px(c, t, 28, 14, 8, 1);                                                             // neck V bottom
  px(c, d, 13, 54, 38, 4); px(c, t, 13, 53, 38, 1);                                   // hem
  px(c, '#3a3a46', 15, 30, 2, 22);                                                    // side shading
  // number 21 (white with silver outline)
  const two = ['####', '...#', '...#', '####', '#...', '#...', '####'];
  const one = ['.#', '##', '.#', '.#', '.#', '.#', '##'];
  const glyph = (rows, ox, oy) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') { px(c, t, ox + x * 2 - 1, oy + y * 2 - 1, 4, 4); } }));
  const fill = (rows, ox, oy) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') px(c, w, ox + x * 2, oy + y * 2, 2, 2); }));
  glyph(two, 22, 26); glyph(one, 36, 26); fill(two, 22, 26); fill(one, 36, 26);
}
function vrHeadset(c) {
  const w = '#f4f6fb', s = '#c8d0dc', d = '#8a95a8', k = '#2b2b36';
  // head strap: back half of a ring behind the visor
  for (let a = 0; a < 360; a += 2) {                                                 // headband ring around the visor
    const t = (a * Math.PI) / 180, x = Math.round(24 + Math.cos(t) * 24), y = Math.round(18 + Math.sin(t) * 10);
    px(c, a > 180 && a < 360 ? s : d, x - 1, y - 1, 3, 3);
  }
  // visor
  rr(c, w, 4, 12, 40, 24); rr(c, w, 3, 14, 42, 20); px(c, s, 4, 31, 40, 5); px(c, '#ffffff', 7, 13, 32, 2);
  px(c, k, 8, 36, 32, 3); px(c, '#3e3e4c', 12, 39, 24, 2);                           // facial interface
  [[9, 19], [20, 25], [31, 19]].forEach(([x, y]) => { rr(c, s, x, y, 8, 5); px(c, k, x + 1, y + 1, 2, 3); px(c, k, x + 5, y + 1, 2, 3); }); // sensor pills
  // controllers: tracking ring + grip
  const ctrl = (x, y) => {
    ellipse(c, w, x, y, 7, 6); ellipse(c, s, x, y, 4, 3); ellipse(c, w, x, y + 1, 2, 1);
    px(c, k, x - 1, y - 1, 3, 2);                                                     // thumbstick
    thick(c, w, x, y + 5, x - 2, y + 13, 5); px(c, s, x - 4, y + 11, 4, 3);
  };
  ctrl(16, 47); ctrl(48, 47);
}
function lightMask(c) {
  const k = '#1e1e26', kl = '#3c3c4a', r = '#ff5050', rd = '#b02828';
  ellipse(c, 'rgba(255,70,70,0.28)', 32, 28, 25, 28);                                 // red halo
  ellipse(c, 'rgba(255,90,90,0.45)', 32, 28, 21, 25);
  px(c, '#3a3a46', 8, 24, 6, 3); px(c, '#3a3a46', 50, 24, 6, 3);                     // side straps
  ellipse(c, k, 32, 28, 18, 22);                                                      // mask
  ellipse(c, kl, 24, 12, 6, 2); px(c, kl, 16, 20, 2, 10);                             // highlight
  for (let y = 10; y < 48; y += 3) for (let x = 17; x < 48; x += 3) {                 // LED grid, glowing
    const dx = (x - 32) / 17, dy = (y - 28) / 21; if (dx * dx + dy * dy > 0.8) continue;
    px(c, (x * 7 + y * 3) % 5 ? rd : r, x, y, 1, 1);
  }
  [[24, 24], [40, 24]].forEach(([x, y]) => { ellipse(c, r, x, y, 5, 3); ellipse(c, '#1a0c10', x, y, 4, 2); }); // eye holes, red rim
  ellipse(c, r, 32, 41, 6, 2); ellipse(c, '#1a0c10', 32, 41, 5, 1);                  // mouth hole
  px(c, kl, 31, 28, 3, 6);                                                            // nose ridge
  px(c, '#4a4a58', 10, 22, 4, 7); px(c, '#7cf5a0', 11, 24, 2, 1); px(c, r, 11, 26, 2, 1); // control pod
}
function chessSet(c) {
  const lt = '#f2e6c8', dk = '#7a5a3a';
  px(c, '#4a3220', 4, 30, 56, 28);                                                    // board rim
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) px(c, (x + y) % 2 ? dk : lt, 7 + x * 8, 32 + y * 4, 8, 4); // squashed squares = perspective
  px(c, '#2e1e12', 4, 56, 56, 2);
  const piece = (x, col, edge, h) => {                                                // pawn-ish piece: base, body, ball head
    rr(c, edge, x - 6, 44, 12, 4); rr(c, col, x - 5, 43, 10, 3);
    px(c, col, x - 3, 44 - h, 6, h); px(c, edge, x + 2, 44 - h, 1, h);
    ellipse(c, col, x, 40 - h, 5, 5); ellipse(c, tint(col, 0.4), x - 2, 38 - h, 1, 1);
  };
  // king: cross on top
  const kx = 22; px(c, '#2b2b36', kx - 1, 4, 3, 9); px(c, '#2b2b36', kx - 4, 7, 9, 3);
  piece(kx, '#2b2b36', '#14141c', 18); px(c, '#4a4a58', kx - 2, 24, 1, 14);
  piece(42, '#f4f1ea', '#b8b0a0', 10);
  // the white piece wears a red-and-white cap, like a little ball
  ellipse(c, C.red, 42, 27, 5, 3); px(c, '#2b2b36', 37, 29, 11, 1); ellipse(c, C.white, 42, 29, 1, 1);
}
function catan(c) {
  // flat-topped hex filled row by row
  const hex = (cx, cy, col, edge) => {
    for (let dy = -7; dy <= 7; dy++) { const hw = 8 - Math.floor(Math.abs(dy) / 2); px(c, Math.abs(dy) === 7 ? edge : col, cx - hw, cy + dy, hw * 2, 1); }
    px(c, edge, cx - 8, cy, 1, 1); px(c, edge, cx + 7, cy, 1, 1);
  };
  const tiles = [[20, 16, '#3f8a34'], [36, 16, '#e8c440'], [12, 31, '#c8603a'], [28, 31, '#9ad870'], [44, 31, '#8a95a8'], [20, 46, '#e8c440'], [36, 46, '#3f8a34']];
  ellipse(c, '#4a98b4', 28, 31, 30, 26);                                              // sea
  tiles.forEach(([x, y, col]) => hex(x, y, col, shade(col, 0.3)));
  ellipse(c, '#f2e6c8', 28, 31, 4, 4); px(c, C.red, 26, 30, 1, 1); px(c, C.red, 28, 30, 1, 1); px(c, C.red, 30, 30, 1, 1); px(c, C.red, 27, 32, 1, 1); px(c, C.red, 29, 32, 1, 1); // number token (pips)
  const tree = (x, y) => { px(c, '#1f5a1a', x, y, 1, 1); px(c, '#1f5a1a', x - 1, y + 1, 3, 1); px(c, '#1f5a1a', x - 2, y + 2, 5, 2); px(c, '#5a3a22', x, y + 4, 1, 2); };
  tree(17, 11); tree(23, 13); tree(35, 42); tree(39, 44);                             // forests
  [[24, 28], [32, 34]].forEach(([x, y]) => { px(c, C.white, x, y, 3, 2); px(c, '#2b2b36', x + 3, y, 1, 1); }); // sheep
  px(c, '#5a6272', 42, 30, 4, 2); px(c, '#5a6272', 46, 33, 3, 2);                     // ore rocks
  // settlement + road in a player colour
  const p = '#d84a4a', pd = '#8a2a2a';
  px(c, p, 44, 44, 8, 6); px(c, p, 45, 42, 6, 2); px(c, p, 47, 40, 2, 2); px(c, pd, 44, 49, 8, 1); px(c, '#ffe28a', 47, 46, 2, 2);
  thick(c, p, 30, 39, 40, 39, 2);
  // dice
  rr(c, C.white, 50, 6, 10, 10); px(c, '#2b2b36', 52, 8, 2, 2); px(c, '#2b2b36', 56, 12, 2, 2); px(c, '#2b2b36', 54, 10, 2, 2);
}
function tequila(c) {
  const glass = '#cfe4ec', amber = '#d88a2a', amberD = '#a85a14', amberL = '#f4b860';
  // tall tapered bottle
  for (let y = 20; y < 58; y++) { const hw = 6 + Math.floor((y - 20) / 5); px(c, glass, 26 - hw, y, hw * 2, 1); if (y > 26) px(c, y % 7 ? amber : amberD, 27 - hw, y, hw * 2 - 2, 1); }
  px(c, amberL, 20, 27, 2, 30);                                                       // highlight
  px(c, glass, 22, 10, 8, 10); px(c, '#3a2a1c', 21, 4, 10, 7); px(c, '#5a4030', 22, 5, 3, 5); // neck + cork
  px(c, '#f2e6c8', 17, 38, 18, 12); px(c, '#b8954a', 17, 38, 18, 1); px(c, '#b8954a', 17, 49, 18, 1); // label
  px(c, '#3a2a1c', 21, 42, 10, 1); px(c, '#3a2a1c', 23, 45, 6, 1);
  px(c, '#e8ecf4', 16, 57, 22, 2);
  // shot glass + lime
  rr(c, '#e8f2f6', 42, 42, 12, 16); px(c, amber, 43, 47, 10, 10); px(c, amberL, 44, 48, 2, 8); px(c, '#b8c8d0', 42, 57, 12, 1);
  ellipse(c, '#7cc562', 54, 36, 6, 6); ellipse(c, '#d8f0a0', 54, 36, 4, 4); line(c, '#7cc562', 54, 32, 54, 40); line(c, '#7cc562', 50, 36, 58, 36);
}
function giftBox(info) {
  return (c) => {
    const col = info.color, d = info.dark;
    rr(c, col, 12, 28, 40, 28); px(c, shade(col, 0.2), 12, 50, 40, 6); rr(c, tint(col, 0.2), 10, 20, 44, 10); px(c, shade(col, 0.15), 10, 28, 44, 2);
    px(c, C.gold, 29, 20, 6, 36); px(c, '#ffe28a', 29, 20, 2, 36);
    ellipse(c, C.gold, 25, 15, 6, 5); ellipse(c, C.gold, 39, 15, 6, 5); ellipse(c, C.goldDark, 32, 18, 3, 3); ellipse(c, '#ffe28a', 32, 17, 2, 2);
    ellipse(c, d, 25, 15, 3, 2); ellipse(c, d, 39, 15, 3, 2);
  };
}

const W = '#f4f1ea';
const DRAWERS = {
  'lulu-pace-breaker': shorts('#26396b', '#e4e8f2', 18),
  'on-court-tank': tank('#eef2f6', '#2a7fe0'),
  'tennis-crewneck': crewneck,
  'babolat-pure-drive': racquet,
  'orient-bambino-v2': watch({ dial: '#c03a3a', bezel: '#c8d0dc', strap: '#7a4c26', marks: '#f4f1ea', hands: '#f4f1ea', sub: false }),
  'orient-star': watch({ dial: '#f2e6c8', bezel: '#d8b868', strap: '#5a3a22', marks: '#7a5a2c', hands: '#2a4a8a', sub: true, case: '#d8b868' }),
  'monos-carry-on-pro': suitcase,
  'dior-card-holder': cardHolder,
  'golf-set': golf,
  'ski-setup': skis,
  'arcteryx-beta-ar': jacket,
  'sony-rx100': camera,
  'ps5': ps5,
  skydiving: parachute,
  'hayabusa-t3-gloves': boxingGloves,
  'sports-jersey': jersey,
  'meta-quest-3s': vrHeadset,
  'red-light-mask': lightMask,
  'pokemon-chess-set': chessSet,
  'catan-bundle': catan,
  'don-julio-1942': tequila,
};

// Returns the texture key for a gift's 64x64 illustration, generating it on first request.
export function ensureGiftIllustration(scene, gift) {
  const key = TEX.gift(gift.id);
  if (scene.textures.exists(key)) return key;
  const info = typeInfoFor(scene, gift.type);
  const { canvas, ctx } = makeCanvas(S, S);
  backdrop(ctx, info);
  const layer = makeCanvas(S, S);
  (DRAWERS[gift.id] || giftBox(info))(layer.ctx);
  outlinePass(layer.ctx, S, S);
  ctx.fillStyle = 'rgba(30,20,40,0.28)'; ctx.beginPath(); ctx.ellipse(32, 58, 20, 3, 0, 0, Math.PI * 2); ctx.fill(); // soft ground shadow
  ctx.drawImage(layer.canvas, 0, 0);
  registerCanvas(scene, key, canvas);
  return key;
}
import { typeInfo as typeInfoFor } from './cards.js';
export const GIFT_DRAWER_IDS = Object.keys(DRAWERS);
