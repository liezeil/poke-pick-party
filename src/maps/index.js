// Map registry. Pure data; importable from node. getMap(id) builds each map once.
import { buildVillage, BUILDING_SPOTS, doorOf } from './village.js';
import { buildInterior, INTERIOR_IDS } from './interiors.js';
import { isWalkable, zoneAt } from './mapUtil.js';

export { zoneAt, isWalkable };
export const MAP_IDS = ['village', ...INTERIOR_IDS];

const cache = {};
/** Build (once) and return the map definition for `id`. */
export function getMap(id) {
  if (cache[id]) return cache[id];
  if (id === 'village') {
    const v = buildVillage();
    cache[id] = v;
    // Village doors that lead into interiors arrive at that interior's spawn tile (just above its exit mat).
    for (const d of v.doors) if (d.to) { const sp = getMap(d.to).spawn; d.toTx = sp.tx; d.toTy = sp.ty; }
    return v;
  }
  if (!INTERIOR_IDS.includes(id)) throw new Error(`Unknown map id: ${id}`);
  // the interior's exit door lands the player just below the matching building door in the village
  const d = doorOf(id);
  return (cache[id] = buildInterior(id, { to: 'village', toTx: d.tx, toTy: d.ty + 1 }));
}

/** The village door for building `id` gets its interior arrival tile from the interior spawn. */
export function allMaps() { return Object.fromEntries(MAP_IDS.map((id) => [id, getMap(id)])); }
export function arrivalOf(id) { return getMap(id).spawn; }
export { BUILDING_SPOTS, doorOf };
