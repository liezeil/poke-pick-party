import { tileFeet, depthFor } from './Player.js';
import { Companion } from './Companion.js';
import { PARTY } from '../config/constants.js';

// The starters the player did not pick roam the village near a home spot that suits their type.
// They stroll one tile at a time with pauses, stay within RADIUS tiles of home, never stand on doors,
// balls or the player's tile, and cheer (like the companion) when the player presses E next to them.
const HOMES = { dewdrop: [36, 9], leafling: [19, 16], embertail: [26, 27] }; // village tiles
const RADIUS = 4;
const SPEED = 26; // px/sec, an unhurried amble
const STEPS = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

/** Nearest walkable tile to (tx, ty) by breadth-first search, or null. */
function nearestOpen(scene, tx, ty, ok) {
  const seen = new Set([`${tx},${ty}`]), q = [[tx, ty]];
  while (q.length) {
    const [x, y] = q.shift();
    if (ok(x, y)) return [x, y];
    for (const [dx, dy] of Object.values(STEPS)) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (seen.has(k) || nx < 0 || ny < 0 || nx >= scene.def.w || ny >= scene.def.h) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return null;
}

export class Wanderer extends Companion {
  /** opts.radius: how far from home it strolls (default RADIUS); opts.name: display name (party guests). */
  constructor(scene, id, tx, ty, opts = {}) {
    const f = tileFeet(tx, ty);
    super(scene, id, f.x, f.y);
    this.radius = opts.radius || RADIUS;
    this.name = opts.name || id;
    this.home = [tx, ty];
    this.tile = [tx, ty];
    this.target = null;
    this.wait = 0.5 + Math.random() * 2;
    this.streak = 0;
    this.place();
  }

  /** Spawn the unchosen starters on the outdoor village map. */
  static spawnAll(scene, chosenId, ids) {
    if (scene.mapId !== 'village') return [];
    if (scene.party) return Wanderer.spawnParty(scene, chosenId);
    const ok = (x, y) => Wanderer.open(scene, x, y);
    return ids.filter((id) => id !== chosenId && HOMES[id]).map((id) => {
      const t = nearestOpen(scene, ...HOMES[id], ok);
      return t ? new Wanderer(scene, id, ...t) : null;
    }).filter(Boolean);
  }

  /**
   * Party epilogue: every Pokemon except the partner (it follows the player) gathers at its plaza spot
   * from config.party.pokemon, wears a party hat and dances. Unchosen starters plus the wild creatures.
   */
  static spawnParty(scene, chosenId) {
    const ok = (x, y) => Wanderer.open(scene, x, y);
    const starters = (scene.cfg.starters && scene.cfg.starters.list) || [];
    return scene.party.pokemon.filter((p) => p.id !== chosenId).map((p, i) => {
      const t = nearestOpen(scene, p.tx, p.ty, ok);
      if (!t) return null;
      const name = p.name || (starters.find((s) => s.id === p.id) || {}).name || p.id;
      const w = new Wanderer(scene, p.id, ...t, { radius: PARTY.RADIUS, name });
      w.startParty(i % 2, i * 0.37);
      return w;
    }).filter(Boolean);
  }

  static open(scene, tx, ty) {
    // At the party they crowd the plaza, so keep them off tiles right behind the tree / cake (they'd vanish).
    if (scene.party && scene.tileSolid(tx, ty + 1)) return false;
    return !scene.tileSolid(tx, ty) && !scene.def.doors.some((d) => d.tx === tx && d.ty === ty)
      && ![...(scene.npcs || []), ...(scene.balls || [])].some((n) => n.data.tx === tx && n.data.ty === ty);
  }

  place() {
    if (!this.sprite) return;
    this.updateBounce();
    this.sprite.setPosition(this.x, this.y + this.hop + this.bounce).setDepth(depthFor(this.y));
    this.placeHat();
  }

  /** Call every frame with the list of all wanderers (so they do not share a tile). */
  update(dt, all) {
    if (this.target) {
      const f = tileFeet(...this.target), dx = f.x - this.x, dy = f.y - this.y, d = Math.hypot(dx, dy), step = SPEED * dt;
      if (d <= step) { this.x = f.x; this.y = f.y; this.tile = this.target; this.target = null; this.wait = this.streak > 0 ? 0 : 1 + Math.random() * 2.5; }
      else { this.x += (dx / d) * step; this.y += (dy / d) * step; }
    } else if ((this.wait -= dt) <= 0) {
      this.pickStep(all);
    }
    this.place();
  }

  pickStep(all) {
    const sc = this.scene, p = sc.tileOf(sc.player);
    const dirs = Object.keys(STEPS).sort(() => Math.random() - 0.5);
    for (const dir of dirs) {
      const [dx, dy] = STEPS[dir], tx = this.tile[0] + dx, ty = this.tile[1] + dy;
      if (Math.max(Math.abs(tx - this.home[0]), Math.abs(ty - this.home[1])) > this.radius) continue;
      if (!Wanderer.open(sc, tx, ty) || (tx === p.tx && ty === p.ty)) continue;
      if (all.some((w) => w !== this && [w.tile, w.target].some((t) => t && t[0] === tx && t[1] === ty))) continue;
      this.target = [tx, ty];
      this.streak = this.streak > 0 ? this.streak - 1 : Math.floor(Math.random() * 3); // walk 1-3 tiles in a row
      this.face(dir);
      return;
    }
    this.wait = 0.8; // boxed in for now; try again shortly
  }

  get center() { return { x: this.x, y: this.y - 6 }; }
}
