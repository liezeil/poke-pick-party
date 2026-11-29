import { TEX, ANIM } from '../art/keys.js';
import { TILE, DEPTH } from '../config/constants.js';
import { tileFeet, depthFor } from './Player.js';

/** Static villager. Idles with a gentle breathing squash and turns to face the player when spoken to. */
export class Npc {
  constructor(scene, data) {
    this.scene = scene; this.data = data;
    this.id = data.id; this.name = data.name;
    const f = tileFeet(data.tx, data.ty);
    this.x = f.x; this.y = f.y;
    this.homeDir = data.facing || 'down';
    this.key = TEX.npc(data.sprite);
    this.sprite = scene.add.sprite(this.x, this.y, this.key, 0).setOrigin(0.5, 1).setDepth(depthFor(this.y));
    this.face(this.homeDir);
    // breathing: tiny vertical squash, desynchronised per NPC so they do not move in lockstep
    scene.tweens.add({ targets: this.sprite, scaleY: 1.03, duration: 900 + (data.tx * 37) % 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: (data.ty * 91) % 700 });
  }

  face(dir) { if (this.sprite.active && this.scene.anims.exists(ANIM.idle(this.key, dir))) this.sprite.play(ANIM.idle(this.key, dir)); }

  faceToward(px, py) {
    const dx = px - this.x, dy = py - this.y;
    this.face(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }

  /** Pop a speech-bubble emote (EMOTE.* frame) above the head, e.g. the party 'SURPRISE!' and the finale cheer. */
  emote(frame, delay = 0) {
    const sc = this.scene;
    sc.time.delayedCall(delay, () => {
      if (!this.sprite.active) return;
      const e = sc.add.image(this.x, this.top - 4, TEX.emotes, frame).setDepth(DEPTH.ABOVE + 20);
      sc.tweens.add({ targets: this.sprite, y: this.y - 3, duration: 110, yoyo: true, repeat: 1 });
      sc.tweens.add({ targets: e, y: e.y - 6, duration: 900, ease: 'Sine.easeOut' });
      sc.tweens.add({ targets: e, alpha: 0, delay: 1100, duration: 300, onComplete: () => e.destroy() });
    });
  }

  /** Blocking rect in px (the whole tile). */
  get rect() { return [this.data.tx * TILE, this.data.ty * TILE, TILE, TILE]; }
  get center() { return { x: this.x, y: this.y - 8 }; }
  get top() { return this.y - 26; }
}
