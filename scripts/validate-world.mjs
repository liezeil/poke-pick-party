// Validates the world data without a browser: node scripts/validate-world.mjs [--ascii]
// Checks balls / NPCs / doors against the generated maps (see src/maps/*) and config.json + gifts.json.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getMap, MAP_IDS, zoneAt } from '../src/maps/index.js';
import { POINTS } from '../src/maps/village.js';
import { NPC_IDS, STARTER_IDS, WILD_IDS } from '../src/art/keys.js';
import { partyGuests, partyPokemon } from '../src/systems/PartySystem.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const config = readJson('src/data/config.json');
const gifts = readJson('src/data/gifts.json');
const dialogue = readJson('src/data/dialogue.json');

const errors = [];
const err = (m) => errors.push(m);
const maps = Object.fromEntries(MAP_IDS.map((id) => [id, getMap(id)]));
const inb = (m, x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < m.w && y < m.h;
const walk = (m, x, y) => inb(m, x, y) && !m.solid[y][x];
const key = (id, x, y) => `${id}:${x},${y}`;

// ---------- config.maps matches the map modules ----------
const cfgMaps = (config.maps || []).map((m) => m.id);
for (const id of MAP_IDS) if (!cfgMaps.includes(id)) err(`config.maps is missing map "${id}"`);
for (const id of cfgMaps) if (!MAP_IDS.includes(id)) err(`config.maps lists unknown map "${id}"`);
const zoneIdsOf = (id) => new Set([id, ...((config.maps.find((m) => m.id === id) || {}).zones || []).map((z) => z.id)]);

// ---------- gifts <-> balls ----------
const balls = config.balls, npcs = config.npcs;
const giftIds = gifts.map((g) => g.id);
if (balls.length !== gifts.length) err(`balls.length ${balls.length} != gifts.length ${gifts.length}`);
for (const g of gifts) {
  const n = balls.filter((b) => b.giftId === g.id).length;
  if (n !== 1) err(`gift "${g.id}" has ${n} balls (needs exactly 1)`);
}
const ballIds = new Set();
for (const b of balls) {
  if (ballIds.has(b.id)) err(`duplicate ball id ${b.id}`);
  ballIds.add(b.id);
  const g = gifts.find((x) => x.id === b.giftId);
  if (!g) { err(`ball ${b.id}: unknown gift ${b.giftId}`); continue; }
  if (!!b.hidden !== (g.rarity === 'Secret Rare')) err(`ball ${b.id}: hidden=${b.hidden} but rarity is ${g.rarity}`);
  if (b.hidden) {
    const n = npcs.find((x) => x.id === b.hintNpc);
    if (!n) err(`hidden ball ${b.id}: hintNpc "${b.hintNpc}" is not an NPC`);
    else if (!(n.hintFor || []).includes(b.id)) err(`hidden ball ${b.id}: NPC ${n.id}.hintFor does not list it`);
    const h = dialogue[`hint.${b.id}`];
    if (!Array.isArray(h) || h.length !== 3) err(`dialogue.json needs "hint.${b.id}" with 3 strings (vague -> specific)`);
  }
}
for (const n of npcs) {
  if (!NPC_IDS.includes(n.sprite)) err(`npc ${n.id}: bad sprite ${n.sprite}`);
  if (!Array.isArray(dialogue[n.dialogueId])) err(`npc ${n.id}: dialogue "${n.dialogueId}" missing`);
  for (const id of n.hintFor || []) if (!ballIds.has(id)) err(`npc ${n.id}: hintFor unknown ball ${id}`);
  if (n.hintZone && !Object.values(maps).some((m) => zoneIdsOf(m.id).has(n.hintZone))) err(`npc ${n.id}: unknown hintZone ${n.hintZone}`);
}

// ---------- positions: in bounds, walkable, unique ----------
const entities = [...balls.map((b) => ({ kind: 'ball', ...b })), ...npcs.map((n) => ({ kind: 'npc', ...n }))];
const used = new Map();
for (const e of entities) {
  const m = maps[e.map];
  if (!m) { err(`${e.kind} ${e.id}: unknown map ${e.map}`); continue; }
  if (!inb(m, e.tx, e.ty)) { err(`${e.kind} ${e.id}: (${e.tx},${e.ty}) outside ${e.map} ${m.w}x${m.h}`); continue; }
  if (m.solid[e.ty][e.tx]) err(`${e.kind} ${e.id}: (${e.tx},${e.ty}) on a collision tile in ${e.map}`);
  if (m.doors.some((d) => d.tx === e.tx && d.ty === e.ty)) err(`${e.kind} ${e.id}: sits on a door tile`);
  const k = key(e.map, e.tx, e.ty);
  if (used.has(k)) err(`${e.kind} ${e.id} shares tile ${k} with ${used.get(k)}`);
  used.set(k, `${e.kind} ${e.id}`);
}
// keep village scatter POINTS in sync with config
const vil = entities.filter((e) => e.map === 'village').map((e) => `${e.tx},${e.ty}`).sort().join(' ');
const pts = POINTS.map(([x, y]) => `${x},${y}`).sort().join(' ');
if (vil !== pts) err('src/maps/village.js POINTS is out of sync with config.json village balls/NPCs (so trees may block them)');

// ---------- doors: matching return doors on walkable tiles ----------
const adj = (a, b) => Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty) === 1;
for (const m of Object.values(maps)) {
  for (const d of m.doors) {
    const here = `${m.id} door (${d.tx},${d.ty})`;
    if (!walk(m, d.tx, d.ty)) err(`${here}: door tile is not walkable`);
    if (d.scene) { if (!d.exit || !walk(m, d.exit.tx, d.exit.ty)) err(`${here}: scene door needs a walkable exit tile`); continue; }
    const t = maps[d.to];
    if (!t) { err(`${here}: unknown target map ${d.to}`); continue; }
    if (!walk(t, d.toTx, d.toTy)) err(`${here}: arrival (${d.toTx},${d.toTy}) in ${d.to} is not walkable`);
    const back = t.doors.find((r) => r.to === m.id && adj({ tx: r.tx, ty: r.ty }, { tx: d.toTx, ty: d.toTy }) && r.toTx === d.tx && r.toTy + 0 === d.ty + 1 || (r.to === m.id && adj(r, { tx: d.toTx, ty: d.toTy }) && adj({ tx: r.toTx, ty: r.toTy }, d)));
    if (!back) err(`${here}: ${d.to} has no matching return door (adjacent to arrival (${d.toTx},${d.toTy}), arriving next to this door)`);
    else if (!walk(m, back.toTx, back.toTy)) err(`${here}: return arrival (${back.toTx},${back.toTy}) in ${m.id} is not walkable`);
  }
}

