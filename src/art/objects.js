// Whole-sprite world objects: trees, pines, Christmas tree, string lights, lamp posts, buildings.
import { TEX, ANIM, TILE_ID, BUILDINGS, BUILDING_LOOKS } from './keys.js';
import { C, makeCanvas, px, ellipse, rng, registerCanvas } from './draw.js';
import { shade, tint } from './palettes.js';
import { outlinePass } from './characters.js';
import { drawTile, STYLE_DEFS } from './tiles.js';

const T = 16;

function canopy(c, snowy) {
  const blobs = [[16, 15, 13, 11], [8, 20, 8, 7], [24, 20, 8, 7], [16, 8, 9, 7], [10, 12, 7, 7], [22, 12, 7, 7]];
  blobs.forEach(([x, y, rx, ry]) => ellipse(c, C.leafDark, x, y + 1, rx, ry));
  blobs.forEach(([x, y, rx, ry]) => ellipse(c, C.leaf, x, y - 1, rx - 1, ry - 1));
  [[10, 8, 4, 3], [18, 5, 4, 2], [24, 12, 3, 3], [8, 17, 3, 2]].forEach(([x, y, rx, ry]) => ellipse(c, C.leafLight, x, y, rx, ry));
  const r = rng(5);
  for (let i = 0; i < 10; i++) px(c, C.leafDark, 4 + ((r() * 24) | 0), 14 + ((r() * 12) | 0), 2, 1);
  if (snowy) {
    [[12, 5, 6, 2], [20, 8, 5, 2], [8, 12, 4, 2], [24, 15, 4, 2], [16, 3, 4, 1]].forEach(([x, y, rx, ry]) => { ellipse(c, C.snowShade, x, y + 1, rx, ry); ellipse(c, C.snow, x, y, rx, ry); });
  }
}
function trunk(c, h = 48) {
  px(c, C.trunk, 13, 28, 6, h - 28); px(c, C.trunkLight, 14, 28, 2, h - 30); px(c, C.woodDark, 18, 30, 1, h - 31);
  px(c, C.trunk, 11, h - 3, 10, 3); px(c, C.woodDark, 17, h - 3, 4, 3);
}
function makeTree(snowy) {
  const { canvas, ctx } = makeCanvas(32, 48);
  trunk(ctx); canopy(ctx, snowy); outlinePass(ctx, 32, 48);
  return canvas;
}
function makePine(snowy) {
  const { canvas, ctx } = makeCanvas(32, 48);
  px(ctx, C.trunk, 14, 36, 4, 12); px(ctx, C.woodDark, 17, 36, 1, 12);
  [0, 1, 2, 3].forEach((t) => {
    const apex = 2 + t * 9, base = apex + 14, hw = 6 + t * 3;
    for (let y = apex; y <= Math.min(base, 40); y++) {
      const half = Math.round(((y - apex) / (base - apex)) * hw);
      px(ctx, C.greenDark, 16 - half, y, half * 2 + 1, 1);
      px(ctx, C.green, 16 - half, y, Math.max(1, half), 1);
      if (((y - apex) % 4) === 3) px(ctx, C.greenDark, 16 - half, y, half * 2 + 1, 1);
      if (snowy && y - apex < 3 + t) { const sh = Math.max(0, half - ((y - apex) % 2)); px(ctx, y - apex >= 2 + t ? C.snowShade : C.snow, 16 - sh, y, sh * 2 + 1, 1); }
    }
  });
  outlinePass(ctx, 32, 48);
  return canvas;
}

