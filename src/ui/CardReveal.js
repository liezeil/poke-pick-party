import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, DEPTH, REVEAL, COLORS, FONT_FAMILY, TIER_LIST, TIER_PANEL } from '../config/constants.js';
import { CardSystem } from '../systems/CardSystem.js';
import { TierSystem } from '../systems/TierSystem.js';
import { CardView, ensureSpark } from './CardView.js';
import { ensureUi, lockCaller, sfx } from './UiLayer.js';
import { sfxForRarity } from '../systems/AudioSystem.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const CX = GAME_WIDTH / 2;
const CARD_Y = 300;

class Reveal {
  constructor(ui, gift, release, resolve, present = null) {
    this.ui = ui; this.gift = gift; this.release = release; this.resolve = resolve;
    this.present = present; // party presents: {index, total, from}: no tier ranking, a "From ..." tag instead of New!
    this.ready = false; this.done = false; this.objs = [];
    this.tier = CardSystem.rarityTier(gift.rarity);
    this.isNew = !CardSystem.isCollected(gift.id);
    ui.pushModal(this);
    this.run();
  }

  add(o) { this.objs.push(o); return o; }

  async run() {
    const ui = this.ui; const g = this.gift; const tier = this.tier;
    const D = DEPTH.OVERLAY;
    const col = hex(CardSystem.rarityInfo(g.rarity).border);
    this.shade = this.add(ui.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0).setOrigin(0).setDepth(D).setInteractive());
    this.shade.on('pointerdown', () => this.dismiss());
    ui.tweens.add({ targets: this.shade, fillAlpha: 0.8, duration: 300 });