// ---------- reachability: BFS over (map,tile) with doors as edges; NPC tiles block, balls do not ----------
const blocked = new Set(npcs.map((n) => key(n.map, n.tx, n.ty)));
const seen = new Set();
const start = maps.village.spawn;
const q = [['village', start.tx, start.ty]];
seen.add(key('village', start.tx, start.ty));
if (!walk(maps.village, start.tx, start.ty)) err('village spawn is not walkable');
while (q.length) {
  const [id, x, y] = q.shift(), m = maps[id];
  const push = (mid, nx, ny) => { const mm = maps[mid]; const k = key(mid, nx, ny); if (!walk(mm, nx, ny) || blocked.has(k) || seen.has(k)) return; seen.add(k); q.push([mid, nx, ny]); };
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) push(id, x + dx, y + dy);
  const door = m.doors.find((d) => d.tx === x && d.ty === y);
  if (door && door.to) push(door.to, door.toTx, door.toTy);
}
for (const e of entities) {
  if (!maps[e.map] || !inb(maps[e.map], e.tx, e.ty)) continue;
  const reach = e.kind === 'ball' ? seen.has(key(e.map, e.tx, e.ty))
    : [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(key(e.map, e.tx + dx, e.ty + dy)));
  if (!reach) err(`${e.kind} ${e.id} at ${e.map} (${e.tx},${e.ty}) is NOT reachable from the village spawn`);
}
// every trading post door reachable
for (const d of maps.village.doors) if (!seen.has(key('village', d.tx, d.ty))) err(`village door (${d.tx},${d.ty}) unreachable`);
// interactables (note, photo) reachable from an adjacent walkable tile
for (const m of Object.values(maps)) for (const r of m.interact || []) {
  if (!inb(m, r.tx, r.ty)) { err(`${m.id}: interact ${r.id} out of bounds`); continue; }
  if (!Array.isArray(dialogue[r.dialogueId])) err(`${m.id}: interact ${r.id} dialogue "${r.dialogueId}" missing`);
  if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(key(m.id, r.tx + dx, r.ty + dy)))) err(`${m.id}: interact ${r.id} not reachable`);
}
// dialogue keys used by code
for (const k of ['ball.locked', 'tradingpost.locked']) if (!Array.isArray(dialogue[k])) err(`dialogue.json missing "${k}"`);