// Decorated Christmas tree, 48x64, two twinkle frames.
const BULBS = [[22, 12, C.red], [26, 20, C.gold], [18, 24, '#4aa8ff'], [30, 30, '#ff7aa8'], [20, 36, C.red], [28, 41, C.gold], [12, 44, '#4aa8ff'], [36, 46, C.red], [24, 47, '#ff7aa8'], [34, 34, C.gold]];
function xmasFrame(ctx, f) {
  const ox = f * 48;
  px(ctx, C.woodDark, ox + 21, 42, 6, 14);
  const tiers = [[3, 16, 8], [14, 28, 13], [26, 42, 19]]; // [top y, bottom y, half width at bottom]
  tiers.forEach(([y0, y1, hw], ti) => {
    for (let y = y0; y <= y1; y++) {
      const half = Math.max(1, Math.round(((y - y0) / (y1 - y0)) * hw));
      px(ctx, C.greenDark, ox + 24 - half, y, half * 2 + 1, 1); px(ctx, C.green, ox + 24 - half, y, Math.floor(half * 1.1) + 1, 1);
      if ((y - y0) % 4 === 3) px(ctx, '#245a30', ox + 24 - half, y, half * 2 + 1, 1);
    }
    // gold garland swag across the tier
    for (let x = -hw + 2; x <= hw - 2; x++) { const y = y0 + Math.round((y1 - y0) * 0.55) + Math.round(Math.cos((x / hw) * 1.4) * -2) + 3; px(ctx, C.gold, ox + 24 + x, y, 1, 1); }
  });
  BULBS.forEach(([x, y, col], i) => {
    const on = (i + f) % 2 === 0;
    px(ctx, on ? tint(col, 0.55) : shade(col, 0.15), ox + x, y, 2, 2);
    if (on) { px(ctx, 'rgba(255,240,170,0.55)', ox + x - 1, y, 4, 2); px(ctx, 'rgba(255,240,170,0.55)', ox + x, y - 1, 2, 4); }
  });
  // star
  px(ctx, C.gold, ox + 22, 4, 4, 4); px(ctx, C.gold, ox + 23, 1, 2, 10); px(ctx, C.gold, ox + 19, 5, 10, 2); px(ctx, '#fff6b0', ox + 23, 5, 2, 2);
  if (f) { px(ctx, 'rgba(255,240,170,0.6)', ox + 20, 3, 8, 1); px(ctx, 'rgba(255,240,170,0.6)', ox + 23, 0, 2, 12); }
  // presents
  [[7, 54, 9, 8, C.red, C.gold], [32, 55, 9, 7, C.blue, C.white], [18, 58, 8, 5, C.green, C.red]].forEach(([x, y, w, h, col, rib]) => {
    px(ctx, col, ox + x, y, w, h); px(ctx, rib, ox + x + Math.floor(w / 2) - 1, y, 2, h); px(ctx, rib, ox + x, y + 2, w, 1);
  });
}
function makeXmas() {
  const { canvas, ctx } = makeCanvas(96, 64);
  [0, 1].forEach((f) => {
    const cell = makeCanvas(48, 64);
    xmasFrame(cell.ctx, 0);
    // render the frame at origin by drawing onto a cell shifted frame
    cell.ctx.clearRect(0, 0, 48, 64);
    cell.ctx.save(); cell.ctx.translate(-f * 48, 0); xmasFrame(cell.ctx, f); cell.ctx.restore();
    outlinePass(cell.ctx, 48, 64);
    ctx.drawImage(cell.canvas, f * 48, 0);
  });
  return canvas;
}

const PARTY = ['#e8465f', '#f6d84a', '#4aa8ff', '#5cb85c', '#b87ae8', '#ff9a3c'];

// Party bunting: a sagging string with triangle pennants; frame 1 sways slightly.
function makeLights() {
  const { canvas, ctx } = makeCanvas(32, 16);
  [0, 1].forEach((f) => {
    const ox = f * 16;
    const sag = (x) => 2 + Math.round(Math.sin((x / 16) * Math.PI) * 2);
    for (let x = 0; x < 16; x++) px(ctx, C.ink, ox + x, sag(x), 1, 1);
    [1, 6, 11].forEach((x, i) => {
      const y = sag(x + 2) + 1, col = PARTY[(i + (x > 5 ? 2 : 0)) % PARTY.length], d = f ? 1 : 0;
      px(ctx, C.ink, ox + x - 1, y, 6, 1);
      for (let r = 0; r < 5; r++) { const w = 4 - r; if (w > 0) { px(ctx, C.ink, ox + x + (r >> 1) + (r > 2 ? d : 0) - 1, y + 1 + r, w + 2, 1); px(ctx, col, ox + x + (r >> 1) + (r > 2 ? d : 0), y + 1 + r, w, 1); } }
      px(ctx, tint(col, 0.45), ox + x, y + 1, 2, 1);
    });
  });
  return canvas;
}