    // Rotating rays behind the card for the shiny tiers.
    if (tier >= 2) {
      const rays = this.add(ui.add.graphics({ x: CX, y: CARD_Y }).setDepth(D + 1).setAlpha(0));
      rays.fillStyle(col, 0.22);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2; const w = 0.12;
        rays.fillTriangle(0, 0, Math.cos(a - w) * 700, Math.sin(a - w) * 700, Math.cos(a + w) * 700, Math.sin(a + w) * 700);
      }
      this.rays = rays;
    }

    // Card rises face-down from below the screen.
    this.card = this.add(new CardView(ui, g, { x: CX, y: GAME_HEIGHT + 300, faceDown: true }));
    this.card.setDepth(D + 2);
    await this.tween({ targets: this.card, y: CARD_Y, duration: 550, ease: 'Back.easeOut' });
    await this.wait(tier >= 2 ? 650 : 300); // a beat of suspense for the shiny ones
    if (this.done) return;

    await this.card.flip(true);
    if (this.done) return;
    this.burst(col);
    if (this.isNew) CardSystem.collect(g.id);

    // Text
    const P = this.present;
    const nameT = this.add(ui.add.text(CX, 545, P ? `Present ${P.index} of ${P.total}: ${g.name}!` : `You got ${g.name}!`, {
      fontFamily: FONT_FAMILY, fontSize: '28px', fontStyle: 'bold', color: COLORS.snow, align: 'center',
      wordWrap: { width: GAME_WIDTH - 160 },
    }).setOrigin(0.5, 0).setDepth(D + 3).setAlpha(0));
    const rarT = this.add(ui.add.text(CX, nameT.y + nameT.height + 8, `${g.rarity}  |  ${g.type} type`, {
      fontFamily: FONT_FAMILY, fontSize: '22px', color: `#${col.toString(16).padStart(6, '0')}`, fontStyle: 'bold',
    }).setOrigin(0.5, 0).setDepth(D + 3).setAlpha(0));
    ui.tweens.add({ targets: [nameT, rarT], alpha: 1, duration: 300 });

    const tagTxt = P ? `From ${P.from}` : this.isNew ? 'New!' : 'Already in your binder';
    const tag = this.add(ui.add.container(CX + 190, CARD_Y - 170).setDepth(D + 4).setAngle(12).setScale(0));
    const tw = P ? Math.max(180, 30 + tagTxt.length * 14) : this.isNew ? 100 : 260;
    tag.add([ui.add.rectangle(0, 0, tw, 40, this.isNew ? 0xe0463c : 0x555566).setStrokeStyle(3, 0xffffff),
      ui.add.text(0, 0, tagTxt, { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: '#fff' }).setOrigin(0.5)]);
    if (P) tag.setPosition(CX + 150, CARD_Y - 200);
    else if (!this.isNew) tag.setPosition(CX + 70, CARD_Y - 240);
    ui.tweens.add({ targets: tag, scale: 1, duration: 300, ease: 'Back.easeOut', delay: 150 });

    await this.wait(500);
    if (this.done) return;
    // Click the card (or F) to flip it to the photo side; clicks elsewhere still dismiss.
    const zone = this.add(ui.add.zone(CX, CARD_Y, this.card.W, this.card.H).setDepth(D + 1).setInteractive({ useHandCursor: true }));
    zone.on('pointerdown', (_p, _x, _y, ev) => { ev.stopPropagation(); this.togglePhoto(); });
    // Tier squares sit under the rarity line (pushed down if the name wraps, but never off-screen).
    if (!P) this.buildTierPanel(Math.min(rarT.y + rarT.height + TIER_PANEL.top, GAME_HEIGHT - TIER_PANEL.bottom));
    const link = g.url ? '   L: open link' : '';
    const hint = this.add(ui.add.text(CX, TIER_PANEL.hintY, `${P ? '' : 'Left/Right: rank it   '}F / click card: flip${link}   E / Space: ${P && P.index < P.total ? 'next present' : 'continue'}`, { fontFamily: FONT_FAMILY, fontSize: '18px', color: COLORS.snow, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(D + 3)); // outlined: readable over the rays
    ui.tweens.add({ targets: hint, alpha: 0.6, yoyo: true, repeat: -1, duration: 700 });
    this.ready = true;
  }

  // ---------- tier list (required: he ranks every card S-D before continuing) ----------
  /** A row of small S..D squares centered under the card text, with a "Rank it!" label on its left. */
  buildTierPanel(y) {
    const ui = this.ui; const D = DEPTH.OVERLAY + 3; const P = TIER_PANEL;
    const n = TIER_LIST.length; const step = P.size + P.gap;
    const x0 = CX - ((n - 1) * step) / 2; // center of the first square
    this.tierSel = TierSystem.ids().indexOf(TierSystem.get(this.gift.id)); // -1 = nothing picked yet (no default, so no bias)
    this.tierTitleX = x0 - P.size / 2 - P.labelGap;
    this.tierTitle = this.add(ui.add.text(this.tierTitleX, y, 'Rank it!', { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.glow }).setOrigin(1, 0.5).setDepth(D));
    this.tierRows = TIER_LIST.map((t, i) => {
      const box = ui.add.rectangle(0, 0, P.size, P.size, hex(t.color), 0.25).setStrokeStyle(3, hex(t.color), 0.6);
      const label = ui.add.text(0, 0, t.id, { fontFamily: FONT_FAMILY, fontSize: '24px', fontStyle: 'bold', color: t.color }).setOrigin(0.5);
      const row = this.add(ui.add.container(x0 + i * step, y, [box, label]).setDepth(D).setAlpha(0).setSize(P.size, P.size).setInteractive({ useHandCursor: true }));
      row.on('pointerover', () => { if (this.tierSel !== i) { this.tierSel = i; sfx('uiMove'); this.refreshTiers(); } });
      row.on('pointerdown', (_p, _x, _y, ev) => { ev.stopPropagation(); this.tierSel = i; this.confirmTier(); });
      ui.tweens.add({ targets: row, alpha: 1, y: { from: y + 16, to: y }, duration: 250, delay: 60 * i });
      return { row, box, label, t };
    });
    this.refreshTiers();
  }

  refreshTiers() {
    if (this.tierSel >= 0) this.tierTitle.setText('Rank it!');
    this.tierRows.forEach(({ row, box, label, t }, i) => {
      const on = i === this.tierSel;
      box.setFillStyle(hex(t.color), on ? 1 : 0.25).setStrokeStyle(on ? 5 : 3, on ? 0xffffff : hex(t.color), on ? 1 : 0.6);
      label.setColor(on ? COLORS.ink : t.color);
      row.setScale(on ? 1.15 : 1);
    });
  }

  moveTier(d) {
    const n = TIER_LIST.length;
    this.tierSel = this.tierSel < 0 ? (d > 0 ? 0 : n - 1) : Phaser.Math.Clamp(this.tierSel + d, 0, n - 1);
    sfx('uiMove'); this.refreshTiers();
  }

  /** Save the highlighted tier and close; with nothing highlighted, nudge him to pick one. */
  confirmTier() {
    if (!this.ready || this.done) return;
    if (this.tierSel < 0) {
      sfx('error');
      this.tierTitle.setText('Pick a tier first!');
      this.ui.tweens.add({ targets: this.tierTitle, x: { from: this.tierTitleX - 8, to: this.tierTitleX }, duration: 260, ease: 'Bounce.easeOut' });
      return;
    }
    TierSystem.set(this.gift.id, TIER_LIST[this.tierSel].id);
    sfx('confirm');
    this.finish();
  }

  burst(col) {
    const ui = this.ui; const tier = this.tier; const D = DEPTH.OVERLAY;
    sfx(sfxForRarity(this.gift.rarity));
    // Flash: bigger and longer for higher tiers; Secret Rare is a full-screen white-out.
    const flash = this.add(ui.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, tier === 3 ? 0xffffff : 0xfff6dd, REVEAL.flashAlpha[tier]).setOrigin(0).setDepth(D + 5));
    ui.tweens.add({ targets: flash, fillAlpha: 0, duration: REVEAL.flashMs[tier], onComplete: () => flash.destroy() });
    if (REVEAL.shake[tier]) ui.cameras.main.shake(400, REVEAL.shake[tier]);
    if (this.rays) {
      ui.tweens.add({ targets: this.rays, alpha: 1, duration: 500 });
      ui.tweens.add({ targets: this.rays, angle: 360, duration: 14000, repeat: -1 });
    }
    // Sparkles scaled to tier; Secret Rare also rains rainbow colors.
    const tints = tier === 3 ? [0xff5a8a, 0xffd479, 0x7cf5a0, 0x6ad8ff, 0xb88aff] : [col, 0xffffff, 0xffd479];
    const em = this.add(ui.add.particles(CX, CARD_Y, ensureSpark(ui), {
      speed: { min: 120, max: 420 + tier * 90 }, lifespan: 900 + tier * 250, scale: { start: 1.1 + tier * 0.25, end: 0 },
      rotate: { min: 0, max: 360 }, tint: tints, gravityY: 120, blendMode: 'ADD', emitting: false,
    }).setDepth(D + 6));
    em.explode(REVEAL.sparkles[tier]);
    if (tier >= 2) { // keep gentle sparkles drifting around the card
      const loop = this.add(ui.add.particles(0, 0, ensureSpark(ui), {
        x: { min: CX - 160, max: CX + 160 }, y: { min: CARD_Y - 220, max: CARD_Y + 220 }, lifespan: 900,
        scale: { start: 0.8, end: 0 }, alpha: { start: 1, end: 0 }, tint: tints, frequency: tier === 3 ? 40 : 90, blendMode: 'ADD',
      }).setDepth(D + 6));
      this.loopEm = loop;
    }
  }

  tween(cfg) { return new Promise((r) => this.ui.tweens.add({ ...cfg, onComplete: () => r() })); }
  wait(ms) { return new Promise((r) => this.ui.time.delayedCall(ms, r)); }

  update(inp) {
    if (!this.ready) return;
    const flip = inp.justPressed('flip'); const link = inp.justPressed('link');
    const up = inp.justPressed('up'); const down = inp.justPressed('down');
    const left = inp.justPressed('left'); const right = inp.justPressed('right');
    const go = inp.justPressed('interact') | inp.justPressed('confirm'); // bitwise: poll every action
    inp.justPressed('cancel'); // consumed and ignored: the card can't be skipped without a rank
    if (flip) this.togglePhoto();
    else if (link) this.card.openLink();
    else if (this.present) { if (go) { sfx('confirm'); this.finish(); } }
    else if (left || right || up || down) this.moveTier(left || up ? -1 : 1); // squares run left (S) to right (D)
    else if (go) this.confirmTier();
  }

  togglePhoto() {
    if (!this.ready || this.done || this.flipping) return;
    this.flipping = true;
    this.card.setPhotoSide(!this.card.photoSide).then(() => { this.flipping = false; });
  }

  /** Click on the dim background: same as confirming (needs a tier). */
  dismiss() { if (this.present) { if (this.ready) this.finish(); } else this.confirmTier(); }

  finish() {
    if (this.done) return;
    this.done = true;
    sfx('uiClick');
    const objs = this.objs;
    this.ui.tweens.add({
      targets: objs.filter((o) => o.setAlpha && !o.emitting), alpha: 0, duration: 200,
      onComplete: () => { objs.forEach((o) => o.destroy && o.destroy()); },
    });
    this.ui.removeModal(this);
    this.release();
    this.resolve({ gift: this.gift, isNew: this.isNew });
  }

  onUiShutdown() { this.done = true; this.release(); this.resolve({ gift: this.gift, isNew: this.isNew }); }
}

/**
 * Full-screen reveal for a freshly opened ball. Collects the gift (idempotent) when the card flips.
 * Resolves {gift, isNew} after the player presses E/Space/Enter (or clicks). `opts.input` = caller's InputSystem
 * (auto-detected from scene properties if omitted); it is locked while the reveal is up.
 */
export async function playCardReveal(scene, gift, opts = {}) {
  const ui = await ensureUi(scene);
  const release = lockCaller(scene, opts.input);
  return new Promise((resolve) => new Reveal(ui, gift, release, resolve, opts.present || null));
}
