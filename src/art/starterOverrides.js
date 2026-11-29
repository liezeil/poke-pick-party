// Hand-made starter sprites from the project-root sprites/ folder replace the procedural ones.
// File names: <type>_<dir>.png, type = fire | earth (or grass) | water (or the starter id itself),
// dir = down | left | right | up. Any size, transparent background. A missing direction falls
// back to down; a starter with no files keeps its procedural sprite.
//
// Sheet layout (FRAME x FRAME cells): 0-1 down, 2-3 left, 4-5 right, 6-7 up. The second frame of
// each pair is the same pose one game-pixel lower (idle bob).
import Phaser from 'phaser';
import { TEX, ANIM, STARTER_IDS, CREATURE } from './keys.js';
import { makeCanvas, registerCanvas } from './draw.js';

export const DIRS = ['down', 'left', 'right', 'up'];
const FRAME = 192; // hi-res cell, shown at CREATURE size via starterScale()
const TYPE_TO_ID = { fire: 'embertail', earth: 'leafling', grass: 'leafling', water: 'dewdrop' };

const urls = import.meta.glob('../../sprites/*.png', { eager: true, query: '?url', import: 'default' });
const files = {}; // id -> { dir: url }
for (const [path, url] of Object.entries(urls)) {
  const m = path.split('/').pop().toLowerCase().match(/^([a-z]+)_(down|left|right|up)\.png$/);
  if (!m) continue;
  const id = TYPE_TO_ID[m[1]] || (STARTER_IDS.includes(m[1]) ? m[1] : null);
  if (id) (files[id] ||= {})[m[2]] = url;
}

export const starterDirAnim = (id, dir) => `starter-${id}-${dir}`;

/** Scale that shows a starter frame at the size a CREATURE-px procedural sprite would have at `base`. */
export const starterScale = (scene, id, base) => {
  const tex = scene.textures.exists(TEX.starter(id)) ? scene.textures.get(TEX.starter(id)) : null;
  const h = tex ? tex.get(0).height : CREATURE;
  return (base * CREATURE) / h;
};

/** True when the starter has a 4-direction sheet. */
export const hasDirections = (scene, id) => scene.anims.exists(starterDirAnim(id, 'up'));

const loadImg = (url) => new Promise((res) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => { console.warn('[starterOverrides] failed to load', url); res(null); };
  img.src = url;
});

// Fit every image into the cell with one shared scale (so directions match in size), bottom-centred.
function buildSheet(imgs) {
  const { canvas, ctx } = makeCanvas(FRAME * 8, FRAME);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const maxW = Math.max(...imgs.map((i) => i.width)), maxH = Math.max(...imgs.map((i) => i.height));
  const s = Math.min((FRAME - FRAME / CREATURE) / maxH, FRAME / maxW); // leave one game-pixel for the bob
  const bob = FRAME / CREATURE;
  imgs.forEach((img, d) => {
    const w = Math.round(img.width * s), h = Math.round(img.height * s);
    const x = Math.floor((FRAME - w) / 2), y = FRAME - bob - h;
    ctx.drawImage(img, d * 2 * FRAME + x, y, w, h);
    ctx.drawImage(img, (d * 2 + 1) * FRAME + x, y + bob, w, h);
  });
  return canvas;
}

/** Replace procedural starter textures with any images found in sprites/. */
export async function applyStarterOverrides(scene) {
  for (const id of STARTER_IDS) {
    const set = files[id];
    if (!set || !(set.down || Object.keys(set).length)) continue;
    const fallback = set.down || Object.values(set)[0];
    const imgs = await Promise.all(DIRS.map((d) => loadImg(set[d] || fallback)));
    if (imgs.some((i) => !i)) continue;
    const key = TEX.starter(id);
    registerCanvas(scene, key, buildSheet(imgs), FRAME, FRAME);
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR); // smooth downscale, no shimmer
    const mk = (k, frames) => {
      if (scene.anims.exists(k)) scene.anims.remove(k);
      scene.anims.create({ key: k, frames: frames.map((n) => ({ key, frame: n })), frameRate: 2.5, repeat: -1 });
    };
    mk(ANIM.starterIdle(id), [0, 1]);
    DIRS.forEach((d, i) => mk(starterDirAnim(id, d), [i * 2, i * 2 + 1]));
  }
}
