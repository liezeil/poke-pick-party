// Original starter partners, drawn as chunky pixel chibis (32x32 cells, 2-frame idle).
// Leafling: a seedling fawn with leaf ears and budding twig antlers.
// Embertail: an ember fox kit with a soot-tipped tail that burns at the end.
// Dewdrop: a round seal pup with a dewdrop balanced on a little sprout.
// Each draw fn is (ctx, bob, frame); the caller runs outlinePass afterwards.
import { C, px, ellipse } from './draw.js';

const INK = C.ink;

// Ellipse with a dark bottom-right rim and a soft top-left highlight (light from upper left).
function blob(c, col, cx, cy, rx, ry) {
  ellipse(c, col.dark, cx, cy, rx, ry);
  ellipse(c, col.main, cx - 1, cy - 1, rx - 1, ry - 1);
  if (col.light) ellipse(c, col.light, cx - Math.ceil(rx / 2), cy - Math.ceil(ry / 2), Math.max(1, Math.floor(rx / 3)), Math.max(1, Math.floor(ry / 4)));
}

// Big glossy eyes, blush and a small mouth. y is the eye top.
function face(c, cx, y, o = {}) {
  const gap = o.gap ?? 4, blush = o.blush ?? '#ff9aa2';
  [cx - gap, cx + gap - 1].forEach((x) => {
    px(c, INK, x - 1, y, 3, 4);
    px(c, C.white, x - 1, y, 1, 2); px(c, C.white, x + 1, y + 3, 1, 1);
  });
  px(c, blush, cx - gap - 3, y + 4, 2, 1); px(c, blush, cx + gap + 1, y + 4, 2, 1);
  if (o.mouth !== false) { px(c, INK, cx - 2, y + 5, 1, 1); px(c, INK, cx - 1, y + 6, 2, 1); px(c, INK, cx + 1, y + 5, 1, 1); }
}

function leafling(c, b, f) {
  const fur = { main: '#86c96a', dark: '#4e9148', light: '#b8e89a' };
  const leaf = { main: '#3f9a4a', dark: '#2a6e36', light: '#6cc860' };
  const cream = '#f4efc6', bark = '#8a5a34';
  // legs (back pair darker, front pair forward)
  [9, 22].forEach((x) => px(c, fur.dark, x, 25, 2, 5));
  [12, 18].forEach((x) => { px(c, fur.main, x, 25, 3, 5); px(c, bark, x, 29, 3, 1); });
  // body + cream spots
  blob(c, fur, 16, 23 + b, 9, 4);
  [[9, 21], [22, 22], [12, 23]].forEach(([x, y]) => px(c, cream, x, y + b, 2, 1));
  px(c, cream, 6, 20 + b, 2, 2); // tuft tail
  // twig antlers with leaf buds; a blossom on the right twig
  const t = b;
  [[12, -1], [20, 1]].forEach(([x, s]) => {
    px(c, bark, x, 4 + t, 1, 4); px(c, bark, x + s, 3 + t, 1, 1);
    ellipse(c, leaf.main, x - 2 * s, 4 + t, 1, 1);
  });
  ellipse(c, '#ff86ad', 21, 3 + t, 1, 1); px(c, '#ffe0ea', 21, 3 + t, 1, 1);
  // leaf ears angled out and swaying a pixel on frame 1
  const sway = f ? 1 : 0;
  [[6, -1], [26, 1]].forEach(([x, s]) => {
    ellipse(c, leaf.dark, x, 11 + t - sway, 3, 2); ellipse(c, leaf.main, x - s, 10 + t - sway, 2, 1);
    px(c, leaf.light, x - 2 * s, 11 + t - sway, 2, 1);
  });
  // head + muzzle
  blob(c, fur, 16, 13 + b, 8, 6);
  ellipse(c, cream, 16, 17 + b, 4, 2);
  px(c, INK, 15, 16 + b, 2, 1);
  face(c, 16, 10 + b, { mouth: false });
  px(c, INK, 16, 18 + b, 1, 1);
}

