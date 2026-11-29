// Tiny pixel-drawing toolkit shared by all art generators (2D canvas, no smoothing).
import { PALETTE } from './palettes.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
}

// Deterministic RNG so textures are identical every boot.
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function px(ctx, color, x, y, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Palette-indexed bitmap: rows of chars; '.' / ' ' transparent; pal maps char -> color. Optional flipX.
export function bitmap(ctx, rows, pal, ox = 0, oy = 0, flipX = false) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let i = 0; i < row.length; i++) {
      const ch = row[flipX ? row.length - 1 - i : i];
      const col = pal[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + i, oy + y, 1, 1);
    }
  }
}

// Filled pixel ellipse.
export function ellipse(ctx, color, cx, cy, rx, ry) {
  ctx.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx + 0.3) + (y * y) / (ry * ry + 0.3) <= 1) ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
  }
}
// Ellipse with 1px outline.
export function ellipseO(ctx, fill, outline, cx, cy, rx, ry) {
  ellipse(ctx, outline, cx, cy, rx + 1, ry + 1);
  ellipse(ctx, fill, cx, cy, rx, ry);
}
export function line(ctx, color, x0, y0, x1, y1) {
  ctx.fillStyle = color;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
}
// Rect with outline: fill inside, 1px outline outside the (x,y,w,h) box.
export function rectO(ctx, fill, outline, x, y, w, h) {
  px(ctx, outline, x - 1, y - 1, w + 2, h + 2);
  px(ctx, fill, x, y, w, h);
}
// Rounded rect (corner cut by 1px) with outline.
export function roundRectO(ctx, fill, outline, x, y, w, h) {
  px(ctx, outline, x - 1, y, w + 2, h);
  px(ctx, outline, x, y - 1, w, h + 2);
  px(ctx, fill, x, y, w, h);
  px(ctx, fill, x - 0, y, w, h);
}

// Register (or replace) a canvas as a texture, and optionally add numeric frames of size fw x fh.
export function registerCanvas(scene, key, canvas, fw, fh) {
  const tm = scene.textures;
  if (tm.exists(key)) tm.remove(key);
  const tex = tm.addCanvas(key, canvas);
  if (fw && fh) {
    const cols = Math.floor(canvas.width / fw), rows = Math.floor(canvas.height / fh);
    let n = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tex.add(n++, 0, c * fw, r * fh, fw, fh);
  }
  return tex;
}

// Upscale a canvas by an integer factor with nearest neighbour.
export function upscale(canvas, k) {
  const { canvas: out, ctx } = makeCanvas(canvas.width * k, canvas.height * k);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

export const C = PALETTE;
