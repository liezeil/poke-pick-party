// Map-building helpers. Pure data + math: NO Phaser imports, so node scripts can import the maps.
import { TILE_ID, SOLID_TILES, BUILDINGS } from '../art/keys.js';

export const T = TILE_ID;
export const EMPTY = -1;

/** Small seeded RNG (mulberry32) so generated maps are identical on every load. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grid = (w, h, v) => Array.from({ length: h }, () => Array(w).fill(v));

// Footprints (tiles blocked by an object, relative to its anchor tile = base tile of the sprite).
const OBJECT_FOOTPRINT = {
  tree: [[0, 0]], treeSnow: [[0, 0]], pine: [[0, 0]], pineSnow: [[0, 0]],
  lamp: [[0, 0]],
  xmas: [[-1, 0], [0, 0], [1, 0]], // trunk + presents
  cake: [[0, 0], [1, 0]],          // 2-tile cake; banner has no footprint (overhead)
};

export class MapBuilder {
  constructor(id, w, h, { kind = 'outdoor', seed = 1 } = {}) {
    this.id = id; this.w = w; this.h = h; this.kind = kind;
    this.rand = rng(seed);
    this.ground = grid(w, h, T.GRASS_A);
    this.decor = grid(w, h, EMPTY);
    this.blocked = grid(w, h, false);   // extra blockers (objects, buildings, border)
    this.free = grid(w, h, false);      // force-walkable overrides (doors)
    this.keepClear = grid(w, h, false); // random scatter avoids these
    this.buildings = []; this.objects = []; this.doors = []; this.zones = []; this.interact = [];
    this.spawn = { tx: 1, ty: 1 };
  }

  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  setGround(x, y, t) { if (this.inside(x, y)) this.ground[y][x] = t; }
  setDecor(x, y, t) { if (this.inside(x, y)) this.decor[y][x] = t; }
  block(x, y, v = true) { if (this.inside(x, y)) this.blocked[y][x] = v; }
  clear(x, y, r = 0) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (this.inside(x + i, y + j)) this.keepClear[y + j][x + i] = true; }

  /** Fill rect [x,y,w,h] with a tile id or fn(x,y)->id on the ground layer. */
  fill(x, y, w, h, t) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.setGround(i, j, typeof t === 'function' ? t(i, j) : t);
  }
  /** Rect on the decor layer. */
  fillDecor(x, y, w, h, t) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.setDecor(i, j, typeof t === 'function' ? t(i, j) : t);
  }
  /** Thick axis-aligned path polyline through points [[x,y],...], `width` tiles, keeping scatter clear. */
  path(points, width = 2, tile = T.PATH_A, alt = T.PATH_B) {
    for (let k = 0; k < points.length - 1; k++) {
      const [x0, y0] = points[k], [x1, y1] = points[k + 1];
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
        for (let a = 0; a < width; a++) for (let b = 0; b < width; b++) {
          const px = x + a, py = y + b;
          if (!this.inside(px, py)) continue;
          this.ground[py][px] = this.rand() < 0.18 ? alt : tile;
          this.keepClear[py][px] = true;
        }
      }
    }
  }
  addBuilding(kind, tx, ty, look) {
    const B = BUILDINGS[kind];
    this.buildings.push({ kind, tx, ty, look });
    for (let j = 0; j < B.h; j++) for (let i = 0; i < B.w; i++) {
      this.blocked[ty + j][tx + i] = !(i === B.doorTx && j === B.doorTy);
      this.keepClear[ty + j][tx + i] = true;
      if (ty + j + 1 < this.h) this.keepClear[ty + j + 1][tx + i] = true;
    }
    const door = { tx: tx + B.doorTx, ty: ty + B.doorTy };
    this.ground[door.ty][door.tx] = T.DOORMAT;
    this.free[door.ty][door.tx] = true;
    return door;
  }
  addObject(type, tx, ty, extra = {}) {
    this.objects.push({ type, tx, ty, ...extra });
    for (const [dx, dy] of OBJECT_FOOTPRINT[type] || []) { this.block(tx + dx, ty + dy); this.keepClear[ty + dy]?.[tx + dx] !== undefined && (this.keepClear[ty + dy][tx + dx] = true); }
  }
  addDoor(d) { this.doors.push(d); this.free[d.ty][d.tx] = true; }
  addZone(id, x, y, w, h) { this.zones.push({ id, rect: [x, y, w, h] }); }
  /** Readable prop: interact while adjacent. The tile itself is solid via its decor tile or `block`. */
  addInteract(o) { this.interact.push(o); }

  /** Scatter: for each tile in rect, with probability p run fn(x,y) unless kept clear. */
  scatter(x, y, w, h, p, fn) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!this.inside(i, j) || this.keepClear[j][i]) continue;
      if (this.rand() < p) fn(i, j);
    }
  }

  build() {
    const solid = grid(this.w, this.h, false);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const g = this.ground[y][x], d = this.decor[y][x];
      solid[y][x] = this.free[y][x] ? false : (SOLID_TILES.has(g) || (d !== EMPTY && SOLID_TILES.has(d)) || this.blocked[y][x]);
    }
    return {
      id: this.id, w: this.w, h: this.h, kind: this.kind,
      ground: this.ground, decor: this.decor, solid,
      buildings: this.buildings, objects: this.objects, doors: this.doors, zones: this.zones, interact: this.interact,
      spawn: this.spawn,
    };
  }
}

/** Zone id at a tile (first matching rect, else map default zone id = map id). */
export function zoneAt(map, tx, ty) {
  for (const z of map.zones || []) {
    const [x, y, w, h] = z.rect;
    if (tx >= x && ty >= y && tx < x + w && ty < y + h) return z.id;
  }
  return map.id;
}

export const isWalkable = (map, tx, ty) => tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && !map.solid[ty][tx];
