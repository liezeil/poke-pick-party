import { TEX, ANIM, CHAR_W } from '../art/keys.js';
import { TILE, WORLD, DEPTH } from '../config/constants.js';

/** Feet position (px) for a tile: horizontally centred, slightly below the tile centre. */
export const tileFeet = (tx, ty) => ({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE - 4 });
export const depthFor = (y) => DEPTH.ENTITIES + y * 0.1; // y-sort: max map height 640px -> stays below DEPTH.ABOVE

/**
 * Player: grid-free smooth movement with an AABB at the feet. X and Y are resolved separately so the player
 * slides along walls; a small corner nudge lets you slip into doorways without pixel-perfect aim.
 */
export class Player {
  constructor(scene, x, y, dir = 'down') {
    this.scene = scene;
    this.x = x; this.y = y; this.dir = dir;
    this.sprite = scene.add.sprite(x, y, TEX.player, 0).setOrigin(0.5, 1);
    this.moving = false;
    this.stepTimer = 0;
    this.sprite.play(ANIM.idle(TEX.player, dir));
    this.sync();
  }

  sync() { this.sprite.setPosition(this.x, this.y).setDepth(depthFor(this.y)); }

  face(dir) { this.dir = dir; this.sprite.play(ANIM.idle(TEX.player, dir), true); }

  teleport(x, y) { this.x = x; this.y = y; this.sync(); }

  /** @param move normalized vector from InputSystem (zero when locked) */
  update(dt, move) {
    const sc = this.scene;
    const hw = WORLD.HITBOX_W / 2, hh = WORLD.HITBOX_H;
    let moved = false;
    if (move.x || move.y) {
      const dx = move.x * WORLD.PLAYER_SPEED * dt, dy = move.y * WORLD.PLAYER_SPEED * dt;
      const ox = this.x, oy = this.y;
      if (dx) {
        if (!sc.boxBlocked(this.x + dx, this.y, hw, hh)) this.x += dx;
        else if (!dy) this.nudge('y', dx, hw, hh);
      }
      if (dy) {
        if (!sc.boxBlocked(this.x, this.y + dy, hw, hh)) this.y += dy;
        else if (!dx) this.nudge('x', dy, hw, hh);
      }
      moved = this.x !== ox || this.y !== oy;
      // Facing follows the dominant input axis (vertical wins ties so diagonals look natural).
      this.dir = Math.abs(move.y) >= Math.abs(move.x) && move.y ? (move.y > 0 ? 'down' : 'up') : move.x > 0 ? 'right' : 'left';
    }
    const key = ANIM.walk(TEX.player, this.dir);
    if (moved) { if (this.sprite.anims.currentAnim?.key !== key) this.sprite.play(key, true); }
    else if (this.moving || this.sprite.anims.currentAnim?.key !== ANIM.idle(TEX.player, this.dir)) this.sprite.play(ANIM.idle(TEX.player, this.dir), true);
    this.moving = moved;

    this.stepTimer -= dt * 1000;
    if (moved && this.stepTimer <= 0) { this.stepTimer = WORLD.FOOTSTEP_MS; sc.onFootstep(); }
    this.sync();
  }

  /** When blocked head-on by a tile corner, slide sideways (up to 7px) if that frees the way. */
  nudge(axis, amount, hw, hh) {
    const sc = this.scene, step = Math.min(Math.abs(amount), 1.2);
    for (let off = 1; off <= 7; off++) {
      for (const sgn of [-1, 1]) {
        const tx = axis === 'x' ? this.x + sgn * off : this.x + amount;
        const ty = axis === 'y' ? this.y + sgn * off : this.y + amount;
        if (!sc.boxBlocked(tx, ty, hw, hh)) { if (axis === 'x') this.x += sgn * step; else this.y += sgn * step; return; }
      }
    }
  }
}
