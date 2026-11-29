import Phaser from 'phaser';
import config from '../data/config.json';
import gifts from '../data/gifts.json';
import dialogue from '../data/dialogue.json';
import { SCENE, GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_SIZE, SNOW } from '../config/constants.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { makeText } from '../systems/UiText.js';
import { loadGiftPhotos } from '../ui/giftPhotos.js';

// Optional modules owned by other agents. import.meta.glob resolves to {} when the file
// does not exist yet, so Boot works before ART / TRADE have delivered.
const artModules = import.meta.glob('../art/index.js');
const validatorModules = import.meta.glob('./../systems/GiftValidator.js');

export class Boot extends Phaser.Scene {
  constructor() { super(SCENE.BOOT); }

  async create() {
    // Data goes in the global registry: this.registry.get('config' | 'gifts' | 'dialogue').
    this.registry.set('config', config);
    this.registry.set('gifts', gifts);
    this.registry.set('dialogue', dialogue);

    SaveSystem.load();
    this.makeSnowTexture();

    try {
      // Validation first so a bad gifts.json fails fast with a readable message.
      const vLoader = Object.values(validatorModules)[0];
      if (vLoader) {
        const mod = await vLoader();
        const validate = mod.validateGifts || mod.validate || mod.default;
        if (typeof validate === 'function') validate(gifts, config);
      }
      const aLoader = Object.values(artModules)[0];
      if (aLoader) {
        const mod = await aLoader();
        if (typeof mod.generateAllTextures === 'function') await mod.generateAllTextures(this);
        const { applyStarterOverrides } = await import('../art/starterOverrides.js');
        await applyStarterOverrides(this);
      }
      await loadGiftPhotos(this, gifts);
    } catch (err) {
      console.error('[Boot]', err);
      this.scene.start(SCENE.ERROR, { message: String(err && err.message ? err.message : err) });
      return;
    }
    this.scene.start(SCENE.TITLE);
  }

  // Small white square used by the snow emitter (no external assets).
  makeSnowTexture() {
    if (this.textures.exists(SNOW.textureKey)) return;
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0xffffff, 1).fillRect(0, 0, 4, 4);
    g.generateTexture(SNOW.textureKey, 4, 4);
    g.destroy();
  }
}

// Red on-screen error listing the data/validation problem.
export class DataError extends Phaser.Scene {
  constructor() { super(SCENE.ERROR); }

  create(data) {
    this.cameras.main.setBackgroundColor(COLORS.errorBg);
    makeText(this, GAME_WIDTH / 2, 70, 'DATA ERROR', FONT_SIZE.large, { color: COLORS.error });
    makeText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, (data && data.message) || 'Unknown error', FONT_SIZE.body, {
      color: COLORS.snow,
      align: 'left',
      wordWrap: { width: GAME_WIDTH - 160 },
    });
    makeText(this, GAME_WIDTH / 2, GAME_HEIGHT - 50, 'Fix the data files and reload the page.', FONT_SIZE.small, { color: COLORS.dim });
  }
}
