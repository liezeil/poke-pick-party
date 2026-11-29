// Generic trading-card look (original layout): rarity frames, card back, holo overlay, type icons/badges.
// Gift illustrations live in giftArt.js; this file re-exports ensureGiftIllustration.
import { TEX, CARD, TYPE_NAMES, RARITY_NAMES } from './keys.js';
import { C, makeCanvas, px, ellipse, bitmap, upscale, registerCanvas } from './draw.js';
import { mix, shade, tint, hexToRgb } from './palettes.js';
export { ensureGiftIllustration } from './giftArt.js';

const K = 4; // units -> px upscale for the chunky pixel look
const UW = CARD.w / K, UH = CARD.h / K; // 60 x 84 units

// Fallbacks mirror config.json (config in the registry wins).
const TYPE_FALLBACK = {
  Steel: ['#9aa7b8', '#5b6778', 'gear'], Fighting: ['#d0623a', '#8a3a1c', 'fist'], Ice: ['#8fd8ec', '#4a98b4', 'snowflake'], Flying: ['#a9b8f0', '#6572b8', 'wing'],
  Grass: ['#7cc562', '#3f8a34', 'leaf'], Fire: ['#f08a3c', '#b0481c', 'flame'], Electric: ['#f6d84a', '#b89a1c', 'bolt'], Normal: ['#d4c8b0', '#8f8368', 'circle'],
};
const RARITY_FALLBACK = { Common: '#8a8a8a', Rare: '#4a90d9', 'Ultra Rare': '#d9a441', 'Secret Rare': '#e45bd0' };
export function typeInfo(scene, type) {
  const t = scene.registry?.get('config')?.types?.[type];
  const f = TYPE_FALLBACK[type] || TYPE_FALLBACK.Normal;
  return { color: t?.color || f[0], dark: t?.dark || f[1], icon: t?.icon || f[2] };
}
function rarityBorder(scene, name) { return scene.registry?.get('config')?.rarities?.[name]?.border || RARITY_FALLBACK[name] || '#8a8a8a'; }

// ---------- type icons: 12x12 bitmaps drawn at +2,+2 in a 16x16 cell ----------
const ICON_BMP = {
  fist: ['..##.##.##..', '.###o##o###.', '.###o##o####', '.###########', '.###########', '####.#######', '###.########', '.###########', '..##########', '...########.', '...#######..', '............'],
  wing: ['..........##', '........####', '......######', '....########', '..##########', '.###########', '.#########..', '..#######...', '...#####....', '....###.....', '.....#......', '............'],
  leaf: ['.........###', '......######', '....########', '...#########', '..##########', '..##########', '.##########.', '.#########..', '##.######...', '#..####.....', '...##.......', '..#.........'],
  flame: ['.....#......', '.....##.....', '....###..#..', '...####.##..', '...#######..', '..#########.', '..####o####.', '.###ooooo###', '.###ooooo###', '.###ooooo###', '..####ooo##.', '...#######..'],
  bolt: ['.......###..', '......###...', '.....###....', '....#####...', '...#######..', '.....###....', '....###.....', '...###......', '..###.......', '..##........', '.#..........', '............'],
};
function drawIcon(ctx, name, ox, oy, fg, bg) {
  const P = (x, y, w = 1, h = 1) => px(ctx, fg, ox + x, oy + y, w, h);
  const hole = (x, y, w = 1, h = 1) => { if (bg) px(ctx, bg, ox + x, oy + y, w, h); else ctx.clearRect(ox + x, oy + y, w, h); };
  if (ICON_BMP[name]) { bitmap(ctx, ICON_BMP[name], { '#': fg, o: bg || null }, ox + 2, oy + 2); if (!bg) ICON_BMP[name].forEach((row, y) => [...row].forEach((ch, x) => ch === 'o' && ctx.clearRect(ox + 2 + x, oy + 2 + y, 1, 1))); return; }
  if (name === 'gear') {
    [[7, 1, 2, 3], [7, 12, 2, 3], [1, 7, 3, 2], [12, 7, 3, 2], [3, 3, 2, 2], [11, 3, 2, 2], [3, 11, 2, 2], [11, 11, 2, 2]].forEach(([x, y, w, h]) => P(x, y, w, h));
    ellipse(ctx, fg, ox + 8, oy + 8, 5, 5); hole(6, 6, 4, 4); hole(5, 7, 6, 2); hole(7, 5, 2, 6);
  } else if (name === 'snowflake') {
    P(7, 1, 2, 14); P(1, 7, 14, 2); [[3, 3], [4, 4], [5, 5], [10, 10], [11, 11], [12, 12], [10, 5], [11, 4], [12, 3], [3, 12], [4, 11], [5, 10]].forEach(([x, y]) => P(x, y));
    P(5, 2, 1, 1); P(10, 2, 1, 1); P(5, 13, 1, 1); P(10, 13, 1, 1); P(2, 5, 1, 1); P(2, 10, 1, 1); P(13, 5, 1, 1); P(13, 10, 1, 1);
  } else { // circle
    ellipse(ctx, fg, ox + 8, oy + 8, 6, 6); hole(5, 5, 6, 6); hole(4, 6, 8, 2); hole(6, 4, 4, 8); P(7, 7, 2, 2);
  }
}
function makeTypeAssets(scene) {
  TYPE_NAMES.forEach((type) => {
    const info = typeInfo(scene, type);
    let m = makeCanvas(16, 16); drawIcon(m.ctx, info.icon, 0, 0, '#ffffff', null); registerCanvas(scene, TEX.typeIcon(type), m.canvas);
    m = makeCanvas(24, 24);
    ellipse(m.ctx, C.ink, 12, 12, 11, 11); ellipse(m.ctx, info.dark, 12, 12, 10, 10); ellipse(m.ctx, info.color, 12, 11, 9, 8);
    px(m.ctx, tint(info.color, 0.5), 7, 5, 4, 1);
    drawIcon(m.ctx, info.icon, 4, 4, '#ffffff', info.color);
    registerCanvas(scene, TEX.typeBadge(type), m.canvas);
  });
}

