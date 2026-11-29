// Procedural 16x24 character sprites (player + NPCs). One generic drawer driven by a look descriptor P,
// then a single outline pass gives every character a consistent ink silhouette.
import { TEX, ANIM, DIRS, CHAR_W, CHAR_H, CHAR_COLS, NPC_IDS } from './keys.js';
import { C, makeCanvas, px, registerCanvas } from './draw.js';
import { shade, tint } from './palettes.js';

const INK = C.ink;
// Filipino family skin tones (Christian, Liezeil, Briannah, Mother, Father): warm tan, slightly varied per person.
const TAN = { christian: '#dba77a', liezeil: '#e0ac80', briannah: '#e6b48a', mom: '#e0ac80', dad: '#d29e70' };
const WALK_FPS = 8;

// Look descriptors. hair styles: short | fluffy (player: big, tousled volume) | long | bun | bald | tuft | ponytail (hairTie = tie color). hat: cap | ranger | phones | hood(none)
export const NPC_LOOKS = {
  // Professor Corey Woodring: fair skin, glasses, white-haired teacher in a lab coat.
  professor: { skin: '#f6dcc4', hair: '#d8d8e0', hairStyle: 'short', glasses: true, top: '#f4f1ea', accent: '#4a90d9', coat: true, bottom: '#3a3a52', shoe: '#5a3a22' },
  // Brian (Briannah, little sister): glasses + ponytail.
  kid:       { skin: TAN.briannah, hair: '#2b1f1a', hairStyle: 'ponytail', hairTie: '#e45bd0', glasses: true, top: '#8fd8ec', accent: '#4a98b4', bottom: '#3d5a8a', shoe: '#f4f1ea' },
  // Mother.
  granny:    { skin: TAN.mom, hair: '#2b1f1a', hairStyle: 'bun', top: '#d9534f', accent: '#f4f1ea', bottom: '#3a3a52', shoe: '#5a3a22' },
  // Father (gives the hidden-ball hints).
  ranger:    { skin: TAN.dad, hair: '#2b1f1a', hairStyle: 'short', hat: 'cap', hatColor: '#3d5a8a', top: '#4f8f46', accent: '#f2c14e', bottom: '#c9a46a', shoe: '#4e2e14' },
  // Yasser (Amazon coworker): safety-vest look.
  clerk:     { skin: '#d9a77a', hair: '#1a1410', hairStyle: 'short', beard: '#1a1410', top: '#3a4a5a', accent: '#f2c14e', vest: '#f08a3c', bottom: '#3a3a52', shoe: '#2b1f2e' },
  // Clerk Ivan (Trading Post shopkeeper): glasses, no beard, orange shop apron over a cream shirt.
  shopkeeper: { skin: '#d9a77a', hair: '#2b1f1a', hairStyle: 'short', glasses: true, top: '#f4e6c8', accent: '#c9a46a', vest: '#e8743c', bottom: '#4a3a2e', shoe: '#2b1f2e' },
  // Rayed (Adobe coworker): everyday tee and jeans.
  gamer:     { skin: '#d9a77a', hair: '#1a1410', hairStyle: 'short', top: '#5a7a8c', accent: '#4a6a7c', bottom: '#3d5a8a', shoe: '#f4f1ea' },
  // Liezeil: tan skin, long black hair, pink shirt.
  gf:        { skin: TAN.liezeil, hair: '#141014', hairStyle: 'long', top: '#f07aa8', accent: '#f4f1ea', bottom: '#3d5a8a', shoe: '#f4f1ea' },
};
export function playerLook(opts) {
  const valid = (c, d) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : d);
  const hairColor = valid(opts && opts.hairColor, '#16121a'), hoodieColor = valid(opts && opts.hoodieColor, '#d9534f');
  const shoeColor = valid(opts && opts.shoeColor, '#f4f1ea');
  return { skin: TAN.christian, hair: hairColor, hairStyle: 'fluffy', top: hoodieColor, accent: shade(hoodieColor, 0.3), hood: true, pocket: true, bottom: '#3d5a8a', shoe: shoeColor };
}

