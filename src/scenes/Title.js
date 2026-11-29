import Phaser from 'phaser';
import { SCENE, EVT, GAME_WIDTH, GAME_HEIGHT, FONT_SIZE, COLORS, SNOW, DEPTH } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { makeText } from '../systems/UiText.js';
import { TEX, BALL, ANIM, STARTER_IDS } from '../art/keys.js';
import { createSparkleBurst, createConfetti } from '../art/particles.js';
import { starterScale } from '../art/starterOverrides.js';

const PULSE_MS = 700;
const TITLE_BALL_PX = 5; // 16px ball frame -> 80px on screen
const BALL_Y = 128, TITLE_Y = 218, SUBTITLE_Y = 288, MENU_Y = 388, HINT_Y = 500;
const PARTY_PX = 3;               // party row: art pixels -> screen pixels
const PARTY_FLOOR = GAME_HEIGHT - 34;
const CONFETTI = [0xd9534f, 0xf2c14e, 0x4a90d9, 0x4a9a4e, 0xe8749a, 0xffffff, 0x7d5ba6];
const D = { BG: 0, GLOW: 1, BUNTING: 6, BALLOONS: 5, PARTY: 50, CONFETTI: 310 };

export class Title extends Phaser.Scene {
  constructor() { super(SCENE.TITLE); }

  create() {
    const { meta } = this.registry.get('config');
    this.input_ = new InputSystem(this);
    this.cameras.main.setBackgroundColor('#1c2a44');

    this.createBackdrop();
    this.createSnow();
    this.createBunting();
    this.createBalloons();
    this.createParty();
    bus.emit(EVT.music, { name: 'title' }); // waits for the first key press before it can sound

    this.createTitle(meta);
    this.subtitle = makeText(this, GAME_WIDTH / 2, SUBTITLE_Y, meta.subtitle, FONT_SIZE.large, { color: '#ffc2d8', depth: DEPTH.HUD }).setAlpha(0);
    this.popBall();

    // Menu: Continue exists only when a finished-intro save is on disk.
    const save = SaveSystem.get();
    const canContinue = SaveSystem.hasSave() && save.intro.done;
    this.options = canContinue ? ['Continue', 'New Game'] : ['Press Enter / Space to start'];
    this.index = 0;
    this.confirmErase = false;
    this.optionTexts = this.options.map((label, i) =>
      makeText(this, GAME_WIDTH / 2, MENU_Y + i * 52, label, FONT_SIZE.large, { depth: DEPTH.HUD }));
    this.hint = makeText(this, GAME_WIDTH / 2, HINT_Y, canContinue ? 'Up/Down: choose   Enter/Space: select' : '', FONT_SIZE.small, { color: COLORS.dim });

    this.muteText = makeText(this, GAME_WIDTH - 24, GAME_HEIGHT - 24, '', FONT_SIZE.small, { origin: [1, 1], color: COLORS.dim, depth: DEPTH.HUD });
    this.refreshMute();
    makeText(this, 24, GAME_HEIGHT - 24, meta.authorName ? `by ${meta.authorName}` : '', FONT_SIZE.small, { origin: [0, 1], color: COLORS.dim, depth: DEPTH.HUD });

    this.refreshMenu();
    // Gentle pulse on the selected option.
    this.tweens.add({ targets: this.optionTexts, alpha: { from: 1, to: 0.6 }, duration: PULSE_MS, yoyo: true, repeat: -1 });
  }

  // Warm party night: plum sky fading into the village navy, with slow coloured party lights.
  createBackdrop() {
    const g = this.add.graphics().setDepth(D.BG);
    g.fillGradientStyle(0x3a1f4a, 0x3a1f4a, 0x1c2a44, 0x1c2a44, 1).fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    [[220, 260, 0xe8749a], [1060, 230, 0x4a90d9], [640, 600, 0xf2c14e], [140, 620, 0x7d5ba6], [1150, 610, 0xe8749a]].forEach(([x, y, c], i) => {
      const l = this.add.image(x, y, TEX.glow).setScale(14).setTint(c).setAlpha(0.1).setBlendMode(Phaser.BlendModes.ADD).setDepth(D.GLOW);
      this.tweens.add({ targets: l, alpha: 0.2, duration: 1800 + i * 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: i * 400 });
    });
  }

