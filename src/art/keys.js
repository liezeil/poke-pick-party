// ART key registry. Pure data, no Phaser import, safe to import anywhere (even before textures exist).
// Everything here is generated procedurally by src/art/*.js during Boot (generateAllTextures).

// ---------- Sizes ----------
export const CHAR_W = 16;      // character frame size (player + NPCs)
export const CHAR_H = 24;      // feet at the bottom edge: use origin (0.5, 1)
export const CREATURE = 32;    // starter creature frame size
export const WILD = 16;        // ambient wild creature frame size
export const ICON = 16;        // emote / ball / type icon size
export const GIFT_ART = 64;    // gift illustration size in px
export const CARD = {
  w: 240, h: 336,              // card frame textures
  art: { x: 24, y: 64, w: 192, h: 192 }, // window for the gift illustration (64px art drawn at scale 3)
  name: { x: 16, y: 16, w: 160, h: 36 }, // name strip (type icon fits at right: x 184..)
  text: { x: 20, y: 268, w: 200, h: 36 }, // flavor/stat area below the art
  iconPos: { x: 192, y: 26 },   // top-left for a 16px type icon
  badge: { cx: 200, cy: 34 },      // center of the round socket for TEX.typeBadge (24px) in the name strip
};

export const DIRS = ['down', 'left', 'right', 'up']; // spritesheet row order
// Character sheet layout: row = DIRS index, col 0 = idle, cols 1..4 = walk cycle.
export const CHAR_COLS = 5;
export const NPC_IDS = ['professor', 'kid', 'granny', 'ranger', 'clerk', 'gamer', 'gf', 'shopkeeper'];
export const STARTER_IDS = ['leafling', 'embertail', 'dewdrop']; // match config.starters.list ids
export const WILD_IDS = ['snowbun', 'chirp', 'fluff'];
export const TYPE_NAMES = ['Steel', 'Fighting', 'Ice', 'Flying', 'Grass', 'Fire', 'Electric', 'Normal'];
export const RARITY_NAMES = ['Common', 'Rare', 'Ultra Rare', 'Secret Rare'];

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');

// ---------- Texture keys ----------
export const TEX = {
  tiles: 'art-tiles',                    // 16x16 frames, numeric frame = TILE_ID.*  (tileset image: map.addTilesetImage('tiles', TEX.tiles, 16, 16))
  player: 'art-player',                  // spritesheet 16x24 frames, 5 cols x 4 rows (see DIRS/CHAR_COLS)
  npc: (id) => `art-npc-${id}`,          // same layout as player; id in NPC_IDS
  starter: (id) => `art-starter-${id}`,  // spritesheet 32x32, 2 frames (idle bob); id in STARTER_IDS
  wild: (id) => `art-wild-${id}`,        // spritesheet 16x16, 2 frames; id in WILD_IDS
  emotes: 'art-emotes',                  // 16x16 frames: EMOTE.*
  ball: 'art-ball',                      // 16x16 frames: BALL.*
  // Whole-sprite world objects (bottom-center origin recommended: setOrigin(0.5, 1))
  tree: 'art-tree',                      // 32x48 leafy tree (canopy on top; trunk base 16px wide centred; collide on bottom tile)
  treeSnow: 'art-tree-snow',             // 32x48 bare/snowy tree
  pine: 'art-pine',                      // 32x48 pine
  pineSnow: 'art-pine-snow',             // 32x48 snow-dusted pine
  xmasTree: 'art-xmas-tree',             // 48x64 decorated Christmas tree (sheet of 2 frames: lights twinkle). frame 0/1
  lights: 'art-lights',                  // 16x16 party-flag bunting segment, 2 sway frames (tile horizontally)
  balloons: 'art-balloons',              // 16x32 balloon bunch, 2 bob frames
  cake: 'art-cake',                      // 32x40 birthday cake with '21' candles, 2 flicker frames + frame CAKE_OUT (candles blown out)
  partyHat: 'art-party-hat',             // 7x9 striped cone hat (party epilogue), 2 colour frames
  present: 'art-present',               // 14x14 wrapped present with a bow, 3 colourway frames (party presents)
  partyNote: 'art-party-note',           // 10x9 paper note left where an NPC used to stand (party epilogue)
  banner: 'art-banner',                  // 176x40 'HAPPY 21ST' banner strung between two lamps 11 tiles apart
  lamp: 'art-lamp',                      // 16x32 lamp post, frames 0 (dim) 1 (glow)
  building: (kind) => `art-bld-${kind}`, // whole building sprite; kind in BUILDINGS (top-left origin, snap to tile grid)
  // Particles / FX (small, white-ish so they can be tinted)
  snowSmall: 'art-snow-s', snowLarge: 'art-snow-l', sparkle: 'art-sparkle', star: 'art-star',
  confetti: 'art-confetti', glow: 'art-glow',
  // Cards
  cardFrame: (rarity) => `art-card-${slug(rarity)}`, // 240x336, transparent art window is NOT cut out: draw illustration ABOVE, frame has an empty (alpha 0) window so draw order = illustration then frame
  cardBack: 'art-card-back',             // 240x336
  holo: 'art-holo',                      // 256x256 tileable diagonal rainbow stripes, alpha ~0.5; use as TileSprite, blend ADD, scroll tilePosition
  typeIcon: (type) => `art-type-${slug(type)}`,  // 16x16 white-ink icon on transparent bg; tint with type color, or use typeBadge
  typeBadge: (type) => `art-badge-${slug(type)}`, // 24x24 round type-colored badge with icon baked in
  gift: (id) => `art-gift-${id}`,        // 64x64 illustration; create with ensureGiftIllustration(scene, gift) (Boot pre-generates all gifts from registry)
};

