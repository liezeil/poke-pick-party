// Original creature + emote + ball sprites. Cute chibi shapes composed from ellipses, then outlined.
import { TEX, ANIM, STARTER_IDS, WILD_IDS, CREATURE, WILD, ICON, EMOTE, BALL } from './keys.js';
import { C, makeCanvas, px, ellipse, bitmap, registerCanvas } from './draw.js';
import { shade, tint } from './palettes.js';
import { outlinePass } from './characters.js';
import { STARTER_DRAW } from './starterArt.js';

const INK = C.ink;
const BOB_FPS = 2.5;

// ---------- starters (32x32, 2 frames; drawn in starterArt.js) ----------
function makeStarters(scene) {
  STARTER_IDS.forEach((id) => {
    const { canvas, ctx } = makeCanvas(CREATURE * 2, CREATURE);
    const cell = makeCanvas(CREATURE, CREATURE);
    [0, 1].forEach((f) => {
      cell.ctx.clearRect(0, 0, CREATURE, CREATURE);
      STARTER_DRAW[id](cell.ctx, f, f); outlinePass(cell.ctx, CREATURE, CREATURE);
      ctx.drawImage(cell.canvas, f * CREATURE, 0);
    });
    const key = TEX.starter(id);
    registerCanvas(scene, key, canvas, CREATURE, CREATURE);
    if (scene.anims.exists(ANIM.starterIdle(id))) scene.anims.remove(ANIM.starterIdle(id));
    scene.anims.create({ key: ANIM.starterIdle(id), frames: [0, 1].map((n) => ({ key, frame: n })), frameRate: BOB_FPS, repeat: -1 });
  });
}

// ---------- wild ambient (16x16, 2 frames) ----------
function snowbun(c, b) {
  const E = (col, x, y, rx, ry) => ellipse(c, col, x, y, rx, ry);
  E(C.white, 8, 11 + b, 4, 3); E('#dfe8f4', 8, 12 + b, 2, 1); E(C.white, 12, 12, 1, 1);
  E(C.white, 7, 7 + b, 3, 3);
  px(c, C.white, 5, 1 + b, 2, 4); px(c, C.white, 8, 1 + b, 2, 4); px(c, '#f2a0b8', 6, 2 + b, 1, 2); px(c, '#f2a0b8', 9, 2 + b, 1, 2);
  px(c, INK, 5, 7 + b, 1, 1); px(c, '#f2a0b8', 4, 8 + b, 1, 1);
}
function chirp(c, b) {
  ellipse(c, '#6aa0dc', 8, 9 + b, 4, 4); ellipse(c, '#e8f0fa', 8, 11 + b, 3, 2); ellipse(c, '#6aa0dc', 5, 10 + b, 2, 1);
  px(c, C.red, 5, 8 + b, 7, 1); px(c, C.red, 11, 9 + b, 1, 2);        // little scarf
  px(c, C.orange, 3, 6 + b, 2, 1); px(c, INK, 5, 5 + b, 1, 1); px(c, '#6aa0dc', 6, 3 + b, 3, 1);
  px(c, C.orange, 6, 14, 1, 1); px(c, C.orange, 9, 14, 1, 1);
}
function fluff(c, b) {
  px(c, '#4a3a4a', 4, 13, 1, 2); px(c, '#4a3a4a', 10, 13, 1, 2);
  [[6, 9], [9, 8], [11, 10], [8, 11], [5, 11]].forEach(([x, y]) => ellipse(c, C.white, x, y + b, 3, 3));
  ellipse(c, '#4a3a4a', 3, 9 + b, 2, 2); px(c, C.white, 3, 8 + b, 1, 1); px(c, INK, 2, 9 + b, 1, 1); px(c, '#dfe8f4', 8, 12 + b, 3, 1);
}
const WILD_DRAW = { snowbun, chirp, fluff };
function makeWild(scene) {
  WILD_IDS.forEach((id) => {
    const { canvas, ctx } = makeCanvas(WILD * 2, WILD);
    const cell = makeCanvas(WILD, WILD);
    [0, 1].forEach((f) => { cell.ctx.clearRect(0, 0, WILD, WILD); WILD_DRAW[id](cell.ctx, f); outlinePass(cell.ctx, WILD, WILD); ctx.drawImage(cell.canvas, f * WILD, 0); });
    const key = TEX.wild(id);
    registerCanvas(scene, key, canvas, WILD, WILD);
    if (scene.anims.exists(ANIM.wildIdle(id))) scene.anims.remove(ANIM.wildIdle(id));
    scene.anims.create({ key: ANIM.wildIdle(id), frames: [0, 1].map((n) => ({ key, frame: n })), frameRate: BOB_FPS, repeat: -1 });
  });
}

