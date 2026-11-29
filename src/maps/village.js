// The main overworld, 50x40 tiles. Pure data (no Phaser) so scripts/validate-world.mjs can import it.
//
// Zones (see zone rects below; config.json `maps[village].zones` gives names + music):
//   forest  NW   x2..27  y3..15   dense woods, winding path, tall grass clearings
//   lake    NE   x28..47 y3..16   sandy beach around a pond
//   village rest             the town: two houses, lab, arcade, Rest Stop, Trading Post, Christmas tree plaza
import { MapBuilder, T } from './mapUtil.js';
import { BUILDINGS } from '../art/keys.js';

export const VILLAGE_W = 50;
export const VILLAGE_H = 40;
const BAND_TOP = 3, BAND_BOTTOM = 3, BAND_SIDE = 2; // blocked border thickness (hidden under edge trees)

// Door tiles of each building (exported so config + validation share the numbers).
export const BUILDING_SPOTS = {
  house_his:   { kind: 'house',  tx: 5,  ty: 18 },
  house_mine:  { kind: 'house',  tx: 13, ty: 18 },
  lab:         { kind: 'lab',    tx: 21, ty: 17 },
  arcade:      { kind: 'arcade', tx: 35, ty: 17 },
  center:      { kind: 'center', tx: 5,  ty: 29 },
  tradingpost: { kind: 'post',   tx: 38, ty: 29 },
};
export const doorOf = (id) => { const s = BUILDING_SPOTS[id], B = BUILDINGS[s.kind]; return { tx: s.tx + B.doorTx, ty: s.ty + B.doorTy }; };

// Water body of the lake: [y, xFrom, xTo] inclusive.
const LAKE_ROWS = [[5, 34, 42], [6, 32, 44], [7, 31, 45], [8, 31, 45], [9, 32, 44], [10, 33, 43], [11, 35, 41]];

