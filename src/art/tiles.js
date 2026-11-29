// Tileset atlas: every TILE_NAMES entry drawn procedurally into a 16-col sheet of 16x16 frames.
import { TEX, TILE_NAMES, TILE_ID, TILESET_COLS, SOLID_TILES } from './keys.js';
import { C, makeCanvas, px, rng, registerCanvas, bitmap, ellipseO, ellipse } from './draw.js';
import { shade, tint, mix } from './palettes.js';

export { TILE_ID, SOLID_TILES };
const T = 16;
const INK = C.ink;

// ---------- ground ----------
function grassBase(c, seed, base = C.grassLight, dark = C.grassDark) {
  px(c, base, 0, 0, T, T);
  const r = rng(seed);
  for (let i = 0; i < 7; i++) px(c, dark, (r() * 15) | 0, (r() * 14) | 0, 1, 1);
  for (let i = 0; i < 4; i++) px(c, tint(base, 0.25), (r() * 15) | 0, (r() * 15) | 0, 1, 1);
}
const grass = (seed) => (c) => grassBase(c, seed);
function flower(col, seed) {
  return (c) => {
    grassBase(c, seed);
    const r = rng(seed * 7);
    for (let i = 0; i < 3; i++) {
      const x = 2 + ((r() * 11) | 0), y = 2 + ((r() * 11) | 0);
      px(c, C.grassDeep, x, y + 1, 1, 2);
      px(c, col, x - 1, y, 3, 1); px(c, col, x, y - 1, 1, 3); px(c, C.yellow, x, y, 1, 1);
    }
  };
}
function tallGrass(rustle) {
  return (c) => {
    px(c, C.grassDark, 0, 0, T, T);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = i * 4 + (j ? 2 : 0) + (rustle ? (j ? 1 : -1) : 0), y = j * 7 + 1;
      px(c, C.leafDark, x, y + 2, 1, 5); px(c, C.leaf, x + 1, y, 1, 7); px(c, C.leafLight, x + 2, y + 2, 1, 4);
      px(c, C.leafLight, x + 1, y - (rustle ? 1 : 0), 1, 1);
    }
    px(c, C.grassDeep, 0, 15, T, 1);
  };
}
function speckled(base, dark, light, seed, n = 10) {
  return (c) => {
    px(c, base, 0, 0, T, T);
    const r = rng(seed);
    for (let i = 0; i < n; i++) px(c, dark, (r() * 15) | 0, (r() * 15) | 0, 2, 1);
    for (let i = 0; i < 5; i++) px(c, light, (r() * 15) | 0, (r() * 15) | 0, 1, 1);
  };
}
function cobble(c) {
  px(c, C.stone, 0, 0, T, T);
  [[0, 0, 7, 7], [8, 0, 8, 7], [0, 8, 5, 8], [6, 8, 7, 8], [14, 8, 2, 8]].forEach(([x, y, w, h]) => {
    px(c, C.stoneLight, x + 1, y + 1, w - 2, 1); px(c, C.stoneDark, x, y + h - 1, w, 1); px(c, C.stoneDark, x + w - 1, y, 1, h);
  });
}
function water(f) {
  return (c) => {
    px(c, C.water, 0, 0, T, T);
    [[3, 0], [9, 5], [14, 2]].forEach(([y, o]) => {
      const x = (f * 4 + o * 3) % 16;
      px(c, C.waterLight, x, y, 5, 1); if (x + 5 > 16) px(c, C.waterLight, 0, y, x + 5 - 16, 1);
      px(c, C.waterDark, (x + 8) % 16, y + 3, 3, 1);
    });
    if (f % 2 === 0) px(c, C.white, (f * 5 + 2) % 15, 11, 1, 1);
  };
}
function shore(c) {
  water(0)(c);
  px(c, C.sand, 0, 0, T, 7); px(c, C.sandDark, 0, 6, T, 1);
  px(c, C.white, 0, 7, T, 1); px(c, C.waterLight, 2, 8, 4, 1); px(c, C.waterLight, 9, 9, 5, 1);
}
function snow(seed) {
  return (c) => {
    px(c, C.snow, 0, 0, T, T);
    const r = rng(seed);
    for (let i = 0; i < 6; i++) px(c, C.snowShade, (r() * 14) | 0, (r() * 14) | 0, 2, 1);
    for (let i = 0; i < 3; i++) px(c, C.snowBlue, (r() * 15) | 0, (r() * 15) | 0, 1, 1);
    for (let i = 0; i < 3; i++) px(c, C.white, (r() * 15) | 0, (r() * 15) | 0, 1, 1);
  };
}
function snowPatch(c) {
  grassBase(c, 77);
  [[2, 3, 7, 4], [5, 7, 8, 5], [9, 2, 4, 3]].forEach(([x, y, w, h]) => { px(c, C.snowShade, x, y + 1, w, h); px(c, C.snow, x, y, w, h); });
}
function ice(c) {
  px(c, '#bfe4f2', 0, 0, T, T); px(c, '#e4f6fc', 2, 2, 5, 1); px(c, '#e4f6fc', 9, 9, 4, 1);
  px(c, '#8cc4da', 6, 5, 1, 4); px(c, '#8cc4da', 7, 8, 3, 1); px(c, '#8cc4da', 10, 9, 1, 3);
}
function rock(big) {
  return (c) => {
    grassBase(c, 5);
    if (big) { ellipseO(c, C.stone, INK, 8, 9, 6, 4); px(c, C.stoneLight, 4, 6, 4, 1); px(c, C.stoneDark, 6, 11, 7, 1); px(c, C.snow, 5, 5, 5, 1); }
    else { ellipseO(c, C.stone, INK, 8, 10, 3, 2); px(c, C.stoneLight, 6, 9, 2, 1); }
  };
}
function bush(snowy) {
  return (c) => {
    grassBase(c, 9);
    ellipseO(c, C.leaf, INK, 8, 9, 6, 5);
    px(c, C.leafLight, 4, 6, 3, 1); px(c, C.leafLight, 9, 5, 2, 1); px(c, C.leafDark, 5, 12, 7, 1);
    if (snowy) { px(c, C.snow, 4, 4, 8, 2); px(c, C.snowShade, 5, 6, 6, 1); [[5, 8], [10, 9], [8, 11]].forEach(([x, y]) => px(c, C.red, x, y, 1, 1)); }
    else [[5, 8], [10, 9], [8, 11]].forEach(([x, y]) => px(c, C.pink, x, y, 1, 1));
  };
}
function fence(kind) {
  return (c) => {
    grassBase(c, 12);
    const wood = (x, y, w, h) => { px(c, INK, x - 1, y - 1, w + 2, h + 2); px(c, C.woodLight, x, y, w, h); px(c, C.woodDark, x, y + h - 1, w, 1); };
    if (kind === 'H') { wood(0, 5, 16, 2); wood(0, 10, 16, 2); wood(1, 3, 3, 12); wood(12, 3, 3, 12); }
    else if (kind === 'V') { wood(4, 0, 2, 16); wood(10, 0, 2, 16); wood(3, 2, 10, 3); wood(3, 10, 10, 3); }
    else { wood(0, 5, 8, 2); wood(0, 10, 8, 2); wood(5, 3, 3, 12); }
    px(c, C.snow, 1, 3, 3, 1);
  };
}
function signpost(c) {
  grassBase(c, 14);
  px(c, INK, 7, 9, 3, 7); px(c, C.woodDark, 8, 9, 1, 6);
  px(c, INK, 2, 2, 12, 8); px(c, C.woodLight, 3, 3, 10, 6); px(c, C.woodDark, 3, 8, 10, 1);
  px(c, C.ink, 5, 5, 6, 1); px(c, C.ink, 5, 7, 4, 1);
}
function stump(c) {
  grassBase(c, 15); ellipseO(c, C.wood, INK, 8, 10, 5, 3); ellipse(c, C.woodLight, 8, 9, 4, 2); px(c, C.woodDark, 7, 9, 2, 1);
  px(c, C.snow, 5, 8, 3, 1);
}
function mailbox(c) {
  grassBase(c, 16); px(c, INK, 7, 8, 2, 8); px(c, C.woodDark, 7, 9, 1, 6);
  px(c, INK, 3, 2, 10, 7); px(c, C.red, 4, 3, 8, 5); px(c, C.redDark, 4, 7, 8, 1); px(c, C.white, 5, 4, 3, 1); px(c, C.snow, 4, 2, 8, 1);
}

