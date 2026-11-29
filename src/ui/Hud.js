import Phaser from 'phaser';
import { EVT, GAME_WIDTH, DEPTH, COLORS, FONT_FAMILY, UI } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { ensureUi, sfx } from './UiLayer.js';
import { openPauseMenu } from './Menu.js';
import { openBinder } from '../scenes/Binder.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;

/**
 * Screen-fixed HUD for `scene` (World / Interior). Drawn on the UiLayer scene so the world camera zoom never
 * affects it. Shows balls found x/total + a binder icon with its 'B' hint, and offers toast(msg).
 * Also listens for EVT.openPause / EVT.openBinder and opens the matching overlay for `scene`.
 * Cleans itself up when `scene` shuts down (or call hud.destroy()).
 */
export class Hud {
  constructor(scene) {
    this.scene = scene; this.destroyed = false; this.objs = []; this.queue = [];
    this.ready = ensureUi(scene).then((ui) => { if (!this.destroyed) this.build(ui); return this; });

    this.onSave = () => this.refresh();
    this.onPause = () => { if (this.scene.sys && this.scene.sys.isActive()) openPauseMenu(this.scene); };
    this.onBinder = () => { if (this.scene.sys && this.scene.sys.isActive()) openBinder(this.scene); };
    bus.on(EVT.saveChanged, this.onSave);
    bus.on(EVT.openPause, this.onPause);
    bus.on(EVT.openBinder, this.onBinder);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
  }

  /** Total balls: config.balls length when present, else the gift count. */
  get total() {
    const cfg = this.scene.registry && this.scene.registry.get('config');
    return cfg && Array.isArray(cfg.balls) && cfg.balls.length ? cfg.balls.length : CardSystem.getTotal();
  }

  build(ui) {
    this.ui = ui; const D = DEPTH.HUD;
    this.panel = ui.add.container(16, 16).setDepth(D);
    const bg = this.ballBg = ui.add.rectangle(0, 0, 190, 44, hex(COLORS.panel), 0.85).setOrigin(0).setStrokeStyle(3, hex(COLORS.panelBorder));
    // Little poke-ball icon
    const ball = ui.add.graphics();
    ball.fillStyle(0xe0463c, 1).slice(24, 22, 13, Math.PI, Math.PI * 2, false).fillPath();
    ball.fillStyle(0xf4f1ea, 1).slice(24, 22, 13, 0, Math.PI, false).fillPath();
    ball.lineStyle(2, 0x2b1f2e, 1).strokeCircle(24, 22, 13).lineBetween(11, 22, 37, 22);
    ball.fillStyle(0xf4f1ea, 1).fillCircle(24, 22, 4).lineStyle(2, 0x2b1f2e, 1).strokeCircle(24, 22, 4);
    this.ballText = ui.add.text(48, 22, '', { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.snow }).setOrigin(0, 0.5);
    this.panel.add([bg, ball, this.ballText]);

    // Binder button (top-right): card icon + 'B' hint. Clickable.
    this.binder = ui.add.container(GAME_WIDTH - 16 - 150, 16).setDepth(D).setSize(150, 44);
    const bb = ui.add.rectangle(0, 0, 150, 44, hex(COLORS.panel), 0.85).setOrigin(0).setStrokeStyle(3, hex(COLORS.panelBorder));
    const card = ui.add.graphics();
    card.fillStyle(0x3b2a6a, 1).fillRoundedRect(14, 8, 22, 28, 4).lineStyle(2, 0xe0c070, 1).strokeRoundedRect(14, 8, 22, 28, 4);
    const q = ui.add.text(25, 22, '?', { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'bold', color: '#ffd479' }).setOrigin(0.5);
    const hint = ui.add.text(46, 22, 'Binder', { fontFamily: FONT_FAMILY, fontSize: '18px', color: COLORS.snow }).setOrigin(0, 0.5);
    const key = ui.add.rectangle(128, 22, 26, 26, hex(COLORS.glow)).setStrokeStyle(2, hex(COLORS.ink));
    const keyT = ui.add.text(128, 22, 'B', { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: COLORS.ink }).setOrigin(0.5);
    this.binder.add([bb, card, q, hint, key, keyT]);
    this.binder.setInteractive({ useHandCursor: true }).on('pointerdown', () => { sfx('uiClick'); bus.emit(EVT.openBinder); });
    // Container hit area is centered on its origin; shift via displayOrigin default (size/2) is handled by Phaser.

    this.objs.push(this.panel, this.binder);
    this.refresh();
    this.queue.splice(0).forEach((m) => this.toast(m));
  }

  refresh() {
    if (!this.ballText || this.destroyed) return;
    // Count only ids present in config so a save from an older ball list can't inflate the counter.
    const cfg = this.scene.registry && this.scene.registry.get('config');
    const opened = SaveSystem.get().openedBalls;
    const ids = cfg && Array.isArray(cfg.balls) && cfg.balls.length ? new Set(cfg.balls.map((b) => b.id)) : null;
    const found = ids ? opened.filter((id) => ids.has(id)).length : opened.length;
    this.ballText.setText(`Balls ${found}/${this.total}`);
    // Size the panel to its text so 'Balls 18/18' never overflows (min width keeps it from shrinking/jumping).
    this.ballBg.width = Math.max(190, this.ballText.x + this.ballText.width + 18);
    this.ballBg.setSize(this.ballBg.width, 44);
  }

  /** Small transient message, e.g. hud.toast('Binder updated!'). */
  toast(msg) {
    if (!this.ui) { this.queue.push(msg); return; }
    const ui = this.ui;
    // Replace any toast still on screen so quick successive toasts (zone names) never overlap.
    if (this.toastObj) { ui.tweens.killTweensOf(this.toastObj); this.toastObj.destroy(); this.toastObj = null; }
    const t = this.toastObj = ui.add.text(GAME_WIDTH / 2, 70, msg, {
      fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.ink, backgroundColor: COLORS.glow, padding: { x: 18, y: 8 },
    }).setOrigin(0.5).setDepth(DEPTH.HUD + 1).setAlpha(0);
    this.objs.push(t);
    ui.tweens.add({
      targets: t, alpha: 1, y: 80, duration: 200,
      onComplete: () => ui.tweens.add({ targets: t, alpha: 0, delay: UI.TOAST_MS, duration: 300, onComplete: () => { t.destroy(); if (this.toastObj === t) this.toastObj = null; } }),
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    bus.off(EVT.saveChanged, this.onSave); bus.off(EVT.openPause, this.onPause); bus.off(EVT.openBinder, this.onBinder);
    this.objs.forEach((o) => o.scene && o.destroy());
    this.objs = [];
  }
}
