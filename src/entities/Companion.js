import { TEX, ANIM, STARTER_IDS, WILD_IDS, EMOTE } from '../art/keys.js';
import { WORLD, DEPTH, TILE, PARTY } from '../config/constants.js';
import { depthFor } from './Player.js';
import { bus } from '../systems/EventBus.js';
import { EVT } from '../config/constants.js';
import { starterScale, starterDirAnim, hasDirections } from '../art/starterOverrides.js';

/**
 * The chosen starter. Follows the player along a position-history trail (so it takes the same path round
 * corners instead of cutting through walls), with an idle bob from the ART animation.
 */
export class Companion {
  constructor(scene, starterId, x, y) {
    this.scene = scene;
    // Wild creatures (snowbun, chirp, fluff) only appear as party guests; they use their own 16px sheet.
    this.wild = WILD_IDS.includes(starterId);
    this.id = this.wild ? starterId : Companion.resolveId(scene, starterId);
    this.x = x; this.y = y;
    this.trail = [{ x, y }];
    this.hop = 0;
    this.bounce = 0;   // party dance offset (px, <= 0), separate from the cheer hop
    this.hat = null;
    if (this.wild) {
      this.sprite = scene.add.sprite(x, y, TEX.wild(this.id), 0).setOrigin(0.5, 1);
      if (scene.anims.exists(ANIM.wildIdle(this.id))) this.sprite.play(ANIM.wildIdle(this.id));
    } else {
      this.sprite = scene.textures.exists(TEX.starter(this.id))
        ? scene.add.sprite(x, y, TEX.starter(this.id), 0).setOrigin(0.5, 1).setScale(starterScale(scene, this.id, WORLD.COMPANION_SCALE))
        : null;
      if (this.sprite && scene.anims.exists(ANIM.starterIdle(this.id))) this.sprite.play(ANIM.starterIdle(this.id));
    }
    this.dir = 'down';
    this.emote = null;
  }

  /** Party epilogue: put on a party hat and bounce to the beat (phase offsets each creature a little). */
  startParty(hatFrame = 0, phase = 0) {
    if (!this.sprite) return;
    this.hat = this.scene.add.image(this.x, this.y, TEX.partyHat, hatFrame).setOrigin(0.5, 1);
    this.partyPhase = phase;
    this.placeHat();
  }

  /** Dance offset for this frame (0 when not partying). Bounces once per beat. */
  updateBounce() {
    if (!this.hat) return;
    const beat = 60000 / PARTY.BPM, t = (this.scene.time.now / beat + this.partyPhase) % 1;
    this.bounce = -Math.round(Math.sin(t * Math.PI) * PARTY.BOUNCE_PX);
  }

  placeHat() {
    if (!this.hat || !this.sprite) return;
    if (this.headRow === undefined) this.headRow = Companion.firstOpaqueRow(this.scene, this.sprite.texture.key);
    const top = this.sprite.y - this.sprite.displayHeight + this.headRow * this.sprite.scaleY;
    this.hat.setPosition(Math.round(this.sprite.x), Math.round(top + 3)).setDepth(this.sprite.depth + 0.001);
  }

  /** First row (texture px) of frame 0 with any opaque pixel, so hats sit on the head, not on empty frame space. */
  static firstOpaqueRow(scene, key) {
    const cache = (Companion.headCache ||= {});
    if (cache[key] !== undefined) return cache[key];
    const f = scene.textures.getFrame(key, 0);
    if (!f) return (cache[key] = 0);
    const step = Math.max(1, Math.floor(f.width / 48));
    let row = 0;
    find: for (let y = 0; y < f.height; y += step) for (let x = 0; x < f.width; x += step) {
      if (scene.textures.getPixelAlpha(x, y, key, 0) > 0) { row = y; break find; }
    }
    cache[key] = row;
    return row;
  }

  /** Saved starter id -> an ART texture id (falls back by list position, then to the first starter). */
  static resolveId(scene, id) {
    if (id && scene.textures.exists(TEX.starter(id))) return id;
    const list = (scene.registry.get('config').starters || {}).list || [];
    const idx = list.findIndex((s) => s.id === id);
    return STARTER_IDS[idx >= 0 ? idx : 0];
  }

  get center() { return { x: this.x, y: this.y - 6 }; }

  /** Call every frame with the player's feet position. */
  follow(dt, px, py) {
    const head = this.trail[this.trail.length - 1];
    if (Math.hypot(px - head.x, py - head.y) >= 2) this.trail.push({ x: px, y: py });
    // Walk back along the trail until COMPANION_GAP px of path have accumulated.
    let need = WORLD.COMPANION_GAP, tx = px, ty = py, cut = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      const a = this.trail[i], b = this.trail[i - 1], seg = Math.hypot(a.x - b.x, a.y - b.y);
      if (seg >= need) { const t = need / seg; tx = a.x + (b.x - a.x) * t; ty = a.y + (b.y - a.y) * t; cut = i - 1; break; }
      need -= seg; tx = b.x; ty = b.y; cut = i - 1;
    }
    if (cut > 0) this.trail.splice(0, cut); // drop history we no longer need
    // Ease toward the target; speed grows with distance so it never gets left behind.
    const dx = tx - this.x, dy = ty - this.y, dist = Math.hypot(dx, dy);
    if (dist > 0.3) {
      const sp = Math.min(dist, Math.max(WORLD.COMPANION_SPEED, dist * 8) * dt);
      this.x += (dx / dist) * sp; this.y += (dy / dist) * sp;
      if (dist > 1) this.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
    }
    if (this.sprite) {
      this.updateBounce();
      this.sprite.setPosition(this.x, this.y + this.hop + this.bounce).setDepth(depthFor(this.y));
      this.placeHat();
    }
  }

  /** Turn toward `dir` when the starter has a 4-direction sheet (hand-made sprites). */
  face(dir) {
    if (dir === this.dir || !this.sprite) return;
    if (this.wild) { this.dir = dir; if (dir === 'left' || dir === 'right') this.sprite.setFlipX(dir === 'left'); return; }
    if (!hasDirections(this.scene, this.id)) return;
    this.dir = dir;
    this.sprite.play(starterDirAnim(this.id, dir));
  }

  /** Happy reaction: heart emote + little hop + chirp. */
  cheer() {
    const sc = this.scene;
    bus.emit(EVT.sfx, { name: 'chirp' });
    if (this.sprite) sc.tweens.add({ targets: this, hop: -5, duration: 120, yoyo: true, repeat: 1, ease: 'Sine.easeOut', onComplete: () => { this.hop = 0; } });
    if (this.emote) this.emote.destroy();
    const e = sc.add.image(this.x, this.y - 24, TEX.emotes, EMOTE.heart).setDepth(DEPTH.ABOVE + 20);
    this.emote = e;
    sc.tweens.add({ targets: e, y: e.y - 8, duration: 900, ease: 'Sine.easeOut' });
    sc.tweens.add({ targets: e, alpha: 0, delay: 600, duration: 300, onComplete: () => { e.destroy(); if (this.emote === e) this.emote = null; } });
  }
}