// ---------- buildings ----------
const STYLES = {
  HOUSE:  { roof: C.roof, roofD: C.roofDark, roofL: C.roofLight, wall: '#ecd9ae', wallD: '#c9b184', glass: C.glow, door: C.wood, doorD: C.woodDark, frame: C.woodDark },
  LAB:    { roof: '#5b86b0', roofD: '#3f6389', roofL: '#86acd0', wall: '#e6edf2', wallD: '#b9c6d2', glass: '#bfe8f4', door: '#9ad0e4', doorD: '#5b86b0', frame: '#f4f8fa' },
  CENTER: { roof: '#e0585e', roofD: '#a83a44', roofL: '#f0868a', wall: '#f7efe4', wallD: '#d8c8b8', glass: '#cfeef8', door: '#9ad0e4', doorD: '#5b86b0', frame: '#f4f8fa', stripe: '#f8f2ea' },
  ARCADE: { roof: '#3d2b66', roofD: '#2a1c4a', roofL: '#6a4ca8', wall: '#2c2650', wallD: '#1c1838', glass: '#ff7ae0', door: '#1c1838', doorD: '#4ff0ff', frame: C.neonCyan },
  // Personal looks (see BUILDING_LOOKS in keys.js).
  MINE:   { roof: '#d97a9a', roofD: '#a8506e', roofL: '#f0a6be', wall: '#f6e4e8', wallD: '#dcbcc4', glass: C.glow, door: '#e8749a', doorD: '#a8506e', frame: '#fff6f8' },
  RU:     { roof: '#cc0033', roofD: '#8a0022', roofL: '#e8465f', wall: '#e6dccd', wallD: '#c4b49c', glass: '#bfe8f4', door: '#9ad0e4', doorD: '#5b86b0', frame: '#f4f8fa', brick: true },
  AMZ:    { roof: '#4a5866', roofD: '#232f3e', roofL: '#6b7a8a', wall: '#c9ced4', wallD: '#9aa2ac', glass: '#cfeef8', door: '#8a939c', doorD: '#5a636c', frame: '#e8ecef', stripe: '#ff9900', corrugated: true },
  ADOBE:  { roof: '#2b2f36', roofD: '#16191e', roofL: '#4a505a', wall: '#34404f', wallD: '#222a35', glass: '#9fd6ff', door: '#16191e', doorD: '#fa0f00', frame: '#d8e0ea', stripe: '#fa0f00', curtain: true },
  POST:   { roof: '#8a5a2c', roofD: '#5e3a1a', roofL: '#b58045', wall: '#c98f52', wallD: '#9a6636', glass: C.glow, door: '#7a4c26', doorD: '#4e2e14', frame: C.gold },
};
function roof(st, row, col) {
  return (c) => {
    px(c, st.roof, 0, 0, T, T);
    for (let y = 0; y < T; y += 4) {
      px(c, st.roofL, 0, y, T, 1); px(c, st.roofD, 0, y + 3, T, 1);
      for (let x = ((y / 4) % 2) * 4; x < T; x += 8) px(c, st.roofD, x, y + 1, 1, 2);
    }
    if (st.stripe && row === 1) { px(c, st.stripe, 0, 4, T, 5); px(c, st.roofD, 0, 9, T, 1); }
    if (row === 0) { px(c, INK, 0, 0, T, 1); px(c, st.roofL, 0, 1, T, 2); px(c, st.snow || C.snow, 0, 1, T, 1); }
    if (row === 1) { px(c, st.roofD, 0, 13, T, 2); px(c, INK, 0, 15, T, 1); }
    if (col === 'L') px(c, INK, 0, 0, 1, T);
    if (col === 'R') px(c, INK, 15, 0, 1, T);
  };
}
function wallBase(st, c) {
  px(c, st.wall, 0, 0, T, T);
  if (st.corrugated) { for (let x = 1; x < T; x += 3) px(c, st.wallD, x, 0, 1, T); px(c, '#ff9900', 0, 13, T, 1); px(c, st.wallD, 0, 15, T, 1); return; }
  if (st.curtain) { for (let x = 0; x < T; x += 8) px(c, st.wallD, x, 0, 1, T); for (let y = 0; y < T; y += 8) px(c, st.wallD, 0, y, T, 1); px(c, shade(st.glass, 0.55), 2, 2, 5, 5); px(c, shade(st.glass, 0.6), 10, 10, 5, 5); return; }
  if (st.brick) { for (let y = 0; y < T; y += 4) { px(c, st.wallD, 0, y + 3, T, 1); for (let x = (y / 4) % 2 ? 0 : 4; x < T; x += 8) px(c, st.wallD, x, y, 1, 3); } return; }
  if (st.wall === '#2c2650') { px(c, st.wallD, 0, 12, T, 4); px(c, C.neonPink, 0, 1, T, 1); return; }
  if (st === STYLES.LAB || st === STYLES.CENTER) { px(c, st.wallD, 7, 0, 1, T); px(c, st.wallD, 0, 15, T, 1); return; }
  for (let y = 3; y < T; y += 4) px(c, st.wallD, 0, y, T, 1);
  for (let y = 0; y < T; y += 4) px(c, st.wall === '#c98f52' ? '#d9a266' : '#f6e8c4', 0, y, T, 1);
}
function wallWindow(st) {
  return (c) => {
    wallBase(st, c);
    px(c, INK, 3, 2, 10, 10); px(c, st.frame, 4, 3, 8, 8);
    px(c, st.glass, 5, 4, 6, 6); px(c, tint(st.glass, 0.5), 5, 4, 2, 2);
    px(c, st.frame, 7, 4, 2, 6); px(c, st.frame, 5, 6, 6, 1);
    px(c, st.glass === C.glow ? '#ffb347' : st.glass, 5, 8, 6, 2);
    px(c, INK, 2, 12, 12, 1); px(c, st.frame, 2, 11, 12, 1); px(c, C.snow, 3, 10, 10, 1);
  };
}
function door(st, kind) {
  return (c) => {
    wallBase(st, c);
    px(c, INK, 2, 0, 12, 16);
    px(c, st.door, 3, 1, 10, 15);
    if (kind === 'glass') {
      px(c, st.frame, 3, 1, 10, 15); px(c, st.door, 4, 2, 4, 14); px(c, st.door, 9, 2, 3, 14); px(c, st.doorD, 4, 9, 4, 1);
      px(c, C.white, 5, 3, 1, 4); px(c, st.doorD, 8, 2, 1, 14);
    } else if (kind === 'rollup') {
      px(c, st.door, 3, 1, 10, 15); for (let y = 2; y < 15; y += 2) px(c, st.doorD, 3, y, 10, 1); px(c, '#ff9900', 3, 1, 10, 1); px(c, C.gold, 7, 13, 2, 1);
    } else if (kind === 'neon') {
      px(c, st.doorD, 2, 0, 12, 1); px(c, st.doorD, 2, 0, 1, 16); px(c, st.doorD, 13, 0, 1, 16); px(c, C.neonPink, 4, 4, 8, 5); px(c, st.door, 5, 5, 6, 3);
    } else {
      px(c, st.doorD, 4, 3, 3, 5); px(c, st.doorD, 9, 3, 3, 5); px(c, st.doorD, 4, 10, 3, 5); px(c, st.doorD, 9, 10, 3, 5);
      px(c, C.gold, 10, 9, 2, 2);
    }
    px(c, st.wallD, 1, 15, 14, 1);
  };
}
const SIGNS = {
  HOUSE: (c) => { ellipseO(c, C.green, INK, 8, 7, 4, 4); ellipse(c, st_wall(STYLES.HOUSE), 8, 7, 2, 2); px(c, C.red, 6, 11, 4, 2); px(c, C.red, 5, 10, 2, 1); px(c, C.red, 9, 10, 2, 1); },
  LAB: (c) => { px(c, INK, 3, 3, 10, 9); px(c, C.blue, 4, 4, 8, 7); px(c, C.white, 7, 5, 2, 2); px(c, C.white, 6, 7, 4, 3); px(c, C.green, 6, 9, 4, 1); },
  CENTER: (c) => { px(c, INK, 3, 3, 10, 9); px(c, C.pink, 4, 4, 8, 7); bitmap(c, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], { '#': C.white }, 4, 5); },
  ARCADE: (c) => { px(c, INK, 3, 3, 10, 9); px(c, C.purple, 4, 4, 8, 7); px(c, C.neonCyan, 7, 5, 2, 4); px(c, C.neonPink, 6, 4, 4, 2); px(c, C.neonCyan, 5, 9, 6, 1); },
  // Liezeil's house: heart plaque.
  MINE: (c) => { px(c, INK, 3, 3, 10, 9); px(c, '#fff6f8', 4, 4, 8, 7); bitmap(c, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], { '#': '#e8749a' }, 4, 5); },
  // Livingston: scarlet plaque with a block R.
  RU: (c) => { px(c, INK, 3, 2, 10, 12); px(c, '#cc0033', 4, 3, 8, 10); bitmap(c, ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'], { '#': C.white }, 6, 5); },
  // Amazon: dark plaque with an orange smile arrow.
  AMZ: (c) => { px(c, INK, 2, 3, 12, 9); px(c, '#232f3e', 3, 4, 10, 7); bitmap(c, ['#.......#.', '.#.....###', '..#####..#'], { '#': '#ff9900' }, 3, 6); },
  // Adobe: red plaque with a white A.
  ADOBE: (c) => { px(c, INK, 3, 2, 10, 12); px(c, '#fa0f00', 4, 3, 8, 10); bitmap(c, ['..#..', '..#..', '.#.#.', '.#.#.', '#####', '#...#', '#...#'], { '#': C.white }, 6, 5); },
  POST: (c) => { px(c, INK, 2, 3, 12, 9); px(c, C.woodLight, 3, 4, 10, 7); ellipseO(c, C.gold, C.goldDark, 8, 7, 3, 3); px(c, C.goldDark, 7, 6, 2, 3); px(c, C.white, 6, 5, 1, 1); },
};
function st_wall(s) { return s.wall; }
// Mini 3x5 font for neon / signage.
const FONT = { G: ['###', '#..', '#.#', '#.#', '###'], A: ['###', '#.#', '###', '#.#', '#.#'], M: ['#.#', '###', '###', '#.#', '#.#'], E: ['###', '#..', '##.', '#..', '###'] };
function neon(text, color) {
  return (c) => {
    px(c, C.black, 0, 3, T, 10); px(c, INK, 0, 3, T, 1);
    text.split('').forEach((ch, i) => {
      bitmap(c, FONT[ch], { '#': mix(color, '#000000', 0.45) }, 2 + i * 7, 5);
      bitmap(c, FONT[ch], { '#': color }, 1 + i * 7, 5 + 0);
    });
  };
}
function centerEmblem(c) {
  roof(STYLES.CENTER, 1, 'M')(c);
  ellipseO(c, C.white, INK, 8, 7, 5, 5);
  bitmap(c, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], { '#': C.red }, 5, 4);
}
function postCoin(c) {
  px(c, '#6a4220', 0, 0, T, T); ellipseO(c, C.gold, C.goldDark, 8, 8, 5, 5); px(c, C.goldDark, 7, 5, 2, 6); px(c, C.white, 5, 5, 1, 2);
}