// ---------- party epilogue (config.party): guest + Pokemon tiles in the village, dialogue, one finale ----------
if (config.party && config.party.enabled !== false) {
  const v = maps.village, guests = partyGuests(config), pk = partyPokemon(config), taken = new Map();
  const spot = (what, x, y) => {
    if (!inb(v, x, y) || !walk(v, x, y)) return err(`party ${what}: (${x},${y}) is not a walkable village tile`);
    if (v.doors.some((d) => d.tx === x && d.ty === y)) err(`party ${what}: sits on a door tile`);
    const k = `${x},${y}`;
    if (taken.has(k)) err(`party ${what} shares tile (${k}) with ${taken.get(k)}`);
    taken.set(k, what);
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(key('village', x + dx, y + dy)))) err(`party ${what}: (${k}) not reachable`);
  };
  const f = config.party.focus;
  if (!f || !inb(v, f.tx, f.ty)) err('party.focus must be a village tile');
  for (const g of guests) {
    spot(`guest ${g.id}`, g.tx, g.ty);
    if (!NPC_IDS.includes(g.sprite)) err(`party guest ${g.id}: bad sprite ${g.sprite} (give it an npcs id, from: 'tradingPost', or a sprite)`);
    if (!Array.isArray(dialogue[`party.${g.id}`])) err(`dialogue.json missing "party.${g.id}"`);
  }
  if (guests.filter((g) => g.finale).length !== 1) err('party.guests needs exactly one finale guest');
  for (const p of pk) {
    spot(`pokemon ${p.id}`, p.tx, p.ty);
    if (inb(v, p.tx, p.ty + 1) && v.solid[p.ty + 1][p.tx]) err(`party pokemon ${p.id}: (${p.tx},${p.ty}) is right behind a solid tile (it would be hidden)`);
    if (![...STARTER_IDS, ...WILD_IDS].includes(p.id)) err(`party pokemon ${p.id}: unknown creature (use ${[...STARTER_IDS, ...WILD_IDS].join(', ')})`);
  }
  for (const id of STARTER_IDS) if (!pk.some((p) => p.id === id)) err(`party.pokemon is missing starter ${id} (whichever two he did not pick must have a spot)`);
  for (const k of Object.keys(dialogue).filter((q) => /^party\.[^.]+\.pick\./.test(q))) {
    const gid = k.split('.').pop();
    if (!giftIds.includes(gid)) err(`dialogue "${k}": unknown gift id ${gid}`);
  }
  if (!Array.isArray(dialogue['party.surprise'])) err('dialogue.json missing "party.surprise"');
}

// ---------- report ----------
const perZone = {};
for (const b of balls) { const z = zoneAt(maps[b.map], b.tx, b.ty); const k = `${b.map}/${z}`; (perZone[k] ||= []).push(b.hidden ? `${b.giftId}*` : b.giftId); }
console.log(`maps: ${MAP_IDS.map((id) => `${id} ${maps[id].w}x${maps[id].h}`).join(', ')}`);
console.log(`balls: ${balls.length} (${balls.filter((b) => !b.hidden).length} visible + ${balls.filter((b) => b.hidden).length} hidden*), npcs: ${npcs.length}, reachable tiles: ${seen.size}`);
for (const [k, v] of Object.entries(perZone)) console.log(`  ${k}: ${v.join(', ')}`);
if (errors.length) { console.error(`\nFAILED (${errors.length}):\n - ${errors.join('\n - ')}`); process.exit(1); }
console.log('\nvalidate-world: OK');