// ---------- card frames ----------
const CORNER_ICON = { Rare: 'gem', 'Ultra Rare': 'star', 'Secret Rare': 'sparkle' };
function drawFrame(scene, rarity) {
  const { canvas, ctx } = makeCanvas(UW, UH);
  const b = rarityBorder(scene, rarity), bd = shade(b, 0.4), bl = tint(b, 0.45);
  const fancy = RARITY_NAMES.indexOf(rarity);
  const paper = mix(C.parchment, b, 0.06 * fancy);
  // body: rounded card silhouette
  const rr = (col, x, y, w, h) => { px(ctx, col, x + 1, y, w - 2, h); px(ctx, col, x, y + 1, w, h - 2); };
  rr(C.ink, 0, 0, UW, UH); rr(b, 1, 1, UW - 2, UH - 2); rr(bd, 2, 2, UW - 4, UH - 4); rr(b, 2, 2, UW - 4, UH - 5);
  px(ctx, bl, 3, 1, UW - 6, 1);
  if (fancy >= 3) { for (let i = 0; i < UW - 4; i++) px(ctx, ['#ff7ad9', '#7af0ff', '#ffe27a', '#b07aff'][(i >> 1) % 4], 2 + i, 2, 1, 1); for (let i = 0; i < UW - 4; i++) px(ctx, ['#b07aff', '#ffe27a', '#7af0ff', '#ff7ad9'][(i >> 1) % 4], 2 + i, UH - 4, 1, 1); }
  if (fancy >= 2) { px(ctx, C.gold, 3, 3, UW - 6, 1); px(ctx, C.gold, 3, UH - 5, UW - 6, 1); px(ctx, C.gold, 3, 3, 1, UH - 8); px(ctx, C.gold, UW - 4, 3, 1, UH - 8); }
  rr(paper, 4, 4, UW - 8, UH - 9);
  px(ctx, shade(paper, 0.12), 4, UH - 6, UW - 8, 1);
  // name strip
  const n = CARD.name; rr(C.ink, n.x / K - 1, n.y / K - 1, n.w / K + 2, n.h / K + 2); rr(mix(paper, b, 0.35), n.x / K, n.y / K, n.w / K, n.h / K); px(ctx, tint(b, 0.6), n.x / K + 1, n.y / K, n.w / K - 2, 1);
  { const sx = CARD.badge.cx / K, sy = CARD.badge.cy / K; ellipse(ctx, C.ink, sx, sy, 7, 7); ellipse(ctx, mix(paper, b, 0.5), sx, sy, 6, 6); }
  // art window (cleared to transparent after upscale): ink + border bevel around it
  const a = CARD.art; const ax = a.x / K, ay = a.y / K, aw = a.w / K, ah = a.h / K;
  px(ctx, C.ink, ax - 2, ay - 2, aw + 4, ah + 4); px(ctx, bl, ax - 1, ay - 1, aw + 2, ah + 2); px(ctx, bd, ax - 1, ay + ah, aw + 2, 1); px(ctx, bd, ax + aw, ay - 1, 1, ah + 2);
  px(ctx, C.ink, ax, ay, aw, ah);
  // text panel
  const t = CARD.text; rr(C.ink, t.x / K - 1, t.y / K - 1, t.w / K + 2, t.h / K + 2); rr(mix(paper, '#ffffff', 0.35), t.x / K, t.y / K, t.w / K, t.h / K);
  // rarity ornaments: corner studs and a footer mark
  [[5, UH - 7], [UW - 7, UH - 7]].forEach(([x, y]) => { if (fancy >= 1) { px(ctx, C.ink, x - 1, y - 1, 4, 4); px(ctx, fancy >= 2 ? C.gold : bl, x, y, 2, 2); px(ctx, C.white, x, y, 1, 1); } });
  if (fancy >= 1) { const my = UH - 6, mx = UW / 2; px(ctx, bd, mx - 5, my, 4, 1); px(ctx, bd, mx + 2, my, 4, 1); px(ctx, fancy >= 2 ? C.gold : bl, mx - 1, my - 1, 2, 3); }
  const out = upscale(canvas, K);
  const oc = out.getContext('2d'); oc.clearRect(a.x, a.y, a.w, a.h);
  return out;
}

