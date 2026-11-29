import Phaser from 'phaser';
import { SCENE, EVT, GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_FAMILY, FONT_SIZE, DEPTH, CREDITS_UI } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { InputSystem } from '../systems/InputSystem.js';
import { createSnowEmitter } from '../art/particles.js';

const HEADING_RE = /^(Made with love by|A 21st birthday adventure for|Happy birthday\.|Thanks for playing!)$/;

/** Simple scrolling credits. Lines live in dialogue.json ("credits.lines"; {author} and {player} are filled in). */
export class Credits extends Phaser.Scene {
  constructor() { super(SCENE.CREDITS); }

  create() {
    this.inp = new InputSystem(this);
    const KC = Phaser.Input.Keyboard.KeyCodes; this.k = {};
    for (const n of ['ESC', 'BACKSPACE', 'ENTER', 'SPACE', 'DOWN', 'T']) this.k[n] = this.input.keyboard.addKey(KC[n], false);
    const cfg = this.registry.get('config'); const dlg = this.registry.get('dialogue') || {};
    const author = (cfg.meta && cfg.meta.authorName) || '';
    const player = (cfg.meta && cfg.meta.playerName) || '';
    const lines = (dlg['credits.lines'] || ['Made with love by', '{author}']).map((l) => String(l).replace(/\{author\}/g, author).replace(/\{player\}/g, player));

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x14101a, 1).setOrigin(0).setDepth(DEPTH.GROUND);
    createSnowEmitter(this, {});
    bus.emit(EVT.music, { name: 'title' });

    this.block = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT + 20).setDepth(DEPTH.HUD);
    let y = 0;
    lines.forEach((l) => {
      const heading = HEADING_RE.test(l); const name = !heading && l && (l === author || l === player);
      const t = this.add.text(0, y, l, {
        fontFamily: FONT_FAMILY, fontSize: `${name ? FONT_SIZE.title * 0.75 : heading ? FONT_SIZE.body : FONT_SIZE.large - 4}px`,
        fontStyle: name ? 'bold' : 'normal', color: name ? COLORS.glow : heading ? COLORS.dim : COLORS.snow, align: 'center',
      }).setOrigin(0.5, 0);
      this.block.add(t);
      y += (l ? t.height : 0) + CREDITS_UI.LINE_GAP * (l ? 0.7 : 0.6);
    });
    this.endY = GAME_HEIGHT / 2 - y / 2; // the block rests centred once it has scrolled in
    this.hint = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 16, 'T: back to town     Esc: title     Hold Enter: faster', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(0.5, 1).setDepth(DEPTH.HUD);
    this.openedAt = this.time.now;
  }

  update(_t, dt) {
    if (!this.k) return;
    const JD = Phaser.Input.Keyboard.JustDown; const k = this.k;
    const esc = JD(k.ESC) || JD(k.BACKSPACE);
    // Read Enter/Space presses every frame so a press made while fast-forwarding is used up then,
    // and only a fresh press after the credits finish counts as 'back to town'.
    const enterTap = JD(k.ENTER) || JD(k.SPACE);
    const town = JD(k.T) || (this.finished && enterTap);
    if (this.time.now - this.openedAt > 300) {
      if (esc) { bus.emit(EVT.sceneGo, { key: SCENE.TITLE }); return; }
      // Back to the village (after the trade that's the party, where he left off).
      if (town) { bus.emit(EVT.sceneGo, { key: SCENE.WORLD }); return; }
    }
    const fast = k.ENTER.isDown || k.SPACE.isDown || k.DOWN.isDown;
    const speed = CREDITS_UI.SCROLL_PX_PER_SEC * (fast ? CREDITS_UI.FAST_FORWARD : 1);
    this.block.y = Math.max(this.endY, this.block.y - speed * dt / 1000);
    if (!this.finished && this.block.y <= this.endY) this.finish();
  }

  /** Credits have scrolled in: offer the way back to town. */
  finish() {
    this.finished = true;
    this.hint.setText('Enter: back to town     Esc: title').setColor(COLORS.glow);
    this.tweens.add({ targets: this.hint, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });
  }
}