// ---------- interior ----------
function woodFloor(alt) {
  return (c) => {
    const a = alt ? '#b87a44' : C.woodLight, b = alt ? '#a46a38' : '#b97f48';
    px(c, a, 0, 0, T, T);
    for (let y = 0; y < T; y += 4) { px(c, C.woodDark, 0, y + 3, T, 1); px(c, b, 0, y + 1, T, 1); }
    px(c, C.woodDark, alt ? 4 : 10, 0, 1, 3); px(c, C.woodDark, alt ? 12 : 3, 8, 1, 3);
  };
}
function tileFloor(alt, a = '#f0e8d8', b = '#d8cdb8') {
  return (c) => { px(c, alt ? b : a, 0, 0, T, T); px(c, alt ? a : b, 0, 0, 8, 8); px(c, alt ? a : b, 8, 8, 8, 8); px(c, '#bfb39c', 0, 15, T, 1); px(c, '#bfb39c', 15, 0, 1, T); };
}
function wallInt(c) {
  px(c, '#e9d2a0', 0, 0, T, T); for (let x = 0; x < T; x += 8) { px(c, '#c9a96a', x, 0, 1, T); px(c, '#d8bc86', x + 4, 0, 1, T); }
  for (let y = 2; y < T; y += 6) px(c, '#e9d2a0', 0, y, T, 1);
}
function wallBase_int(c) { wallInt(c); px(c, C.woodDark, 0, 10, T, 6); px(c, C.wood, 0, 10, T, 4); px(c, C.woodLight, 0, 10, T, 1); px(c, INK, 0, 15, T, 1); }
function wallPanel(c) { px(c, C.wood, 0, 0, T, T); for (let x = 0; x < T; x += 8) { px(c, C.woodDark, x, 0, 1, T); px(c, C.woodLight, x + 1, 0, 1, T); } px(c, INK, 0, 15, T, 1); }
function windowInt(c) {
  wallInt(c); px(c, INK, 2, 2, 12, 12); px(c, C.woodLight, 3, 3, 10, 10); px(c, '#1c2a4a', 4, 4, 8, 8);
  px(c, C.white, 5, 5, 1, 1); px(c, C.white, 9, 8, 1, 1); px(c, C.white, 7, 10, 1, 1); px(c, C.white, 10, 5, 1, 1);
  px(c, C.woodLight, 7, 4, 2, 8); px(c, C.woodLight, 4, 7, 8, 2);
}
function doormat(c) { woodFloor(false)(c); px(c, INK, 1, 3, 14, 10); px(c, C.red, 2, 4, 12, 8); px(c, C.gold, 3, 5, 10, 1); px(c, C.gold, 3, 10, 10, 1); }
function rug(edge) { // edge: [top,left,right,bottom] flags
  return (c) => {
    woodFloor(false)(c);
    px(c, C.redDark, edge[1] ? 1 : 0, edge[0] ? 1 : 0, T - (edge[1] ? 1 : 0) - (edge[2] ? 1 : 0), T - (edge[0] ? 1 : 0) - (edge[3] ? 1 : 0));
    px(c, C.red, edge[1] ? 2 : 0, edge[0] ? 2 : 0, T - (edge[1] ? 2 : 0) - (edge[2] ? 2 : 0), T - (edge[0] ? 2 : 0) - (edge[3] ? 2 : 0));
    const gx = edge[1] ? 4 : 0, gy = edge[0] ? 4 : 0;
    px(c, C.gold, gx, gy, T - gx - (edge[2] ? 4 : 0), 1 * (edge[0] ? 1 : 0));
    px(c, C.gold, gx, T - 1 - gy, T - gx - (edge[2] ? 4 : 0), 1 * (edge[3] ? 1 : 0));
    if (edge[1]) px(c, C.gold, 4, edge[0] ? 4 : 0, 1, T - (edge[0] ? 4 : 0) - (edge[3] ? 4 : 0));
    if (edge[2]) px(c, C.gold, 11, edge[0] ? 4 : 0, 1, T - (edge[0] ? 4 : 0) - (edge[3] ? 4 : 0));
    px(c, C.green, 7, 7, 2, 2);
  };
}
function counter(part) {
  return (c) => {
    woodFloor(false)(c);
    const l = part === 'L' ? 0 : -1, r = part === 'R' ? 16 : 17;
    px(c, INK, Math.max(l, 0), 3, Math.min(r, 16) - Math.max(l, 0), 13);
    px(c, C.woodLight, l < 0 ? 0 : 1, 4, (r > 16 ? 16 : 15) - (l < 0 ? 0 : 1), 3); px(c, C.gold, l < 0 ? 0 : 1, 4, (r > 16 ? 16 : 15) - (l < 0 ? 0 : 1), 1);
    px(c, C.wood, l < 0 ? 0 : 1, 7, (r > 16 ? 16 : 15) - (l < 0 ? 0 : 1), 8); px(c, C.woodDark, l < 0 ? 0 : 1, 9, (r > 16 ? 16 : 15) - (l < 0 ? 0 : 1), 1);
    if (part === 'M') px(c, C.woodDark, 6, 11, 4, 3);
  };
}
function shelf(kind) {
  return (c) => {
    px(c, INK, 0, 0, T, T); px(c, C.wood, 1, 1, 14, 14); px(c, C.woodDark, 1, 7, 14, 2); px(c, C.woodDark, 1, 14, 14, 1);
    if (kind === 'books') {
      ['#d9534f', '#4a90d9', '#f2c14e', '#4a9a4e', '#7d5ba6', '#e8749a'].forEach((col, i) => { px(c, col, 2 + i * 2, 2 + (i % 2), 2, 5 - (i % 2)); px(c, col, 2 + i * 2, 9 + (i % 3 === 0 ? 1 : 0), 2, 5 - (i % 3 === 0 ? 1 : 0)); });
    } else {
      px(c, C.red, 2, 4, 4, 3); px(c, C.gold, 3, 4, 2, 3); px(c, C.green, 8, 3, 5, 4); px(c, C.white, 10, 3, 1, 4);
      px(c, C.blue, 3, 11, 4, 3); px(c, C.white, 5, 11, 1, 3); px(c, C.pink, 9, 11, 4, 3); px(c, C.gold, 9, 12, 4, 1);
    }
  };
}
function table(c) {
  woodFloor(false)(c); px(c, INK, 0, 2, T, 13); px(c, C.woodLight, 1, 3, 14, 7); px(c, C.wood, 1, 10, 14, 3); px(c, C.woodDark, 1, 12, 14, 1);
  px(c, C.red, 3, 4, 10, 4); px(c, C.white, 6, 5, 4, 1); px(c, C.gold, 3, 4, 10, 1);
}
function chair(c) { woodFloor(false)(c); px(c, INK, 3, 1, 10, 14); px(c, C.wood, 4, 2, 8, 6); px(c, C.woodLight, 4, 2, 8, 1); px(c, C.red, 4, 8, 8, 5); px(c, C.redDark, 4, 12, 8, 1); }
function plant(xmas) {
  return (c) => {
    woodFloor(false)(c);
    px(c, INK, 4, 10, 8, 6); px(c, xmas ? C.red : C.roofLight, 5, 11, 6, 4); px(c, C.redDark, 5, 14, 6, 1);
    if (xmas) { bitmap(c, ['...GG...', '..GGGG..', '.GGGGGG.', '..GGGG..', '.GGGGGG.', 'GGGGGGGG'], { G: C.greenDark }, 4, 3); [[6, 5, C.red], [9, 7, C.gold], [5, 8, C.blue], [10, 4, C.glow]].forEach(([x, y, col]) => px(c, col, x, y, 1, 1)); }
    else { ellipseO(c, C.leaf, INK, 5, 6, 3, 3); ellipseO(c, C.leafLight, INK, 11, 5, 3, 3); ellipseO(c, C.leaf, INK, 8, 4, 2, 3); px(c, INK, 7, 8, 2, 3); }
  };
}
function labMachine(c) {
  tileFloor(false, '#e6edf2', '#d0dbe4')(c); px(c, INK, 0, 0, T, T); px(c, '#9aa7b8', 1, 1, 14, 14); px(c, '#c8d2de', 1, 1, 14, 2);
  px(c, INK, 3, 4, 10, 5); px(c, '#2fd49a', 4, 5, 8, 3); px(c, C.white, 5, 6, 2, 1); px(c, C.red, 3, 11, 2, 2); px(c, C.yellow, 7, 11, 2, 2); px(c, C.blue, 11, 11, 2, 2);
}
function computer(c) {
  tileFloor(false, '#e6edf2', '#d0dbe4')(c); px(c, INK, 1, 1, 14, 14); px(c, C.stoneLight, 2, 2, 12, 8); px(c, '#1c2a4a', 3, 3, 10, 6);
  px(c, C.neonCyan, 4, 4, 5, 1); px(c, C.neonCyan, 4, 6, 7, 1); px(c, C.stone, 3, 11, 10, 3); px(c, C.stoneDark, 4, 12, 8, 1);
}
function cabinet(col, glow) {
  return (c) => {
    px(c, '#241a3c', 0, 0, T, T); px(c, INK, 2, 0, 12, 16); px(c, col, 3, 1, 10, 14); px(c, shade(col, 0.4), 3, 11, 10, 4);
    px(c, INK, 4, 2, 8, 6); px(c, glow, 5, 3, 6, 4); px(c, C.white, 6, 4, 2, 1); px(c, C.red, 5, 9, 2, 2); px(c, C.yellow, 9, 9, 1, 1); px(c, C.white, 11, 9, 1, 1);
  };
}
function fireplace(c) {
  px(c, INK, 0, 0, T, T); px(c, C.stone, 1, 1, 14, 14); px(c, C.stoneLight, 1, 1, 14, 2); px(c, INK, 3, 5, 10, 11); px(c, '#3a1c14', 4, 6, 8, 10);
  bitmap(c, ['...O....', '..OYO...', '.OOYYO..', 'OOYYYOO.'], { O: C.orange, Y: C.yellow }, 4, 11); px(c, C.red, 6, 14, 4, 1);
  px(c, C.red, 2, 2, 3, 2); px(c, C.green, 11, 2, 3, 2);
}
function bed(c) { woodFloor(false)(c); px(c, INK, 1, 0, 14, 16); px(c, C.white, 2, 1, 12, 5); px(c, C.redDark, 2, 6, 12, 9); px(c, C.red, 2, 6, 12, 7); px(c, C.gold, 2, 6, 12, 1); }
// STOCKING_WALL / WREATH tiles now carry birthday decor (names kept so maps don't change).
function stockingWall(c) { // pennant bunting
  wallBase_int(c);
  px(c, INK, 0, 2, T, 1);
  [[0, '#e8465f'], [5, '#f6d84a'], [10, '#4aa8ff']].forEach(([x, col]) => {
    for (let r = 0; r < 5; r++) { const w = 5 - r; px(c, INK, x + (r >> 1), 3 + r, w + 1, 1); px(c, col, x + (r >> 1), 3 + r, w, 1); }
  });
}
function wreath(c, base = wallBase_int) { // balloons pinned to the wall
  base(c);
  [[5, 6, '#e8465f'], [11, 5, '#4aa8ff']].forEach(([x, y, col]) => { ellipseO(c, col, INK, x, y, 3, 4); px(c, tint(col, 0.5), x - 1, y - 2, 1, 2); px(c, INK, x, y + 5, 1, 5); });
}
function giftBox(c) {
  woodFloor(false)(c); px(c, INK, 3, 5, 10, 10); px(c, C.red, 4, 6, 8, 8); px(c, C.gold, 7, 6, 2, 8); px(c, C.gold, 4, 9, 8, 2);
  px(c, INK, 5, 3, 6, 3); px(c, C.gold, 6, 4, 2, 1); px(c, C.gold, 9, 4, 2, 1);
}