// Balloon bunch tied to a short ribbon; frame 1 bobs up 1px. Strings are drawn after the outline so they stay 1px.
function makeBalloons() {
  const { canvas, ctx } = makeCanvas(32, 32);
  [0, 1].forEach((f) => {
    const cell = makeCanvas(16, 32), q = cell.ctx, up = f ? -1 : 0;
    const B = [[4, 8, '#e8465f'], [11, 7, '#4aa8ff'], [8, 4, '#f6d84a']];
    B.forEach(([cx, cy, col]) => { ellipse(q, col, cx, cy + up + 2, 3, 4); px(q, tint(col, 0.5), cx - 2, cy + up, 1, 2); px(q, shade(col, 0.25), cx - 1, cy + up + 6, 2, 1); });
    outlinePass(q, 16, 32);
    const str = '#5a5266';
    [[4, 15, 4], [11, 14, 5], [8, 12, 7]].forEach(([x, y, h]) => px(q, str, x, y + up, 1, h));
    px(q, str, 5, 19, 6, 1); px(q, str, 8, 19, 1, 11); px(q, '#e8465f', 7, 20, 3, 1);
    ctx.drawImage(cell.canvas, f * 16, 0);
  });
  return canvas;
}

// Birthday cake: two tiers, frosting drips, sprinkles, '2' and '1' number candles with flickering flames.
// Frames 0-1 flicker; frame 2 (CAKE_OUT) has the candles blown out with a curl of smoke.
function makeCake() {
  const { canvas, ctx } = makeCanvas(96, 40);
  const two = ['###', '..#', '###', '#..', '###'], one = ['.#.', '##.', '.#.', '.#.', '###'];
  [0, 1, 2].forEach((f) => {
    const cell = makeCanvas(32, 40), q = cell.ctx;
    px(q, '#e8e2d8', 1, 36, 30, 3); px(q, '#c8c0b4', 1, 38, 30, 1);                         // plate
    px(q, '#f0a6be', 3, 25, 26, 11); px(q, '#d97a9a', 3, 33, 26, 3);                         // bottom tier
    px(q, '#fff6f8', 3, 24, 26, 3); [5, 10, 15, 20, 25].forEach((x, i) => px(q, '#fff6f8', x, 27, 2, 1 + (i % 2) * 2));
    px(q, '#fff3d6', 7, 15, 18, 9); px(q, '#ead9b0', 7, 21, 18, 3);                          // top tier
    px(q, '#f4f1ea', 7, 14, 18, 3); [9, 14, 19, 23].forEach((x, i) => px(q, '#f4f1ea', x, 17, 1, 1 + (i % 2)));
    [[6, 30, '#4aa8ff'], [12, 32, '#f6d84a'], [19, 29, '#5cb85c'], [25, 31, '#b87ae8'], [10, 20, '#e8465f'], [17, 22, '#4aa8ff'], [22, 19, '#f6d84a']]
      .forEach(([x, y, col]) => px(q, col, x, y, 1, 1));
    [[10, two, '#4aa8ff'], [18, one, '#e8465f']].forEach(([x, g, col]) => {
      g.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') px(q, col, x + i, 9 + j, 1, 1); }));
      px(q, C.ink, x + 1, 7, 1, 2);
      if (f === 2) { px(q, '#b8b0c0', x + 1, 5, 1, 1); px(q, '#b8b0c0', x + 2, 3, 1, 2); px(q, '#d8d2dc', x + 1, 1, 1, 2); return; }
      const h = f ? 3 : 4; px(q, '#ff9a3c', x + (f ? 0 : 1), 7 - h, f ? 2 : 1, h); px(q, '#fff0a0', x + 1, 6 - (f ? 1 : 2), 1, 1 + f);
    });
    outlinePass(q, 32, 40);
    if (f === 1) { q.fillStyle = 'rgba(255,212,121,0.22)'; q.fillRect(8, 0, 16, 9); }
    ctx.drawImage(cell.canvas, f * 32, 0);
  });
  return canvas;
}

