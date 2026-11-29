import { TEX, ANIM, BALL } from '../art/keys.js';
import { WORLD, DEPTH, EVT } from '../config/constants.js';
import { tileFeet, depthFor } from './Player.js';
import { bus } from '../systems/EventBus.js';
import { createSparkleBurst } from '../art/particles.js';

/** A collectable Poke Ball standing on a tile. Visible balls twinkle; hidden ones do not give themselves away. */
export class PokeBall {
  constructor(scene, data, { locked = false } = {}) {
    this.scene = scene; this.data = data; this.id = data.id;
    this.locked = locked;
    const f = tileFeet(data.tx, data.ty);
    this.x = f.x; this.y = f.y;
    this.shadow = scene.add.ellipse(this.x, this.y - 1, 10, 4, 0x000000, 0.25).setDepth(depthFor(this.y) - 0.01);
    this.sprite = scene.add.sprite(this.x, this.y - 1, TEX.ball, locked ? BALL.locked : BALL.idle).setOrigin(0.5, 1).setDepth(depthFor(this.y));
    if (locked && scene.anims.exists(ANIM.ballLocked)) this.sprite.play(ANIM.ballLocked);
    else scene.tweens.add({ targets: this.sprite, y: this.y - 2.5, duration: 800 + (data.tx * 53) % 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (!data.hidden) this.addTwinkle();
  }

  get center() { return { x: this.x, y: this.y - 6 }; }
  get top() { return this.y - 18; }

  addTwinkle() {
    const sc = this.scene;
    const s = sc.add.image(this.x + 6, this.y - 15, TEX.sparkle).setDepth(depthFor(this.y) + 0.01).setAlpha(0).setScale(0.8);
    this.twinkle = s;
    sc.tweens.add({ targets: s, alpha: { from: 0, to: 1 }, scale: { from: 0.5, to: 1 }, duration: 500, yoyo: true, repeat: -1, repeatDelay: 900 + (this.data.tx * 71) % 800, delay: (this.data.ty * 97) % 900 });
  }

  /** Shake -> flash -> open -> sparkle. Resolves when the ball has finished opening. */
  async playOpen(tier) {
    const sc = this.scene;
    sc.tweens.killTweensOf(this.sprite);
    this.sprite.y = this.y - 1;
    if (this.twinkle) this.twinkle.setVisible(false);
    bus.emit(EVT.sfx, { name: 'ballShake' });
    await this.playAnim(ANIM.ballShake);
    sc.cameras.main.flash(180, 255, 255, 255);
    bus.emit(EVT.sfx, { name: 'ballOpen' });
    createSparkleBurst(sc, this.x, this.y - 8, tier);
    await this.playAnim(ANIM.ballOpen);
  }

  playAnim(key) {
    return new Promise((resolve) => {
      if (!this.scene.anims.exists(key)) return resolve();
      this.sprite.once('animationcomplete', resolve);
      this.sprite.play(key);
    });
  }

  /** Pop away after the card has been collected. */
  vanish() {
    const sc = this.scene;
    return new Promise((resolve) => {
      sc.tweens.add({ targets: [this.sprite, this.shadow], alpha: 0, scale: 1.3, duration: 300, onComplete: () => { this.destroy(); resolve(); } });
    });
  }

  destroy() {
    this.scene.tweens.killTweensOf(this.sprite);
    [this.sprite, this.shadow, this.twinkle].forEach((o) => o && o.destroy());
  }
}