export const CAKE_OUT = 2; // TEX.cake frame with the candles blown out
export const EMOTE = { heart: 0, exclaim: 1, sparkle: 2, question: 3 };
export const BALL = { idle: 0, shakeL: 1, shakeR: 2, open: 3, locked: 4, locked2: 5, burst: 6 };

// Anim keys. Prefix = texture key (TEX.player or TEX.npc(id)).
export const ANIM = {
  walk: (texKey, dir) => `${texKey}-walk-${dir}`, // 4-frame loop, 8 fps
  idle: (texKey, dir) => `${texKey}-idle-${dir}`, // single-frame
  starterIdle: (id) => `starter-${id}-idle`,      // 2-frame bob, repeat -1
  wildIdle: (id) => `wild-${id}-idle`,            // 2-frame, repeat -1
  ballShake: 'ball-shake',                        // idle -> L -> R -> idle wobble (once)
  ballOpen: 'ball-open',                          // open + burst (once)
  ballLocked: 'ball-locked',                      // sparkling loop (repeat -1)
  lights: 'lights-twinkle',                       // loops TEX.lights
  lamp: 'lamp-glow',                              // loops TEX.lamp
  xmasTree: 'xmas-tree-twinkle',                  // loops TEX.xmasTree
  balloons: 'balloons-bob',                       // loops TEX.balloons
  cake: 'cake-flicker',                           // loops TEX.cake
  water: 'tile-water',                            // not a sprite anim; see TILE_ANIM
};

