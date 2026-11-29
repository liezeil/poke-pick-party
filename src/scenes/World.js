// WORLD: the overworld village. All logic lives in entities/MapScene.js (shared with Interior).
import { SCENE, TILE, DEPTH } from '../config/constants.js';
import { TEX } from '../art/keys.js';
import { MapScene } from '../entities/MapScene.js';
import { depthFor } from '../entities/Player.js';
import { EVT } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';

export class World extends MapScene {
  constructor() { super(SCENE.WORLD); }

  create() {
    super.create();
    if (!this.def) return; // bounced to another scene
    this.buildPostGlow();
  }

  /** Sparkles above the Trading Post door once it is unlocked (re-checked whenever the save changes). */
  buildPostGlow() {
    const post = this.def.buildings.find((b) => b.kind === 'post');
    if (!post) return;
    this.postSparkles = [0, 1, 2].map((i) => this.add.image(post.tx * TILE + 24 + i * 24, post.ty * TILE + 60, TEX.sparkle).setDepth(DEPTH.ABOVE).setVisible(false));
    this.postSparkles.forEach((s, i) => this.tweens.add({ targets: s, alpha: { from: 0.2, to: 1 }, scale: { from: 0.7, to: 1.3 }, duration: 600, yoyo: true, repeat: -1, delay: i * 250 }));
    const refresh = () => { const open = this.tradingPostUnlocked(); this.postSparkles.forEach((s) => s.setVisible(open)); };
    refresh();
    bus.on(EVT.saveChanged, refresh);
    this.events.once('shutdown', () => bus.off(EVT.saveChanged, refresh));
  }
}
