import Phaser from 'phaser';
import {
  SCENE, EVT, GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_FAMILY, DEPTH, UI, TYPEWRITER_CPS, REDEEM_UI,
} from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { TierSystem } from '../systems/TierSystem.js';
import { buildPicksText, picksFileName, copyText, downloadText } from '../systems/ExportSystem.js';
import { CardView } from '../ui/CardView.js';
import { sfx } from '../ui/UiLayer.js';
import { makeButton, drawPanel, showToast, hex } from '../ui/TradeUi.js';
import { createConfetti, createSparkleBurst } from '../art/particles.js';
import { TEX } from '../art/keys.js';
import { giftDetailsUrl } from '../ui/giftLink.js';

const PHASE = { CARDS: 'cards', DETAILS: 'details', FINAL: 'final' };
const FULL_ROW_MAX = 6;       // cards per row on the reveal screen
const MINI_ROW_MAX = 8;       // cards per row on the final screen
const MINI_MAX_SCALE = 0.7;
const NEXT_PROMPT = 'Press Enter to continue    (Esc: skip ahead)';

/** Lay n cards of size cw x ch into an area; returns {scale, pos:[{x,y}]}. */
function layoutCards(n, area, cw, ch, perRowMax, maxScale, gap = 18) {
  const rows = Math.ceil(n / perRowMax); const perRow = Math.ceil(n / rows);
  const scale = Math.min(maxScale, (area.w - gap * (perRow - 1)) / (perRow * cw), (area.h - gap * (rows - 1)) / (rows * ch));
  const pos = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / perRow); const inRow = r === rows - 1 ? n - perRow * (rows - 1) : perRow; const c = i - r * perRow;
    const rowW = inRow * cw * scale + (inRow - 1) * gap;
    pos.push({ x: area.x + area.w / 2 - rowW / 2 + cw * scale / 2 + c * (cw * scale + gap), y: area.y + area.h / 2 - (rows * ch * scale + (rows - 1) * gap) / 2 + ch * scale / 2 + r * (ch * scale + gap) });
  }
  return { scale, pos };
}

/** The payoff: picks, details (notes + link, never prices), confetti, export buttons. */
export class Redeem extends Phaser.Scene {
  constructor() { super(SCENE.REDEEM); }

  create() {
    this.cfg = this.registry.get('config');
    this.inp = new InputSystem(this); // for the audio gesture + Tab capture; keys below are raw
    const KC = Phaser.Input.Keyboard.KeyCodes; this.k = {};
    for (const n of ['ENTER', 'SPACE', 'ESC', 'BACKSPACE', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'C', 'D', 'K', 'R', 'O']) this.k[n] = this.input.keyboard.addKey(KC[n], false);

    const save = SaveSystem.get();
    this.redeemedAt = save.trade && save.trade.redeemedAt;
    this.picks = ((save.trade && save.trade.picks) || []).map((id) => CardSystem.getGift(id)).filter(Boolean);
    this.player = (this.cfg.meta && this.cfg.meta.playerName) || 'Trainer';
    this.layer = this.add.container(0, 0).setDepth(DEPTH.HUD);
    this.openedAt = this.time.now;

    this.buildBackdrop();
    bus.emit(EVT.music, { name: 'redeem' });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.tweens.killAll());