export function buildVillage() {
  const B = new MapBuilder('village', VILLAGE_W, VILLAGE_H, { kind: 'outdoor', seed: 2112 });
  const W = VILLAGE_W, H = VILLAGE_H;

  // ---- base grass with a little texture ----
  B.fill(0, 0, W, H, () => { const r = B.rand(); return r < 0.62 ? T.GRASS_A : r < 0.82 ? T.GRASS_B : r < 0.93 ? T.GRASS_C : T.GRASS_TUFT; });

  // ---- zones (first match wins) ----
  B.addZone('lake', 28, 3, 20, 14);
  B.addZone('forest', 2, 3, 26, 13);

  // ---- lake: sand beach, water, shore, rocks ----
  B.fill(29, 3, 19, 12, (x, y) => (B.rand() < 0.75 ? T.SAND_A : T.SAND_B));
  B.fill(29, 15, 19, 1, (x, y) => (B.rand() < 0.5 ? T.SAND_A : T.GRASS_B));
  for (const [y, x0, x1] of LAKE_ROWS) for (let x = x0; x <= x1; x++) B.setGround(x, y, T.WATER_0);
  for (const [y, x0, x1] of LAKE_ROWS) for (let x = x0; x <= x1; x++) if (y === 5) B.setGround(x, y, T.SHORE);
  [[30, 9], [46, 7], [37, 13], [44, 12], [30, 4], [47, 14]].forEach(([x, y]) => B.setDecor(x, y, T.ROCK_SMALL));
  [[33, 12], [43, 4]].forEach(([x, y]) => B.setDecor(x, y, T.ROCK));
  [[39, 13], [41, 14], [45, 10]].forEach(([x, y]) => B.setDecor(x, y, T.FLOWER_BLUE));

  // ---- roads ----
  B.path([[4, 22], [46, 22]], 2);              // main street rows 22-23
  B.path([[4, 34], [46, 34]], 2);              // south street rows 34-35
  B.path([[24, 22], [24, 35]], 2);             // spine through the plaza
  B.path([[19, 15], [19, 22]], 2);             // forest road x19-20
  B.path([[28, 14], [28, 22]], 2);             // lake road x28-29
  B.fill(20, 24, 10, 7, T.COBBLE);             // plaza x20-29 y24-30
  B.clear(20, 24, 4);

  // ---- buildings ----
  const doors = {};
  for (const [id, s] of Object.entries(BUILDING_SPOTS)) doors[id] = B.addBuilding(s.kind, s.tx, s.ty, id);
  // paths from doors to the streets: house doors are on row 21, street starts row 22 (adjacent).
  B.path([[doors.center.tx, 33], [doors.center.tx, 34]], 1);
  B.path([[doors.tradingpost.tx, 33], [doors.tradingpost.tx, 34]], 1);
  B.path([[doors.arcade.tx, 21], [doors.arcade.tx, 22]], 1);

  // ---- Christmas tree plaza centrepiece + lamps ----
  B.addObject('xmas', 24, 28);
  B.addObject('cake', 27, 28);                 // birthday cake beside the tree
  B.addObject('banner', 19, 26, { toTx: 30 }); // 'HAPPY 21ST' strung between the two plaza lamps (19,26)-(30,26)
  [[10, 24], [17, 24], [34, 24], [44, 24], [19, 26], [30, 26], [14, 36], [34, 36]].forEach(([x, y]) => B.addObject('lamp', x, y));
  [[22, 31], [27, 31]].forEach(([x, y]) => B.setDecor(x, y, T.FLOWER_RED));

  // ---- yards: fences, mailboxes, flowers ----
  B.setDecor(9, 21, T.MAILBOX); B.setDecor(17, 21, T.MAILBOX);
  for (const x of [4, 10]) B.setDecor(x, 21, T.FLOWER_RED);
  for (const x of [12, 18]) B.setDecor(x, 21, T.FLOWER_YELLOW);
  [[3, 18], [3, 19], [3, 20]].forEach(([x, y]) => B.setDecor(x, y, T.FENCE_V));
  [[11, 18], [11, 19], [11, 20]].forEach(([x, y]) => B.setDecor(x, y, T.FENCE_V));
  [[11, 17]].forEach(([x, y]) => B.setDecor(x, y, T.FENCE_END));
  B.setDecor(3, 17, T.FENCE_END);
  B.setDecor(21, 22, T.SIGNPOST);              // village signpost by the lab road
  B.setDecor(18, 16, T.SIGNPOST);              // forest road sign
  B.setDecor(27, 16, T.SIGNPOST);              // lake road sign

  // readable signposts (dialogue.json sign.*)
  B.addInteract({ id: 'sign-village', tx: 21, ty: 22, dialogueId: 'sign.village', speaker: 'Sign' });
  B.addInteract({ id: 'sign-forest', tx: 18, ty: 16, dialogueId: 'sign.forest', speaker: 'Sign' });
  B.addInteract({ id: 'sign-lake', tx: 27, ty: 16, dialogueId: 'sign.lake', speaker: 'Sign' });

  // ---- tall grass patches (rustle when walked through) ----
  const grass = (x, y, w, h) => { B.fill(x, y, w, h, T.TALL_GRASS); B.clear(x, y, 0); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) B.keepClear[j][i] = true; };
  grass(3, 25, 5, 3);   // west lawn
  grass(13, 26, 4, 4);  // lawn beside plaza
  grass(32, 25, 4, 3);  // east lawn
  grass(44, 26, 3, 4);
  grass(5, 36, 5, 1);   // south hedge row
  grass(8, 9, 4, 3);    // forest clearings
  grass(17, 4, 3, 4);
  grass(22, 11, 4, 3);

  // ---- forest paths (winding, 1 tile wide, with a clearing) ----
  B.path([[19, 15], [19, 12], [8, 12]], 2);
  B.path([[8, 12], [8, 6]], 2);
  B.path([[8, 6], [14, 6], [14, 4]], 2);
  B.path([[19, 12], [24, 12], [24, 7]], 2);

  // ---- edge trees + forest ----
  // A tree's canopy is 3 tiles tall and spills half a tile sideways, so a tree 1-2 rows south of a point
  // (within one column) would be drawn over it. No tree may stand there: every ball stays in plain sight.
  const hidesPoint = (x, y) => POINTS.some(([px, py]) => Math.abs(x - px) <= 1 && (y - py === 1 || y - py === 2));
  const tree = (type, x, y) => { if (!hidesPoint(x, y)) B.addObject(type, x, y); };
  for (let x = 1; x < W; x += 2) { tree(x % 4 === 1 ? 'pineSnow' : 'pine', x, 2); tree(x % 4 === 1 ? 'pine' : 'treeSnow', x, H - 1); }
  for (let y = 4; y < H - 1; y += 2) { tree(y % 4 === 0 ? 'tree' : 'pine', 1, y); tree(y % 4 === 0 ? 'pine' : 'tree', W - 2, y); }
  // band blocking
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y < BAND_TOP || y >= H - BAND_BOTTOM || x < BAND_SIDE || x >= W - BAND_SIDE) B.block(x, y);

  // hidden-ball landmarks: a lone tree two tiles beside each secret ball (the NPC hints point to it);
  // far enough to the side that its canopy never covers the ball
  B.addObject('pineSnow', 3, 5);   // forest grove, beside the ball at (5,5)
  B.addObject('treeSnow', 45, 3);  // lake corner, beside the ball at (47,3)
  // streets and the front lawns stay free of random trees
  for (let y = 21; y <= 25; y++) for (let x = 2; x < 48; x++) B.keepClear[y][x] = true;
  for (let y = 33; y <= 35; y++) for (let x = 2; x < 48; x++) B.keepClear[y][x] = true;
  // keep points of interest clear (balls / NPCs live here; see config.json)
  for (const [x, y] of POINTS) B.clear(x, y, 1);
  B.clear(5, 5, 1); B.clear(47, 3, 0); B.clear(46, 3, 0); B.clear(46, 4, 0);
  // buildings keep a one tile apron clear
  // (the type is rolled before the hidesPoint check so skipped trees do not reshuffle the rest of the layout)
  B.scatter(2, 3, 26, 13, 0.30, (x, y) => tree(B.rand() < 0.5 ? 'pineSnow' : 'treeSnow', x, y));   // forest
  B.scatter(2, 16, 46, 21, 0.05, (x, y) => tree(B.rand() < 0.5 ? 'tree' : 'pine', x, y));         // village trees
  B.scatter(29, 3, 18, 13, 0.02, (x, y) => { if (B.ground[y][x] !== T.WATER_0 && B.ground[y][x] !== T.SHORE) tree('treeSnow', x, y); });

  // ---- flowers & snow on grass ----
  B.scatter(2, 16, 46, 21, 0.05, (x, y) => { if (B.ground[y][x] <= T.GRASS_TUFT && B.decor[y][x] < 0) B.setDecor(x, y, [T.FLOWER_RED, T.FLOWER_YELLOW, T.FLOWER_BLUE, T.FLOWER_PINK][(B.rand() * 4) | 0]); });
  B.scatter(2, 3, 26, 40, 0.05, (x, y) => { if (B.ground[y][x] <= T.GRASS_TUFT && B.decor[y][x] < 0) B.setDecor(x, y, T.SNOW_PATCH); });
  B.scatter(2, 3, 26, 13, 0.04, (x, y) => { if (B.ground[y][x] <= T.GRASS_TUFT && B.decor[y][x] < 0) B.setDecor(x, y, T.STUMP); });

  // ---- doors (village side). toTx/toTy = arrival tile inside; interiors define the way back ----
  for (const id of ['house_his', 'house_mine', 'lab', 'arcade', 'center']) {
    B.addDoor({ tx: doors[id].tx, ty: doors[id].ty, to: id, exit: { tx: doors[id].tx, ty: doors[id].ty + 1 } });
  }
  B.addDoor({ tx: doors.tradingpost.tx, ty: doors.tradingpost.ty, scene: 'TradingPost', lock: 'tradingpost', exit: { tx: doors.tradingpost.tx, ty: doors.tradingpost.ty + 1 } });

  B.spawn = { tx: 7, ty: 23 };
  return B.build();
}

// Tiles that scatter must keep clear (ball + NPC positions in config.json; kept in sync by scripts/validate-world.mjs).
export const POINTS = [[5, 26], [21, 26], [34, 27], [44, 31], [14, 4], [24, 7], [11, 10], [30, 7], [38, 13], [46, 8], [5, 5], [47, 3], [9, 25], [22, 27], [13, 12]];