// ---------- personal interiors ----------
const WALL_THEMES = {
  RU:    { wall: '#efe8dc', line: '#d8ccb8', lite: '#f8f3ea', base: '#cc0033', baseD: '#8a0022', baseL: '#e8465f' },
  AMZ:   { wall: '#d4d8dc', line: '#b4bac0', lite: '#e4e7ea', base: '#4a5866', baseD: '#232f3e', baseL: '#ff9900' },
  ADOBE: { wall: '#2b2f36', line: '#22262c', lite: '#363b44', base: '#16191e', baseD: '#0c0e11', baseL: '#fa0f00' },
  MINE:  { wall: '#f6dde4', line: '#e8c4cf', lite: '#fbeaef', base: '#d97a9a', baseD: '#a8506e', baseL: '#f0a6be' },
};
const wallT = (th) => (c) => { px(c, th.wall, 0, 0, T, T); for (let x = 0; x < T; x += 8) { px(c, th.line, x, 0, 1, T); px(c, th.lite, x + 4, 0, 1, T); } };
const wallBaseT = (th) => (c) => { wallT(th)(c); px(c, th.baseD, 0, 10, T, 6); px(c, th.base, 0, 10, T, 4); px(c, th.baseL, 0, 10, T, 1); px(c, INK, 0, 15, T, 1); };
const windowT = (th) => (c) => {
  wallT(th)(c); px(c, INK, 2, 2, 12, 12); px(c, th.lite, 3, 3, 10, 10); px(c, '#1c2a4a', 4, 4, 8, 8);
  px(c, C.white, 5, 5, 1, 1); px(c, C.white, 9, 8, 1, 1); px(c, C.white, 10, 5, 1, 1); px(c, th.lite, 7, 4, 2, 8); px(c, th.lite, 4, 7, 8, 2);
};
const carpet = (c) => { px(c, '#5d6b82', 0, 0, T, T); const r = rng(77); for (let i = 0; i < 10; i++) px(c, i % 2 ? '#6c7a92' : '#526076', (r() * 16) | 0, (r() * 16) | 0, 1, 1); };
const concrete = (c) => { px(c, '#b9bec4', 0, 0, T, T); const r = rng(91); for (let i = 0; i < 7; i++) px(c, '#a6acb3', (r() * 16) | 0, (r() * 16) | 0, 1, 1); px(c, '#9ea4ab', 0, 15, T, 1); px(c, '#9ea4ab', 15, 0, 1, T); };
const arcadeFloor = (c) => { px(c, '#2a2048', 0, 0, T, T); px(c, '#3a2c64', 0, 0, T, 1); px(c, '#3a2c64', 0, 0, 1, T); };
function chalkboard(c) {
  wallT(WALL_THEMES.RU)(c); px(c, INK, 0, 2, T, 11); px(c, '#8a6a42', 0, 3, T, 9); px(c, '#2f5a46', 0, 4, T, 7);
  px(c, '#e8efe8', 2, 5, 5, 1); px(c, '#e8efe8', 2, 7, 8, 1); px(c, '#e8efe8', 9, 5, 4, 1); px(c, '#cfe0d4', 3, 9, 6, 1); px(c, '#f2c14e', 12, 8, 2, 1);
  px(c, '#8a6a42', 0, 12, T, 1); px(c, C.white, 4, 11, 2, 1);
}
function ruBanner(c) {
  wallT(WALL_THEMES.RU)(c); px(c, INK, 3, 1, 10, 1); px(c, INK, 3, 2, 10, 11); px(c, '#cc0033', 4, 2, 8, 10);
  px(c, INK, 4, 12, 3, 2); px(c, INK, 9, 12, 3, 2); px(c, '#cc0033', 5, 12, 1, 1); px(c, '#cc0033', 10, 12, 1, 1);
  bitmap(c, ['####.', '#...#', '####.', '#.#..', '#..#.', '#...#'], { '#': C.white }, 6, 4);
}
function studentDesk(c) {
  carpet(c); px(c, INK, 1, 2, 14, 8); px(c, '#c9a46a', 2, 3, 12, 5); px(c, '#a8834c', 2, 7, 12, 2);
  px(c, C.white, 4, 4, 4, 3); px(c, '#4a90d9', 9, 4, 3, 1); px(c, INK, 3, 10, 2, 5); px(c, INK, 11, 10, 2, 5); px(c, '#3a3a52', 6, 11, 4, 3);
}
function lectern(c) {
  carpet(c); px(c, INK, 3, 2, 10, 14); px(c, '#8a5a2c', 4, 3, 8, 12); px(c, '#b58045', 4, 3, 8, 2); px(c, '#cc0033', 6, 7, 4, 4); px(c, C.white, 7, 8, 2, 2);
}
function shelfBoxes(c) {
  px(c, INK, 0, 0, T, T); px(c, '#8a939c', 1, 1, 14, 14); px(c, '#5a636c', 1, 7, 14, 2); px(c, '#5a636c', 1, 14, 14, 1);
  [[2, 2, 5], [8, 3, 5], [2, 10, 4], [7, 9, 7]].forEach(([x, y, w]) => { px(c, '#c8955a', x, y, w, 7 - (y % 7 === 2 ? 2 : 3) + 2); px(c, '#a87a44', x, y, w, 1); px(c, '#e8c890', x + (w >> 1), y, 1, 3); });
}
function boxStack(c) {
  concrete(c); px(c, INK, 1, 5, 14, 11); px(c, '#c8955a', 2, 6, 12, 9); px(c, '#a87a44', 2, 10, 12, 1); px(c, '#e8c890', 7, 6, 2, 9);
  px(c, INK, 4, 1, 9, 5); px(c, '#d9a76a', 5, 2, 7, 4); px(c, '#e8c890', 8, 2, 1, 4); px(c, '#ff9900', 3, 12, 3, 1);
}
function breakTable(c) {
  concrete(c); px(c, INK, 1, 3, 14, 9); px(c, '#eef0f2', 2, 4, 12, 6); px(c, '#c4c9ce', 2, 9, 12, 2); px(c, INK, 7, 12, 2, 3);
  px(c, INK, 4, 4, 3, 4); px(c, C.white, 5, 5, 1, 2); px(c, '#6b4226', 5, 5, 1, 1); px(c, '#ff9900', 9, 6, 3, 2);
}
function vending(c) {
  px(c, INK, 1, 0, 14, T); px(c, '#232f3e', 2, 1, 12, 15); px(c, '#9fd6ff', 3, 2, 7, 10);
  [['#e8465f', 3], ['#f6d84a', 5], ['#5cb85c', 7], ['#4aa8ff', 9]].forEach(([col, y]) => { px(c, col, 4, y, 2, 1); px(c, col, 7, y, 2, 1); });
  px(c, '#ff9900', 11, 3, 2, 1); px(c, '#6b7a8a', 11, 5, 2, 4); px(c, INK, 3, 13, 7, 2);
}
function designDesk(c) {
  arcadeFloor(c); px(c, INK, 0, 6, T, 9); px(c, '#4a505a', 1, 7, 14, 3); px(c, '#2b2f36', 1, 10, 14, 4);
  px(c, INK, 3, 0, 10, 8); px(c, '#16191e', 4, 1, 8, 6);
  px(c, '#fa0f00', 5, 2, 3, 2); px(c, '#4aa8ff', 8, 2, 3, 1); px(c, '#f6d84a', 8, 4, 2, 2); px(c, '#b87ae8', 5, 5, 2, 1); px(c, INK, 7, 7, 2, 1);
}
function adobeSignInt(c) {
  wallT(WALL_THEMES.ADOBE)(c); px(c, INK, 2, 1, 12, 13); px(c, '#fa0f00', 3, 2, 10, 11);
  bitmap(c, ['..#..', '..#..', '.#.#.', '.#.#.', '#####', '#...#', '#...#'], { '#': C.white }, 6, 4);
}
function parolWall(c) {
  wallBase_int(c); px(c, INK, 7, 0, 1, 2);
  const star = ['...#...', '..###..', '#######', '.#####.', '.##.##.', '#.....#'];
  star.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') px(c, INK, 4 + i - 1, 2 + j, 3, 1); }));
  star.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') px(c, j < 3 ? C.gold : '#d9534f', 4 + i, 2 + j, 1, 1); }));
  px(c, '#fff6c8', 7, 4, 1, 1); px(c, '#d9534f', 5, 9, 1, 4); px(c, '#4a90d9', 7, 9, 1, 5); px(c, '#d9534f', 9, 9, 1, 4);
}