    if (!this.picks.length) { this.showNoPicks(); return; }
    this.startCards();
  }

  // ---------- backdrop ----------
  buildBackdrop() {
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x1d1530, 1).setOrigin(0).setDepth(DEPTH.GROUND);
    // Soft rotating glow behind everything.
    const glow = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, TEX.glow).setDepth(DEPTH.GROUND + 1).setAlpha(0.35).setScale(10).setTint(0xffd479);
    this.tweens.add({ targets: glow, alpha: 0.18, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  celebrate(strong = true) {
    createConfetti(this, { duration: strong ? REDEEM_UI.CONFETTI_MS : REDEEM_UI.CONFETTI_MS / 2, depth: DEPTH.OVERLAY });
    sfx('confetti');
  }

  clearStage() {
    this.layer.removeAll(true);
    this.cardViews = [];
    this.prompt = null;
    if (this.typing) { this.typing.remove(); this.typing = null; }
  }

  text(x, y, str, size, opts = {}) {
    const { origin = [0.5, 0], ...style } = opts;
    const t = this.add.text(x, y, str, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, color: COLORS.snow, ...style }).setOrigin(...origin);
    this.layer.add(t);
    return t;
  }

  blink(t) { this.tweens.add({ targets: t, alpha: 0.35, duration: 700, yoyo: true, repeat: -1 }); return t; }

  showNoPicks() {
    this.phase = PHASE.FINAL; this.noPicks = true;
    this.text(GAME_WIDTH / 2, 250, 'No picks found.', 40, { color: COLORS.glow, fontStyle: 'bold' });
    this.text(GAME_WIDTH / 2, 320, 'Visit the Trading Post to make your trade.\n(Enter: back to the world)', 22, { align: 'center' });
  }

  // ---------- phase 1: the picks appear ----------
  startCards() {
    this.phase = PHASE.CARDS;
    this.clearStage();
    this.revealed = false;
    this.text(GAME_WIDTH / 2, 28, `${this.player}'s picks`, 52, { color: COLORS.glow, fontStyle: 'bold' });
    this.text(GAME_WIDTH / 2, 92, this.picks.length === 1 ? 'The one you chose' : `The ${this.picks.length} you chose`, 22, { color: COLORS.dim });
    const L = layoutCards(this.picks.length, { x: 20, y: 130, w: GAME_WIDTH - 40, h: 500 }, UI.CARD_W, UI.CARD_H, FULL_ROW_MAX, REDEEM_UI.CARD_MAX_SCALE);
    this.picks.forEach((g, i) => {
      const cv = new CardView(this, g, { x: L.pos[i].x, y: L.pos[i].y, scale: L.scale, faceDown: true });
      cv.setAlpha(0); this.layer.add(cv); this.cardViews.push(cv);
      this.tweens.add({ targets: cv, alpha: 1, duration: 300, delay: 200 + i * REDEEM_UI.CARD_REVEAL_STAGGER_MS });
      this.time.delayedCall(500 + i * REDEEM_UI.CARD_REVEAL_STAGGER_MS, () => {
        if (this.phase !== PHASE.CARDS) return;
        cv.flip(true);
        sfx(['cardCommon', 'cardRare', 'cardUltra', 'cardSecret'][Math.min(3, CardSystem.rarityTier(g.rarity))]);
        createSparkleBurst(this, cv.x, cv.y, CardSystem.rarityTier(g.rarity));
      });
    });
    const done = 700 + this.picks.length * REDEEM_UI.CARD_REVEAL_STAGGER_MS;
    this.time.delayedCall(done, () => {
      if (this.phase !== PHASE.CARDS) return;
      this.revealed = true;
      this.celebrate(true);
      this.prompt = this.blink(this.text(GAME_WIDTH / 2, GAME_HEIGHT - 44, NEXT_PROMPT, 20, { color: COLORS.snow }));
    });
  }

  // ---------- phase 2: one pick at a time ----------
  showDetail(i) {
    this.phase = PHASE.DETAILS; this.detailIdx = i;
    this.clearStage();
    const g = this.picks[i]; const n = this.picks.length;
    const info = CardSystem.typeInfo(g.type);
    this.cardViews = [new CardView(this, g, { x: 260, y: 380, scale: REDEEM_UI.DETAIL_CARD_SCALE })];
    this.layer.add(this.cardViews[0]);

    const X = 470; const W = GAME_WIDTH - X - 50;
    this.layer.add(drawPanel(this, X - 20, 80, W + 40, 560));
    this.text(X, 98, `Pick ${i + 1} of ${n}`, 18, { origin: [0, 0], color: COLORS.dim });
    const name = this.text(X, 128, g.name, 34, { origin: [0, 0], fontStyle: 'bold', color: COLORS.glow, wordWrap: { width: W } });
    let y = 128 + name.height + 10;
    const chip = this.add.graphics(); this.layer.add(chip);
    const tag = this.text(X + 14, y + 5, `${g.type}  /  ${g.rarity}`, 18, { origin: [0, 0], color: '#ffffff', fontStyle: 'bold' });
    chip.fillStyle(hex(info.dark), 1).fillRoundedRect(X, y, tag.width + 28, 32, 16).lineStyle(2, hex(info.color), 1).strokeRoundedRect(X, y, tag.width + 28, 32, 16);
    this.layer.bringToTop(tag);
    y += 54;

    this.text(X, y, 'NOTES', 16, { origin: [0, 0], color: COLORS.dim });
    const notes = g.notes && String(g.notes).trim();
    const nt = this.text(X, y + 20, notes || 'No notes', 24, { origin: [0, 0], color: notes ? COLORS.snow : COLORS.dim, wordWrap: { width: W } });
    y += 20 + Math.max(nt.height, 30) + 18;
    this.text(X, y, 'LINK', 16, { origin: [0, 0], color: COLORS.dim });
    const url = g.url && String(g.url).trim() ? giftDetailsUrl(g) : null;
    this.currentUrl = url;
    const ut = this.text(X, y + 20, url ? 'View gift details' : 'No link', 17, { origin: [0, 0], color: url ? '#8fd8ec' : COLORS.dim, wordWrap: { width: W, useAdvancedWrap: true } });
    if (url) {
      ut.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.openLink());
      this.text(X, y + 24 + Math.min(ut.height, 70), 'Press O to open this link', 16, { origin: [0, 0], color: COLORS.dim });
    }
    const nextBtn = makeButton(this, { x: GAME_WIDTH - 50 - 190, y: 570, w: 190, h: 48, label: i === n - 1 ? 'Continue >' : 'Next >', size: 22, topLeft: true, onClick: () => this.advance() });
    this.layer.add(nextBtn.root);
    if (i > 0) { const prev = makeButton(this, { x: X, y: 570, w: 150, h: 48, label: '< Back', size: 22, topLeft: true, onClick: () => this.showDetail(i - 1) }); this.layer.add(prev.root); }
    this.text(X + W / 2, 622, 'Left/Right: browse   Enter: next   Esc: skip ahead', 16, { color: COLORS.dim });
  }

  openLink() { if (this.currentUrl) window.open(this.currentUrl, '_blank'); }

  // ---------- phase 4: final screen with export buttons ----------
  startFinal() {
    this.phase = PHASE.FINAL;
    this.clearStage();
    this.celebrate(true);
    sfx('confirm');
    this.text(GAME_WIDTH / 2, 22, `Happy Birthday, ${this.player}!`, 50, { color: COLORS.glow, fontStyle: 'bold' });
    const L = layoutCards(this.picks.length, { x: 20, y: 90, w: GAME_WIDTH - 40, h: 340 }, UI.CARD_W, UI.CARD_H, MINI_ROW_MAX, MINI_MAX_SCALE);
    this.picks.forEach((g, i) => {
      const cv = new CardView(this, g, { x: L.pos[i].x, y: L.pos[i].y, scale: L.scale });
      this.layer.add(cv); this.cardViews.push(cv);
    });
    const when = this.redeemedAt ? new Date(this.redeemedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    this.text(GAME_WIDTH / 2, 448, `Your picks are saved${when ? ` (traded in on ${when})` : ''}. Copy or download them to keep.`, 20, { color: COLORS.snow });

    const B = REDEEM_UI; const cols = 2;
    const totalW = cols * B.BUTTON_W + B.BUTTON_GAP; const x0 = (GAME_WIDTH - totalW) / 2; const y0 = 492;
    const defs = [
      { label: 'Copy my picks to clipboard (C)', run: () => this.copy() },
      { label: 'Download my picks (.md) (D)', run: () => this.download() },
      { label: 'Credits (K)', run: () => this.goCredits() },
      { label: 'Back to town (Esc)', run: () => this.goWorld() },
    ];
    this.buttons = defs.map((d, i) => {
      const b = makeButton(this, { x: x0 + (i % cols) * (B.BUTTON_W + B.BUTTON_GAP), y: y0 + Math.floor(i / cols) * (B.BUTTON_H + B.BUTTON_GAP), w: B.BUTTON_W, h: B.BUTTON_H, label: d.label, size: 22, topLeft: true, onClick: d.run });
      this.layer.add(b.root); return b;
    });
    this.focus = 0; this.buttons[0].setFocus(true);
    this.buttons.forEach((b, i) => b.root.list[2].on('pointerover', () => this.setFocus(i)));
    this.text(GAME_WIDTH / 2, GAME_HEIGHT - 14, 'Arrows + Enter: choose     R: read your picks again', 16, { origin: [0.5, 1], color: COLORS.dim });
  }

  setFocus(i) {
    if (i === this.focus) return;
    this.buttons[this.focus].setFocus(false); this.focus = i; this.buttons[i].setFocus(true); sfx('uiMove');
  }

  exportText() { return buildPicksText(this.picks, this.cfg, { date: this.redeemedAt || new Date(), tiers: TierSystem.all(), gifts: CardSystem.getAllGifts() }); }

  async copy() {
    const ok = await copyText(this.exportText());
    sfx(ok ? 'confirm' : 'error');
    showToast(this, ok ? 'Copied!' : 'Copy failed. Try the download instead.', REDEEM_UI.TOAST_MS, 440);
  }

  download() {
    downloadText(picksFileName(this.cfg), this.exportText());
    sfx('confirm');
    showToast(this, 'Downloaded!', REDEEM_UI.TOAST_MS, 440);
  }

  goCredits() { bus.emit(EVT.sceneGo, { key: SCENE.CREDITS }); }
  goWorld() { bus.emit(EVT.sceneGo, { key: SCENE.WORLD }); }

  advance() {
    if (this.phase === PHASE.CARDS) { if (this.revealed) this.showDetail(0); }
    else if (this.phase === PHASE.DETAILS) {
      if (this.detailIdx < this.picks.length - 1) this.showDetail(this.detailIdx + 1); else this.startFinal();
    }
  }

  // ---------- input ----------
  update() {
    if (!this.k) return;
    const JD = Phaser.Input.Keyboard.JustDown; const k = this.k;
    const enter = JD(k.ENTER) || JD(k.SPACE); const esc = JD(k.ESC); const back = JD(k.BACKSPACE);
    const left = JD(k.LEFT); const right = JD(k.RIGHT); const up = JD(k.UP); const down = JD(k.DOWN);
    const c = JD(k.C); const d = JD(k.D); const kk = JD(k.K); const r = JD(k.R); const o = JD(k.O);
    if (this.time.now - this.openedAt < UI.UNLOCK_DELAY_MS * 3) return; // swallow the key that opened this scene

    if (this.noPicks) { if (enter || esc) this.goWorld(); return; }
    switch (this.phase) {
      case PHASE.CARDS:
        if (esc) this.startFinal(); else if (enter || right) this.advance();
        break;
      case PHASE.DETAILS:
        if (esc) this.startFinal();
        else if (enter || right) this.advance();
        else if ((left || back) && this.detailIdx > 0) this.showDetail(this.detailIdx - 1);
        else if (o) this.openLink();
        break;
      case PHASE.FINAL:
        if (c) this.copy(); else if (d) this.download(); else if (kk) this.goCredits(); else if (esc) this.goWorld();
        else if (r) this.showDetail(0);
        else if (left) this.setFocus(this.focus % 2 === 1 ? this.focus - 1 : this.focus + 1);
        else if (right) this.setFocus(this.focus % 2 === 0 ? this.focus + 1 : this.focus - 1);
        else if (up || down) this.setFocus((this.focus + 2) % this.buttons.length);
        else if (enter) this.buttons[this.focus].click();
        break;
      default:
    }
  }
}

