import Phaser from 'phaser';
import { DEPTH, WORLD, GAME_WIDTH, GAME_HEIGHT } from '../config/constants.js';
import { ensureUi } from '../ui/UiLayer.js';
import { createSnowEmitter } from '../art/particles.js';

/**
 * Screen-space weather. Lives on the UiLayer scene (plain 1280x720 camera) because the world camera is zoomed
 * 4x, which would blow flakes up to 16px. Snow sits below the HUD (DEPTH.WEATHER < DEPTH.HUD).
 * cfg: {snow:boolean, tint: false|'auto'|'dusk'|'night'}
 */
export class Weather {
  constructor(scene, cfg) {
    this.destroyed = false; this.objs = [];
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
    ensureUi(scene).then((ui) => {
      if (this.destroyed) return;
      if (cfg.snow) this.objs.push(...createSnowEmitter(ui, { density: WORLD.SNOW_DENSITY, depth: DEPTH.WEATHER }));
      const t = Weather.tintFor(cfg.tint);
      if (t) {
        const r = ui.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, t.color, t.alpha).setOrigin(0).setDepth(DEPTH.WEATHER - 1).setBlendMode(Phaser.BlendModes.MULTIPLY);
        this.objs.push(r);
      }
    });
  }

  /** Optional warm/dusky multiply tint. 'auto' follows the local clock (evening = dusk, night = night). */
  static tintFor(mode) {
    if (!mode) return null;
    let m = mode;
    if (mode === 'auto') { const h = new Date().getHours(); m = h >= 21 || h < 6 ? 'night' : h >= 17 ? 'dusk' : null; }
    if (m === 'dusk') return { color: WORLD.DUSK_TINT, alpha: WORLD.DUSK_ALPHA };
    if (m === 'night') return { color: WORLD.NIGHT_TINT, alpha: WORLD.NIGHT_ALPHA };
    return null;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.objs.forEach((o) => o && o.scene && o.destroy());
    this.objs = [];
  }
}
