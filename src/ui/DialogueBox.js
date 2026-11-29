import Phaser from 'phaser';
import { UI, DEPTH, COLORS, FONT_FAMILY, FONT_SIZE, TYPEWRITER_CPS } from '../config/constants.js';
import { sfx } from './UiLayer.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;

/**
 * Bottom dialogue panel living on the UiLayer scene. It is a modal: UiLayer feeds it input.
 * Typewriter text; confirm/interact (E/Space/Enter) or click finishes the line, then advances.
 */
export class DialogueBox {
  constructor(ui, { speaker = '', lines = [], portrait = null, onDone }) {
    this.ui = ui; this.lines = lines.length ? lines : ['...']; this.onDone = onDone;
    this.index = 0; this.shown = 0; this.accum = 0; this.closed = false;
    const B = UI.DIALOGUE; const D = DEPTH.DIALOGUE;
    const hasP = portrait && ui.textures.exists(portrait);
    const textX = B.x + B.pad + (hasP ? B.portrait + B.pad : 0);

    this.root = ui.add.container(0, 0).setDepth(D);
    this.bg = ui.add.rectangle(B.x, B.y, B.w, B.h, hex(COLORS.panel), 0.96).setOrigin(0).setStrokeStyle(4, hex(COLORS.panelBorder)).setInteractive();
    this.bg.on('pointerdown', () => this.advance());
    this.root.add(this.bg);
    if (hasP) {
      const im = ui.add.image(B.x + B.pad + B.portrait / 2, B.y + B.h / 2, portrait);
      im.setScale(Math.min(B.portrait / im.width, (B.h - 20) / im.height));
      this.root.add(im);
    }
    if (speaker) {
      const w = Math.max(160, speaker.length * 14 + 40);
      this.root.add(ui.add.rectangle(B.x + 24, B.y - 20, w, 40, hex(COLORS.glow)).setOrigin(0).setStrokeStyle(3, hex(COLORS.ink)));
      this.root.add(ui.add.text(B.x + 24 + w / 2, B.y, speaker, { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.ink }).setOrigin(0.5));
    }
    this.text = ui.add.text(textX, B.y + B.pad, '', {
      fontFamily: FONT_FAMILY, fontSize: `${FONT_SIZE.large - 4}px`, color: COLORS.snow,
      wordWrap: { width: B.x + B.w - B.pad - textX, useAdvancedWrap: true }, lineSpacing: 6,
    });
    this.arrow = ui.add.text(B.x + B.w - B.pad, B.y + B.h - 14, 'E / Space  ▼', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(1, 1).setVisible(false);
    this.root.add([this.text, this.arrow]);
    this.bounce = ui.tweens.add({ targets: this.arrow, y: this.arrow.y - 5, yoyo: true, repeat: -1, duration: 450 });
    this.beginLine();
  }

  get line() { return this.cur; }
  get lineDone() { return this.shown >= this.line.length; }
  beginLine() {
    // Pre-wrap the full line (measured by the Text object itself) so typing never re-flows words onto the next row.
    this.text.setText(this.lines[this.index]);
    this.cur = this.text.getWrappedText().join('\n');
    this.shown = 0; this.accum = 0; this.text.setText(''); this.arrow.setVisible(false); this.blipCount = 0;
  }

  update(inp, dt) {
    if (this.closed) return;
    if (!this.lineDone) {
      this.accum += (dt / 1000) * TYPEWRITER_CPS;
      const add = Math.floor(this.accum);
      if (add > 0) {
        this.accum -= add;
        const prev = this.shown;
        this.shown = Math.min(this.shown + add, this.line.length);
        this.text.setText(this.line.slice(0, this.shown));
        for (let i = prev; i < this.shown; i++) {
          if (this.line[i] !== ' ' && ++this.blipCount % UI.BLIP_EVERY === 0) { sfx('blip'); break; } // at most one per frame
        }
        if (this.lineDone) this.arrow.setVisible(true);
      }
    }
    if (inp.justPressed('interact') || inp.justPressed('confirm')) this.advance();
  }

  advance() {
    if (this.closed) return;
    if (!this.lineDone) {
      this.shown = this.line.length; this.text.setText(this.line); this.arrow.setVisible(true); return;
    }
    this.index += 1;
    if (this.index >= this.lines.length) this.close(); else { sfx('uiClick'); this.beginLine(); }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.bounce.remove();
    this.root.destroy();
    this.ui.removeModal(this);
    if (this.onDone) this.onDone();
  }
  onUiShutdown() { this.close(); }
}