function embertail(c, b, f) {
  const fur = { main: '#ec6a3c', dark: '#b4401e', light: '#ff9a62' };
  const cream = '#fff0cf', soot = '#4a3a44', sootL = '#6c5a66';
  // tail sweeps up on the left: soot base, flame tip that flickers
  [[9, 27, 3, 2], [6, 24, 3, 2], [5, 20, 3, 3]].forEach(([x, y, rx, ry]) => ellipse(c, fur.main, x, y, rx, ry));
  ellipse(c, soot, 5, 16 + b, 3, 3); ellipse(c, sootL, 4, 15 + b, 1, 1);
  const fl = f ? 1 : 0;
  ellipse(c, '#ff4e2a', 5, 11 + b, 3, 4 - fl);
  ellipse(c, '#ffab3a', 5 + fl, 12 + b, 2, 3 - fl);
  ellipse(c, '#fff2a0', 5, 13 + b, 1, 1);
  px(c, '#ff4e2a', 4 + fl * 2, 5 + b + fl, 1, 2);
  // sitting body, cream bib, soot socks
  blob(c, fur, 17, 23 + b, 7, 5);
  ellipse(c, cream, 17, 23 + b, 3, 4);
  [[12, 27], [19, 27]].forEach(([x, y]) => { px(c, soot, x, y, 4, 3); px(c, sootL, x, y, 2, 1); });
  // tall ears with soot tips and cream inners
  [[10, -1], [23, 1]].forEach(([x, s]) => {
    px(c, fur.dark, x - 1, 6 + b, 4, 5); px(c, fur.main, x, 5 + b, 2, 5);
    px(c, soot, x, 3 + b, 2, 2); px(c, cream, x + (s > 0 ? 0 : 1), 7 + b, 1, 3);
  });
  // head with cream cheek ruffs and muzzle
  blob(c, fur, 17, 14 + b, 8, 6);
  px(c, fur.light, 11, 17 + b, 2, 1); px(c, fur.light, 21, 17 + b, 2, 1); // cheek fluff
  ellipse(c, cream, 17, 17 + b, 3, 1);
  px(c, INK, 16, 16 + b, 2, 1);
  face(c, 17, 11 + b, { mouth: false, blush: '#ffc07a' });
  px(c, INK, 17, 18 + b, 1, 1);
}

function dewdrop(c, b, f) {
  const skin = { main: '#8ccaf0', dark: '#4e8cc8', light: '#c8e8ff' };
  const belly = '#eef8ff', fin = '#5a9ad4';
  // tail flippers and side flippers (flap on frame 1)
  ellipse(c, fin, 11, 29, 3, 1); ellipse(c, fin, 21, 29, 3, 1);
  const flap = f ? 1 : 0;
  ellipse(c, fin, 8, 25 + b - flap, 2, 2); ellipse(c, fin, 24, 25 + b - flap, 2, 2);
  // round body with pale belly
  blob(c, skin, 16, 23 + b, 8, 5);
  ellipse(c, belly, 16, 24 + b, 5, 3);
  // wide head, muzzle with whisker dots
  blob(c, skin, 16, 14 + b, 9, 7);
  ellipse(c, belly, 16, 18 + b, 3, 1);
  [[11, 18], [12, 19], [21, 18], [20, 19]].forEach(([x, y]) => px(c, skin.dark, x, y + b, 1, 1));
  px(c, INK, 15, 17 + b, 2, 1);
  face(c, 16, 11 + b, { mouth: false, blush: '#ffa8c0' });
  px(c, INK, 16, 19 + b, 1, 1);
  // sprout stem with a dewdrop balanced on top (drop wobbles a pixel)
  px(c, '#4a9a4e', 16, 5 + b, 1, 3); px(c, '#78b45a', 17, 6 + b, 2, 1);
  const dy = 1 + b - (f ? 1 : 0);
  ellipse(c, '#3a86d0', 16, dy + 2, 2, 2); px(c, '#3a86d0', 16, dy - 1, 1, 1);
  px(c, '#bfe6ff', 15, dy + 1, 1, 2);
}

export const STARTER_DRAW = { leafling, embertail, dewdrop };