// ---------- Tileset frame ids ----------
const BUILDING_STYLES = ['HOUSE', 'LAB', 'CENTER', 'ARCADE', 'POST'];
const PIECES = ['ROOF_TL', 'ROOF_T', 'ROOF_TR', 'ROOF_BL', 'ROOF_B', 'ROOF_BR', 'WALL', 'WALL_WINDOW', 'DOOR', 'SIGN'];
export const TILE_NAMES = [
  // ground
  'GRASS_A', 'GRASS_B', 'GRASS_C', 'GRASS_TUFT', 'FLOWER_RED', 'FLOWER_YELLOW', 'FLOWER_BLUE', 'FLOWER_PINK',
  'TALL_GRASS', 'TALL_GRASS_RUSTLE', 'PATH_A', 'PATH_B', 'COBBLE', 'SAND_A', 'SAND_B',
  'WATER_0', 'WATER_1', 'WATER_2', 'WATER_3', 'SHORE', 'SNOW_A', 'SNOW_B', 'SNOW_PATCH', 'ICE',
  'ROCK', 'ROCK_SMALL', 'BUSH', 'BUSH_SNOW', 'FENCE_H', 'FENCE_V', 'FENCE_END', 'SIGNPOST', 'STUMP', 'MAILBOX',
  // buildings: HOUSE_ROOF_TL ... POST_SIGN
  ...BUILDING_STYLES.flatMap((s) => PIECES.map((p) => `${s}_${p}`)),
  'CENTER_EMBLEM', 'ARCADE_NEON_A', 'ARCADE_NEON_B', 'POST_COIN',
  // interior
  'FLOOR_WOOD_A', 'FLOOR_WOOD_B', 'FLOOR_TILE_A', 'FLOOR_TILE_B', 'FLOOR_LAB', 'FLOOR_ARCADE',
  'WALL_INT', 'WALL_INT_BASE', 'WALL_PANEL', 'WINDOW_INT', 'DOORMAT',
  'RUG_TL', 'RUG_T', 'RUG_TR', 'RUG_L', 'RUG_C', 'RUG_R', 'RUG_BL', 'RUG_B', 'RUG_BR',
  'COUNTER_L', 'COUNTER_M', 'COUNTER_R', 'SHELF_BOOKS', 'SHELF_ITEMS', 'TABLE', 'CHAIR', 'PLANT', 'POTTED_XMAS',
  'LAB_MACHINE', 'COMPUTER', 'CABINET_A', 'CABINET_B', 'FIREPLACE', 'BED', 'STOCKING_WALL', 'WREATH', 'GIFT_BOX',
  // personal interiors (appended so earlier ids never shift)
  ...['RU', 'AMZ', 'ADOBE', 'MINE'].flatMap((t) => [`WALL_INT_${t}`, `WALL_INT_BASE_${t}`, `WINDOW_INT_${t}`]),
  'FLOOR_CARPET', 'FLOOR_CONCRETE', 'CHALKBOARD', 'RU_BANNER', 'STUDENT_DESK', 'LECTERN',
  'SHELF_BOXES', 'BOX_STACK', 'BREAK_TABLE', 'VENDING', 'DESIGN_DESK', 'ADOBE_SIGN_INT', 'PAROL_WALL', 'WREATH_MINE', 'WALL_INT_HEART_MINE',
];
export const TILE_ID = Object.freeze(Object.fromEntries(TILE_NAMES.map((n, i) => [n, i])));
export const TILESET_COLS = 16;
// Animated tile groups: cycle frames in order every `ms`. Use animateTilemapLayer(scene, layer) from index.js, or swap yourself.
export const TILE_ANIM = {
  water: { frames: [TILE_ID.WATER_0, TILE_ID.WATER_1, TILE_ID.WATER_2, TILE_ID.WATER_3], ms: 450 },
};

// Building sprites: tile size, and door tile (relative to building top-left). Door is the only walkable tile.
export const BUILDINGS = {
  house:  { w: 5, h: 4, doorTx: 2, doorTy: 3 },
  lab:    { w: 7, h: 5, doorTx: 3, doorTy: 4 },
  center: { w: 7, h: 5, doorTx: 3, doorTy: 4 },
  arcade: { w: 6, h: 5, doorTx: 2, doorTy: 4 },
  post:   { w: 6, h: 5, doorTx: 2, doorTy: 4 },
};

// Per-building looks for the personal locations. style = STYLES key in tiles.js; kind = footprint in BUILDINGS.
export const BUILDING_LOOKS = {
  house_his:  { kind: 'house',  style: 'HOUSE', parol: true }, // Christian's family home: parol by the door
  house_mine: { kind: 'house',  style: 'MINE' },               // Liezeil's house: pink, heart sign
  lab:        { kind: 'lab',    style: 'RU' },                 // Livingston Lecture Hall: Rutgers scarlet, block R
  center:     { kind: 'center', style: 'AMZ' },                // Amazon: warehouse, orange stripe, loading door
  arcade:     { kind: 'arcade', style: 'ADOBE' },              // Adobe: dark glass, red band, A sign
};

// Tiles that block movement by default (WORLD may override per map). Doors, floors, rugs, grass, paths are walkable.
const SOLID_NAME_RE = /^(WATER_|ROCK|BUSH|FENCE|SIGNPOST|STUMP|MAILBOX|[A-Z]+_(ROOF_|WALL|SIGN$)|CENTER_EMBLEM|ARCADE_NEON|POST_COIN|WALL_INT|WALL_PANEL|WINDOW_INT|COUNTER|SHELF|TABLE|CHAIR|PLANT|POTTED|LAB_MACHINE|COMPUTER|CABINET|FIREPLACE|BED|STOCKING|WREATH|CHALKBOARD|RU_BANNER|STUDENT_DESK|LECTERN|BOX_STACK|BREAK_TABLE|VENDING|DESIGN_DESK|ADOBE_SIGN_INT|PAROL_WALL)/;
export const SOLID_TILES = new Set(TILE_NAMES.filter((n) => SOLID_NAME_RE.test(n)).map((n) => TILE_ID[n]));