// Voluminous, tousled hair (the player): rises 2px above the head and puffs 1px past it on each side.
// Head occupies x4..11 (front/back) or x5..11 (side), rows 4..11.
function fluffyHair(r, dir, side, hy, h) {
  const dk = shade(h, 0.3), lt = tint(h, 0.32);
  if (dir === 'down') {
    r(h, 5, 2 + hy, 2, 1); r(h, 8, 2 + hy, 3, 1);           // tousled top bumps
    r(h, 4, 3 + hy, 8, 1); r(h, 3, 4 + hy, 10, 3);           // crown, wider than the head
    r(h, 3, 7 + hy, 2, 2); r(h, 11, 7 + hy, 2, 2);           // puffy sides
    r(h, 5, 7 + hy, 2, 1); r(h, 8, 7 + hy, 1, 1); r(h, 10, 7 + hy, 1, 1); // choppy fringe
    r(dk, 4, 6 + hy, 8, 1); r(dk, 3, 8 + hy, 1, 1); r(dk, 12, 8 + hy, 1, 1);
    r(lt, 6, 3 + hy, 3, 1); r(lt, 9, 2 + hy, 1, 1); r(lt, 5, 4 + hy, 1, 1);
  } else if (dir === 'up') {
    r(h, 5, 2 + hy, 2, 1); r(h, 8, 2 + hy, 3, 1);
    r(h, 4, 3 + hy, 8, 1); r(h, 3, 4 + hy, 10, 6); r(h, 4, 10 + hy, 8, 1);
    r(dk, 3, 8 + hy, 10, 2); r(dk, 5, 10 + hy, 6, 1);
    r(lt, 6, 3 + hy, 4, 1); r(lt, 5, 5 + hy, 1, 1); r(lt, 9, 4 + hy, 2, 1);
  } else {                                                     // side (drawn facing right, mirrored for left)
    r(h, 6, 2 + hy, 2, 1); r(h, 9, 2 + hy, 2, 1);
    r(h, 5, 3 + hy, 7, 1); r(h, 4, 4 + hy, 9, 3);             // crown, fringe sticks out past the face
    r(h, 3, 5 + hy, 5, 5); r(h, 4, 10 + hy, 3, 1);            // full back of the head
    r(h, 11, 7 + hy, 1, 1);                                    // fringe tip over the brow
    r(dk, 3, 8 + hy, 4, 2); r(dk, 8, 6 + hy, 4, 1);
    r(lt, 6, 3 + hy, 3, 1); r(lt, 9, 2 + hy, 1, 1); r(lt, 5, 5 + hy, 1, 1);
  }
}