// Party hat for the party-epilogue creatures: a striped cone with a pom-pom. Two colourways (frames 0/1).
function makePartyHat() {
  const { canvas, ctx } = makeCanvas(14, 9);
  [['#e8465f', '#f6d84a'], ['#4aa8ff', '#f4f1ea']].forEach(([a, b], f) => {
    const cell = makeCanvas(7, 9), q = cell.ctx;
    for (let r = 0; r < 6; r++) { const w = 1 + Math.floor(r * 0.9); px(q, r % 2 ? b : a, 3 - Math.floor(w / 2), 2 + r, w, 1); }
    px(q, b, 1, 7, 5, 1);                       // brim band
    px(q, '#ffffff', 3, 0, 1, 2);               // pom-pom
    outlinePass(q, 7, 9);
    ctx.drawImage(cell.canvas, f * 7, 0);
  });
  return canvas;
}

// Wrapped present Liezeil tosses to him after the cake: box, ribbon cross, bow. Three colourways.
function makePresent() {
  const S = 14, { canvas, ctx } = makeCanvas(S * 3, S);
  [['#e8465f', '#f6d84a'], ['#4aa8ff', '#f4f1ea'], ['#5cb85c', '#e8465f']].forEach(([box, rib], f) => {
    const cell = makeCanvas(S, S), q = cell.ctx;
    px(q, box, 2, 5, 10, 8); px(q, shade(box, 0.25), 2, 11, 10, 2);   // box + shadowed base
    px(q, tint(box, 0.25), 1, 4, 12, 3);                                // lid
    px(q, rib, 6, 4, 2, 9); px(q, rib, 1, 5, 12, 1);                    // ribbon cross
    px(q, rib, 3, 1, 3, 3); px(q, rib, 8, 1, 3, 3); px(q, shade(rib, 0.3), 6, 2, 2, 2); // bow
    outlinePass(q, S, S);
    ctx.drawImage(cell.canvas, f * S, 0);
  });
  return canvas;
}

// Folded paper note left on an NPC's usual spot while they are at the party.
function makePartyNote() {
  const { canvas, ctx } = makeCanvas(10, 9);
  px(ctx, '#f4f1ea', 1, 1, 8, 7); px(ctx, '#d8d2c4', 6, 1, 3, 2); px(ctx, '#e8465f', 1, 1, 2, 2);
  [3, 5].forEach((y) => px(ctx, '#8f8368', 2, y, 5, 1));
  outlinePass(ctx, 10, 9);
  return canvas;
}