// ---------- emotes (16x16 speech bubbles) ----------
const EMOTE_ICON = {
  [EMOTE.heart]: [['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], C.red],
  [EMOTE.exclaim]: [['.##.', '.##.', '.##.', '.##.', '....', '.##.'], C.red],
  [EMOTE.sparkle]: [['...#...', '...#...', '.#####.', '..###..', '.##.##.', '#.....#'], '#e0a020'],
  [EMOTE.question]: [['.###.', '#...#', '...#.', '..#..', '.....', '..#..'], C.blue],
};
function makeEmotes(scene) {
  const { canvas, ctx } = makeCanvas(ICON * 4, ICON);
  Object.entries(EMOTE_ICON).forEach(([idx, [rows, col]]) => {
    const ox = idx * ICON;
    px(ctx, INK, ox + 1, 0, 14, 12); px(ctx, INK, ox, 1, 16, 10); px(ctx, INK, ox + 5, 12, 4, 3); px(ctx, INK, ox + 6, 14, 2, 2);
    px(ctx, C.white, ox + 1, 1, 14, 10); px(ctx, C.white, ox + 6, 11, 2, 3);
    bitmap(ctx, rows, { '#': col }, ox + 8 - Math.ceil(rows[0].length / 2), 3);
  });
  registerCanvas(scene, TEX.emotes, canvas, ICON, ICON);
}

// ---------- Poke-style capsule ball (original pixel design: red/white, gold button ring) ----------
function ballBody(c, o) {
  const { top = C.red, topD = C.redDark, bot = C.white, botD = '#c8c8d4', sparkle = 0, lock = false } = o;
  ellipse(c, bot, 8, 8, 6, 6);
  px(c, botD, 4, 12, 8, 1); px(c, botD, 6, 13, 4, 1);
  for (let y = 2; y < 8; y++) for (let x = 2; x < 14; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 36) px(c, top, x, y, 1, 1);
  px(c, topD, 3, 6, 10, 1); px(c, tint(top, 0.5), 4, 3, 3, 1); px(c, tint(top, 0.5), 3, 4, 1, 2);
  px(c, INK, 2, 7, 12, 2);                                   // band
  ellipse(c, INK, 8, 8, 2, 2); ellipse(c, lock ? C.gold : C.white, 8, 8, 1, 1);
  px(c, C.white, 4, 9, 1, 2);
}
function shear(src, dst, ox, tilt, dx = 0) {
  for (let x = 0; x < ICON; x++) {
    const dy = Math.round((tilt * (x - 7.5)) / 6);
    dst.drawImage(src, x, 0, 1, ICON, ox + x + dx, dy, 1, ICON);
  }
}
function makeBall(scene) {
  const { canvas, ctx } = makeCanvas(ICON * 7, ICON);
  const tmp = makeCanvas(ICON, ICON);
  const draw = (idx, opts, fn) => {
    tmp.ctx.clearRect(0, 0, ICON, ICON); ballBody(tmp.ctx, opts); outlinePass(tmp.ctx, ICON, ICON);
    fn(tmp.canvas, idx * ICON);
  };
  const plain = (src, ox) => ctx.drawImage(src, ox, 0);
  draw(BALL.idle, {}, plain);
  draw(BALL.shakeL, {}, (s, ox) => shear(s, ctx, ox, -3, -1));
  draw(BALL.shakeR, {}, (s, ox) => shear(s, ctx, ox, 3, 1));
  // open: lid lifted, golden light between
  draw(BALL.open, {}, (s, ox) => {
    ctx.drawImage(s, 0, 8, 16, 8, ox, 9, 16, 8 - 1);
    px(ctx, '#fff0a0', ox + 3, 6, 10, 3); px(ctx, C.white, ox + 5, 6, 6, 2);
    ctx.drawImage(s, 0, 0, 16, 7, ox, -1, 16, 7);
  });
  // burst: star rays
  const bx = BALL.burst * ICON;
  [[8, 1, 1, 14], [1, 8, 14, 1], [3, 3, 1, 1], [12, 3, 1, 1], [3, 12, 1, 1], [12, 12, 1, 1]].forEach(([x, y, w, h]) => px(ctx, '#fff0a0', bx + x + (w === 1 && h === 14 ? 0 : 0), y, w, h));
  ellipse(ctx, '#ffe066', bx + 8, 8, 4, 4); ellipse(ctx, C.white, bx + 8, 8, 2, 2);
  [[4, 4], [11, 4], [4, 11], [11, 11]].forEach(([x, y]) => { px(ctx, '#ffe066', bx + x - 1, y, 3, 1); px(ctx, '#ffe066', bx + x, y - 1, 1, 3); });
  // locked: frosty blue ball with gold tag and sparkles
  [BALL.locked, BALL.locked2].forEach((idx) => draw(idx, { top: '#6a8cc8', topD: '#46689e', bot: '#e4eefc', botD: '#aab8d4', lock: true }, (s, ox) => {
    plain(s, ox);
    const spark = idx === BALL.locked ? [[1, 2], [13, 11]] : [[13, 2], [2, 12]];
    px(ctx, C.gold, ox + 7, 13, 2, 2); px(ctx, INK, ox + 7, 12, 2, 1);
    spark.forEach(([x, y]) => { px(ctx, C.white, ox + x - 1, y, 3, 1); px(ctx, C.white, ox + x, y - 1, 1, 3); px(ctx, C.glow, ox + x, y, 1, 1); });
  }));
  registerCanvas(scene, TEX.ball, canvas, ICON, ICON);
  const mk = (key, frames, frameRate, repeat) => { if (scene.anims.exists(key)) scene.anims.remove(key); scene.anims.create({ key, frames: frames.map((n) => ({ key: TEX.ball, frame: n })), frameRate, repeat }); };
  mk(ANIM.ballShake, [BALL.idle, BALL.shakeL, BALL.idle, BALL.shakeR, BALL.shakeL, BALL.idle, BALL.shakeR, BALL.idle], 12, 0);
  mk(ANIM.ballOpen, [BALL.shakeL, BALL.open, BALL.burst, BALL.burst], 8, 0);
  mk(ANIM.ballLocked, [BALL.locked, BALL.locked2], 2.5, -1);
}

export function generateCreatures(scene) { makeStarters(scene); makeWild(scene); makeEmotes(scene); makeBall(scene); }