// Draw one frame to a 16x24 context. frame 0 idle, 1..4 walk.
function drawFrame(c, dir, f, P) {
  const bob = f === 2 || f === 4 ? -1 : 0;
  const lift = f === 1 ? 'L' : f === 3 ? 'R' : '';
  const swing = f === 1 ? 1 : f === 3 ? -1 : 0;
  const side = dir === 'left' || dir === 'right';
  const flip = dir === 'left';
  const X = (x, w = 1) => (flip ? CHAR_W - x - w : x); // mirror helper for left-facing (drawn as mirrored right)
  const r = (col, x, y, w = 1, h = 1) => px(c, col, X(x, w), y, w, h);
  const hy = bob, topC = P.top, topD = shade(P.top, 0.22);
  const legCol = P.bottom, legD = shade(P.bottom, 0.25);

  // --- legs + shoes ---
  const legTop = P.coat ? 20 : P.dress ? 20 : 18;
  if (!side) {
    [[5, 'L'], [9, 'R']].forEach(([lx, tag]) => {
      const up = lift === tag ? -1 : 0;
      if (P.shorts) { r(legCol, lx, 18, 2, 2); r(P.skin, lx, 20 + up, 2, 1); } else r(legCol, lx, legTop + up, 2, 21 - legTop - up);
      if (!P.shorts || true) r(P.shoe, lx - (tag === 'L' ? 1 : 0), 21 + up, 3, 2);
      r(tint(P.shoe, 0.35), lx - (tag === 'L' ? 1 : 0), 21 + up, 3, 1);
    });
  } else {
    const a = f === 1 ? [5, 9] : f === 3 ? [9, 5] : [6, 8];
    a.forEach((lx, i) => {
      const back = i === 0;
      const col = back ? legD : legCol;
      if (P.shorts) { r(col, lx, 18, 2, 2); r(P.skin, lx, 20, 2, 1); } else r(col, lx, legTop, 2, 21 - legTop);
      r(back ? shade(P.shoe, 0.2) : P.shoe, lx, 21, 3, 2);
    });
  }
  // --- back hair / hood behind head ---
  const hairC = P.hair;
  if (P.hood && dir !== 'up') r(shade(topC, 0.1), side ? 4 : 3, 10 + hy, side ? 5 : 10, 3);
  if (P.hairStyle === 'long' && dir !== 'down') r(hairC, 4, 7 + hy, 8, 6);
  // --- torso ---
  const tH = (P.coat || P.dress) ? 9 : 7;
  const tx = side ? 5 : 4, tw = side ? 6 : 8;
  r(P.dress ? P.dress : topC, tx, 11 + hy, tw, tH);
  if (P.coat) { r(topD, tx, 11 + hy + tH - 1, tw, 1); if (!side) { r(shade(topC, 0.15), 7, 12 + hy, 1, tH - 1); r(P.accent, 9, 13 + hy, 2, 1); } }
  if (P.dress && !side) r(shade(P.dress, 0.2), 4, 19, 8, 1);
  if (P.vest && !side) { r(P.vest, 4, 12 + hy, 3, 6); r(P.vest, 9, 12 + hy, 3, 6); r(P.accent, 4, 12 + hy, 1, 6); r(P.accent, 11, 12 + hy, 1, 6); }
  if (P.pocket && dir === 'down') { r(topD, 6, 15 + hy, 4, 2); r(P.skin === topC ? topC : tint(topC, 0.4), 6, 12 + hy, 1, 3); r(tint(topC, 0.4), 9, 12 + hy, 1, 3); }
  if (P.accent && !P.coat && !P.vest && !P.pocket && dir === 'down') r(P.accent, 4, 13 + hy, 8, 1);
  if (P.bow && dir === 'down') { r(P.bow, 6, 11 + hy, 4, 1); }
  if (P.hood && dir === 'up') r(shade(topC, 0.1), 3, 10 + hy, 10, 3);
  if (P.hood && P.accent && dir === 'down' && !P.pocket) { r(P.accent, 5, 12 + hy, 1, 4); r(P.accent, 10, 12 + hy, 1, 4); }
  // --- arms ---
  const armC = P.dress ? P.dress : topC;
  if (!side) {
    [[3, -swing], [12, swing]].forEach(([ax, s]) => { r(armC, ax, 12 + hy + s, 1, 4); r(P.skin, ax, 16 + hy + s, 1, 1); });
  } else {
    const ax = 7 + swing; r(shade(armC, 0.1), ax, 12 + hy, 2, 4); r(P.skin, ax, 16 + hy, 2, 1);
  }
  // --- head ---
  const hx = side ? 5 : 4, hw = side ? 7 : 8;
  r(P.skin, hx, 4 + hy, hw, 7); r(P.skin, hx + 1, 11 + hy, hw - 2, 1);
  if (P.beard && dir !== 'up') r(P.beard, hx + (side ? 3 : 1), 9 + hy, hw - (side ? 3 : 2), 2);
  // face
  if (dir === 'down') {
    r(INK, 6, 8 + hy, 1, 2); r(INK, 9, 8 + hy, 1, 2); r('#f0a090', 5, 10 + hy, 1, 1); r('#f0a090', 10, 10 + hy, 1, 1);
    if (P.glasses) { [5, 6, 9, 10].forEach((x) => r(INK, x, 7 + hy, 1, 1)); r(INK, 7, 8 + hy, 2, 1); r(INK, 5, 10 + hy, 2, 0); }
  } else if (side) {
    r(INK, 10, 8 + hy, 1, 2);
    if (P.glasses) { r(INK, 9, 7 + hy, 3, 1); r(INK, 8, 8 + hy, 1, 1); }
  }
  // hair
  if (P.hairStyle === 'fluffy') fluffyHair(r, dir, side, hy, hairC);
  else if (P.hairStyle !== 'bald') {
    if (dir === 'down') { r(hairC, 4, 4 + hy, 8, 3); r(hairC, 4, 7 + hy, 1, 2); r(hairC, 11, 7 + hy, 1, 2); r(shade(hairC, 0.25), 5, 6 + hy, 2, 1); r(tint(hairC, 0.3), 6, 4 + hy, 3, 1); if (P.hairStyle === 'long') { r(hairC, 3, 7 + hy, 2, 6); r(hairC, 11, 7 + hy, 2, 6); } }
    else if (dir === 'up') { r(hairC, 4, 4 + hy, 8, 7); r(shade(hairC, 0.25), 4, 9 + hy, 8, 2); r(tint(hairC, 0.3), 6, 4 + hy, 4, 1); }
    else { r(hairC, 5, 4 + hy, 7, 3); r(hairC, 4, 5 + hy, 4, 6); r(hairC, 11, 5 + hy, 1, 1); r(tint(hairC, 0.3), 6, 4 + hy, 3, 1); }
    if (P.hairStyle === 'bun') { r(hairC, 7, 2 + hy, 3, 2); r(tint(hairC, 0.3), 7, 2 + hy, 1, 1); }
    if (P.hairStyle === 'ponytail') {
      const tie = P.hairTie || shade(hairC, 0.3);
      if (dir === 'down') { r(hairC, 7, 2 + hy, 2, 2); r(tie, 7, 3 + hy, 2, 1); }
      else if (dir === 'up') { r(tie, 7, 10 + hy, 2, 1); r(hairC, 7, 11 + hy, 2, 3); r(shade(hairC, 0.25), 7, 13 + hy, 2, 1); }
      else { r(tie, 3, 6 + hy, 1, 1); r(hairC, 2, 6 + hy, 1, 5); r(hairC, 3, 7 + hy, 1, 3); }
    }
    if (P.hairStyle === 'tuft') { r(hairC, 5, 3 + hy, 4, 1); r(hairC, 9, 2 + hy, 2, 2); }
  }
  // hats
  if (P.hat === 'cap') {
    r(P.hatColor, 4, 3 + hy, 8, 3); r(shade(P.hatColor, 0.25), 4, 5 + hy, 8, 1);
    if (dir === 'down') r(shade(P.hatColor, 0.3), 4, 6 + hy, 8, 1); else if (side) r(shade(P.hatColor, 0.3), 10, 6 + hy, 3, 1);
  } else if (P.hat === 'ranger') {
    r(shade(P.hatColor, 0.2), 2, 5 + hy, 12, 2); r(P.hatColor, 5, 2 + hy, 6, 3); r(P.accent, 5, 4 + hy, 6, 1);
  } else if (P.hat === 'phones') {
    r(P.hatColor, 4, 3 + hy, 8, 1); r(P.accent, 3, 6 + hy, 2, 4); r(P.accent, 11, 6 + hy, 2, 4); r(P.hatColor, 3, 6 + hy, 1, 4); r(P.hatColor, 12, 6 + hy, 1, 4);
  }
}