// ---------- registry ----------
const DRAW = {
  GRASS_A: grass(1), GRASS_B: grass(2), GRASS_C: grass(3),
  GRASS_TUFT: (c) => { grassBase(c, 4); [[4, 8], [10, 5]].forEach(([x, y]) => { px(c, C.leaf, x, y, 1, 3); px(c, C.leafLight, x + 1, y - 1, 1, 4); px(c, C.leaf, x + 2, y, 1, 3); }); },
  FLOWER_RED: flower(C.red, 21), FLOWER_YELLOW: flower(C.yellow, 22), FLOWER_BLUE: flower('#7aa8f0', 23), FLOWER_PINK: flower(C.pink, 24),
  TALL_GRASS: tallGrass(false), TALL_GRASS_RUSTLE: tallGrass(true),
  PATH_A: speckled(C.path, C.pathDark, C.pathLight, 31), PATH_B: speckled(C.path, C.pathDark, C.pathLight, 32, 14), COBBLE: cobble,
  SAND_A: speckled(C.sand, C.sandDark, C.white, 41), SAND_B: speckled(C.sand, C.sandDark, C.white, 42, 14),
  WATER_0: water(0), WATER_1: water(1), WATER_2: water(2), WATER_3: water(3), SHORE: shore,
  SNOW_A: snow(51), SNOW_B: snow(52), SNOW_PATCH: snowPatch, ICE: ice,
  ROCK: rock(true), ROCK_SMALL: rock(false), BUSH: bush(false), BUSH_SNOW: bush(true),
  FENCE_H: fence('H'), FENCE_V: fence('V'), FENCE_END: fence('E'), SIGNPOST: signpost, STUMP: stump, MAILBOX: mailbox,
  CENTER_EMBLEM: centerEmblem, ARCADE_NEON_A: neon('GA', C.neonPink), ARCADE_NEON_B: neon('ME', C.neonCyan), POST_COIN: postCoin,
  FLOOR_WOOD_A: woodFloor(false), FLOOR_WOOD_B: woodFloor(true), FLOOR_TILE_A: tileFloor(false), FLOOR_TILE_B: tileFloor(true),
  FLOOR_LAB: tileFloor(false, '#dce8f0', '#c4d4e0'), FLOOR_ARCADE: (c) => { px(c, '#2a2048', 0, 0, T, T); const r = rng(61); for (let i = 0; i < 8; i++) px(c, [C.neonPink, C.neonCyan, C.purple][i % 3], (r() * 15) | 0, (r() * 15) | 0, 1, 1); px(c, '#3a2c64', 0, 0, T, 1); px(c, '#3a2c64', 0, 0, 1, T); },
  WALL_INT: wallInt, WALL_INT_BASE: wallBase_int, WALL_PANEL: wallPanel, WINDOW_INT: windowInt, DOORMAT: doormat,
  RUG_TL: rug([1, 1, 0, 0]), RUG_T: rug([1, 0, 0, 0]), RUG_TR: rug([1, 0, 1, 0]), RUG_L: rug([0, 1, 0, 0]), RUG_C: rug([0, 0, 0, 0]),
  RUG_R: rug([0, 0, 1, 0]), RUG_BL: rug([0, 1, 0, 1]), RUG_B: rug([0, 0, 0, 1]), RUG_BR: rug([0, 0, 1, 1]),
  COUNTER_L: counter('L'), COUNTER_M: counter('M'), COUNTER_R: counter('R'), SHELF_BOOKS: shelf('books'), SHELF_ITEMS: shelf('items'),
  TABLE: table, CHAIR: chair, PLANT: plant(false), POTTED_XMAS: plant(true), LAB_MACHINE: labMachine, COMPUTER: computer,
  CABINET_A: cabinet('#c8403c', C.neonCyan), CABINET_B: cabinet('#3a68c8', C.neonPink), FIREPLACE: fireplace, BED: bed,
  STOCKING_WALL: stockingWall, WREATH: wreath, GIFT_BOX: giftBox,
  FLOOR_CARPET: carpet, FLOOR_CONCRETE: concrete, CHALKBOARD: chalkboard, RU_BANNER: ruBanner, STUDENT_DESK: studentDesk, LECTERN: lectern,
  SHELF_BOXES: shelfBoxes, BOX_STACK: boxStack, BREAK_TABLE: breakTable, VENDING: vending, DESIGN_DESK: designDesk, ADOBE_SIGN_INT: adobeSignInt, PAROL_WALL: parolWall,
};
DRAW.WREATH_MINE = (c) => wreath(c, wallBaseT(WALL_THEMES.MINE));
DRAW.WALL_INT_HEART_MINE = (c) => { wallBaseT(WALL_THEMES.MINE)(c); px(c, INK, 3, 2, 10, 10); px(c, '#fff6f8', 4, 3, 8, 8); bitmap(c, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], { '#': '#e8749a' }, 4, 4); };
Object.entries(WALL_THEMES).forEach(([t, th]) => { DRAW[`WALL_INT_${t}`] = wallT(th); DRAW[`WALL_INT_BASE_${t}`] = wallBaseT(th); DRAW[`WINDOW_INT_${t}`] = windowT(th); });
Object.entries(STYLES).forEach(([name, st]) => {
  DRAW[`${name}_ROOF_TL`] = roof(st, 0, 'L'); DRAW[`${name}_ROOF_T`] = roof(st, 0, 'M'); DRAW[`${name}_ROOF_TR`] = roof(st, 0, 'R');
  DRAW[`${name}_ROOF_BL`] = roof(st, 1, 'L'); DRAW[`${name}_ROOF_B`] = roof(st, 1, 'M'); DRAW[`${name}_ROOF_BR`] = roof(st, 1, 'R');
  DRAW[`${name}_WALL`] = (c) => wallBase(st, c); DRAW[`${name}_WALL_WINDOW`] = wallWindow(st);
  DRAW[`${name}_DOOR`] = door(st, ['LAB', 'CENTER', 'RU', 'ADOBE'].includes(name) ? 'glass' : name === 'AMZ' ? 'rollup' : name === 'ARCADE' ? 'neon' : 'wood');
  DRAW[`${name}_SIGN`] = (c) => { wallBase(st, c); SIGNS[name](c); };
});

export function drawTile(ctx, name) { (DRAW[name] || ((c) => px(c, '#ff00ff', 0, 0, T, T)))(ctx); }

export function generateTileset(scene) {
  const rows = Math.ceil(TILE_NAMES.length / TILESET_COLS);
  const { canvas, ctx } = makeCanvas(TILESET_COLS * T, rows * T);
  TILE_NAMES.forEach((name, i) => {
    ctx.save(); ctx.translate((i % TILESET_COLS) * T, Math.floor(i / TILESET_COLS) * T); ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip();
    if (!DRAW[name]) console.warn('[art] no drawer for tile', name);
    drawTile(ctx, name); ctx.restore();
  });
  registerCanvas(scene, TEX.tiles, canvas, T, T);
  return canvas;
}
export const STYLE_DEFS = STYLES;
