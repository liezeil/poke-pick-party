import Phaser from 'phaser';
import {
  SCENE, EVT, GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_FAMILY, DEPTH, UI, TRADE_UI,
} from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { DialogueSystem } from '../systems/DialogueSystem.js';
import { isPartyOn } from '../systems/PartySystem.js';
import { createTrade, MODES } from '../systems/TradeSystem.js';
import { CardView } from '../ui/CardView.js';
import { Menu } from '../ui/Menu.js';
import { ensureUi, lockCaller, sfx } from '../ui/UiLayer.js';
import { makeButton, drawPanel, hex, clip } from '../ui/TradeUi.js';
import { TEX, TILE_ID } from '../art/keys.js';

/**
 * One-page grid (no paging): keep GRID.rows, add columns until every card fits, then size the cards to the
 * space between GRID.left/top and the detail strip (never larger than GRID.scale). 21 cards -> 7x3.
 */
function gridLayout(count) {
  const G = TRADE_UI.GRID; const D = TRADE_UI.DETAIL;
  const cols = Math.max(G.cols, Math.ceil(count / G.rows));
  const fitW = (D.x + D.w - G.left - (cols - 1) * G.gap) / cols;
  const fitH = (D.y - G.gap - G.top - (G.rows - 1) * G.gap) / G.rows;
  const px = Math.min(UI.MINI_W * G.scale, fitW, fitH); // on-screen card size
  return { cols, px, scale: px / UI.MINI_W };
}
const TRAY_NAME_MAX = 28;
const TRAY_MAX_ROWS = 10;
const BAR = { x: TRADE_UI.PANEL.x, y: 70, w: TRADE_UI.PANEL.w, h: 14 };
const MODE = { GREETING: 'greeting', TRADE: 'trade', MODAL: 'modal', DONE: 'done' };
const D_UI = DEPTH.HUD;

/**
 * Trading Post: clerk greeting in a cozy shop, then the trade UI.
 * Prices, notes and urls are NEVER shown here (only point costs, which are part of the game rules).
 */
export class TradingPost extends Phaser.Scene {
  constructor() { super(SCENE.TRADING_POST); }

  create() {
    this.mode = MODE.GREETING;
    // Already redeemed? Skip straight to the payoff.
    if (SaveSystem.get().trade && SaveSystem.get().trade.redeemed) {
      this.time.delayedCall(0, () => bus.emit(EVT.sceneGo, { key: SCENE.REDEEM }));
      return;
    }
    this.cfg = this.registry.get('config');
    this.dialogue = this.registry.get('dialogue') || {};
    this.inp = new InputSystem(this);
    const KC = Phaser.Input.Keyboard.KeyCodes;
    this.k = {};
    for (const n of ['Q', 'E', 'ENTER', 'SPACE', 'ESC', 'BACKSPACE', 'Z', 'F']) this.k[n] = this.input.keyboard.addKey(KC[n], false);

    bus.emit(EVT.music, { name: 'tradingpost' });
    this.buildShop();

    const collectedIds = CardSystem.getCollected().map((g) => g.id);
    this.trade = createTrade(this.registry.get('gifts'), this.cfg, collectedIds);
    this.filters = ['All'];
    this.filterIdx = 0; this.sel = 0;
    this.openedAt = this.time.now;

    this.runGreeting(collectedIds.length);
  }