// Outline pass: 4-neighbour ink border around opaque pixels, plus a soft ground shadow.
function outline(ctx, w, h) {
  const src = ctx.getImageData(0, 0, w, h), out = ctx.createImageData(w, h);
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src.data[(y * w + x) * 4 + 3]);
  const [ir, ig, ib] = [0x2b, 0x1f, 0x2e];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (A(x, y) > 0) { out.data.set(src.data.subarray(i, i + 4), i); continue; }
    if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1)) { out.data[i] = ir; out.data[i + 1] = ig; out.data[i + 2] = ib; out.data[i + 3] = 255; }
  }
  ctx.putImageData(out, 0, 0);
}
export { outline as outlinePass };

function buildSheet(P) {
  const { canvas, ctx } = makeCanvas(CHAR_W * CHAR_COLS, CHAR_H * DIRS.length);
  const cell = makeCanvas(CHAR_W, CHAR_H);
  DIRS.forEach((dir, row) => {
    for (let f = 0; f < CHAR_COLS; f++) {
      cell.ctx.clearRect(0, 0, CHAR_W, CHAR_H);
      drawFrame(cell.ctx, dir, f, P);
      outline(cell.ctx, CHAR_W, CHAR_H);
      ctx.drawImage(cell.canvas, f * CHAR_W, row * CHAR_H);
    }
  });
  return canvas;
}

function registerAnims(scene, key) {
  DIRS.forEach((dir, row) => {
    const base = row * CHAR_COLS;
    [ANIM.walk(key, dir), ANIM.idle(key, dir)].forEach((a) => { if (scene.anims.exists(a)) scene.anims.remove(a); });
    scene.anims.create({ key: ANIM.walk(key, dir), frames: [1, 2, 3, 4].map((n) => ({ key, frame: base + n })), frameRate: WALK_FPS, repeat: -1 });
    scene.anims.create({ key: ANIM.idle(key, dir), frames: [{ key, frame: base }], frameRate: 1 });
  });
}

function makeSheet(scene, key, P) {
  registerCanvas(scene, key, buildSheet(P), CHAR_W, CHAR_H);
  registerAnims(scene, key);
}
// Frame index helper: DIRS row * CHAR_COLS + col.
export const charFrame = (dir, col = 0) => DIRS.indexOf(dir) * CHAR_COLS + col;

export function makePlayerTextures(scene, opts) { makeSheet(scene, TEX.player, playerLook(opts)); }
export function makeNpcTextures(scene) { NPC_IDS.forEach((id) => makeSheet(scene, TEX.npc(id), NPC_LOOKS[id])); }
