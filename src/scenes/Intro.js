import Phaser from 'phaser';
import {
  SCENE, EVT, GAME_WIDTH, FONT_SIZE, COLORS, DEPTH, TYPEWRITER_CPS,
  HAIR_COLORS, HOODIE_COLORS, SHOE_COLORS, INTRO_STEP,
} from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { CardSystem } from '../systems/CardSystem.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { makeText } from '../systems/UiText.js';
import { TEX } from '../art/keys.js';
import { starterScale } from '../art/starterOverrides.js';
import { makePlayerTextures } from '../art/index.js';

const BOX = { x: 80, y: 480, w: GAME_WIDTH - 160, h: 190, pad: 24 };
const SWATCH = { size: 56, gap: 16 };
const PREVIEW = { x: GAME_WIDTH / 2, y: 215 };
const PREVIEW_PX = 7; // screen pixels per sprite pixel (20x28 sprite -> 140x196)
const STARTER_SIZE = 110; // slot width; sprites are scaled to fit it
const STARTER_PX = 6;      // screen pixels per sprite pixel (24px-wide sprite -> 144px)
const STARTER_GAP = 120;
const STARTER_Y = 250;
const STARTER_NAME_DY = 135; // name sits below the (up-scaled) sprite so they never overlap
const PROF_PX = 9;           // professor sprite scale in the opening scene
const HINT_Y = 600;

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const wrap = (v, n) => (v + n) % n;

// Minimal local typewriter box. CARDS&UI's DialogueBox replaces this later.
class TypewriterBox {
  constructor(scene) {
    this.bg = scene.add.rectangle(BOX.x, BOX.y, BOX.w, BOX.h, hex(COLORS.panel), 0.95)
      .setOrigin(0).setStrokeStyle(4, hex(COLORS.panelBorder)).setDepth(DEPTH.DIALOGUE);
    this.text = makeText(scene, BOX.x + BOX.pad, BOX.y + BOX.pad, '', FONT_SIZE.large - 4, {
      origin: [0, 0], wordWrap: { width: BOX.w - BOX.pad * 2 }, depth: DEPTH.DIALOGUE + 1,
    });
    this.arrow = makeText(scene, BOX.x + BOX.w - BOX.pad, BOX.y + BOX.h - BOX.pad, 'E / Space >', FONT_SIZE.small, {
      origin: [1, 1], color: COLORS.dim, depth: DEPTH.DIALOGUE + 1,
    });
    this.lines = [];
    this.lineIndex = 0;
    this.shown = 0;
    this.accum = 0;
    this.active = false;
    this.onDone = null;
    this.setVisible(false);
  }

  start(lines, onDone) {
    this.lines = lines;
    this.lineIndex = 0;
    this.onDone = onDone;
    this.active = true;
    this.setVisible(true);
    this.beginLine();
  }

  setVisible(v) { this.bg.setVisible(v); this.text.setVisible(v); this.arrow.setVisible(v); }

  beginLine() { this.shown = 0; this.accum = 0; this.text.setText(''); this.arrow.setVisible(false); }

  get lineDone() { return this.shown >= this.lines[this.lineIndex].length; }

  update(deltaMs) {
    if (!this.active || this.lineDone) return;
    this.accum += (deltaMs / 1000) * TYPEWRITER_CPS;
    const add = Math.floor(this.accum);
    if (add > 0) {
      this.accum -= add;
      this.shown = Math.min(this.shown + add, this.lines[this.lineIndex].length);
      this.text.setText(this.lines[this.lineIndex].slice(0, this.shown));
      if (this.lineDone) this.arrow.setVisible(true);
    }
  }

  /** Advance: finish the current line, or go to the next one / finish. */
  advance() {
    if (!this.active) return;
    if (!this.lineDone) {
      this.shown = this.lines[this.lineIndex].length;
      this.text.setText(this.lines[this.lineIndex]);
      this.arrow.setVisible(true);
      return;
    }
    this.lineIndex += 1;
    if (this.lineIndex >= this.lines.length) {
      this.active = false;
      this.setVisible(false);
      if (this.onDone) this.onDone();
    } else {
      this.beginLine();
    }
  }
}