  // Three swags of party flags hanging from pegs along the top edge, each flag tilted to the rope.
  createBunting() {
    const S = 3, step = 13 * S, pegs = [-30, GAME_WIDTH / 3, (GAME_WIDTH * 2) / 3, GAME_WIDTH + 30];
    for (let k = 0; k < 3; k++) {
      const x0 = pegs[k], x1 = pegs[k + 1], top = -6, sag = 46, n = Math.round((x1 - x0) / step);
      for (let i = 1; i < n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, y = top + sag * 4 * t * (1 - t);
        const slope = (sag * 4 * (1 - 2 * t)) / (x1 - x0);
        this.add.sprite(x, y, TEX.lights, 0).setOrigin(0.5, 0).setScale(S).setRotation(Math.atan(slope)).setDepth(D.BUNTING)
          .play({ key: ANIM.lights, startFrame: (i + k) % 2 });
      }
    }
  }

  createBalloons() {
    [[96, 470, 5, 0], [196, 430, 3.5, 1], [GAME_WIDTH - 96, 470, 5, 1], [GAME_WIDTH - 196, 430, 3.5, 0]].forEach(([x, y, sc, f], i) => {
      const b = this.add.sprite(x, y, TEX.balloons, 0).setOrigin(0.5, 1).setScale(sc).setDepth(D.BALLOONS - (sc < 4 ? 1 : 0))
        .play({ key: ANIM.balloons, startFrame: f });
      if (sc < 4) b.setAlpha(0.85);
      this.tweens.add({ targets: b, y: y - 12, angle: i % 2 ? 3 : -3, duration: 1500 + i * 230, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    });
  }

  // The cake with its candles lit, the three partners gathered round, and a ball waiting to be found.
  createParty() {
    const cx = GAME_WIDTH / 2;
    const glow = this.add.image(cx, PARTY_FLOOR - 120, TEX.glow).setScale(5).setTint(0xffc46a).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD).setDepth(D.PARTY - 1);
    this.tweens.add({ targets: glow, alpha: 0.5, scale: 5.5, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.sprite(cx, PARTY_FLOOR, TEX.cake, 0).setOrigin(0.5, 1).setScale(PARTY_PX + 0.5).setDepth(D.PARTY).play(ANIM.cake);
    this.add.image(cx + 225, PARTY_FLOOR, TEX.ball, BALL.idle).setOrigin(0.5, 1).setScale(PARTY_PX).setDepth(D.PARTY); // one more to find
    const spots = { leafling: cx - 230, embertail: cx - 120, dewdrop: cx + 125 };
    this.partners = STARTER_IDS.filter((id) => this.textures.exists(TEX.starter(id))).map((id) => {
      const s = this.add.sprite(spots[id] ?? cx, PARTY_FLOOR, TEX.starter(id), 0).setOrigin(0.5, 1).setScale(starterScale(this, id, PARTY_PX)).setDepth(D.PARTY);
      if (this.anims.exists(ANIM.starterIdle(id))) s.play(ANIM.starterIdle(id));
      return s;
    }).sort((a, b) => a.x - b.x);
    this.time.addEvent({ delay: 2600, loop: true, startAt: 1400, callback: () => this.hopPartners() });
  }

  hopPartners(height = 16) {
    (this.partners || []).forEach((s, i) => this.tweens.add({ targets: s, y: PARTY_FLOOR - height, duration: 170, yoyo: true, ease: 'Quad.easeOut', delay: i * 130 }));
  }

  // Title set letter by letter so each can pop in and ride a gentle wave.
  createTitle(meta) {
    const style = { color: COLORS.glow, stroke: COLORS.ink, strokeThickness: 8, depth: DEPTH.HUD };
    const probe = makeText(this, 0, 0, meta.gameTitle, FONT_SIZE.title, style);
    const w = probe.width, cw = (w - 8) / Math.max(1, meta.gameTitle.length);
    probe.destroy();
    this.titleLetters = [...meta.gameTitle].map((ch, i) => {
      const x = GAME_WIDTH / 2 - w / 2 + 4 + cw * (i + 0.5);
      return makeText(this, x, TITLE_Y, ch, FONT_SIZE.title, style).setScale(0).setAlpha(0);
    });
  }

  revealTitle() {
    this.titleLetters.forEach((t, i) => {
      this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 420, ease: 'Back.easeOut', delay: i * 45,
        onComplete: () => this.tweens.add({ targets: t, y: TITLE_Y - 7, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: (i * 90) % 1400 }) });
    });
    this.tweens.add({ targets: this.subtitle, alpha: 1, duration: 500, delay: this.titleLetters.length * 45 + 200, ease: 'Cubic.easeOut' });
  }

  // Opening moment: the ball shakes, pops in a burst of sparkles and confetti, and out bounces the title.
  popBall() {
    const ball = this.add.sprite(GAME_WIDTH / 2, BALL_Y, TEX.ball, BALL.idle).setScale(TITLE_BALL_PX).setDepth(DEPTH.HUD);
    const settle = () => {
      ball.setFrame(BALL.idle).setScale(0);
      this.tweens.add({ targets: ball, scale: TITLE_BALL_PX, duration: 380, ease: 'Back.easeOut', delay: 700,
        onComplete: () => this.tweens.add({ targets: ball, y: BALL_Y - 10, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }) });
    };
    if (!this.anims.exists(ANIM.ballShake) || !this.anims.exists(ANIM.ballOpen)) { this.revealTitle(); return; }
    this.time.delayedCall(450, () => {
      ball.play(ANIM.ballShake);
      ball.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        ball.play(ANIM.ballOpen);
        ball.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
          createSparkleBurst(this, ball.x, ball.y - 30, 3, DEPTH.HUD + 1);
          createConfetti(this, { quantity: 4, duration: 1400, depth: D.CONFETTI });
          this.hopPartners(28);
          this.revealTitle();
          settle();
        });
      });
    });
    // Afterwards a light, steady drift of confetti among the snow.
    this.time.delayedCall(2600, () => this.add.particles(0, -10, TEX.confetti, {
      x: { min: 0, max: GAME_WIDTH }, lifespan: 9000, speedY: { min: 40, max: 80 }, speedX: { min: -20, max: 20 },
      rotate: { start: 0, end: 360 }, scaleX: { min: 0.6, max: 1.4 }, scaleY: { min: 0.8, max: 1.6 }, tint: CONFETTI, frequency: 260, quantity: 1,
    }).setDepth(D.CONFETTI));
  }

  createSnow() {
    this.add.particles(0, 0, SNOW.textureKey, {
      x: { min: 0, max: GAME_WIDTH },
      y: -10,
      lifespan: ((GAME_HEIGHT + 20) / SNOW.minSpeed) * 1000,
      speedY: { min: SNOW.minSpeed, max: SNOW.maxSpeed },
      speedX: { min: -SNOW.drift, max: SNOW.drift },
      scale: { min: 0.5, max: 1.5 },
      alpha: { min: 0.5, max: 1 },
      frequency: 1000 / (SNOW.count / 4), // roughly SNOW.count flakes alive at once
      quantity: 1,
    }).setDepth(DEPTH.WEATHER);
  }

  refreshMute() {
    const muted = SaveSystem.get().settings.muted;
    this.muteText.setText(`M: sound ${muted ? 'off' : 'on'}`);
  }

  refreshMenu() {
    this.optionTexts.forEach((t, i) => {
      const label = this.options[i];
      const selected = this.options.length === 1 || i === this.index;
      t.setText(selected && this.options.length > 1 ? `> ${label} <` : label);
      t.setColor(selected ? COLORS.glow : COLORS.snow);
    });
  }

  update() {
    const inp = this.input_;
    if (inp.justPressed('mute')) {
      SaveSystem.update((s) => { s.settings.muted = !s.settings.muted; });
      bus.emit(EVT.mute, { muted: SaveSystem.get().settings.muted });
      this.refreshMute();
    }
    if (this.options.length > 1) {
      if (inp.justPressed('up') || inp.justPressed('down')) {
        this.index = 1 - this.index;
        bus.emit(EVT.sfx, { name: 'uiMove' });
        this.confirmErase = false;
        this.hint.setText('Up/Down: choose   Enter/Space: select').setColor(COLORS.dim);
        this.refreshMenu();
      }
    }
    if (inp.justPressed('confirm')) this.select();
  }

  select() {
    bus.emit(EVT.sfx, { name: 'confirm' });
    this.hopPartners(28);
    const save = SaveSystem.get();
    const choice = this.options.length > 1 ? this.options[this.index] : 'Start';
    if (choice === 'Continue') {
      // After the trade the town is the party epilogue (D29); his picks stay one door away at the Trading Post.
      bus.emit(EVT.sceneGo, { key: SCENE.WORLD });
      return;
    }
    if (choice === 'New Game' && !this.confirmErase) {
      // Two-step so a stray key press cannot wipe progress.
      this.confirmErase = true;
      this.hint.setText('This erases your save. Press Enter / Space again to confirm.');
      this.hint.setColor(COLORS.error);
      return;
    }
    if (choice === 'New Game') SaveSystem.reset();
    bus.emit(EVT.sceneGo, { key: SCENE.INTRO });
  }
}