// 'HAPPY 21ST' banner: rope from lamp top to lamp top (176px apart), pennants, and a cloth plaque in the middle.
function makeBanner() {
  const W = 176, H = 40, { canvas, ctx } = makeCanvas(W + 2, H);
  const F = { H: ['#.#', '#.#', '###', '#.#', '#.#'], A: ['###', '#.#', '###', '#.#', '#.#'], P: ['###', '#.#', '###', '#..', '#..'], Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
    2: ['###', '..#', '###', '#..', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], S: ['###', '#..', '###', '..#', '###'], T: ['###', '.#.', '.#.', '.#.', '.#.'], ' ': ['...', '...', '...', '...', '...'] };
  const rope = (x) => 2 + Math.round(Math.sin((x / W) * Math.PI) * 8);
  for (let x = 0; x <= W; x++) { px(ctx, C.ink, x, rope(x), 1, 2); px(ctx, '#c9a46a', x, rope(x), 1, 1); }
  for (let x = 6, i = 0; x < W - 6; x += 9, i++) {
    if (x > 44 && x < W - 52) continue;
    const y = rope(x + 3) + 2, col = PARTY[i % PARTY.length];
    for (let r = 0; r < 6; r++) { const w = 7 - r * 1.2 | 0; if (w > 0) { px(ctx, C.ink, x + (7 - w) / 2 - 1 | 0, y + r, w + 2, 1); px(ctx, col, x + (7 - w) / 2 | 0, y + r, w, 1); } }
  }
  const text = 'HAPPY 21ST', tw = text.length * 4 - 1, bw = tw + 10, bx = (W - bw) / 2 | 0, by = rope(W / 2) + 3;
  px(ctx, C.ink, bx - 1, by - 1, bw + 2, 13); px(ctx, '#e8465f', bx, by, bw, 11); px(ctx, '#f4f1ea', bx, by, bw, 1); px(ctx, '#9a2f34', bx, by + 10, bw, 1);
  [...text].forEach((ch, i) => (F[ch] || F[' ']).forEach((row, j) => [...row].forEach((c, k) => { if (c === '#') { px(ctx, '#9a2f34', bx + 5 + i * 4 + k + 1, by + 3 + j + 1, 1, 1); px(ctx, C.white, bx + 5 + i * 4 + k, by + 3 + j, 1, 1); } })));
  return canvas;
}
function makeLamp() {
  const { canvas, ctx } = makeCanvas(32, 32);
  [0, 1].forEach((f) => {
    const ox = f * 16;
    if (f) { px(ctx, 'rgba(255,212,121,0.18)', ox, 0, 16, 16); px(ctx, 'rgba(255,212,121,0.22)', ox + 2, 1, 12, 12); }
    const cell = makeCanvas(16, 32);
    const q = cell.ctx;
    px(q, '#3a3446', 7, 11, 2, 19); px(q, '#3a3446', 5, 29, 6, 2); px(q, '#5a5266', 7, 12, 1, 17);
    px(q, '#3a3446', 4, 6, 8, 2); px(q, '#3a3446', 5, 2, 6, 1); px(q, f ? '#fff0a0' : '#c9b070', 5, 3, 6, 3); px(q, f ? C.white : '#e6cf92', 7, 4, 2, 1);
    px(q, C.snow, 4, 5, 8, 1);
    outlinePass(q, 16, 32);
    ctx.drawImage(cell.canvas, ox, 0);
    if (f) { ctx.fillStyle = 'rgba(255,212,121,0.30)'; ctx.fillRect(ox + 1, 2, 14, 7); ctx.fillStyle = 'rgba(255,212,121,0.18)'; ctx.fillRect(ox, 0, 16, 11); }
  });
  return canvas;
}

