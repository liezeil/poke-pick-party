// DEV ONLY: preview harness for the CARDS&UI pieces. Enabled with ?uidemo=1 (see the guarded import in main.js).
// Keys: 1 reveal common, 2 reveal rare, 3 reveal ultra, 4 reveal secret, D dialogue, P pause menu, B binder, G grant all, X clear collection.
import Phaser from 'phaser';
import { GAME_WIDTH, COLORS, FONT_FAMILY } from '../config/constants.js';
import { InputSystem } from '../systems/InputSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { CardView } from './CardView.js';
import { Hud } from './Hud.js';
import { playCardReveal } from './CardReveal.js';
import { DialogueSystem } from '../systems/DialogueSystem.js';
import { openPauseMenu } from './Menu.js';
import { openBinder } from '../scenes/Binder.js';

const SHOW = ['tennis-crewneck', 'orient-bambino-v2', 'ski-setup', 'sony-rx100'];
const REVEAL_IDS = ['on-court-tank', 'babolat-pure-drive', 'meta-quest-3s', 'ps5'];

class UiDemo extends Phaser.Scene {
  constructor() { super('UiDemo'); }
  create() {
    this.inp = new InputSystem(this);
    this.cameras.main.setBackgroundColor('#2a3a2c');
    this.hud = new Hud(this);
    const gap = 300;
    SHOW.forEach((id, i) => {
      const cv = new CardView(this, CardSystem.getGift(id), { x: GAME_WIDTH / 2 + (i - 1.5) * gap, y: 340, scale: 0.9 });
      this.add.existing(cv);
    });
    this.add.text(GAME_WIDTH / 2, 640, '1-4 reveal  D dialogue  P pause  B binder  G grant all  X clear', { fontFamily: FONT_FAMILY, fontSize: '20px', color: COLORS.snow }).setOrigin(0.5);
    const kb = this.input.keyboard;
    const on = (k, fn) => kb.on(`keydown-${k}`, fn);
    REVEAL_IDS.forEach((id, i) => on(['ONE', 'TWO', 'THREE', 'FOUR'][i], () => playCardReveal(this, CardSystem.getGift(id))));
    on('D', () => DialogueSystem.say(this, 'Prof. Pine', ['Ah, Christian! You have arrived just in time!', 'Each ball holds a trading card. Each card is a gift idea. You get to pick the ones you want, so explore everywhere and find them all!']));
    on('P', () => openPauseMenu(this));
    on('B', () => openBinder(this));
    on('G', () => { CardSystem.getAllGifts().forEach((g) => CardSystem.collect(g.id)); });
    on('X', () => SaveSystem.update((s) => { s.collected = []; s.openedBalls = []; }));
    window.__ui = { scene: this, reveal: (id) => playCardReveal(this, CardSystem.getGift(id)), CardSystem, SaveSystem };
  }
}

export function installUiDemo(game) {
  game.scene.add('UiDemo', UiDemo, false);
  // Wait for Boot to finish (Title becomes active), then jump to the demo.
  const t = setInterval(() => {
    if (game.scene.isActive('Title')) {
      clearInterval(t);
      game.scene.stop('Title');
      game.scene.start('UiDemo');
    }
  }, 100);
}
