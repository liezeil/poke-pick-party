// Interior maps from compact ASCII layouts. Pure data (no Phaser).
// Legend (ground layer): . floor  x floor alt  r rug (edges auto)  D door mat (exit)
// Legend (decor layer, all solid): # wall  = wall base  N window  B bookshelf  I item shelf  T table  C chair  P plant
//   X potted xmas tree  F fireplace  b bed  s stocking wall  W wreath  G gift box  M lab machine  K computer
//   a/c cabinets  L,m,R counter left/mid/right  H heart-frame wall art (readable)
//   Q chalkboard  S Rutgers banner  d student desk  l lectern  Z box shelf  V vending  t break table  k box stack
//   w design desk  A Adobe sign  p parol
// A spec's `walls` (RU | AMZ | ADOBE | MINE) swaps the wall, wall base and window tiles for that themed set.
import { MapBuilder, T, EMPTY } from './mapUtil.js';

const DECOR = {
  '#': T.WALL_INT, '=': T.WALL_INT_BASE, N: T.WINDOW_INT, B: T.SHELF_BOOKS, I: T.SHELF_ITEMS, T: T.TABLE, C: T.CHAIR, P: T.PLANT,
  X: T.POTTED_XMAS, F: T.FIREPLACE, b: T.BED, s: T.STOCKING_WALL, W: T.WREATH, G: T.GIFT_BOX, M: T.LAB_MACHINE, K: T.COMPUTER,
  a: T.CABINET_A, c: T.CABINET_B, L: T.COUNTER_L, m: T.COUNTER_M, R: T.COUNTER_R, H: T.CENTER_SIGN,
  Q: T.CHALKBOARD, S: T.RU_BANNER, d: T.STUDENT_DESK, l: T.LECTERN, Z: T.SHELF_BOXES, V: T.VENDING, t: T.BREAK_TABLE, k: T.BOX_STACK,
  w: T.DESIGN_DESK, A: T.ADOBE_SIGN_INT, p: T.PAROL_WALL,
};

function rugTile(rows, x, y) {
  const r = (dx, dy) => rows[y + dy]?.[x + dx] === 'r';
  const top = !r(0, -1), bot = !r(0, 1), left = !r(-1, 0), right = !r(1, 0);
  if (top && left) return T.RUG_TL; if (top && right) return T.RUG_TR; if (bot && left) return T.RUG_BL; if (bot && right) return T.RUG_BR;
  if (top) return T.RUG_T; if (bot) return T.RUG_B; if (left) return T.RUG_L; if (right) return T.RUG_R;
  return T.RUG_C;
}

function make(id, rows, { floor, alt = floor, seed = 5, doorTo, walls }) {
  const dec = walls ? { ...DECOR, '#': T[`WALL_INT_${walls}`], '=': T[`WALL_INT_BASE_${walls}`], N: T[`WINDOW_INT_${walls}`] } : DECOR;
  if (walls === 'MINE') Object.assign(dec, { W: T.WREATH_MINE, H: T.WALL_INT_HEART_MINE });
  const h = rows.length, w = rows[0].length;
  const B = new MapBuilder(id, w, h, { kind: 'interior', seed });
  rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`${id}: row ${y} has width ${row.length}, expected ${w}`);
    for (let x = 0; x < w; x++) {
      const c = row[x];
      B.setGround(x, y, c === 'r' ? rugTile(rows, x, y) : c === 'x' ? alt : floor);
      if (c === 'D') { B.setGround(x, y, T.DOORMAT); B.addDoor({ tx: x, ty: y, ...doorTo }); B.spawn = { tx: x, ty: y - 1 }; }
      else if (dec[c] !== undefined) B.setDecor(x, y, dec[c]);
    }
  });
  return B;
}

// doorTo for interiors is completed in index.js (needs the village door position): {to:'village', toTx, toTy}
export function buildInterior(id, doorTo) {
  const spec = SPECS[id];
  const B = make(id, spec.rows, { ...spec, doorTo });
  (spec.readables || []).forEach((r) => B.addInteract(r));
  return B.build();
}

const SPECS = {
  house_his: {
    floor: T.FLOOR_WOOD_A, alt: T.FLOOR_WOOD_B,
    rows: [
      '############',
      '#NpB=F=sB=N#',
      '#..........#',
      '#.b..CTTC.P#',
      '#...rrrr...#',
      '#...rrrr..X#',
      '#.G........#',
      '#..........#',
      '#####D######',
    ],
  },
  house_mine: {
    floor: T.FLOOR_WOOD_A, alt: T.FLOOR_WOOD_B, walls: 'MINE',
    rows: [
      '###########',
      '#N=B===W=N#',
      '#.......B.#',
      '#.P.CTT.B.#',
      '#...rrr.B.#',
      '#...rrr...#',
      '#.........#',
      '#.........#',
      '####D######',
    ],
  },
  // Livingston Lecture Hall: chalkboards + Rutgers banner up front, rows of desks, lectern beside the professor.
  lab: {
    floor: T.FLOOR_CARPET, alt: T.FLOOR_CARPET, walls: 'RU',
    rows: [
      '#############',
      '#N=Q=Q=S=Q=N#',
      '#.....l.....#',
      '#.dd.dd.dd..#',
      '#...........#',
      '#.dd.dd.....#',
      '#...........#',
      '#...........#',
      '#...........#',
      '######D######',
    ],
  },
  // Amazon break room: package shelves, vending machine, break tables, box stacks.
  center: {
    floor: T.FLOOR_CONCRETE, alt: T.FLOOR_CONCRETE, walls: 'AMZ',
    rows: [
      '#############',
      '#N=Z=Z=V=Z=N#',
      '#...........#',
      '#..LmmmmmR..#',
      '#...........#',
      '#...t.t.t...#',
      '#...........#',
      '#k.........k#',
      '######D######',
    ],
  },
  // Adobe game room: dark walls with red trim, Adobe sign, design desks beside the arcade cabinets.
  arcade: {
    floor: T.FLOOR_ARCADE, alt: T.FLOOR_ARCADE, walls: 'ADOBE',
    rows: [
      '############',
      '#N=A=a=c=a=#',
      '#..........#',
      '#.w.w.a.c..#',
      '#..........#',
      '#.c.a...a.c#',
      '#..........#',
      '#..........#',
      '#####D######',
    ],
  },
};

export const INTERIOR_IDS = Object.keys(SPECS);
export { EMPTY };