// Compose a building sprite from tile drawers. look (optional) = BUILDING_LOOKS entry restyling it.
function makeBuilding(kind, look) {
  const B = BUILDINGS[kind], name = look ? look.style : kind.toUpperCase();
  const neon = kind === 'arcade' && name === 'ARCADE';
  const { canvas, ctx } = makeCanvas(B.w * T, B.h * T);
  for (let r = 0; r < B.h; r++) for (let col = 0; col < B.w; col++) {
    const edge = col === 0 ? 'L' : col === B.w - 1 ? 'R' : 'M';
    let tn;
    if (r === 0) tn = `${name}_ROOF_T${edge === 'M' ? '' : edge}`;
    else if (r === 1) tn = name === 'CENTER' && col === Math.floor(B.w / 2) ? 'CENTER_EMBLEM' : `${name}_ROOF_B${edge === 'M' ? '' : edge}`;
    else if (col === B.doorTx && r === B.doorTy) tn = `${name}_DOOR`;
    else if (col === B.doorTx && r === B.doorTy - 1) tn = neon ? 'ARCADE_NEON_A' : kind === 'post' ? 'POST_COIN' : `${name}_SIGN`;
    else if (neon && col === B.doorTx + 1 && r === B.doorTy - 1) tn = 'ARCADE_NEON_B';
    else if (col > 0 && col < B.w - 1 && (r + col) % 2 === 0 && r < B.doorTy) tn = `${name}_WALL_WINDOW`;
    else tn = `${name}_WALL`;
    ctx.save(); ctx.translate(col * T, r * T); ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip(); drawTile(ctx, tn); ctx.restore();
  }
  // stone foundation along the bottom (not under the door)
  for (let col = 0; col < B.w; col++) if (col !== B.doorTx) { px(ctx, C.stoneDark, col * T, B.h * T - 3, T, 3); px(ctx, C.stone, col * T, B.h * T - 3, T, 1); }
  px(ctx, C.ink, 0, B.h * T - 1, B.w * T, 1);
  if (look && look.parol) drawParol(ctx, (B.doorTx + 1) * T + 3, (B.doorTy - 1) * T + 1);
  return canvas;
}

// Parol: Filipino Christmas star lantern, hung on the wall beside the door (about 10x15 px).
function drawParol(ctx, x, y) {
  const star = ['....#....', '...###...', '#########', '.#######.', '..#####..', '.###.###.', '##.....##'];
  px(ctx, C.ink, x + 4, y, 1, 2);
  star.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') px(ctx, C.ink, x + i - 1, y + 2 + j, 3, 1); }));
  star.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') px(ctx, j < 3 ? C.gold : j < 5 ? '#d9534f' : C.gold, x + i, y + 2 + j, 1, 1); }));
  px(ctx, '#fff6c8', x + 4, y + 4, 1, 2);
  // tassels
  px(ctx, '#d9534f', x + 2, y + 9, 1, 4); px(ctx, '#4a90d9', x + 4, y + 9, 1, 5); px(ctx, '#d9534f', x + 6, y + 9, 1, 4);
}

export function generateObjects(scene) {
  registerCanvas(scene, TEX.tree, makeTree(false));
  registerCanvas(scene, TEX.treeSnow, makeTree(true));
  registerCanvas(scene, TEX.pine, makePine(false));
  registerCanvas(scene, TEX.pineSnow, makePine(true));
  registerCanvas(scene, TEX.xmasTree, makeXmas(), 48, 64);
  registerCanvas(scene, TEX.lights, makeLights(), 16, 16);
  registerCanvas(scene, TEX.lamp, makeLamp(), 16, 32);
  registerCanvas(scene, TEX.balloons, makeBalloons(), 16, 32);
  registerCanvas(scene, TEX.cake, makeCake(), 32, 40);
  registerCanvas(scene, TEX.banner, makeBanner());
  registerCanvas(scene, TEX.partyHat, makePartyHat(), 7, 9);
  registerCanvas(scene, TEX.partyNote, makePartyNote());
  registerCanvas(scene, TEX.present, makePresent(), 14, 14);
  Object.keys(BUILDINGS).forEach((k) => registerCanvas(scene, TEX.building(k), makeBuilding(k)));
  Object.entries(BUILDING_LOOKS).forEach(([id, look]) => registerCanvas(scene, TEX.building(id), makeBuilding(look.kind, look)));
  const mk = (key, tex, n, fps) => { if (scene.anims.exists(key)) scene.anims.remove(key); scene.anims.create({ key, frames: [...Array(n).keys()].map((f) => ({ key: tex, frame: f })), frameRate: fps, repeat: -1 }); };
  mk(ANIM.lights, TEX.lights, 2, 2); mk(ANIM.lamp, TEX.lamp, 2, 1.2); mk(ANIM.xmasTree, TEX.xmasTree, 2, 2); mk(ANIM.balloons, TEX.balloons, 2, 1.5); mk(ANIM.cake, TEX.cake, 2, 5);
}