export class Intro extends Phaser.Scene {
  constructor() { super(SCENE.INTRO); }

  /** Ball count from data (config.balls, else gift count) for the {total} placeholder. */
  totalBalls() {
    const cfg = this.registry.get('config');
    return cfg && Array.isArray(cfg.balls) && cfg.balls.length ? cfg.balls.length : CardSystem.getTotal();
  }

  create() {
    this.cfg = this.registry.get('config');
    this.dialogue = this.registry.get('dialogue');
    this.input_ = new InputSystem(this);
    this.cameras.main.setBackgroundColor('#2a3a2c');
    bus.emit(EVT.music, { name: 'title' });

    this.choice = { hair: 0, hoodie: 0, shoe: 0, starter: 0, row: 0 };
    this.box = new TypewriterBox(this);
    this.layer = this.add.container(0, 0); // holds the current step's widgets
    this.step = INTRO_STEP.PROFESSOR;

    // Professor portrait: the ART professor sprite scaled up, bobbing gently.
    const prof = this.add.image(GAME_WIDTH / 2, 330, TEX.npc('professor'), 0).setOrigin(0.5, 1).setScale(PROF_PX);
    this.tweens.add({ targets: prof, y: prof.y - 6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.portrait = [prof];

    this.box.start(this.dialogue['professor.intro'].map(l => l.replace(/\{total\}/g, this.totalBalls())), () => this.enterCustomize());
  }

  clearLayer() { this.layer.removeAll(true); }

  // ---------- Step: customizer ----------
  enterCustomize() {
    this.step = INTRO_STEP.CUSTOMIZE;
    this.portrait.forEach((o) => o.setVisible(false));
    this.clearLayer();
    const L = this.layer;
    L.add(makeText(this, GAME_WIDTH / 2, 50, this.dialogue['professor.customize'][0], FONT_SIZE.large, { wordWrap: { width: GAME_WIDTH - 120 }, align: 'center' }));

    makePlayerTextures(this, this.lookOpts());
    this.preview = this.add.image(PREVIEW.x, PREVIEW.y, TEX.player, 0).setScale(PREVIEW_PX);
    L.add(this.preview);

    // Hair color is fixed (his real hair, HAIR_COLORS[0]); only the outfit is customizable.
    this.rows = [
      { label: 'Hoodie', colors: HOODIE_COLORS, key: 'hoodie', y: 420 },
      { label: 'Shoes', colors: SHOE_COLORS, key: 'shoe', y: 500 },
    ];
    this.swatches = this.rows.map((row) => {
      L.add(makeText(this, 120, row.y, row.label, FONT_SIZE.body, { origin: [0, 0.5] }));
      const total = row.colors.length * SWATCH.size + (row.colors.length - 1) * SWATCH.gap;
      const x0 = GAME_WIDTH / 2 - total / 2 + SWATCH.size / 2 + 80;
      return row.colors.map((c, i) => {
        const r = this.add.rectangle(x0 + i * (SWATCH.size + SWATCH.gap), row.y, SWATCH.size, SWATCH.size, hex(c));
        L.add(r);
        return r;
      });
    });
    L.add(makeText(this, GAME_WIDTH / 2, HINT_Y, 'Up/Down: pick row   Left/Right: change color   Enter/Space: done', FONT_SIZE.small, { color: COLORS.dim }));
    this.refreshCustomize();
  }

  lookOpts() {
    return { hairColor: HAIR_COLORS[this.choice.hair], hoodieColor: HOODIE_COLORS[this.choice.hoodie], shoeColor: SHOE_COLORS[this.choice.shoe] };
  }

  refreshCustomize() {
    this.rows.forEach((row, ri) => {
      this.swatches[ri].forEach((r, i) => {
        const selected = i === this.choice[row.key];
        const active = ri === this.choice.row;
        r.setStrokeStyle(selected ? 6 : 3, hex(selected ? (active ? COLORS.glow : COLORS.snow) : COLORS.ink));
        r.setScale(selected ? 1.15 : 1);
      });
    });
    makePlayerTextures(this, this.lookOpts());
    this.preview.setTexture(TEX.player, 0); // frame 0 = idle, facing down
  }

  // ---------- Step: starter ----------
  enterStarter() {
    this.step = INTRO_STEP.STARTER;
    this.clearLayer();
    const L = this.layer;
    const starters = this.cfg.starters.list;
    L.add(makeText(this, GAME_WIDTH / 2, 60, this.dialogue['professor.starter'][0], FONT_SIZE.large, { wordWrap: { width: GAME_WIDTH - 120 }, align: 'center' }));
    const total = starters.length * STARTER_SIZE + (starters.length - 1) * STARTER_GAP;
    const x0 = GAME_WIDTH / 2 - total / 2 + STARTER_SIZE / 2;
    this.starterBlobs = starters.map((s, i) => {
      const x = x0 + i * (STARTER_SIZE + STARTER_GAP);
      const blob = this.add.image(x, STARTER_Y, TEX.starter(s.id), 0).setScale(starterScale(this, s.id, STARTER_PX));
      const name = makeText(this, x, STARTER_Y + STARTER_NAME_DY, s.name, FONT_SIZE.body);
      L.add([blob, name]);
      return { blob, name };
    });
    L.add(makeText(this, GAME_WIDTH / 2, HINT_Y, 'Left/Right: choose   Enter/Space: pick this partner', FONT_SIZE.small, { color: COLORS.dim }));
    this.refreshStarter();
  }

  refreshStarter() {
    this.starterBlobs.forEach(({ blob, name }, i) => {
      const sel = i === this.choice.starter;
      blob.setScale(starterScale(this, this.cfg.starters.list[i].id, sel ? STARTER_PX + 1 : STARTER_PX)).setAlpha(sel ? 1 : 0.7);
      name.setColor(sel ? COLORS.glow : COLORS.snow);
    });
  }

  finish() {
    const starter = this.cfg.starters.list[this.choice.starter];
    SaveSystem.update((s) => {
      s.player.hairColor = HAIR_COLORS[this.choice.hair];
      s.player.hoodieColor = HOODIE_COLORS[this.choice.hoodie];
      s.player.shoeColor = SHOE_COLORS[this.choice.shoe];
      s.player.starter = starter.id;
      s.intro.done = true;
    });
    this.input_.lock();
    bus.emit(EVT.sceneGo, { key: SCENE.WORLD });
  }

  update(_t, delta) {
    const inp = this.input_;
    // Each action is polled exactly once per frame (justPressed is edge-triggered).
    const confirm = inp.justPressed('confirm');
    const dir = (inp.justPressed('right') ? 1 : 0) - (inp.justPressed('left') ? 1 : 0);
    const vDir = (inp.justPressed('down') ? 1 : 0) - (inp.justPressed('up') ? 1 : 0);
    const vert = vDir !== 0;

    if (this.step === INTRO_STEP.PROFESSOR) {
      this.box.update(delta);
      if (confirm) { bus.emit(EVT.sfx, { name: 'uiClick' }); this.box.advance(); }
    } else if (this.step === INTRO_STEP.CUSTOMIZE) {
      if (vert) this.choice.row = wrap(this.choice.row + vDir, this.rows.length);
      if (dir) {
        const row = this.rows[this.choice.row];
        this.choice[row.key] = wrap(this.choice[row.key] + dir, row.colors.length);
      }
      if (vert || dir) { bus.emit(EVT.sfx, { name: 'uiMove' }); this.refreshCustomize(); }
      if (confirm) { bus.emit(EVT.sfx, { name: 'uiClick' }); this.enterStarter(); }
    } else if (this.step === INTRO_STEP.STARTER) {
      if (dir) {
        this.choice.starter = wrap(this.choice.starter + dir, this.cfg.starters.list.length);
        bus.emit(EVT.sfx, { name: 'uiMove' });
        this.refreshStarter();
      }
      if (confirm) { bus.emit(EVT.sfx, { name: 'confirm' }); this.step = 'done'; this.finish(); }
    }
  }
}