  // ---------- shop backdrop (ART tiles at TRADE_UI.SHOP_TILE_SCALE) ----------
  buildShop() {
    const S = TRADE_UI.SHOP_TILE_SCALE; const px = 16 * S;
    const cols = Math.ceil(GAME_WIDTH / px); const rows = Math.ceil(GAME_HEIGHT / px);
    const tile = (c, r, id, depth = 0) => this.add.image(c * px, r * px, TEX.tiles, TILE_ID[id]).setOrigin(0).setScale(S).setDepth(depth);
    const WALL_ROWS = 3;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r < WALL_ROWS - 1) tile(c, r, 'WALL_INT');
        else if (r === WALL_ROWS - 1) tile(c, r, 'WALL_INT_BASE');
        else tile(c, r, (c + r) % 2 ? 'FLOOR_WOOD_A' : 'FLOOR_WOOD_B');
      }
    }
    // Wall decor: windows, shelves of goods, a wreath over the counter.
    [2, 7, 12, 17].forEach((c) => tile(c, 0, 'WINDOW_INT', 1));
    [0, 1, 18, 19].forEach((c) => tile(c, 1, c % 2 ? 'SHELF_ITEMS' : 'SHELF_BOOKS', 1));
    tile(9, 0, 'WREATH', 1); tile(10, 0, 'STOCKING_WALL', 1);
    // Rug and counter with the clerk behind it.
    const rug = ['RUG_TL', 'RUG_T', 'RUG_T', 'RUG_T', 'RUG_T', 'RUG_TR', 'RUG_L', 'RUG_C', 'RUG_C', 'RUG_C', 'RUG_C', 'RUG_R', 'RUG_BL', 'RUG_B', 'RUG_B', 'RUG_B', 'RUG_B', 'RUG_BR'];
    rug.forEach((id, i) => tile(7 + (i % 6), 7 + Math.floor(i / 6), id, 1));
    const counterRow = 4; const counterCols = [8, 9, 10, 11];
    counterCols.forEach((c, i) => tile(c, counterRow, i === 0 ? 'COUNTER_L' : i === counterCols.length - 1 ? 'COUNTER_R' : 'COUNTER_M', 3));
    const clerkX = ((counterCols[0] + counterCols[counterCols.length - 1] + 1) / 2) * px;
    this.clerk = this.add.image(clerkX, counterRow * px + px * 0.6, TEX.npc((this.cfg.tradingPost && this.cfg.tradingPost.clerkSprite) || 'clerk'), 0).setOrigin(0.5, 1).setScale(TRADE_UI.CLERK_SCALE).setDepth(2);
    this.tweens.add({ targets: this.clerk, y: this.clerk.y - 4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    [[1, 9], [18, 9], [1, 5], [18, 5]].forEach(([c, r]) => tile(c, r, 'PLANT', 2));
    [[4, 10], [15, 10]].forEach(([c, r]) => tile(c, r, 'GIFT_BOX', 2));
    tile(9, 11, 'DOORMAT', 1); tile(10, 11, 'DOORMAT', 1);
    this.add.text(GAME_WIDTH / 2, 2 * px + 8, 'TRADING POST', {
      fontFamily: FONT_FAMILY, fontSize: '28px', fontStyle: 'bold', color: COLORS.ink, backgroundColor: COLORS.glow, padding: { x: 18, y: 6 },
    }).setOrigin(0.5, 0).setDepth(4);
  }

  // ---------- greeting ----------
  clerkName() { return (this.cfg.tradingPost && this.cfg.tradingPost.clerkName) || 'Clerk'; }

  line(id) {
    const budget = this.cfg.tradeIn.budget; const pickN = this.trade ? this.trade.limit : this.cfg.tradeIn.pickN;
    return (this.dialogue[id] || []).map((l) => String(l).replace(/\{budget\}/g, budget).replace(/\{pickN\}/g, pickN));
  }

  async runGreeting(count) {
    if (!count) {
      await DialogueSystem.say(this, this.clerkName(), this.line('tradingpost.empty'));
      bus.emit(EVT.sceneGo, { key: SCENE.WORLD });
      return;
    }
    await DialogueSystem.say(this, this.clerkName(), [...this.line('tradingpost.greeting'), ...this.line(`tradingpost.rules.${this.cfg.tradeIn.mode}`)]);
    this.openTradeUi();
  }

  // ---------- trade UI ----------
  get collected() { return CardSystem.getCollected(); }
  get list() { return CardSystem.sortBy(CardSystem.filterByType(this.collected, this.filters[this.filterIdx]), 'type'); } // grouped by type (Binder is by rarity)

  openTradeUi() {
    this.mode = MODE.TRADE;
    this.openedAt = this.time.now;
    const L = (this.ui = this.add.container(0, 0).setDepth(D_UI));
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x14101a, 0.9).setOrigin(0).setInteractive();
    L.add(dim);
    this.filters = ['All', ...CardSystem.getTypes().filter((t) => this.collected.some((g) => g.type === t))];

    this.title = this.add.text(24, 14, 'Trading Post', { fontFamily: FONT_FAMILY, fontSize: '32px', fontStyle: 'bold', color: COLORS.glow });
    this.sub = this.add.text(24, 54, '', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim });
    this.chipLayer = this.add.container(0, 0);
    this.gridLayer = this.add.container(0, 0);
    L.add([this.title, this.sub, this.chipLayer, this.gridLayer]);

    // Budget (big) + bar above the tray.
    const P = TRADE_UI.PANEL;
    this.budgetText = this.add.text(P.x + P.w, 10, '', { fontFamily: FONT_FAMILY, fontSize: '36px', fontStyle: 'bold', color: COLORS.glow }).setOrigin(1, 0);
    this.barGfx = this.add.graphics();
    L.add([this.budgetText, this.barGfx]);

    // Picks tray panel.
    L.add(drawPanel(this, P.x, P.y, P.w, P.h));
    L.add(this.add.text(P.x + 18, P.y + 12, 'Your picks', { fontFamily: FONT_FAMILY, fontSize: '24px', fontStyle: 'bold', color: COLORS.snow }));
    this.trayLayer = this.add.container(0, 0);
    L.add(this.trayLayer);
    const btnY = P.y + P.h - 100; const btnH = 52;
    this.undoBtn = makeButton(this, { x: P.x + 16, y: btnY, w: 140, h: btnH, label: 'Undo (Z)', size: 20, topLeft: true, onClick: () => this.doUndo() });
    this.finalBtn = makeButton(this, { x: P.x + 170, y: btnY, w: P.w - 186, h: btnH, label: 'Finalize (F)', size: 22, topLeft: true, onClick: () => this.openConfirm() });
    this.trayHint = this.add.text(P.x + P.w / 2, P.y + P.h - 14, '', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim, align: 'center' }).setOrigin(0.5, 1);
    L.add([this.undoBtn.root, this.finalBtn.root, this.trayHint]);

    // Detail strip.
    const Dt = TRADE_UI.DETAIL;
    L.add(drawPanel(this, Dt.x, Dt.y, Dt.w, Dt.h));
    this.dName = this.add.text(Dt.x + 18, Dt.y + 10, '', { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.glow });
    this.dMeta = this.add.text(Dt.x + Dt.w - 18, Dt.y + 12, '', { fontFamily: FONT_FAMILY, fontSize: '18px', color: COLORS.snow }).setOrigin(1, 0);
    this.dFlavor = this.add.text(Dt.x + 18, Dt.y + 42, '', { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'italic', color: COLORS.dim, wordWrap: { width: Dt.w - 36 } });
    this.dStatus = this.add.text(Dt.x + 18, Dt.y + Dt.h - 12, '', { fontFamily: FONT_FAMILY, fontSize: '20px', fontStyle: 'bold', color: COLORS.snow }).setOrigin(0, 1);
    L.add([this.dName, this.dMeta, this.dFlavor, this.dStatus]);

    this.leaveBtn = makeButton(this, { x: 380, y: 12, w: 200, h: 40, label: 'Leave (Esc)', size: 18, topLeft: true, onClick: () => this.leave() });
    this.hint = this.add.text(24, GAME_HEIGHT - 12, 'Arrows: move   Enter: pick/unpick   Q/E: filter   Z: undo   F: finalize   Esc: leave', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(0, 1);
    L.add([this.leaveBtn.root, this.hint]);

    this.rebuild();
    this.refreshAll();
  }

  rebuild() {
    const list = this.list;
    this.sel = Phaser.Math.Clamp(this.sel, 0, Math.max(0, list.length - 1));
    this.grid = gridLayout(this.collected.length); // sized for the whole binder so filters don't resize cards
    this.buildChips();
    this.buildGrid(list);
    this.sub.setText(`${this.collected.length} card${this.collected.length === 1 ? '' : 's'} in your binder`);
  }

  buildChips() {
    this.chipLayer.removeAll(true);
    let x = TRADE_UI.GRID.left; const y = 114;
    this.filters.forEach((f, i) => {
      const n = f === 'All' ? this.collected.length : this.collected.filter((g) => g.type === f).length;
      const info = f === 'All' ? { color: '#f4f1ea', dark: '#5b4a6a' } : CardSystem.typeInfo(f);
      const on = i === this.filterIdx;
      const t = this.add.text(0, 0, `${f} ${n}`, { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'bold', color: on ? COLORS.ink : '#ffffff' }).setOrigin(0.5);
      const w = t.width + 14;
      const bg = this.add.graphics();
      bg.fillStyle(on ? hex(info.color) : hex(info.dark), 1).fillRoundedRect(-w / 2, -14, w, 28, 14);
      bg.lineStyle(on ? 4 : 2, on ? 0xffffff : hex(info.color), 1).strokeRoundedRect(-w / 2, -14, w, 28, 14);
      const c = this.add.container(x + w / 2, y, [bg, t]).setSize(w, 30).setInteractive({ useHandCursor: true });
      c.on('pointerdown', () => { if (this.mode === MODE.TRADE) this.setFilter(i); });
      this.chipLayer.add(c);
      x += w + 4;
    });
  }

  cellPos(k) {
    const G = TRADE_UI.GRID; const { cols, px } = this.grid; const col = k % cols; const row = Math.floor(k / cols);
    return { x: G.left + px / 2 + col * (px + G.gap), y: G.top + px / 2 + row * (px + G.gap) };
  }

  buildGrid(list) {
    this.gridLayer.removeAll(true);
    this.cells = [];
    list.forEach((gift, i) => {
      const p = this.cellPos(i);
      const cv = new CardView(this, gift, { x: p.x, y: p.y, compact: true, scale: this.grid.scale });
      const overlay = this.add.container(p.x, p.y);
      cv.enableMouse((ev) => {
        if (this.mode !== MODE.TRADE) return;
        if (ev === 'over' && this.sel !== i) { this.sel = i; sfx('uiMove'); this.refreshAll(); }
        if (ev === 'click') { this.sel = i; this.toggle(); }
      });
      this.gridLayer.add([cv, overlay]);
      this.cells.push({ gift, cv, overlay, index: i });
    });
  }

  // ---------- refresh (cheap; run after every state change) ----------
  refreshAll() {
    this.refreshHeader();
    this.refreshCells();
    this.rebuildTray();
    this.refreshDetail();
    this.refreshButtons();
  }

  refreshHeader() {
    const r = this.trade.remaining();
    // Points modes drain the bar as you spend; pickN fills it as you choose.
    const pickMode = this.trade.mode === MODES.PICK_N;
    const frac = r.limit ? Phaser.Math.Clamp((pickMode ? r.used : r.left) / r.limit, 0, 1) : 0;
    const health = pickMode ? (r.used >= r.limit ? 1 : 0.4) : frac; // colour scale: >0.5 green, >0.2 gold, else orange
    const col = health > 0.5 ? '#9be89b' : health > 0.2 ? COLORS.glow : '#ff9a6a';
    this.budgetText.setText(r.label).setColor(col);
    const b = BAR; const g = this.barGfx; g.clear();
    g.fillStyle(0x3a3040, 1).fillRoundedRect(b.x, b.y, b.w, b.h, 7);
    if (frac > 0) g.fillStyle(hex(col), 1).fillRoundedRect(b.x, b.y, Math.max(b.h, b.w * frac), b.h, 7);
    g.lineStyle(2, 0xffffff, 0.6).strokeRoundedRect(b.x, b.y, b.w, b.h, 7);
  }

  refreshCells() {
    const pts = this.trade.mode !== MODES.PICK_N;
    this.cells.forEach((cell) => {
      const { gift, cv, overlay } = cell; const picked = this.trade.isPicked(gift.id);
      const ok = this.trade.canAdd(gift.id).ok;
      cv.setAlpha(picked || ok ? 1 : TRADE_UI.DIM_ALPHA);
      cv.setHighlight(cell.index === this.sel ? 'selected' : 'normal');
      overlay.removeAll(true);
      const CARD_PX = this.grid.px; const half = CARD_PX / 2;
      if (pts) { // cost chip, top-right
        const t = this.add.text(0, 0, `${gift.cost} pt${gift.cost === 1 ? '' : 's'}`, { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'bold', color: ok || picked ? COLORS.ink : '#ffffff' }).setOrigin(0.5);
        const w = t.width + 14;
        const bg = this.add.graphics();
        const solo = this.trade.isSolo(gift.id); // big gift: purple chip
        bg.fillStyle(picked || ok ? (solo ? 0xc49cff : hex(COLORS.glow)) : 0xb23a3a, 1).fillRoundedRect(-w / 2, -11, w, 22, 11).lineStyle(2, hex(COLORS.ink), 1).strokeRoundedRect(-w / 2, -11, w, 22, 11);
        const chip = this.add.container(half - w / 2 - 4, -half + 16, [bg, t]);
        overlay.add(chip);
      }
      if (picked) {
        const g = this.add.graphics();
        g.lineStyle(5, TRADE_UI.PICKED_TINT, 1).strokeRoundedRect(-half, -half, CARD_PX, CARD_PX, 12);
        g.fillStyle(0x1f6b34, 0.92).fillRoundedRect(-half + 8, 4, CARD_PX - 16, 28, 8);
        overlay.add([g, this.add.text(0, 18, 'PICKED', { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: '#d8ffe0' }).setOrigin(0.5)]);
      }
      overlay.setAlpha(1);
    });
  }

  rebuildTray() {
    const L = this.trayLayer; L.removeAll(true);
    const P = TRADE_UI.PANEL; const pts = this.trade.mode !== MODES.PICK_N;
    const ids = this.trade.picks;
    if (!ids.length) {
      L.add(this.add.text(P.x + P.w / 2, P.y + 120, 'Nothing yet.\nPick a card to\nadd it here.', { fontFamily: FONT_FAMILY, fontSize: '20px', color: COLORS.dim, align: 'center' }).setOrigin(0.5, 0));
      return;
    }
    ids.slice(0, TRAY_MAX_ROWS).forEach((id, i) => {
      const g = CardSystem.getGift(id); const y = P.y + 52 + i * TRADE_UI.TRAY_ROW_H;
      const row = this.add.rectangle(P.x + 12, y, P.w - 24, TRADE_UI.TRAY_ROW_H - 4, 0xffffff, 0).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      row.on('pointerover', () => row.setFillStyle(0xffffff, 0.12));
      row.on('pointerout', () => row.setFillStyle(0xffffff, 0));
      row.on('pointerdown', () => { if (this.mode === MODE.TRADE) { this.trade.remove(id); sfx('undo'); this.refreshAll(); } });
      const info = CardSystem.typeInfo(g.type);
      const dot = this.add.circle(P.x + 28, y + 15, 8, hex(info.color)).setStrokeStyle(2, 0xffffff);
      const name = this.add.text(P.x + 46, y + 15, clip(g.name, TRAY_NAME_MAX), { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.snow }).setOrigin(0, 0.5);
      L.add([row, dot, name]);
      if (pts) L.add(this.add.text(P.x + P.w - 18, y + 15, `${g.cost}`, { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: COLORS.glow }).setOrigin(1, 0.5));
    });
    if (ids.length > TRAY_MAX_ROWS) L.add(this.add.text(P.x + P.w / 2, P.y + 52 + TRAY_MAX_ROWS * TRADE_UI.TRAY_ROW_H, `+${ids.length - TRAY_MAX_ROWS} more`, { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(0.5, 0));
  }

  refreshDetail() {
    const gift = this.list[this.sel];
    if (!gift) { this.dName.setText(''); this.dMeta.setText(''); this.dFlavor.setText(''); this.dStatus.setText(''); return; }
    const pts = this.trade.mode !== MODES.PICK_N;
    this.dName.setText(clip(gift.name, 30)); // keeps clear of the right-aligned meta text
    this.dMeta.setText(`${gift.type} / ${gift.rarity}${pts ? `  -  ${gift.cost} pt${gift.cost === 1 ? '' : 's'}` : ''}`);
    this.dFlavor.setText(clip(gift.flavor, 110));
    if (this.trade.isPicked(gift.id)) this.dStatus.setText('In your picks. Press Enter to take it back.').setColor('#9be89b');
    else {
      const r = this.trade.canAdd(gift.id);
      const okMsg = this.trade.isSolo(gift.id) ? 'Big gift: picking it uses your whole budget. Press Enter.' : 'Press Enter to pick this card.';
      this.dStatus.setText(r.ok ? okMsg : `Can't pick: ${r.reason}`).setColor(r.ok ? COLORS.snow : '#ff9a6a');
    }
  }

  refreshButtons() {
    this.undoBtn.setEnabled(this.trade.canUndo);
    this.finalBtn.setEnabled(this.trade.isValid());
    this.trayHint.setText(this.trade.isValid() ? (this.trade.isComplete() ? 'All set! Finalize when ready.' : 'You can finalize any time.') : 'Pick at least 1 card to finalize.');
  }

  // ---------- actions ----------
  setFilter(i) {
    this.filterIdx = (i + this.filters.length) % this.filters.length;
    this.sel = 0; sfx('uiClick'); this.rebuild(); this.refreshAll();
  }

  moveSel(dx, dy) {
    const n = this.list.length; if (!n) return;
    let s = this.sel + dx + dy * this.grid.cols;
    if (dy && (s < 0 || s >= n)) s = this.sel; // no vertical wrap
    s = Phaser.Math.Clamp(s, 0, n - 1);
    if (s === this.sel) return;
    this.sel = s; sfx('uiMove');
    this.refreshAll();
  }

  toggle() {
    const gift = this.list[this.sel]; if (!gift) return;
    if (this.trade.isPicked(gift.id)) { this.trade.remove(gift.id); sfx('undo'); }
    else {
      const r = this.trade.add(gift.id);
      if (r.ok) sfx('uiClick');
      else { sfx('error'); this.shakeSelected(); }
    }
    this.refreshAll();
  }

  shakeSelected() {
    const cell = this.cells.find((c) => c.index === this.sel); if (!cell) return;
    const x = cell.cv.x;
    this.tweens.add({ targets: cell.cv, x: x + 6, duration: 50, yoyo: true, repeat: 2, onComplete: () => { cell.cv.x = x; } });
  }

  doUndo() {
    if (this.trade.undo()) { sfx('undo'); this.refreshAll(); } else sfx('error');
  }

  leave() {
    if (this.mode !== MODE.TRADE) return;
    this.mode = MODE.DONE;
    bus.emit(EVT.sceneGo, { key: SCENE.WORLD });
  }

  async openConfirm() {
    if (this.mode !== MODE.TRADE) return;
    if (!this.trade.isValid()) { sfx('error'); return; }
    this.mode = MODE.MODAL;
    const ui = await ensureUi(this);
    const release = lockCaller(this, this.inp);
    // Return to the trade UI a beat later so the key that closed the dialog is not also read as "pick a card".
    const close = (menu) => { menu.close(); release(); this.time.delayedCall(UI.UNLOCK_DELAY_MS * 2, () => { this.mode = MODE.TRADE; }); };
    new Menu(ui, {
      title: 'Finalize trade?',
      message: `Are you sure?\nYou can't change this one!`,
      defaultIndex: 0, // focus starts on "No"
      items: [
        { label: 'No, let me think', onSelect: close },
        { label: 'Yes, finalize my picks', onSelect: (menu) => { menu.close(); release(); this.finalize(); } },
      ],
      onCancel: close,
    });
  }

  async finalize() {
    this.mode = MODE.DONE;
    const ids = this.trade.confirm();
    SaveSystem.update((s) => {
      s.trade = s.trade || {};
      s.trade.picks = ids; s.trade.redeemed = true; s.trade.redeemedAt = new Date().toISOString();
    });
    sfx('confirm');
    bus.emit(EVT.tradeConfirmed, { giftIds: ids });
    bus.emit(EVT.redeemed);
    this.ui.setVisible(false);
    if (!isPartyOn(this.cfg, SaveSystem.get())) {
      await DialogueSystem.say(this, this.clerkName(), this.line('tradingpost.done'));
      bus.emit(EVT.sceneGo, { key: SCENE.REDEEM });
      return;
    }
    // Party epilogue (D29): no card screen yet. Ivan sends him outside, the shop goes dark, and the surprise party
    // starts on the doorstep. He opens his picks ("presents") after the cake.
    await DialogueSystem.say(this, this.clerkName(), this.line('tradingpost.done.party'));
    bus.emit(EVT.music, { name: null });
    sfx('door');
    const dark = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1).setOrigin(0).setDepth(DEPTH.OVERLAY).setAlpha(0);
    this.tweens.add({ targets: dark, alpha: 1, duration: 1100, ease: 'Sine.easeIn' });
    await new Promise((r) => this.time.delayedCall(1500, r));
    const door = this.cfg.party.exitTile || { tx: 40, ty: 34 };
    bus.emit(EVT.sceneGo, { key: SCENE.WORLD, data: { map: 'village', tx: door.tx, ty: door.ty, dir: 'down' } });
  }

  // ---------- input ----------
  update() {
    if (!this.k) return;
    const JD = Phaser.Input.Keyboard.JustDown; const k = this.k;
    // Evaluate every key each frame so edges are consumed even when ignored.
    const esc = JD(k.ESC); const back = JD(k.BACKSPACE); const z = JD(k.Z); const f = JD(k.F);
    const q = JD(k.Q); const e = JD(k.E); const ok = JD(k.ENTER) || JD(k.SPACE);
    if (this.mode !== MODE.TRADE) return;
    const inp = this.inp;
    const left = inp.justPressed('left'); const right = inp.justPressed('right');
    const up = inp.justPressed('up'); const down = inp.justPressed('down');
    const grace = this.time.now - this.openedAt < TRADE_UI.FOCUS_REPEAT_GRACE_MS; // swallow the key that closed the dialogue
    if (grace) return;
    if (esc) return this.leave();
    if (z || back) this.doUndo();
    else if (f) this.openConfirm();
    else if (q) this.setFilter(this.filterIdx - 1);
    else if (e) this.setFilter(this.filterIdx + 1);
    else if (left) this.moveSel(-1, 0);
    else if (right) this.moveSel(1, 0);
    else if (up) this.moveSel(0, -1);
    else if (down) this.moveSel(0, 1);
    else if (ok) this.toggle();
  }
}