function drawBack(scene) {
  const { canvas, ctx } = makeCanvas(UW, UH);
  const rr = (col, x, y, w, h) => { px(ctx, col, x + 1, y, w - 2, h); px(ctx, col, x, y + 1, w, h - 2); };
  rr(C.ink, 0, 0, UW, UH); rr(C.gold, 1, 1, UW - 2, UH - 2); rr('#2f2a5a', 2, 2, UW - 4, UH - 4); rr('#1f1b40', 4, 4, UW - 8, UH - 8);
  for (let y = 5; y < UH - 5; y++) for (let x = 5; x < UW - 5; x++) {
    const d = (x + y) % 8, e = (x - y + 400) % 8;
    if (d === 0 || e === 0) px(ctx, '#3b3478', x, y); if (d === 0 && e === 0) px(ctx, '#6a5ed0', x, y);
  }
  // medallion with a question mark
  const cx = UW / 2, cy = UH / 2;
  ellipse(ctx, C.ink, cx, cy, 14, 14); ellipse(ctx, C.gold, cx, cy, 13, 13); ellipse(ctx, '#2f2a5a', cx, cy, 11, 11); ellipse(ctx, '#3b3478', cx, cy, 9, 9);
  bitmap(ctx, ['..####..', '.######.', '##....##', '##....##', '.....##.', '....##..', '...##...', '...##...', '........', '...##...', '...##...'].map((r) => r), { '#': C.gold }, cx - 4, cy - 6);
  [[8, 8], [UW - 10, 8], [8, UH - 10], [UW - 10, UH - 10]].forEach(([x, y]) => { px(ctx, C.gold, x, y, 2, 2); px(ctx, C.white, x, y, 1, 1); });
  return upscale(canvas, K);
}

// Holographic overlay: tileable diagonal rainbow stripes (period 128px along x+y so 256px wraps), semi-transparent.
function drawHolo() {
  const S = 256, PERIOD = 128;
  const { canvas, ctx } = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const t = ((x + y) % PERIOD) / PERIOD, band = Math.floor(t * 8) / 8;
    const h = (band * 360) | 0, s = 0.9, l = 0.72, i = (y * S + x) * 4;
    const k = (1 - Math.abs(2 * l - 1)) * s, hp = h / 60, xx = k * (1 - Math.abs((hp % 2) - 1)), m = l - k / 2;
    const [r, g, bl] = hp < 1 ? [k, xx, 0] : hp < 2 ? [xx, k, 0] : hp < 3 ? [0, k, xx] : hp < 4 ? [0, xx, k] : hp < 5 ? [xx, 0, k] : [k, 0, xx];
    const streak = t > 0.46 && t < 0.54 ? 1 : 0; // bright white glint line
    img.data[i] = streak ? 255 : (r + m) * 255; img.data[i + 1] = streak ? 255 : (g + m) * 255; img.data[i + 2] = streak ? 255 : (bl + m) * 255;
    img.data[i + 3] = streak ? 150 : 95;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function generateCards(scene) {
  RARITY_NAMES.forEach((r) => registerCanvas(scene, TEX.cardFrame(r), drawFrame(scene, r)));
  registerCanvas(scene, TEX.cardBack, drawBack(scene));
  registerCanvas(scene, TEX.holo, drawHolo());
  makeTypeAssets(scene);
}
